/**
 * lib/build-run/land.ts — the land stage: one brew file from the converter's
 * records and the checked replies, with one book text, and how much of the
 * book it holds.
 */
import { ID_PROPS } from '#lib/engine/audit/brew-merge.ts';
import {
  CONVERT_KIND,
  fileNameProblem,
  isAsked,
  mergeParts,
  outlineText,
  PART_PROPS,
  recordKey,
  sectionItems,
  sectionOfName,
  shownWords,
  type BuildConverted,
  type BuildFailure,
  type BuildResult,
  type BuildState,
  type OutlineSection,
} from '#lib/engine/build/index.ts';
import { nameFixes, renameRecords } from '#lib/engine/build/names.ts';
import {
  assembleBrew,
  bookContents,
  bookCoverage,
  COVERAGE_ACCEPT,
  listedCoverage,
  ownArmorClass,
  type BookSection,
} from '#lib/engine/convert/index.ts';
import type { RecordNote } from '#lib/engine/convert/report.ts';
import { renderFile } from '#lib/engine/json-renderer/api/index.ts';
import { isObj, type Obj } from '#lib/util.ts';
import type { BuildIo, BuildSourceFiles } from './io.ts';
import {
  byFirstSection,
  convertedLists,
  editionOf,
  normName,
  nowIso,
  outlineFor,
  saveBuild,
  sectionTexts,
} from './run-state.ts';

/** A text section a request wrote, placed by its own outline section. */
interface BookPiece {
  pos: number;
  sec: Obj;
  /** Its contents entry's name when the section has none. */
  heading: string;
}

/**
 * The run's one book text: the converter's chapters, with the sections the
 * requests wrote put in where their own outline section stands. A chapter
 * stands at the outline section of its name, else just after the one before.
 * A request's section replaces the converter's copy of it (a section the
 * converter held only in part is asked again): the chapter of its name, else
 * the first section of its name in the chapter it falls in. A copy that says
 * more than the request's section stays beside it: a chapter's title page
 * and its text can have one heading, and the sections under a heading are
 * asked, or not, on their own.
 */
function mergedBook(
  converted: BuildConverted | undefined,
  outline: OutlineSection[],
  pieces: BookPiece[],
): { data: Obj[]; contents: Obj[] } {
  const chapters = structuredClone(converted?.book ?? []);
  const contents = converted?.contents ?? [];
  const placed: { pos: number; sec: Obj; entry: Obj }[] = [];
  let at = 0;
  chapters.forEach((sec, i) => {
    // A chapter with no text: the "Front Matter" of a book that opens on a heading.
    if (Array.isArray(sec.entries) && !sec.entries.length) return;
    const n = normName(String(sec.name ?? ''));
    const hit = outline.findIndex((s, j) => j >= at && normName(s.heading) === n);
    if (hit >= 0) at = hit;
    placed.push({ pos: at, sec, entry: contents[i] ?? { name: String(sec.name ?? '') } });
  });
  const seen = new Set(chapters.map((s) => JSON.stringify(s)));
  const own = [...placed];
  const holds = (p: BookPiece, copy: Obj): boolean => {
    const said = new Set(shownWords(p.sec));
    const words = shownWords(copy.entries);
    return words.filter((w) => said.has(w)).length * 100 >= words.length * COVERAGE_ACCEPT;
  };
  const dropCopy = (p: BookPiece): void => {
    const name = normName(typeof p.sec.name === 'string' ? p.sec.name : p.heading);
    const host = own.filter((c) => c.pos <= p.pos).at(-1);
    if (!name || !host || !placed.includes(host)) return;
    if (normName(String(host.sec.name ?? '')) === name) {
      if (holds(p, host.sec)) placed.splice(placed.indexOf(host), 1);
      return;
    }
    const drop = (list: unknown): boolean => {
      if (!Array.isArray(list)) return false;
      for (const [i, x] of list.entries()) {
        if (!x || typeof x !== 'object') continue;
        if (normName(String((x as Obj).name ?? '')) === name && holds(p, x as Obj)) {
          list.splice(i, 1);
          return true;
        }
        if (drop((x as Obj).entries)) return true;
      }
      return false;
    };
    drop(host.sec.entries);
  };
  for (const p of pieces) {
    // An asked-again request can repeat a section the first answer gave.
    const key = JSON.stringify(p.sec);
    if (seen.has(key)) continue;
    seen.add(key);
    dropCopy(p);
    const entry = bookContents([p.sec as unknown as BookSection])[0] as unknown as Obj;
    placed.push({ pos: p.pos, sec: p.sec, entry: { ...entry, name: typeof p.sec.name === 'string' ? p.sec.name : p.heading } });
  }
  // Stable: at one place the converter's chapter comes first.
  placed.sort((a, b) => a.pos - b.pos);
  return { data: placed.map((p) => p.sec), contents: placed.map((p) => p.entry) };
}

