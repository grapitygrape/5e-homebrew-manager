/**
 * engine/intake/reply.ts — a model's reply to one call, checked and turned
 * into what the overlay holds (docs/intake/PROMPTS.md sections 3 and 5).
 *
 * STAGES (this file does the first three; dry-run.ts the fourth)
 *   1. Parse: the fenced JSON; every record asked about comes back once,
 *      keyed exactly.
 *   2. Static checks: quotes are in the record's text; dice are in the text;
 *      "half" only when the text says half; enums, change keys (old names
 *      rewritten through SHIM_FIELDS) and formula variables against the
 *      reference data; ids name the converter's activities; effect links
 *      resolve; no activities on loot; native fields from the kind's list;
 *      options name the record's own sub-entries; scale identifiers new.
 *   3. Schema: the side-data entry and each native edit against the brew
 *      schema, through a validator passed in (the engine holds no schemas).
 *
 * OUTPUT per record: the verdict, the side-data entry (partials merged over
 * the converter's activities, `_merge` set so the converter's other
 * activities stay, defaults pruned), native edits, options, scales, what was
 * left out, and flags review shows (removes the creator's side data, uses
 * a rule the text doesn't state). Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import type { IntakeReference } from '../json-renderer/foundry/intake/types.ts';
import { pruneDefaults, sideEntryKeys, type RecordDoc } from './reading.ts';
import { recordKeyId, type IntakeRecordKey } from './state.ts';
import { NATIVE_FIELDS } from './templates.ts';

/** What the checks need to know about one record asked about. */
export interface ReplyInput {
  id: string;
  key: IntakeRecordKey;
  /** The side-data array its entry goes in. */
  sideKey: string;
  /** All the text quotes may come from (the record, and for a species or
   * background its traits'). */
  quoteText: unknown;
  /** The record as written in the brew (native edits are checked on a copy). */
  raw?: Obj;
  /** Its document, when the converter wrote one. */
  doc?: RecordDoc;
  /** `@scale.…` names the CONTEXT gave. */
  scales: ReadonlySet<string>;
  /** The record has the creator's own side data. */
  hasSideData: boolean;
}

export type ReviewFlag =
  /** The proposal removes the creator's side data: never accepted with "accept all". */
  | 'removes-side-data'
  /** It joins the creator's side data rather than the converter's reading. */
  | 'beside-side-data'
  /** It uses a rule the text doesn't state (leftOut "assumed"). */
  | 'assumed-rule'
  /** The checks had warnings. */
  | 'warnings';

export interface NativeEdit {
  /** A dotted path in the record (`skillProficiencies`, `entries.2.colLabels.0`). */
  field: string;
  value: unknown;
  quote: string;
  /**
   * The value the edit replaces, when it must still be there for the edit to
   * apply (a deterministic fix inside `entries`, whose place moves when the
   * creator edits the record). Unset: applies whatever is there.
   */
  from?: unknown;
  /** When "apply to file" wrote it into the brew (ISO time); the overlay no longer applies it. */
  written?: string;
}

export interface CheckedRecord {
  id: string;
  key: IntakeRecordKey;
  verdict: 'keep' | 'change' | 'invalid';
  why: string;
  errors: string[];
  warnings: string[];
  flags: ReviewFlag[];
  sideData?: 'keep' | 'remove';
  /** The side-data array and entry an accept writes to the overlay. */
  side?: { array: string; entry: Obj };
  native?: NativeEdit[];
  options?: Obj[];
  scales?: Obj[];
  leftOut: Obj[];
  /** Each quote beside what it produced, for review. */
  quotes: { what: string; quote: string }[];
  /** Activities and effects as the model wrote them, before merging. */
  proposed: { activities?: Obj[]; effects?: Obj[]; system?: Obj; type?: string };
}

export interface CheckOptions {
  /** The brew schema, as a function: a mini brew in, messages out. */
  validate?: (doc: Obj) => string[];
  /** The brew's `_meta`, for the schema's mini brews. */
  meta?: Obj;
}

// ---- parse ---------------------------------------------------------------

/**
 * A reply's JSON, whatever its shape: the fenced block, or the whole text if
 * it is JSON. `viaBraces` is set when only the outermost braces parsed.
 */
function readJson(text: string): { value?: unknown; viaBraces?: true; error?: string } {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fenced ? fenced[1] : text;
  try {
    return { value: JSON.parse(body.trim()) as unknown };
  } catch {
    // Prose around an unfenced object, or a trailing comma: the outermost
    // braces, commas before a closing bracket dropped.
    const a = body.indexOf('{');
    const b = body.lastIndexOf('}');
    if (a >= 0 && b > a)
      try {
        return { value: JSON.parse(body.slice(a, b + 1).replace(/,\s*([}\]])/g, '$1')) as unknown, viaBraces: true };
      } catch {
        /* fall through */
      }
    return { error: 'the reply is not a JSON object in a ```json fence' };
  }
}

