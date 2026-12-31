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
 *      resolve; no activities or uses on loot or a container, and nothing the
 *      converter wrote lost without a word; no dice in a uses maximum; native
 *      fields from the kind's list; no save with a blank DC; an enchant
 *      activity with an enchantment that changes the item; no Armor Class
 *      change dnd5e ignores;
 *      materials that exist;
 *      scale identifiers new.
 *   3. Schema: the side-data entry and each native edit against the brew
 *      schema, through a validator passed in (the engine holds no schemas).
 *
 * OUTPUT per record: the verdict, the side-data entry (partials merged over
 * the converter's activities and effects, `_merge` set so the converter's
 * others stay; on a record with a creator's side data, the whole of what it
 * holds, theirs included, in place of theirs), native edits, scales, what was
 * left out, and flags review shows (removes the creator's side data, uses
 * a rule the text doesn't state). Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import type { IntakeReference } from '../json-renderer/foundry/intake/types.ts';
import { activity, type ActivityType } from '../json-renderer/foundry/dnd5e/activities.ts';
import { shieldBonus } from '../json-renderer/foundry/dnd5e/creature-gear.ts';
import { FACILITY_ORDERS } from '../json-renderer/foundry/dnd5e/facility.ts';
import { LINK_TAGS, splitLinkTag } from '../json-renderer/core/tag-registry.ts';
import { expandPaths } from '../json-renderer/foundry/dnd5e/side-data.ts';
import { sideEntryKeys, taggedSpell, trapKind, type RecordDoc } from './reading.ts';
import type { OwnCreature } from './prompt.ts';
import { recordKeyId, valueHash, type IntakeRecordKey } from './state.ts';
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
  /** A species' trait: the rest of the species' text. A breath weapon's size and die are often in its table of ancestries. */
  besideText?: unknown;
  /** The record as written in the brew (native edits are checked on a copy). */
  raw?: Obj;
  /** Whoever has it has no spellcasting ability (`mayCast`). */
  castsNothing?: boolean;
  /** Its document, when the converter wrote one. */
  doc?: RecordDoc;
  /** `@scale.…` names the CONTEXT gave. */
  scales: ReadonlySet<string>;
  /** A creature's own record: what its document has and lacks. `placed`: another entry of the file summons it.
   * `forNumbers`: it is asked about for its numbers alone, not for a note of the creator's. */
  creature?: OwnCreature;
  placed?: boolean;
  forNumbers?: boolean;
  /** The record has the creator's own side data. */
  hasSideData: boolean;
  /** That side data, combined: what a changed activity of theirs is written back beside. */
  side?: Obj;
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
  /** What the record's own `foundry…` fields were when it was asked (a hash):
   * `side` holds them too, so it may take their place while they are the same. */
  inline?: string;
  native?: NativeEdit[];
  scales?: Obj[];
  leftOut: Obj[];
  /** Each quote beside what it produced, for review. */
  quotes: { what: string; quote: string }[];
  /** Its parts as the model wrote them, before merging. */
  proposed: { activities?: Obj[]; effects?: Obj[]; system?: Obj; type?: string; native?: Obj[]; scales?: Obj[] };
}

export interface CheckOptions {
  /** The brew schema, as a function: a mini brew in, messages out. */
  validate?: (doc: Obj) => string[];
  /** The brew's `_meta`, for the schema's mini brews. */
  meta?: Obj;
  /** The items an activity can spend as a material, by identifier: the book's and the world's. */
  materials?: ReadonlyMap<string, string>;
  /** The features whose uses an activity can spend, by identifier: the book's and dnd5e's own. */
  pools?: ReadonlyMap<string, string>;
  /** Features printed inside another, by identifier → the one that holds their uses. */
  poolParts?: ReadonlyMap<string, string>;
  /** The file's creatures, by "name|source" in lower case. */
  creatures?: ReadonlyMap<string, OwnCreature>;
  /** Whether `materials` has the world's: one that isn't there is then an error, else a warning. */
  world?: boolean;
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
    case 'hitYourSpellAttack': return first || 'your spell attack modifier';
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
    out = out.replace(/\{@(\w+)\s*([^{}]*?)\}/g, (_m, tag: string, body: string, at: number, whole: string) => {
      // A link shows what the page shows: a class feature's name is its first
      // part and its display text its last, not its third.
      const link = LINK_TAGS[tag];
      if (link) return splitLinkTag(link, body).display;
      const p = body.split('|');
      // Most others show their third part when it's there; a book or
      // adventure link's third part is a chapter, a quick reference's
      // display text is its fifth.
      const shown = /^(adventure|book|adventureFluff|bookFluff|filter|footnote|link|5etools)$/.test(tag)
        ? p[0]
        : tag === 'quickref'
          ? p[4] || p[0]
          // A roll's third part is only its name in the chat.
          : /^(dice|damage|autodice|d20)$/.test(tag)
            ? p[0]
          : p.length > 2 && p[2]
            ? p[2]
            : p[0];
      // The creator may have left out the space before it ("on a{@dc 18}").
      if (tag === 'dc') return `${/[a-z]/i.test(whole[at - 1] ?? '') ? ' ' : ''}DC ${shown}`;
      if (tag === 'hit') return /^[+-]/.test(shown) ? shown : `+${shown}`;
      if (tag === 'recharge') return `(Recharge ${shown || 6})`;
      if (tag === 'h') return `Hit: ${shown}`;
      const statblock = statblockTag(tag, p[0]);
      if (statblock != null) return statblock;
      return shown;
    });
  } while (out !== prev);
  return out;
}

/** The tags of a roll, whose second part is what a reader sees. */
const ROLL_TAG = /\{@(?:dice|damage|autodice|d20|hit|initiative|chance|ability|savingThrow|skillCheck)\s+[^{}|]*\|([^{}|]+)[^{}]*\}/g;

/** Rolls as a reader sees them: `{@chance 10|10 percent}` → "10 percent". `untag` keeps the roll itself. */
export const rollsAsShown = (s: string): string =>
  s.replace(ROLL_TAG, (_m, shown: string) => shown.trim()).replace(/\{@chance\s+(\d+)\s*\}/g, '$1 percent');

/** Links by the name they point to: `{@creature ghoul|MM|the dead}` → "ghoul". */
export const linksByName = (s: string): string =>
  s.replace(/\{@(?!dice|damage|dc|hit|h\b)\w+\s+([^{}|]+)\|[^{}]*\}/g, (_m, name: string) => name.trim());

/** An attack's tag by its letters: `{@atk ms,rs}` → "ms,rs". */
export const attackAsWritten = (s: string): string => s.replace(/\{@atkr? ([^{}|]+)[^{}]*\}/g, '$1');