/**
 * The book's own classes on the converter's spells: a printed class that
 * isn't official goes on the spell's list once the brew has that class, with
 * its source, so the link works. One the book doesn't define stays off.
 */
function listBookClasses(lists: Record<string, Obj[]>, printed: Record<string, string[]> | undefined): void {
  if (!printed || !lists.class?.length) return;
  const classes = new Map(lists.class.map((c) => [String(c.name ?? '').toLowerCase(), c]));
  for (const sp of lists.spell ?? []) {
    const own = (printed[String(sp.name ?? '').toLowerCase()] ?? []).map((n) => classes.get(n.toLowerCase())).filter((c): c is Obj => !!c);
    if (!own.length) continue;
    const list = isObj(sp.classes) && Array.isArray(sp.classes.fromClassList) ? (sp.classes.fromClassList as Obj[]) : [];
    const add = own
      .map((c) => ({ name: String(c.name), source: String(c.source) }))
      .filter((c) => !list.some((x) => String(x.name).toLowerCase() === c.name.toLowerCase()));
    sp.classes = { ...(isObj(sp.classes) ? sp.classes : {}), fromClassList: [...list, ...add] };
  }
}

/** A class of the book's own that a spell names but the file doesn't have: its link would go nowhere. */
function dropUnknownClasses(lists: Record<string, Obj[]>, json: string): void {
  const known = new Set((lists.class ?? []).map((c) => String(c.name ?? '').toLowerCase()));
  for (const sp of lists.spell ?? []) {
    if (!isObj(sp.classes) || !Array.isArray(sp.classes.fromClassList)) continue;
    const list = (sp.classes.fromClassList as Obj[]).filter((c) => c.source !== json || known.has(String(c.name).toLowerCase()));
    if (list.length === sp.classes.fromClassList.length) continue;
    const classes: Obj = { ...sp.classes, fromClassList: list };
    if (!list.length) delete classes.fromClassList;
    if (Object.keys(classes).length) sp.classes = classes;
    else delete sp.classes;
  }
}

/** What the answers call the book's own codes, for `_meta`: a code two answers name keeps the first. */
function codeNames(results: BuildResult[]): Record<string, Obj> {
  const out: Record<string, Obj> = {};
  for (const { names } of results)
    for (const [map, codes] of Object.entries(names ?? {})) out[map] = { ...codes, ...out[map] };
  return out;
}

