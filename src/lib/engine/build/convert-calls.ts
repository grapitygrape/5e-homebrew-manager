/**
 * engine/build/convert-calls.ts — the "convert" requests: the sorted
 * sections of one type batched into calls by the run's call size, the prompt
 * for each, and the check of a reply. A request is an intake call of kind
 * `build-convert` (no records), so it goes through the same queue and
 * files. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { estimateTokens } from '../intake/prompt.ts';
import { ID_PROPS } from '../audit/brew-merge.ts';
import { COVERAGE_FINE, keptShares } from '../convert/coverage.ts';
import { parseJsonReply } from '../intake/reply.ts';
import type { IntakeCallMeta } from '../intake/review.ts';
import { callId, textHash } from '../intake/state.ts';
import { GUIDES_FOR } from './guides.ts';
import { itemFacts, itemNote, type SectionItems } from './item-request.ts';
import type { OutlineSection } from './outline.ts';
import type { BuildFailure, BuildSource, SectionType } from './types.ts';

export const CONVERT_KIND = 'build-convert';
export const CONVERT_TEMPLATE = 'build-convert-1';

type ConvertType = Exclude<SectionType, 'skip'>;

/** The brew list a type's records go in. */
export const BREW_PROP: Readonly<Record<ConvertType, string>> = {
  spell: 'spell',
  item: 'item',
  background: 'background',
  creature: 'monster',
  class: 'class',
  subclass: 'subclass',
  race: 'race',
  feat: 'feat',
  optionalfeature: 'optionalfeature',
  table: 'table',
  book: 'book',
};

export interface ConvertCall {
  meta: IntakeCallMeta;
  prompt: string;
  /** The ids of the sections this call converts, in document order. */
  sections: string[];
  type: SectionType;
}

export interface ConvertInput {
  sections: OutlineSection[];
  /** Section id to type; a section with none, or `skip`, gets no call. */
  types: Record<string, SectionType>;
  /** `outlineText(markdown).split('\n')`, which the sections' lines index. */
  markdown: string[];
  /** The PDF's text by page number. */
  pdfPages?: Record<number, string>;
  /** Printed page = PDF page + pageOffset: the prompt labels the PDF's pages with their printed numbers. */
  pageOffset?: number;
  source: BuildSource;
  /** Guide text by file name. */
  guides: Record<string, string>;
  callTokens: number;
  /** Section id to why its last attempt failed. */
  redo?: Record<string, string>;
  /** Section id to a line for the model about it (what is converted already). */
  notes?: Record<string, string>;
  /** Section id to the magic items code found in it (`sectionItems`), named at its head. */
  items?: Record<string, SectionItems>;
  /** Sections that go on with the record above them (`restSections`): asked in its request. */
  rest?: ReadonlySet<string>;
  /** The site's base items, for the item requests' facts. */
  baseItems?: readonly Obj[];
  /** Class and subclass sections where one begins (the sort's `starts`). */
  starts?: readonly string[];
  now?: string;
  dnd5e?: string;
}

/**
 * What a request of these holds at most, in tokens of book text and in
 * records: a reply has a limit too, and a stat block's record is long even
 * when the export left most of it to the PDF pages.
 */
const REPLY_ROOM: Partial<Record<ConvertType, { text: number; records: number }>> = {
  spell: { text: 5000, records: 25 },
  background: { text: 5000, records: 8 },
  creature: { text: 5000, records: 10 },
};

const isConvertType = (t: SectionType | undefined): t is ConvertType =>
  !!t && t !== 'skip' && t in GUIDES_FOR;

/** The pages a section spans: its own, up to the next page-numbered section's. */
function pagesOf(sections: OutlineSection[], i: number): number[] {
  const first = sections[i].page;
  if (first === undefined) return [];
  const next = sections.slice(i + 1).find((s) => s.page !== undefined)?.page ?? first;
  const last = Math.max(first, next);
  return Array.from({ length: last - first + 1 }, (_, n) => first + n);
}

/** One section as the prompt shows it. */
function sectionBlock(s: OutlineSection, text: string, redo: string | undefined, note: string | undefined): string {
  return [
    `=== SECTION ${s.id}: ${s.heading} ===`,
    ...(note ? [note] : []),
    ...(redo ? [`Fix this from the last attempt: ${redo}`] : []),
    text,
    '=== END SECTION ===',
    '',
  ].join('\n');
}

