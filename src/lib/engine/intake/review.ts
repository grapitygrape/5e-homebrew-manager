/**
 * engine/intake/review.ts — what the Prepare for Foundry page shows and
 * does, as pure functions over the intake's files (docs/intake/PIPELINE.md
 * section 6): proposals grouped by family, the run's counts, the spot check
 * before "accept all", decisions staged until Apply, the record's text with
 * the reply's quotes marked, and the before/after lines with the changed
 * ones marked.
 *
 * REUSE NOTES
 *   - Nothing here reads or writes files. The page loads the files through
 *     lib/api (services/intake-service.ts) and hands them in.
 *   - Decisions are staged in the page and applied in one go
 *     (`applyStaged`): Apply backs up the overlay and state first, so
 *     "Undo last apply" puts them back (intake-service.ts `saveDecision`).
 *   - Proposals that remove the creator's own side data are never in
 *     "accept all" (PROMPTS.md section 10 decision 2); the other
 *     flags are highlighted only (decision 4). `ACCEPT_ALL_HELD` is the list.
 */
import { isObj, type Obj } from '../../util.ts';
import { isBuildKind } from '../build/types.ts';
import { appliedHash, overlayRecord, withAccepted, type IntakeOverlay } from './overlay.ts';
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
        result: res,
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
 * What came of checking what code built from an item's text: `right`, all of
 * it; `corrected`, the proposal changes or drops some; `unchecked`, the reply
 * doesn't speak of some (or failed the checks). Undefined when code built
 * nothing from its text.
 */
export function textCheck(item: Pick<ReviewItem, 'result'>): 'right' | 'corrected' | 'unchecked' | undefined {
  const { readings, verdict } = item.result;
  if (!readings?.length) return undefined;
  if (verdict === 'invalid' || readings.some((t) => t.answer === 'unchecked')) return 'unchecked';
  return readings.some((t) => t.answer === 'corrected') ? 'corrected' : 'right';
}

/** Whether an item is a "keep" verdict, hidden unless asked for. */
export const isKeep = (item: ReviewItem): boolean => item.status === 'kept';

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
  /** Records the gate picks now. */
  gated: number;
  /** Picked and not settled: never asked, changed, failed, or waiting on a reply or a decision. */
  open: number;
  /** Of those, proposals waiting on the creator. */
  review: number;
  /** Accepted earlier, but the record changed since. */
  stale: number;
  /** Not counted in `open`: records with no gap, whose text code read and nobody has checked. */
  toCheck?: number;
}

/** What Export to Foundry warns about: records with gaps the intake hasn't closed. */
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
    stale: staleRecords(state, hashes).length,
  };
}

// ---- spot check and accept all ------------------------------------------------

/** Flags that keep a proposal out of "accept all": it is reviewed on its own. */
export const ACCEPT_ALL_HELD: readonly ReviewFlag[] = ['removes-side-data'];

/** How many proposals to look at before "accept all" opens. */
export const SPOT_CHECKS = 3;

/** The words the page shows for each flag. */
export const FLAG_TEXT: Readonly<Record<ReviewFlag, { label: string; detail: string }>> = {
  'removes-side-data': {
    label: 'Removes your Foundry data',
    detail: 'This replaces the Foundry data you wrote for this record. Accept it on its own.',
  },
  'beside-side-data': {
    label: 'Adds to your Foundry data',
    detail: 'This keeps the Foundry data you wrote and adds to it.',
  },
  'assumed-rule': {
    label: "Assumes a rule the text doesn't state",
    detail: "Part of this rests on a rule the record's text doesn't say. Check it against the book.",
  },
  'corrects-reading': {
    label: 'Corrects what code read from the text',
    detail: "Code built part of this from the text's own wording, and the answer changes or drops it. Compare both with the text.",
  },
  'unchecked-reading': {
    label: 'Part of it unchecked',
    detail: "The answer doesn't say whether everything code built from the text is right.",
  },
  warnings: {
    label: 'Checks raised warnings',
    detail: 'The checks passed it with warnings; they are listed below.',
  },
};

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

export interface AcceptAll {
  /** The spot check's proposals. */
  sample: string[];
  /** How many of them have a decision staged. */
  checked: number;
  /** Spot check done and something left to accept. */
  ready: boolean;
  /** What "accept all" would accept: undecided proposals, not held. */
  ids: string[];
  /** Proposals left for one-at-a-time review. */
  held: string[];
}

