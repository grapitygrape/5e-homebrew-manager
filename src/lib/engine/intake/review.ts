/**
 * engine/intake/review.ts — a run's answers for the creator, as pure
 * functions over the intake's files: each record with its checked answer, the
 * run's counts, decisions applied, a spot check for a run from the shell, and
 * a record's text as paragraphs. What the Send to Foundry page stops at is
 * second-read.ts's.
 *
 * REUSE NOTES
 *   - Nothing here reads or writes files. The caller loads them through
 *     lib/api (services/intake-service.ts) and hands them in.
 *   - `applyStaged` works on the state and overlay as they are on disk now;
 *     saving backs both up first, so Undo puts them back
 *     (intake-service.ts `saveDecision`).
 *   - An answer that removes the creator's own side data is never accepted with
 *     others: `ACCEPT_ALL_HELD` is the list.
 */
import { isObj, type Obj } from '../../util.ts';
import { isBuildKind } from '../build/types.ts';
import { appliedHash, currentOverlay, overlayRecord, withAccepted, type IntakeOverlay, type OverlayRecord } from './overlay.ts';
import { untag, type CheckedRecord, type ReviewFlag } from './reply.ts';
import {
  decide,
  planRun,
  requestRedo,
  type GatedRecord,
  type IntakeRecordKey,
  type IntakeRecordStatus,
  type IntakeState,
} from './state.ts';

// ---- the files ---------------------------------------------------------------

/** A call's meta file, `calls/<id>.json` (services' `IntakeCallFile`). */
export interface IntakeCallMeta {
  id: string;
  kind: string;
  label: string;
  families: string[];
  records: {
    id: string;
    key: IntakeRecordKey;
    hash: string;
    reasons: string[];
    gaps: string[];
    /** Records given a copy of this one's answer, each shown under its own family. */
    twins?: { id: string; key: IntakeRecordKey; hash: string; family: string; label: string }[];
  }[];
  tokens: number;
  promptTokens?: number;
  dnd5e: string;
  template: string;
  createdAt: string;
}

/** One record of a checked reply, with its dry run's lines. */
export interface IntakeResultRecord extends CheckedRecord {
  before?: string[];
  after?: string[];
  sideNotes?: string[];
}

/** `results/<call id>.json`: a reply, checked. */
export interface IntakeResultFile {
  call: string;
  checkedAt: string;
  errors: string[];
  records: IntakeResultRecord[];
}

/** Everything the page reads for one brew. */
export interface IntakeFiles {
  state: IntakeState;
  /** Problems reading the state file. */
  problems: string[];
  calls: IntakeCallMeta[];
  /** By call id. */
  results: Record<string, IntakeResultFile>;
  /** Call ids with a reply file. */
  replied: string[];
  overlay: IntakeOverlay;
  /** A backup exists for "Undo last apply". */
  canUndo: boolean;
  /** The app's call size (`content/intake/settings.json`); the book's own is `state.callTokens`. */
  appCallTokens?: number;
  /** The app data folder, and this brew's intake folder in it (for the agent's instructions). */
  dataRoot?: string;
  dir?: string;
}

// ---- families and items ------------------------------------------------------

/** The sidebar's name for a batch of independent records, by kind. */
export const KIND_LABEL: Readonly<Record<string, string>> = {
  spell: 'Spells',
  item: 'Items',
  feat: 'Feats and options',
  background: 'Backgrounds',
  creature: 'Creatures',
  vehicle: 'Vehicles',
  reward: 'Rewards and boons',
  charoption: 'Character options',
  facility: 'Bastion facilities',
  trap: 'Traps and objects',
  feature: 'Features',
  species: 'Species',
};

/** Which review family a call's records belong to: its own family, or its kind for a batch. */
export function reviewFamilyOf(call: Pick<IntakeCallMeta, 'kind' | 'label' | 'families'>): {
  id: string;
  label: string;
} {
  if (call.families.length === 1 && !call.label.startsWith(`${call.kind} batch:`))
    return { id: call.families[0], label: call.label.replace(/, part \d+$/, '') };
  return { id: `kind:${call.kind}`, label: KIND_LABEL[call.kind] ?? call.kind };
}

export interface ReviewItem {
  id: string;
  key: IntakeRecordKey;
  /** The call whose reply it is. */
  call: string;
  family: string;
  status: IntakeRecordStatus;
  /** The checked reply for it. */
  result: IntakeResultRecord;
  /** The dnd5e version the call was made for. */
  dnd5e: string;
  /** The creator asked for it again, with this note. */
  redo?: string;
  /** Why it was rejected or is invalid. */
  reason?: string;
}