/** A reply's JSON value, of any shape (the caller checks what it holds). */
export function parseJsonReply(text: string): { value?: unknown; error?: string } {
  const { value, error } = readJson(text);
  return error ? { error } : { value };
}

/** A reply's JSON: the fenced object, or the whole text if it is JSON. */
export function parseReplyText(text: string): { reply?: Obj; error?: string } {
  const { value: v, viaBraces, error } = readJson(text);
  if (error) return { error };
  if (viaBraces)
    return isObj(v) && Array.isArray(v.records)
      ? { reply: v }
      : { error: 'the reply is not a JSON object in a ```json fence' };
  if (isObj(v) && Array.isArray(v.records)) return { reply: v };
  if (Array.isArray(v)) return { reply: { records: v } };
  return { error: 'the reply has no "records" list' };
}

/** A pasted reply, as the text to keep in the call's reply file; or why not. */
export function ingestPastedReply(text: string): { text?: string; error?: string } {
  const { reply, error } = parseReplyText(text);
  if (!reply) return { error };
  return { text: `\`\`\`json\n${JSON.stringify(reply, null, 2)}\n\`\`\`\n` };
}

// ---- text --------------------------------------------------------------------

const ABILITY_NAMES: Record<string, string> = {
  str: 'Strength', dex: 'Dexterity', con: 'Constitution',
  int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma',
};
const ORDINALS = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth'];

/** {@atk mw,rw} / {@atkr m}: "Melee or Ranged Weapon Attack:", "Melee Attack Roll:" (the renderer's attackTagToFull, simplified). */
function attackLabel(tags: string, roll: boolean): string {
  const groups = tags.toLowerCase().split(',').map((g) => g.trim()).filter(Boolean);
  const kind = (g: string) =>
    `${g.includes('m') ? 'Melee ' : g.includes('r') ? 'Ranged ' : g.includes('g') ? 'Magical ' : g.includes('a') ? 'Area ' : ''}${g.includes('w') ? 'Weapon ' : g.includes('s') ? 'Spell ' : g.includes('p') ? 'Power ' : ''}`;
  const types = groups.map((g) => (g.includes('m') ? 'Melee' : g.includes('r') ? 'Ranged' : kind(g).trim()));
  const method = kind(groups.at(-1) ?? '').replace(/^(Melee|Ranged|Magical|Area) /, '');
  return `${types.join(' or ')} ${method}${roll ? 'Attack Roll:' : 'Attack:'}`.replace(/\s+/g, ' ');
}

/** The 2024 statblock shorthands as the site shows them ({@actSave con} →
 * "Constitution Saving Throw:", {@actSaveFail} → "Failure:"…); null for other tags. */
function statblockTag(tag: string, first: string): string | null {
  switch (tag) {
    case 'actSave': return `${ABILITY_NAMES[first.trim().toLowerCase()] ?? first} Saving Throw:`;
    case 'actSaveFail': return `${first.trim() ? `${ORDINALS[Number(first)] ?? first} ` : ''}Failure:`;
    case 'actSaveFailBy': return `Failure by ${first} or More:`;
    case 'actSaveSuccess': return 'Success:';
    case 'actSaveSuccessOrFail': return 'Failure or Success:';
    case 'actTrigger': return 'Trigger:';
    case 'actResponse': return first.includes('d') ? 'Response\u2014' : 'Response:';
    case 'm': return 'Miss: ';
    case 'hom': return 'Hit or Miss: ';
    case 'atk': return attackLabel(first, false);
    case 'atkr': return attackLabel(first, true);
    default: return null;
  }
}

/** Tags to their display text: `{@dc 15}` → "DC 15", `{@spell fire bolt|xphb}` → "fire bolt",
 * `{@actSaveFail}` → "Failure:". */
export function untag(s: string): string {
  let prev: string;
  let out = s;
  do {
    prev = out;
    out = out.replace(/\{@(\w+)\s*([^{}]*?)\}/g, (_m, tag: string, body: string) => {
      const p = body.split('|');
      // Most tags show their third part when it's there; a book or
      // adventure link's third part is a chapter, a quick reference's
      // display text is its fifth.
      const shown = /^(adventure|book|adventureFluff|bookFluff|filter|footnote|link|5etools)$/.test(tag)
        ? p[0]
        : tag === 'quickref'
          ? p[4] || p[0]
          : p.length > 2 && p[2]
            ? p[2]
            : p[0];
      if (tag === 'dc') return `DC ${shown}`;
      if (tag === 'hit') return `+${shown}`;
      if (tag === 'recharge') return `(Recharge ${shown || 6})`;
      if (tag === 'h') return 'Hit: ';
      const statblock = statblockTag(tag, p[0]);
      if (statblock != null) return statblock;
      return shown;
    });
  } while (out !== prev);
  return out;
}

