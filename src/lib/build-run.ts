/**
 * lib/build-run.ts — "Build New Source": the run's working steps on one new
 * brew file (docs/superpowers/specs/2026-12-15-build-new-source-design.md,
 * stages 1-4). `startBuild` keeps the input, lets the converter take the stat
 * blocks and writes the first requests; `checkBuildReplies` reads the replies
 * that came back (re-asking a failed section once); `advanceBuild` moves the
 * run along: sort, convert, land the brew file, then the Foundry pass.
 *
 * The requests are intake calls of kind `build-sort` and `build-convert`, so
 * they share the queue, the files and the agent steps of Prepare for Foundry
 * (lib/intake-run.ts). Everything is kept in the intake folder as it goes, so
 * a run that stops, or an io that throws, resumes from what was saved: the
 * errors are not swallowed. The logic is the engine's (engine/build); this
 * file only reads and writes through `BuildIo`, like lib/intake-run.ts.
 */
import {
  askAgent,
  createHomebrewFile,
  getAgentOptions,
  getBuildResults,
  getBuildSource,
  getGuide,
  getIntakeAgent,
  getPreviewSiteFiles,
  getSettings,
  listBuilds,
  listHomebrewFiles,
  saveBuildResult,
  saveBuildSource,
  saveChangeBackup,
  saveFoundrySnapshot,
  saveHomebrewFile,
  setAsideIntake,
  setIntakeAgent,
  stopAgentRun,
} from '#lib/api/index.ts';
import type { AgentAnswer, AgentChoice, AgentSettingOption } from '#lib/agent-answer.ts';
import { ID_PROPS, mergeIntoBrew, parseModelReply } from '#lib/engine/audit/brew-merge.ts';
import {
  BREW_PROP,
  CONVERT_KIND,
  GUIDES_FOR,
  SORT_KIND,
  SORT_TEMPLATE,
  checkConvertReply,
  headingOwners,
  checkSortReply,
  recordProblems,
  convertCalls,
  nextStage,
  outlineOf,
  outlineText,
  mergeParts,
  PART_PROPS,
  recordKey,
  sectionOfName,
  sortCalls,
  sourceProblems,
  type BuildCallState,
  type BuildConverted,
  type BuildFailure,
  type BuildListing,
  type BuildResult,
  type BuildSource,
  type BuildSourceStored,
  type AnsweredWith,
  type BuildStage,
  type BuildState,
  isBuildKind,
  type OutlineSection,
  type PdfStored,
  type SectionType,
} from '#lib/engine/build/index.ts';
import { nameFixes, renameRecords } from '#lib/engine/build/names.ts';
import { snapshotFiles } from '#lib/engine/build/snapshot.ts';
import { spliceSection } from '#lib/engine/build/book-passage.ts';
import {
  COVERAGE_ACCEPT,
  Tagger,
  StatblockReader,
  assembleBrew,
  bookContents,
  bookCoverage,
  convertBook,
  draftBookConfig,
  keptShares,
  listedCoverage,
  loadSrd,
  noSiteNames,
  SRD_NOTE,
  type ConverterData,
  tellTaleLines,
  type BookSection,
  type ConvertResult,
  refNamesFromSite,
  type RefNames,
  type WordsOf,
} from '#lib/engine/convert/index.ts';
import {
  DEFAULT_CALL_TOKENS,
  buildReview,
  callId,
  emptyIntakeState,
  stagedFor,
  textHash,
  type CreatorNote,
  type IntakeCallMeta,
  type IntakeFiles,
  type IntakeState,
} from '#lib/engine/intake/index.ts';
import { renderFile } from '#lib/engine/json-renderer/api/index.ts';
import type { Bookmark } from '#lib/engine/markdown/index.ts';
import { errorText, isObj, type Obj } from '#lib/util.ts';
import {
  apiIntakeIo,
  applyIntakeStaged,
  applyToFile,
  askFailedAgain,
  checkIntakeReplies,
  planIntakeRun,
  previewApplyToFile,
  type IntakeIo,
} from './intake-run.ts';

export type { BuildResult };

/** What a run keeps of its PDF: the text of every page, the words by page, the bookmarks. */
export type PdfFacts = { pdfText: string; pageWords?: WordsOf; bookmarks?: Bookmark[] };

/** The kept input, as the run uses it. */
export interface BuildSourceFiles {
  markdown: string;
  pdf?: PdfFacts;
  converted?: BuildConverted;
}

/** What a build reads and writes through; lib/api by default, a fake in tests. */
export interface BuildIo extends IntakeIo {
  /** The brew file names in the working homebrew folder. */
  list(): Promise<string[]>;
  saveSource(file: string, s: BuildSourceFiles): Promise<void>;
  loadSource(file: string): Promise<BuildSourceFiles>;
  saveBuildResult(file: string, call: string, r: BuildResult): Promise<void>;
  /** The checked results of these calls (all of the folder's when unset). */
  buildResults(file: string, calls?: string[]): Promise<Record<string, BuildResult>>;
  /** Write the new brew; refuses a name that exists. */
  create(file: string, text: string): Promise<void>;
  /** A conversion guide's text by file name. */
  guide(name: string): Promise<string>;
  /** The names the converter links text to, from the site (none when no site data is set up). */
  refs(): Promise<RefNames>;
  /** The site's base items, items and 2014 and 2024 bestiaries, for the converter; unset or null with no site data. */
  siteBases?(): Promise<Pick<ConverterData, 'baseItems' | 'baseCreatures' | 'siteItems'> | null>;
  /** Save the Foundry version of the finished brew. */
  saveSnapshot?(file: string): Promise<void>;
  /** Write the brew's text whole ("make changes"). */
  saveText?(file: string, text: string): Promise<void>;
  /** Keep the brew's text in the run folder before a change; returns where. */
  backupText?(file: string, text: string): Promise<string>;
  /** The runs in the app data, for the empty page to list. */
  listBuilds?(): Promise<BuildListing[]>;
  /** Move a folder an earlier brew of this name left behind out of the way; returns where, or null when there was none. */
  setAside?(file: string): Promise<string | null>;
  /** Who the brew credits as its converters (Settings); none when absent or empty. */
  convertedBy?(): Promise<string[]>;
  /** The agent saved to answer requests (lib/agent-answer.ts); null when none is picked. */
  agent?(): Promise<AgentChoice | null>;
  setAgent?(agent: AgentChoice | null): Promise<void>;
  /** Answer a prompt with the saved agent. */
  askAgent?(prompt: string, run?: string): Promise<AgentAnswer>;
  /** Stop one answer under way, by the `run` it was asked with. */
  stopAgentRun?(run: string): Promise<void>;
  /** The model and thinking settings the saved agent offers. */
  agentOptions?(): Promise<AgentSettingOption[]>;
}

// ---- the PDF as a file ---------------------------------------------------------

/** The PDF's facts as JSON: the words function becomes words by page number. */
export function packPdf(pdf: PdfFacts): PdfStored {
  const out: PdfStored = { pdfText: pdf.pdfText };
  if (pdf.bookmarks) out.bookmarks = pdf.bookmarks;
  if (pdf.pageWords) {
    const pages = pdf.pdfText.split('\f').length;
    const words: NonNullable<PdfStored['pageWords']> = {};
    for (let n = 1; n <= pages; n++) {
      const w = pdf.pageWords(n);
      if (w) words[n] = w;
    }
    out.pageWords = words;
  }
  return out;
}