/** The brew file's text: the converter's records first, then each checked request's, in document order; then the one book text. */
function landedBrew(
  build: BuildState,
  src: BuildSourceFiles,
  results: Record<string, BuildResult>,
  outline: OutlineSection[],
  texts: Record<string, string>,
  at: Date,
  convertedBy: string[] = [],
): { text: string; failed: BuildFailure[]; records: number; readings: RecordNote[] } {
  const { source } = build;
  const lists: Record<string, Obj[]> = {};
  const pieces: BookPiece[] = [];
  const posOf = new Map(outline.map((s, i) => [s.id, i]));
  const seen = new Set<string>();
  const failed: BuildFailure[] = [];
  let records = 0;
  const add = (prop: string, rec: Obj): void => {
    (lists[prop] ??= []).push(rec);
    seen.add(recordKey(prop, rec));
    records++;
  };

  const calls = Object.values(build.calls)
    .filter((c) => c.kind === CONVERT_KIND && results[c.id])
    .sort(byFirstSection);
  // Names the agent copied from headings set in capitals ("2 BAFFLED CANDLE") get the converter's cleanup, mentions with them.
  const fixes = nameFixes(
    calls.flatMap((c) => Object.entries(results[c.id].records).flatMap(([prop, list]) => (ID_PROPS.has(prop) ? [] : [list]))),
  );
  const answers = calls.map((call) => ({ call, made: renameRecords(results[call.id].records, fixes) }));

  // The converter's own records go in as made; its reading of one that requests write, only when no answer has it.
  const answered = new Set(answers.flatMap(({ made }) => Object.entries(made).flatMap(([prop, list]) => list.map((r) => `${prop}:${normName(String(r.name ?? ''))}`))));
  const readings: RecordNote[] = [];
  for (const [prop, list] of convertedLists(src.converted))
    for (const rec of list) {
      const asked = isAsked(src.converted, prop, rec);
      const name = String(rec.name ?? '');
      if (asked && answered.has(`${prop}:${normName(name)}`)) continue;
      add(prop, rec);
      if (asked && !prop.endsWith('Fluff'))
        readings.push({ prop: prop as RecordNote['prop'], name, text: "your agent didn't write it, so this is the converter's reading: check it against the book", tone: 'issue' });
    }

  for (const { call, made } of answers)
    for (const [prop, list] of Object.entries(made)) {
      if (ID_PROPS.has(prop)) {
        // The run writes its own book head; a request's text sections join its one book.
        if (prop === 'bookData' || prop === 'adventureData') {
          // Each stands at the request's section of its name; one of no such name, where the one before it does.
          const left = [...call.sections];
          let id = left[0];
          for (const rec of list)
            for (const sec of Array.isArray(rec.data) ? rec.data : [])
              if (sec && typeof sec === 'object') {
                const name = normName(String((sec as Obj).name ?? ''));
                const at = left.findIndex((s) => normName(outline[posOf.get(s) ?? -1]?.heading ?? '') === name);
                if (at >= 0) [id] = left.splice(at, 1);
                pieces.push({ pos: posOf.get(id) ?? outline.length, sec: sec as Obj, heading: outline[posOf.get(id) ?? -1]?.heading ?? source.full });
              }
        }
        continue;
      }
      for (const rec of list) {
        if (!seen.has(recordKey(prop, rec))) add(prop, rec);
        else if (PART_PROPS.has(prop)) {
          // The next part of a class or subclass a size limit split across requests.
          const first = lists[prop]?.find((r) => recordKey(prop, r) === recordKey(prop, rec));
          if (first) mergeParts(first, rec);
        } else {
          const name = typeof rec.name === 'string' ? rec.name : undefined;
          failed.push({ section: sectionOfName(call.sections, texts, name), ...(name ? { name } : {}), reason: 'duplicate of an earlier record' });
        }
      }
    }

  // Story text of the converter's for a record a request wrote without any.
  for (const prop of ['monster', 'background']) {
    const told = new Set((lists[`${prop}Fluff`] ?? []).map((f) => normName(String(f.name ?? ''))));
    for (const r of lists[prop] ?? []) if (r.hasFluff === undefined && told.has(normName(String(r.name ?? '')))) r.hasFluff = true;
  }

  dropUnknownClasses(lists, source.json);
  listBookClasses(lists, src.converted?.spellClasses);

  if (src.converted?.ownGear) ownArmorClass(src.converted.ownGear, lists.monster ?? [], lists.item ?? []);

  // The book text embeds each magic item by the name code found: one no record has would show nothing there.
  const named = new Set([...(lists.item ?? []), ...(lists.magicvariant ?? [])].map((r) => normName(String(r.name ?? ''))));
  const failedAt = new Set(build.failed.map((f) => f.section));
  if (src.converted?.itemPassages)
    for (const [section, { list }] of Object.entries(sectionItems(outline, outlineText(src.markdown).split('\n'), src.converted.itemPassages, build.types)))
      for (const { name } of list)
        if (!named.has(normName(name)) && !failedAt.has(section))
          failed.push({ section, name, reason: 'the book has a magic item of this name, but no record made has it: look for it under another name' });

  const secs = Math.floor(at.getTime() / 1000);
  const book = mergedBook(src.converted, outline, pieces);
  let head: Obj = {};
  if (book.data.length) {
    const { brew } = assembleBrew(
      { book: book.data as unknown as BookSection[], contents: book.contents as never },
      {
        title: source.full,
        source: source.json,
        abbreviation: source.abbreviation,
        authors: [source.author],
        edition: editionOf(source),
      },
      { now: secs, today: at.toISOString().slice(0, 10) },
    );
    head = { book: brew.book, bookData: brew.bookData };
  }
  const brew = renameRecords({
    _meta: {
      sources: [
        {
          json: source.json,
          abbreviation: source.abbreviation,
          full: source.full,
          authors: [source.author],
          ...(convertedBy.length ? { convertedBy } : {}),
          version: '1.0.0',
        },
      ],
      dateAdded: secs,
      dateLastModified: secs,
      edition: editionOf(source),
      ...codeNames(calls.map((c) => results[c.id])),
    },
    ...head,
    ...lists,
  }, fixes);
  return { text: `${JSON.stringify(brew, null, '\t')}\n`, failed, records, readings };
}