const pageBlock = (n: number, text: string): string => `--- page ${n} ---\n${text.trim()}\n`;

function promptOf(
  type: ConvertType,
  source: BuildSource,
  guides: Record<string, string>,
  blocks: string[],
  pages: string[],
  facts = '',
): string {
  const prop = BREW_PROP[type];
  // Book text is read from "bookData" (the run writes its own "book" head), so the reply asks for that list.
  const list = type === 'book' ? 'bookData' : prop;
  const sample =
    type === 'book' ? `[{"id": ${JSON.stringify(source.json)}, "source": ${JSON.stringify(source.json)}, "data": [ ... ]}]` : '[ ... ]';
  const guideFiles = GUIDES_FOR[type].filter((f) => guides[f] !== undefined);
  return [
    `You are converting part of a 5e homebrew book, "${source.full}" (${source.rules} rules), into the homebrew format's JSON.`,
    '',
    `${type === 'item' ? 'The sections below hold magic items or gear' : `The sections below are each a ${type}`}. Convert every record in them and leave nothing out.${guideFiles.length ? ` Follow the guide${guideFiles.length > 1 ? 's' : ''} below exactly.` : ''}`,
    ...(type === 'item' ? ['A section names the magic items found in it: use those names, which the book links them by, and the page as "page".'] : []),
    '',
    ...guideFiles.flatMap((f) => [`=== GUIDE: ${f} ===`, guides[f].trim(), '=== END GUIDE ===', '']),
    ...(facts ? [facts] : []),
    'THE SOURCE (use it for _meta, and for the "source" of every record)',
    `- json: ${source.json}`,
    `- abbreviation: ${source.abbreviation}`,
    `- full: ${source.full}`,
    `- author: ${source.author}`,
    '',
    'SECTIONS',
    ...blocks,
    ...(pages.length
      ? [
          'PDF PAGES (the printed pages of the same text, to check against where the sections above look wrong. A page can begin or end with a neighbouring section, which has its own request: convert only the records of the sections above.)',
          ...pages,
          '',
        ]
      : []),
    `Reply with one brew object in a \`\`\`json fence and no other text. Put the records under "${list}"${type === 'item' ? ' and the magic variants under "magicvariant"' : ''}; any other kind of record (such as a class feature) goes in its own list.`,
    `Set "source": ${JSON.stringify(source.json)} on every record.`,
    '',
    '```json',
    `{"_meta": ${JSON.stringify({ sources: [{ json: source.json, abbreviation: source.abbreviation, full: source.full, authors: [source.author] }] })}, "${list}": ${sample}}`,
    '```',
    '',
  ].join('\n');
}

/**
 * The convert requests. A call holds sections of one type, in document
 * order, while the whole prompt (guides, their text, their redo notes and
 * the PDF pages they span) stays within `callTokens`. A section that doesn't
 * fit is a call of its own, over the size if need be: none is dropped. A
 * class or subclass (from one of `starts` to the next) goes whole into a
 * call; only one too big for a call by itself is cut between its sections.
 * So is a magic item with the sections after it that no item was found in
 * (a table of its rarities under its own heading), and a spell, background or
 * creature with the sections that go on with it.
 */