/** Text compared loosely: tags shown, lower case, punctuation, "DC" and a leading "+" dropped. */
export function loose(s: string): string {
  return untag(s)
    // Foundry's own roll marks, which a reader sees as the roll ("[[/r 1d4]]").
    .replace(/\[\[\/\w+ /g, '[[')
    // "1,000 feet" as the number it is.
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, '')
    .replace(/([a-z])DC (?=\d)/g, '$1 DC ')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'+\-]+/g, ' ')
    .replace(/\bdc\b/g, ' ')
    .replace(/(^|\s)\+(?=\d)/g, '$1')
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

/** Words a quote may have or lack without saying anything else ("hit" is what a {@h} tag shows). */
const LIGHT = new Set(['hit', 'a', 'an', 'the', 'that', 'which', 'this', 'of', 'is', 'are', 'was', 'be', 'it', 'to', 'then', 'also', 'as']);
/** Words that make it another rule: numbers, dice, and what turns a sentence round. */
const FIXED =
  /\d|^(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|once|twice|thrice|half|halve[sd]?|double[sd]?|triple[sd]?|first|second|third|no|not|never|none|nor|neither|without|cannot|unless|except|until|only|and|or|if|all|any|each|every)$|n't$/;
/** The same word in another form ("creature", "creatures"; "strike", "strikes"). */
const stem = (w: string) => w.replace(/'s$/, '').replace(/(?:ies|es|s|ed|ing|e)$/, '');

/**
 * Whether `quote` is in `text` but for a word or two that change nothing: an
 * article, another form of the same word, a word said twice or once ("a Short
 * Rest or Long Rest" for "a Short or Long Rest"). A number, a die, a "not" or
 * an "until" has to be the text's own.
 */
export function quoteNear(quote: string, text: string): boolean {
  const said = text.split(' ');
  const near = (q: string[]): boolean => {
    const allowed = q.length < 6 ? 0 : q.length < 12 ? 1 : 2;
    const free = (w: string, i: number) => !FIXED.test(w) && (LIGHT.has(w) || said.slice(Math.max(0, i - 4), i).includes(w) || said.slice(i + 1, i + 5).includes(w));
    const fits = (i: number, j: number, left: number): boolean => {
      while (j < q.length && said[i] === q[j]) [i, j] = [i + 1, j + 1];
      if (j === q.length) return true;
      if (!left || i >= said.length) return false;
      const [t, w] = [said[i], q[j]];
      return (
        (!FIXED.test(t) && !FIXED.test(w) && (stem(t) === stem(w) || (LIGHT.has(t) && LIGHT.has(w))) && fits(i + 1, j + 1, left - 1)) ||
        (free(t, i) && fits(i + 1, j, left - 1)) ||
        ((said[i - 1] === w || said[i] === w || free(w, i)) && !FIXED.test(w) && fits(i, j + 1, left - 1))
      );
    };
    return allowed > 0 && said.some((_, i) => fits(i, 0, allowed));
  };
  const pieces = quote.split(/\.\.\.|…/).map(loose).filter(Boolean);
  return pieces.length > 0 && pieces.every((p) => text.includes(p) || near(p.split(' ')));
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
  /^@attributes\.hd\.(?:largest|smallest)$/,
  /^@mod$/, /^@prof$/, /^@scaling$/, /^@item\.(uses\.(max|spent|value)|level|quantity)$/,
  /^@abilities\.(str|dex|con|int|wis|cha)\.(mod|value)$/, /^@attributes\.spell\.(mod|dc)$/,
  /^@attributes\.prof$/, /^@attributes\.(movement\.speed|hp\.(max|value|temp))$/, /^@details\.(level|cr)$/, /^@classes\.[a-z0-9-]+\.levels$/,
  /^@scale\.[a-z0-9-]+\.[a-z0-9-]+(\.(die|number|faces))?$/, /^@spells\.pact\.level$/,
];
/** What dnd5e writes on a creature its summon activity places: the level it was summoned at, the summoner's modifier. */
const SUMMON_REF = /^@flags\.dnd5e\.summon\.(level|mod)$/;
const DOC_TYPES = ['consumable', 'equipment', 'weapon', 'tool', 'loot', 'container'];
const NO_ACTIVITIES = new Set(['loot', 'container', 'backpack']);
/** Equipment dnd5e never counts anyone proficient with (`armorProficienciesMap` has only armor and clothing). */
const NO_PROFICIENCY = new Set(['ring', 'rod', 'trinket', 'vehicle', 'wand', 'wondrous']);
/** What a recovery does: all of them back, all of them gone, or as many as a formula says. */
const RECOVERIES = ['recoverAll', 'loseAll', 'formula'];
/** Traits that are a list: a minus before the value takes it off the list. */
const LISTED_TRAIT = /traits\.(?:dr|di|dv|dm|ci)\.value$/;
const MINUS = /^\s*-\s*/;
/** Foundry applies changes by priority: 20 for "add", 50 for "override". */
const AFTER_ALL = 60;

/** What a transformation can keep of the one who transforms, and take the better of (dnd5e's `transformation`). */
const TRANSFORM_KEEPS = ['physical', 'mental', 'saves', 'skills', 'gearProf', 'languages', 'class', 'feats', 'items', 'spells', 'bio', 'type', 'hp', 'tempHP', 'resistances', 'vision', 'self'];

/** The fields of an activity its item's or spell's own stand in for, until "override" says otherwise. */
const OVERRIDABLE = ['activation', 'range', 'target', 'duration'];
/** When an effect ends, beside a length of time: a turn of its source or target, or a rest. */
const EXPIRIES = ['sourceStart', 'sourceEnd', 'targetStart', 'targetEnd', 'turnEnd', 'shortRest', 'longRest'];

const clone = <T>(v: T): T => structuredClone(v);

/** What `v` has that `base` doesn't have the same; lists whole. */
function differs(v: Obj, base: Obj): Obj {
  const out: Obj = {};
  for (const [k, x] of Object.entries(v)) {
    if (x === undefined) continue;
    if (isObj(x) && isObj(base[k])) {
      const d = differs(x, base[k] as Obj);
      if (Object.keys(d).length) out[k] = d;
    } else if (JSON.stringify(x) !== JSON.stringify(base[k])) out[k] = x;
  }
  return out;
}

/** Fields of an activity that aren't its data: where it sits, its id, its text (`textOf`). */
const NOT_DATA = ['_id', 'sort', 'flags', '_stats', 'description'];

/**
 * A converter's activity as side data writes it: only what differs from what
 * the exporter fills in for one of its type, so writing it back gives the same
 * activity. Its links to effects are by `foundryId` (the schema's name), not `_id`.
 */
function asSideActivity(a: Obj): Obj {
  const type = String(a.type ?? '');
  const filled = activity(type as ActivityType, 0, { ownerId: '', activation: { type: 'action', value: null } });
  const own = Object.fromEntries(Object.entries(clone(a)).filter(([k]) => !NOT_DATA.includes(k)));
  const out: Obj = { ...differs(own, filled as Obj), type };
  // No ability means the skill's own; the schema takes a name or nothing.
  if (isObj(out.check) && !out.check.ability) out.check = Object.fromEntries(Object.entries(out.check).filter(([k]) => k !== 'ability'));
  if (Array.isArray(out.effects))
    out.effects = out.effects.filter(isObj).map(({ _id, ...rest }) => ({ foundryId: String(_id ?? rest.foundryId ?? ''), ...rest }));
  // The line it says in chat.
  const said = isObj(a.description) ? a.description.chatFlavor : undefined;
  if (typeof said === 'string' && said) out.descriptionChat = said;
  return out;
}

/** The text and picture a creator gave an activity or effect of theirs. */
const textOf = (a: Obj | undefined): Obj =>
  Object.fromEntries(
    ['img', 'description', 'descriptionEntries', 'descriptionChat', 'descriptionEntriesChat']
      .filter((k) => a?.[k] !== undefined)
      .map((k) => [k, clone(a![k])]),
  );

/** A document's effect as side data writes it. */
function asSideEffect(e: Obj): Obj {
  const sys = isObj(e.system) ? e.system : {};
  const changes = (Array.isArray(sys.changes) ? sys.changes : Array.isArray(e.changes) ? e.changes : []).filter(isObj);
  const duration = isObj(e.duration)
    ? Object.fromEntries(Object.entries(e.duration).filter(([k, v]) => ['value', 'units', 'expiry'].includes(k) && v != null))
    : {};
  return {
    foundryId: String(e._id ?? ''),
    name: String(e.name ?? ''),
    ...(typeof e.img === 'string' ? { img: e.img } : {}),
    ...(Array.isArray(e.statuses) && e.statuses.length ? { statuses: clone(e.statuses) } : {}),
    ...(changes.length
      ? {
          changes: changes.map((c) => ({
            key: c.key,
            mode: c.type ?? c.mode,
            value: c.value,
            ...(typeof c.replacement === 'string' && c.replacement ? { replacement: c.replacement } : {}),
            ...(c.priority != null ? { priority: c.priority } : {}),
            ...(typeof c.phase === 'string' && c.phase !== 'initial' ? { phase: c.phase } : {}),
          })),
        }
      : {}),
    ...(duration.value !== undefined || duration.expiry !== undefined ? { duration } : {}),
    ...(e.type === 'enchantment' ? { type: 'enchantment' } : {}),
    ...(e.transfer === true ? { transfer: true } : {}),
    ...(e.disabled === true ? { disabled: true } : {}),
  };
}

/** An id as the exporter writes it: 16 characters. */
const fullId = (id: unknown): string => String(id ?? '').slice(0, 16).padEnd(16, 'x');
const mergeOver = (a: Obj, b: Obj): Obj => {
  for (const [k, v] of Object.entries(b)) a[k] = isObj(v) && isObj(a[k]) ? mergeOver(a[k] as Obj, v) : clone(v);
  return a;
};

const NUMBER_WORDS = 'zero one two three four five six seven eight nine ten eleven (?:twelve|dozen) thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');

class Checker {
  errors: string[] = [];
  warnings: string[] = [];
  refs: IntakeReference;
  text: string;
  scales: Set<string>;
  /** What the reply says it assumes (rule 8), as one text. */
  assumed: string;
  /** The dice of the weapon the item already is. */
  weapon: string;
  /** The text around the record's own (`besideText`), whose numbers count too. */
  beside = '';
  /** The damage dice of the reply's activities, "2d8". */
  rolled = new Set<string>();
  /** The record is a creature's, which may be one that is summoned. */
  onCreature = false;
  /** The flags the creator's own Foundry data rolls. */
  theirs: string[] = [];
  constructor(refs: IntakeReference, text: string, scales: Set<string>, assumed = '', weapon = '') {
    this.refs = refs;
    this.text = text;
    this.scales = scales;
    this.assumed = assumed;
    this.weapon = weapon;
  }
  /** Dice as the text has them: "2d6"; one die also as "a d6". */
  hasDice(n: number, d: number, text = this.text): boolean {
    return new RegExp(`(?<!\\d)${n}d${d}(?!\\d)`).test(text) || (n === 1 && new RegExp(`(?<![\\da-z)])d${d}(?!\\d)`).test(text));
  }
  /** A number the text has, in digits or in words, or the reply says it assumes. */
  hasNumber(n: number): boolean {
    return [this.text, this.assumed, this.beside].some((t) => new RegExp(`(?<![\\d.,]|\\dd)${n}(?![\\d]|[.,]\\d)|\\b${NUMBER_WORDS[n] ?? '-'}\\b`, 'i').test(t));
  }
  /** Whether this many feet is a distance the text gives in miles: 5,280 for "within 1 mile". */
  hasMiles(feet: number): boolean {
    return feet > 0 && feet % 5280 === 0 && /\bmiles?\b/i.test(this.text) && this.hasNumber(feet / 5280);
  }
  /** Dice the reply adds up from ones it names in what it assumes: a critical
   * hit's extra 3d6 from "the axe's 1d6 and its extra 2d6". Each has to be the
   * weapon's or the text's. */
  assumesSum(n: number, d: number): boolean {
    const named = new Set([...this.assumed.matchAll(/(\d+)d(\d+)/g)].filter((m) => Number(m[2]) === d).map((m) => Number(m[1])));
    const real = [...named].filter((x) => this.hasDice(x, d) || this.hasDice(x, d, this.weapon));
    return real.length > 1 && real.reduce((a, b) => a + b, 0) === n;
  }
  /** Two amounts the text itself adds up: 2d10 at the lowest level of "1d10 + 1d10 per slot level". */
  isSum(n: number, d: number): boolean {
    return [...this.text.matchAll(/(?<!\d)(\d+)d(\d+)\s*\+\s*(\d+)d(\d+)(?!\d)/g)].some((m) => Number(m[2]) === d && Number(m[4]) === d && Number(m[1]) + Number(m[3]) === n);
  }
  /** What a bigger amount in the text adds to a smaller one: 2d10 where it
   * gives "1d10 per hit, or 3d10 against giants" and the 1d10 is rolled already. */
  isDifference(n: number, d: number): boolean {
    const counts = [...this.text.matchAll(/(?<!\d)(\d+)d(\d+)(?!\d)/g)].filter((m) => Number(m[2]) === d).map((m) => Number(m[1]));
    return counts.some((a) => counts.includes(a + n));
  }
  /** Twice an amount of the text that the reply rolls too: 4d8 beside the 2d8
   * of "2d8, or double that". Alone, a doubled amount is more likely a mistake. */
  isTwice(n: number, d: number): boolean {
    return n % 2 === 0 && this.hasDice(n / 2, d) && this.rolled.has(`${n / 2}d${d}`);
  }
  /** A step between two dice of the text: d10 where it goes "d4, d6, d8 and so on, to d12". */
  isStep(n: number, d: number): boolean {
    const all = [4, 6, 8, 10, 12].filter((x) => this.hasDice(n, x));
    return [4, 6, 8, 10, 12].includes(d) && all.length > 2 && all[0] < d && all[all.length - 1] > d;
  }
  /** A uses maximum: a formula, but dnd5e rolls no dice for it. */
  usesMax(where: string, f: unknown) {
    this.formula(where, f);
    if (/\dd\d|\)d\d/.test(String(f ?? '')))
      this.errors.push(`${where}: dnd5e takes no dice in a uses maximum; give the most "${String(f)}" can come to, and the roll in leftOut`);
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
      if (this.onCreature && SUMMON_REF.test(ref)) continue;
      // One of the creator's own Foundry data: their module gives it.
      if (this.theirs.includes(ref)) continue;
      if (!FORMULA_REFS.some((r) => r.test(ref))) this.errors.push(`${where}: formula variable ${ref} isn't one dnd5e has here`);
      else if (ref.startsWith('@scale.') && !this.scales.has(ref.split('.').slice(0, 3).join('.')))
        this.errors.push(`${where}: ${ref} isn't one of the CONTEXT's or dnd5e's own scale values or a scale this reply adds`);
    }
    const bare = s
      .replace(/@[\w.-]+/g, '1')
      .replace(/\b(floor|ceil|max|min|round|abs)\b/g, '')
      // With what Foundry can do to the dice: "2d20kh" keeps the higher, "1d10r<3" rolls again.
      .replace(/(?:\d+|(?<![\d)]\s*))d\d+(?:(?:rr|ro|r|xo|x|kh|kl|k|dh|dl|d|min|max)(?:[<>=]{0,2}\d+)?)*/g, '1')
      // A die count worked out in brackets, as dnd5e's own packs write it:
      // "(@item.level)d6", "(1 + @abilities.wis.mod)d8".
      .replace(/\)d\d+(?:(?:rr|ro|r|xo|x|kh|kl|k|dh|dl|d|min|max)(?:[<>=]{0,2}\d+)?)*/g, ')')
      // A die size in brackets, which Foundry's dice grammar takes too: "1d(6 + 2)".
      .replace(/(\d|\))d\(/g, '$1*(')
      // And keeps the highest of them: "3d(6 + 2)kh2".
      .replace(/\)(?:kh|kl|dh|dl)\d*/g, ')');
    if (!/^[\d\s+\-*/().,]*$/.test(bare)) this.errors.push(`${where}: formula "${s}" has something that isn't a number, dice or a function`);
  }
  /** When its uses come back, and how many. */
  recovery(where: string, uses: Obj) {
    for (const rc of Array.isArray(uses.recovery) ? uses.recovery.filter(isObj) : []) {
      this.enumIs(where, rc.period, [...this.refs.enums.recovery, 'recharge']);
      this.enumIs(`${where} type`, rc.type, RECOVERIES);
      this.formula(`${where} formula`, rc.formula);
      // dnd5e multiplies the roll by the days that passed, and a negative one comes out positive.
      if (/^\s*-/.test(String(rc.formula ?? '')) && ['dawn', 'dusk', 'day'].includes(String(rc.period)))
        this.warnings.push(`${where}: a negative formula fills the item when several days pass at once; "type": "loseAll" takes them all`);
    }
  }
  /** How many are gone at the start: a number, no more than there are. */
  spent(where: string, uses: Obj) {
    if (uses.spent == null || uses.spent === 0) return;
    const n = Number(uses.spent);
    if (!Number.isInteger(n) || n < 0) this.errors.push(`${where}: "${String(uses.spent)}" isn't a whole number`);
    else if (/^\d+$/.test(String(uses.max ?? '')) && n > Number(uses.max)) this.errors.push(`${where}: ${n} spent of ${String(uses.max)}`);
  }
  damage(where: string, parts: unknown) {
    const e = this.refs.enums;
    for (const [i, p] of (Array.isArray(parts) ? parts : []).entries()) {
      if (!isObj(p)) continue;
      const w = `${where} part ${i + 1}`;
      const n = Number(p.number);
      const d = Number(p.denomination);
      if (n && d && !this.hasDice(n, d) && !this.hasDice(n, d, this.weapon)) {
        // Dice of a rule the text only names ("as a quarterstaff"), which the reply owns up to.
        if (this.hasDice(n, d, this.assumed) || this.assumesSum(n, d)) this.warnings.push(`${w}: ${n}d${d} isn't in the record's text; the reply assumes it`);
        else if (this.hasDice(n, d, this.beside)) this.warnings.push(`${w}: ${n}d${d} isn't in the record's text, but in what stands around it`);
        else if (this.isSum(n, d)) this.warnings.push(`${w}: ${n}d${d} isn't in the record's text, but is the sum of two amounts that are`);
        else if (this.isDifference(n, d)) this.warnings.push(`${w}: ${n}d${d} isn't in the record's text, but is the difference between two amounts that are`);
        else if (this.isTwice(n, d)) this.warnings.push(`${w}: ${n}d${d} isn't in the record's text, but is twice an amount that is`);
        else if (this.isStep(n, d)) this.warnings.push(`${w}: ${n}d${d} isn't in the record's text, but is a step between dice that are`);
        else this.errors.push(`${w}: ${n}d${d} isn't in the record's text (dice the rules add up are assumed: name ${n}d${d} in a leftOut with "assumed": true)`);
      }
      for (const t of Array.isArray(p.types) ? p.types : []) this.enumIs(`${w} type`, t, [...e.damage, ...e.healing]);
      this.formula(`${w} bonus`, p.bonus);
      if (isObj(p.custom) && p.custom.enabled) this.formula(`${w} formula`, p.custom.formula);
      if (isObj(p.scaling)) this.enumIs(`${w} scaling`, p.scaling.mode, ['whole', 'half']);
    }
  }
}

/** Whether a leftOut says something about it. */
const explainedIn = (leftOut: Obj[]) => (re: RegExp) => leftOut.some((x) => re.test(`${String(x.quote)} ${String(x.reason)}`));

/** A summon's creatures of the file itself: they have to be there, and to get
 * the Armor Class and hit points their documents lack. */
function checkPlaced(c: Checker, aw: string, input: ReplyInput, full: Obj, wrote: boolean, own: ReadonlyMap<string, OwnCreature>, leftOut: Obj[]) {
  const sources = new Set([...own.keys()].map((k) => k.slice(k.lastIndexOf('|') + 1)));
  const mine = `${input.key.name}|${input.key.source}`.toLowerCase();
  const placed = new Set<OwnCreature>();
  for (const p of Array.isArray(full.profiles) ? full.profiles.filter(isObj) : []) {
    const [, name, source] = /^@creature\[([^|\]]+)\|([^\]]*)\]$/.exec(String(p.uuid ?? '')) ?? [];
    if (!name || !sources.has(source.trim().toLowerCase())) continue;
    let it = own.get(`${name.trim()}|${source.trim()}`.toLowerCase());
    if (!it && wrote) {
      // The one creature whose own record says this spell summons it.
      const said = [...own.values()].filter((x) => x.spell === mine);
      if (said.length === 1) {
        it = said[0];
        p.uuid = it.tag;
        c.warnings.push(`${aw}: the file has no creature "${name}"; ${it.tag} says this summons it`);
      } else {
        const words = name.toLowerCase().split(' ');
        const like = [...own.values()].filter((x) => x.name.toLowerCase().split(' ').some((w) => w.length > 2 && words.includes(w)));
        c.errors.push(`${aw}: the file has no creature "${name}", so this places nothing. ${like.length ? `It has ${like.slice(0, 6).map((x) => x.tag).join(', ')}` : 'When it gives no stat block for it, leave the summon out and say so in leftOut'}`);
      }
    }
    if (it) placed.add(it);
  }
  // A creature's own record may give the numbers itself: `checkCreature` looks at both.
  if (input.creature) return;
  const bonuses = isObj(full.bonuses) ? full.bonuses : {};
  const explained = explainedIn(leftOut);
  lacking(c, aw, placed, bonuses, explained);
}

