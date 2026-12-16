/**
 * engine/intake/fixes.ts — deterministic fixes: problems in a brew the
 * intake can see and mend without a model, proposed through the same
 * review, accept and overlay path as the model's native fields (so they are
 * reviewed, and "apply to file" can write them into the creator's JSON).
 *
 * THE ONE FIX TODAY: roll headers (2026-12-15, PIPELINE.md "Still
 * open"). 5etools rolls a table's first column only when its header is the
 * dice alone ("d100", "{@dice d100}", or dice and a trailing variable,
 * "d20 + Level"): upstream `RollerUtil.getColRollType`. A header like
 * "Roll (d100)", "Roll ({@dice d100})", "d20 Roll" or "Roll: d6" reads as
 * plain text, so the table can't be rolled on the site. The fix proposes
 * the plain dice ("d100") as the header, for `table` records and every
 * table inside a record's entries (an adventure's or book's text too,
 * whose records are named by id).
 *
 * AND ITS INFERRED SIBLING (2026-12-15): a first column headed just
 * "Roll" (or "Die", "Dice roll"…, no dice named) whose rows are numbers or
 * ranges covering 1 to N in order, with no gap or overlap, gets "dN" for
 * any N ("d82" is dice to 5etools too). Its own family, "Table roll
 * headers (dice worked out from the rows)", so review sees it was worked
 * out. Rows that don't cover 1 to N: left alone.
 *
 * HOW IT RIDES THE RUN
 *   - Each brew record with such headers is one fix record per kind of
 *     fix, keyed as the record plus `fix: 'roll-header'` or `'roll-dice'`
 *     (state.ts), so it sits beside the model's proposal for the same
 *     record rather than replacing it.
 *   - `fixStep` makes one call of kind `fix` per kind of fix, for the fix
 *     records the run hasn't settled (`planRun`, as the gate's records),
 *     with its reply and its checked result written at once: no model,
 *     nothing to check. The review page shows each as its own family.
 *   - Each edit names the header it replaces (`NativeEdit.from`), so the
 *     overlay applies it only while that header is still there (the table's
 *     place in `entries` moves when the creator edits the record).
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { ID_NAMED } from './overlay.ts';
import type { NativeEdit } from './reply.ts';
import type { IntakeCallMeta, IntakeResultFile, IntakeResultRecord } from './review.ts';
import {
  callId,
  markReplied,
  markSent,
  planRun,
  recordHash,
  recordKeyId,
  type IntakeRecordKey,
  type IntakeState,
} from './state.ts';

/** The kind of a call of deterministic fixes. */
export const FIX_KIND = 'fix';
export const ROLL_HEADER_FIX = 'roll-header';
/** A bare "Roll" header whose rows say the dice (2026-12-15). */
export const ROLL_DICE_FIX = 'roll-dice';
const FIX_TEMPLATE = 'fix-1';

// ---- roll headers ----------------------------------------------------------------

const DICE = String.raw`\d*\s*d\s*(?:\d+|%)(?:\s*[-+]\s*(?:\d*\s*d\s*\d+|\d+))*`;
const PLAIN_DICE = new RegExp(`^${DICE}$`, 'i');
/** Upstream's "dice, then a trailing variable" (`_REGEX_ROLLABLE_COL_LABEL`). */
const DICE_VARIABLE = new RegExp(`^${DICE}\\s*[-+/*^×÷]\\s*[a-zA-Z0-9 ]+$`, 'i');
const WRAPPED = [
  new RegExp(`^roll\\s*\\(\\s*(${DICE})\\s*\\)$`, 'i'), // Roll (d100)
  new RegExp(`^roll\\s*[:-]?\\s*(${DICE})$`, 'i'), // Roll d100, Roll: d100
  new RegExp(`^(${DICE})\\s*[:-]?\\s*roll$`, 'i'), // d100 Roll
  new RegExp(`^(${DICE})\\s*\\(\\s*roll\\s*\\)$`, 'i'), // d100 (Roll)
];

/** `{@dice d100}` → its expression; other tags → their text. */
function untagged(s: string): string {
  return s
    .replace(/\{@dice ([^}|]+)(?:\|[^}]*)?\}/gi, '$1')
    .replace(/\{@\w+ ([^}|]*)(?:\|[^}]*)?\}/g, '$1')
    .trim();
}