/** Text compared loosely: tags shown, lower case, punctuation and "DC" dropped. */
export function loose(s: string): string {
  return untag(s)
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'+\-]+/g, ' ')
    .replace(/\bdc\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const strings = (v: unknown): string[] =>
  typeof v === 'string'
    ? [v]
    : Array.isArray(v)
      ? v.flatMap(strings)
      : isObj(v)
        ? Object.values(v).flatMap(strings)
        : [];

/** Whether `quote` is in `text` (an ellipsis may skip words). */
export function quoteIn(quote: string, text: string): boolean {
  const pieces = quote
    .split(/\.\.\.|…/)
    .map(loose)
    .filter(Boolean);
  if (!pieces.length) return false;
  let at = 0;
  for (const p of pieces) {
    const i = text.indexOf(p, at);
    if (i < 0) return false;
    at = i + p.length;
  }
  return true;
}

// ---- checks ------------------------------------------------------------------

const ACTIVITY_TYPES = [
  'attack', 'save', 'check', 'damage', 'heal', 'utility', 'cast', 'summon',
  'enchant', 'transform', 'teleport', 'forward',
];
/** Fields every activity type shares; the rest belong to its type. */
const SHARED_FIELDS = [
  'type', 'name', 'activation', 'consumption', 'range', 'target', 'duration',
  'uses', 'effects', 'foundryId', 'description', 'visibility',
];
const FORMULA_REFS = [
  /^@mod$/, /^@prof$/, /^@scaling$/, /^@item\.(uses\.(max|spent|value)|level|quantity)$/,
  /^@abilities\.(str|dex|con|int|wis|cha)\.(mod|value)$/, /^@attributes\.spell\.(mod|dc)$/,
  /^@attributes\.prof$/, /^@details\.(level|cr)$/, /^@classes\.[a-z0-9-]+\.levels$/,
  /^@scale\.[a-z0-9-]+\.[a-z0-9-]+$/,
];
const DOC_TYPES = ['consumable', 'equipment', 'weapon', 'tool', 'loot', 'container'];
const NO_ACTIVITIES = new Set(['loot', 'container', 'backpack']);

const clone = <T>(v: T): T => structuredClone(v);

/** A converter's activity as side data writes it: its links to effects by
 * `foundryId` (the schema's name), not `_id`. */
function asSideActivity(a: Obj): Obj {
  const out = pruneDefaults(clone(a)) as Obj;
  delete out._id;
  if (Array.isArray(out.effects))
    out.effects = out.effects.filter(isObj).map(({ _id, ...rest }) => ({ foundryId: String(_id ?? rest.foundryId ?? ''), ...rest }));
  return out;
}
const mergeOver = (a: Obj, b: Obj): Obj => {
  for (const [k, v] of Object.entries(b)) a[k] = isObj(v) && isObj(a[k]) ? mergeOver(a[k] as Obj, v) : clone(v);
  return a;
};

class Checker {
  errors: string[] = [];
  warnings: string[] = [];
  refs: IntakeReference;
  text: string;
  scales: Set<string>;
  constructor(refs: IntakeReference, text: string, scales: Set<string>) {
    this.refs = refs;
    this.text = text;
    this.scales = scales;
  }
  enumIs(where: string, v: unknown, list: readonly string[]) {
    if (v == null || v === '') return;
    if (!list.includes(String(v)))
      this.errors.push(`${where}: "${String(v)}" isn't one of dnd5e's (${list.slice(0, 8).join(', ')}${list.length > 8 ? '…' : ''})`);
  }
  formula(where: string, f: unknown) {
    if (f == null || f === '') return;
    const s = String(f);
    for (const ref of s.match(/@[\w.-]+/g) ?? []) {
      if (!FORMULA_REFS.some((r) => r.test(ref))) this.errors.push(`${where}: formula variable ${ref} isn't one dnd5e has here`);
      else if (ref.startsWith('@scale.') && !this.scales.has(ref))
        this.errors.push(`${where}: ${ref} isn't one of the CONTEXT's scale values or a scale this reply adds`);
    }
    const bare = s
      .replace(/@[\w.-]+/g, '1')
      .replace(/\b(floor|ceil|max|min|round|abs)\b/g, '')
      .replace(/\d+d\d+/g, '1')
      // A die count worked out in brackets, as dnd5e's own packs write it:
      // "(@item.level)d6", "(1 + @abilities.wis.mod)d8".
      .replace(/\)d\d+/g, ')')
      // A die size in brackets, which Foundry's dice grammar takes too: "1d(6 + 2)".
      .replace(/(\d|\))d\(/g, '$1*(');
    if (!/^[\d\s+\-*/().,]*$/.test(bare)) this.errors.push(`${where}: formula "${s}" has something that isn't a number, dice or a function`);
  }
  damage(where: string, parts: unknown) {
    const e = this.refs.enums;
    for (const [i, p] of (Array.isArray(parts) ? parts : []).entries()) {
      if (!isObj(p)) continue;
      const w = `${where} part ${i + 1}`;
      const n = Number(p.number);
      const d = Number(p.denomination);
      if (n && d && !this.text.includes(`${n}d${d}`)) this.errors.push(`${w}: ${n}d${d} isn't in the record's text`);
      for (const t of Array.isArray(p.types) ? p.types : []) this.enumIs(`${w} type`, t, [...e.damage, ...e.healing]);
      this.formula(`${w} bonus`, p.bonus);
      if (isObj(p.custom) && p.custom.enabled) this.formula(`${w} formula`, p.custom.formula);
      if (isObj(p.scaling)) this.enumIs(`${w} scaling`, p.scaling.mode, ['whole', 'half']);
    }
  }
}

/** A change key's current name (SHIM_FIELDS), and whether dnd5e's content uses it. */
function keyPatterns(refs: IntakeReference): RegExp[] {
  const e = refs.enums;
  const abl = e.abilities.slice(0, 6).join('|');
  return refs.keys.map(
    (k) =>
      new RegExp(
        `^${k
          .replace(/[.[\]]/g, (c) => `\\${c}`)
          .replace('<abl>', `(${abl})`)
          .replace('<skl>', `(${e.skills.join('|')})`)
          .replace('<move>', `(${e.movement.join('|')})`)
          .replace('<sense>', `(${e.senses.join('|')})`)
          .replace('<atk>', '(mwak|rwak|msak|rsak)')}$`,
      ),
  );
}

/** Named sub-entries anywhere inside a record. */
function namedEntries(v: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => namedEntries(x, out));
  else if (isObj(v)) {
    if (typeof v.name === 'string') out.add(v.name.toLowerCase());
    for (const k of ['entries', 'items', 'entry']) if (k in v) namedEntries(v[k], out);
  }
  return out;
}

