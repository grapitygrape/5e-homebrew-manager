/**
 * engine/convert — book markdown (and, when there is one, its PDF) to a
 * homebrew file.
 *
 * The TypeScript port of tools/conversion (the Python toolkit), one entity
 * type at a time: spells and creatures so far. The Python toolkit stays the reference until
 * each type here reproduces its output on the test books; `scripts/convert-parity.ts`
 * compares the two.
 *
 * The markdown repairs, page mapping and PDF reading come from 5e-markdown
 * (synced into ../markdown), the code DMM Notetaker uses for the same files.
 */
import {
  RepairLog,
  anchorBookmarks,
  insertMissingHeadings,
  linePages,
  recoverTruncatedCells,
  repairMarkdown,
  type Bookmark,
  type MetaHeading,
} from '../markdown/index.ts';
import { parseCreatures } from './creatures.ts';
import type { WordsOf } from './geometry.ts';
import { findHeading } from './lines.ts';
import type { Edition, RefNames } from './refs.ts';
import { Report } from './report.ts';
import { parseSpells, type SpellJson } from './spells.ts';
import { StatblockReader, type Monster } from './statblock.ts';
import { Tagger } from './tagger.ts';

export * from './creatures.ts';
export * from './geometry.ts';
export * from './lines.ts';
export * from './refs.ts';
export * from './repair.ts';
export * from './report.ts';
export * from './similar.ts';
export * from './spells.ts';
export * from './statblock.ts';
export * from './table.ts';
export * from './tagger.ts';

/** A section of the book by its headings: from `start` to `end` (or the end of the book). */
export interface SectionRange {
  start: string;
  end?: string | null;
}

export interface ConvertInput {
  markdown: string;
  /** marker's _meta.json table_of_contents, when the markdown lost its page markers. */
  meta?: MetaHeading[];
  /** The PDF's bookmarks: anchored to headings, and the headings marker missed added. */
  bookmarks?: Bookmark[];
  /** The PDF's text, pages separated by form feeds ("\f"), for content marker dropped. */
  pdfText?: string;
  /** The PDF's words by page (1-based), for values read from the page layout (ability scores). */
  pageWords?: WordsOf;
  /** Names to link to (refnames.json from the site data). */
  refs: RefNames;
  source: string;
  edition?: Edition;
  /** Printed page = PDF page + pageOffset. */
  pageOffset?: number;
  sections: { spells?: SectionRange; bookEnd?: string };
  /** Read the book's stat blocks (default true). */
  creatures?: boolean;
  /** Book-specific text fixes: [find, replace, expected count or null, why]. */
  fixes?: [string, string, number | null, string][];
}

export interface ConvertResult {
  monster: Monster[];
  spell: SpellJson[];
  report: Report;
  /** The markdown after repairs and fixes, as the converter read it. */
  markdown: string;
  repairs: RepairLog;
  warnings: string[];
}

/** Apply book-specific fixes; a count that differs from the expected one is a warning. */
export function applyFixes(
  text: string,
  fixes: ConvertInput['fixes'],
  warn: string[],
  log: RepairLog,
): string {
  let t = text;
  for (const [find, replace, expected, why] of fixes ?? []) {
    const n = t.split(find).length - 1;
    log.add('book-fix', `book fix: ${why}`, n);
    if (expected != null && n !== expected)
      warn.push(`fix "${why}": expected ${expected}, found ${n}`);
    t = t.split(find).join(replace);
  }
  return t;
}

export function convertBook(input: ConvertInput): ConvertResult {
  const warnings: string[] = [];
  const { markdown, log } = repairMarkdown(input.markdown, {
    profile: 'convert',
  });
  let text = applyFixes(markdown, input.fixes, warnings, log);
  if (input.pdfText) text = recoverTruncatedCells(text, input.pdfText, log);
  let L = text.split('\n');
  let { pages } = linePages(L, input.meta);
  if (input.bookmarks?.length) {
    const added = insertMissingHeadings(
      L,
      anchorBookmarks(L, input.bookmarks, pages),
      { pages, log },
    );
    L = added.lines;
    pages = added.pages!;
  }
  const offset = input.pageOffset ?? 0;
  const pageOf = (i: number) => Math.max(1, pages[i] + offset);
  const tagger = new Tagger({
    refs: input.refs,
    edition: input.edition,
    localSource: input.source,
  });

  const range = (sec: SectionRange): [number, number] => {
    const a = findHeading(L, sec.start);
    if (sec.end) return [a, findHeading(L, sec.end, a)];
    return [
      a,
      input.sections.bookEnd
        ? findHeading(L, input.sections.bookEnd, a)
        : L.length,
    ];
  };

  const report = new Report();
  let monster: Monster[] = [];
  if (input.creatures !== false) {
    monster = parseCreatures({
      L,
      source: input.source,
      pages: L.map((_, i) => pageOf(i)),
      pdfPages: pages,
      tagger,
      reader: new StatblockReader(tagger),
      report,
      pdfText: input.pdfText,
      words: input.pageWords,
      corpus: L.join('\n'),
    }).monsters;
  }

  let spell: SpellJson[] = [];
  if (input.sections.spells) {
    const [a, b] = range(input.sections.spells);
    spell = parseSpells(L, a, b, {
      source: input.source,
      pageOf,
      tagger,
      pdfText: input.pdfText,
      warn: warnings,
    }).spells;
    tagger.addNames(
      'spells',
      spell.map((s) => s.name),
      input.source,
    );
  }
  tagger.retag([monster, spell]);
  return {
    monster,
    spell,
    report,
    markdown: L.join('\n'),
    repairs: log,
    warnings,
  };
}