export function unpackPdf(stored: PdfStored): PdfFacts {
  const words = stored.pageWords;
  return {
    pdfText: stored.pdfText,
    ...(stored.bookmarks ? { bookmarks: stored.bookmarks } : {}),
    ...(words ? { pageWords: (n: number) => words[n] } : {}),
  };
}

export const apiBuildIo: BuildIo = {
  ...apiIntakeIo,
  list: async () => (await listHomebrewFiles()).homebrew.files.map((f) => f.file),
  saveSource: (file, s) =>
    saveBuildSource(file, {
      markdown: s.markdown,
      ...(s.pdf ? { pdf: packPdf(s.pdf) } : {}),
      ...(s.converted ? { converted: s.converted } : {}),
    } satisfies BuildSourceStored),
  loadSource: async (file) => {
    const { markdown, pdf, converted } = await getBuildSource(file);
    return { markdown, ...(pdf ? { pdf: unpackPdf(pdf) } : {}), ...(converted ? { converted } : {}) };
  },
  saveBuildResult: (file, call, r) => saveBuildResult(file, call, r),
  buildResults: (file, calls) => getBuildResults(file, calls),
  create: async (file, text) => {
    await createHomebrewFile(file, text);
  },
  guide: (name) => getGuide(name),
  saveText: async (file, text) => {
    await saveHomebrewFile(file, text);
  },
  backupText: (file, text) => saveChangeBackup(file, text),
  setAside: (file) => setAsideIntake(file),
  listBuilds: () => listBuilds(),
  convertedBy: async () => (await getSettings()).app.convertedBy ?? [],
  agent: () => getIntakeAgent(),
  setAgent: (agent) => setIntakeAgent(agent),
  askAgent: (prompt, run) => askAgent({ prompt, run }),
  stopAgentRun: (run) => stopAgentRun(run),
  agentOptions: () => getAgentOptions(),
  refs: () => refNamesFromSite(async (p) => (await getPreviewSiteFiles([p]))[p] ?? null),
  siteBases: async () => {
    const files = await getPreviewSiteFiles(['items-base.json', 'items.json', 'bestiary/bestiary-mm.json', 'bestiary/bestiary-xmm.json']);
    const list = (p: string, key: string): Obj[] => ((files[p] as Obj | undefined)?.[key] as Obj[] | undefined) ?? [];
    const baseItems = list('items-base.json', 'baseitem');
    if (!baseItems.length) return null;
    return {
      baseItems: baseItems as ConverterData['baseItems'],
      siteItems: list('items.json', 'item') as ConverterData['siteItems'],
      baseCreatures: [...list('bestiary/bestiary-mm.json', 'monster'), ...list('bestiary/bestiary-xmm.json', 'monster')] as ConverterData['baseCreatures'],
    };
  },
  saveSnapshot: async (file) => {
    // The brew as Send to Foundry builds from it: prices, then the intake overlay.
    // Imported here, not at the top: foundry-export builds its default io from lib/api when loaded.
    const { apiIo, brewAsExported, loadSiteFilesChecked } = await import('./foundry-export.ts');
    const { brew } = await brewAsExported(file, apiIo);
    const { files: siteFiles, complete } = await loadSiteFilesChecked(brew);
    await saveFoundrySnapshot(
      file,
      snapshotFiles(brew, null, { siteFiles, siteDataMissing: !complete, at: nowIso(), exporter: exporterName() }),
    );
  },
};

// ---- helpers -------------------------------------------------------------------

const nowIso = (): string => new Date().toISOString();

/** What the snapshot's manifest says made it: the app and its version. */
const exporterName = (): string =>
  `5e Homebrew Manager ${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''}`.trim();

/** The call size: the book's, the app's, the default (as planIntakeRun reads it). */
const callTokensOf = (files: Pick<IntakeFiles, 'state' | 'appCallTokens'>): number =>
  files.state.callTokens ?? files.appCallTokens ?? DEFAULT_CALL_TOKENS;

const editionOf = (source: BuildSource): 'one' | 'classic' => (source.rules === '2024' ? 'one' : 'classic');

/** The PDF's text by page number (1-based). */
function pdfPagesOf(pdf: PdfFacts | undefined): Record<number, string> | undefined {
  if (!pdf?.pdfText) return undefined;
  return Object.fromEntries(pdf.pdfText.split('\f').map((text, i) => [i + 1, text]));
}

/** The outline of the kept markdown, with the stat blocks the run found at the start marked. */
function outlineFor(src: { markdown: string; pdf?: { pdfText?: string } }, build: BuildState): OutlineSection[] {
  const outline = outlineOf(src.markdown, undefined, build.source.full, src.pdf?.pdfText);
  const found = new Set(build.found);
  for (const s of outline) if (found.has(s.id)) s.found = 'creature';
  return outline;
}

/**
 * Section id to heading, from the kept markdown's outline: what a request
 * names its sections by, for the agent's status. The ids are the run's own.
 */
export async function buildHeadings(file: string, io: BuildIo = apiBuildIo): Promise<Record<string, string>> {
  const build = (await io.state(file)).build;
  if (!build) return {};
  return Object.fromEntries(outlineFor(await io.loadSource(file), build).map((s) => [s.id, s.heading]));
}

/** Section id to its text, lines of `outlineText(markdown)`. */
function sectionTexts(outline: OutlineSection[], lines: string[]): Record<string, string> {
  return Object.fromEntries(outline.map((s) => [s.id, lines.slice(s.start, s.end).join('\n')]));
}

/** The state as it is now with `build` in place of its own; the calls' files are written with it. */
async function saveBuild(
  file: string,
  io: BuildIo,
  build: BuildState,
  calls: { meta: IntakeCallMeta; prompt: string }[] = [],
): Promise<void> {
  const state: IntakeState = { ...(await io.state(file)), build };
  await io.savePlan(file, calls, state);
}

async function readGuides(types: Iterable<SectionType>, io: BuildIo): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of types) {
    if (t === 'skip') continue;
    for (const name of GUIDES_FOR[t])
      if (!(name in out)) out[name] = await io.guide(name);
  }
  return out;
}

const callState = (
  c: { meta: IntakeCallMeta; sections: string[]; type?: SectionType },
  attempts: number,
  reason?: string,
): BuildCallState => ({
  id: c.meta.id,
  kind: c.meta.kind as BuildCallState['kind'],
  sections: c.sections,
  ...(c.type ? { type: c.type } : {}),
  status: 'sent',
  attempts,
  ...(reason ? { reason } : {}),
});

/** The brew lists the converter fills, in the order they land. */
const CONVERTED_PROPS = ['monster', 'monsterFluff', 'spell', 'item', 'magicvariant', 'background', 'backgroundFluff'] as const;

/** The converter's own records, by brew list. */
const convertedLists = (c: BuildConverted | undefined): [string, Obj[]][] =>
  CONVERTED_PROPS.map((p) => [p, c?.[p] ?? []]);

/** A converted list's records as a request names them: "the creature Postal Knight". */
const KIND_WORDS: Record<string, string> = {
  monster: 'creature',
  spell: 'spell',
  item: 'item',
  magicvariant: 'magic variant',
  background: 'background',
};

/** The brew lists a section of each type makes, for telling whether the converter made it. */
const TYPE_PROPS: Partial<Record<SectionType, string[]>> = {
  spell: ['spell'],
  item: ['item', 'magicvariant'],
  background: ['background'],
  creature: ['monster'],
};