export interface ReviewFamily {
  id: string;
  label: string;
  /** Every checked record, "keep" verdicts included. */
  items: ReviewItem[];
  counts: { review: number; invalid: number; accepted: number; rejected: number; kept: number };
}

export interface Review {
  families: ReviewFamily[];
  items: Map<string, ReviewItem>;
  /** Calls with records waiting for a reply and no reply file. */
  waiting: IntakeCallMeta[];
  /** Calls with a reply file the checks haven't read yet. */
  unchecked: IntakeCallMeta[];
}

/** The proposals to review, by family, from the run's files. */
export function buildReview(files: Pick<IntakeFiles, 'state' | 'calls' | 'results' | 'replied'>): Review {
  const { state, calls, results } = files;
  const replied = new Set(files.replied);
  const families = new Map<string, ReviewFamily>();
  const items = new Map<string, ReviewItem>();
  const waiting: IntakeCallMeta[] = [];
  const unchecked: IntakeCallMeta[] = [];
  for (const call of calls) {
    // Build requests share the queue; the build page reads them.
    if (isBuildKind(call.kind)) continue;
    const own = call.records.filter((r) => state.records[r.id]?.call === call.id);
    if (!replied.has(call.id)) {
      if (own.some((r) => state.records[r.id]?.status === 'sent')) waiting.push(call);
      continue;
    }
    if (!state.calls[call.id]?.repliedAt || !results[call.id]) {
      unchecked.push(call);
      continue;
    }
    const callFamily = reviewFamilyOf(call);
    const twinFamily = new Map(call.records.flatMap((r) => r.twins ?? []).map((t) => [t.id, { id: t.family, label: t.label }]));
    for (const res of results[call.id].records) {
      const s = state.records[res.id];
      // A record asked again in a later call shows that call's answer.
      if (!s || s.call !== call.id || items.has(res.id)) continue;
      const fam = twinFamily.get(res.id) ?? callFamily;
      let family = families.get(fam.id);
      if (!family) {
        family = { ...fam, items: [], counts: { review: 0, invalid: 0, accepted: 0, rejected: 0, kept: 0 } };
        families.set(fam.id, family);
      }
      const item: ReviewItem = {
        id: res.id,
        key: s.key,
        call: call.id,
        family: fam.id,
        status: s.status,
        // One checked by an older version may have flags this one lacks.
        result: { ...res, flags: res.flags.filter((f) => FLAGS.has(f)) },
        dnd5e: call.dnd5e,
        ...(s.redo !== undefined ? { redo: s.redo } : {}),
        ...(s.reason ? { reason: s.reason } : {}),
      };
      items.set(res.id, item);
      family.items.push(item);
      const c = family.counts;
      if (s.status === 'proposed') c.review++;
      else if (s.status === 'invalid') c.invalid++;
      else if (s.status === 'accepted') c.accepted++;
      else if (s.status === 'rejected') c.rejected++;
      else if (s.status === 'kept') c.kept++;
    }
  }
  return { families: [...families.values()], items, waiting, unchecked };
}

/**
 * The answers waiting for a decision, as overlay records: one checked now is
 * accepted beside them. Among them is the one a correction under way is for, as
 * it comes back when that fails.
 */
export function standingAnswers(files: Pick<IntakeFiles, 'state' | 'results'>): OverlayRecord[] {
  return Object.entries(files.state.records).flatMap(([id, s]) => {
    const call = s.status === 'proposed' ? s.call : s.first?.status === 'proposed' ? s.first.call : undefined;
    const r = call ? files.results[call]?.records.find((x) => x.id === id) : undefined;
    return call && r?.verdict === 'change' ? [overlayRecord(r, { hash: '', call, dnd5e: '', at: '' })] : [];
  });
}

/**
 * The answer each record is asked again to correct (state.ts `last`), as the
 * model wrote it. A new session doesn't know it, and starting afresh would
 * lose what was right. One that couldn't be read has none.
 */
export function lastAnswers(files: Pick<IntakeFiles, 'state' | 'results'>): Map<string, Obj> {
  const out = new Map<string, Obj>();
  for (const [id, s] of Object.entries(files.state.records)) {
    const r = s.last ? files.results[s.last]?.records.find((x) => x.id === id) : undefined;
    if (!r || (r.verdict === 'invalid' && !Object.keys(r.proposed).length)) continue;
    out.set(id, {
      verdict: r.verdict === 'keep' ? 'keep' : 'change',
      why: r.why,
      ...(r.sideData ? { sideData: r.sideData } : {}),
      ...r.proposed,
      ...(r.leftOut.length ? { leftOut: r.leftOut } : {}),
    });
  }
  return out;
}