export function convertCalls(input: ConvertInput): ConvertCall[] {
  const { sections, types, markdown, pdfPages, source, guides, callTokens } = input;
  const now = input.now ?? new Date().toISOString();

  const byType = new Map<ConvertType, number[]>();
  sections.forEach((s, i) => {
    const t = types[s.id];
    if (!isConvertType(t)) return;
    byType.set(t, [...(byType.get(t) ?? []), i]);
  });

  const calls: ConvertCall[] = [];
  for (const [type, indexes] of byType) {
    const facts = type === 'item' && input.baseItems ? itemFacts(source, input.baseItems) : '';
    const parts = indexes.map((i) => {
      const s = sections[i];
      const text = markdown.slice(s.start, s.end).join('\n');
      const found = type === 'item' ? input.items?.[s.id] : undefined;
      const note = [...(found ? [itemNote(found)] : []), ...(input.notes?.[s.id] ? [input.notes[s.id]] : [])].join('\n');
      const block = sectionBlock(s, text, input.redo?.[s.id], note);
      const pages = pagesOf(sections, i).filter((n) => pdfPages?.[n]?.trim());
      // Right after a section of the same type, with no item of its own: the rest of the one above.
      const rest =
        (!!input.items && type === 'item' && !found && i > 0 && types[sections[i - 1].id] === 'item') ||
        (!!input.rest?.has(s.id) && i > 0 && types[sections[i - 1].id] === type);
      return { s, text, note, block, pages, rest };
    });

    // Sized by the real prompt of the group, so framing and page headers count.
    // A call holds at least one section, over the size if it must.
    const promptFor = (group: typeof parts): string =>
      promptOf(
        type,
        source,
        guides,
        group.map((p) => p.block),
        [...new Set(group.flatMap((p) => p.pages))]
          .sort((x, y) => x - y)
          .map((n) => pageBlock(n + (input.pageOffset ?? 0), pdfPages![n])),
        facts,
      );
    const room = REPLY_ROOM[type];
    const fits = (group: typeof parts): boolean =>
      (!room || (group.filter((p) => !p.rest).length <= room.records && group.reduce((n, p) => n + estimateTokens(p.text), 0) <= room.text)) &&
      estimateTokens(promptFor(group)) <= callTokens;
    // A class or subclass and its features are one unit; without the sort's starts each section is.
    const starts = new Set(input.starts ?? []);
    const byRecord = (type === 'class' || type === 'subclass') && parts.some((p) => starts.has(p.s.id));
    const units: (typeof parts)[] = [];
    for (const p of parts) {
      if (!units.length || !(p.rest || (byRecord && !starts.has(p.s.id)))) units.push([p]);
      else units[units.length - 1].push(p);
    }
    const groups: (typeof parts)[] = [];
    let cur: typeof parts = [];
    for (const unit of units) {
      if (cur.length && !fits([...cur, ...unit])) {
        groups.push(cur);
        cur = [];
      }
      if (cur.length || fits(unit)) {
        cur.push(...unit);
        continue;
      }
      // Too big for a call by itself: cut between its sections, and the next unit starts a call of its own.
      for (const p of unit) {
        if (cur.length && !fits([...cur, p])) {
          groups.push(cur);
          cur = [];
        }
        cur.push(p);
      }
      groups.push(cur);
      cur = [];
    }
    if (cur.length) groups.push(cur);

    for (const group of groups) {
      const prompt = promptFor(group);
      const id = callId(
        CONVERT_KIND,
        group.map((p) => ({
          id: p.s.id,
          // A note joins the hash only when there is one, so other sections keep their ids.
          hash: textHash(
            `${type}\n${input.redo?.[p.s.id] ?? ''}\n${p.note ? `${p.note}\n` : ''}${p.s.heading}\n${p.text}`,
          ),
        })),
        CONVERT_TEMPLATE,
      );
      const more = group.length > 1 ? ` and ${group.length - 1} more` : '';
      const tokens = estimateTokens(prompt);
      calls.push({
        meta: {
          id,
          kind: CONVERT_KIND,
          label: `Convert ${type}: ${group[0].s.heading}${more}`,
          families: [],
          records: [],
          tokens,
          promptTokens: tokens,
          dnd5e: input.dnd5e ?? '',
          template: CONVERT_TEMPLATE,
          createdAt: now,
        },
        prompt,
        sections: group.map((p) => p.s.id),
        type,
      });
    }
  }
  return calls;
}

/**
 * A record's identity in a run, lowercased: its prop and name, and for the
 * features that repeat a name (a class's at each level) what tells them apart.
 */
/**
 * Records a size limit can split across requests (a subclass's features run over several sections): a repeat
 * is the same record's next part, merged at landing (`mergeParts`), not a duplicate.
 */
export const PART_PROPS: ReadonlySet<string> = new Set(['class', 'subclass']);

/** The feature lists a class or subclass record's parts add up. */
const PART_LISTS = ['classFeatures', 'subclassFeatures'];

/** `part`'s features added to `into`'s, each once, in order. */
export function mergeParts(into: Obj, part: Obj): void {
  for (const k of PART_LISTS) {
    if (!Array.isArray(part[k])) continue;
    const have = Array.isArray(into[k]) ? (into[k] as unknown[]) : [];
    const seen = new Set(have.map((x) => JSON.stringify(x)));
    into[k] = [...have, ...(part[k] as unknown[]).filter((x) => !seen.has(JSON.stringify(x)))];
  }
}