/** The numbers a creature's own record may give, as a leftOut speaks of them. */
const OWN_NUMBERS = [
  ['hp', 'hit points', /hit points?|\bhp\b/i],
  ['ac', 'Armor Class', /armou?r class|\bac\b/i],
  ['cr', 'Challenge Rating', /challenge rating|\bcr\b/i],
] as const;

/** A Challenge Rating as dnd5e keeps it: "1/4" or 0.25, up to 30; else null. */
function ratingOf(v: unknown): number | null {
  const [, top, under] = /^(\d+(?:\.\d+)?)(?:\/(\d+))?$/.exec(String(v)) ?? [];
  const n = top ? Number(top) / Number(under ?? 1) : NaN;
  return [0.125, 0.25, 0.5].includes(n) || (Number.isInteger(n) && n <= 30) ? n : null;
}
/** "1/4" for 0.25, as a stat block prints it. */
const printedRating = (n: number) => (n > 0 && n < 1 ? `1/${1 / n}` : String(n));

/**
 * A creature's own record: its hit points, Armor Class and Challenge Rating as plain numbers,
 * and the summon for whoever it belongs to. What its document lacks comes from
 * one of the two, or a leftOut says why not. Returns the numbers as its
 * document has them.
 */
function checkCreature(c: Checker, where: string, input: ReplyInput & { creature: OwnCreature }, r: Obj, system: Obj | undefined, activities: Obj[], leftOut: Obj[]): Obj | undefined {
  const it = input.creature;
  for (const k of input.forNumbers ? ['effects', 'native', 'scales'] : [])
    if (Array.isArray(r[k]) && r[k].length) c.errors.push(`${where}: a creature's own record takes no ${k}: only "system" with "hp", "ac" and "cr", a "summon" activity and "leftOut". Its traits and actions have records of their own`);
  const other = Object.keys(system ?? {}).filter((k) => !OWN_NUMBERS.some(([own]) => own === k));
  if (other.length && input.forNumbers) c.errors.push(`${where}: "system" of a creature's own record takes only "hp", "ac" and "cr", not ${other.map((k) => `"${k}"`).join(', ')}: put what else is missing in leftOut`);
  for (const a of activities) {
    if (a.type !== 'summon' || a.drop) {
      c.errors.push(`${where}: a creature's own record takes only a "summon" activity: what the creature does itself is on its traits' and actions' records`);
      continue;
    }
    if (input.placed) c.errors.push(`${where}: another entry of the file places ${it.tag}, so a summon here would be a second one: leave it out`);
    const given = Array.isArray(a.profiles) ? a.profiles.filter(isObj) : [];
    if (given.some((p) => p.cr || (p.uuid && String(p.uuid).toLowerCase() !== it.tag.toLowerCase())))
      c.errors.push(`${where}: this summon places ${it.tag}, no other (${given.map((p) => String(p.uuid ?? `CR ${String(p.cr)}`)).join(', ')}): leave "profiles" out`);
    a.profiles = given.length ? given.map((p) => ({ ...p, uuid: it.tag })) : [{ uuid: it.tag }];
    if (/@item\.level\b/.test(JSON.stringify([a.bonuses, a.tempHP]))) c.errors.push(`${where}: "@item.level" is a spell's slot, and this is a feature: use "@details.level", "@classes.<class>.levels" or "@prof"`);
  }
  const at: Obj = isObj(system?.attributes) ? { ...system.attributes } : {};
  let rating: number | null = null;
  // dnd5e adds the shield it holds to its Armor Class.
  const shield = shieldBonus((Array.isArray(input.doc?.data.items) ? input.doc.data.items : []) as never);
  for (const [k, what, said] of OWN_NUMBERS) {
    const v = system?.[k];
    if (k === 'cr' && v !== undefined) {
      const n = ratingOf(v);
      if (!it.cr) c.errors.push(`${where}: its document already has the ${what} its stat block gives: leave "cr" out`);
      else if (n == null) c.errors.push(`${where}: "cr" is a Challenge Rating (0, "1/8", "1/4", "1/2", 1 to 30), not ${JSON.stringify(v)}`);
      else if (!new RegExp(`(?<![\\d/])${printedRating(n)}(?![\\d/])`).test(it.cr) && !leftOut.some((x) => x.assumed && new RegExp(`(?<![\\d/])${printedRating(n)}(?![\\d/])`).test(String(x.reason)))) c.errors.push(`${where}: Challenge Rating ${printedRating(n)} isn't in "${it.cr}" (one worked out from it is assumed: name ${printedRating(n)} in a leftOut with "assumed": true)`);
      else rating = n;
      continue;
    }
    if (v !== undefined) {
      const n = Number(v);
      if (!it[k]) c.errors.push(`${where}: its document already has the ${what} its stat block gives: leave "${k}" out`);
      else if (!Number.isInteger(n) || n < 1) c.errors.push(`${where}: "${k}" is a plain number, not ${JSON.stringify(v)}; what goes by its owner is a summon's "bonuses"`);
      else if (!c.hasNumber(n) && !new RegExp(`(?<!\\d)${n}(?!\\d)`).test(it[k].replace(/,(?=\d{3})/g, ''))) c.errors.push(`${where}: ${n} ${what} isn't in the record's text (one worked out from it is assumed: name ${n} in a leftOut with "assumed": true)`);
      else at[k] = k === 'hp' ? { value: n, max: n } : { calc: 'natural', flat: n - shield };
      continue;
    }
    if (k === 'cr') {
      if (it.cr && !explainedIn(leftOut)(said)) c.errors.push(`${where}: its document has no Challenge Rating, and its stat block says "${it.cr}": give the number ("system": {"cr": …}), or a leftOut that names its Challenge Rating and says what the GM sets`);
      continue;
    }
    if (input.placed || !it[k] || activities.some((a) => isObj(a.bonuses) && a.bonuses[k]) || explainedIn(leftOut)(said)) continue;
    const now = k === 'hp' ? `${it.hpNow} hit points` : `Armor Class ${it.acNow}`;
    c.errors.push(`${where}: its document has ${now}, and its stat block says "${it[k]}": give the number ("system": {"${k}": …}), or what its owner adds (a summon with "bonuses": {"${k}": "formula"}), or a leftOut that says what to set by hand and names its ${what}`);
  }
  const rest = Object.fromEntries(other.map((k) => [k, system![k]]));
  const out = { ...rest, ...(Object.keys(at).length ? { attributes: at } : {}), ...(rating == null ? {} : { details: { ...(isObj(rest.details) ? rest.details : {}), cr: rating } }) };
  return Object.keys(out).length ? out : undefined;
}

/**
 * A trap's, hazard's or object's own record: its Armor Class and hit points as
 * plain numbers, each in its text, for its actor. The rest is for the feature
 * of its text; one with no text has none. Returns the numbers as its actor has
 * them.
 */
function checkTrap(c: Checker, where: string, input: ReplyInput, r: Obj, system: Obj | undefined): Obj | undefined {
  if (r.type) c.errors.push(`${where}: it is an actor with a feature, whatever it does: leave "type" out`);
  if (input.doc?.data.type === 'npc')
    for (const k of ['activities', 'effects'])
      if (Array.isArray(r[k]) && r[k].length) c.errors.push(`${where}: it has no text of its own, so nothing to put "${k}" on: only "system" with "ac" and "hp". What it does is on its actions' records`);
  if (!system) return undefined;
  const { ac, hp, ...rest } = system;
  const at: Obj = {};
  for (const [k, v] of Object.entries({ ac, hp })) {
    if (v == null) continue;
    const n = typeof v === 'number' ? v : NaN;
    if (!Number.isInteger(n) || n < 1) c.errors.push(`${where}: "${k}" is a plain number, not ${JSON.stringify(v)}`);
    else if (!c.hasNumber(n)) c.errors.push(`${where}: ${k} ${n} isn't in the record's text (one worked out from it is assumed: name ${n} in a leftOut with "assumed": true)`);
    else at[k] = k === 'ac' ? { calc: 'natural', flat: n } : { value: n, max: n };
  }
  const out = { ...rest, ...(Object.keys(at).length ? { attributes: at } : {}) };
  return Object.keys(out).length ? out : undefined;
}

/** The numbers of a facility a reply may give, with where its document has them. */
const FACILITY_NUMBERS: Readonly<Record<string, (n: number) => Obj>> = {
  hirelings: (n) => ({ hirelings: { max: n } }),
  defenders: (n) => ({ defenders: { max: n } }),
  stock: (n) => ({ trade: { stock: { max: n } } }),
  creatures: (n) => ({ trade: { creatures: { max: n } } }),
  profit: (n) => ({ trade: { profit: n } }),
};

/** A bastion facility: plain numbers for its sheet, each in its text. Returns them as its document has them. */
function checkFacility(c: Checker, where: string, r: Obj, system: Obj | undefined): Obj | undefined {
  if (r.type) c.errors.push(`${where}: it is a facility, whatever it does: leave "type" out`);
  if (!system) return undefined;
  let out: Obj = {};
  for (const [k, v] of Object.entries(system)) {
    if (k === 'uses') out.uses = v;
    else if (k === 'order') {
      c.enumIs(`${where} order`, v, FACILITY_ORDERS);
      out.order = v;
    } else if (k === 'enlargeable') out.enlargeable = v === true;
    else if (!FACILITY_NUMBERS[k]) c.errors.push(`${where}: a facility's "system" has no "${k}": only ${Object.keys(FACILITY_NUMBERS).join(', ')}, order, enlargeable and uses`);
    else if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) c.errors.push(`${where}: "${k}" is a plain number, not ${JSON.stringify(v)}`);
    else if (!c.hasNumber(v)) c.errors.push(`${where}: ${k} ${v} isn't in the record's text (one worked out from it is assumed: name ${v} in a leftOut with "assumed": true)`);
    else out = mergeOver(out, FACILITY_NUMBERS[k](v));
  }
  return Object.keys(out).length ? out : undefined;
}

/** The numbers a vehicle's own record may give, with where its document has them and how a leftOut speaks of them. */
const VEHICLE_NUMBERS: Readonly<Record<string, (n: number) => Obj>> = {
  ac: (n) => ({ attributes: { ac: { calc: 'natural', flat: n } } }),
  hp: (n) => ({ attributes: { hp: { value: n, max: n } } }),
  dt: (n) => ({ attributes: { hp: { dt: n } } }),
  mt: (n) => ({ attributes: { hp: { mt: n } } }),
  crew: (n) => ({ crew: { max: n } }),
  passengers: (n) => ({ passengers: { max: n } }),
};
const VEHICLE_KINDS = ['land', 'water', 'air', 'space'];

/**
 * A vehicle's own record: plain numbers for its sheet, each in its text. What
 * its document lacks of what every vehicle has comes with them, or a leftOut
 * says why not. Returns them as its document has them.
 */
function checkVehicle(c: Checker, where: string, input: ReplyInput, r: Obj, system: Obj | undefined, leftOut: Obj[]): Obj | undefined {
  const takes = [...Object.keys(VEHICLE_NUMBERS), 'kind', 'size', 'cargo', 'price', 'speed', 'hover', 'pace', 'actions'];
  for (const k of ['activities', 'effects', 'native', 'scales', 'type'])
    if (Array.isArray(r[k]) ? (r[k] as unknown[]).length : r[k]) c.errors.push(`${where}: a vehicle's own record takes no "${k}": only "system" and "leftOut". What it does and what is mounted on it have records of their own`);
  let out: Obj = {};
  const put = (o: Obj) => (out = mergeOver(out, o));
  /** Whether it is a number at least `least` that the text has. */
  const number = (what: string, v: unknown, least = 1): v is number => {
    const n = typeof v === 'number' ? v : NaN;
    if (!Number.isFinite(n) || n < least) c.errors.push(`${where}: "${what}" is a plain number, not ${JSON.stringify(v)}`);
    else if (Number.isInteger(n) && !c.hasNumber(n))
      c.errors.push(`${where}: ${what} ${n} isn't in the record's text (one worked out from it is assumed: name ${n} in a leftOut with "assumed": true)`);
    else return true;
    return false;
  };
  for (const [k, v] of Object.entries(system ?? {})) {
    if (v == null) continue;
    if (VEHICLE_NUMBERS[k]) {
      if (number(k, v, k === 'crew' || k === 'passengers' || k === 'dt' ? 0 : 1)) put(VEHICLE_NUMBERS[k](v));
    } else if (k === 'kind') {
      c.enumIs(`${where} kind`, v, VEHICLE_KINDS);
      put({ details: { type: v } });
    } else if (k === 'size') {
      c.enumIs(`${where} size`, v, c.refs.enums.sizes);
      put({ traits: { size: v } });
    } else if (k === 'cargo') {
      const { value, units } = isObj(v) ? v : { value: v, units: undefined };
      if (!['tn', 'lb'].includes(String(units))) c.errors.push(`${where}: "cargo" is {"value": 20, "units": "tn"} (tons) or "lb" (pounds)`);
      else if (number('cargo', value, 0)) put({ attributes: { capacity: { cargo: { value, units } } } });
    } else if (k === 'price') {
      if (number('price', v)) put({ attributes: { price: { value: v, denomination: 'gp' } } });
    } else if (k === 'hover') {
      put({ attributes: { movement: { hover: v === true } } });
    } else if (k === 'speed' || k === 'pace') {
      const ways = k === 'speed' ? ['walk', 'fly', 'swim', 'climb', 'burrow'] : ['land', 'water', 'air'];
      if (!isObj(v)) c.errors.push(`${where}: "${k}" goes by how it moves: {"${ways[1]}": 40}`);
      else
        for (const [way, n] of Object.entries(v)) {
          c.enumIs(`${where} ${k}`, way, ways);
          if (number(`${k} ${way}`, n, 0)) put({ attributes: k === 'speed' ? { movement: { [way]: String(n) } } : { travel: { speeds: { [way]: String(n) } } } });
        }
    } else if (k === 'actions') {
      if (!Array.isArray(v) || !v.length || v.length > 3 || !v.every((n) => n === null || number('actions', n, 0)))
        c.errors.push(`${where}: "actions" is the crew it needs for one action a turn, for two and for three (three at most): [3, 20, 40]; null where the text gives no number`);
      else put({ attributes: { actions: { stations: false, max: v.length, spent: 0, thresholds: Object.fromEntries([0, 1, 2].map((i) => [i, v[i] ?? null])) } } });
    } else c.errors.push(`${where}: "system" of a vehicle's own record takes only ${takes.map((x) => `"${x}"`).join(', ')}, not "${k}"`);
  }
  const explained = explainedIn(leftOut);
  const lacks: [string, string, RegExp][] = [
    ['ac', 'Armor Class', /armou?r class|\bac\b/i],
    ['hp', 'Hit Points', /hit points?|\bhp\b/i],
    ['kind', 'Kind of vehicle', /\bkind\b|\bland\b|\bwater\b|\bair\b|\bspace\b/i],
  ];
  for (const [k, what, said] of lacks)
    if (input.doc?.notes.includes(`${what}: its fields give none`) && system?.[k] == null && !explained(said))
      c.errors.push(`${where}: its document has no ${what.toLowerCase()} of its own: give it ("system": {"${k}": …}), or a leftOut that says its text gives none and names its ${what.toLowerCase()}`);
  return Object.keys(out).length ? out : undefined;
}

