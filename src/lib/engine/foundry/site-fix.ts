/**
 * engine/foundry/site-fix.ts — Browse Foundry's "Update Foundry": the request
 * that has a model correct a Foundry document where a comparison found it
 * differs, and its answer carried out. The model names the fields to change,
 * not the whole document, so what it leaves out can't be lost. Code checks
 * that each field is there to change, and that Foundry kept what was written;
 * what to write is the model's to say. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { splitReply } from '../audit/index.ts';
import { enumBlock } from '../intake/prompt.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import {
  copyBlock,
  type LocalCopy,
  type SiteDifference,
} from './site-check.ts';

// --- The request --------------------------------------------------------------

/** One difference to correct, and what the creator says about it. */
export interface FixAsked extends SiteDifference {
  note?: string;
}

/** Left out of the request, and never changed: where a document is, who sees it, its art and its modules' data. */
const KEPT_BACK = new Set([
  '_stats',
  '_key',
  'ownership',
  'sort',
  'folder',
  'img',
  'prototypeToken',
  'flags',
]);

function shown(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shown);
  if (!isObj(value)) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([k, v]) =>
      KEPT_BACK.has(k) ? [] : [[k, shown(v)]],
    ),
  );
}

/** What a world runs: effects are written another way from Foundry 14 on. */
export interface WorldVersions {
  foundry: string;
  dnd5e: string;
}

/** What a new activity or effect holds, as dnd5e 6.1.2's own compendiums have them. */
const NEW_ACTIVITY = [
  'A new activity: {"type": "save", "name": "", "activation": {"type": "action", "value": null, "condition": ""}, "consumption": {"spellSlot": true, "targets": [], "scaling": {"allowed": false, "max": ""}}, "duration": {"units": "inst", "override": false}, "range": {"override": false}, "target": {"override": false, "prompt": true}, "uses": {"max": "", "spent": 0, "recovery": []}, "effects": [{"_id": "<an effect of this document that it applies>"}], and what its type has:',
  '- attack: "attack": {"ability": "", "bonus": "", "flat": false, "type": {"value": "melee", "classification": "spell"}, "critical": {"threshold": null}}, "damage": {"includeBase": true, "critical": {"bonus": ""}, "parts": [DAMAGE]}',
  '- save: "save": {"ability": ["dex"], "dc": {"calculation": "spellcasting", "formula": ""}}, "damage": {"onSave": "half", "parts": [DAMAGE]}',
  '- check: "check": {"associated": ["ath"], "ability": "str", "dc": {"calculation": "", "formula": "15"}}',
  '- damage: "damage": {"critical": {"allow": false, "bonus": ""}, "parts": [DAMAGE]}',
  '- heal: "healing": DAMAGE with types ["healing"] or ["temphp"]',
  '- utility: "roll": {"name": "", "formula": "", "prompt": false, "visible": false}',
  'DAMAGE: {"number": 8, "denomination": 6, "bonus": "", "types": ["fire"], "custom": {"enabled": false, "formula": ""}, "scaling": {"mode": "whole", "number": 1, "formula": ""}}. scaling: what each level or step above adds; mode "" for none.',
  'With "override" false, its range, target and duration are the spell\'s or item\'s own.',
].join('\n');
const newEffect = (foundry: string): string =>
  Number.parseInt(foundry, 10) >= 14 || !foundry
    ? 'A new effect: {"name": "Blessed", "type": "base", "disabled": false, "transfer": false, "statuses": [], "duration": {"value": 60, "units": "seconds"}, "system": {"changes": [{"key": KEY, "type": "add", "value": "1d4", "phase": "initial", "priority": null}]}}. A change\'s type: add, subtract, multiply, override, upgrade, downgrade, custom. The changes are in "system", nowhere else.'
    : 'A new effect: {"name": "Blessed", "type": "base", "disabled": false, "transfer": false, "statuses": [], "duration": {"seconds": 60}, "changes": [{"key": KEY, "mode": 2, "value": "1d4", "priority": null}]}. A change\'s mode: 0 custom, 1 multiply, 2 add, 3 downgrade, 4 upgrade, 5 override.';
const TRANSFER =
  '"transfer": true for what is always on while the item is held or the feature owned; false for what an activity applies, which then names it in its own "effects".';

/** A document cut short can't be corrected safely: what's missing would be guessed at. */
const MAX_DOCUMENT = 300_000;