export function recordKey(prop: string, rec: Obj): string {
  const part = (k: string): string => String(rec[k] ?? '');
  const tail =
    prop === 'classFeature'
      ? [part('name'), part('className'), part('level')]
      : prop === 'subclassFeature'
        ? [part('name'), part('className'), part('subclassShortName'), part('level')]
        : [part('name')];
  return `${prop}:${tail.join('|')}`.toLowerCase();
}

/** What a schema check says of one record, checked alone as a one-source brew; empty when it passes. */
export const recordProblems = (validate: (doc: Obj) => string[], source: BuildSource, prop: string, record: Obj): string[] =>
  validate({ _meta: metaOf(source), [prop]: [record] });

/** The `_meta` a one-record brew carries, so a schema check sees a whole file. */
const metaOf = (source: BuildSource): Obj => ({
  sources: [
    {
      json: source.json,
      abbreviation: source.abbreviation,
      full: source.full,
      authors: [source.author],
      version: '1.0.0',
    },
  ],
  dateAdded: 0,
  dateLastModified: 0,
  edition: source.rules === '2024' ? 'one' : 'classic',
});

/** The `_meta` maps that say what a book's own codes mean (guides/meta.md). */
const NAME_MAPS = [
  'optionalFeatureTypes',
  'featCategories',
  'spellSchools',
  'spellDistanceUnits',
  'psionicTypes',
  'vehicleUpgradeTypes',
  'currencyConversions',
];

/** A reply's own codes, each checked alone as a record is; one that fails is left out. */
function namesIn(meta: unknown, source: BuildSource, validate?: (doc: Obj) => string[]): Record<string, Obj> {
  if (!isObj(meta)) return {};
  const out: Record<string, Obj> = {};
  for (const map of NAME_MAPS) {
    if (!isObj(meta[map])) continue;
    for (const [code, name] of Object.entries(meta[map])) {
      if (validate?.({ _meta: { ...metaOf(source), [map]: { [code]: name } } }).length) continue;
      (out[map] ??= {})[code] = name;
    }
  }
  return out;
}

/** The run's source on a record. A magic variant has none of its own: the schema puts it in `inherits`. */
function withSource(prop: string, item: Obj, json: string): Obj {
  if (prop !== 'magicvariant') return { ...item, source: json };
  const record: Obj = { ...item, inherits: { ...(isObj(item.inherits) ? item.inherits : {}), source: json } };
  delete record.source;
  return record;
}