/** "Accept all in this family": open after the spot check, never for held proposals. */
export function acceptAll(family: ReviewFamily, staged: Staged): AcceptAll {
  const sample = spotCheck(family.items);
  const checked = sample.filter((id) => staged[id]).length;
  const open = family.items.filter(proposalOf);
  const ids = open.filter((i) => !held(i) && !staged[i.id]).map((i) => i.id);
  return {
    sample,
    checked,
    ready: sample.length > 0 && checked >= sample.length && ids.length > 0,
    ids,
    held: open.filter(held).map((i) => i.id),
  };
}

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
    overlay: accepted.length ? withAccepted(overlay, accepted) : overlay,
    accepted: accepted.length,
    rejected,
    redo,
    skipped,
  };
}

// ---- the record's text, with the quotes marked --------------------------------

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

/** `loose` (reply.ts) with each character's place in the text it came from. */
function looseMap(text: string): { s: string; at: number[] } {
  const chars: string[] = [];
  const from: number[] = [];
  for (let i = 0; i < text.length; i++)
    for (const ch of text[i].toLowerCase().replace(/[’‘]/g, "'")) {
      chars.push(/[a-z0-9'+-]/.test(ch) ? ch : ' ');
      from.push(i);
    }
  const joined = chars.join('');
  for (const m of joined.matchAll(/\bdc\b/g)) for (let k = 0; k < 2; k++) chars[m.index + k] = ' ';
  let s = '';
  const at: number[] = [];
  let space = true;
  chars.forEach((c, i) => {
    if (c === ' ') {
      if (!space) {
        s += ' ';
        at.push(from[i]);
      }
      space = true;
    } else {
      s += c;
      at.push(from[i]);
      space = false;
    }
  });
  if (s.endsWith(' ')) {
    s = s.slice(0, -1);
    at.pop();
  }
  return { s, at };
}

const looseText = (s: string) => looseMap(s).s;

export interface MarkedParagraph extends Paragraph {
  /** The paragraph in pieces; a piece with `quote` is that quote's (index into the quotes given). */
  parts: { text: string; quote?: number }[];
}

/**
 * The paragraphs with each quote's text marked. A quote may skip words
 * with an ellipsis, as the checks allow; it is found the way the checks
 * find it (case, punctuation and "DC" ignored). `missing` lists the quotes
 * not found.
 */
export function markQuotes(paras: Paragraph[], quotes: string[]): { paras: MarkedParagraph[]; missing: number[] } {
  const joined = paras.map((p) => p.text).join('\n');
  const { s, at } = looseMap(joined);
  const owner = new Array<number | undefined>(joined.length).fill(undefined);
  const missing: number[] = [];
  quotes.forEach((q, qi) => {
    const pieces = q.split(/\.\.\.|…/).map(looseText).filter(Boolean);
    if (!pieces.length) {
      missing.push(qi);
      return;
    }
    let from = 0;
    const spans: [number, number][] = [];
    for (const p of pieces) {
      const i = s.indexOf(p, from);
      if (i < 0) {
        missing.push(qi);
        return;
      }
      spans.push([at[i], at[i + p.length - 1] + 1]);
      from = i + p.length;
    }
    for (const [a, b] of spans) for (let k = a; k < b; k++) owner[k] ??= qi;
  });
  const out: MarkedParagraph[] = [];
  let offset = 0;
  for (const p of paras) {
    const parts: MarkedParagraph['parts'] = [];
    for (let k = 0; k < p.text.length; k++) {
      const q = owner[offset + k];
      const last = parts.at(-1);
      if (last && last.quote === q) last.text += p.text[k];
      else parts.push(q === undefined ? { text: p.text[k] } : { text: p.text[k], quote: q });
    }
    out.push({ ...p, parts });
    offset += p.text.length + 1;
  }
  return { paras: out, missing };
}

// ---- before and after ---------------------------------------------------------

export interface MarkedLine {
  text: string;
  /** Not on the other side: removed (before) or new (after). */
  changed: boolean;
}

/** The dry run's lines, each marked when the other side doesn't have it. */
export function lineChanges(before: string[] = [], after: string[] = []): { before: MarkedLine[]; after: MarkedLine[] } {
  const mark = (list: string[], other: string[]): MarkedLine[] => {
    const left = new Map<string, number>();
    for (const l of other) left.set(l, (left.get(l) ?? 0) + 1);
    return list.map((text) => {
      const n = left.get(text) ?? 0;
      if (n > 0) {
        left.set(text, n - 1);
        return { text, changed: false };
      }
      return { text, changed: true };
    });
  };
  return { before: mark(before, after), after: mark(after, before) };
}

// ---- copy-paste ----------------------------------------------------------------

/** A call file's prompt, without the notes for an agent around it (`callFileText`). */
export function promptFromCallFile(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length && (/^<!--.*-->\s*$/.test(lines[i]) || !lines[i].trim())) i++;
  return lines.slice(i).join('\n').trimEnd();
}