/**
 * How much of the input `brewText` holds (convert/coverage.ts): against the
 * markdown, and the PDF's text when there is one. The fluff is rendered with
 * its records: creature descriptions are the book's text too. Pages are
 * printed pages, as the records' are.
 */
export function measure(src: BuildSourceFiles, brewText: string): BuildState['coverage'] {
  const output = renderFile(JSON.parse(brewText), 'text', { fluff: true });
  const c = bookCoverage({ markdown: src.markdown, pdfText: src.pdf?.pdfText, pageOffset: src.converted?.pageOffset }, output);
  return { markdown: listedCoverage(c.markdown), ...(c.pdf ? { pdf: listedCoverage(c.pdf) } : {}) };
}

/** Write the new brew from what was converted; a copy a stopped run already wrote is taken as written. */
export async function land(file: string, io: BuildIo, start: BuildState): Promise<string> {
  let build = start;
  // Runs from before the name was checked at the start.
  const problem = fileNameProblem(build.source.file);
  if (problem) throw new Error(`${problem} Change the file name on Build New Source, and the run goes on.`);
  const src = await io.loadSource(file);
  const results = await io.buildResults(file, Object.keys(build.calls));
  const outline = outlineFor(src, build);
  const texts = sectionTexts(outline, outlineText(src.markdown).split('\n'));
  // The time is kept before the file is written, so a re-run after a stop writes the same text.
  if (!build.landingAt) {
    build = { ...build, landingAt: nowIso() };
    await saveBuild(file, io, build);
  }
  const at = new Date(build.landingAt!);
  const convertedBy = (await io.convertedBy?.().catch(() => [])) ?? [];
  const brew = landedBrew(build, src, results, outline, texts, at, convertedBy);
  try {
    await io.create(build.source.file, brew.text);
  } catch (e) {
    const have = await io.readText?.(build.source.file).catch(() => null);
    if (have !== brew.text) throw e;
  }
  const coverage = measure(src, brew.text);
  // The converter's notes are about its own reading: gone for the records a request wrote.
  const recordNotes = build.recordNotes && [
    ...build.recordNotes.filter((x) => x.tone === 'info' || !isAsked(src.converted, x.prop, { name: x.name }) || brew.readings.some((r) => r.prop === x.prop && r.name === x.name)),
    ...brew.readings,
  ];
  await saveBuild(file, io, { ...build, ...(recordNotes ? { recordNotes } : {}), failed: [...build.failed, ...brew.failed], landedAt: build.landingAt, coverage });
  const n = build.failed.length + brew.failed.length;
  const kept = coverage ? `, ${coverage.markdown.percent.toFixed(1)}% of the text kept` : '';
  return `land: ${brew.records} record${brew.records === 1 ? '' : 's'}${n ? `, ${n} failed` : ''}${kept}`;
}