export function siteFixPrompt(
  doc: Obj,
  copy: LocalCopy,
  asked: FixAsked[],
  note = '',
  versions: WorldVersions = { foundry: '', dnd5e: '' },
): string {
  const document = JSON.stringify(shown(doc));
  if (document.length > MAX_DOCUMENT)
    throw new Error(
      `${String(doc.name)} is too long for one request. Change it in Foundry by hand.`,
    );
  const entry = copy.text === undefined ? 'local entry' : 'pasted text';
  const reference = intakeReference();
  return [
    `Correct a document in a Foundry VTT world (dnd5e system) so that a player and a GM who use it get what the ${entry} says.`,
    'Its owner went through the differences below and wants these corrected.',
    '',
    'Rules:',
    "- Correct what is listed, everywhere the document says it: the field, the activity or effect that uses it, and the description when that says it too. Leave everything else as it is, also what you'd do differently.",
    "- The owner's notes come first, also over the texts.",
    '- Aim for what works in play: a number that is rolled or applied belongs in its field, activity or effect, not only in the description.',
    '- Write fields the way this document writes them: the same names, value types and nesting. Keep the HTML and the enrichers of a description, and give the whole description again when you change part of it.',
    '- If something listed can\'t be corrected in this document, or the document turns out to be right, change nothing for it and say so in "left".',
    '',
    'Reply with one fenced json block in this shape:',
    '{"set": {"system.range.value": "120", "system.activities.<id>.damage.parts": [...]}, "remove": ["effects.<id>"], "left": [{"what": "Range", "why": "one plain sentence"}]}',
    '- A path is field names joined by dots. Something in a list that has an _id (an effect, a creature\'s item, a journal\'s page) goes by that id: "items.<id>.system.uses.max". Any other list is given whole.',
    '- "set": an object is merged into the one there, field by field; anything else replaces what was there. Each path must start from something the document has. To add an activity, an effect or an item, set its whole object under a new id of exactly 16 letters and digits.',
    '- "remove": activities, effects, items or other entries to delete.',
    `- "left" names a difference below by its "what". Leave out "remove" and "left" when empty.`,
    "- Never an _id, a document's type, flags, folders, permissions or art.",
    '',
    '## To correct',
    ...asked.map(
      (d) =>
        `- ${d.what}: Foundry has "${d.foundry || 'nothing'}", the ${entry} "${d.local || 'nothing'}".${d.note?.trim() ? ` The owner says: ${d.note.trim()}` : ''}`,
    ),
    ...(note.trim()
      ? [`- From the owner, about the whole document: ${note.trim()}`]
      : []),
    '',
    '## The Foundry document',
    document,
    '',
    ...copyBlock(copy),
    '',
    '## Values dnd5e knows',
    `For looking up a value or a key only. They are dnd5e ${reference.dnd5e}'s${versions.dnd5e && versions.dnd5e !== reference.dnd5e ? `; this world has ${versions.dnd5e}, so where they differ go by that` : ''}.`,
    enumBlock(reference),
    '',
    '## How a new one is written',
    'A field there already is written as the document has it.',
    NEW_ACTIVITY,
    newEffect(versions.foundry),
    TRANSFER,
  ].join('\n');
}

/** The same request once more, after an answer that couldn't be used. */
export const fixAgain = (prompt: string, why: string): string =>
  `${prompt}\n\n## Your last answer couldn't be used\n${why}\nGive the whole answer again, with that put right.`;

// --- The answer ---------------------------------------------------------------

export interface SiteFix {
  set: Obj;
  remove: string[];
  left: { what: string; why: string }[];
}

export function readSiteFix(reply: string): SiteFix {
  let raw: unknown;
  try {
    raw = JSON.parse(splitReply(reply).json);
  } catch {
    throw new Error("The answer isn't valid JSON.");
  }
  if (!isObj(raw)) throw new Error("The answer isn't in the shape asked for.");
  const fix: SiteFix = {
    set: isObj(raw.set) ? raw.set : {},
    remove: (Array.isArray(raw.remove) ? raw.remove : []).map(String),
    left: (Array.isArray(raw.left) ? raw.left : []).flatMap((l: unknown) =>
      isObj(l) && l.what
        ? [{ what: String(l.what), why: String(l.why ?? '') }]
        : [],
    ),
  };
  if (!Object.keys(fix.set).length && !fix.remove.length && !fix.left.length)
    throw new Error("The answer changes nothing, and doesn't say why.");
  return fix;
}

/** One field as it was and as it is now; `after` undefined: taken out. */
export interface FixChange {
  path: string;
  before: unknown;
  after: unknown;
}

const ID = /^[A-Za-z0-9]{16}$/;
/** Lists of documents inside a document. */
const EMBEDDED = new Set(['effects', 'items', 'pages', 'results']);

const entryAt = (list: unknown[], key: string): number => {
  const byId = list.findIndex((x) => isObj(x) && x._id === key);
  return byId < 0 && /^\d+$/.test(key) ? Number(key) : byId;
};
const at = (value: unknown, key: string): unknown =>
  Array.isArray(value)
    ? value[entryAt(value, key)]
    : isObj(value) && Object.hasOwn(value, key)
      ? value[key]
      : undefined;
const valueOf = (doc: unknown, path: string): unknown =>
  path.split('.').reduce(at, doc);