/** Whether 5etools reads `label` as a rollable column (its `getColRollType`, for the shapes a brew writes). */
export function rollableHeader(label: string): boolean {
  const t = label.trim();
  const tag = /^\{@dice ([^}|]+)(?:\|[^}]*)?\}$/i.exec(t);
  if (tag) return tag[1].split(';').every((p) => PLAIN_DICE.test(p.trim()) || DICE_VARIABLE.test(p.trim()));
  const plain = untagged(t);
  return PLAIN_DICE.test(plain) || DICE_VARIABLE.test(plain);
}

/**
 * The plain dice a first-column header means when 5etools won't read it as
 * dice ("Roll (d100)" → "d100"); null when it's read already or names no dice.
 */
export function rollHeaderDice(label: unknown): string | null {
  if (typeof label !== 'string' || !label.trim() || rollableHeader(label)) return null;
  const plain = untagged(label);
  for (const re of WRAPPED) {
    const m = re.exec(plain);
    if (m) return m[1].replace(/\s+/g, '').replace(/D/g, 'd');
  }
  return null;
}

/** A header to fix: where it is in the record, what it says, the dice it should say. */
export interface RollHeaderSpot {
  /** Dotted path from the record to the header (`entries.2.colLabels.0`). */
  field: string;
  from: string;
  to: string;
  /** The table's caption or name, for review. */
  table: string;
}

/** The headers no dice are named in, that a table's rows can say the dice for. */
const BARE_ROLL = /^(roll|rolls|roll result|die|dice|die roll|dice roll|d)$/i;

/** A first-column cell as the range it covers: `"5"`, `"01-10"`, `"91–00"`, a number, or a `cell` with `roll`. */
export function rowRange(cell: unknown): [number, number] | null {
  if (typeof cell === 'number') return Number.isInteger(cell) ? [cell, cell] : null;
  if (isObj(cell)) {
    const roll = isObj(cell.roll) ? cell.roll : null;
    if (!roll) return null;
    if (typeof roll.exact === 'number') return [roll.exact, roll.exact];
    if (typeof roll.min === 'number' && typeof roll.max === 'number') return [roll.min, roll.max];
    return null;
  }
  if (typeof cell !== 'string') return null;
  const t = untagged(cell).replace(/[–—−]/g, '-');
  const one = /^(\d+)$/.exec(t);
  // "00" is a d100's 100.
  const n = (s: string) => (/^0+$/.test(s) ? 100 : Number(s));
  if (one) return [n(one[1]), n(one[1])];
  const two = /^(\d+)\s*-\s*(\d+)$/.exec(t);
  return two ? [n(two[1]), n(two[2])] : null;
}

/**
 * The dice a table's rows say, when they cover 1 to N in order with no gap
 * or overlap ("1", "2-5", "6-82" → "d82"); null otherwise.
 */
export function rowsDice(rows: unknown): string | null {
  if (!Array.isArray(rows) || rows.length < 2) return null;
  let next = 1;
  for (const row of rows) {
    const cells = Array.isArray(row) ? row : isObj(row) && Array.isArray(row.row) ? row.row : null;
    const r = cells ? rowRange(cells[0]) : null;
    if (!r || r[0] !== next || r[1] < r[0]) return null;
    next = r[1] + 1;
  }
  return next - 1 >= 2 ? `d${next - 1}` : null;
}

/**
 * The dice for a first header that names none ("Roll"), from the table's
 * rows; null when the header names dice, isn't a bare roll header, or the
 * rows don't cover 1 to N. 5etools reads "dN" for any N as dice.
 */
export function inferredRollDice(label: unknown, rows: unknown): string | null {
  if (typeof label !== 'string' || !BARE_ROLL.test(untagged(label).replace(/[:.]$/, '').trim())) return null;
  return rowsDice(rows);
}

/** Every table in `record` (itself, for a `table` record) whose first header `rule` would rewrite. */
function tableSpots(record: Obj, rule: (table: Obj) => string | null): RollHeaderSpot[] {
  const out: RollHeaderSpot[] = [];
  const walk = (v: unknown, path: string[]) => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, [...path, String(i)]));
      return;
    }
    if (!isObj(v)) return;
    if (Array.isArray(v.colLabels) && Array.isArray(v.rows)) {
      const to = rule(v);
      if (to)
        out.push({
          field: [...path, 'colLabels', '0'].join('.'),
          from: v.colLabels[0] as string,
          to,
          table: String(v.caption ?? v.name ?? (path.length ? 'a table' : record.name ?? 'the table')),
        });
    }
    for (const [k, x] of Object.entries(v))
      if (!k.startsWith('foundry') && k !== '_foundryMerge' && (isObj(x) || Array.isArray(x))) walk(x, [...path, k]);
  };
  walk(record, []);
  return out;
}

