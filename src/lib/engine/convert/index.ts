/**
 * engine/convert — book markdown (and, when there is one, its PDF) to a
 * homebrew file.
 *
 * Ported from a Python toolkit (since retired): creatures (with those built
 * from other creatures and their gear), spells, magic items and variants,
 * backgrounds, roll tables and the book text. `npm run convert:check -- --all`
 * measures it on the test books.
 *
 * The markdown repairs, page mapping and PDF reading come from 5e-markdown
 * (synced into ../markdown), the code a notes app uses for the same files.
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
import {
  hoistPrecedingText,
  parseBackgrounds,
  type BackgroundJson,
  type FluffJson,
} from './backgrounds.ts';
import { parseCreatures, type CreatureSpan } from './creatures.ts';
import { readGear, type GearItem } from './gear.ts';
import {
  baseItemIndex,
  parseItems,
  readTypeLine,
  restoreTypeLines,
  type BaseItem,
  type ItemJson,
  type MagicVariantJson,
} from './items.ts';
import {
  buildModifications,
  periodAfterFt,
  type ModBox,
  type ModLogEntry,
  type VariantSet,
} from './modifications.ts';
import {
  completeFromPdf,
  splitGluedSections,
  splitTrailingNames,
  unheadStatFields,
} from './repair.ts';
import {
  bookContents,
  buildBookText,
  chapterList,
  embedSpans,
  isTitleBookmark,
  liftRootBookmark,
  markdownOutline,
  monsterFluff,
  pruneEmpty,
  unchaptered,
  type BookSection,
  type ContentsEntry,
  type OutlineAnchor,
} from './chapters.ts';
import type { WordsOf } from './geometry.ts';
import {
  TELL_TALES,
  foundRange,
  pageList,
  tellTaleLines,
  unread,
  type CountedKind,
} from './expected.ts';
import { findHeading, headingName, isHeading, norm, stripMd } from './lines.ts';
import type { Edition, RefNames } from './refs.ts';
import { Report } from './report.ts';
import { parseSpells, type SpellJson } from './spells.ts';
import { StatblockReader, type Monster } from './statblock.ts';
import { Tagger, unresolvedLines } from './tagger.ts';
import { placeRollTables } from './book-tables.ts';
import {
  dnTables,
  rollTables,
  type PageDnTable,
  type PageSizeOf,
  type RollTable,
} from './roll-tables.ts';

export * from './creatures.ts';
export * from './backgrounds.ts';
export * from './brew.ts';
export * from './book.ts';
export * from './book-tables.ts';
export * from './chapters.ts';
export * from './config-check.ts';
export * from './coverage.ts';
export * from './draft-config.ts';
export * from './expected.ts';
export * from './gear.ts';
export * from './geometry.ts';
export * from './items.ts';
export * from './lines.ts';
export * from './modifications.ts';
export * from './outline.ts';
export * from './refs.ts';
export * from './repair.ts';
export * from './roll-tables.ts';
export * from './report.ts';
export * from './similar.ts';
export * from './spells.ts';
export * from './srd.ts';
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
  /** Names to link to (refNamesFromSite, or the bundled SRD's). */
  refs: RefNames;
  source: string;
  edition?: Edition;
  /** Printed page = PDF page + pageOffset. */
  pageOffset?: number;
  sections: {
    spells?: SectionRange;
    items?: SectionRange;
    backgrounds?: SectionRange;
    bookEnd?: string;
    /** The lines before the first chapter as a "Front Matter" section (default true). */
    frontMatter?: boolean;
    /** Heading of the book's own table of contents: the front matter stops there. */
    tableOfContents?: string | null;
    /**
     * Without bookmarks, the heading level (count of #) of a chapter; default:
     * the headings that read as chapters ("Chapter 1", "Appendix A") when
     * there are two, else the highest level that appears more than once
     * (`markdownOutline`).
     */
    chapterLevel?: number | null;
    /** How many levels deep the contents go, with or without bookmarks: 1 chapters only, 2 their top-level sections (default), 3 also the subsections in those. */
    indexDepth?: number | null;
  };
  /** The site's base items (items-base.json `baseitem`): a magic weapon or armor takes its base's statistics. */
  baseItems?: BaseItem[];
  /** The site's magic and mundane items (items.json `item`): with `baseItems`, what a creature's gear may name. */
  siteItems?: GearItem[];
  /**
   * The site bestiaries' creatures that "uses the game statistics of a …"
   * boxes and one-sentence NPCs may copy: the `monster` records of the
   * config's `bases` files, in order.
   */
  baseCreatures?: Monster[];
  /** Creatures built from other creatures (the config's `modifications`). */
  modifications?: {
    /** Heading of the chapter that holds the boxes marked `inSection`. */
    section?: string | null;
    boxes?: ModBox[];
    /** One-sentence NPCs ("Mara Holt is a human bandit.") as copies (default true). */
    namedNpcs?: boolean;
  };
  /** Groups of variants under one heading, each a copy of one creature. */
  variantSets?: VariantSet[];
  /** Read what creatures wear, wield or carry into the site `gear` (default true). */
  gear?: boolean;
  /** Read the book's stat blocks (default true). */
  creatures?: boolean;
  /** Book-specific text fixes: [find, replace, expected count or null, why]. */
  fixes?: [string, string, number | null, string][];
  /** The PDF's page count, for the tables read from `pageWords` (default: the pages of `pdfText`). */
  pdfPageCount?: number;
  /** Each PDF page's size (5e-markdown's `pageSize`), for the tables read from `pageWords`: the gutter between two columns is at half the width. */
  pageSizes?: PageSizeOf;
  /** The page width in points, or each page's, for a page with no size in `pageSizes` (default 612, US Letter). */
  pageWidth?: number | ((page: number) => number | undefined);
  /** Read every roll table from the PDF's page layout (default true; needs `pageWords`). */
  rollTables?: boolean;
}