function merged(old: unknown, value: unknown): unknown {
  if (!isObj(old) || !isObj(value)) return structuredClone(value);
  const out: Obj = { ...old };
  for (const [k, v] of Object.entries(value))
    out[k] = merged(Object.hasOwn(old, k) ? old[k] : undefined, v);
  return out;
}

/** Why a path isn't the model's to change; empty when it is. */
function refused(keys: string[]): string {
  if (keys.some((k) => !/^[\w-]+$/.test(k) || k in Object.prototype))
    return "isn't a path";
  if (keys.some((k) => k === '_id' || KEPT_BACK.has(k)))
    return "isn't to be changed";
  // The document's own field, or that of an item or effect in it: not `system.type`, or an activity's `effects`.
  const last = keys.at(-1)!;
  const own =
    keys.length % 2 === 1 &&
    keys.slice(0, -1).every((k, i) => i % 2 === 1 || EMBEDDED.has(k));
  if (own && last === 'type') return "isn't to be changed";
  return own && EMBEDDED.has(last) ? 'is changed one entry at a time' : '';
}

/**
 * `doc` with the answer carried out, and what that changed. Throws, naming
 * every path that can't be, so the model can be asked again; nothing is done
 * by half.
 */
export function applySiteFix(
  doc: Obj,
  fix: SiteFix,
): { doc: Obj; changes: FixChange[] } {
  const out = structuredClone(doc);
  const wrong: string[] = [];
  const paths: string[] = [];
  const place = (path: string) => {
    const keys = path.split('.');
    const why = refused(keys);
    const last = keys.pop()!;
    const parent = keys.reduce(at, out as unknown);
    if (why) wrong.push(`"${path}" ${why}.`);
    else if (!isObj(parent) && !Array.isArray(parent))
      wrong.push(`"${path}": the document has no "${keys.join('.')}".`);
    else return { parent, last, list: keys.at(-1) ?? '' };
    return null;
  };

  for (const path of fix.remove) {
    const to = place(path);
    if (!to) continue;
    if (at(to.parent, to.last) === undefined)
      wrong.push(`"${path}" isn't there to remove.`);
    else {
      paths.push(path);
      if (Array.isArray(to.parent))
        to.parent.splice(entryAt(to.parent, to.last), 1);
      else delete to.parent[to.last];
    }
  }
  for (const [path, value] of Object.entries(fix.set)) {
    const to = place(path);
    if (!to) continue;
    const { parent, last, list } = to;
    const old = at(parent, last);
    const next = merged(old, shown(value));
    const withId = EMBEDDED.has(list) || list === 'activities';
    if (withId) {
      if (!isObj(next)) {
        wrong.push(`"${path}" has to be an object.`);
        continue;
      }
      if (old === undefined && !ID.test(last)) {
        wrong.push(`"${path}": a new id is exactly 16 letters and digits.`);
        continue;
      }
      next._id = last;
    }
    paths.push(path);
    if (!Array.isArray(parent)) parent[last] = next;
    else if (old !== undefined) parent[entryAt(parent, last)] = next;
    else if (withId) parent.push(next);
    else wrong.push(`"${path}" isn't in that list. Give the list whole.`);
  }
  if (wrong.length) throw new Error(wrong.join('\n'));

  const changes = [...new Set(paths)]
    .map((path) => ({
      path,
      before: valueOf(doc, path),
      after: valueOf(out, path),
    }))
    .filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after));
  return { doc: out, changes };
}

const blank = (v: unknown): boolean =>
  v === undefined || v === null || v === '' || v === false;

/** The fields of `want` that `got` doesn't have, by path. Foundry writes a number for "60", and tidies HTML. */
function lost(want: unknown, got: unknown, path: string): string[] {
  if (blank(want)) return [];
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length < want.length) return [path];
    return want.flatMap((w, i) =>
      lost(
        w,
        isObj(w) && w._id ? at(got, String(w._id)) : got[i],
        `${path}.${i}`,
      ),
    );
  }
  if (isObj(want))
    return Object.entries(want).flatMap(([k, v]) =>
      KEPT_BACK.has(k) ? [] : lost(v, at(got, k), `${path}.${k}`),
    );
  if (typeof want === 'string' && want.includes('<') && !blank(got)) return [];
  return String(want) === String(got) ? [] : [path];
}

/** What of the changes isn't in the document as Foundry has it: a field or value dnd5e doesn't know. */
export const notKept = (changes: FixChange[], stored: Obj): string[] =>
  changes.flatMap((c) =>
    c.after === undefined ? [] : lost(c.after, valueOf(stored, c.path), c.path),
  );

/** Whether two readings of a document are the same, whenever they were saved. */
export const sameDocument = (a: Obj, b: Obj): boolean => {
  const text = (d: Obj) => JSON.stringify({ ...d, _stats: undefined });
  return text(a) === text(b);
};