/** Every table in `record` whose first header names dice 5etools won't read ("Roll (d100)"). */
export const rollHeaderSpots = (record: Obj): RollHeaderSpot[] =>
  tableSpots(record, (t) => rollHeaderDice((t.colLabels as unknown[])[0]));

/** Every table in `record` headed "Roll" (no dice) whose rows cover 1 to N. */
export const rollDiceSpots = (record: Obj): RollHeaderSpot[] =>
  tableSpots(record, (t) => inferredRollDice((t.colLabels as unknown[])[0], t.rows));

// ---- fix records ----------------------------------------------------------------------

/** Top-level brew arrays that hold no records to fix. */
const NOT_RECORDS = /^(_|foundry)/;
const EXTRA_KEY_FIELDS = ['className', 'classSource', 'level', 'subclassShortName', 'subclassSource', 'raceName', 'raceSource'] as const;

/** A record's key as the overlay finds it again (`findRecord`): name, source, and its parent's fields. */
export function brewRecordKey(prop: string, rec: Obj): IntakeRecordKey | null {
  // An adventure's or book's text is named by its id (overlay.ts `ID_NAMED`).
  const name = ID_NAMED.has(prop) && rec.name === undefined ? rec.id : rec.name;
  if (typeof name !== 'string' || !name || typeof rec.source !== 'string') return null;
  const key: IntakeRecordKey = { prop, name, source: rec.source };
  for (const f of EXTRA_KEY_FIELDS) {
    const v = rec[f];
    if (f === 'level' ? typeof v === 'number' : typeof v === 'string' && v) (key as unknown as Obj)[f] = v;
  }
  return key;
}

/** A fix's record without its fix: the brew record's own id. */
export const fixBaseId = (key: IntakeRecordKey): string => {
  const { fix: _f, ...rest } = key;
  return recordKeyId(rest);
};

export interface FixProposal {
  id: string;
  key: IntakeRecordKey;
  /** `recordHash` of the brew record as written. */
  hash: string;
  native: NativeEdit[];
  why: string;
  before: string[];
  after: string[];
}

interface FixKind {
  name: string;
  label: string;
  spots: (record: Obj) => RollHeaderSpot[];
  why: (spots: RollHeaderSpot[]) => string;
}

const tables = (n: number) => (n === 1 ? 'A table' : `${n} tables`);

/** The deterministic fixes, each its own review family. */
export const FIX_KINDS: readonly FixKind[] = [
  {
    name: ROLL_HEADER_FIX,
    label: 'Table roll headers',
    spots: rollHeaderSpots,
    why: (s) =>
      `${tables(s.length)} here ${s.length === 1 ? 'has' : 'have'} a first column headed like "${s[0].from}". 5etools rolls a table only when that header is the dice alone, so on the site ${s.length === 1 ? "it can't" : "they can't"} be rolled. The fix puts the plain dice ("${s[0].to}") there.`,
  },
  {
    name: ROLL_DICE_FIX,
    label: 'Table roll headers (dice worked out from the rows)',
    spots: rollDiceSpots,
    why: (s) =>
      `${tables(s.length)} here ${s.length === 1 ? 'is' : 'are'} headed "${s[0].from}" with no dice named, so 5etools can't roll ${s.length === 1 ? 'it' : 'them'}. The rows run from 1 to ${s[0].to.slice(1)} with no gaps, so the dice is ${s[0].to}; the fix puts "${s[0].to}" there. Check the rows are meant to be rolled.`,
  },
];

/** The fixes of one kind a brew needs, one per record with such tables. */
function kindFixes(brew: Obj, kind: FixKind): FixProposal[] {
  const out: FixProposal[] = [];
  const seen = new Set<string>();
  for (const [prop, list] of Object.entries(brew)) {
    if (NOT_RECORDS.test(prop) || !Array.isArray(list)) continue;
    for (const rec of list) {
      if (!isObj(rec)) continue;
      const spots = kind.spots(rec);
      if (!spots.length) continue;
      const base = brewRecordKey(prop, rec);
      if (!base) continue;
      const key: IntakeRecordKey = { ...base, fix: kind.name };
      const id = recordKeyId(key);
      // A second record with the same key can't be told apart by the overlay.
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        key,
        hash: recordHash(rec),
        native: spots.map((s) => ({ field: s.field, value: s.to, from: s.from, quote: s.from })),
        why: kind.why(spots),
        before: spots.map((s) => `${s.table}: first column "${s.from}" (not rollable)`),
        after: spots.map((s) => `${s.table}: first column "${s.to}" (rollable)`),
      });
    }
  }
  return out;
}

