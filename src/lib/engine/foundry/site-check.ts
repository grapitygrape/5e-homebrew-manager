/**
 * engine/foundry/site-check.ts — Browse Foundry's comparisons, with local
 * content or with pasted text: which local entry a Foundry document could be a
 * copy of, the request that has a model compare the two, and its answer. Code
 * only finds the entry and checks the answer's shape; what differs, and whether
 * that matters in play, is the model's to say. Pure.
 */
import { normalizeName } from '../../../../foundry-homebrew-bridge/scripts/lib/match.js';
import { sourceKeys } from '../../../../foundry-homebrew-bridge/scripts/lib/sources.js';
import { isObj, type Obj } from '../../util.ts';
import { splitReply } from '../audit/index.ts';
import type { Entity } from '../types.ts';
import type { CatalogRow } from './types.ts';

/** An entry of the site's data or of a homebrew file. */
export interface LocalCopy {
  /** Its list: `spell`, `item`… */
  type: string;
  name: string;
  source: string;
  /** Every name its source goes by: id, abbreviation, full title. */
  sourceNames: string[];
  /** The homebrew file it's in; none for official data. */
  file?: string;
  entity: Entity;
  /** Pasted by the creator: compared with in place of `entity`. */
  text?: string;
}

/** "Fireball|XPHB". */
export const copyLabel = (
  c: Pick<LocalCopy, 'name' | 'source' | 'text'>,
): string => (c.text === undefined ? `${c.name}|${c.source}` : 'Pasted text');

/** What the creator pasted for a document, in the place of a local entry. */
export const pastedCopy = (name: string, text: string): LocalCopy => ({
  type: 'text',
  name,
  source: '',
  sourceNames: [],
  entity: { name } as Entity,
  text,
});

const GEAR = ['item', 'baseitem', 'itemGroup', 'magicvariant'];
const ITEM_LISTS: Record<string, string[]> = {
  spell: ['spell'],
  feat: [
    'feat',
    'optionalfeature',
    'classFeature',
    'subclassFeature',
    'charoption',
    'reward',
  ],
  class: ['class'],
  subclass: ['subclass'],
  background: ['background'],
  race: ['race', 'subrace'],
  facility: ['facility'],
  weapon: GEAR,
  equipment: GEAR,
  consumable: GEAR,
  tool: GEAR,
  loot: GEAR,
  container: GEAR,
};
const ACTOR_LISTS: Record<string, string[]> = {
  npc: ['monster', 'object', 'trap', 'hazard'],
  vehicle: ['vehicle'],
};
const JOURNAL_LISTS = [
  'variantrule',
  'condition',
  'disease',
  'status',
  'language',
  'deity',
  'table',
  'action',
];

/** The lists a document's local entry could be in; none for a kind the site has no entry of. */
export function localLists(row: CatalogRow): string[] {
  if (row.doc === 'Item')
    // A creature's own feature is part of its stat block, not an entry.
    return row.type === 'feat' && row.sub === 'monster'
      ? []
      : (ITEM_LISTS[row.type] ?? []);
  if (row.doc === 'Actor') return ACTOR_LISTS[row.type] ?? [];
  if (row.doc === 'RollTable') return ['table'];
  return row.doc === 'JournalEntry' ? JOURNAL_LISTS : [];
}

/** The names an entry is found by: its own, and the one the SRD prints it under. */
export const namesOf = (e: Entity): string[] => [
  ...new Set(
    [e.name, e.srd, e.srd52]
      .filter((n): n is string => typeof n === 'string')
      .map(normalizeName)
      .filter(Boolean),
  ),
];

/**
 * Those of the same-named `copies` that `row` could be a copy of. A document
 * that says its book is only ever that book's entry. One that doesn't could be
 * any of them, but the system's own compendiums hold the SRD's.
 */