/** Says what the creatures' documents lack that no bonus of the summon makes up for. */
function lacking(c: Checker, aw: string, placed: Iterable<OwnCreature>, bonuses: Obj, explained: (re: RegExp) => boolean) {
  for (const it of placed) {
    if (it.ac && !bonuses.ac && !explained(/armou?r class|\bac\b/i))
      c.errors.push(`${aw}: the document of ${it.tag} has Armor Class ${it.acNow}, and its stat block says "${it.ac}": write the difference in "bonuses": {"ac": "formula"}, or say in leftOut why it can't be`);
    if (it.hp && !bonuses.hp && !explained(/hit points?|\bhp\b/i))
      c.errors.push(`${aw}: the document of ${it.tag} has ${it.hpNow} hit points, and its stat block says "${it.hp}": write the difference in "bonuses": {"hp": "formula"}, or say in leftOut why it can't be`);
  }
}

/** A change key's current name (SHIM_FIELDS), and whether dnd5e's content uses it. */
function keyPatterns(refs: IntakeReference): RegExp[] {
  const e = refs.enums;
  const abl = e.abilities.slice(0, 6).join('|');
  // A tool's roll has the fields a skill's has.
  const keys = [...refs.keys, ...refs.keys.filter((k) => k.startsWith('system.skills.<skl>.roll.')).map((k) => k.replace('skills.<skl>', 'tools.<tool>'))];
  return keys.map(
    (k) =>
      new RegExp(
        `^${k
          .replace(/[.[\]]/g, (c) => `\\${c}`)
          .replace('<abl>', `(${abl})`)
          .replace('<skl>', `(${e.skills.join('|')})`)
          .replace('<tool>', `(${e.tools.join('|')})`)
          .replace('<damage>', `(${e.damage.join('|')})`)
          .replace('<move>', `(${e.movement.join('|')})`)
          .replace('<sense>', `(${e.senses.join('|')})`)
          .replace('<atk>', '(mwak|rwak|msak|rsak)')}$`,
      ),
  );
}

/** What it takes for dnd5e to read an old-style Armor Class change (`prepareArmorClass`). */
function armorClassProblem(changes: Obj[]): string | undefined {
  const of = (k: string) => changes.find((x) => x.key === `system.attributes.ac.${k}`);
  const calc = String(of('calc')?.value ?? '');
  const base = 'write system.attributes.ac.formulas, "add", {"formula": "…"} for a base Armor Class';
  if (calc === 'custom' && !of('formula')) return `Armor Class "custom" with no formula does nothing; ${base}`;
  if (of('formula') && calc !== 'custom') return `system.attributes.ac.formula alone does nothing; ${base}`;
  if ((calc === 'flat') !== !!of('flat')) return `system.attributes.ac.${calc === 'flat' ? 'calc "flat" alone makes it 0' : 'flat alone does nothing'}; ${base}, or system.attributes.ac.override for one nothing changes`;
  return undefined;
}

/**
 * What's wrong with the variables in a creature effect's value. dnd5e fills them
 * in with the numbers of whoever has the effect, who knows no activity and no
 * item, unless an activity applies it and the change says whose to take
 * (`replacement`, dnd5e's `ActiveEffect5e.forApplication`).
 */
function whoseNumbers(change: Obj, applied: boolean): string | undefined {
  const refs = typeof change.value === 'string' ? (change.value.match(/@[\w.-]+/g) ?? []) : [];
  if (!refs.length) return undefined;
  const activitys = refs.find((r) => /^@(?:item\.|mod$|scaling$)/.test(r));
  if (activitys && !applied)
    return `an effect that is always on doesn't know its item, so ${activitys} counts as 0. Write a value that doesn't need it, or put the bonus in "leftOut"`;
  if (activitys && change.replacement !== 'origin') return `${activitys} is the activity's: add "replacement": "origin" to this change`;
  if (applied && !change.replacement)
    return `say whose ${refs[0]} it is: "replacement": "origin" for the user's, "target" for that of whoever gets the effect`;
  return undefined;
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
  // An empty list takes the field away: 5etools has no empty ones.
  if (Array.isArray(v) && !v.length) delete at[parts[parts.length - 1]];
  else at[parts[parts.length - 1]] = v;
};

/**
 * An edit only the Foundry export can hold. The exporter reads a feature's save
 * proficiencies and Expertise from its text when no field gives them, so taking
 * them away has to stay said: an empty list, which the file's schema refuses.
 */
export const onlyForFoundry = (prop: string, n: Pick<NativeEdit, 'field' | 'value'>): boolean =>
  (prop === 'classFeature' || prop === 'subclassFeature') &&
  (n.field === 'savingThrowProficiencies' || n.field === 'expertise') &&
  Array.isArray(n.value) &&
  !n.value.length;