/** A heading line's words without its marks: "#### **Nakudama**" is "nakudama". */
const headingWords = (line: string): string =>
  line
    .replace(/^#+\s*/, '')
    .replace(/[*_`\\]/g, '')
    .trim()
    .toLowerCase();

/**
 * The section of `ids` a record named `name` came from: one with a heading of
 * that name, else the first whose text holds the name, else the first. A name
 * met in another section's prose (Humans that trade with the Nakudama) doesn't
 * take its failure there, where asking again can't bring it back.
 */
export function sectionOfName(ids: readonly string[], texts: Readonly<Record<string, string | undefined>> | undefined, name?: string): string {
  const n = name?.trim().toLowerCase();
  if (!n) return ids[0];
  const headed = ids.find((id) =>
    (texts?.[id] ?? '').split('\n').some((l) => /^#+\s/.test(l.trim()) && headingWords(l.trim()) === n),
  );
  return headed ?? ids.find((id) => texts?.[id]?.toLowerCase().includes(n)) ?? ids[0];
}

/** A name as a heading or a record has it: no marks, no badge number ("29 BOTTLED SLIME"), straight quotes. */
export const nameWords = (s: string): string =>
  headingWords(s)
    .replace(/[‘’]/g, "'")
    .replace(/^\d{1,3}\s+/, '');

/** Each heading's name, to the sections whose text heads it. */
export function headingOwners(texts: Readonly<Record<string, string | undefined>>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [id, text] of Object.entries(texts))
    for (const line of (text ?? '').split('\n')) {
      if (!/^#+\s/.test(line.trim())) continue;
      const n = nameWords(line.trim());
      const ids = out.get(n) ?? [];
      if (n && !ids.includes(id)) out.set(n, [...ids, id]);
    }
  return out;
}

/**
 * A reply, checked. It is a brew object (`{"spell": [...]}`); every list in
 * it is read, and of `_meta` only what the book's own codes mean (`names`):
 * the run writes the rest. Each record is checked alone as a one-source
 * brew, and kept or failed on its own. A record whose `recordKey` is in
 * `taken` (or repeats one earlier in the reply) fails as already converted, except a class or subclass
 * (`PART_PROPS`): that is its next part.
 * A record's failure names one section (`sectionOfName` over `call.text`). A failure of
 * the whole reply names every section of the call. Book text (`book`,
 * `bookData` and their adventure twins) is known by its id, not a name, and
 * is never taken: every request's text goes into the run's one book.
 * A record that only another section heads (`owners`, `headingOwners` over the
 * book), and that this request's text doesn't name, is left out: it came off a
 * PDF page the two share, and its own section's request converts it.
 */
export function checkConvertReply(
  text: string,
  call: { sections: string[]; type: SectionType; text?: Record<string, string> },
  opts: {
    validate?: (doc: Obj) => string[];
    taken: ReadonlySet<string>;
    source: BuildSource;
    owners?: ReadonlyMap<string, readonly string[]>;
  },
): { records: Record<string, Obj[]>; failed: BuildFailure[]; names?: Record<string, Obj> } {
  const records: Record<string, Obj[]> = {};
  const failed: BuildFailure[] = [];
  const failAll = (reason: string): void => {
    for (const section of call.sections) failed.push({ section, reason });
  };

  const { value, error } = parseJsonReply(text);
  if (error) {
    failAll(error);
    return { records, failed };
  }
  if (!isObj(value)) {
    failAll('the reply is not a JSON object (the shape is a brew, {"spell": [...]})');
    return { records, failed };
  }

  const taken = new Set([...opts.taken].map((k) => k.toLowerCase()));
  const sectionOf = (name?: string): string => sectionOfName(call.sections, call.text, name);
  // A name this request's own text has (bold, not a heading) stays its record.
  const ownText = Object.values(call.text ?? {})
    .join('\n')
    .toLowerCase()
    .replace(/[‘’]/g, "'");
  let found = 0;
  for (const [prop, list] of Object.entries(value)) {
    if (prop === '_meta' || !Array.isArray(list)) continue;
    for (const item of list) {
      found++;
      if (ID_PROPS.has(prop) && isObj(item)) {
        const record: Obj = { ...item, source: opts.source.json };
        const problems = opts.validate ? recordProblems(opts.validate, opts.source, prop, record) : [];
        if (problems.length) failed.push({ section: sectionOf(), reason: `${prop}: ${problems.join('; ')}` });
        else (records[prop] ??= []).push(record);
        continue;
      }
      if (!isObj(item) || typeof item.name !== 'string' || !item.name.trim()) {
        failed.push({ section: sectionOf(), reason: `a record under "${prop}" has no name` });
        continue;
      }
      const name = item.name;
      const home = opts.owners?.get(nameWords(name));
      if (home && !home.some((id) => call.sections.includes(id)) && !ownText.includes(nameWords(name))) continue;
      const key = recordKey(prop, item);
      if (taken.has(key) && !PART_PROPS.has(prop)) {
        failed.push({ section: sectionOf(name), name, reason: `already converted: ${prop} "${name}"` });
        continue;
      }
      const record = withSource(prop, item, opts.source.json);
      const problems = opts.validate ? recordProblems(opts.validate, opts.source, prop, record) : [];
      if (problems.length) {
        failed.push({ section: sectionOf(name), name, reason: problems.join('; ') });
        continue;
      }
      taken.add(key);
      (records[prop] ??= []).push(record);
    }
  }
  if (!found) failAll(`the reply has no records (put them in a list such as "${isConvertType(call.type) ? BREW_PROP[call.type] : call.type}")`);
  const names = namesIn(value._meta, opts.source, opts.validate);
  return { records, failed, ...(Object.keys(names).length ? { names } : {}) };
}

/** Every text and number a record holds, in its own order, to compare with the book's words. */
export const recordWords = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : v && typeof v === 'object' ? Object.values(v).map(recordWords).join(' ') : '';

/**
 * A section with less than this share of its words (0 to 100) in the records has none of its own. On the
 * books at hand a spell's record held 61 to 93 of its section's, and all the other records at most 59.
 */
const HELD_SHARE = 60;

/**
 * The sections of a checked record request that came back as nothing. A
 * reply only fails by itself when it has no record at all, and the book's
 * text holds the words either way, so a skipped section shows nowhere else.
 *
 * A section is accounted for when a record has its heading's name (`records`,
 * the reply's; `kept`, the run's others of this type), when a record named
 * in its text has no section of its own, or when its words are in a record.
 * One record stands for one of several sections with the same heading (a
 * "Random Encounters" table in each chapter): the one it holds most of, and
 * another only when their text is the same. Under a section with its record
 * (a species' "Traits"), half as many words are enough: some became fields.
 * A heading with nothing under it, or over sections that are accounted for,
 * needs no record. A record that matches nothing (the model named it itself)
 * accounts for one section left over.
 */
export function missingSections(input: {
  /** The sections to account for, in document order. */
  ids: readonly string[];
  type: SectionType;
  outline: readonly OutlineSection[];
  /** Section id to its text, for `ids` and the others of this type. */
  texts: Readonly<Record<string, string | undefined>>;
  records: Readonly<Record<string, Obj[]>>;
  kept: Readonly<Record<string, Obj[]>>;
}): { section: string; sameName: boolean }[] {
  const { ids, type, outline, texts, records, kept } = input;
  if (!isConvertType(type) || type === 'book') return [];
  const props = type === 'item' ? ['item', 'magicvariant'] : [BREW_PROP[type]];
  const named = (lists: Readonly<Record<string, Obj[]>>, of = Object.keys(lists)): string[] =>
    of.flatMap((p) => (lists[p] ?? []).map((r) => nameWords(String(r.name ?? '')))).filter(Boolean);
  const names = new Set([...named(records), ...named(kept, props)]);
  const owners = headingOwners(texts);

  /** What a section says: not its headings, nor (but for a table's section) its tables, which become fields. */
  const said = (id: string): string =>
    (texts[id] ?? '')
      .split('\n')
      .filter((l) => !/^\s*#/.test(l) && (type === 'table' || !/^\s*\|/.test(l)))
      .join('\n')
      .replace(/<[^>]+>/g, ' ')
      .trim();
  let held: string | undefined;
  const share = (id: string): number => keptShares([said(id)], (held ??= `${recordWords(records)} ${recordWords(kept)}`))[0];

  const sameName = new Set<string>();
  const byHeading = (id: string): boolean =>
    [...owners].some(([name, at]) => {
      if (!names.has(name) || !at.includes(id)) return false;
      if (at.length === 1) return true;
      const best = at.reduce((a, b) => (share(b) > share(a) ? b : a));
      if (best !== id) sameName.add(id);
      return best === id;
    });
  const unclaimed = named(records, props).filter((n) => !owners.has(n));
  const lower = (id: string): string => (texts[id] ?? '').toLowerCase().replace(/[‘’]/g, "'");

  const at = new Map(outline.map((s, i) => [s.id, i]));
  /** A section over this one has its record. */
  const isPart = (id: string): boolean => {
    let i = at.get(id) ?? 0;
    for (let { level } = outline[i]; i >= 0; i--)
      if (outline[i].level < level) {
        level = outline[i].level;
        if (texts[outline[i].id] !== undefined && names.has(nameWords(outline[i].heading))) return true;
      }
    return false;
  };

  const found = new Set(
    ids.filter(
      (id) =>
        !said(id) ||
        byHeading(id) ||
        unclaimed.some((n) => lower(id).includes(n)) ||
        share(id) >= (sameName.has(id) ? COVERAGE_FINE : isPart(id) ? HELD_SHARE / 2 : HELD_SHARE),
    ),
  );
  const own = new Set(ids);
  // From the last up, so a heading over headings counts what is under those.
  for (const id of [...ids].reverse()) {
    const i = at.get(id);
    if (i === undefined || found.has(id)) continue;
    for (let j = i + 1; j < outline.length && outline[j].level > outline[i].level; j++)
      if (texts[outline[j].id] !== undefined && (!own.has(outline[j].id) || found.has(outline[j].id))) {
        found.add(id);
        break;
      }
  }
  let spare = unclaimed.filter((n) => !ids.some((id) => lower(id).includes(n))).length;
  return ids.filter((id) => !found.has(id) && spare-- <= 0).map((section) => ({ section, sameName: sameName.has(section) }));
}