/**
 * What the converter takes from site data: the site's, or with no site data
 * set up the bundled SRD's (`srd` set). A 2024 book's base creatures come
 * 2024 first, as the first of a name is the one a box copies.
 */
async function converterData(io: BuildIo, source: BuildSource): Promise<ConverterData> {
  const refs = await io.refs();
  const site = noSiteNames(refs) ? null : await io.siteBases?.();
  const data = site ? { refs, ...site, srd: false } : { ...(await loadSrd()), srd: true };
  const newer = (m: ConverterData['baseCreatures'][number]): boolean => (m as unknown as Obj).source === 'XMM';
  const baseCreatures =
    source.rules === '2024' ? [...data.baseCreatures.filter(newer), ...data.baseCreatures.filter((m) => !newer(m))] : data.baseCreatures;
  return { refs: data.refs, baseItems: data.baseItems, siteItems: data.siteItems, baseCreatures, srd: data.srd };
}

/** The line (in `outlineText(markdown)`'s lines) of each stat block's name the converter's reader finds. */
const statblockNameLines = (lines: string[], refs: RefNames, source: BuildSource): number[] =>
  new StatblockReader(new Tagger({ refs, edition: editionOf(source), localSource: source.json }))
    .findStatblocks(lines)
    .map(([name]) => name);

/**
 * The converter's book text as the renderer writes it, to tell which book
 * sections it already holds: with the book's head and contents (it renders
 * nothing without them) and the records it embeds (a stat block's "Actions"
 * section is held by its embed). Without pages: "Heading p12" splits a short
 * section's words from its heading's.
 */
function bookTextOf(converted: BuildConverted, source: string): string {
  const data = JSON.parse(JSON.stringify(converted.book ?? [], (k, v: unknown) => (k === 'page' ? undefined : v))) as Obj[];
  const records = Object.fromEntries(convertedLists(converted));
  return renderFile(
    {
      _meta: { sources: [{ json: source, abbreviation: source, full: source, authors: [], version: '1.0.0' }] },
      book: [{ name: source, id: source, source, contents: data.map((s) => ({ name: String(s.name ?? '') })) }],
      bookData: [{ id: source, source, data }],
      ...records,
    },
    'text',
  );
}

// ---- start ---------------------------------------------------------------------

export interface StartInput {
  markdown: string;
  source: BuildSource;
  pdf?: PdfFacts & { name: string; hash: string };
  /** The call size for this run; unset: the app's. */
  callTokens?: number;
}

/**
 * The converter's pass over the book, with a config drafted from it, and its
 * notes for the run: those about no one record (the ones about a record are
 * `converted.report.records`).
 */
async function readBook(
  markdown: string,
  pdf: PdfFacts | undefined,
  source: BuildSource,
  io: BuildIo,
): Promise<{ converted: ConvertResult; notes: string[]; refs: RefNames; pageOffset?: number }> {
  const data = await converterData(io, source);
  const { refs } = data;
  const edition = editionOf(source);
  // The converter reads what it can with a config drafted from the book: its spells, items and backgrounds sections,
  // the creatures built from others (their bases are the site's or the SRD's) and the printed page numbers.
  const { config } = draftBookConfig({
    markdown,
    pdfText: pdf?.pdfText ?? '',
    outline: (pdf?.bookmarks ?? []).flatMap((b) => (b.page == null ? [] : [{ title: b.title, page: b.page, depth: b.level - 1 }])),
    fileName: source.full,
  });
  const base = {
    markdown,
    refs,
    baseItems: data.baseItems,
    siteItems: data.siteItems,
    baseCreatures: data.baseCreatures,
    source: source.json,
    edition,
    modifications: config.modifications,
    pageOffset: config.pageOffset,
    ...(pdf ? { pdfText: pdf.pdfText, bookmarks: pdf.bookmarks, pageWords: pdf.pageWords } : {}),
  };
  const notes: string[] = data.srd ? [SRD_NOTE] : [];
  let converted: ConvertResult;
  try {
    converted = convertBook({ ...base, sections: config.sections });
  } catch (e) {
    notes.push(`The drafted sections didn't work (${errorText(e)}), so the book was read without them.`);
    converted = convertBook({ ...base, sections: {} });
  }
  // A need said record by record goes on those records (recordNotes), not in this list.
  notes.push(...converted.report.needs.filter((n) => !converted.report.covered.has(n)), ...converted.warnings);
  return { converted, notes, refs, pageOffset: config.pageOffset };
}

/**
 * A run from before the converter named the records its notes are about:
 * read the kept input again for them, once. The run's text notes are
 * replaced by the ones about no one record. Nothing else changes.
 */
export async function addRecordNotes(file: string, io: BuildIo = apiBuildIo): Promise<boolean> {
  const build = (await io.state(file)).build;
  if (!build?.landedAt || build.recordNotes) return false;
  const src = await io.loadSource(file);
  const { converted, notes } = await readBook(src.markdown, src.pdf, build.source, io);
  const next: BuildState = { ...build, recordNotes: converted.report.records.slice(0, 1000) };
  if (notes.length) next.converterNotes = notes.slice(0, 200);
  else delete next.converterNotes;
  await saveBuild(file, io, next);
  return true;
}

/**
 * Start a build: refuse a name that exists, keep the input, let the converter
 * read the stat blocks and the book text, and write the first requests: the
 * sort's, or, for one section, its convert request (typed from what the
 * converter found, else as book text) unless the converter holds it all, when
 * the run lands at once.
 */
export async function startBuild(
  input: StartInput,
  io: BuildIo = apiBuildIo,
): Promise<{ file: string; stage: BuildStage }> {
  const { markdown, source, pdf } = input;
  const problems = sourceProblems(source, await io.list());
  if (problems.length) throw new Error(problems.join(' '));
  // Starting again would write a fresh state over the run's own.
  if ((await io.state(source.file)).build)
    throw new Error(`A run for ${source.file} already exists. Open it from the list on Build New Source.`);

  const { converted, notes, refs, pageOffset } = await readBook(markdown, pdf, source, io);
  const creatureLines = statblockNameLines(outlineText(markdown).split('\n'), refs, source);
  const outline = outlineOf(markdown, { creatureLines, spellLines: [] }, source.full, pdf?.pdfText);

  // The brew doesn't exist (checked above), so anything in its folder is an
  // older brew's: its overlay would be applied to this one.
  await io.setAside?.(source.file);
  await io.saveSource(source.file, {
    markdown,
    ...(pdf ? { pdf: { pdfText: pdf.pdfText, pageWords: pdf.pageWords, bookmarks: pdf.bookmarks } } : {}),
    converted: {
      ...(Object.fromEntries(CONVERTED_PROPS.map((p) => [p, converted[p] as unknown as Obj[]])) as Pick<BuildConverted, 'monster' | 'spell'>),
      book: converted.book as unknown as Obj[],
      contents: converted.contents as unknown as Obj[],
      ...(pageOffset ? { pageOffset } : {}),
      ...(converted.spellClasses ? { spellClasses: converted.spellClasses } : {}),
    },
  });

  const build: BuildState = {
    stage: 'sort',
    source,
    inputHash: textHash(markdown),
    ...(pdf ? { pdf: { name: pdf.name, hash: pdf.hash } } : {}),
    types: {},
    calls: {},
    failed: [],
    found: outline.filter((s) => s.found === 'creature').map((s) => s.id),
    ...(notes.length ? { converterNotes: notes.slice(0, 200) } : {}),
    // Kept even when empty: a run without it is from before, and gets its notes when it opens (addRecordNotes).
    recordNotes: converted.report.records.slice(0, 1000),
  };
  const state: IntakeState = {
    ...emptyIntakeState(),
    ...(input.callTokens ? { callTokens: input.callTokens } : {}),
    build,
  };
  const callTokens = input.callTokens ?? DEFAULT_CALL_TOKENS;

  if (outline.length <= 1) {
    // One section needs no sort: its type is what the converter found, else book text.
    build.types = Object.fromEntries(outline.map((s) => [s.id, s.found === 'creature' ? 'creature' : 'book'] as const));
    await enterConvert(source.file, io, state, outline, callTokens);
    // The converter may have taken it all: then nothing waits on a reply and the run lands now.
    const { stage } = await advanceBuild(source.file, io);
    return { file: source.file, stage };
  }

  const calls = sortCalls(outline, callTokens, source, { now: nowIso() });
  for (const c of calls) build.calls[c.meta.id] = callState(c, 1);
  await io.savePlan(source.file, calls.map((c) => ({ meta: c.meta, prompt: c.prompt })), state);
  return { file: source.file, stage: 'sort' };
}