export function localCopies(
  row: CatalogRow,
  packageId: string,
  copies: LocalCopy[],
): LocalCopy[] {
  const book = row.book ?? '';
  const srd = /^srd\b/i.test(book);
  if (book && !srd) {
    const theirs = sourceKeys([book]);
    return copies.filter((c) =>
      [...sourceKeys(c.sourceNames)].some((k) => theirs.has(k)),
    );
  }
  if (!srd && packageId !== 'dnd5e') return copies;
  const flag = /5\.2/.test(book) || row.rules === '2024' ? 'srd52' : 'srd';
  const printed = copies.filter((c) => c.entity[flag]);
  return printed.length ? printed : copies;
}

/** Entries put to the model for one document; a feature name like "Extra Attack" has dozens. */
const MAX_COPIES = 5;

/** The likeliest of `copies`: for a feature, its class and level are in the document's requirements. */
export function likeliest(copies: LocalCopy[], doc: Obj): LocalCopy[] {
  const system = isObj(doc.system) ? doc.system : {};
  const said = ` ${normalizeName(system.requirements)} `;
  const has = (v: unknown) =>
    (typeof v === 'string' || typeof v === 'number') &&
    said.includes(` ${normalizeName(v)} `);
  const score = ({ entity: e }: LocalCopy) =>
    (has(e.className) ? 2 : 0) +
    (has(e.subclassShortName) ? 2 : 0) +
    (has(e.level) ? 1 : 0);
  return [...copies].sort((a, b) => score(b) - score(a)).slice(0, MAX_COPIES);
}

// --- The request --------------------------------------------------------------

/** Bookkeeping and art: nothing here changes what a document does or says. */
const NOT_COMPARED = new Set([
  '_stats',
  '_key',
  'ownership',
  'sort',
  'folder',
  'img',
  'prototypeToken',
  'flags',
]);

