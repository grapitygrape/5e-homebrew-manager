/**
 * engine/intake/plan.ts — the gated records, as calls (PROMPTS.md
 * section 4): one per class, subclass, species and creature family (split
 * when its records pass a token budget); spells, items, feats, optional
 * features and backgrounds in batches of independent records.
 *
 * A call's id comes from its kind, its records and their hashes, and a salt
 * (template version, dnd5e version, redo notes): the same inputs give the
 * same id, so a reply already on disk is found again. Pure.
 */
import type { IntakeFamily } from './families.ts';
import type { GateReason, GateResult } from './gate.ts';
import { callId, type IntakeRecordKey } from './state.ts';

export interface PlannedRecord {
  id: string;
  key: IntakeRecordKey;
  hash: string;
  reasons: GateReason[];
  gaps: string[];
  /** Records that take a copy of this one's answer (the same trait on other creatures). */
  twins?: TwinRecord[];
}

/** A record answered with a copy of another's answer, and the family it shows under. */
export interface TwinRecord {
  id: string;
  key: IntakeRecordKey;
  hash: string;
  family: string;
  label: string;
}

export interface PlannedCall {
  id: string;
  kind: string;
  label: string;
  /** The families its records come from (one, unless batched). */
  families: string[];
  records: PlannedRecord[];
  /** Estimated tokens of its records' bundles. */
  tokens: number;
}

export interface PlanOptions {
  /** Batches: at most this many records… */
  batchRecords?: number;
  /** …and about this many tokens of records. */
  batchTokens?: number;
  /** A family's call is split past this many tokens of records. */
  familyTokens?: number;
  /** Goes into every call id (template and dnd5e version). */
  salt?: string;
  /** Redo notes by record id: part of the call id, so a redo asks again. */
  redo?: ReadonlyMap<string, string>;
  /** Records copied from a sent one's answer, by the sent one's id. */
  twins?: ReadonlyMap<string, TwinRecord[]>;
}

/** The call size when nothing sets one: tokens of records per call (a
 * family's split point). 32k (2026-12-15): fewer calls, each reply
 * still easy to check. */
export const DEFAULT_CALL_TOKENS = 32000;
/** The size the batch limits are scaled from: 8k tokens holds a batch of 8
 * records in 4k tokens. */
const BASE_CALL_TOKENS = 8000;
/** What the Prepare for Foundry page offers (2026-12-15: 8k is small for some books). */
export const CALL_SIZE_PRESETS: readonly number[] = [8000, 32000, 100000, 200000];

/**
 * The planner's limits for one call size, `callTokens` tokens of records
 * per call: a family's call splits past it; a batch of independent records
 * (spells, items…) takes half that many tokens, and records in proportion
 * (8 per 8k). Unset: the default size.
 */
export function callSizeOptions(callTokens?: number): Required<Pick<PlanOptions, 'familyTokens' | 'batchTokens' | 'batchRecords'>> {
  const size = callTokens && Number.isFinite(callTokens) && callTokens > 0 ? callTokens : DEFAULT_CALL_TOKENS;
  const n = Math.max(1000, Math.round(size));
  return {
    familyTokens: n,
    batchTokens: Math.round(n / 2),
    batchRecords: Math.max(1, Math.round((8 * n) / BASE_CALL_TOKENS)),
  };
}

/**
 * Calls for the gated records that are to be sent (`send`, from `planRun`).
 * `tokensOf` gives a record's bundle size.
 */
