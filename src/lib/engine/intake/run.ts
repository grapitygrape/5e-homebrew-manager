/**
 * engine/intake/run.ts — the steps of an intake run on one brew, as pure
 * functions the service, the script and (later) the review page share:
 * read the export by record, gate, plan calls, build each call's prompt,
 * check a reply. The I/O around them (app data files, the exporter's
 * inputs) is intake-service.ts's and scripts/intake.ts's.
 */
import { isObj, type Obj } from '../../util.ts';
import type { IntakeReference } from '../json-renderer/foundry/intake/types.ts';
import { readSideData } from '../json-renderer/foundry/read/side-data.ts';
import { brewFamilies, type IntakeFamily, type IntakeRecord, type ResolvedRecords } from './families.ts';
import { gateFamily, type GateOptions, type GateResult } from './gate.ts';
import { dryRun, markedExport, type DryRunRecord, type Exporter } from './dry-run.ts';
import { findRecord, type IntakeOverlay } from './overlay.ts';
import { planCalls, type PlannedCall, type PlanOptions } from './plan.ts';
import {
  buildPrompt,
  estimateTokens,
  familyContext,
  recordBundle,
  scaleNames,
  type BuiltPrompt,
  type PromptRecord,
} from './prompt.ts';
import { sideEntryKeys, type ExportLike, type ExportReading } from './reading.ts';
import { checkReply, parseReplyText, type CheckedRecord, type CheckOptions, type ReplyInput } from './reply.ts';
import { planRun, recordKeyId, type IntakeState } from './state.ts';
import { TEMPLATE_VERSION } from './templates.ts';

export interface IntakeContext {
  brew: Obj;
  families: IntakeFamily[];
  /** By family id. */
  family: Map<string, IntakeFamily>;
  /** By record id. */
  record: Map<string, IntakeRecord>;
  /** Record id → family id. */
  familyOfRecord: Map<string, string>;
  exp: ExportLike;
  reading: ExportReading;
  refs: IntakeReference;
  /** Record id → the creator's side data for it, combined. */
  side: Map<string, Obj>;
  exporter: Exporter;
}

/** Read a brew for an intake run: its families, its export by record, its side data. */
export function prepareIntake(
  brew: Obj,
  opts: { resolved?: ResolvedRecords; exporter: Exporter; refs: IntakeReference; dependencies?: unknown[] },
): IntakeContext {
  const families = brewFamilies(brew, opts.resolved);
  const { exp, reading } = markedExport(brew, families, opts.exporter);
  const index = readSideData(brew, opts.dependencies);
  const side = new Map<string, Obj>();
  const record = new Map<string, IntakeRecord>();
  const familyOfRecord = new Map<string, string>();
  for (const f of families)
    for (const r of f.records) {
      record.set(r.id, r);
      familyOfRecord.set(r.id, f.id);
      const found = index.find(r.key.prop, { ...sideEntryKeys(r.key), ...(r.inline ?? {}) });
      if (found) side.set(r.id, found.data);
    }
  return {
    brew,
    families,
    family: new Map(families.map((f) => [f.id, f])),
    record,
    familyOfRecord,
    exp,
    reading,
    refs: opts.refs,
    side,
    exporter: opts.exporter,
  };
}

/** The gate over every family. */
export function gateAll(
  ctx: IntakeContext,
  opts: Omit<GateOptions, 'sideData'> = {},
): Map<string, GateResult[]> {
  const out = new Map<string, GateResult[]>();
  const sideData = new Set(ctx.side.keys());
  for (const f of ctx.families) {
    const g = gateFamily(f, ctx.reading.byRecord, { ...opts, sideData });
    if (g.length) out.set(f.id, g);
  }
  return out;
}

/**
 * The gate's picks kept to the records named, by `recordKeyId` (a fixed
 * eval list, or records a person chose). Gate with every family whole
 * first (`all`), so a named record goes even when it has no gap. A
 * species' or background's own record stays beside its kept traits (the
 * native fields go on it). `missing`: the names no record of the brew has.
 */
export function onlyRecords(
  gated: ReadonlyMap<string, GateResult[]>,
  ids: ReadonlySet<string>,
): { gated: Map<string, GateResult[]>; missing: string[] } {
  const out = new Map<string, GateResult[]>();
  const found = new Set<string>();
  for (const [family, results] of gated) {
    const kept = results.filter((g) => ids.has(recordKeyId(g.record.key)));
    if (!kept.length) continue;
    for (const g of kept) found.add(recordKeyId(g.record.key));
    const parents = results.filter((g) => g.reasons.includes('parent') && !kept.includes(g));
    out.set(family, [...parents, ...kept]);
  }
  return { gated: out, missing: [...ids].filter((id) => !found.has(id)) };
}

const promptRecord = (
  ctx: IntakeContext,
  id: string,
  reasons: PromptRecord['reasons'],
  rec?: { redo?: string; problems?: string },
): PromptRecord => ({
  record: ctx.record.get(id)!,
  reasons,
  ...(ctx.side.get(id) ? { side: ctx.side.get(id) } : {}),
  ...(rec?.redo ? { redo: rec.redo } : {}),
  ...(rec?.problems ? { problems: rec.problems } : {}),
});