/** A document without its bookkeeping and empty fields. */
export function docForPrompt(value: unknown): unknown {
  if (Array.isArray(value)) {
    const list = value.map(docForPrompt).filter((v) => v !== undefined);
    return list.length ? list : undefined;
  }
  if (isObj(value)) {
    const entries = Object.entries(value).flatMap(([k, v]) => {
      const kept = NOT_COMPARED.has(k) ? undefined : docForPrompt(v);
      return kept === undefined ? [] : [[k, kept] as const];
    });
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value === null || value === '' ? undefined : value;
}

/** A long journal is cut here, and the request says so. */
const MAX_CHARS = 80_000;
function block(value: unknown): string {
  const text =
    typeof value === 'string' ? value : (JSON.stringify(value) ?? '{}');
  return text.length > MAX_CHARS
    ? `(Cut off: only the start is here. Say nothing about what may be in the rest.)\n${text.slice(0, MAX_CHARS)}`
    : text;
}

/** What a document is compared with, as both requests show it. */
export const copyBlock = (c: LocalCopy): string[] =>
  c.text === undefined
    ? [`## Local ${c.type}: ${copyLabel(c)}`, block(c.entity)]
    : [`## ${copyLabel(c)}`, block(c.text)];

export function siteCheckPrompt(doc: Obj, copies: LocalCopy[]): string {
  const pasted = copies[0]?.text !== undefined;
  const entry = pasted ? 'pasted text' : 'local entry';
  return [
    pasted
      ? 'Compare a document from a Foundry VTT world (dnd5e system) with the text it was made from, as its owner pasted it.'
      : 'Compare a document from a Foundry VTT world (dnd5e system) with the same thing in our local data (JSON).',
    `The ${entry} is what the rules say. The question is whether a player and a GM who use the Foundry document get what the ${entry} says.`,
    ...(pasted
      ? [
          `The pasted text may also hold parts of its neighbours in the book. Compare with the part about "${copies[0].name}" only. Line breaks and hyphens left by a PDF are not differences.`,
        ]
      : []),
    '',
    'Rules:',
    '- The two formats differ. Compare what they mean, not how they are written: tags such as {@damage 8d6} against enrichers, field names, order, and wording that says the same are not differences.',
    "- Look at every number and rule: level, range, area, duration, components, damage and its type, saves and DCs, uses and how they come back, costs, conditions, scaling, a creature's statistics and actions.",
    "- In Foundry, a rule may be automated (activities, effects, advancement) or only in the description. A rule that's only in the description is still there: report it only when a button or field that's there gives a wrong result without it.",
    `- A blank Foundry field is a difference only when the ${entry} states a value and the description doesn't.`,
    `- Don't report art, lore, page numbers, prices that only differ in unit, or text the ${entry} keeps in another entry.`,
    "- Report only what you can point to in both texts below. If you aren't sure, leave it out.",
    '',
    'Verdict:',
    `- "right": it works as the ${entry} says.`,
    '- "minor": usable; something small differs or is done by hand, with no wrong result.',
    '- "wrong": a wrong result, or a main part is missing.',
    '',
    copies.length > 1
      ? 'Several local entries have this name. First pick the one the document is a copy of (same class, edition and kind), and compare with that one only. If it is a copy of none of them, set "local" to null.'
      : pasted
        ? 'If the pasted text has nothing about it, set "local" to null.'
        : 'If the local entry is a different thing that only shares the name, set "local" to null.',
    '',
    'Reply with one fenced json block in this shape:',
    `{"local": "${pasted ? 'Pasted text' : 'Name|SOURCE'}", "verdict": "right" | "minor" | "wrong", "summary": "one plain sentence", "differences": [{"what": "Range", "foundry": "60 feet", "local": "120 feet"}]}`,
    `The first "local" is ${pasted ? 'always that' : 'a label below'}, exactly as written; a difference's "local" is what the ${entry} says. "differences" is empty for "right". Keep each value short, and give each difference its own "what".`,
    '',
    '## The Foundry document',
    block(docForPrompt(doc)),
    ...copies.flatMap((c) => ['', ...copyBlock(c)]),
  ].join('\n');
}

// --- The answer ---------------------------------------------------------------

export const VERDICTS = ['right', 'minor', 'wrong'] as const;
export type SiteVerdict = (typeof VERDICTS)[number];

export interface SiteDifference {
  what: string;
  foundry: string;
  local: string;
}

export type SiteCheckResult =
  /** There's no local copy. */
  | { state: 'none' }
  | {
      state: 'checked';
      /** The entry it was compared with (`copyLabel`). */
      local: string;
      verdict: SiteVerdict;
      summary: string;
      differences: SiteDifference[];
    }
  | { state: 'failed'; why: string };

function freeName(base: string, taken: (name: string) => boolean): string {
  let name = base;
  for (let n = 2; taken(name); n++) name = `${base} (${n})`;
  return name;
}

const said = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : v == null ? '' : JSON.stringify(v);

/** The model's answer, read. Throws when it isn't in the shape asked for. */
export function readSiteCheck(
  reply: string,
  copies: LocalCopy[],
): SiteCheckResult {
  let raw: unknown;
  try {
    raw = JSON.parse(splitReply(reply).json);
  } catch {
    throw new Error("The answer isn't valid JSON.");
  }
  if (!isObj(raw)) throw new Error("The answer isn't in the shape asked for.");
  if (raw.local === null) return { state: 'none' };
  const named = said(raw.local).toLowerCase();
  const copy = copies.find((c) => copyLabel(c).toLowerCase() === named);
  if (!copy) throw new Error("The answer doesn't say which entry it compared.");
  const verdict = VERDICTS.find((v) => v === raw.verdict);
  if (!verdict) throw new Error('The answer has no verdict.');
  const differences: SiteDifference[] = [];
  for (const d of Array.isArray(raw.differences) ? raw.differences : []) {
    if (!isObj(d) || !said(d.what)) continue;
    // Its name is what a tick and a note are kept by.
    const what = freeName(said(d.what), (n) =>
      differences.some((x) => x.what === n),
    );
    differences.push({ what, foundry: said(d.foundry), local: said(d.local) });
  }
  if (verdict !== 'right' && !differences.length)
    throw new Error('The answer says it differs, but not where.');
  return {
    state: 'checked',
    local: copyLabel(copy),
    verdict,
    summary: said(raw.summary),
    differences,
  };
}
