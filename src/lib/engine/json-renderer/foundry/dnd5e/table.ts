// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/table.ts — a file's roll tables as Foundry roll tables.
 *
 * INTENT
 *   dnd5e keeps its roll tables as RollTable documents (`tables`,
 *   `tables24`): the dice formula, one result per row with its range, and
 *   the row's text (its columns joined with " | "), or a link to the
 *   document the row names. This writes the file's tables (`table`), each
 *   table of a group (`tableGroup`, named "Group: Caption"), and the roll
 *   tables inside the file's records and books (an item's effects, an
 *   adventure's encounters), named by their caption, else (`insideNames`)
 *   the heading they sit under in a book, or "<record>: <result column>"
 *   for one of several in a record ("Acolyte: Personality Trait"); a name
 *   that repeats takes its page's name, then a counter. A record
 *   copied from another (`_copy`) writes only the tables its base lacks.
 *
 * WHAT IT DOES
 *   - Rolls from the first column (read/table.ts): "01–04", "91–00",
 *     "13+". A table that isn't rolled on is a page of the rules
 *     compendium's Tables journal (journal-rules.ts), and reported here
 *     when that isn't part of the export; one inside a record is passed
 *     over, as the record's text has it.
 *   - A row that is just a record the export or the world's compendia
 *     have (a spell, an item, a creature, a feat…) is a document result;
 *     other rows are text, with links to the file's own records, tables,
 *     rules and books (journal-links.ts).
 *
 * REUSE NOTES
 *   - Pure. Ids from the table's source and name (`tableId`), so links to
 *     a table from anywhere in the file find it.
 */
import { resolveFile } from '../../api/index.ts';
import { copyProblem } from '../../core/copy.ts';
import {
  isRollTable,
  readRollTable,
  rollTablesIn,
  rollTablesWithHeadings,
  type PlacedTable,
} from '../read/table.ts';
import { untag } from '../read/text.ts';
import type { Entity } from '../entity.ts';
import type { ExportFiles } from './index.ts';
import { stableId } from './ids.ts';
import {
  filePlans,
  fileLinks,
  linkedHtml,
  RULES_PACK_KEY,
  tableId,
  unlinkedNotes,
  type FileLinks,
} from './journal-links.ts';
import { FLAG_SCOPE } from './spell.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
  RecordKey,
} from './types.ts';

type Obj = Record<string, unknown>;

/** The records whose entries may hold roll tables dnd5e keeps on their own. */
export const TABLE_HOLDERS = [
  'item',
  'baseitem',
  'magicvariant',
  'spell',
  'background',
  'race',
  'feat',
  'optionalfeature',
  'monster',
  'deity',
  'reward',
  'boon',
  'object',
  'trap',
  'hazard',
  'charoption',
  'facility',
  'vehicle',
];

const TABLE_IMG = 'icons/svg/d20-grey.svg';
const RESULT_IMG = 'icons/svg/d20-black.svg';

/** One HTML paragraph without its <p>, as a result's text has it. */
const inline = (html: string) => {
  const m = /^<p>([\s\S]*)<\/p>$/.exec(html);
  return m && !m[1].includes('<p>') ? m[1] : html;
};

// A cell that is only a record (a spell, an item, a creature…): a document
// result.
const LONE_REF =
  /^\{@(spell|item|creature|feat|optfeature|background|race|class|subclass) ([^{}]*)\}$/;

