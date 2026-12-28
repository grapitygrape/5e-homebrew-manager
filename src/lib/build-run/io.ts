/**
 * lib/build-run/io.ts — what a build reads and writes through (`BuildIo`):
 * lib/api in the app (`apiBuildIo`), a fake in tests. With the forms the
 * run's kept input takes in memory and as a file.
 */
import {
  askAgent,
  createHomebrewFile,
  getAgentOptions,
  getBuildResults,
  getBuildSource,
  getGuide,
  getIntakeAgent,
  getIntakeCallPrompt,
  getPreviewSiteFiles,
  getSavedEdits,
  getSchemaMap,
  getSettings,
  listBuilds,
  listHomebrewFiles,
  saveBuildResult,
  saveBuildSource,
  saveChangeBackup,
  saveFoundrySnapshot,
  saveHomebrewFile,
  savePastedIntakeReply,
  setAsideIntake,
  setIntakeAgent,
  stopAgentRun,
} from '#lib/api/index.ts';
import type { AgentAnswer, AgentChoice, AgentSettingOption } from '#lib/agent-answer.ts';
import type {
  BuildConverted,
  BuildListing,
  BuildResult,
  BuildSourceStored,
  PdfStored,
  UsedIds,
} from '#lib/engine/build/index.ts';
import { readSiteSources } from '#lib/engine/audit/site-sources.ts';
import { snapshotFiles } from '#lib/engine/build/snapshot.ts';
import { refNamesFromSite, type ConverterData, type RefNames, type WordsOf } from '#lib/engine/convert/index.ts';
import type { Bookmark } from '#lib/engine/markdown/index.ts';
import type { Obj } from '#lib/util.ts';
import { apiIntakeIo, type IntakeIo } from '../intake-run.ts';
import { nowIso } from './run-state.ts';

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
  /** The source ids in use: each homebrew file's, and the official books'. */
  sourceIds?(): Promise<UsedIds>;
  /** A request's file as written, and keeping an answer to one. */
  prompt?(file: string, call: string): Promise<string | null>;
  keepReply?(file: string, call: string, text: string): Promise<unknown>;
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
  /** Move a brew's run folder out of the way (a removed run, or one an earlier brew of this name left behind); returns where, or null when there was none. */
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
  /** The creator pressed Stop: a step that asks the agent starts no more requests. */
  stopped?(): boolean;
  /** The model and thinking settings the saved agent offers. */
  agentOptions?(): Promise<AgentSettingOption[]>;
}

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

/** What the snapshot's manifest says made it: the app and its version. */
const exporterName = (): string =>
  `5e Homebrew Manager ${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''}`.trim();

export const apiBuildIo: BuildIo = {
  ...apiIntakeIo,
  list: async () => (await listHomebrewFiles()).homebrew.files.map((f) => f.file),
  sourceIds: async () => {
    const [{ homebrew }, schemas] = await Promise.all([listHomebrewFiles(), getSchemaMap()]);
    return new Map([
      ...homebrew.files.flatMap((f) => f.sources.map((s): [string, string] => [s.json.toLowerCase(), f.file])),
      ...[...readSiteSources(schemas).official].map((id): [string, string] => [id, '']),
    ]);
  },
  prompt: (file, call) => getIntakeCallPrompt(file, call),
  keepReply: (file, call, text) => savePastedIntakeReply(file, call, text),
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
    // The brew as Send to Foundry builds from it: prices, then the intake overlay, and the edits saved from Foundry on that.
    // Imported here, not at the top: foundry-export builds its default io from lib/api when loaded.
    const { apiIo, brewAsExported, loadSiteFilesChecked } = await import('../foundry-export.ts');
    const [{ brew }, edits] = await Promise.all([brewAsExported(file, apiIo), getSavedEdits(file)]);
    const { files: siteFiles, complete } = await loadSiteFilesChecked(brew);
    await saveFoundrySnapshot(
      file,
      snapshotFiles(brew, null, { siteFiles, siteDataMissing: !complete, at: nowIso(), exporter: exporterName(), edits }),
    );
  },
};