// ---- the run's counts --------------------------------------------------------

export interface RunSummary {
  /** Records in the brew (known once it has been read). */
  records?: number;
  /** Records the gate picked: from the gate when it has run, else from the calls. */
  gated: number;
  calls: number;
  replied: number;
  checked: number;
  review: number;
  kept: number;
  invalid: number;
  accepted: number;
  rejected: number;
  /** Accepted, but the record changed since (known once the brew has been read). */
  stale?: number;
  waiting: number;
}

export function runSummary(
  files: Pick<IntakeFiles, 'state' | 'calls' | 'replied'>,
  brew?: { records: number; gated: number; stale: number },
): RunSummary {
  const { state } = files;
  // Build requests share the queue but aren't the intake's to count.
  const calls = files.calls.filter((c) => !isBuildKind(c.kind));
  const byStatus = (s: IntakeRecordStatus) =>
    Object.values(state.records).filter((r) => r.status === s).length;
  const fromCalls = new Set(calls.flatMap((c) => c.records.map((r) => r.id)));
  for (const id of Object.keys(state.records)) fromCalls.add(id);
  const replied = new Set(files.replied);
  return {
    ...(brew ? { records: brew.records, stale: brew.stale } : {}),
    gated: brew ? brew.gated : fromCalls.size,
    calls: calls.length,
    replied: calls.filter((c) => replied.has(c.id)).length,
    checked: calls.filter((c) => state.calls[c.id]?.repliedAt).length,
    review: byStatus('proposed'),
    kept: byStatus('kept'),
    invalid: byStatus('invalid'),
    accepted: byStatus('accepted'),
    rejected: byStatus('rejected'),
    waiting: byStatus('sent'),
  };
}

/** Accepted records whose record changed since (its side data was written for the old text). */
export function staleRecords(state: IntakeState, hashes: ReadonlyMap<string, string>): string[] {
  return Object.entries(state.records)
    .filter(([id, r]) => r.status === 'accepted' && hashes.has(id) && hashes.get(id) !== r.hash)
    .map(([id]) => id);
}

export interface IntakeGaps {
  /** Records the gate picks now: every one with a document, and own records that go along. */
  gated: number;
  /** Picked and not settled: never asked, changed, failed, or waiting on a reply or a decision. */
  open: number;
  /** Of those, proposals waiting on the creator. */
  review: number;
  /** Accepted earlier, but the record changed since. */
  stale: number;
}

/** What a plan would ask about, and what waits for the creator. */
export function intakeGaps(
  state: IntakeState,
  gated: GatedRecord[],
  hashes: ReadonlyMap<string, string>,
): IntakeGaps {
  const plan = planRun(state, gated);
  return {
    gated: gated.length,
    open: plan.send.length + plan.review.length,
    review: plan.review.length,
    stale: new Set([...plan.stale, ...staleRecords(state, hashes)]).size,
  };
}

// ---- spot check --------------------------------------------------------------

/** Flags that keep a proposal out of "accept all": it is reviewed on its own. */
export const ACCEPT_ALL_HELD: readonly ReviewFlag[] = ['removes-side-data'];

/** How many proposals a spot check looks at. */
export const SPOT_CHECKS = 3;

/** The flags this version writes. */
const FLAGS: ReadonlySet<string> = new Set<ReviewFlag>(['removes-side-data', 'beside-side-data', 'assumed-rule', 'warnings']);

const proposalOf = (item: ReviewItem): boolean =>
  item.status === 'proposed' && item.result.verdict === 'change';

const held = (item: ReviewItem): boolean =>
  item.result.flags.some((f) => ACCEPT_ALL_HELD.includes(f));

/** The proposals with the most to check first: activities, effects, native fields, warnings and flags. */
export function spotCheck(items: ReviewItem[], n = SPOT_CHECKS): string[] {
  const weight = (r: CheckedRecord) =>
    (r.proposed.activities?.length ?? 0) +
    (r.proposed.effects?.length ?? 0) +
    (r.native?.length ?? 0) +
    3 * r.warnings.length +
    2 * r.flags.length;
  return items
    .map((item, i) => ({ item, i, w: weight(item.result) }))
    .filter((x) => proposalOf(x.item) && !held(x.item))
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .slice(0, n)
    .map((x) => x.item.id);
}