/** Where a feature's lists of options are in its text, and how many each holds. */
function optionLists(raw: unknown): { path: string; count: unknown; size: number }[] {
  const out: { path: string; count: unknown; size: number }[] = [];
  const walk = (v: unknown, path: string): void => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}.${i}`));
    else if (isObj(v))
      if (v.type === 'options' && Array.isArray(v.entries)) out.push({ path, count: v.count, size: v.entries.length });
      else if (v.entries) walk(v.entries, `${path}.entries`);
  };
  if (isObj(raw)) walk(raw.entries, 'entries');
  return out;
}

/**
 * The reply's own effect ids cut to the 16 letters and digits Foundry takes,
 * the same in the activities that name them. One that would then be another's
 * stays, for the check to refuse.
 */
function shortIds(r: Obj): Obj {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  const ids = list(r.effects).map((x) => String(x.foundryId ?? ''));
  const taken = new Set(ids);
  const short = new Map<string, string>();
  for (const id of taken) {
    const cut = id.replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
    if (cut === id || !cut || taken.has(cut) || [...short.values()].includes(cut)) continue;
    short.set(id, cut);
  }
  if (!short.size) return r;
  const out = clone(r);
  const linked = list(out.activities).flatMap((a) => list(a.effects));
  const ridden = linked.flatMap((x) => (isObj(x.riders) ? list(x.riders.effect) : []));
  for (const x of [...list(out.effects), ...linked, ...ridden]) {
    const id = short.get(String(x.foundryId ?? ''));
    if (id) x.foundryId = id;
  }
  return out;
}

/** The languages 5etools names without a source, and its words for a pick. */
const PLAIN_LANGUAGES = new Set(
  ('any,anyStandard,anyExotic,anyRare,choose,other,abyssal,aquan,auran,celestial,common,common sign language,deep speech,draconic,druidic,' +
    "dwarvish,elvish,giant,gith,gnomish,goblin,halfling,ignan,infernal,orc,primordial,sylvan,terran,thieves' cant,undercommon").split(','),
);

/** A language of the book's own written without its source ("umbral") gets the record's: 5etools takes it no other way. */
function withLanguageSources(value: unknown, source: string): unknown {
  if (!Array.isArray(value)) return value;
  const named = (n: string) => (PLAIN_LANGUAGES.has(n) || n.includes('|') ? n : `${n}|${source}`);
  return value.map((v) => (isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [named(k), x])) : v));
}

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
    out.push(checkRecord(shortIds(r), input, n));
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
    const plain = strings(input.quoteText).map(untag).join(' ');
    const text = loose(plain);
    // A tag can be quoted as its roll or link, or as what a reader sees of it.
    const readings = [text, ...[rollsAsShown, linksByName, attackAsWritten].map((as) => loose(strings(input.quoteText).map(as).join(' ')))];
    /** Whether the text gives any DC, a number or in words. */
    const hasDc = /\bDCs?(?![a-z])|\bdifficulty class\b/i.test(plain);
    const scales = new Set(input.scales);
    const assumed = (Array.isArray(r.leftOut) ? r.leftOut.filter(isObj) : []).filter((x) => x.assumed).map((x) => String(x.reason ?? ''));
    const ownDamage = input.doc && isObj(input.doc.data.system) && isObj(input.doc.data.system.damage) ? input.doc.data.system.damage : {};
    const weapon = [ownDamage.base, ownDamage.versatile].filter(isObj).map((p) => `${String(p.number || 1)}d${String(p.denomination ?? '')}`);
    const c = new Checker(refs, text, scales, assumed.join(' ').toLowerCase(), weapon.join(' '));
    c.onCreature = !!input.doc?.actor;
    if (input.besideText) c.beside = loose(strings(input.besideText).map(untag).join(' '));
    c.theirs = JSON.stringify(input.side ?? '').match(/@flags\.[\w.-]+/g) ?? [];
    const asked = r.verdict;
    const flags = new Set<ReviewFlag>();
    const why = typeof r.why === 'string' ? r.why : '';
    const activitiesIn = Array.isArray(r.activities) ? r.activities.filter(isObj) : [];
    const effectsIn = Array.isArray(r.effects) ? r.effects.filter(isObj) : [];
    const nativeIn = Array.isArray(r.native) ? r.native.filter(isObj) : [];
    const scalesIn = Array.isArray(r.scales) ? r.scales.filter(isObj) : [];
    const leftOut = Array.isArray(r.leftOut) ? r.leftOut.filter(isObj) : [];
    let system = isObj(r.system) ? r.system : undefined;
    const docType = typeof r.type === 'string' ? r.type : undefined;
    const sideData = r.sideData === 'keep' || r.sideData === 'remove' ? r.sideData : undefined;
    if (asked !== 'keep' && asked !== 'change') c.errors.push(`${where}: verdict "${String(asked)}" (keep or change)`);
    const hasChanges =
      activitiesIn.length || effectsIn.length || nativeIn.length || scalesIn.length || system || docType;
    if (asked === 'keep' && hasChanges) c.errors.push(`${where}: "keep" with changes`);
    // A "change" carrying only a note and leftOut is a keep with the wrong label (rule 2 says so); its notes stand.
    const nothing = asked === 'change' && !hasChanges && sideData !== 'remove';
    if (nothing) c.warnings.push(`${where}: "change" with nothing changed, read as "keep"`);
    const verdict = nothing ? 'keep' : asked;
    if (input.hasSideData && !sideData) c.warnings.push(`${where}: it has the creator's side data, and the reply doesn't say keep or remove`);
    if (!input.hasSideData && sideData) c.warnings.push(`${where}: "sideData" on a record with none (ignored)`);
    if (input.hasSideData && sideData === 'remove') flags.add('removes-side-data');
    if (input.hasSideData && sideData !== 'remove' && verdict === 'change') flags.add('beside-side-data');

    if (!why) c.warnings.push(`${where}: no "why"`);

    // Quotes.
    const quotes: { what: string; quote: string }[] = [];
    const quote = (what: string, q: unknown, needed = true) => {
      if (typeof q !== 'string' || !q.trim()) {
        if (needed) c.errors.push(`${where} ${what}: no quote`);
        return;
      }
      quotes.push({ what, quote: q });
      // A note about what was left out changes nothing, so a quote of a field there is no mistake.
      // A subclass's own record often has no text, and its spells only in a field.
      const from = what.startsWith('native ') ? [...readings, loose(JSON.stringify(input.raw ?? {}))] : readings;
      if (!from.some((t) => quoteIn(q, t) || quoteNear(q, t))) (needed ? c.errors : c.warnings).push(`${where} ${what}: quote not in the record's text: "${q.slice(0, 90)}"`);
    };
    for (const a of activitiesIn) quote(`activity ${String(a.name ?? a.type ?? a.foundryId)}`, a.quote, !a.drop);
    // An effect without a quote stands on the sentence of the button that applies it.
    const button = (x: Obj) => activitiesIn.find((a) => typeof a.quote === 'string' && Array.isArray(a.effects) && a.effects.some((y) => isObj(y) && !!x.foundryId && y.foundryId === x.foundryId));
    for (const x of effectsIn) quote(`effect ${String(x.name ?? x.foundryId)}`, x.quote || button(x)?.quote, !x.drop);
    for (const x of nativeIn) quote(`native ${String(x.field)}`, x.quote);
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
        ...(nativeIn.length ? { native: nativeIn } : {}),
        ...(scalesIn.length ? { scales: scalesIn } : {}),
      },
    };

    const doc = input.doc;
    const finish = (): CheckedRecord => {
      result.flags = [...flags];
      if (c.warnings.length) result.flags.push('warnings');
      result.verdict = c.errors.length ? 'invalid' : verdict === 'change' || sideData === 'remove' ? 'change' : 'keep';
      return result;
    };
    // A spell whose creature's own record names it, and a reply that writes no summon: the converter's gives no bonuses.
    if (opts.creatures && input.key.prop === 'spell' && !input.hasSideData && !activitiesIn.some((x) => x.type === 'summon' || isObj(x.bonuses) || Array.isArray(x.profiles))) {
      const mine = `${input.key.name}|${input.key.source}`.toLowerCase();
      lacking(c, `${where}: no summon`, [...opts.creatures.values()].filter((x) => x.spell === mine), {}, explainedIn(leftOut));
    }
    if (input.creature) system = checkCreature(c, where, { ...input, creature: input.creature }, r, system, activitiesIn, leftOut);
    if (input.key.prop === 'vehicle') system = checkVehicle(c, where, input, r, system, leftOut);
    if (['trap', 'hazard', 'object'].includes(input.key.prop)) system = checkTrap(c, where, input, r, system);
    if (input.key.prop === 'facility') system = checkFacility(c, where, r, system);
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
    // The brew schema has no place for them on it, and dnd5e runs none from there.
    if (input.key.prop === 'background' && (activitiesIn.length || effectsIn.length))
      c.errors.push(`${where}: a background holds no activities or effects itself; leave them to its feature's record, and give this one native fields only`);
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
      if (field === 'options.count') {
        const lists = optionLists(input.raw);
        const [list] = lists;
        if (lists.length !== 1) c.errors.push(`${w}: ${lists.length ? `its text has ${lists.length} lists of options, and this can't say which` : 'its text has no list of options'}`);
        else if (!Number.isInteger(x.value) || Number(x.value) < 1 || Number(x.value) > list.size)
          c.errors.push(`${w}: a number from 1 to ${list.size}, as many options as the list has`);
        else nativeOut.push({ field: `${list.path}.count`, value: x.value, quote: String(x.quote ?? ''), ...(list.count !== undefined && { from: list.count }) });
        continue;
      }
      // 5etools' "other" names no language, so nothing reaches the sheet.
      if (field === 'languageProficiencies' && ['race', 'subrace', 'background'].includes(input.key.prop) && Array.isArray(x.value) && x.value.some((v) => isObj(v) && v.other === true))
        c.errors.push(`${w}: "other" puts no language on the sheet; name it ("its name in lower case|SOURCE": true), or "any": 1 for one the player picks`);
      if (input.raw && getPath(input.raw, field) !== undefined)
        c.warnings.push(`${w}: the record already has it; the proposal replaces it`);
      const value = field === 'languageProficiencies' ? withLanguageSources(x.value, input.key.source) : x.value;
      nativeOut.push({ field, value, quote: String(x.quote ?? '') });
    }
    if (nativeOut.length) result.native = nativeOut;

    if (scalesIn.length) result.scales = scalesIn;

    // Document type.
    const ourType = doc ? String(doc.data.type ?? '') : '';
    if (docType) {
      if (!['item', 'baseitem', 'magicvariant'].includes(input.key.prop)) c.errors.push(`${where}: "type" is for items only`);
      c.enumIs(`${where} type`, docType, DOC_TYPES);
    }
    const finalType = docType ?? ourType;
    if (activitiesIn.some((a) => !a.drop) && NO_ACTIVITIES.has(finalType))
      c.errors.push(`${where}: activities on a ${finalType} item, which dnd5e gives no activities; ${finalType === 'loot' ? 'set the record\'s "type" to one that can hold them' : 'put what they would do in leftOut'}`);
    if (isObj(system?.uses) && NO_ACTIVITIES.has(finalType))
      c.errors.push(`${where}: uses on a ${finalType} item, which dnd5e gives none; ${finalType === 'loot' ? 'set the record\'s "type" to one that can hold them' : 'put them in leftOut'}`);
    // A type with no activities loses the converter's: the reply has to say so.
    if (docType && docType !== ourType && NO_ACTIVITIES.has(docType) && !leftOut.length) {
      const had = doc && isObj(doc.data.system) ? doc.data.system : {};
      const lost = [
        ...(isObj(had.activities) && Object.keys(had.activities).length ? ['activities'] : []),
        ...(isObj(had.uses) && had.uses.max ? ['uses'] : []),
      ];
      if (lost.length)
        c.errors.push(`${where}: as a ${docType} it loses the converter's ${lost.join(' and ')}, and leftOut doesn't say so`);
    }

    // Activities, merged over the converter's.
    const ours: Record<string, Obj> = doc && isObj(doc.data.system) && isObj(doc.data.system.activities)
      ? (doc.data.system.activities as Record<string, Obj>)
      : {};
    const ourEffects = doc && Array.isArray(doc.data.effects) ? doc.data.effects.filter(isObj) : [];
    const effIds = new Set<string>([
      ...effectsIn.filter((x) => !x.drop).map((x) => String(x.foundryId ?? '')),
      ...ourEffects.map((x) => String(x._id)),
    ]);
    // The enchantments among them, which change an item and not a creature.
    const enchantments = new Set<string>([
      ...ourEffects.filter((x) => x.type === 'enchantment').map((x) => String(x._id)),
      ...effectsIn.filter((x) => !x.drop && x.type === 'enchantment').map((x) => fullId(x.foundryId)),
    ]);
    /** The effects that only the item an enchantment is put on has. */
    const ridden = new Set<string>();
    const applied = new Set<string>();
    const activities: Obj[] = [];
    const droppedActs = new Set<string>();
    /** A spell's buttons that are its casting, paid with something other than a slot. */
    const castings = new Set<Obj>();
    // A magic variant's own enchantment is always written; it isn't the reply's to repeat.
    const isVariant = input.key.prop === 'magicvariant';
    const ourKeys = Object.keys(ours).filter((k) => !(isVariant && ours[k].type === 'enchant'));
    const ownEffects = ourEffects.filter((o) => !(isVariant && o.type === 'enchantment'));
    // The creator's own activity behind one of the converter's: written back
    // as they wrote it, since the converter's copy of a spell has no link
    // when the world lacks it.
    const written = Array.isArray(input.side?.activities) ? input.side.activities.filter(isObj) : [];
    const theirOwn = (o: Obj, id: string, list: Obj[], at: number, count: number): Obj | undefined => {
      const byName = list.filter((w) => !w.foundryId && String(w.name ?? '') === String(o.name ?? '') && (w.type === o.type || !w.type));
      return list.find((w) => w.foundryId && fullId(w.foundryId) === id) ?? (byName.length === 1 && o.name ? byName[0] : list[at] && list.length === count && (list[at].type === o.type || !o.type) ? list[at] : undefined);
    };
    const creators: Record<string, Obj | undefined> = Object.fromEntries(ourKeys.map((k, i) => [k, theirOwn(ours[k], k, written, i, ourKeys.length)]));
    const asWritten = (k: string): Obj => ({ ...(creators[k] ? clone(creators[k]) : asSideActivity(ours[k])), foundryId: k });
    // An added activity gets an id of its own: without one the exporter
    // makes it from its place in the list, as it does for the creator's, and
    // the two could be the same.
    const newActs = new Set<Obj>();
    const newId = (id: string, n: number): string => {
      for (let salt = 0; ; salt++) {
        const made = valueHash([id, 'added', n, salt]).slice(0, 16);
        if (!ours[made]) return made;
      }
    };
    const isSpell = ourType === 'spell';
    const ownIdentifier = doc && isObj(doc.data.system) ? String(doc.data.system.identifier ?? '') : '';
    const ourSubtype = doc && isObj(doc.data.system) && isObj(doc.data.system.type) ? doc.data.system.type.value : '';
    for (const a of activitiesIn)
      for (const p of isObj(a.damage) && Array.isArray(a.damage.parts) ? a.damage.parts.filter(isObj) : []) c.rolled.add(`${Number(p.number) || 1}d${String(p.denomination)}`);
    for (const a of activitiesIn) {
      const aw = `${where} activity ${String(a.name ?? a.type ?? a.foundryId)}`;
      const fid = typeof a.foundryId === 'string' ? a.foundryId : undefined;
      if (fid && !ours[fid]) {
        c.errors.push(`${aw}: foundryId ${fid} isn't one of the converter's activities`);
        continue;
      }
      if (a.drop) {
        if (!fid) c.errors.push(`${aw}: "drop" needs the converter's activity id`);
        if (fid) droppedActs.add(fid);
        continue;
      }
      const { quote: _q, drop: _d, casting, ...rest } = a;
      const base = fid ? { ...asSideActivity(ours[fid]), ...textOf(creators[fid]) } : undefined;
      const theirSpell = fid ? creators[fid]?.spell : undefined;
      // The spell and creatures as they named them: the converter's are links
      // into the world it was read in, and none where that world lacks them.
      if (base && isObj(base.spell) && isObj(theirSpell) && theirSpell.uuid) base.spell.uuid = theirSpell.uuid;
      const theirs = fid && Array.isArray(creators[fid]?.profiles) ? creators[fid].profiles : [];
      if (base && Array.isArray(base.profiles) && base.profiles.length === theirs.length)
        base.profiles = base.profiles.map((p, i) => (isObj(p) && isObj(theirs[i]) && theirs[i].uuid ? { ...p, uuid: theirs[i].uuid } : p));
      if (base && typeof rest.type === 'string' && rest.type !== base.type) {
        for (const k of Object.keys(base)) if (!SHARED_FIELDS.includes(k)) delete base[k];
        c.warnings.push(`${aw}: type ${String(ours[fid!].type)} → ${rest.type}; the converter's ${String(ours[fid!].type)} fields dropped`);
      }
      const full = base ? mergeOver(base, rest) : clone(rest);
      delete full._id;
      full.foundryId = fid ?? newId(input.id, activities.length);
      if (!fid) newActs.add(full);
      c.enumIs(`${aw} type`, full.type, ACTIVITY_TYPES);
      if (!full.type) c.errors.push(`${aw}: no type`);
      // "override" is a field's own. On the activity itself it means the ones written beside it.
      const beside = full.override === true ? OVERRIDABLE.filter((k) => isObj(rest[k])) : [];
      delete full.override;
      // A weapon's range, and a spell's range and target, stand in for an
      // activity's own unless it says so; a reply only writes one to have it.
      const its = finalType === 'weapon' ? ['range'] : full.type === 'cast' ? ['range', 'target'] : [];
      for (const k of [...beside, ...its.filter((x) => isObj(rest[x]) && !('override' in (rest[x] as Obj)))]) (full[k] as Obj).override = true;
      // The same for how long casting it takes and lasts: "an action" for a
      // spell of 10 minutes.
      if (full.type === 'cast')
        for (const [k, has] of [['activation', 'type'], ['duration', 'units']] as const) {
          const said = rest[k];
          if (isObj(said) && said[has] && !('override' in said)) (full[k] as Obj).override = true;
        }
      const act = isObj(full.activation) ? full.activation : {};
      c.enumIs(`${aw} activation`, act.type, e.activation);
      if (!fid && !act.type && !isSpell && full.type !== 'cast') c.errors.push(`${aw}: no activation type`);
      const target = isObj(full.target) ? full.target : {};
      c.enumIs(`${aw} target`, isObj(target.affects) ? target.affects.type : undefined, e.targets);
      c.enumIs(`${aw} area`, isObj(target.template) ? target.template.type : undefined, e.areas);
      // The distances the reply writes itself. A radius may be half a diameter; 5 feet is reach, or a line's usual width.
      for (const [what, size] of [['range', isObj(rest.range) ? rest.range.value : undefined], ['area', isObj(rest.target) && isObj(rest.target.template) ? rest.target.template.size : undefined]] as const) {
        const n = Number(size);
        if (/^\d+$/.test(String(size ?? '')) && n !== 5 && !c.hasNumber(n) && !c.hasNumber(n * 2) && !c.hasMiles(n)) c.errors.push(`${aw} ${what}: ${n} isn't in the record's text (one worked out from it is assumed: name ${n} in a leftOut with "assumed": true)`);
      }
      if (isObj(rest.target) && isObj(target.template) && target.template.type === 'line' && !target.template.width)
        c.errors.push(`${aw}: a line needs its "width" beside its size (template: {"type": "line", "size": "60", "width": "5"}); 5 when the text gives none`);
      if (isObj(rest.target) && isObj(target.template) && ['cylinder', 'wall'].includes(String(target.template.type)) && target.template.height == null)
        c.errors.push(`${aw}: a ${String(target.template.type)} needs its "height" beside its size (template: {"type": "${String(target.template.type)}", "size": "20", "height": "40"}); "" when the text gives none`);
      // dnd5e has no other place for the distance, and reads the activity's range unless it overrides.
      if (isObj(full.teleport)) {
        const { range, ...tp } = full.teleport;
        const far: Obj = { ...(isObj(range) ? range : {}), ...tp };
        full.teleport = far.value ? { ...far, override: true } : tp;
        c.formula(`${aw} teleport`, far.value);
      }
      if (full.type === 'cast' && isObj(full.spell) && isObj(full.spell.challenge))
        for (const k of ['attack', 'save']) c.formula(`${aw} its own ${k}`, full.spell.challenge[k]);
      const cons = isObj(full.consumption) ? full.consumption : {};
      for (const t of Array.isArray(cons.targets) ? cons.targets.filter(isObj) : []) {
        c.enumIs(`${aw} consumption`, t.type, e.consumption);
        // dnd5e finds the feature on the creature by type and identifier, and won't run the activity without one.
        if (t.type === 'itemUses' && t.target && !doc?.actor) {
          let name = String(t.target).replace(/^[a-z]+:/, '');
          // One "s" off can only mean the pool it nearly names.
          const near = opts.pools && !opts.pools.has(name) ? [`${name}s`, name.replace(/s$/, '')].filter((k) => k !== name && opts.pools!.has(k)) : [];
          if (near.length === 1) name = near[0];
          else if (!opts.pools?.has(name)) name = opts.poolParts?.get(name) ?? name;
          if (name === ownIdentifier) t.target = '';
          // A cost of the creator's own button, in a book this file leans on, is theirs: only one the reply writes is checked.
          else if (opts.pools && !opts.pools.has(name) && isObj(rest.consumption)) {
            const like = [...opts.pools.keys()].filter((k) => [...k.split('-'), ...opts.pools!.get(k)!.toLowerCase().split(' ')].some((w) => w.length > 1 && name.split('-').includes(w))).slice(0, 5);
            c.errors.push(`${aw}: spends the uses of "${String(t.target)}", which is no feature of this file or of dnd5e's own${like.length ? ` (there is ${like.map((k) => `feat:${k}`).join(', ')})` : ''}; name one, or leave the cost in leftOut and in the button's name`);
          } else t.target = `feat:${name}`;
        }
        // dnd5e finds the item on the creature by its identifier, and won't run the activity without one.
        if (t.type === 'material') {
          const name = String(t.target ?? '');
          if (!/^([a-z]+:)?[a-z0-9]+(-[a-z0-9]+)*$/.test(name))
            c.errors.push(`${aw}: spends a material without naming it; "target" is an item's identifier (its name in lower case with hyphens)`);
          else if (opts.materials && !opts.materials.has(name.replace(/^[a-z]+:/, ''))) {
            const like = [...opts.materials.keys()].filter((k) => k.split('-').some((w) => name.split('-').includes(w))).slice(0, 5);
            const said = `${aw}: spends "${name}", which is no item of the book's${opts.world ? ", dnd5e's or the world's" : " or dnd5e's own"}${like.length ? ` (there is ${like.join(', ')})` : ''}`;
            if (opts.world) c.errors.push(said);
            else c.warnings.push(said);
          }
        }
      }
      for (const t of Array.isArray(cons.targets) ? cons.targets.filter(isObj) : []) c.formula(`${aw} consumption`, t.value);
      if (isObj(cons.scaling)) c.formula(`${aw} scaling max`, cons.scaling.max);
      const uses = isObj(full.uses) ? full.uses : {};
      c.usesMax(`${aw} uses max`, uses.max);
      c.spent(`${aw} uses spent`, uses);
      c.recovery(`${aw} recovery`, uses);
      // dnd5e counts an activity's own uses only when the activity spends them.
      const spends = Array.isArray(cons.targets) ? cons.targets.filter(isObj) : [];
      if (uses.max && !spends.some((t) => t.type === 'activityUses')) {
        full.consumption = { ...cons, targets: [...spends, { type: 'activityUses', value: '1' }] };
        c.warnings.push(`${aw}: it has uses of its own and spent none; it spends one now`);
      }
      const save = isObj(full.save) ? full.save : undefined;
      const check = isObj(full.check) ? full.check : undefined;
      if (save) for (const ab of ([] as unknown[]).concat(save.ability ?? [])) c.enumIs(`${aw} save ability`, ab, ABL);
      if (check) {
        c.enumIs(`${aw} check ability`, check.ability, ['spellcasting', ...ABL]);
        for (const s of Array.isArray(check.associated) ? check.associated : [])
          c.enumIs(`${aw} check`, s, [...e.skills, ...e.tools, ...e.toolTypes]);
      }
      // A vehicle has no proficiency bonus and no one's spellcasting, nor has a trap or an object any that mean something.
      const onVehicle = doc?.actor?.type === 'vehicle' ? 'a vehicle' : { trap: 'a trap', hazard: 'a hazard', object: 'an object' }[trapKind(doc?.actor) ?? ''];
      if (onVehicle && [save?.dc, check?.dc].some((dc) => isObj(dc) && dc.calculation))
        c.errors.push(`${aw}: ${onVehicle} works out no DC by itself: write the text's number as "dc": {"calculation": "", "formula": "15"}. When the text gives none, leave the save out and say in leftOut what to roll`);
      if (onVehicle && /@(?:prof|attributes\.prof|mod)\b/.test(JSON.stringify([rest.attack, rest.damage, rest.healing, rest.save])))
        c.errors.push(`${aw}: "@prof" and "@mod" are nothing on ${onVehicle}: write the text's own numbers`);
      for (const [i, dc] of [save ? (isObj(save.dc) ? save.dc : {}) : undefined, check?.dc].entries()) {
        if (!isObj(dc)) continue;
        c.enumIs(`${aw} dc`, dc.calculation, ['', 'spellcasting', ...ABL]);
        // dnd5e reads a save's blank DC as 0: one the text gives no DC, or
        // only names, takes the user's own (rebuild decisions 107 and
        // 118). (A check without one is just rolled.)
        if (i === 0 && !dc.calculation && !dc.formula)
          c.errors.push(
            `${aw}: no DC, which dnd5e reads as 0. ${hasDc ? "Write the one the text or the CONTEXT gives; when the text only names it, the user's own" : "The text gives none, so write the user's own"} ("calculation": "spellcasting", the ability a weapon attacks with, or the class's spellcasting ability for its feature), and say so in leftOut with "assumed": true${hasDc ? ' and which DC the text meant' : ''}`,
          );
        c.formula(`${aw} dc`, dc.formula);
      }
      // A DC of the reply's own where the text gives none. A spell's is the
      // caster's by the rules, a creature's is worked out from it.
      const newDc = isObj(a.save) && isObj(a.save.dc) ? a.save.dc : {};
      const checkDc = isObj(a.check) && isObj(a.check.dc) ? a.check.dc.formula : undefined;
      const castDc = isObj(a.spell) && isObj(a.spell.challenge) ? a.spell.challenge.save : undefined;
      for (const dc of [newDc.formula, checkDc, castDc])
        if (hasDc && /^\d+$/.test(String(dc ?? '')) && !c.hasNumber(Number(dc))) {
          // One worked out from another ("DC 10, and 5 more for each extra dose") stands beside it.
          const beside = activitiesIn.some((x) => x !== a && isObj(x.save) && isObj(x.save.dc) && /^\d+$/.test(String(x.save.dc.formula ?? '')) && c.hasNumber(Number(x.save.dc.formula)));
          (beside ? c.warnings : c.errors).push(`${aw}: DC ${String(dc)} isn't in the record's text (one worked out from it, as "16 + the item's bonus", is assumed: name ${String(dc)} in a leftOut with "assumed": true)`);
        }
      if (!hasDc && (newDc.calculation || newDc.formula) && !isSpell && !doc?.actor) {
        if (/^\d+$/.test(String(newDc.formula ?? ''))) c.errors.push(`${aw}: the text gives no DC ${String(newDc.formula)}; write the user's own`);
        else {
          flags.add('assumed-rule');
          if (!assumed.length) c.warnings.push(`${aw}: the text gives no DC, so this is the user's own, which leftOut should say with "assumed": true`);
        }
      }
      const lastDc = isObj(full.save) && isObj(full.save.dc) ? full.save.dc.calculation : undefined;
      if (input.castsNothing && lastDc === 'spellcasting' && !leftOut.some((x) => /spellcasting/i.test(String(x.reason ?? ''))))
        c.errors.push(`${aw}: who has this casts no spells, so the DC "spellcasting" lacks an ability modifier. Write the ability it is worked out with in the text or in the class's other features ("calculation": "str"), else the one the attack or feature is used with, with "assumed": true in leftOut. If its user does have a spellcasting ability, say so there`);
      const atk = isObj(full.attack) ? full.attack : undefined;
      if (atk && onVehicle) {
        // With an ability its weapon would add its modifier to the damage too.
        atk.ability = 'none';
        if (!atk.flat || !/\d/.test(String(atk.bonus ?? ''))) c.errors.push(`${aw}: ${onVehicle} adds nothing to an attack by itself: "attack": {"flat": true, "bonus": "6"} with the whole bonus the text gives`);
        else if (/^\s*\+?\d+\s*$/.test(String(atk.bonus)) && !c.hasNumber(Number(atk.bonus))) c.errors.push(`${aw}: a bonus of ${String(atk.bonus)} to hit isn't in the record's text`);
      }
      if (atk) {
        c.enumIs(`${aw} attack ability`, atk.ability, ['', 'spellcasting', 'none', ...ABL]);
        const t = isObj(atk.type) ? atk.type : {};
        c.enumIs(`${aw} attack type`, t.value, ['', 'melee', 'ranged']);
        c.enumIs(`${aw} attack classification`, t.classification, ['', 'weapon', 'spell', 'unarmed']);
        c.formula(`${aw} attack bonus`, atk.bonus);
        const crit = isObj(atk.critical) ? atk.critical.threshold : undefined;
        if (crit != null && !(Number.isInteger(crit) && Number(crit) > 1 && Number(crit) <= 20)) c.errors.push(`${aw} critical threshold: ${String(crit)}`);
        // Weapons add the proficiency bonus; a ring or a wand doesn't.
        const kind = isObj(system?.type) && system.type.value ? system.type.value : ourSubtype;
        const adds = !!onVehicle || finalType === 'weapon' || isSpell || !DOC_TYPES.includes(finalType) || (finalType === 'equipment' && !NO_PROFICIENCY.has(String(kind)));
        // Taken off ("a penalty equal to your proficiency bonus") it isn't counted twice.
        if (adds && !atk.flat && /(?<!-\s*)@(?:attributes\.)?prof\b/.test(String(atk.bonus ?? ''))) {
          // Written as the whole bonus it can only be the one dnd5e adds itself.
          if (/^\s*\+?\s*@(?:attributes\.)?prof\s*$/.test(String(atk.bonus))) {
            atk.bonus = '';
            c.warnings.push(`${aw}: "@prof" taken out of the attack's bonus: a ${isSpell ? 'spell' : finalType} adds it by itself`);
          } else c.errors.push(`${aw}: a ${isSpell ? 'spell' : finalType} adds the proficiency bonus to its attack by itself, so "@prof" in the bonus counts it twice: leave it out`);
        }
        // A wonder's attack adds none, and the attack bonus is as the text has it only when it is "flat".
        const saysIn = (re: RegExp) => leftOut.some((x) => re.test(String(x.reason ?? '')));
        if (!adds && finalType === 'equipment' && !atk.flat && !/@(?:attributes\.)?prof\b/.test(String(atk.bonus ?? '')) && !saysIn(/proficien/i))
          c.errors.push(`${aw}: an attack of a "${String(kind)}" item doesn't add the proficiency bonus by itself: write "bonus": "@prof", or "flat": true when the text gives the whole bonus. If its user isn't proficient, say so in leftOut`);
        // The rules add the modifier to an unarmed strike's damage, and dnd5e does so for none it finds on a feature or an item.
        const hits = isObj(rest.damage) && isObj(full.damage) && Array.isArray(full.damage.parts) ? full.damage.parts.filter(isObj) : [];
        const adding = hits.some((p) => /@mod\b|@abilities\./.test(`${String(p.bonus ?? '')} ${isObj(p.custom) ? String(p.custom.formula ?? '') : ''}`));
        // One die of a blow ("deal 1d6 slashing"), not a hit whose whole damage the text gives ("takes 6d10 lightning damage", "1 point of piercing damage").
        const flat = hits.length > 0 && !Number(hits[0].denomination) && !isObj(hits[0].custom) && /^\d+$/.test(String(hits[0].bonus ?? ''));
        const blow = hits.length > 0 && !flat && !(Number(hits[0].number) > 1) && Array.isArray(hits[0].types) && hits[0].types.length > 0 && hits[0].types.every((x) => ['bludgeoning', 'piercing', 'slashing'].includes(String(x)));
        if (t.classification === 'unarmed' && !doc?.actor && !atk.flat && blow && !adding && !saysIn(/modifier/i))
          c.errors.push(`${aw}: an unarmed strike's damage has no ability modifier, which dnd5e doesn't add here: "bonus": "@mod" in its part. If the text leaves it out on purpose, say so in leftOut`);
        if (!adds && !atk.flat && !/@prof|@attributes\.prof/.test(String(atk.bonus ?? '')))
          c.warnings.push(`${aw}: ${finalType} adds no proficiency bonus to an attack; "bonus": "@prof" adds it`);
      }
      const dmg = isObj(full.damage) ? full.damage : undefined;
      if (dmg) {
        c.enumIs(`${aw} onSave`, dmg.onSave, ['half', 'none', 'full']);
        if (dmg.onSave === 'half' && Array.isArray(dmg.parts) && dmg.parts.length && !/\bhal[fv]/.test(text))
          c.errors.push(`${aw}: half damage on a save, but the text never says half`);
        // Said by the reply itself, not a default: damage it has in mind and didn't write.
        const saidHalf = isObj(rest.damage) && (rest.damage.onSave === 'half' || rest.damage.onSave === 'full');
        // An amount no formula reads ("the damage it just took") is said in leftOut instead.
        if (saidHalf && !(Array.isArray(dmg.parts) && dmg.parts.length) && !leftOut.some((x) => /damage/i.test(String(x.reason ?? ''))))
          c.errors.push(`${aw}: "onSave": "${String(dmg.onSave)}" with no damage: write the damage in "parts" (dice from a scale value as "custom"), or leave onSave out when this button deals none`);
        c.damage(`${aw} damage`, dmg.parts);
        if (isObj(dmg.critical)) c.formula(`${aw} crit bonus`, dmg.critical.bonus);
      }
      // dnd5e lets no resistance or immunity count against damage without a type.
      const typeless = isObj(rest.damage) && Array.isArray(rest.damage.parts) ? rest.damage.parts.filter((p) => isObj(p) && !(Array.isArray(p.types) && p.types.length)) : [];
      if (typeless.length && !leftOut.some((x) => /\btypes?\b/i.test(String(x.reason ?? ''))))
        c.errors.push(`${aw}: damage without a type. Give it in "types"; when the text leaves it open, all it can be ("the weapon's type": bludgeoning, piercing, slashing), and the user picks. When it has none, say so in leftOut`);
      if (full.type === 'transform' && isObj(full.settings)) {
        // dnd5e reads the settings only with this beside them.
        full.transform = { ...(isObj(full.transform) ? full.transform : {}), customize: true };
        for (const x of Array.isArray(full.settings.keep) ? full.settings.keep : []) c.enumIs(`${aw} keep`, x, TRANSFORM_KEEPS);
        for (const x of Array.isArray(full.settings.merge) ? full.settings.merge : []) c.enumIs(`${aw} merge`, x, ['saves', 'skills']);
        c.formula(`${aw} temporary hit points`, full.settings.tempFormula);
      }
      if (full.type === 'summon') {
        // With no profile at all the exporter takes the creatures the record names; an empty one places nothing.
        const wanting = Array.isArray(rest.profiles) ? rest.profiles.filter((p) => isObj(p) && !p.uuid && !p.cr) : [];
        if (wanting.length) c.errors.push(`${aw}: a creature to summon with neither "uuid" ("@creature[Name|Source]") nor "cr" places nothing: name the creature the text means`);
        if (opts.creatures?.size) checkPlaced(c, aw, input, full, Array.isArray(rest.profiles), opts.creatures, leftOut);
        if (isObj(full.match)) c.enumIs(`${aw} match ability`, full.match.ability, ABL);
        for (const [k, v] of Object.entries(isObj(full.bonuses) ? full.bonuses : {})) c.formula(`${aw} bonus ${k}`, v);
        c.formula(`${aw} temporary hit points`, full.tempHP);
      }
      if (isObj(full.healing)) c.damage(`${aw} healing`, [full.healing]);
      if (isObj(full.roll)) c.formula(`${aw} roll`, full.roll.formula);
      // Dice only in the button's name: it rolls none.
      const pays = (Array.isArray(cons.targets) ? cons.targets : []).filter(isObj).map((t) => t.type);
      const paysDice = pays.includes('hitDice');
      // A pool counted in dice ("Regain 2 Reagent Dice") is spent or given back, not rolled.
      // So is one no feature holds ("Smoke (2 Gambit Dice)", "Tap (Cost: 2d6)"): that cost belongs in the name and in leftOut.
      const nameDice = /\d*d\d+|\bdice\b/i.exec(String(rest.name ?? ''))?.[0].toLowerCase();
      const costSaid = !!nameDice && leftOut.some((x) => `${String(x.quote)} ${String(x.reason)}`.toLowerCase().includes(nameDice));
      const saysDice = !costSaid && (pays.includes('itemUses') || pays.includes('activityUses') ? /\d*d\d+/i : /\d*d\d+|\bdice\b/i).test(String(rest.name ?? ''));
      if (full.type === 'utility' && saysDice && !(isObj(full.roll) && full.roll.formula) && !paysDice)
        c.errors.push(`${aw}: its name gives dice, and the button rolls none. Roll them here (a damage or heal activity, or "roll" with their formula); when another button already does, or they are spent, say in the name what this one does without them`);
      const enchants = full.type === 'enchant';
      const links = Array.isArray(full.effects) ? full.effects.filter(isObj) : [];
      for (const x of links) {
        const eid = String(x.foundryId ?? x._id ?? '');
        applied.add(fullId(eid));
        if (!effIds.has(eid)) c.errors.push(`${aw}: applies effect ${eid}, which the reply doesn't define`);
        else if (enchants !== enchantments.has(fullId(eid)))
          c.errors.push(
            enchants
              ? `${aw}: "${eid}" is an effect on a creature; an enchant activity applies one with "type": "enchantment", which changes the item`
              : `${aw}: "${eid}" is an enchantment, which only an activity of type "enchant" applies`,
          );
        const riders = isObj(x.riders) ? x.riders : undefined;
        if (!riders) continue;
        // Named by a bare id, or as the schema has it.
        if (Array.isArray(riders.effect)) riders.effect = riders.effect.map((y) => (typeof y === 'string' ? { foundryId: y } : y));
        for (const y of Array.isArray(riders.effect) ? riders.effect.filter(isObj) : []) {
          const rid = String(y.foundryId ?? '');
          if (!effIds.has(rid) || enchantments.has(fullId(rid))) c.errors.push(`${aw}: rider "${rid}" isn't an ordinary effect the reply defines`);
          ridden.add(fullId(rid));
        }
      }
      if (enchants) {
        if (!links.length && (!fid || rest.type || rest.effects)) c.errors.push(`${aw}: it applies no enchantment, so it does nothing: name one from "effects" (ENCHANTMENT) with what it changes on the item`);
        const limits = isObj(full.restrictions) ? full.restrictions : {};
        c.enumIs(`${aw} restrictions type`, limits.type, DOC_TYPES);
        for (const x of Array.isArray(limits.categories) ? limits.categories : [])
          c.enumIs(`${aw} restrictions category`, x, [...e.weaponTypes, ...e.armor, ...e.miscEquipment, ...e.consumableTypes, ...e.toolTypes, ...e.lootTypes]);
        for (const x of Array.isArray(limits.properties) ? limits.properties : []) c.enumIs(`${aw} restrictions property`, x, e.properties);
        if (!limits.type && [limits.categories, limits.properties].some((x) => Array.isArray(x) && x.length))
          c.errors.push(`${aw}: dnd5e reads restrictions on category and property only with a "type" beside them`);
        // The item it is on may be magical, and dnd5e would refuse it.
        if (isObj(full.enchant) && full.enchant.self === true) full.restrictions = { ...limits, allowMagical: true };
        else if (isObj(full.enchant)) delete full.enchant.self;
      }
      if (isSpell && doc && isObj(doc.data.system)) {
        const spell = doc.data.system;
        if (isObj(full.activation) && !full.activation.override && full.activation.type &&
            isObj(spell.activation) && full.activation.type !== spell.activation.type) {
          full.activation.override = true;
          c.warnings.push(`${aw}: activation differs from the spell's; override set`);
        }
        // The casting itself, when the text has it paid with something other than a slot.
        if (casting === true) castings.add(full);
        const later = casting !== true && isObj(full.consumption) && full.consumption.spellSlot === false;
        // With the spell's own duration, a later button would start concentrating again, which ends the spell.
        const lasts = isObj(full.duration) ? full.duration : {};
        if (later && !lasts.override && Array.isArray(spell.properties) && spell.properties.includes('concentration'))
          full.duration = { units: 'inst', ...lasts, override: true };
        // "Special" is rarely a spell's casting time: such a button mostly comes after it.
        const first = isObj(spell.activation) ? spell.activation.type : undefined;
        const said = isObj(a.consumption) && a.consumption.spellSlot === true;
        if (Number(spell.level) > 0 && !later && !said && isObj(full.activation) && ['special', 'turnStart', 'turnEnd'].includes(String(full.activation.type)) && full.activation.type !== first)
          c.errors.push(`${aw}: its activation is "${String(full.activation.type)}" and it would spend another spell slot: "consumption": {"spellSlot": false} when it comes after the casting, {"spellSlot": true} when the text has it spend one`);
        if (!fid && Object.keys(ours).length && !later)
          c.warnings.push(`${aw}: an added spell activity spends a spell slot each use; after the casting it should say "spellSlot": false`);
      }
      activities.push(full);
    }

    // A plain button beside a cast of the same spell: two buttons, and only one casts it.
    const lower = (s: string) => s.toLowerCase().replace(/[’']/g, "'").trim();
    for (const a of newActs) {
      // One that applies an effect does what a cast can't.
      if (a.type !== 'utility' || (Array.isArray(a.effects) && a.effects.length)) continue;
      const cast = ourKeys.find((k) => !droppedActs.has(k) && taggedSpell(ours[k]) && lower(String(a.name ?? '')).startsWith(lower(taggedSpell(ours[k])!)));
      if (cast)
        c.errors.push(`${where} activity ${String(a.name)}: the converter's cast ${cast} is already the button for ${taggedSpell(ours[cast])}; change that one by its id. If this does something else, name it for that`);
    }

    // One of a spell's activities is the casting: its slot, and its concentration.
    if (isSpell && doc && isObj(doc.data.system)) {
      const kept = [
        ...ourKeys.filter((k) => !droppedActs.has(k) && !activities.some((a) => a.foundryId === k)).map((k) => ours[k]),
        ...activities,
      ];
      const lasting = Array.isArray(doc.data.system.properties) && doc.data.system.properties.includes('concentration');
      // One with uses of its own in place of a slot is a casting, too ("you can use this a number of times equal to your proficiency bonus").
      const pays = (a: Obj) => isObj(a.uses) && !!a.uses.max;
      const casts = (a: Obj) =>
        castings.has(a) ||
        !(isObj(a.consumption) && a.consumption.spellSlot === false && !pays(a)) && !(lasting && isObj(a.duration) && a.duration.override === true);
      // Only of a reply that writes activities: the creator's own, left alone, may cast another way.
      if (activitiesIn.length && kept.length && !kept.some(casts))
        c.errors.push(`${where}: no button casts the spell: each one is for after the casting ("spellSlot": false, or a duration of its own). Keep or add one that takes the spell's own casting time, slot and duration; one the text has paid with something other than a slot says "casting": true beside its "spellSlot": false`);
    }

    // Effects.
    const effects: Obj[] = [];
    // The converter's effects a reply changes or drops, by id.
    const changedEffects = new Map<string, Obj | null>();
    const writtenEffects = Array.isArray(input.side?.effects) ? input.side.effects.filter(isObj) : [];
    const creatorsEffect = (o: Obj): Obj | undefined =>
      theirOwn({ name: o.name }, String(o._id), writtenEffects, ownEffects.indexOf(o), ownEffects.length);
    const seenEffects = new Set<string>();
    for (const x of effectsIn) {
      const ew = `${where} effect ${String(x.name ?? x.foundryId)}`;
      const { quote: _q, drop, ...rest } = x;
      const own = ourEffects.find((o) => String(o._id) === fullId(rest.foundryId));
      if (seenEffects.has(fullId(rest.foundryId))) c.errors.push(`${ew}: two effects with the foundryId "${String(rest.foundryId)}"`);
      seenEffects.add(fullId(rest.foundryId));
      if (drop) {
        if (!own) c.errors.push(`${ew}: "drop" needs the id of one of the converter's effects`);
        else changedEffects.set(String(own._id), null);
        continue;
      }
      for (const s of Array.isArray(rest.statuses) ? rest.statuses : [])
        if (e.leveledConditions.includes(String(s)))
          c.errors.push(`${ew}: the status "${String(s)}" gives no level of it, so it does nothing. Leave it out, and say in the button's name and in leftOut how many levels to set by hand`);
        else c.enumIs(`${ew} status`, s, [...e.conditions, ...e.statuses]);
      const enchants = enchantments.has(fullId(rest.foundryId));
      const changesIn = Array.isArray(rest.changes) ? rest.changes.filter(isObj) : [];
      for (const ch of changesIn) {
        const key = String(ch.key ?? '');
        if (shim[key]) {
          c.warnings.push(`${ew}: key ${key} is dnd5e's old name; rewritten to ${shim[key]}`);
          ch.key = shim[key];
        }
        // A value that is an object, written as a string of JSON.
        if (typeof ch.value === 'string' && /^\s*\{\s*"/.test(ch.value)) {
          try {
            ch.value = JSON.parse(ch.value);
          } catch {
            // Left as it is: the checks below say what's wrong with it.
          }
        }
        const has = own && (((isObj(own.system) ? own.system.changes : own.changes) ?? []) as unknown[]).some((o) => isObj(o) && o.key === ch.key);
        const onItem = refs.itemKeys.includes(String(ch.key));
        const onActor = patterns.some((p) => p.test(String(ch.key)));
        if (!has && !(enchants ? onItem : onActor))
          c.errors.push(
            enchants && onActor
              ? `${ew}: ${String(ch.key)} is a creature's, and an enchantment changes an item: put it in an effect of its own, named in the activity's "riders"`
              : !enchants && onItem
                ? `${ew}: ${String(ch.key)} is an item's, which only an effect with "type": "enchantment" changes`
                : `${ew}: change key ${String(ch.key)} isn't one ${enchants ? 'of the ITEM KEYS' : "dnd5e's own content uses"}`,
          );
        // Foundry's own "subtract" on a list, in the way dnd5e writes it: "add" with a minus.
        const listed = LISTED_TRAIT.test(String(ch.key));
        if (listed && ch.mode === 'subtract') Object.assign(ch, { mode: 'add', value: `-${String(ch.value).replace(MINUS, '')}` });
        // After every other change, or one that adds it (an item's own effect) puts it back.
        if (listed && ch.mode === 'add' && MINUS.test(String(ch.value))) ch.priority ??= AFTER_ALL;
        const listValue = listed && ch.mode === 'add' ? String(ch.value ?? '').replace(MINUS, '') : ch.value;
        c.enumIs(`${ew} change mode`, ch.mode, ['add', 'override', 'upgrade', 'downgrade', 'multiply', 'custom']);
        c.enumIs(`${ew} replacement`, ch.replacement, ['origin', 'target']);
        const whose = enchants ? undefined : whoseNumbers(ch, (rest.transfer ?? own?.transfer) !== true && applied.has(fullId(rest.foundryId)));
        if (whose) c.errors.push(`${ew}: ${whose}`);
        if (/traits\.(dr|di|dv|dm)\.value$/.test(String(ch.key))) c.enumIs(`${ew} ${String(ch.key)}`, listValue, e.damage);
        if (/details\.type\.value$/.test(String(ch.key))) c.enumIs(`${ew} ${String(ch.key)}`, ch.value, e.creatureTypes);
        if (/traits\.ci\.value$/.test(String(ch.key))) c.enumIs(`${ew} ${String(ch.key)}`, listValue, e.conditions);
        if (/traits\.size$/.test(String(ch.key))) {
          if (ch.mode !== 'add') c.enumIs(`${ew} size`, ch.value, e.sizes);
          else if (!/^[+-]?[1-9]$/.test(String(ch.value).trim()))
            c.errors.push(`${ew}: ${String(ch.key)} with mode "add" takes how many sizes larger ("1", or "-1" for smaller); a size of its own takes "override"`);
        }
        if (/\.ac\.formulas?$/.test(String(ch.key))) c.formula(`${ew} Armor Class`, isObj(ch.value) ? ch.value.formula : ch.value);
        if (/\.ac\.formulas$/.test(String(ch.key)) && (ch.mode !== 'add' || (isObj(ch.value) && !ch.value.formula)))
          c.errors.push(`${ew}: ${String(ch.key)} takes mode "add" and a value like {"formula": "13 + @abilities.dex.mod"}`);
        if (!enchants) continue;
        if (ch.key === 'system.properties') c.enumIs(`${ew} property`, String(ch.value).replace(MINUS, ''), e.properties);
        if (/damage\.(base\.)?types$/.test(String(ch.key))) c.enumIs(`${ew} ${String(ch.key)}`, String(ch.value).replace(MINUS, ''), e.damage);
        if (ch.key === 'system.damage.parts') {
          if (isObj(ch.value)) c.damage(`${ew} damage`, [ch.value]);
          else c.errors.push(`${ew}: the value of system.damage.parts is a DAMAGE, {"number": 1, "denomination": 4, "types": ["cold"]}`);
        }
      }
      const ac = own ? undefined : armorClassProblem(changesIn);
      if (ac) c.errors.push(`${ew}: ${ac}`);
      // One the item puts on itself finds it magic already.
      const onMagicSelf = (id: string) => {
        const by = activitiesIn.filter((a) => a.type === 'enchant' && Array.isArray(a.effects) && a.effects.some((x) => isObj(x) && fullId(x.foundryId) === id));
        const had = doc && isObj(doc.data.system) ? doc.data.system.properties : undefined;
        return by.length > 0 && by.every((a) => isObj(a.enchant) && a.enchant.self === true) && Array.isArray(had) && had.includes('mgc');
      };
      if (enchants && !own) {
        if (!changesIn.length) c.errors.push(`${ew}: an enchantment with no changes leaves the item as it was; write what it changes (ITEM KEYS), at least its name and description`);
        if (changesIn.some((x) => /magicalBonus$/.test(String(x.key))) && !changesIn.some((x) => x.key === 'system.properties' && x.value === 'mgc') && !onMagicSelf(fullId(rest.foundryId)))
          c.errors.push(`${ew}: dnd5e counts a magic bonus only on a magic item: add {"key": "system.properties", "mode": "add", "value": "mgc"}, or write a bonus that isn't magic with activities[attack].attack.bonus and system.damage.bonus`);
        if (!isVariant && !applied.has(fullId(rest.foundryId))) c.errors.push(`${ew}: no enchant activity applies it`);
      }
      if (isObj(rest.duration) && rest.duration.units)
        c.enumIs(`${ew} duration`, rest.duration.units, ['seconds', 'minutes', 'hours', 'days', 'rounds', 'turns']);
      if (isObj(rest.duration) && rest.duration.expiry) {
        c.enumIs(`${ew} expiry`, rest.duration.expiry, EXPIRIES);
        // One that ends on a turn or a rest has no length; dnd5e clears it.
        rest.duration = { expiry: rest.duration.expiry };
      }
      if (!/^[A-Za-z0-9]{1,16}$/.test(String(rest.foundryId ?? ''))) c.errors.push(`${ew}: foundryId "${String(rest.foundryId)}" must be 1-16 letters or digits`);
      const full: Obj = own ? { ...asSideEffect(own), ...textOf(creatorsEffect(own)), ...rest, foundryId: String(own._id) } : rest;
      // One that an activity applies now isn't one to switch on by hand.
      if (own && rest.transfer === false && !('disabled' in rest)) delete full.disabled;
      // An enchantment is on what it is put on; what rides along is always on there.
      if (enchants && !own) delete full.transfer;
      if (ridden.has(fullId(rest.foundryId))) full.transfer = true;
      // The schema writes these two only when true.
      for (const k of ['transfer', 'disabled']) if (full[k] !== true) delete full[k];
      if (own) changedEffects.set(String(own._id), full);
      effects.push(full);
    }

    // Effects by slot level: two whose levels overlap both apply, and their totals add up (+1 and +2 is +3).
    for (const a of activities) {
      const byLevel = (Array.isArray(a.effects) ? a.effects : []).filter(isObj).flatMap((x) => {
        const effect = effects.find((f) => fullId(f.foundryId) === fullId(x.foundryId));
        const level = isObj(x.level) ? x.level : {};
        const adds = (effect && Array.isArray(effect.changes) ? effect.changes : []).filter((ch): ch is Obj => isObj(ch) && ch.mode === 'add' && /^[+-]?\d+$/.test(String(ch.value)));
        return effect && adds.length ? [{ effect, adds, leveled: isObj(x.level), min: Number(level.min) || 0, max: Number(level.max) || Infinity }] : [];
      });
      // The first pair says it for all of them.
      pairs: for (const [i, x] of byLevel.entries())
        for (const y of byLevel.slice(i + 1)) {
          const from = Math.max(x.min, y.min);
          if (!(x.leveled || y.leveled) || from > Math.min(x.max, y.max)) continue;
          const key = x.adds.find((p) => y.adds.some((q) => p.key === q.key && Number(p.value) !== Number(q.value)))?.key;
          if (!key) continue;
          c.errors.push(`${where}: "${String(x.effect.name)}" and "${String(y.effect.name)}" both apply at level ${from}, and their ${String(key)} adds up. When each holds the whole bonus, end every lower one's "level" with a "max", so that one applies at each level`);
          break pairs;
        }
    }

    // dnd5e refuses a button that spends uses its item doesn't have.
    const usesOf = (v: unknown): unknown => (isObj(v) && isObj(v.uses) ? v.uses.max : undefined);
    if (doc && !doc.actor && !isVariant && !(usesOf(system) ?? usesOf(doc.data.system)))
      for (const a of activitiesIn) {
        const targets = !a.drop && isObj(a.consumption) && Array.isArray(a.consumption.targets) ? a.consumption.targets.filter(isObj) : [];
        if (!targets.some((t) => t.type === 'itemUses' && !t.target)) continue;
        const called = String(doc.data.name ?? '').toLowerCase();
        const named = [...(opts.pools ?? [])].filter(([id, n]) => id !== ownIdentifier && n.toLowerCase() === called).map(([id]) => `feat:${id}`);
        c.errors.push(`${where} activity ${String(a.name ?? a.type)}: spends this record's own uses, and it has none. Give them in "system": {"uses": …}, or name the feature that has them as the "target"${named.length ? ` (${named.join(' or ')})` : ''}`);
      }

    // System fields.
    if (system) {
      const u = isObj(system.uses) ? system.uses : undefined;
      if (u) {
        c.usesMax(`${where} uses max`, u.max);
        c.spent(`${where} uses spent`, { ...(doc && isObj(doc.data.system) && isObj(doc.data.system.uses) ? doc.data.system.uses : {}), ...u });
        c.recovery(`${where} recovery`, u);
        const ourUses = doc && isObj(doc.data.system) && isObj(doc.data.system.uses) ? doc.data.system.uses : {};
        const back = Array.isArray(u.recovery) ? u.recovery : Array.isArray(ourUses.recovery) ? ourUses.recovery : [];
        // One that waits for days or longer has none in dnd5e: the text says when (rebuild decision 101).
        const long = /\b(?:again|recharge\w*|regain\w*)\b[^.]*\b(?:(?:\w+|\d) (?:days|weeks|months|years|tendays)|an? (?:week|tenday|month|year|century))\b/i.test(plain);
        // A charm is gone once it is used up.
        const gone = input.key.prop === 'reward' && !/\b(?:rest|dawn)\b/i.test(plain);
        if (u.max && !back.length && finalType !== 'consumable' && !long && !gone)
          c.warnings.push(`${where}: uses with no recovery, so nothing brings them back`);
      }
      if (isObj(system.damage)) c.damage(`${where} weapon damage`, [system.damage.base, system.damage.versatile]);
      if (isObj(system.type) && system.type.value) {
        const t = String(system.type.value);
        const all = [...e.consumableTypes, ...e.lootTypes, ...e.armor, ...e.miscEquipment, ...e.weaponTypes, ...e.featureTypes, ...e.toolTypes];
        c.enumIs(`${where} system type`, t, all);
        if (t === 'ammo') c.enumIs(`${where} ammunition subtype`, system.type.subtype, e.ammoTypes);
        if (t === 'poison') c.enumIs(`${where} poison subtype`, system.type.subtype, e.poisonTypes);
      }
      for (const p of Array.isArray(system.properties) ? system.properties : []) c.enumIs(`${where} property`, p, e.properties);
      c.enumIs(`${where} attunement`, system.attunement, ['required', 'optional']);
    }

    // The side-data entry.
    const entry: Obj = { ...sideEntryKeys(input.key) };
    // On a record with a creator's side data the entry has all it holds, theirs
    // included, in place of theirs. Joined to theirs, what changed would be
    // there twice, what was added would move the ids theirs get from their
    // place, and a system field would hide the rest of their system data; and
    // with "remove" theirs is gone, but what the reply doesn't drop stays.
    const writes = activitiesIn.length > 0 || effectsIn.length > 0 || !!system || !!docType;
    const inPlace = input.hasSideData && writes;
    const removed = inPlace && sideData === 'remove';
    if (removed)
      for (const [k, v] of Object.entries(input.side ?? {}))
        if (!['name', 'source', '_merge', 'activities', 'effects', 'system', 'type'].includes(k) && !(k in entry)) entry[k] = clone(v);
    const theirSystem = inPlace && isObj(input.side?.system) ? (expandPaths(clone(input.side.system)) as Obj) : {};
    delete theirSystem.activities;
    if (system || (removed && Object.keys(theirSystem).length)) {
      const sys: Obj = clone(system ?? {});
      // Properties are added: side data replaces the list, and the magic tag would go with it.
      const had = doc && isObj(doc.data.system) ? doc.data.system.properties : undefined;
      if (Array.isArray(sys.properties) && Array.isArray(had)) sys.properties = [...new Set([...had, ...(sys.properties as unknown[])])];
      entry.system = mergeOver(theirSystem, sys);
    }
    if (docType && docType !== ourType) entry.type = docType;
    else if (removed && input.side?.type) entry.type = input.side.type;
    const wholeActs = droppedActs.size > 0 || (inPlace && ourKeys.length > 0 && !NO_ACTIVITIES.has(finalType) && (activities.length > 0 || removed));
    if (wholeActs) {
      entry.activities = [
        ...ourKeys.filter((k) => !droppedActs.has(k)).map((k) => activities.find((a) => a.foundryId === k) ?? asWritten(k)),
        ...newActs,
      ];
    } else if (activities.length) {
      // The exporter's `_merge` lets an added activity take the place of one
      // of ours of its type (the same name, or the only one of that type with
      // either unnamed): ours that an added one would take are written out
      // too, so they stay.
      const label = (v: unknown) => String(v ?? '').toLowerCase();
      const taken = ourKeys.filter(
        (id) =>
          !activities.some((a) => a.foundryId === id) &&
          // The plain "Use" of something used up, which the exporter writes
          // only when nothing else gives it an activity.
          ((finalType === 'consumable' && ours[id].type === 'utility' && ours[id].name === 'Use') ||
            [...newActs].some(
              (a) =>
                a.type === ours[id].type &&
                (label(a.name) === label(ours[id].name) ||
                  (ourKeys.filter((x) => ours[x].type === ours[id].type).length === 1 && (!a.name || !ours[id].name))),
            )),
      );
      entry.activities = [...taken.map(asWritten), ...activities];
    }
    // An effect the reply drops is applied by nothing any more.
    const droppedEffects = new Set([...changedEffects].flatMap(([k, v]) => (v ? [] : [k])));
    const acts = Array.isArray(entry.activities) ? (entry.activities as Obj[]) : [];
    const links = (a: Obj | undefined): string[] => (Array.isArray(a?.effects) ? a.effects.filter(isObj) : []).map((x) => fullId(x._id ?? x.foundryId));
    if (droppedEffects.size)
      for (const a of acts) if (Array.isArray(a.effects)) a.effects = a.effects.filter((x) => !(isObj(x) && droppedEffects.has(fullId(x.foundryId))));
    // The same for effects.
    const wholeEffects = [...changedEffects.values()].includes(null) || (inPlace && ownEffects.length > 0 && (effects.length > 0 || removed));
    if (wholeEffects) {
      const applied = [new Set(ourKeys.flatMap((id) => links(ours[id]))), new Set((entry.activities ? acts : ourKeys.map((id) => ours[id])).flatMap(links))];
      entry.effects = [
        ...ownEffects.flatMap((o) => {
          const id = String(o._id);
          const now = changedEffects.get(id);
          // One only a dropped activity applied goes with it.
          const loose = !now && o.transfer !== true && applied[0].has(id) && !applied[1].has(id);
          return now === null || loose ? [] : [now ?? { ...clone(creatorsEffect(o) ?? asSideEffect(o)), foundryId: id }];
        }),
        ...effects.filter((x) => !changedEffects.has(String(x.foundryId))),
      ];
    } else if (effects.length) entry.effects = effects;
    if (scaleAdv.length) entry.advancement = scaleAdv;
    const merge: Obj = {};
    if (entry.activities && !wholeActs) merge.activities = true;
    if (effects.length && !wholeEffects) merge.effects = true;
    if (Object.keys(merge).length) entry._merge = merge;
    const fields = Object.keys(entry).filter((k) => !(k in sideEntryKeys(input.key)) && k !== '_merge');
    // The brew's schema wants a subclass's short name, which the site takes from its name when there is none.
    if (input.key.prop === 'subclass') entry.shortName ??= input.raw?.shortName ?? input.key.name;
    if (fields.length && input.sideKey) result.side = { array: input.sideKey, entry };

    // Schema.
    // Only what the proposal adds counts: a message the file already has
    // without it (its own `_meta`, a record that already fails) isn't the
    // reply's fault, as "apply to file" keeps a record unless it would add one.
    if (opts.validate && !c.errors.length) {
      const meta = opts.meta ?? {};
      const fileOwn = new Set(opts.validate({ _meta: meta }));
      // An empty list of effects says the item has none; the schema wants one left out.
      const { effects: listed, ...rest } = result.side?.entry ?? {};
      const shown = Array.isArray(listed) && !listed.length ? rest : result.side?.entry;
      // Some have no place in a file (families.ts `SIDE_ARRAY`), so the schema knows none.
      if (result.side && !['foundryVehicle', 'foundryBoon', 'foundryCharoption', 'foundryFacility', 'foundryTrap', 'foundryHazard', 'foundryObject'].includes(result.side.array))
        for (const m of opts
          .validate({ _meta: meta, [result.side.array]: [shown] })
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