/** A dotted path's value; a number segment indexes an array (`entries.2.colLabels.0`). */
export const getPath = (o: Obj, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>((at, k) => (isObj(at) || Array.isArray(at) ? (at as Obj)[k] : undefined), o);
/** Set a dotted path's value, making objects on the way; arrays on the way are kept and indexed. */
export const setPath = (o: Obj, path: string, v: unknown): void => {
  const parts = path.split('.');
  let at = o;
  for (const k of parts.slice(0, -1)) {
    if (!isObj(at[k]) && !Array.isArray(at[k])) at[k] = {};
    at = at[k] as Obj;
  }
  at[parts[parts.length - 1]] = v;
};

/**
 * Check one call's reply against the records it asked about. Records the
 * reply leaves out, or names wrongly, come back `invalid`.
 */
export function checkReply(
  reply: Obj,
  inputs: ReplyInput[],
  refs: IntakeReference,
  opts: CheckOptions = {},
): { records: CheckedRecord[]; errors: string[] } {
  const callErrors: string[] = [];
  const byId = new Map(inputs.map((r) => [r.id, r]));
  const seen = new Set<string>();
  const out: CheckedRecord[] = [];
  const shim = refs.shim;
  const patterns = keyPatterns(refs);
  const e = refs.enums;
  const ABL = e.abilities.slice(0, 6);
  // Scale identifiers added in this call, so two records can't add the same one.
  const added = new Set<string>();

  for (const [n, r] of (Array.isArray(reply.records) ? reply.records : []).entries()) {
    if (!isObj(r) || !isObj(r.key)) {
      callErrors.push(`reply entry ${n + 1} has no key`);
      continue;
    }
    const id = recordKeyId(r.key as unknown as IntakeRecordKey);
    const input = byId.get(id);
    if (!input) {
      callErrors.push(`reply entry ${n + 1} (${String(r.key.name)}): key isn't one of the records given`);
      continue;
    }
    if (seen.has(id)) {
      callErrors.push(`reply entry ${n + 1} (${String(r.key.name)}): answered twice`);
      continue;
    }
    seen.add(id);
    out.push(checkRecord(r, input, n));
  }
  for (const input of inputs)
    if (!seen.has(input.id))
      out.push({
        id: input.id,
        key: input.key,
        verdict: 'invalid',
        why: '',
        errors: ['the reply left it out'],
        warnings: [],
        flags: [],
        leftOut: [],
        quotes: [],
        proposed: {},
      });
  return { records: out, errors: callErrors };

  function checkRecord(r: Obj, input: ReplyInput, n: number): CheckedRecord {
    const where = `${String(input.key.name)}`;
    const text = loose(strings(input.quoteText).join(' '));
    const scales = new Set(input.scales);
    const c = new Checker(refs, text, scales);
    const asked = r.verdict;
    const flags = new Set<ReviewFlag>();
    const why = typeof r.why === 'string' ? r.why : '';
    const activitiesIn = Array.isArray(r.activities) ? r.activities.filter(isObj) : [];
    const effectsIn = Array.isArray(r.effects) ? r.effects.filter(isObj) : [];
    const nativeIn = Array.isArray(r.native) ? r.native.filter(isObj) : [];
    const optionsIn = Array.isArray(r.options) ? r.options.filter(isObj) : [];
    const scalesIn = Array.isArray(r.scales) ? r.scales.filter(isObj) : [];
    const leftOut = Array.isArray(r.leftOut) ? r.leftOut.filter(isObj) : [];
    const system = isObj(r.system) ? r.system : undefined;
    const docType = typeof r.type === 'string' ? r.type : undefined;
    const sideData = r.sideData === 'keep' || r.sideData === 'remove' ? r.sideData : undefined;
    if (asked !== 'keep' && asked !== 'change') c.errors.push(`${where}: verdict "${String(asked)}" (keep or change)`);
    if (!why) c.warnings.push(`${where}: no "why"`);
    const hasChanges =
      activitiesIn.length || effectsIn.length || nativeIn.length || optionsIn.length || scalesIn.length || system || docType;
    if (asked === 'keep' && hasChanges) c.errors.push(`${where}: "keep" with changes`);
    // A "change" carrying only a note and leftOut is a keep with the wrong label (rule 2 says so); its notes stand.
    const nothing = asked === 'change' && !hasChanges && sideData !== 'remove';
    if (nothing) c.warnings.push(`${where}: "change" with nothing changed, read as "keep"`);
    const verdict = nothing ? 'keep' : asked;
    if (input.hasSideData && !sideData) c.warnings.push(`${where}: it has the creator's side data, and the reply doesn't say keep or remove`);
    if (!input.hasSideData && sideData) c.warnings.push(`${where}: "sideData" on a record with none (ignored)`);
    if (input.hasSideData && sideData === 'remove') flags.add('removes-side-data');
    if (input.hasSideData && sideData !== 'remove' && verdict === 'change') flags.add('beside-side-data');

    // Quotes.
    const quotes: { what: string; quote: string }[] = [];
    const quote = (what: string, q: unknown, needed = true) => {
      if (typeof q !== 'string' || !q.trim()) {
        if (needed) c.errors.push(`${where} ${what}: no quote`);
        return;
      }
      quotes.push({ what, quote: q });
      if (!quoteIn(q, text)) c.errors.push(`${where} ${what}: quote not in the record's text: "${q.slice(0, 90)}"`);
    };
    for (const a of activitiesIn) quote(`activity ${String(a.name ?? a.type ?? a.foundryId)}`, a.quote, !a.drop);
    for (const x of effectsIn) quote(`effect ${String(x.name)}`, x.quote);
    for (const x of nativeIn) quote(`native ${String(x.field)}`, x.quote);
    for (const x of optionsIn) quote('options', x.quote);
    for (const x of scalesIn) quote(`scale ${String(x.identifier)}`, x.quote);
    for (const x of leftOut) {
      quote('leftOut', x.quote, false);
      if (x.assumed) flags.add('assumed-rule');
    }

    const result: CheckedRecord = {
      id: input.id,
      key: input.key,
      verdict: 'invalid',
      why,
      errors: c.errors,
      warnings: c.warnings,
      flags: [],
      ...(input.hasSideData && sideData ? { sideData } : {}),
      leftOut,
      quotes,
      proposed: {
        ...(activitiesIn.length ? { activities: activitiesIn } : {}),
        ...(effectsIn.length ? { effects: effectsIn } : {}),
        ...(system ? { system } : {}),
        ...(docType ? { type: docType } : {}),
      },
    };

    const doc = input.doc;
    const finish = (): CheckedRecord => {
      result.flags = [...flags];
      if (c.warnings.length) result.flags.push('warnings');
      result.verdict = c.errors.length ? 'invalid' : verdict === 'change' || sideData === 'remove' ? 'change' : 'keep';
      return result;
    };
    if (verdict !== 'change') return finish();

    // Scales first: activities may use them.
    const featureId = doc && isObj(doc.data.system) ? String(doc.data.system.identifier ?? '') : '';
    const scaleAdv: Obj[] = [];
    for (const s of scalesIn) {
      const sid = String(s.identifier ?? '');
      const w = `${where} scale ${sid}`;
      if (!/^[a-z0-9-]+$/.test(sid)) c.errors.push(`${w}: identifier must be kebab-case letters and digits`);
      if (!featureId) c.errors.push(`${w}: the feature has no document to hold a scale`);
      const ref = `@scale.${featureId}.${sid}`;
      if (input.scales.has(ref) || added.has(ref)) c.errors.push(`${w}: ${ref} already exists`);
      added.add(ref);
      scales.add(ref);
      const type = String(s.type ?? 'number');
      c.enumIs(`${w} type`, type, ['number', 'dice', 'distance', 'string']);
      const scale: Obj = {};
      for (const [lvl, v] of Object.entries(isObj(s.scale) ? s.scale : {})) {
        if (!/^\d+$/.test(lvl) || Number(lvl) < 1 || Number(lvl) > 20) c.errors.push(`${w}: level "${lvl}"`);
        if (type === 'dice') {
          const m = /^(\d*)d(\d+)$/.exec(String(v));
          if (!m) c.errors.push(`${w}: dice "${String(v)}"`);
          else scale[lvl] = { number: Number(m[1] || 1), faces: Number(m[2]) };
        } else scale[lvl] = { value: type === 'string' ? String(v) : Number(v) };
      }
      if (!Object.keys(scale).length) c.errors.push(`${w}: no values`);
      scaleAdv.push({
        type: 'ScaleValue',
        title: String(s.title ?? sid.replace(/-/g, ' ').replace(/\b\w/g, (x) => x.toUpperCase())),
        configuration: {
          identifier: sid,
          type,
          ...(type === 'distance' ? { distance: { units: 'ft' } } : {}),
          scale,
        },
      });
    }

    // Native fields.
    const nativeOut: NativeEdit[] = [];
    const allowed = NATIVE_FIELDS[input.key.prop] ?? [];
    for (const x of nativeIn) {
      const field = String(x.field ?? '');
      const w = `${where} native ${field}`;
      if (!allowed.includes(field)) {
        c.errors.push(`${w}: not a field this record may propose (${allowed.join(', ') || 'none'})`);
        continue;
      }
      if (x.value === undefined || x.value === null) c.errors.push(`${w}: no value`);
      if (input.raw && getPath(input.raw, field) !== undefined)
        c.warnings.push(`${w}: the record already has it; the proposal replaces it`);
      nativeOut.push({ field, value: x.value, quote: String(x.quote ?? '') });
    }
    if (nativeOut.length) result.native = nativeOut;

    // Options.
    if (optionsIn.length) {
      if (!['race', 'raceFeature', 'classFeature', 'subclassFeature'].includes(input.key.prop))
        c.errors.push(`${where} options: not for a ${input.key.prop}`);
      const named = namedEntries(input.quoteText);
      for (const o of optionsIn) {
        const names = Array.isArray(o.names) ? o.names.map(String) : [];
        if (!names.length) c.errors.push(`${where} options: no names`);
        for (const nm of names)
          if (!named.has(nm.toLowerCase())) c.errors.push(`${where} options: "${nm}" isn't a named entry of the record`);
        if (o.count !== undefined && !(Number.isInteger(o.count) && Number(o.count) > 0))
          c.errors.push(`${where} options: count ${String(o.count)}`);
      }
      result.options = optionsIn;
    }
    if (scalesIn.length) result.scales = scalesIn;

    // Document type.
    const ourType = doc ? String(doc.data.type ?? '') : '';
    if (docType) {
      if (!['item', 'baseitem', 'magicvariant'].includes(input.key.prop)) c.errors.push(`${where}: "type" is for items only`);
      c.enumIs(`${where} type`, docType, DOC_TYPES);
    }
    const finalType = docType ?? ourType;
    if (activitiesIn.some((a) => !a.drop) && NO_ACTIVITIES.has(finalType))
      c.errors.push(`${where}: activities on a ${finalType} item, which dnd5e gives no activities; set the record's "type" to one that can hold them`);

    // Activities, merged over the converter's.
    const ours: Record<string, Obj> = doc && isObj(doc.data.system) && isObj(doc.data.system.activities)
      ? (doc.data.system.activities as Record<string, Obj>)
      : {};
    const ourEffects = doc && Array.isArray(doc.data.effects) ? doc.data.effects.filter(isObj) : [];
    const effIds = new Set<string>([
      ...effectsIn.map((x) => String(x.foundryId ?? '')),
      ...ourEffects.map((x) => String(x._id)),
    ]);
    const activities: Obj[] = [];
    let dropping = false;
    const isSpell = ourType === 'spell';
    for (const a of activitiesIn) {
      const aw = `${where} activity ${String(a.name ?? a.type ?? a.foundryId)}`;
      const fid = typeof a.foundryId === 'string' ? a.foundryId : undefined;
      if (fid && !ours[fid]) {
        c.errors.push(`${aw}: foundryId ${fid} isn't one of the converter's activities`);
        continue;
      }
      if (a.drop) {
        if (!fid) c.errors.push(`${aw}: "drop" needs the converter's activity id`);
        dropping = true;
        continue;
      }
      const { quote: _q, drop: _d, ...rest } = a;
      const base = fid ? asSideActivity(ours[fid]) : undefined;
      if (base && typeof rest.type === 'string' && rest.type !== base.type) {
        for (const k of Object.keys(base)) if (!SHARED_FIELDS.includes(k)) delete base[k];
        c.warnings.push(`${aw}: type ${String(ours[fid!].type)} → ${rest.type}; the converter's ${String(ours[fid!].type)} fields dropped`);
      }
      const full = base ? mergeOver(base, rest) : clone(rest);
      delete full._id;
      if (fid) full.foundryId = fid;
      c.enumIs(`${aw} type`, full.type, ACTIVITY_TYPES);
      if (!full.type) c.errors.push(`${aw}: no type`);
      const act = isObj(full.activation) ? full.activation : {};
      c.enumIs(`${aw} activation`, act.type, e.activation);
      if (!fid && !act.type && !isSpell && full.type !== 'cast') c.errors.push(`${aw}: no activation type`);
      const target = isObj(full.target) ? full.target : {};
      c.enumIs(`${aw} target`, isObj(target.affects) ? target.affects.type : undefined, e.targets);
      c.enumIs(`${aw} area`, isObj(target.template) ? target.template.type : undefined, e.areas);
      const cons = isObj(full.consumption) ? full.consumption : {};
      for (const t of Array.isArray(cons.targets) ? cons.targets.filter(isObj) : []) {
        c.enumIs(`${aw} consumption`, t.type, e.consumption);
        if (t.type === 'itemUses' && t.target)
          c.warnings.push(`${aw}: spends another item's uses ("${String(t.target)}"): the converter can't link it`);
      }
      if (isObj(cons.scaling)) c.formula(`${aw} scaling max`, cons.scaling.max);
      const uses = isObj(full.uses) ? full.uses : {};
      c.formula(`${aw} uses max`, uses.max);
      for (const rc of Array.isArray(uses.recovery) ? uses.recovery.filter(isObj) : [])
        c.enumIs(`${aw} recovery`, rc.period, [...e.recovery, 'recharge']);
      const save = isObj(full.save) ? full.save : undefined;
      const check = isObj(full.check) ? full.check : undefined;
      if (save) for (const ab of ([] as unknown[]).concat(save.ability ?? [])) c.enumIs(`${aw} save ability`, ab, ABL);
      if (check) {
        c.enumIs(`${aw} check ability`, check.ability, ABL);
        for (const s of Array.isArray(check.associated) ? check.associated : [])
          if (!e.skills.includes(String(s)) && !/^[a-z]+$/.test(String(s))) c.errors.push(`${aw}: check "${String(s)}"`);
      }
      for (const dc of [save?.dc, check?.dc].filter(isObj)) {
        c.enumIs(`${aw} dc`, dc.calculation, ['', 'spellcasting', ...ABL]);
        if (!dc.calculation && !dc.formula) c.warnings.push(`${aw}: no DC (the reply should say why in leftOut)`);
        c.formula(`${aw} dc`, dc.formula);
      }
      const atk = isObj(full.attack) ? full.attack : undefined;
      if (atk) {
        c.enumIs(`${aw} attack ability`, atk.ability, ['', 'spellcasting', 'none', ...ABL]);
        const t = isObj(atk.type) ? atk.type : {};
        c.enumIs(`${aw} attack type`, t.value, ['', 'melee', 'ranged']);
        c.enumIs(`${aw} attack classification`, t.classification, ['', 'weapon', 'spell', 'unarmed']);
        c.formula(`${aw} attack bonus`, atk.bonus);
      }
      const dmg = isObj(full.damage) ? full.damage : undefined;
      if (dmg) {
        c.enumIs(`${aw} onSave`, dmg.onSave, ['half', 'none', 'full']);
        if (dmg.onSave === 'half' && Array.isArray(dmg.parts) && dmg.parts.length && !/\bhalf\b/.test(text))
          c.errors.push(`${aw}: half damage on a save, but the text never says half`);
        c.damage(`${aw} damage`, dmg.parts);
        if (isObj(dmg.critical)) c.formula(`${aw} crit bonus`, dmg.critical.bonus);
      }
      if (isObj(full.healing)) c.damage(`${aw} healing`, [full.healing]);
      if (isObj(full.roll)) c.formula(`${aw} roll`, full.roll.formula);
      for (const x of Array.isArray(full.effects) ? full.effects.filter(isObj) : [])
        if (!effIds.has(String(x.foundryId ?? x._id ?? '')))
          c.errors.push(`${aw}: applies effect ${String(x.foundryId ?? x._id)}, which the reply doesn't define`);
      if (isSpell && doc && isObj(doc.data.system)) {
        const spell = doc.data.system;
        if (isObj(full.activation) && !full.activation.override && full.activation.type &&
            isObj(spell.activation) && full.activation.type !== spell.activation.type) {
          full.activation.override = true;
          c.warnings.push(`${aw}: activation differs from the spell's; override set`);
        }
        if (!fid && Object.keys(ours).length && !(isObj(full.consumption) && full.consumption.spellSlot === false))
          c.warnings.push(`${aw}: an added spell activity spends a spell slot each use; after the casting it should say "spellSlot": false`);
      }
      activities.push(full);
    }

    // Effects.
    const effects: Obj[] = [];
    for (const x of effectsIn) {
      const ew = `${where} effect ${String(x.name)}`;
      const { quote: _q, ...rest } = x;
      for (const s of Array.isArray(rest.statuses) ? rest.statuses : [])
        c.enumIs(`${ew} status`, s, [...e.conditions, ...e.statuses]);
      for (const ch of Array.isArray(rest.changes) ? rest.changes.filter(isObj) : []) {
        const key = String(ch.key ?? '');
        if (shim[key]) {
          c.warnings.push(`${ew}: key ${key} is dnd5e's old name; rewritten to ${shim[key]}`);
          ch.key = shim[key];
        }
        if (!patterns.some((p) => p.test(String(ch.key)))) c.errors.push(`${ew}: change key ${String(ch.key)} isn't one dnd5e's own content uses`);
        c.enumIs(`${ew} change mode`, ch.mode, ['add', 'override', 'upgrade', 'downgrade', 'multiply', 'custom']);
        if (/traits\.(dr|di|dv|dm)\.value$/.test(String(ch.key))) c.enumIs(`${ew} ${String(ch.key)}`, ch.value, e.damage);
        if (/traits\.ci\.value$/.test(String(ch.key))) c.enumIs(`${ew} ${String(ch.key)}`, ch.value, e.conditions);
      }
      if (isObj(rest.duration) && rest.duration.units)
        c.enumIs(`${ew} duration`, rest.duration.units, ['seconds', 'minutes', 'hours', 'days', 'rounds', 'turns']);
      if (!/^[A-Za-z0-9]{1,16}$/.test(String(rest.foundryId ?? ''))) c.errors.push(`${ew}: foundryId "${String(rest.foundryId)}" must be 1-16 letters or digits`);
      effects.push(rest);
    }

    // System fields.
    if (system) {
      const u = isObj(system.uses) ? system.uses : undefined;
      if (u) {
        c.formula(`${where} uses max`, u.max);
        for (const rc of Array.isArray(u.recovery) ? u.recovery.filter(isObj) : [])
          c.enumIs(`${where} recovery`, rc.period, [...e.recovery, 'recharge']);
      }
      if (isObj(system.type) && system.type.value) {
        const t = String(system.type.value);
        const all = [...e.consumableTypes, ...e.lootTypes, ...e.armor, ...e.miscEquipment, ...e.weaponTypes, ...e.featureTypes, ...e.toolTypes];
        c.enumIs(`${where} system type`, t, all);
      }
      for (const p of Array.isArray(system.properties) ? system.properties : []) c.enumIs(`${where} property`, p, e.properties);
    }

    // The side-data entry.
    const entry: Obj = { ...sideEntryKeys(input.key) };
    if (system) entry.system = clone(system);
    if (docType && docType !== ourType) entry.type = docType;
    if (dropping) {
      // The converter's activities that stay are written out, and no _merge:
      // the dropped one goes with the rest.
      const changed = new Set(activitiesIn.map((a) => a.foundryId).filter(Boolean));
      const kept = Object.values(ours)
        .filter((o) => !changed.has(o._id))
        .map((o) => ({ ...asSideActivity(o), foundryId: String(o._id) }));
      entry.activities = [...kept, ...activities];
    } else if (activities.length) {
      // The exporter's `_merge` lets an added activity take the place of one
      // of ours of its type (the same name, or the only one of that type with
      // either unnamed): ours that an added one would take are written out
      // too, so they stay.
      const label = (v: unknown) => String(v ?? '').toLowerCase();
      const ourList = Object.entries(ours).map(([id, o]) => ({ id: String(o._id ?? id), o }));
      const added = activities.filter((a) => !a.foundryId);
      const taken = ourList.filter(
        ({ id, o }) =>
          !activities.some((a) => a.foundryId === id) &&
          added.some(
            (a) =>
              a.type === o.type &&
              (label(a.name) === label(o.name) ||
                (ourList.filter((x) => x.o.type === o.type).length === 1 && (!a.name || !o.name))),
          ),
      );
      entry.activities = [...taken.map(({ id, o }) => ({ ...asSideActivity(o), foundryId: id })), ...activities];
    }
    if (effects.length) entry.effects = effects;
    if (scaleAdv.length) entry.advancement = scaleAdv;
    const merge: Obj = {};
    if (entry.activities && !dropping) merge.activities = true;
    if (effects.length) merge.effects = true;
    if (Object.keys(merge).length) entry._merge = merge;
    const fields = Object.keys(entry).filter((k) => !(k in sideEntryKeys(input.key)) && k !== '_merge');
    if (fields.length && input.sideKey) result.side = { array: input.sideKey, entry };

    // Schema.
    // Only what the proposal adds counts: a message the file already has
    // without it (its own `_meta`, a record that already fails) isn't the
    // reply's fault, as "apply to file" keeps a record unless it would add one.
    if (opts.validate && !c.errors.length) {
      const meta = opts.meta ?? {};
      const fileOwn = new Set(opts.validate({ _meta: meta }));
      if (result.side)
        for (const m of opts
          .validate({ _meta: meta, [result.side.array]: [result.side.entry] })
          .filter((m) => !fileOwn.has(m))
          .slice(0, 5))
          c.errors.push(`${where} schema: ${m}`);
      if (input.raw && nativeOut.length) {
        const patched = clone(input.raw);
        for (const x of nativeOut) setPath(patched, x.field, x.value);
        const before = new Set(opts.validate({ _meta: meta, [input.key.prop]: [input.raw] }));
        for (const m of opts
          .validate({ _meta: meta, [input.key.prop]: [patched] })
          .filter((m) => !before.has(m))
          .slice(0, 5))
          c.errors.push(`${where} schema (native): ${m}`);
      }
    }
    void n;
    return finish();
  }
}