// ---- entering the convert stage -------------------------------------------------

/** Each contiguous run of spell sections. */
function spellRuns(outline: OutlineSection[], types: Record<string, SectionType>): OutlineSection[][] {
  const runs: OutlineSection[][] = [];
  let prev = -2;
  outline.forEach((s, i) => {
    if (types[s.id] !== 'spell') return;
    if (i === prev + 1) runs[runs.length - 1].push(s);
    else runs.push([s]);
    prev = i;
  });
  return runs;
}

const normName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The sorted run's convert requests: the converter takes the stat blocks it
 * found and each run of spells the sort named;
 * everything else sorted (but `skip`) becomes requests. Saved with the state
 * in one write, so a stop before it re-enters here.
 */
async function enterConvert(
  file: string,
  io: BuildIo,
  state: IntakeState,
  outline: OutlineSection[],
  callTokens: number,
): Promise<string> {
  const build = state.build!;
  const { source, types } = build;
  const src = await io.loadSource(file);

  let converted = src.converted ?? { monster: [], spell: [] };
  const lines = outlineText(src.markdown).split('\n');
  const validate = (await io.validator?.().catch(() => null)) ?? undefined;
  /** The records of `list` that pass the schema check, and why the others don't. */
  const checked = (prop: string, list: Obj[]): { keep: Obj[]; rejected: NonNullable<BuildConverted['rejected']> } => {
    const keep: Obj[] = [];
    const rejected: NonNullable<BuildConverted['rejected']> = [];
    for (const r of list) {
      const problems = validate ? recordProblems(validate, source, prop, r) : [];
      if (problems.length) rejected.push({ prop, name: String(r.name ?? ''), reason: problems.join('; ') });
      else keep.push(r);
    }
    return { keep, rejected };
  };

  // The converter's records are checked as a request's are, once; one that fails is taken out, and its section asked.
  // Saved before any section counts as handled: if this throws, nothing is lost.
  if (validate && !converted.rejected) {
    const next: BuildConverted = { ...converted, rejected: [] };
    for (const [prop, list] of convertedLists(converted)) {
      const { keep, rejected } = checked(prop, list);
      (next as unknown as Record<string, Obj[]>)[prop] = keep;
      next.rejected!.push(...rejected);
    }
    converted = next;
    await io.saveSource(file, { ...src, converted });
  }

  const handled = new Set<string>();
  const notes: Record<string, string[]> = {};
  const note = (id: string, text: string): void => {
    (notes[id] ??= []).push(text);
  };
  const madeOf = (props: string[]): Set<string> =>
    new Set(props.flatMap((p) => ((converted as unknown as Record<string, Obj[] | undefined>)[p] ?? []).map((r) => normName(String(r.name)))));

  for (const run of spellRuns(outline, types)) {
    if (run.every((s) => madeOf(['spell']).has(normName(s.heading)))) continue;
    // The sort named a run of spells the converter didn't read whole: read it as a spells section.
    const after = outline[outline.indexOf(run[run.length - 1]) + 1];
    let spells: Obj[] | null = null;
    try {
      spells = convertBook({
        markdown: src.markdown,
        refs: (await converterData(io, source)).refs,
        source: source.json,
        edition: editionOf(source),
        creatures: false,
        pageOffset: converted.pageOffset,
        sections: { spells: { start: run[0].heading, end: after?.heading ?? null } },
        ...(src.pdf ? { pdfText: src.pdf.pdfText, bookmarks: src.pdf.bookmarks, pageWords: src.pdf.pageWords } : {}),
      }).spell as unknown as Obj[];
    } catch {
      // The converter can't find the run's headings: the spells go to requests.
    }
    if (spells) {
      const have = madeOf(['spell']);
      const { keep, rejected } = checked('spell', spells.filter((x) => !have.has(normName(String(x.name)))));
      converted = { ...converted, spell: [...converted.spell, ...keep], rejected: [...(converted.rejected ?? []), ...rejected] };
      await io.saveSource(file, { ...src, converted });
    }
  }

  // A spell, item or background section is done when the converter made a record of its name, or, for a
  // section grouping several ("1st-Level Spells"), one named by a heading in it for each record line it holds.
  for (const s of outline) {
    const type = types[s.id];
    const props = type === 'creature' ? undefined : TYPE_PROPS[type];
    if (!props) continue;
    const made = madeOf(props);
    if (made.has(normName(s.heading))) {
      handled.add(s.id);
      continue;
    }
    const kind = type as 'spell' | 'item' | 'background';
    const inside = lines
      .slice(s.start + 1, s.end)
      .filter((l) => /^#+\s/.test(l.trim()))
      .map((l) => l.trim().replace(/^#+\s*/, '').replace(/\*/g, '').trim())
      .filter((h) => made.has(normName(h)));
    const tells = tellTaleLines(lines, s.start, s.end)[kind].length;
    if (inside.length && inside.length >= tells) handled.add(s.id);
    else if (!inside.length && !tells) {
      // No record line of its own ("Feature: Herblore" after its background): the converter reads a record up to
      // the next record line, so this is the end of the one above when that one is done.
      const prev = outline[outline.indexOf(s) - 1];
      if (prev && types[prev.id] === type && handled.has(prev.id)) handled.add(s.id);
    }
  }

  // Every section sorted as a creature: the converter reads stat blocks the outline's finder misses (a name at the end of prose).
  const creatureIds = new Set(Object.keys(types).filter((id) => types[id] === 'creature'));
  const nameLines =
    creatureIds.size || converted.rejected?.length || converted.monster.length ? statblockNameLines(lines, (await converterData(io, source)).refs, source) : [];
  // Longest first: a name line is the creature's whose name it starts with ("**Putto** *Small celestial*").
  const names = converted.monster
    .map((m) => ({ key: normName(String(m.name)), name: String(m.name) }))
    .filter((m) => m.key)
    .sort((a, b) => b.key.length - a.key.length);
  const madeAt = (line: string): string | undefined => {
    const n = normName(line.replace(/<[^>]+>/g, ''));
    return names.find((m) => n.startsWith(m.key))?.name;
  };
  /** A creature made from a name at the end of the line above a size line ("... aquatic creature. Deep Knight"). */
  const madeAtEnd = (l: number): string | undefined => {
    let k = l + 1;
    while (k < lines.length && !lines[k].trim()) k++;
    if (!/^\W*(tiny|small|medium|large|huge|gargantuan)\b/i.test(lines[k] ?? '')) return undefined;
    const n = normName(lines[l].replace(/<[^>]+>/g, ''));
    return names.find((m) => n.endsWith(m.key))?.name;
  };
  /** The creatures the converter made from the stat blocks in a section. */
  const creaturesIn = (s: OutlineSection): string[] => {
    const found = new Set(nameLines.filter((l) => l >= s.start && l < s.end));
    return [
      ...new Set(
        Array.from({ length: s.end - s.start }, (_, i) => s.start + i)
          .map((l) => (found.has(l) ? madeAt(lines[l]) : madeAtEnd(l)))
          .filter((n): n is string => !!n),
      ),
    ];
  };
  // A creature section is done when a creature was made for each "Hit Points" line in it.
  for (const s of outline) {
    if (!creatureIds.has(s.id)) continue;
    const made = creaturesIn(s);
    if (made.length && made.length >= tellTaleLines(lines, s.start, s.end).creature.length) handled.add(s.id);
  }

  // A record that failed the check goes back to its section (named by its heading, or its stat block's name line)
  // when that section makes its kind; otherwise it is listed as failed.
  const rejectFailed: BuildFailure[] = [];
  for (const r of converted.rejected ?? []) {
    const key = normName(r.name);
    const at =
      outline.find((s) => key && normName(s.heading).startsWith(key)) ??
      outline.find((s) => nameLines.some((l) => l >= s.start && l < s.end && normName(lines[l].replace(/<[^>]+>/g, '')).startsWith(key)));
    const why = `the converter's ${r.prop} failed the schema check: ${r.reason}`;
    if (at && TYPE_PROPS[types[at.id]]?.includes(r.prop)) {
      handled.delete(at.id);
      note(at.id, `The converter's ${r.prop} "${r.name}" failed the schema check (${r.reason}): convert it.`);
    } else rejectFailed.push({ section: at?.id ?? outline[0]?.id ?? '', name: r.name, reason: why });
  }

  // A request names what the converter made in its sections, of every kind: a summon spell sorted with its
  // creature holds the spell too, and a model converting every record would send it again. Each is named
  // with its kind, so a feat that shares a creature's name ("Postal Knight") is still converted.
  const madeNames = new Map<string, string[]>();
  for (const [prop, list] of convertedLists(converted))
    if (!prop.endsWith('Fluff'))
      for (const r of list) {
        const k = normName(String(r.name));
        madeNames.set(k, [...(madeNames.get(k) ?? []), `the ${KIND_WORDS[prop] ?? prop} ${String(r.name)}`]);
      }
  for (const s of outline) {
    const type = types[s.id];
    if (handled.has(s.id) || !type || type === 'book' || type === 'skip') continue;
    const headings = [
      s.heading,
      ...lines
        .slice(s.start + 1, s.end)
        .filter((l) => /^#+\s/.test(l.trim()))
        .map((l) => l.trim().replace(/^#+\s*/, '').replace(/\*/g, '').trim()),
    ];
    const made = [
      ...new Set([...headings.flatMap((h) => madeNames.get(normName(h)) ?? []), ...creaturesIn(s).map((n) => `the creature ${n}`)]),
    ];
    if (made.length) note(s.id, `Converted already, leave out: ${made.join(', ')}`);
  }

  // A book section whose text the converter's book holds needs no request.
  const bookIds = Object.keys(types).filter((id) => types[id] === 'book' && !handled.has(id));
  if (bookIds.length && converted.book?.length) {
    const texts = sectionTexts(outline, lines);
    const shares = keptShares(bookIds.map((id) => texts[id] ?? ''), bookTextOf(converted, source.json));
    bookIds.forEach((id, i) => {
      if (shares[i] >= COVERAGE_ACCEPT) handled.add(id);
    });
  }

  const todo = Object.fromEntries(Object.entries(types).filter(([id]) => !handled.has(id)));
  const guides = await readGuides(new Set(Object.values(todo)), io);
  const calls = convertCalls({
    sections: outline,
    types: todo,
    starts: build.starts,
    markdown: lines,
    pdfPages: pdfPagesOf(src.pdf),
    pageOffset: src.converted?.pageOffset,
    source,
    guides,
    callTokens,
    notes: Object.fromEntries(Object.entries(notes).map(([id, n]) => [id, n.join('\n')])),
    now: nowIso(),
  });

  const next: BuildState = {
    ...build,
    stage: 'convert',
    handled: [...handled],
    failed: [...build.failed, ...rejectFailed],
    calls: { ...build.calls, ...Object.fromEntries(calls.map((c) => [c.meta.id, callState(c, 1)])) },
  };
  await io.savePlan(file, calls.map((c) => ({ meta: c.meta, prompt: c.prompt })), { ...state, build: next });
  return `convert: ${calls.length} request${calls.length === 1 ? '' : 's'}${handled.size ? `, ${handled.size} section${handled.size === 1 ? '' : 's'} by the converter` : ''}`;
}

// ---- checking replies -----------------------------------------------------------

/** Request order: by first section, numerically (s1000 after s999), then by attempt. */
const byFirstSection = (a: BuildCallState, b: BuildCallState): number =>
  a.sections[0].localeCompare(b.sections[0], undefined, { numeric: true }) || a.attempts - b.attempts;

const failureNote = (failures: BuildFailure[]): string =>
  failures.map((f) => (f.name ? `${f.name}: ${f.reason}` : f.reason)).join(' | ').slice(0, 800);

/** A failure of an asked-again request that only says a record is already kept. */
const alreadyConverted = (f: BuildFailure): boolean => f.reason.startsWith('already converted');

/**
 * Check the replies of build requests that came back and aren't checked yet.
 * A sort reply's types are kept; a convert reply's records are kept per
 * request (`results/<id>.json`). A section that failed is asked again once,
 * alone, with the reason; if it fails again it goes to `build.failed`. Then
 * the run moves on as far as it can.
 */
export async function checkBuildReplies(
  file: string,
  io: BuildIo = apiBuildIo,
): Promise<{ checked: number; failed: number }> {
  const files = await io.files(file);
  let build = files.state.build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  const replied = new Set(files.replied);
  const todo = Object.values(build.calls)
    .filter((c) => c.status === 'sent' && replied.has(c.id))
    .sort(byFirstSection);
  const out = { checked: 0, failed: 0 };
  if (!todo.length) return out;

  const src = await io.loadSource(file);
  const outline = outlineFor(src, build);
  const byId = new Map(outline.map((s) => [s.id, s]));
  const texts = sectionTexts(outline, outlineText(src.markdown).split('\n'));
  // Headings of the sections with record requests of their own: a record one of them heads is that request's.
  const sorted = build.types;
  const owners = headingOwners(
    Object.fromEntries(Object.entries(texts).filter(([id]) => ![undefined, 'book', 'skip'].includes(sorted?.[id]))),
  );
  const callTokens = callTokensOf(files);
  const replies = await io.replies(file, todo.map((c) => c.id));
  const validate = (await io.validator?.().catch(() => null)) ?? undefined;
  const kept = await io.buildResults(file, Object.keys(build.calls));

  // Names already converted: the converter's, and every request checked so far.
  const taken = new Set<string>();
  for (const [prop, list] of convertedLists(src.converted)) for (const r of list) taken.add(recordKey(prop, r));
  // A reply that repeats a record the converter made (a request names them) loses nothing: no failure.
  const converterMade = (f: BuildFailure): boolean =>
    alreadyConverted(f) && !!f.name && convertedLists(src.converted).some(([prop, list]) => list.some((r) => recordKey(prop, r) === recordKey(prop, { name: f.name })));
  for (const c of Object.values(build.calls))
    if (c.status !== 'sent')
      for (const [prop, list] of Object.entries(kept[c.id]?.records ?? {})) for (const r of list) taken.add(recordKey(prop, r));

  for (const call of todo) {
    const text = replies[call.id];
    if (text == null) continue;
    const now = nowIso();
    out.checked++;
    const types: Record<string, SectionType> = { ...build.types };
    let starts: string[] | undefined = build.starts;
    const failed: BuildFailure[] = [];
    let again: { meta: IntakeCallMeta; prompt: string; sections: string[]; type?: SectionType }[] = [];

    if (call.kind === 'build-sort') {
      const sections = call.sections.map((id) => byId.get(id)).filter((s): s is OutlineSection => !!s);
      const got = checkSortReply(text, sections);
      Object.assign(types, got.types);
      // This request's sections take the starts its reply gives; the others' stay.
      const asked = new Set(call.sections);
      const others: string[] = (starts ?? []).filter((id) => !asked.has(id));
      if (others.length || got.starts.length) starts = [...others, ...got.starts];
      for (const s of sections)
        if (!(s.id in got.types)) {
          const own = got.errors.filter((e) => e.startsWith(`${s.id} `));
          failed.push({ section: s.id, name: s.heading, reason: (own.length ? own : got.errors).join('; ') });
        }
      if (failed.length && call.attempts < 2) {
        const left = failed.map((f) => byId.get(f.section)!);
        again = sortCalls(left, callTokens, build.source, { now, force: true }).map((c) => {
          const id = callId(
            SORT_KIND,
            c.sections.map((sid) => ({ id: sid, hash: textHash(`${byId.get(sid)!.heading}${byId.get(sid)!.lead}`) })),
            `${SORT_TEMPLATE}#${call.attempts + 1}`,
          );
          const problems = failed.filter((f) => c.sections.includes(f.section)).map((f) => `${f.section}: ${f.reason}`);
          return {
            meta: { ...c.meta, id, label: `${c.meta.label} again` },
            prompt: `${c.prompt}\nTHE LAST ANSWER'S PROBLEMS (fix these in this answer)\n${problems.join('\n')}\n`,
            sections: c.sections,
          };
        });
      }
    } else {
      const type = call.type ?? 'book';
      const got = checkConvertReply(
        text,
        { sections: call.sections, type, text: Object.fromEntries(call.sections.map((id) => [id, texts[id] ?? ''])) },
        { ...(validate ? { validate } : {}), taken, source: build.source, owners },
      );
      // An asked-again request repeats what was kept the first time; that is no failure.
      // Nor is an empty answer when the first one failed only because everything was kept.
      const earlier = Object.values(build.calls)
        .filter((c) => c.id !== call.id && c.kind === CONVERT_KIND && c.status !== 'sent' && c.attempts < call.attempts)
        .flatMap((c) => kept[c.id]?.failed ?? []);
      const keptAlready = call.sections.every((id) => {
        const was = earlier.filter((f) => f.section === id);
        return was.length > 0 && was.every(alreadyConverted);
      });
      const noRecords = (f: BuildFailure): boolean => keptAlready && f.reason.startsWith('the reply has no records');
      failed.push(
        ...(call.attempts > 1 ? got.failed.filter((f) => !alreadyConverted(f) && !noRecords(f)) : got.failed).filter(
          (f) => !converterMade(f),
        ),
      );
      // A record the last answer failed has to come back: one left out of the retry would be lost with no failure.
      if (call.attempts > 1) {
        const back = new Set(Object.values(got.records).flatMap((list) => list.map((r) => normName(String(r.name ?? '')))));
        const lost = new Map<string, BuildFailure>();
        for (const f of earlier)
          if (f.name && call.sections.includes(f.section) && !alreadyConverted(f) && !back.has(normName(f.name)) && !failed.some((x) => x.name === f.name))
            lost.set(normName(f.name), { section: f.section, name: f.name, reason: `asked again, but the answer left it out (the first answer: ${f.reason})` });
        failed.push(...lost.values());
      }
      for (const [prop, list] of Object.entries(got.records)) for (const r of list) taken.add(recordKey(prop, r));
      await io.saveBuildResult(file, call.id, { records: got.records, failed });

      if (failed.length && call.attempts < 2) {
        const left = [...new Set(failed.map((f) => f.section))];
        const redo = Object.fromEntries(left.map((id) => [id, failureNote(failed.filter((f) => f.section === id))]));
        const guides = await readGuides([type], io);
        again = convertCalls({
          sections: outline,
          types: Object.fromEntries(left.map((id) => [id, type])),
          starts: build.starts,
          markdown: outlineText(src.markdown).split('\n'),
          pdfPages: pdfPagesOf(src.pdf),
          pageOffset: src.converted?.pageOffset,
          source: build.source,
          guides,
          callTokens,
          redo,
          now,
        });
      }
    }

    out.failed += failed.length;
    const final = failed.length > 0 && call.attempts >= 2;
    build = {
      ...build,
      types,
      ...(starts ? { starts } : {}),
      failed: final ? [...build.failed, ...failed] : build.failed,
      calls: {
        ...build.calls,
        [call.id]: {
          ...call,
          status: final ? 'invalid' : 'checked',
          ...(failed.length ? { reason: failureNote(failed) } : {}),
        },
        ...Object.fromEntries(
          again.map((c) => [c.meta.id, callState(c, call.attempts + 1, failureNote(failed.filter((f) => c.sections.includes(f.section))))]),
        ),
      },
    };
    await saveBuild(file, io, build, again.map((c) => ({ meta: c.meta, prompt: c.prompt })));
  }

  await advanceBuild(file, io);
  return out;
}

// ---- advancing ------------------------------------------------------------------

/** A text section a request wrote, placed by the outline section its request starts at. */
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
 * the first section of its name in the chapter it falls in.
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
  const dropCopy = (p: BookPiece): void => {
    const name = normName(typeof p.sec.name === 'string' ? p.sec.name : p.heading);
    const host = own.filter((c) => c.pos <= p.pos).at(-1);
    if (!name || !host || !placed.includes(host)) return;
    if (normName(String(host.sec.name ?? '')) === name) {
      placed.splice(placed.indexOf(host), 1);
      return;
    }
    const drop = (list: unknown): boolean => {
      if (!Array.isArray(list)) return false;
      for (const [i, x] of list.entries()) {
        if (!x || typeof x !== 'object') continue;
        if (normName(String((x as Obj).name ?? '')) === name) {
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

/** The brew file's text: the converter's records first, then each checked request's, in document order; then the one book text. */
function landedBrew(
  build: BuildState,
  src: BuildSourceFiles,
  results: Record<string, BuildResult>,
  outline: OutlineSection[],
  texts: Record<string, string>,
  at: Date,
  convertedBy: string[] = [],
): { text: string; failed: BuildFailure[]; records: number } {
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

  // The converter's own records go in as made.
  for (const [prop, list] of convertedLists(src.converted)) for (const rec of list) add(prop, rec);

  const calls = Object.values(build.calls)
    .filter((c) => c.kind === CONVERT_KIND && results[c.id])
    .sort(byFirstSection);
  // Names the agent copied from headings set in capitals ("2 BAFFLED CANDLE") get the converter's cleanup, mentions with them.
  const fixes = nameFixes(
    calls.flatMap((c) => Object.entries(results[c.id].records).flatMap(([prop, list]) => (ID_PROPS.has(prop) ? [] : [list]))),
  );
  for (const call of calls)
    for (const [prop, list] of Object.entries(renameRecords(results[call.id].records, fixes))) {
      if (ID_PROPS.has(prop)) {
        // The run writes its own book head; a request's text sections join its one book.
        if (prop === 'bookData' || prop === 'adventureData') {
          const first = outline[posOf.get(call.sections[0]) ?? -1];
          for (const rec of list)
            for (const sec of Array.isArray(rec.data) ? rec.data : [])
              if (sec && typeof sec === 'object')
                pieces.push({ pos: posOf.get(call.sections[0]) ?? outline.length, sec: sec as Obj, heading: first?.heading ?? source.full });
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

  listBookClasses(lists, src.converted?.spellClasses);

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
    },
    ...head,
    ...lists,
  }, fixes);
  return { text: `${JSON.stringify(brew, null, '\t')}\n`, failed, records };
}

/**
 * How much of the input `brewText` holds (convert/coverage.ts): against the
 * markdown, and the PDF's text when there is one. The fluff is rendered with
 * its records: creature descriptions are the book's text too. Pages are
 * printed pages, as the records' are.
 */
function measure(src: BuildSourceFiles, brewText: string): BuildState['coverage'] {
  const output = renderFile(JSON.parse(brewText), 'text', { fluff: true });
  const c = bookCoverage({ markdown: src.markdown, pdfText: src.pdf?.pdfText, pageOffset: src.converted?.pageOffset }, output);
  return { markdown: listedCoverage(c.markdown), ...(c.pdf ? { pdf: listedCoverage(c.pdf) } : {}) };
}

/** Write the new brew from what was converted; a copy a stopped run already wrote is taken as written. */
async function land(file: string, io: BuildIo, start: BuildState): Promise<string> {
  let build = start;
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
  await saveBuild(file, io, { ...build, failed: [...build.failed, ...brew.failed], landedAt: build.landingAt, coverage });
  const n = build.failed.length + brew.failed.length;
  const kept = coverage ? `, ${coverage.markdown.percent.toFixed(1)}% of the text kept` : '';
  return `land: ${brew.records} record${brew.records === 1 ? '' : 's'}${n ? `, ${n} failed` : ''}${kept}`;
}

/**
 * Accept what the Foundry pass proposed (a new source: land everything, edit
 * after), write its homebrew half into the brew, then save the Foundry
 * version. The first two happen once (`appliedAt`), so calling again while
 * the snapshot is missing writes nothing. Returns whether the run is finished.
 */
async function finishSave(file: string, io: BuildIo, build: BuildState, did: string[]): Promise<boolean> {
  if (!build.appliedAt) {
    const files = await io.files(file);
    const staged = stagedFor(buildReview(files), 'accept', { all: true });
    const count = Object.keys(staged).length;
    if (count) {
      await applyIntakeStaged(file, staged, io);
      did.push(`save: accepted ${count} proposal${count === 1 ? '' : 's'}`);
    }
    const preview = await previewApplyToFile(file, { io });
    if (preview.plan.changed || preview.plan.marked) {
      const written = await applyToFile(file, preview, io);
      did.push(`save: wrote ${written.written} change${written.written === 1 ? '' : 's'} into the file`);
    }
    await saveBuild(file, io, { ...(await io.state(file)).build!, appliedAt: nowIso() });
  }
  // Without a way to save, the run waits here rather than claim a saved Foundry version.
  if (!io.saveSnapshot) return false;
  await io.saveSnapshot(file);
  await saveBuild(file, io, { ...(await io.state(file)).build!, savedAt: nowIso() });
  did.push('save: saved the Foundry version');
  return true;
}

/** Back to the Foundry stage: the accept, the write into the file and the save are to do again. A changed file's coverage comes with it. */
async function reopenFoundry(file: string, io: BuildIo, coverage?: BuildState['coverage'], changed: string[] = []): Promise<void> {
  const build = (await io.state(file)).build!;
  const next: BuildState = {
    ...build,
    stage: 'foundry',
    ...(coverage ? { coverage } : {}),
    // A note from the start of the run on a record changed since may be out of date.
    ...(changed.length ? { changed: [...new Set([...(build.changed ?? []), ...changed])] } : {}),
  };
  delete next.appliedAt;
  delete next.savedAt;
  await saveBuild(file, io, next);
}

/**
 * Move the run along: each stage's entry work runs once, in order, until a
 * stage waits on replies. Safe to call again at any point: a stage done does
 * nothing the second time. A saved run whose intake has requests or replies
 * open again goes back to the Foundry stage.
 */
export async function advanceBuild(
  file: string,
  io: BuildIo = apiBuildIo,
): Promise<{ stage: BuildStage; did: string[] }> {
  const did: string[] = [];
  for (let guard = 0; guard < 12; guard++) {
    const files = await io.files(file);
    const build = files.state.build;
    if (!build) throw new Error(`${file} has no build in progress.`);
    const facts = { intakeWaiting: 0, intakeUnchecked: 0 };
    if (build.landedAt) {
      const review = buildReview(files);
      facts.intakeWaiting = review.waiting.length;
      facts.intakeUnchecked = review.unchecked.length;
    }
    const next = nextStage(build, facts);

    if (next !== build.stage) {
      if (next === 'foundry' && (build.stage === 'save' || build.stage === 'done')) {
        await reopenFoundry(file, io);
        did.push('foundry: the intake has requests open again');
        continue;
      }
      if (next === 'convert') {
        const src = await io.loadSource(file);
        did.push(await enterConvert(file, io, files.state, outlineFor(src, build), callTokensOf(files)));
        continue;
      }
      if (next === 'foundry') {
        const plan = await planIntakeRun(build.source.file, { io });
        did.push(`foundry: ${plan.calls} request${plan.calls === 1 ? '' : 's'} planned`);
      }
      await saveBuild(file, io, { ...(await io.state(file)).build!, stage: next });
      continue;
    }
    if (build.stage === 'land' && !build.landedAt) {
      did.push(await land(file, io, build));
      continue;
    }
    if (build.stage === 'save' && !build.savedAt && (await finishSave(file, io, build, did))) continue;
    return { stage: build.stage, did };
  }
  throw new Error(`The build of ${file} did not settle.`);
}

/**
 * The full check, for the page's button and the agent's `check` op: the run's
 * own replies first, then the stage's next steps; then, whatever the stage,
 * the intake's replies not checked yet (or the call asked for, or all again),
 * and the run moves on again. Checking after the save sends the run back
 * through accept, write and save. A record whose first reply fails is asked
 * again by itself, with what failed (engine/intake/state.ts); a second
 * failure stays listed (status `failed`) and doesn't hold the run.
 */
export async function checkBuild(
  file: string,
  opts: { call?: string; again?: boolean } = {},
  io: BuildIo = apiBuildIo,
): Promise<{ checked: number; failed: number; stage: BuildStage; did: string[]; intake?: Awaited<ReturnType<typeof checkIntakeReplies>> }> {
  const checked = await checkBuildReplies(file, io);
  let run = await advanceBuild(file, io);
  const did = [...run.did];
  let intake;
  const files = await io.files(file);
  const named = !!opts.call && files.calls.some((c) => c.id === opts.call && !isBuildKind(c.kind));
  if (buildReview(files).unchecked.length || named || opts.again) {
    intake = await checkIntakeReplies(file, { io, ...(opts.call ? { call: opts.call } : {}), again: opts.again === true });
    // A call checked again after the save changes what there is to accept.
    if (intake.checked && (run.stage === 'save' || run.stage === 'done')) await reopenFoundry(file, io);
    const asked = await askFailedAgain(file, { io });
    if (asked) did.push(`foundry: ${asked} request${asked === 1 ? '' : 's'} asked again with what failed`);
    run = await advanceBuild(file, io);
    did.push(...run.did);
  }
  return { ...checked, stage: run.stage, did, ...(intake ? { intake } : {}) };
}

/**
 * Save the Foundry version again from the brew as it is now (the page calls
 * it after edits), whether or not the run saved it before. Only a run that
 * has its brew final (the proposals written into it) can: before that the
 * run's own save step does it.
 */
/** The creator accepts what the brew lost (`lossWaiting`): the run can finish. */
export async function acceptLoss(file: string, io: BuildIo = apiBuildIo): Promise<{ stage: BuildStage; did: string[] }> {
  const build = (await io.state(file)).build;
  if (!build?.coverage) throw new Error(`${file} has no measured brew to accept a loss on.`);
  await saveBuild(file, io, { ...build, lossAcceptedAt: nowIso() });
  return advanceBuild(file, io);
}

export async function saveAgain(file: string, io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  if (!build.appliedAt) throw new Error(`${file} is not at its save step yet.`);
  if (!io.saveSnapshot) throw new Error('This run cannot save the Foundry version.');
  await io.saveSnapshot(file);
  await saveBuild(file, io, { ...(await io.state(file)).build!, savedAt: nowIso() });
}

/** Note that the brew went to a Foundry world from the page, so the run and the Dashboard can say where it is. */
export async function recordFoundrySend(file: string, world: string, io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  await saveBuild(file, io, { ...build, sentToFoundry: { at: nowIso(), world } });
}

/** Note what answered one request, so each stage can say which agent and model answered it. */
export async function recordAnsweredBy(file: string, call: string, used: AnsweredWith, io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build) return;
  await saveBuild(file, io, { ...build, answeredBy: { ...build.answeredBy, [call]: used } });
}

/** Note whether the creator's agent is answering the run's requests or was stopped; written only when it changes. */
export async function recordAgentRun(file: string, run: 'on' | 'stopped', io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build || build.agentRun === run) return;
  await saveBuild(file, io, { ...build, agentRun: run });
}

/** What a change did: the records it replaced and added (as `prop:name`), the merge's warnings, and the kept old file. */
export interface ChangeOutcome {
  /** Replaced, then added. */
  changed: string[];
  replaced: string[];
  added: string[];
  warnings: string[];
  backup: string;
}

/** The file was changed, but the Foundry pass could not be restarted; `outcome` is what was done. */
export class ChangeStalledError extends Error {
  constructor(
    message: string,
    readonly outcome: ChangeOutcome,
  ) {
    super(message);
    this.name = 'ChangeStalledError';
  }
}

/**
 * Merge a model's reply into the finished brew, then send the run back to the
 * Foundry stage so the changed records' Foundry data is asked again, accepted
 * and saved. The brew's text is kept in the run folder first. A reply that
 * can't be read, or changes no record, throws before anything is written.
 * `appliedAt` and `savedAt` are cleared: the save stage would otherwise take
 * the old accept, apply and save as still done. A failure after the file is
 * written throws a `ChangeStalledError` that says so and carries the outcome.
 * `notes`: what the creator asked to change in each record, passed on to its
 * Foundry request (an action's activation is settled there, not in the file).
 */
export async function applyChange(
  file: string,
  reply: string,
  io: BuildIo = apiBuildIo,
  notes: CreatorNote[] = [],
): Promise<ChangeOutcome> {
  const { brewFile, raw } = await changeable(file, io);
  const parsed = parseModelReply(reply);
  const merged = mergeIntoBrew(raw, parsed);
  const label = (e: { prop: string; name: string }): string => `${e.prop}:${e.name}`;
  const replaced = merged.replaced.map(label);
  const added = merged.added.map(label);
  const changed = [...replaced, ...added];
  if (!changed.length) throw new Error(`The reply changes no records.${merged.warnings.length ? ` ${merged.warnings.join(' ')}` : ''}`);
  return writeChange(file, brewFile, raw, merged.text, { changed, replaced, added, warnings: merged.warnings }, io, notes);
}

/**
 * Put the agent's answer for one book section (engine/build/book-passage.ts)
 * in its place, then as `applyChange`: kept first, and the run goes back
 * through the Foundry stage, which writes the book's journal again.
 */
export async function applyPassageChange(
  file: string,
  reply: string,
  path: readonly (string | number)[],
  io: BuildIo = apiBuildIo,
  notes: CreatorNote[] = [],
): Promise<ChangeOutcome> {
  const { brewFile, raw } = await changeable(file, io);
  const spliced = spliceSection(raw, path, reply);
  const changed = [`${path[0]}:${spliced.name}`];
  return writeChange(file, brewFile, raw, spliced.text, { changed, replaced: changed, added: [], warnings: spliced.warnings }, io, notes);
}

/** The finished run's brew file and its text, or why it can't be changed. */
async function changeable(file: string, io: BuildIo): Promise<{ brewFile: string; raw: string }> {
  const build = (await io.state(file)).build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  if (!build.landedAt) throw new Error(`${file} has no homebrew file yet to change.`);
  if (!io.readText || !io.saveText || !io.backupText) throw new Error('This run cannot change the file.');
  return { brewFile: build.source.file, raw: await io.readText(build.source.file) };
}

/** Keep the old text, write the new, and send the run back through the Foundry stage. */
async function writeChange(
  file: string,
  brewFile: string,
  raw: string,
  text: string,
  parts: Omit<ChangeOutcome, 'backup'>,
  io: BuildIo,
  notes: CreatorNote[],
): Promise<ChangeOutcome> {
  const { changed } = parts;
  // measured before anything is written: a failure here leaves the file as it was
  const coverage = measure(await io.loadSource(file), text);
  const backup = await io.backupText!(brewFile, raw);
  await io.saveText!(brewFile, text);

  const outcome: ChangeOutcome = { ...parts, backup };
  const stalled = (e: unknown, next: string): ChangeStalledError =>
    new ChangeStalledError(
      `The file was changed (the old one is kept at ${backup}), but the Foundry pass could not restart: ${errorText(e)} ${next}`,
      outcome,
    );

  // Planned before the stage moves: a run marked `foundry` with nothing
  // asked would go straight on to save the old answers.
  let planned: number;
  try {
    planned = (await planIntakeRun(brewFile, { io, notes })).calls;
  } catch (e) {
    // Nothing asked, the run is where it was: the same reply applied again plans the requests.
    throw stalled(e, 'Apply the same reply again to try once more.');
  }
  try {
    await reopenFoundry(file, io, coverage, changed);
  } catch (e) {
    // Requests that wait send the run back to the Foundry stage on the next check.
    throw stalled(e, planned ? 'Check replies will pick the run up from here.' : 'Apply the same reply again to try once more.');
  }
  try {
    await advanceBuild(file, io);
  } catch (e) {
    throw stalled(e, 'Check replies will pick the run up from here.');
  }
  return outcome;
}