export type StagedDecision =
  | { decision: 'accept' }
  | { decision: 'reject'; note?: string }
  | { decision: 'redo'; note: string };

/** Decisions waiting for Apply, by record id. */
export type Staged = Record<string, StagedDecision>;

/** Which decisions an item can take: accept only a checked proposal; reject or redo a proposal or a failed one. */
export function allowedDecisions(item: ReviewItem): StagedDecision['decision'][] {
  if (proposalOf(item)) return ['accept', 'reject', 'redo'];
  if (item.status === 'invalid') return ['reject', 'redo'];
  if (item.status === 'kept' || item.status === 'rejected' || item.status === 'accepted') return ['redo'];
  return [];
}

export interface Applied {
  state: IntakeState;
  overlay: IntakeOverlay;
  accepted: number;
  rejected: number;
  redo: number;
  /** Staged decisions that no longer fit the record (it changed on disk since). */
  skipped: string[];
}

/**
 * The staged decisions applied to the state and overlay as they are on
 * disk now: accepted proposals into the overlay, each decision into the
 * state. Nothing is written here.
 */
export function applyStaged(
  state: IntakeState,
  overlay: IntakeOverlay,
  items: ReadonlyMap<string, ReviewItem>,
  staged: Staged,
  at: string,
): Applied {
  let next = state;
  const accepted = [];
  let rejected = 0;
  let redo = 0;
  const skipped: string[] = [];
  for (const [id, s] of Object.entries(staged)) {
    const item = items.get(id);
    if (!item || !allowedDecisions(item).includes(s.decision)) {
      skipped.push(id);
      continue;
    }
    if (s.decision === 'accept') {
      const rec = overlayRecord(item.result, {
        hash: next.records[id]?.hash ?? '',
        call: item.call,
        dnd5e: item.dnd5e,
        at,
      });
      const after = decide(next, id, 'accepted', at, { applied: appliedHash(rec) });
      if (after === next) {
        skipped.push(id);
        continue;
      }
      next = after;
      accepted.push(rec);
    } else if (s.decision === 'reject') {
      const after = decide(next, id, 'rejected', at, s.note?.trim() ? { reason: s.note.trim() } : {});
      if (after === next) {
        skipped.push(id);
        continue;
      }
      next = after;
      rejected++;
    } else {
      next = requestRedo(next, id, s.note.trim() || 'Try again.', at);
      redo++;
    }
  }
  return {
    state: next,
    overlay: currentOverlay(accepted.length ? withAccepted(overlay, accepted) : overlay, next),
    accepted: accepted.length,
    rejected,
    redo,
    skipped,
  };
}

// ---- the record's text --------------------------------------------------------

export interface Paragraph {
  text: string;
  /** A named entry's name, shown as a heading. */
  heading?: boolean;
}

const TEXT_KEYS = ['entries', 'entriesHigherLevel', 'items', 'entry', 'rows', 'headerEntries', 'footerEntries'];

function cell(c: unknown): string {
  if (typeof c === 'string') return untag(c);
  if (typeof c === 'number') return String(c);
  const out: Paragraph[] = [];
  walk(c, out);
  return out.map((p) => p.text).join(' ');
}

function walk(v: unknown, out: Paragraph[]): void {
  if (typeof v === 'string') {
    if (v.trim()) out.push({ text: untag(v) });
    return;
  }
  if (Array.isArray(v)) {
    for (const x of v) walk(x, out);
    return;
  }
  if (!isObj(v)) return;
  if (typeof v.name === 'string' && v.name.trim()) out.push({ text: untag(v.name), heading: true });
  for (const k of TEXT_KEYS) {
    const x = v[k];
    if (x === undefined) continue;
    // A table's rows: each row's cells on one line.
    if (k === 'rows' && Array.isArray(x))
      for (const row of x) out.push({ text: Array.isArray(row) ? row.map(cell).join(' | ') : cell(row) });
    else walk(x, out);
  }
}

/** A record's text as paragraphs, tags shown as the site shows them. */
export function recordParagraphs(text: Obj): Paragraph[] {
  const out: Paragraph[] = [];
  // The record's name is the card's title, not its text.
  walk({ ...text, name: undefined }, out);
  return out;
}

// ---- copy-paste ----------------------------------------------------------------

/** A call file's prompt, without the notes for an agent around it (`callFileText`). */
export function promptFromCallFile(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length && (/^<!--.*-->\s*$/.test(lines[i]) || !lines[i].trim())) i++;
  return lines.slice(i).join('\n').trimEnd();
}