/** A roll table entry as a RollTable, or why it isn't one. */
export function rollTableDocument(
  table: Obj,
  name: string,
  source: string,
  links: FileLinks,
  ctx: FoundryExportContext,
  page?: unknown,
): ExportedDocument | { reason: string } {
  const r = readRollTable(table);
  if (!isRollTable(r)) return r;
  links.unlinked.clear();
  const id = tableId(source, name);
  const notes: string[] = [];
  const results = r.rows.map((row, i) => {
    const base = {
      _id: stableId(`${id}:result:${i}`),
      range: row.range,
      weight: row.range[1] - row.range[0] + 1,
      drawn: false,
      flags: {},
    };
    const [only] = row.cells;
    const ref =
      row.cells.length === 1 && typeof only === 'string'
        ? LONE_REF.exec(only.trim())
        : null;
    const hit = ref && links.resolve(ref[1], ref[2]);
    if (hit && hit.uuid.startsWith('Compendium.'))
      return {
        ...base,
        type: 'document',
        name: hit.text,
        img: RESULT_IMG,
        documentUuid: hit.uuid,
        description: '',
      };
    return {
      ...base,
      type: 'text',
      name: '',
      img: RESULT_IMG,
      description: row.cells
        .map((c) => inline(linkedHtml(c, links)))
        .join(' | '),
    };
  });
  const around = [
    ...(Array.isArray(table.intro) ? table.intro : []),
    ...(Array.isArray(table.outro) ? table.outro : []),
    ...(Array.isArray(table.footnotes) ? table.footnotes : []),
  ];
  if (r.unrolled)
    notes.push(
      `${r.unrolled} row${r.unrolled > 1 ? 's' : ''} with no roll ("—") left out`,
    );
  notes.push(...unlinkedNotes(links));
  const data = {
    _id: id,
    name,
    img: TABLE_IMG,
    description: around.length ? linkedHtml(around, links) : '',
    formula: r.formula.replace(/ /g, ''),
    replacement: true,
    displayRoll: true,
    results,
    flags: {
      [FLAG_SCOPE]: {
        source,
        name,
        exporter: 'table@1',
        ...(page != null && { page: String(page) }),
      },
    },
  };
  return { name, data, notes };
}

/** A table's name: its own, else its caption. */
const nameOf = (t: Obj): string =>
  untag(String(t.name ?? t.caption ?? '')).trim();

/** Captions that name a set of tables, not one ("Suggested
 * Characteristics" over a background's four). */
const GENERIC_CAPTION = /^suggested characteristics$/i;

/** A roll table inside a record or a book page, before it's named. */
interface Inside {
  placed: PlacedTable;
  /** The record's or page's name. */
  owner: string;
  source: string;
  /** The record it's in (none for a book page). */
  from?: RecordKey;
  /** How many roll tables its record or page has. */
  siblings: number;
  index: number;
  /** A page's chapter, which a name its page shares is qualified by. */
  chapter?: string;
}

/** A roll table's own name inside a record or page: its caption; else, in
 * a book, the innermost heading it sits under; in a record with several,
 * "<record>: <its result column>". */
function insideName(t: Inside): string {
  const { table, headings } = t.placed;
  const raw = untag(String(table.caption ?? '')).trim();
  if (raw && !GENERIC_CAPTION.test(raw)) return raw;
  const inner = headings.filter((h) => h && h !== t.owner).at(-1) ?? '';
  if (!t.from) return inner || t.owner;
  if (t.siblings === 1) return t.owner;
  const r = readRollTable(table);
  const result =
    isRollTable(r) && r.labels.length === 1 ? untag(r.labels[0]).trim() : '';
  return `${t.owner}: ${result || inner || String(t.index + 1)}`;
}

/**
 * The names of the roll tables inside a file's records and book pages
 * (`insideName`). A book table whose name repeats in the file takes its
 * page's name, else the heading around it, else its chapter's ("Castle
 * Grounds: Random Encounters");
 * a name still taken (`taken`, or given here) takes a counter.
 */