/** The calls to send now: the gate's records the state hasn't settled. */
export function planIntake(
  ctx: IntakeContext,
  state: IntakeState,
  gated: Map<string, GateResult[]>,
  opts: PlanOptions & { answered?: ReadonlySet<string> } = {},
): PlannedCall[] {
  const all = [...gated.values()].flat();
  const plan = planRun(
    state,
    all.map((g) => ({ key: g.record.key, hash: g.record.hash })),
    opts.answered,
  );
  const send = new Set(plan.send.map((g) => recordKeyId(g.key)));
  // A note or a failed answer's problems change the prompt, so they're part of the call id.
  const redo = new Map<string, string>();
  for (const [id, r] of Object.entries(state.records)) {
    const salt = [r.redo, r.problems].filter(Boolean).join('\n');
    if (salt) redo.set(id, salt);
  }
  const reasons = new Map(all.map((g) => [g.record.id, g.reasons]));
  const size = (id: string) =>
    estimateTokens(recordBundle(1, promptRecord(ctx, id, reasons.get(id) ?? [], state.records[id]), ctx.reading));
  const { answered: _a, ...limits } = opts;
  return planCalls(ctx.families, gated, send, size, {
    salt: `${TEMPLATE_VERSION}|dnd5e ${ctx.refs.dnd5e}`,
    redo,
    ...limits,
  });
}

/** A planned call's prompt. Batched calls of one kind share no CONTEXT but the file's. */
export function promptForCall(
  ctx: IntakeContext,
  call: PlannedCall,
  state?: IntakeState,
): BuiltPrompt {
  const contexts = call.families
    .map((id) => ctx.family.get(id))
    .filter((f): f is IntakeFamily => !!f)
    .map((f) => familyContext(f, ctx.brew, ctx.reading))
    .filter(Boolean);
  const context = [...new Set(contexts)].join('\n\n');
  const records = call.records.map((r) => promptRecord(ctx, r.id, r.reasons, state?.records[r.id]));
  return buildPrompt(call.kind, context, records, ctx.reading, ctx.refs);
}

/** What the checks need for each of a call's records. */
export function replyInputs(ctx: IntakeContext, call: PlannedCall): ReplyInput[] {
  return call.records.map((pr) => {
    const rec = ctx.record.get(pr.id)!;
    const fam = ctx.family.get(ctx.familyOfRecord.get(pr.id) ?? '');
    // A species' or background's native fields quote its traits' text.
    const quoteText =
      fam && (rec.key.prop === 'race' || rec.key.prop === 'background')
        ? fam.records.map((r) => r.text)
        : rec.text;
    const scales = new Set<string>();
    if (fam && (fam.id.startsWith('class:') || fam.id.startsWith('subclass:'))) {
      for (const d of ctx.reading.byRecord.values())
        if (d.data.type === 'class' && d.data.name === fam.meta.className) scaleNames(d).forEach((s) => scales.add(s));
      const parent = fam.records.find((r) => r.parent);
      if (parent) scaleNames(ctx.reading.byRecord.get(parent.id)).forEach((s) => scales.add(s));
    }
    const raw = findRecord(ctx.brew, rec.key);
    return {
      id: rec.id,
      key: rec.key,
      sideKey: rec.sideKey,
      quoteText,
      ...(raw ? { raw } : {}),
      ...(ctx.reading.byRecord.get(rec.id) ? { doc: ctx.reading.byRecord.get(rec.id) } : {}),
      scales,
      hasSideData: ctx.side.has(rec.id),
    };
  });
}

export interface CallCheck {
  /** Errors about the reply as a whole (unparseable, unknown keys). */
  errors: string[];
  records: CheckedRecord[];
  dry: Map<string, DryRunRecord>;
}

/**
 * Stages 1-4 on one call's reply text. `before` is the export with `base`
 * applied, read by record (`overlayExport(…).reading`): checking many
 * replies against one overlay can pass it in, so it is exported once.
 */
export function checkCall(
  ctx: IntakeContext,
  call: PlannedCall,
  replyText: string,
  opts: CheckOptions & { base?: IntakeOverlay; before?: ExportReading } = {},
): CallCheck {
  const inputs = replyInputs(ctx, call);
  const parsed = parseReplyText(replyText);
  if (!parsed.reply) {
    const records: CheckedRecord[] = inputs.map((i) => ({
      id: i.id,
      key: i.key,
      verdict: 'invalid',
      why: '',
      errors: [parsed.error ?? 'unreadable reply'],
      warnings: [],
      flags: [],
      leftOut: [],
      quotes: [],
      proposed: {},
    }));
    return { errors: [parsed.error ?? 'unreadable reply'], records, dry: new Map() };
  }
  const { records, errors } = checkReply(parsed.reply, inputs, ctx.refs, {
    ...opts,
    meta: isObj(ctx.brew._meta) ? ctx.brew._meta : undefined,
  });
  const dry = dryRun(ctx.brew, ctx.families, records, ctx.exporter, {
    base: opts.base,
    ...(opts.before ? { before: opts.before } : {}),
    dnd5e: ctx.refs.dnd5e,
  });
  for (const r of records) {
    const d = dry.get(r.id);
    if (d?.errors.length && r.verdict === 'change') {
      r.errors.push(...d.errors);
      r.verdict = 'invalid';
    }
  }
  return { errors, records, dry };
}