export function planCalls(
  families: IntakeFamily[],
  gated: ReadonlyMap<string, GateResult[]>,
  send: ReadonlySet<string>,
  tokensOf: (recordId: string) => number,
  opts: PlanOptions = {},
): PlannedCall[] {
  const size = callSizeOptions();
  const batchRecords = opts.batchRecords ?? size.batchRecords;
  const batchTokens = opts.batchTokens ?? size.batchTokens;
  const familyTokens = opts.familyTokens ?? size.familyTokens;
  const calls: PlannedCall[] = [];
  const make = (kind: string, label: string, fams: string[], recs: PlannedRecord[]): PlannedCall => {
    const salt = [
      opts.salt ?? '',
      ...recs.map((r) => opts.redo?.get(r.id) ?? '').filter(Boolean),
      // A twin added or changed is a new call, or it would never get its copy.
      ...recs.flatMap((r) => (r.twins ?? []).map((t) => `${t.id}:${t.hash}`)),
    ].join('\n');
    return {
      id: callId(kind, recs.map((r) => ({ id: r.id, hash: r.hash })), salt),
      kind,
      label,
      families: [...new Set(fams)],
      records: recs,
      tokens: recs.reduce((n, r) => n + tokensOf(r.id), 0),
    };
  };
  const toSend = (f: IntakeFamily): PlannedRecord[] => {
    const g = gated.get(f.id) ?? [];
    const picked = g.filter((x) => send.has(x.record.id));
    // A family whose only pick is its own record going along ("parent") has nothing to ask.
    if (picked.every((x) => x.reasons.every((r) => r === 'parent'))) return [];
    // A brew can repeat an entry word for word (a creature with the same
    // trait twice): one record id, asked once, or the reply can't answer both.
    const seen = new Set<string>();
    return picked.filter((x) => !seen.has(x.record.id) && !!seen.add(x.record.id)).map((x) => ({
      id: x.record.id,
      key: x.record.key,
      hash: x.record.hash,
      reasons: x.reasons,
      gaps: x.gaps,
      ...(opts.twins?.get(x.record.id)?.length ? { twins: opts.twins.get(x.record.id) } : {}),
    }));
  };

  // Families on their own, split by size.
  for (const f of families.filter((x) => !x.batchable)) {
    const recs = toSend(f);
    if (!recs.length) continue;
    let chunk: PlannedRecord[] = [];
    let size = 0;
    const parts: PlannedRecord[][] = [];
    for (const r of recs) {
      const t = tokensOf(r.id);
      if (chunk.length && size + t > familyTokens) {
        parts.push(chunk);
        chunk = [];
        size = 0;
      }
      chunk.push(r);
      size += t;
    }
    if (chunk.length) parts.push(chunk);
    parts.forEach((p, i) =>
      calls.push(make(f.kind, parts.length > 1 ? `${f.label}, part ${i + 1}` : f.label, [f.id], p)),
    );
  }

  // Batches of independent records, by kind.
  const byKind = new Map<string, { fam: IntakeFamily; recs: PlannedRecord[] }[]>();
  for (const f of families.filter((x) => x.batchable)) {
    const recs = toSend(f);
    if (!recs.length) continue;
    const list = byKind.get(f.kind) ?? [];
    list.push({ fam: f, recs });
    byKind.set(f.kind, list);
  }
  for (const [kind, groups] of byKind) {
    let batch: typeof groups = [];
    let size = 0;
    let count = 0;
    const flush = () => {
      if (!batch.length) return;
      const recs = batch.flatMap((g) => g.recs);
      const names = batch.map((g) => g.fam.records[0]?.key.name ?? '?');
      const label = `${kind} batch: ${names.slice(0, 3).join(', ')}${names.length > 3 ? `, +${names.length - 3}` : ''}`;
      calls.push(make(kind, label, batch.map((g) => g.fam.id), recs));
      batch = [];
      size = 0;
      count = 0;
    };
    for (const g of groups) {
      const t = g.recs.reduce((n, r) => n + tokensOf(r.id), 0);
      if (batch.length && (count + g.recs.length > batchRecords || size + t > batchTokens)) flush();
      batch.push(g);
      size += t;
      count += g.recs.length;
    }
    flush();
  }
  return calls;
}

/** Price per million tokens: input, cache read, output. */
export interface ModelPrice {
  input: number;
  cached: number;
  output: number;
}

/**
 * A run's cost and time, estimated: the fixed part read from cache after
 * the first call of a kind, output per record from PROMPTS.md's trial
 * (`outPerRecord`, default 315 tokens), 10% added for retries.
 */
export function estimateRun(
  calls: { kind: string; tokens: number; records: unknown[] }[],
  fixedTokens: (kind: string) => number,
  price: ModelPrice,
  opts: { outPerRecord?: number; tokensPerSecond?: number; parallel?: number } = {},
): { input: number; cached: number; output: number; dollars: number; minutes: number } {
  const per = opts.outPerRecord ?? 315;
  const seen = new Set<string>();
  let input = 0;
  let cached = 0;
  let output = 0;
  let seconds = 0;
  for (const c of calls) {
    const fixed = fixedTokens(c.kind);
    if (seen.has(c.kind)) cached += fixed;
    else {
      input += fixed * 1.25;
      seen.add(c.kind);
    }
    input += c.tokens;
    const out = c.records.length * per;
    output += out;
    seconds += 3 + out / (opts.tokensPerSecond ?? 45);
  }
  const k = 1.1;
  const dollars =
    k * ((input * price.input + cached * price.cached + output * price.output) / 1e6);
  return {
    input: Math.round(input * k),
    cached: Math.round(cached * k),
    output: Math.round(output * k),
    dollars: Math.round(dollars * 100) / 100,
    minutes: Math.round((k * seconds) / 60 / (opts.parallel ?? 4)),
  };
}