export function insideNames(
  list: Inside[],
  taken: (source: string, name: string) => boolean,
): string[] {
  const base = list.map(insideName);
  const count = new Map<string, number>();
  for (const [i, n] of base.entries()) {
    const k = `${list[i].source}|${n}`.toLowerCase();
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const given = new Set<string>();
  const free = (source: string, n: string) =>
    !taken(source, n) && !given.has(`${source}|${n}`.toLowerCase());
  return list.map((t, i) => {
    let name = base[i];
    const repeats =
      (count.get(`${t.source}|${name}`.toLowerCase()) ?? 0) > 1 ||
      !free(t.source, name);
    if (repeats && !t.from) {
      const heads = t.placed.headings.filter((h) => h && h !== name);
      const outer =
        t.owner !== name ? t.owner : (heads.at(-1) ?? t.chapter ?? '');
      if (outer) name = `${outer}: ${name}`;
    }
    if (!free(t.source, name)) {
      let n = 2;
      while (!free(t.source, `${name} (${n})`)) n++;
      name = `${name} (${n})`;
    }
    given.add(`${t.source}|${name}`.toLowerCase());
    return name;
  });
}

/** A table of the file's own, or one of a group's, as it's named in
 * Foundry ("Group: Caption"). */
export interface NamedTable {
  table: Obj;
  name: string;
  record: RecordKey;
  page?: unknown;
}

/** The file's tables and the tables of its groups. A copy whose base isn't
 * there is left out. */
export function namedTables(records: (prop: string) => Entity[]): NamedTable[] {
  const key = (prop: string, rec: Entity): RecordKey => ({
    prop,
    name: String(rec.name ?? ''),
    source: String(rec.source ?? ''),
  });
  return [
    ...records('table')
      .filter((rec) => !rec._copy)
      .map((rec) => ({
        table: rec as Obj,
        name: nameOf(rec),
        record: key('table', rec),
        page: rec.page,
      })),
    ...records('tableGroup').flatMap((group) => {
      const tables = Array.isArray(group.tables) ? (group.tables as Obj[]) : [];
      return tables.map((t, i) => {
        const caption = untag(String(t.caption ?? t.name ?? '')).trim();
        const own = caption && caption !== nameOf(group);
        return {
          table: t,
          name:
            own || tables.length > 1
              ? `${nameOf(group)}: ${own ? caption : i + 1}`
              : nameOf(group),
          record: key('tableGroup', group),
          page: group.page,
        };
      });
    }),
  ];
}

const listOf = (brew: Obj, prop: string): Entity[] =>
  (Array.isArray(brew[prop]) ? brew[prop] : []) as Entity[];

/** The file's own tables nobody rolls on. */
export const plainTables = (
  records: (prop: string) => Entity[],
): NamedTable[] =>
  namedTables(records).filter((t) => !isRollTable(readRollTable(t.table)));

/** How many of a file's own tables aren't rolled on, as written. */
export const plainTableCount = (brew: Obj): number =>
  plainTables((prop) => listOf(brew, prop)).length;

/** How many roll tables a file has: its own, and those inside its records
 * and books. A copy counts: its base says what it is. */
export const rollTableCount = (brew: Obj): number =>
  namedTables((prop) => listOf(brew, prop)).filter((t) =>
    isRollTable(readRollTable(t.table)),
  ).length +
  listOf(brew, 'table').filter((t) => t._copy).length +
  rollTablesInside(brew);

/**
 * How many roll tables sit inside a file's records and books (a magic
 * item's "d6 | Effect" table), so a file with no `table` array still gets
 * a Tables compendium. Counts the records as written, before any `_copy`.
 */
export function rollTablesInside(brew: Obj): number {
  let n = 0;
  for (const prop of TABLE_HOLDERS)
    for (const rec of (Array.isArray(brew[prop]) ? brew[prop] : []) as Obj[])
      n += rollTablesIn([rec?.entries, rec?.additionalEntries]).length;
  for (const prop of ['bookData', 'adventureData'])
    for (const rec of (Array.isArray(brew[prop]) ? brew[prop] : []) as Obj[])
      n += rollTablesIn(rec?.data).length;
  return n;
}

export function tablesToFoundry(
  brew: Obj,
  ctx: FoundryExportContext,
  files: ExportFiles,
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  const lib = resolveFile(brew, files);
  const links = fileLinks(brew, ctx, files);
  const documents: ExportedDocument[] = [];
  const failed: FoundryExport['failed'] = [];
  const taken = new Set<string>();
  const add = (
    t: Obj,
    name: string,
    source: string,
    key: string,
    page?: unknown,
    quiet = false,
    /** The record it's in, for its record key (`ExportedDocument.record`). */
    from?: RecordKey,
  ) => {
    if (taken.has(`${source}|${name}`.toLowerCase())) return;
    try {
      const doc = rollTableDocument(t, name, source, links, ctx, page);
      if ('reason' in doc) {
        if (!quiet && files.keys && !files.keys.includes(RULES_PACK_KEY))
          failed.push({
            key,
            name,
            error: `isn't a roll table (${doc.reason}): it goes with the Rules, which aren't part of this export`,
          });
        return;
      }
      taken.add(`${source}|${name}`.toLowerCase());
      if (from) doc.record = from;
      documents.push(doc);
    } catch (err) {
      failed.push({
        key,
        name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
  for (const f of lib.failed('table')) failed.push({ key: 'table', ...f });
  for (const rec of lib.records('table') as Entity[])
    if (rec._copy)
      failed.push({
        key: 'table',
        name: String(rec.name),
        error: copyProblem(rec),
      });
  for (const t of namedTables((prop) => lib.records(prop) as Entity[]))
    add(
      t.table,
      t.name,
      t.record.source,
      t.record.prop,
      t.page,
      false,
      t.record,
    );
  // Roll tables inside records and books, quietly: a record's other
  // tables are only text. A copied record's tables that its base (or any
  // record before it) already has aren't written again.
  const written = new Set<string>();
  const pending: Inside[] = [];
  const inside = (
    entries: unknown,
    owner: string,
    source: string,
    from?: RecordKey,
    copy = false,
    chapter?: string,
  ) => {
    const found = rollTablesWithHeadings(entries).filter(
      (t) => !(copy && written.has(JSON.stringify(t.table))),
    );
    found.forEach((placed, index) => {
      if (from) written.add(JSON.stringify(placed.table));
      pending.push({
        placed,
        owner,
        source,
        from,
        siblings: found.length,
        index,
        ...(chapter && { chapter }),
      });
    });
  };
  for (const prop of TABLE_HOLDERS) {
    const recs = lib.records(prop) as Entity[];
    for (const rec of [
      ...recs.filter((r) => !r._isCopy),
      ...recs.filter((r) => r._isCopy),
    ])
      inside(
        [rec.entries, rec.additionalEntries],
        nameOf(rec),
        String(rec.source ?? ''),
        // The record it's in.
        {
          prop,
          name: String(rec.name ?? ''),
          source: String(rec.source ?? ''),
        },
        !!rec._isCopy,
      );
  }
  // Named and qualified by the chapter's or section's entry, as one text.
  for (const plan of filePlans(brew))
    for (const c of plan.chapters)
      for (const e of c.entries) {
        // A captioned table after a section is the chapter's, not that section's.
        const own = (x: unknown) =>
          !!e.fromChapter?.has(x) && !!(x as Obj | null)?.caption;
        const of = (owner: string, entries: unknown[]) =>
          inside(entries, owner, plan.source, undefined, false, c.name);
        of(
          e.name,
          e.entries.filter((x) => !own(x)),
        );
        of(c.name, e.entries.filter(own));
      }
  // The same table under the same name twice is written once.
  const once = new Set<string>();
  const unique = pending.filter((t) => {
    const k = `${t.source}|${insideName(t)}|${JSON.stringify(t.placed.table)}`;
    if (once.has(k.toLowerCase())) return false;
    once.add(k.toLowerCase());
    return true;
  });
  const names = insideNames(unique, (source, n) =>
    taken.has(`${source}|${n}`.toLowerCase()),
  );
  unique.forEach((t, i) =>
    add(t.placed.table, names[i], t.source, 'table', undefined, true, t.from),
  );
  return { documents, failed };
}