/** The roll-header fixes a brew needs ("Roll (d100)" → "d100"), one per record with such tables. */
export const rollHeaderFixes = (brew: Obj): FixProposal[] => kindFixes(brew, FIX_KINDS[0]);

/** The inferred-dice fixes a brew needs ("Roll" over rows 1-82 → "d82"). */
export const rollDiceFixes = (brew: Obj): FixProposal[] => kindFixes(brew, FIX_KINDS[1]);

/** Every deterministic fix a brew needs. */
export const brewFixes = (brew: Obj): FixProposal[] => FIX_KINDS.flatMap((k) => kindFixes(brew, k));

// ---- the fix call --------------------------------------------------------------------

export interface FixStep {
  meta: IntakeCallMeta;
  /** `calls/<id>.md`: a note that no answer is needed. */
  callText: string;
  /** `replies/<id>.json`: the fixes, as a reply. */
  reply: string;
  /** `results/<id>.json`: already checked. */
  result: IntakeResultFile;
  /** The state with the fix records sent and replied. */
  state: IntakeState;
}

/**
 * The fixes the run hasn't settled (new, or the record changed since), as
 * one call per kind of fix, answered and checked already; empty when there
 * are none. Settled ones (proposed, accepted, rejected and unchanged) are
 * left alone, as `planRun` leaves the gate's records. Each step's `state`
 * includes the steps before it: save the last.
 */
export function fixStep(
  brew: Obj,
  state: IntakeState,
  opts: { now: string; existing?: ReadonlyMap<string, string> },
): FixStep[] {
  const out: FixStep[] = [];
  let next = state;
  for (const kind of FIX_KINDS) {
    const step = kindStep(kind, kindFixes(brew, kind), next, opts);
    if (!step) continue;
    out.push(step);
    next = step.state;
  }
  return out;
}

function kindStep(
  kind: FixKind,
  all: FixProposal[],
  state: IntakeState,
  opts: { now: string; existing?: ReadonlyMap<string, string> },
): FixStep | null {
  const plan = planRun(
    state,
    all.map((f) => ({ key: f.key, hash: f.hash })),
  );
  const send = new Set(plan.send.map((g) => recordKeyId(g.key)));
  const fixes = all.filter((f) => send.has(f.id));
  if (!fixes.length) return null;
  const id = callId(FIX_KIND, fixes.map((f) => ({ id: f.id, hash: f.hash })), `${FIX_TEMPLATE}:${kind.name}`);
  const meta: IntakeCallMeta = {
    id,
    kind: FIX_KIND,
    label: kind.label,
    families: [`${FIX_KIND}:${kind.name}`],
    records: fixes.map((f) => ({ id: f.id, key: f.key, hash: f.hash, reasons: [kind.name], gaps: [] })),
    tokens: 0,
    dnd5e: '',
    template: FIX_TEMPLATE,
    createdAt: opts.existing?.get(id) ?? opts.now,
  };
  const records: IntakeResultRecord[] = fixes.map((f) => ({
    id: f.id,
    key: f.key,
    verdict: 'change',
    why: f.why,
    errors: [],
    warnings: [],
    flags: [],
    native: f.native,
    leftOut: [],
    quotes: [],
    proposed: {},
    before: f.before,
    after: f.after,
  }));
  const reply = `\`\`\`json\n${JSON.stringify(
    { records: fixes.map((f) => ({ key: f.key, verdict: 'change', why: f.why, native: f.native })) },
    null,
    2,
  )}\n\`\`\`\n`;
  const callText = [
    `<!-- intake call ${id}: ${meta.label}; ${fixes.length} record(s). -->`,
    '<!-- Deterministic fixes the manager made itself: no model, and no reply to write (it is written already). -->',
    '',
    `${kind.label}: 5etools rolls a table's first column only when its header is the dice alone. The fix rewrites each header below to the plain dice. Review them on the Prepare for Foundry page.`,
    '',
    ...fixes.flatMap((f) => f.native.map((n) => `- ${f.key.name} (${f.key.prop}) ${n.field}: "${String(n.from)}" → "${String(n.value)}"`)),
    '',
  ].join('\n');
  let next = markSent(
    state,
    { id, sentAt: opts.now, transport: FIX_KIND },
    fixes.map((f) => ({ key: f.key, hash: f.hash })),
  );
  next = markReplied(next, id, fixes.map((f) => ({ id: f.id, outcome: 'change' as const })), opts.now);
  return {
    meta,
    callText,
    reply,
    result: { call: id, checkedAt: opts.now, errors: [], records },
    state: next,
  };
}