/** How far above a record's tell-tale line its heading may be. */
const UNREAD_HEADING_REACH = 12;
/** A line without the tags in front of it (marker's page anchors sit before a heading's #). */
const untagged = (line: string): string =>
  line.replace(/^\s*(?:<[^>]+>\s*)+/, '');

export interface ConvertResult {
  monster: Monster[];
  spell: SpellJson[];
  item: ItemJson[];
  magicvariant: MagicVariantJson[];
  background: BackgroundJson[];
  backgroundFluff: FluffJson[];
  /** Paragraphs the markdown put inside the backgrounds that the PDF prints before them: the start of their chapter (book text). */
  backgroundIntro: unknown[];
  /** Each creature built from another, its base, and the box's sentences that didn't become data (its description, monsterFluff). */
  modProse: ModLogEntry[];
  /** Creature descriptions read from the book text and the modification boxes' prose. */
  monsterFluff: FluffJson[];
  /** The book text: one section per chapter (the brew's bookData/adventureData `data`). */
  book: BookSection[];
  /** The table of contents for the book/adventure index record (its `contents`). */
  contents: ContentsEntry[];
  /** dN tables read from the PDF's page layout ("d8 Personality Trait", "Lucky Charm (1d8)"): the backgrounds' tables. */
  dnTables: PageDnTable[];
  /** Roll tables read from the PDF's page layout ("Title (1d20)", d100 tables in two roll columns, untitled runs 1..N). */
  rollTables: RollTable[];
  report: Report;
  /** Each spell's printed classes that aren't official, by spell name (lower case): a build lists those its book defines. */
  spellClasses?: Record<string, string[]>;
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
  const headed = unheadStatFields(text.split('\n'));
  log.add(
    'stat-block-fields',
    'stat block field lines marked as headings made plain lines',
    headed.fixed.length,
    headed.fixed,
  );
  const named = splitTrailingNames(headed.lines);
  log.add(
    'stat-block-names',
    'stat block names split from the end of the prose line above',
    named.split.length,
    named.split,
  );
  const glued = splitGluedSections(named.lines);
  log.add(
    'stat-block-sections',
    'stat block section headings split from the spell list before them',
    glued.split.length,
    glued.split,
  );
  text = glued.lines.join('\n');
  /** The markdown as the Python toolkit's stages read it (its `txt`), with the stat block headings split off. */
  const fixedText = text;
  if (input.pdfText) text = recoverTruncatedCells(text, input.pdfText, log);
  let L = text.split('\n');
  let { pages } = linePages(L, input.meta, input.pdfText?.split('\f'));
  let outline: OutlineAnchor[] = [];
  const chapterNotes: string[] = [];
  let bookmarks = input.bookmarks?.length ? input.bookmarks : undefined;
  if (bookmarks) {
    let anchors = anchorBookmarks(L, bookmarks, pages);
    // a lone top-level bookmark that is the book's title would make the book one chapter
    let tocLine: number | null = null;
    if (input.sections.tableOfContents)
      try {
        tocLine = findHeading(L, input.sections.tableOfContents);
      } catch {
        // reported with the book text
      }
    while (isTitleBookmark(anchors, tocLine)) {
      chapterNotes.push(
        `the PDF's one top-level bookmark '${bookmarks.find((b) => b.level === 1)?.title}' is the book's title: the bookmarks under it are the chapters`,
      );
      bookmarks = liftRootBookmark(bookmarks);
      anchors = anchorBookmarks(L, bookmarks, pages);
    }
    const added = insertMissingHeadings(
      L,
      anchors,
      // the page text places a heading by the paragraph printed after its title
      { pages, log, pageTexts: input.pdfText?.split('\f') },
    );
    const had = new Set(L.filter(isHeading).map((l) => norm(stripMd(l))));
    L = added.lines;
    pages = added.pages!;
    if (input.pdfText) {
      const heads = L.flatMap((l, i) =>
        isHeading(l) && !had.has(norm(stripMd(l))) ? [i] : [],
      );
      const items = restoreTypeLines(
        L,
        pages,
        heads,
        input.pdfText.split('\f'),
      );
      log.add(
        'item-type-lines',
        "items whose name and type line were lost, read from the PDF's text",
        items.length,
        items,
      );
    }
    // anchored again over the lines with the added headings: the chapters
    outline = anchorBookmarks(L, bookmarks, pages);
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
  const reader = new StatblockReader(tagger);
  let monster: Monster[] = [];
  let creatureSpans: CreatureSpan[] = [];
  if (input.creatures !== false) {
    ({ monsters: monster, spans: creatureSpans } = parseCreatures({
      L,
      source: input.source,
      pages: L.map((_, i) => pageOf(i)),
      pdfPages: pages,
      tagger,
      reader,
      report,
      pdfText: input.pdfText,
      words: input.pageWords,
      corpus: L.join('\n'),
    }));
  }

  // Creatures built from other creatures: boxes, one-sentence NPCs, variant sets.
  const mods = buildModifications({
    L,
    monsters: monster,
    baseCreatures: input.baseCreatures ?? [],
    source: input.source,
    pageOf,
    boxes: input.modifications?.boxes,
    section: input.modifications?.section,
    namedNpcs: input.modifications?.namedNpcs,
    variantSets: input.variantSets,
    tagger,
    reader,
    report,
  });

  // What the source says it has (SAFE-3): spells and items the config names no section for are read where their lines are.
  let bookEndLine = L.length;
  if (input.sections.bookEnd)
    try {
      bookEndLine = findHeading(L, input.sections.bookEnd);
    } catch {
      // reported with the book text
    }
  const told = tellTaleLines(L, 0, bookEndLine);
  const foundNotes: string[] = [];
  const sectionOr = (
    sec: SectionRange | undefined,
    kind: CountedKind,
  ): [number, number] | null => {
    if (sec) return range(sec);
    const r = foundRange(L, told[kind], bookEndLine);
    if (r)
      foundNotes.push(
        `${TELL_TALES[kind].noun}s: the config names no section; read from '${stripMd(L[r[0]])}' (page ${pageOf(r[0])}), the first with a '${TELL_TALES[kind].label}' line, to the end of the book`,
      );
    return r;
  };

  let spell: SpellJson[] = [];
  let spellSpans = new Map<number, [number, string]>();
  const otherClasses = new Map<string, string[]>();
  const spellRange = sectionOr(input.sections.spells, 'spell');
  if (spellRange) {
    const [a, b] = spellRange;
    const spellOpts = {
      source: input.source,
      edition: input.edition,
      pageOf,
      tagger,
      pdfText: input.pdfText,
      warn: warnings,
      otherClasses,
    };
    ({ spells: spell, spans: spellSpans } = parseSpells(L, a, b, spellOpts));
    // A spell the book prints away from its spells section (a subclass's own cantrip): read on its own, as items are.
    if (input.sections.spells)
      for (const t of told.spell) {
        if (t >= a && t < b) continue;
        let h = t;
        while (h > 0 && !isHeading(L[h])) h--;
        let e = t + 1;
        while (e < bookEndLine && !isHeading(L[e])) e++;
        if (spellSpans.has(h)) continue;
        const one = parseSpells(L, h, e, spellOpts);
        // A copy of a spell read already (a subclass reprinting its cantrip) is read too: the book shows that spell.
        for (const [k, v] of one.spans) spellSpans.set(k, v);
        const have = new Set(spell.map((x) => x.name.toLowerCase()));
        const got = one.spells.filter((x) => !have.has(x.name.toLowerCase()));
        if (!got.length) continue;
        spell.push(...got);
        foundNotes.push(
          `spells: ${got.map((x) => `'${x.name}'`).join(', ')} (page ${pageOf(h)}) read outside the spells section`,
        );
      }
    tagger.addNames(
      'spells',
      spell.map((s) => s.name),
      input.source,
    );
  }

  let item: ItemJson[] = [];
  let magicvariant: MagicVariantJson[] = [];
  let itemSpans = new Map<number, [number, string]>();
  const itemRange = sectionOr(input.sections.items, 'item');
  if (itemRange) {
    const [a, b] = itemRange;
    const warn: string[] = [];
    const itemOpts = {
      source: input.source,
      pageOf,
      tagger,
      baseItems: baseItemIndex(input.baseItems ?? []),
      editionBaseItems: baseItemIndex(
        input.baseItems ?? [],
        input.edition === 'one' ? 'XPHB' : 'PHB',
      ),
      edition: input.edition,
      warn,
      pdfText: input.pdfText,
    };
    ({
      items: item,
      magicvariants: magicvariant,
      spans: itemSpans,
    } = parseItems(L, a, b, itemOpts));
    // An item the book prints away from its items section (a reward in an encounter): read on its own, heading to heading.
    if (input.sections.items)
      for (const t of told.item) {
        if (t >= a && t < b) continue;
        let h = t;
        while (h > 0 && !isHeading(L[h])) h--;
        let e = t + 1;
        // (a type line set as a heading is the item's own)
        while (e < bookEndLine && (!isHeading(L[e]) || readTypeLine(L, e))) e++;
        if (itemSpans.has(h)) continue;
        const one = parseItems(L, h, e, itemOpts);
        const have = new Set(item.map((x) => x.name.toLowerCase()));
        const got = one.items.filter((x) => !have.has(x.name.toLowerCase()));
        if (!got.length) continue;
        item.push(...got);
        for (const [k, v] of one.spans) itemSpans.set(k, v);
        foundNotes.push(
          `magic items: ${got.map((x) => `'${x.name}'`).join(', ')} (page ${pageOf(h)}) read outside the items section`,
        );
      }
    // Text a break cut off, completed from the PDF: the items, the variants (named, sharing their entries) and the spells.
    const ents = [
      ...item,
      ...magicvariant.map((v) => ({ ...v.inherits, name: v.name })),
      ...spell,
    ];
    const fixed = input.pdfText
      ? completeFromPdf(
          ents as unknown as Monster[],
          input.pdfText,
          tagger,
          // name → PDF page (the Python's dict: a variant's page wins over a spell of the same name)
          new Map(
            [
              ...item,
              ...spell,
              ...ents.slice(item.length, -spell.length || undefined),
            ].map((e) => [
              e.name as string,
              (e as unknown as { page: number }).page - offset,
            ]),
          ),
        )
      : [];
    report.section('Item parser notes and repairs', [...warn, ...fixed]);
  }
  // What creatures wear, wield or carry: the 2024 Gear line, Special Equipment, named NPCs and boxes.
  if (input.gear !== false)
    readGear({
      monsters: monster,
      modMonsters: mods.monsters,
      named: mods.named,
      boxes: mods.boxText,
      bases: mods.bases,
      L,
      text: fixedText,
      items: item,
      siteItems: input.siteItems ?? [],
      baseItems: input.baseItems ?? [],
      source: input.source,
      edition: input.edition,
      report,
    });
  // the Gear line is read (or, gear off, dropped: the items stay in the book text)
  for (const m of monster) delete m._gearText;
  // Every creature the book defines links from the text, those built from others included.
  for (const m of mods.monsters) {
    const k = String(m.name).toLowerCase();
    if (!tagger.localNames.has(k)) tagger.localNames.set(k, String(m.name));
  }

  let background: BackgroundJson[] = [];
  let backgroundFluff: FluffJson[] = [];
  let backgroundIntro: unknown[] = [];
  // The PDF's dN tables, read from where the words sit: the backgrounds' characteristics tables.
  const pdfPages = Array.from(
    {
      length:
        input.pdfPageCount ??
        (input.pdfText ? input.pdfText.split('\f').length : 0),
    },
    (_, i) => i + 1,
  );
  const pdfDn = input.pageWords
    ? dnTables(input.pageWords, pdfPages, {
        titled: true,
        pageWidth: input.pageWidth,
        pageSizes: input.pageSizes,
      }).map((t) => ({ ...t, head: t.head.replaceAll('’', "'") }))
    : [];
  let bgSpans = new Map<number, [number, string]>();
  let bgStart: number | null = null;
  if (input.sections.backgrounds) {
    const [a, b] = range(input.sections.backgrounds);
    bgStart = a;
    const warn: string[] = [];
    ({
      backgrounds: background,
      fluff: backgroundFluff,
      spans: bgSpans,
    } = parseBackgrounds(L, a, b, {
      source: input.source,
      pageOf,
      tagger,
      pageOffset: offset,
      pdfTables: pdfDn,
      warn,
    }));
    if (input.pdfText)
      backgroundIntro = hoistPrecedingText(
        background.filter((x) => !('_copy' in x)),
        input.pdfText,
        warn,
      );
    report.section('Backgrounds', warn);
    for (const x of background)
      // a section title as a name: the markdown dropped the background's own heading
      if (
        /^(suggested characteristics|personality traits?|ideals?|bonds?|flaws?|feature\b|variant\b(?!.*\())/i.test(
          x.name,
        )
      )
        report.need(
          `background named '${x.name}' (page ${x.page}): the markdown probably lost the background's heading; add it with a cleanup.fixes entry`,
        );
  }

  // A tell-tale line no record of its kind holds: a record the book has that wasn't read.
  report.section('Records the book has', foundNotes);
  const spansOf = (m: Map<number, [number, string]>): [number, number][] =>
    [...m].map(([s, [e]]) => [s, e]);
  const readSpans: Record<CountedKind, [number, number][]> = {
    spell: spansOf(spellSpans),
    item: spansOf(itemSpans),
    background: spansOf(bgSpans),
    creature: [
      ...creatureSpans.map((c): [number, number] => [c.start, c.end]),
      ...mods.boxLines,
    ],
  };
  for (const kind of Object.keys(TELL_TALES) as CountedKind[]) {
    const left = unread(told[kind], readSpans[kind]);
    if (!left.length) continue;
    const { label, noun } = TELL_TALES[kind];
    const pages = pageList(left.map(pageOf));
    // Each line's record is named by the heading above it, so the note can find it again if a request made it.
    report.needFor(
      left.length === 1
        ? `1 ${noun} not read: the '${label}' line on page ${pages} is in no ${noun}, so it stays plain book text`
        : `${left.length} ${noun}s not read: '${label}' lines on pages ${pages} are in no ${noun}, so they stay plain book text`,
      left.flatMap((i) => {
        let h = i;
        while (
          h > 0 &&
          i - h < UNREAD_HEADING_REACH &&
          !isHeading(untagged(L[h]))
        )
          h--;
        if (!isHeading(untagged(L[h]))) return [];
        const name = headingName(
          stripMd(untagged(L[h]).replace(/^#+\s*/, '')).trim(),
        );
        const prop = kind === 'creature' ? 'monster' : kind;
        return name
          ? [
              {
                prop,
                name,
                text: `the converter couldn't read it (its '${label}' line is in no ${noun})`,
                tone: 'info' as const,
                page: pageOf(i),
              },
            ]
          : [];
      }),
    );
  }

  // The book text: chapters from the anchored outline, entities embedded where their text was.
  const endLine = input.sections.bookEnd
    ? findHeading(L, input.sections.bookEnd)
    : L.length;
  let toc: number | null = null;
  if (input.sections.tableOfContents)
    try {
      toc = findHeading(L, input.sections.tableOfContents);
    } catch {
      report.need(
        `sections.tableOfContents '${input.sections.tableOfContents}' is not a heading`,
      );
    }
  const bookWarn: string[] = [];
  const tableLog: string[] = [];
  const skip = embedSpans({
    creatures: creatureSpans,
    spells: spellSpans,
    items: itemSpans,
    backgrounds: bgSpans,
    built: mods.spans,
  });
  // bookmarks none of whose top level is a heading here can't place a chapter: the markdown's headings do instead
  const byBookmarks =
    !!bookmarks &&
    outline.some((o) => o.level === 1 && o.line != null && o.line < endLine);
  if (!byBookmarks) {
    const md = markdownOutline(L, {
      chapterLevel: input.sections.chapterLevel,
      skip,
    });
    outline = md.outline;
    const why = bookmarks
      ? `none of the PDF's ${bookmarks.filter((b) => b.level === 1).length} top-level bookmarks is a heading in the markdown`
      : 'no PDF bookmarks';
    chapterNotes.push(
      md.rule === 'named'
        ? `${why}: ${md.chapters} chapters at the headings that read as chapters ("Chapter 1", "Part II", "Appendix A")`
        : md.rule === 'level'
          ? `${why}: ${md.chapters} chapters at the level-${md.chapterLevel} headings`
          : `${why}, and no heading level repeats: the book is one section`,
    );
  }
  if (chapterNotes.length) report.section('Book text: chapters', chapterNotes);
  // with a PDF, the contents below a section's top level are the third-level bookmarks' subsections (decision 71)
  const subsections = byBookmarks ? new WeakSet<object>() : undefined;
  const chapters = chapterList(outline, endLine, {
    frontMatter: input.sections.frontMatter !== false,
    tableOfContents: toc,
  });
  // text in no chapter is dropped from the book: say where
  for (const r of unchaptered(L, chapters, endLine, {
    tableOfContents: toc,
    from: input.sections.frontMatter === false ? (chapters[0]?.start ?? 0) : 0,
  })) {
    const [a, b] = [pageOf(r.start), pageOf(r.end - 1)];
    report.need(
      `${r.words} words on page${a === b ? ` ${a}` : `s ${a}-${b}`} are in no chapter and left out of the book text ("${r.first} …"): check the chapters (the PDF's bookmarks, or sections.chapterLevel)`,
    );
  }
  const book = buildBookText(L, chapters, {
    outline,
    skip,
    pageOf,
    tagger,
    source: input.source,
    intro:
      bgStart != null ? { at: bgStart, entries: backgroundIntro } : undefined,
    warn: bookWarn,
    pdfTables: pdfDn,
    pageShift: offset,
    tableLog,
    subsections,
  });
  // Every roll table on the PDF's pages, read from the page layout, put where it belongs in the book text.
  const rolls =
    input.pageWords && input.rollTables !== false
      ? rollTables(input.pageWords, pdfPages, {
          pageWidth: input.pageWidth,
          pageSizes: input.pageSizes,
        })
      : [];
  const rollLog: string[] = [];
  placeRollTables(book, rolls, {
    convert: (x) => tagger.convert(x),
    log: rollLog,
    elsewhere: [...background, ...item, ...spell],
  });
  report.section('Book text: tables', tableLog);
  report.section('Roll tables', rollLog);
  for (const x of rollLog) if (/no place found/.test(x)) report.need(x);
  for (const t of rolls.filter((t) => t.art))
    report.need(
      `roll table ${t.head} (d${t.die}, p${t.page}): its rows are printed into the page art, which the converter doesn't read (the toolkit used OCR): type them in`,
    );
  const contents = bookContents(book, input.sections.indexDepth ?? 2, {
    bookmarked: subsections,
  });
  report.section('Book text: builder warnings', bookWarn.slice(0, 200));
  const fluff = monsterFluff(book, {
    // a change list's creature is described by its section's text, as a stat block's is
    own: new Set([...monster.map((m) => String(m.name)), ...mods.changeLists]),
    modLog: mods.log,
    source: input.source,
    tagger,
  });

  monster = [...monster, ...mods.monsters];
  for (const f of fluff) {
    const m = monster.find((x) => x.name === f.name);
    if (m) m.hasFluff = true;
  }
  periodAfterFt(monster);
  // The book's own items, for italic item names anywhere in the text.
  tagger.addNames(
    'items',
    item.map((i) => i.name),
    input.source,
  );
  tagger.retag([
    monster,
    spell,
    item,
    magicvariant,
    background,
    backgroundFluff,
    backgroundIntro,
    fluff,
    book,
    contents,
  ]);
  // {"type": "entries"} with no entries, anywhere: the site rejects them
  for (const x of [
    monster,
    spell,
    item,
    magicvariant,
    background,
    backgroundFluff,
    fluff,
    book,
  ])
    pruneEmpty(x);
  // Names the text marks as a link that no reference data holds: plain text in the brew.
  report.section(
    'Links not resolved',
    unresolvedLines(
      tagger.unresolved,
      JSON.stringify([
        monster,
        spell,
        item,
        magicvariant,
        background,
        fluff,
        book,
      ]),
    ),
  );
  return {
    monster,
    spell,
    item,
    magicvariant,
    background,
    backgroundFluff,
    backgroundIntro,
    ...(otherClasses.size
      ? {
          spellClasses: Object.fromEntries(
            [...otherClasses].map(([n, c]) => [n.toLowerCase(), c]),
          ),
        }
      : {}),
    modProse: mods.log,
    monsterFluff: fluff,
    book,
    contents,
    dnTables: pdfDn,
    rollTables: rolls,
    report,
    markdown: L.join('\n'),
    repairs: log,
    warnings,
  };
}
