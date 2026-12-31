/**
 * lib/foundry-export.ts — export a homebrew file into a connected Foundry world.
 *
 * FLOW
 *   read the file → ask the world what it supports (worldInfo) → open or make
 *   each compendium (packOpen), so documents can link into it → build the
 *   documents (json-renderer/foundry, pure) → copy the entries' pictures into
 *   Foundry (foundry-pictures.ts) → write each compendium's documents in
 *   batches (packWrite) so every command finishes well inside the bridge's
 *   timeout and progress can show.
 *
 * FOLDERS
 *   The compendia go in one Compendium sidebar folder (the file's title
 *   unless the request names another), as the official modules put a book's
 *   compendia in a folder of their own. Inside each compendium the exporter
 *   sorts documents into folders (spells by level, a class's features under
 *   the class); the first batch of each compendium carries them. Only when
 *   every opened compendium says its bridge makes folders (`makesFolders`):
 *   an older bridge would leave documents pointing at folders it never made.
 *
 * LAYOUT (bridge 1.16.0)
 *   Each compendium is found by the export it belongs to (the book's source
 *   and the type's key), so its label is short ("Spells"). The book's folder
 *   sits inside Settings → Foundry export's parent folder when one is set,
 *   in the book's colour; spell levels get a gradient
 *   (engine/foundry/export-layout.ts). A deck's cards always go with the
 *   deck. Needs bridge 1.16.0 (`packLayout`).
 *
 * ONLY SOME OF IT
 *   `choose` says which documents go (lib/foundry-send.ts: the entries ticked
 *   on Send to Foundry). The whole book is built either way, so what goes is
 *   the same as in a whole send; a trial build before it says which compendia
 *   to open, as none is made for nothing.
 *
 * KEEPING WHAT'S THERE
 *   `merge` says what is written in place of each compendium's documents, and
 *   what is deleted (lib/foundry-update.ts). `buildForWorld` is the build alone,
 *   to compare with what the world has.
 *
 * VALUES TAKEN FROM FOUNDRY
 *   Every build has the edits saved from Foundry on it
 *   (engine/foundry/saved-edits.ts), put on what the prepared data made and
 *   before the pictures, which leave an icon that's set alone. When they can't be
 *   read nothing is opened or written: that would undo them in Foundry. Those the
 *   file has moved on from aren't used, and a send of their document says so.
 */
import '#lib/engine/renderer-facts.ts';
import {
  copyFoundryPictures,
  getFoundryBookFolder,
  getFoundryBridgeFeatures,
  getFoundryWorldInfo,
  getIntakeOverlay,
  getSettings,
  getItemPrices,
  getPreviewData,
  getSavedEdits,
  getSendLog,
  getPreviewSiteFiles,
  openFoundryPack,
  readFoundryPack,
  readHomebrewFile,
  writeFoundryPack,
  type BookFolder,
  type OpenedPack,
  type PackOpenOptions,
  type PackWriteResult,
} from '#lib/api/index.ts';
import type { FoundryWorldInfo } from '#lib/engine/json-renderer/foundry/index.ts';
import type { PackFolderPlacement, RefusedDocument } from '#lib/engine/foundry/types.ts';
import {
  bookColor,
  colorSpellFolders,
  sidebarFolder,
  siteImageUrl,
} from '#lib/engine/foundry/export-layout.ts';
import {
  priceDocument,
  type ItemPrice,
  type RarityPricing,
} from '#lib/engine/item-prices.ts';
import {
  applyIntakeOverlay,
  type IntakeOverlay,
} from '#lib/engine/intake/overlay.ts';
import { applyEdits, type EditOn } from '#lib/engine/foundry/apply-edits.ts';
import { asideNote, type SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import { docKey } from '#lib/engine/foundry/send-rows.ts';
import type { EntryComparison } from '#lib/foundry-compare.ts';
import { textHash } from '#lib/engine/intake/state.ts';
import { bringPictures, type PictureIo } from '#lib/foundry-pictures.ts';
import { readOfficialFeatures } from '#lib/foundry-official.ts';
import { errorText, type Obj } from '#lib/util.ts';
import { siteDataPaths } from '#lib/engine/json-renderer/api/site.ts';
import {
  brewRules,
  brewSource,
  exportableTypes,
  exportForFoundry,
  FOUNDRY_TYPES,
  picturesOf,
  usePictures,
  writeBatches,
  type ExportedDocument,
  type ExportedPack,
} from '#lib/engine/json-renderer/foundry/index.ts';

export interface ExportChoice {
  key: string;
  label: string;
  count: number;
  supported: boolean;
  /** The compendium it goes to. */
  packLabel: string;
}

/** The book's folder in a world, for the page to show and rename (bridge 1.19.0), and the book's title. */
export async function bookFolderIn(file: string, clientId: string): Promise<BookFolder & { title: string }> {
  const [brew, layout] = await Promise.all([readHomebrewFile(file), loadLayout().catch(() => null)]);
  const source = brewSource(brew);
  const title = source.full || source.json || file;
  const found = await getFoundryBookFolder(clientId, source.json, sidebarFolder(undefined, title, layout?.parentFolder ?? ''));
  return { ...found, title };
}

/** What a file can export, and where each type goes by default. */
export async function planFoundryExport(
  file: string,
  read: ExportIo['read'] = readHomebrewFile,
): Promise<{ title: string; choices: ExportChoice[] }> {
  const brew = await read(file);
  const source = brewSource(brew);
  return {
    title: source.full || source.json || file,
    // A part of another type (a deck's cards) goes with it, not on its own.
    choices: exportableTypes(brew)
      .filter((t) => !partOfAnother(t.key))
      .map((t) => ({ ...t, packLabel: t.label })),
  };
}

/** The type a writer's compendium is written with (a deck's cards: the deck). */
const partOfAnother = (key: string): string | undefined =>
  FOUNDRY_TYPES.find((w) => w.key === key)?.partOf;

/** The compendia types `packs` asks for, with each one's parts (a deck's
 * cards, under their own label) added. */
export function withParts(packs: Record<string, string>): Record<string, string> {
  const out = { ...packs };
  for (const w of FOUNDRY_TYPES)
    if (w.partOf && out[w.partOf] && !out[w.key]) out[w.key] = w.label;
  return out;
}

/**
 * The brew as an export builds from it: the file, then the DM's prices (and
 * rarity pricing), as they reach the site, then the intake's accepted
 * results. Both are applied on a copy: the read may be cached. A price list
 * that won't load leaves the file's own prices, and says so in `warnings`.
 * A saved Foundry version uses it too, so it matches what Send to Foundry
 * sends.
 *
 * The intake's results live in the app data, never in the file: their side
 * data goes in front of the file's own and their native fields onto the
 * records (docs/intake/PIPELINE.md).
 */
export async function brewAsExported(
  file: string,
  io: Pick<ExportIo, 'read' | 'prices' | 'intake'>,
): Promise<{
  brew: Record<string, unknown>;
  intakeMissing: string[];
  warnings: string[];
}> {
  const read = await io.read(file);
  const warnings: string[] = [];
  const prices = await io.prices?.().catch(() => {
    warnings.push(
      "Lists > Prices couldn't be read, so the file's own prices were used.",
    );
    return null;
  });
  const priced = prices ? structuredClone(read) : read;
  if (prices) priceDocument(priced, prices.rows, prices.rarity);
  const overlay = await io.intake?.(file);
  if (!overlay) return { brew: priced, intakeMissing: [], warnings };
  const { brew, report } = applyIntakeOverlay(priced, overlay);
  return { brew, intakeMissing: report.missing, warnings };
}

export interface ExportProgress {
  step: string;
  done: number;
  total: number;
}

export interface PackOutcome {
  key: string;
  label: string;
  packLabel: string;
  existed: boolean;
  cleared: number;
  documents: number;
  written: number;
  replaced: number;
  failed: RefusedDocument[];
  /** Documents `merge` took out that Foundry kept. */
  notRemoved?: { name: string; error: string }[];
  /** What the exporter couldn't carry over, per document. */
  notes: { name: string; notes: string[] }[];
  /** Where the compendium sits in the Compendium sidebar (bridge 1.15.0). */
  folder?: PackFolderPlacement;
  /** How many folders inside the compendium its documents were sorted into. */
  folders: number;
  /** Foundry must reload to show it as the export asks (a book's table of contents). */
  reload?: boolean;
}

/** What a send would write over: it wrote nothing, and needs a yes first (lib/foundry-keep.ts). */
export interface SendAsks {
  /**
   * `no-copy`: no copy was kept of what went there, so nothing says what was
   * edited since. `old-module`: the world's module can't hand its documents
   * over. `changed`: they aren't as they were when the question was asked; with
   * "Empty first" they have to be counted again.
   */
  why: 'no-copy' | 'old-module' | 'changed';
  /** Each document; `row` and `entry`: whose it is, none for one that goes along with many. */
  documents: { name: string; row?: string; entry?: string }[];
  /** With `changed`: how it stands now. */
  comparison?: EntryComparison;
  /** What a yes is for: `stampOf` each, by `docKey` (`TickedSend.asked`). Not with `old-module`, which can't say. */
  stamps?: Record<string, string>;
  /** It was answered, and there is more by now. */
  again?: true;
}

/** An entry a send left as it is in Foundry. `row`: where to do something about it. */
export interface LeftEntry {
  row?: string;
  name: string;
  why: string;
}

export interface ExportOutcome {
  file: string;
  packs: PackOutcome[];
  /** Entries the exporter couldn't build at all. */
  failed: { key: string; name: string; error: string }[];
  /** Accepted intake results whose record the file no longer has. */
  intakeMissing?: string[];
  /** The Manual Steps journal was written. */
  manualSteps?: true;
  /** Nothing was written: this has to be answered first. */
  asks?: SendAsks;
  /** Entries something was changed of in the file and in Foundry: Foundry's was kept. No row for the Manual Steps journal; the Spell Lists journal has that of an entry it goes with. */
  both?: { row?: string; name: string }[];
  /** Entries that were changed in Foundry alone, which stays. */
  kept?: { row?: string; name: string }[];
  /** What a send that keeps edits left alone, though it was to go. */
  left?: LeftEntry[];
  /** What the export went on without (prices, site data, settings,
   * pictures), one line each. None on a normal export. */
  warnings: string[];
  elapsedMs: number;
}

/** An entry's notes on what Foundry can't do for it. */
export interface ManualSteps {
  name: string;
  notes: string[];
}

export interface ExportRequest {
  file: string;
  clientId: string;
  /** Brew key → compendium label, for each type to export. */
  packs: Record<string, string>;
  /** Empty each compendium before writing to it, once its documents are built. */
  clear: boolean;
  /** The Compendium sidebar folder the compendia go in: a name, or names
   * outermost first. Default: the file's title; null or '' for none. */
  folder?: string | string[] | null;
  /** What to call the book's own folder, in place of its title; one it already has is renamed (bridge 1.19.0). */
  folderName?: string;
  /** A creature's spells and gear: links to the world's compendia (the
   * default, copying only what they lack), or copies on every creature. */
  references?: 'links' | 'copies';
  /** Links may also land on the world's own items and actors (after its
   * compendia's, then imports before actors). Default: compendia only. */
  worldTargets?: boolean;
  /** What a person does by hand, by entry: written as a journal of its own, "Manual Steps", in the same folder. */
  manualSteps?: ManualSteps[];
  /** The documents that go, by `docKey`; unset: all of them. Asked of a trial
   * build, to know which compendia to open, then of the one that is written.
   * A compendium it needs that `packs` doesn't name gets its usual label. */
  choose?: (packs: ExportedPack[]) => ReadonlySet<string>;
  /** Compendia an earlier send made, by type key: where links to what isn't
   * opened now point. */
  knownPacks?: Record<string, string>;
  /** What becomes of a Manual Steps journal that's there already: like `merge`, for that one. `manualSteps` alone writes over it. */
  mergeSteps?: { openPack: ExportIo['openPack']; merge: NonNullable<ExportRequest['merge']> };
  /** What to write in place of a compendium's documents, their pictures set.
   * Asked just before each is written. Not with `clear`. */
  merge?: (p: { key: string; pack: string; documents: ExportedDocument[]; folders: PackFolder[] }) => Promise<MergedPack | undefined>;
  /** With `merge`: these are written as they're built, by `docKey`, and it isn't asked about them. */
  whole?: ReadonlySet<string>;
  /** Compendia nothing may go to that `merge` is asked about too: a document
   * of theirs has left the file. Written first. */
  leaving?: { key: string; pack: string }[];
  /** After each compendium is written, that of the Manual Steps journal too. */
  onWritten?: (w: WrittenPack) => Promise<void>;
  onProgress?: (p: ExportProgress) => void;
}

/** What `merge` makes of a compendium's documents. */
export interface MergedPack {
  write: Obj[];
  /** Ids of documents to delete. */
  remove: string[];
  /** The file's version of each document, with Foundry's part ids: what to keep as `sent`. */
  sent: Record<string, Obj>;
  /** What to keep as `stored`; `now`: what Foundry has after writing, null for one it hasn't. */
  stored: (id: string, now: Obj | null) => Obj;
  /** When each document last went before this (`lastWent`): its copy says so when this leaves it as it was. */
  went: Record<string, string>;
  /** `idsSince` of each. */
  since: Record<string, string>;
  /** Kept out of the world by choice; `declined` are those it never had. */
  absent: string[];
  declined: string[];
  /** Ids of documents that left the file and whose copies go. One that stays in Foundry keeps a copy that counts: only that tells later whether it was edited. */
  left: string[];
  /** Not in the file any more, and still in Foundry: the entry's line keeps them. */
  stays: string[];
  /** Not written, as they changed in Foundry meanwhile. */
  skipped: RefusedDocument[];
  /** Foundry's documents as they were just before, which tell a refused one from one it took. */
  before: Record<string, Obj>;
  /** The folders its new documents need. One of Foundry's isn't sent: that would undo a GM's name for it. */
  folders: PackFolder[];
  /** Asked just before each batch: which of its documents, and of those to delete, are still as `before` has them. The others it takes out of all this, into `skipped`. */
  still: (ids: string[]) => Promise<ReadonlySet<string>>;
  /** After each batch: what was written, what was deleted, and those it refused. */
  landed: (written: string[], removed: string[], refused: RefusedDocument[]) => Promise<void>;
  /** What Foundry had of each right after its batch, filled in by `landed`; null: none. One that couldn't be read back isn't here. */
  now: ReadonlyMap<string, Obj | null>;
}

/** What one compendium was asked to take, and what it refused. */
export interface WrittenPack {
  key: string;
  /** Its collection id. */
  pack: string;
  /** It was emptied first. */
  emptied: boolean;
  /** `data`: as it was written, its picture set. */
  documents: { id: string; name: string; data: ExportedDocument['data'] }[];
  /** Ask `isRefused`. */
  refused: RefusedDocument[];
  /** What was written in place of `documents`. */
  merged?: MergedPack;
  /** Ids of those it was to delete and didn't. */
  notRemoved?: string[];
}

/** By name where the bridge gives no id: then of two documents of one name, both count. */
export const isRefused = (refused: readonly RefusedDocument[], doc: { id: string; name: string }): boolean =>
  refused.some((r) => (r.id ? r.id === doc.id : r.name === doc.name));

/** What an export reads and writes through; lib/api by default, a fake in tests. */
export interface ExportIo {
  read: (file: string) => Promise<Record<string, unknown>>;
  /** The site data files the file's copies name a base in (and its
   * embeds and templates need), and whether that's all of them. None:
   * copies of site records fail. */
  siteFiles?: (
    brew: Record<string, unknown>,
  ) => Promise<{ files: unknown[]; complete: boolean }>;
  /** Settings → Foundry export, and where site images are served from.
   * None: no parent folder, no colours, no site images. Throws when the
   * settings can't be read. */
  layout?: () => Promise<ExportLayout>;
  worldInfo: (
    clientId: string,
    options?: { worldDocuments?: boolean },
  ) => Promise<FoundryWorldInfo>;
  /** Lists > Prices, applied to the file before it's built, as a deploy
   * applies them for the site. None: the file's own prices. */
  prices?: () => Promise<{ rows: ItemPrice[]; rarity?: RarityPricing }>;
  /** The LLM intake's accepted results for the file (app data,
   * `content/intake/<brew>/overlay.json`), applied to the copy after the
   * prices. None: the file as it is. */
  intake?: (file: string) => Promise<IntakeOverlay | null>;
  /** The values taken from Foundry that go on what's built. Throws when they
   * can't be read. None: there are none. */
  edits?: (file: string) => Promise<SavedEdit[]>;
  /** Whether the book's copies of official features are asked for
   * (`SendLog.copyOfficial`). None: they aren't. */
  copyOfficial?: (file: string) => Promise<boolean>;
  openPack: (
    clientId: string,
    label: string,
    documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable',
    clear: boolean,
    folder?: string[],
    options?: PackOpenOptions,
  ) => Promise<OpenedPack>;
  writePack: (
    clientId: string,
    pack: string,
    documents: Record<string, unknown>[],
    folders?: Record<string, unknown>[],
    remove?: string[],
  ) => Promise<PackWriteResult>;
  /** Reads documents back from a compendium (bridge 1.20.0; fails with an
   * older one). None: a send keeps no copy of what Foundry stored. */
  readPack?: typeof readFoundryPack;
  /** Copies the entries' pictures into Foundry. None: items keep the default
   * icon, and biographies have only their text. */
  pictures?: PictureIo;
}

/** Settings → Foundry export, read for an export. */
export interface ExportLayout {
  /** The folder every book's folder goes in; '' for none. */
  parentFolder: string;
  /** Colour the book's folder and the spell levels. */
  colors: boolean;
  /** A site image's URL (a deck's card faces); none without a public site. */
  siteImage?: (path: string) => string | undefined;
}

export { sidebarFolder };

/** Settings → Foundry export and the site's image address. */
async function loadLayout(): Promise<ExportLayout> {
  const s = await getSettings();
  return {
    parentFolder: s.app.foundryParentFolder ?? '',
    colors: s.app.foundryFolderColors ?? true,
    siteImage: siteImageUrl(s.app.toolsUrl ?? '', s.repos?.siteImages),
  };
}

/** The site files `brew` needs (siteDataPaths), through the preview's
 * cached reads, and whether it got every one. Offline or with no site
 * checkout, none. A brew that needs none is complete with none. */
export async function loadSiteFilesChecked(
  brew: Record<string, unknown>,
): Promise<{ files: unknown[]; complete: boolean }> {
  try {
    const { indexes = {} } = await getPreviewData();
    const paths = siteDataPaths(brew, (p) => indexes[p], { castSpells: true });
    if (!paths.length) return { files: [], complete: true };
    const got = await getPreviewSiteFiles(paths);
    const files = paths.map((p) => got[p]).filter((f) => !!f);
    return { files, complete: files.length === paths.length };
  } catch {
    // Without the indexes, ask what the brew needs without them.
    try {
      const needs = siteDataPaths(brew, () => undefined, { castSpells: true });
      return { files: [], complete: !needs.length };
    } catch {
      return { files: [], complete: true };
    }
  }
}

/** The default io, through lib/api; lib/foundry-module-export.ts reuses it. */
export const apiIo: ExportIo = {
  read: readHomebrewFile,
  siteFiles: loadSiteFilesChecked,
  layout: loadLayout,
  prices: getItemPrices,
  // Looked up when called, so a test's partial mock of lib/api needn't name it.
  intake: (file) => getIntakeOverlay(file),
  edits: (file) => getSavedEdits(file),
  copyOfficial: async (file) => !!(await getSendLog(file)).copyOfficial,
  worldInfo: getFoundryWorldInfo,
  openPack: openFoundryPack,
  writePack: writeFoundryPack,
  // Looked up when called, like `intake`; `bringPictures`' two as well.
  readPack: (...ask) => readFoundryPack(...ask),
  pictures: {
    bridgeFeatures: (clientId) => getFoundryBridgeFeatures(clientId),
    copyPictures: (clientId, pictures) =>
      copyFoundryPictures(clientId, pictures),
  },
};

/**
 * `io` that reads the file, the app and what the world supports once, so what's
 * written is built from what was compared. Once for each thing asked: the site
 * files of the prepared file aren't those of the file as it was read.
 */
export function readOnce(io: ExportIo): ExportIo {
  const once = <A extends unknown[], R>(
    read: ((...ask: A) => R) | undefined,
  ) => {
    const got = new Map<string, R>();
    return (
      read &&
      ((...ask: A): R => {
        const asked = JSON.stringify(ask);
        if (!got.has(asked)) got.set(asked, read(...ask));
        return got.get(asked)!;
      })
    );
  };
  return {
    ...io,
    read: once(io.read)!,
    worldInfo: once(io.worldInfo)!,
    siteFiles: once(io.siteFiles),
    layout: once(io.layout),
    prices: once(io.prices),
    intake: once(io.intake),
    edits: once(io.edits),
    copyOfficial: once(io.copyOfficial),
  };
}

/** The type key of the journal's compendium. */
export const STEPS_KEY = 'manual-steps';

/** What the journal's name starts with, and its compendium's name. */
export const MANUAL_STEPS = 'Manual Steps';

/** The first few names, and how many more there are. */
const listed = (names: string[], most = 3): string =>
  names.slice(0, most).join(', ') + (names.length > most ? ` and ${names.length - most} more` : '');

const escaped = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The Manual Steps journal: one page, a heading and a list for each entry. The same ids each time, so a resend replaces it. Each file of a book has its own. */
export function manualStepsJournal(steps: ManualSteps[], source: string, file: string): Record<string, unknown> {
  const own = `${source}|${file}|manual-steps`;
  // "Author; Title.json" is how homebrew files are named.
  const title = file.replace(/\.json$/i, '').replace(/^[^;]*; /, '');
  const content = steps
    .map((s) => `<h3>${escaped(s.name)}</h3><ul>${s.notes.map((n) => `<li>${escaped(n)}</li>`).join('')}</ul>`)
    .join('');
  return {
    _id: textHash(own),
    name: `${MANUAL_STEPS}: ${title}`,
    pages: [
      {
        _id: textHash(`${own}|page`),
        name: MANUAL_STEPS,
        type: 'text',
        text: { format: 1, content: `<p>Foundry can't automate these. Delete this journal when you don't need it.</p>${content}` },
      },
    ],
  };
}

/** Compendium ids for a build that isn't sent: without one, a link in the text is only its name. */
export const TRIAL_PACKS: Readonly<Record<string, string>> = Object.fromEntries(
  FOUNDRY_TYPES.map((w) => [w.key, `pending.${w.key}`]),
);

const keyOf = (pack: ExportedPack, d: ExportedDocument): string => docKey(pack.key, d.data._id);

export type PackFolder = NonNullable<ExportedPack['folders']>[number];

/** The folders these documents are in, and the folders those are in, up to one that's `there`. */
export function foldersInUse(folders: PackFolder[], documents: { data: Obj }[], there: ReadonlySet<unknown> = new Set()): PackFolder[] {
  const byId = new Map(folders.map((f) => [f._id, f]));
  const used = new Set<string>();
  for (const d of documents)
    for (let f = byId.get(String(d.data.folder ?? '')); f && !used.has(f._id) && !there.has(f._id); f = byId.get(f.folder ?? ''))
      used.add(f._id);
  return folders.filter((f) => used.has(f._id));
}

/** What every build needs, read from the app and the world, and the build itself. */
async function readyToBuild(
  req: Pick<ExportRequest, 'file' | 'clientId' | 'references' | 'worldTargets'>,
  io: ExportIo,
  progress: (step: string) => void,
) {
  progress('Reading the file');
  const [{ brew, intakeMissing, warnings }, edits] = await Promise.all([
    brewAsExported(req.file, io),
    io.edits?.(req.file) ?? [],
  ]);
  progress('Loading the official records it copies');
  const site = await io.siteFiles?.(brew);
  const siteFiles = site?.files ?? [];
  // Copies of official records then fail one by one; this gives the reason once.
  if (site && !site.complete)
    warnings.push(
      "Some of the official site data couldn't be read, so entries that copy an official record may have failed.",
    );
  progress('Asking the world what it supports');
  const world = await io.worldInfo(req.clientId, {
    worldDocuments: req.worldTargets ?? false,
  });
  const copyOfficial = (await io.copyOfficial?.(req.file)) ?? false;
  const officialFeatures = io.readPack
    ? await readOfficialFeatures(brew, req.clientId, world, io.readPack).catch((e) => {
        warnings.push(
          `Couldn't read this world's official classes, so the official features this book's classes list are ${copyOfficial ? 'copied' : 'left out'}. (${errorText(e)})`,
        );
        return [];
      })
    : [];
  const source = brewSource(brew);
  const layout: ExportLayout = (await io.layout?.().catch(() => {
    warnings.push(
      "Settings → Foundry export couldn't be read, so the defaults were used: no parent folder, colours on, no site images.",
    );
    return { parentFolder: '', colors: true };
  })) ?? {
    parentFolder: '',
    colors: false,
  };
  const build = (packs: Record<string, string>, opts: Parameters<typeof exportForFoundry>[2]) => {
    const built = exportForFoundry(
      brew,
      {
        source,
        rules: brewRules(brew),
        world: { ...world, ...(officialFeatures.length && { officialFeatures }) },
        references: req.references ?? 'links',
        ...(copyOfficial && { copyOfficial }),
        ...(layout.siteImage && { img: { site: layout.siteImage } }),
        packs,
      },
      { siteFiles, ...opts },
    );
    return { ...built, ...applyEdits(built.packs, edits, packs), plain: built.packs };
  };
  return { brew, source, layout, intakeMissing, warnings, build };
}

/** A build that isn't written. */
interface WorldBuild {
  packs: ExportedPack[];
  /** Each document as the exporter made it, with no edit or picture, by `docKey`. */
  unedited: Map<string, Obj>;
  /** The edits that changed nothing: what they were of isn't there any more. */
  aside: SavedEdit[];
  /** The others. */
  on: EditOn[];
  warnings: string[];
}

/**
 * The documents an export would write, with no compendium opened or made and no
 * picture copied. `packs`: where the world has each type, or an id to stand in
 * for one it hasn't.
 */
export async function buildForWorld(
  req: Pick<ExportRequest, 'file' | 'clientId' | 'packs' | 'choose' | 'references' | 'worldTargets'>,
  io: ExportIo = apiIo,
): Promise<WorldBuild> {
  const { warnings, build } = await readyToBuild(req, io, () => undefined);
  const { packs: built, plain, aside, on } = build(req.packs, {});
  const going = req.choose?.(built);
  const only = (all: ExportedPack[]) =>
    going ? all.map((p) => ({ ...p, documents: p.documents.filter((d) => going.has(keyOf(p, d))) })) : all;
  const packs = only(built);
  // The pictures are set on the documents themselves.
  const unedited = new Map(only(plain).flatMap((p) => p.documents.map((d) => [keyOf(p, d), structuredClone(d.data) as Obj] as const)));
  if (io.pictures) {
    const documents = packs.flatMap((p) => p.documents);
    usePictures(documents, new Set(documents.flatMap((d) => picturesOf(d).map((p) => p.path))));
  }
  return { packs, unedited, aside, on, warnings };
}

/** Two writes to one compendium. */
const joined = (a: PackOutcome, b: PackOutcome): PackOutcome => ({
  ...a,
  documents: a.documents + b.documents,
  written: a.written + b.written,
  replaced: a.replaced + b.replaced,
  folders: a.folders + b.folders,
  failed: [...a.failed, ...b.failed],
  notes: [...a.notes, ...b.notes],
  ...((a.notRemoved || b.notRemoved) && { notRemoved: [...(a.notRemoved ?? []), ...(b.notRemoved ?? [])] }),
  ...((a.reload || b.reload) && { reload: true }),
});

export async function runFoundryExport(
  req: ExportRequest,
  io: ExportIo = apiIo,
): Promise<ExportOutcome> {
  const started = performance.now();
  const progress = (step: string, done = 0, total = 0) =>
    req.onProgress?.({ step, done, total });
  const { brew, source, layout, intakeMissing, warnings, build } = await readyToBuild(req, io, progress);
  const folder = sidebarFolder(
    req.folder,
    req.folderName?.trim() || source.full || source.json || req.file,
    layout.parentFolder,
  );
  const renameFolder = req.folder === undefined && !!req.folderName?.trim();
  // Open (or make) each compendium first: documents that link to each other
  // need the compendium's id to build their links.
  const opened = new Map<string, OpenedPack>();
  // Opens a type's compendium again, emptied, when its documents are ready.
  const emptied = new Map<string, () => Promise<OpenedPack>>();
  const wanted = withParts(req.packs);
  const { choose } = req;
  let needed: Set<string> | null = null;
  if (choose) {
    progress('Working out what goes');
    const trial = build(TRIAL_PACKS, { folders: false }).packs;
    const going = choose(trial);
    needed = new Set(trial.filter((p) => p.documents.some((d) => going.has(keyOf(p, d)))).map((p) => p.key));
  }
  for (const t of exportableTypes(brew)) {
    if (needed && !needed.has(t.key)) continue;
    const packLabel = wanted[t.key]?.trim() || (needed ? t.label : '');
    const writer = FOUNDRY_TYPES.find((w) => w.key === t.key);
    if (!t.supported || !packLabel || !writer) continue;
    progress(`Opening ${packLabel}`);
    const open = (clear: boolean) =>
      io.openPack(
        req.clientId,
        packLabel,
        writer.documentName,
        clear,
        folder,
        {
          source: source.json,
          key: t.key,
          ...(writer.pack?.flags && { flags: writer.pack.flags }),
          ...(layout.colors &&
            source.json && { color: bookColor(source.json) }),
          ...(renameFolder && { renameFolder }),
        },
      );
    const pack = await open(false);
    opened.set(t.key, pack);
    if (req.clear && pack.existed) emptied.set(t.key, () => open(true));
  }
  // Folders inside the compendia only when the bridge makes them.
  const makesFolders =
    opened.size > 0 && [...opened.values()].every((p) => p.makesFolders);
  progress('Building documents');
  const built = build(
    {
      ...req.knownPacks,
      ...Object.fromEntries([...opened].map(([key, pack]) => [key, pack.pack])),
    },
    { ...(!choose && { types: [...opened.keys()] }), folders: makesFolders },
  );
  // After the spell levels are coloured, so each keeps the colour it has in a whole send.
  const colored = built.packs.map((p) =>
    p.key === 'spell' && layout.colors ? { ...p, folders: colorSpellFolders(p.folders ?? []) } : p,
  );
  const going = choose?.(colored);
  const sending = going
    ? colored.map((p) => {
        const documents = p.documents.filter((d) => going.has(keyOf(p, d)));
        return { ...p, documents, folders: foldersInUse(p.folders ?? [], documents) };
      })
    : colored;

  // Before the documents are written: they name the copies.
  if (io.pictures) {
    const warning = await bringPictures(
      sending.flatMap((p) => p.documents),
      req.clientId,
      io.pictures,
      (done, total) => progress('Copying pictures', done, total),
    );
    if (warning) warnings.push(warning);
  }

  const written = new Set(sending.flatMap((p) => (opened.has(p.key) ? p.documents.map((d) => keyOf(p, d)) : [])));
  const unused = asideNote(built.aside.filter((e) => written.has(e.doc)), [...built.aside, ...built.on.map((o) => o.edit)]);
  if (unused) warnings.push(unused);

  // Brought along by what was sent (a feature's items, a deck whose card the
  // text names), but of a type that isn't part of this send.
  for (const p of sending)
    if (!opened.has(p.key) && p.documents.length)
      warnings.push(
        `${p.label} aren't part of this send, so what it needs of them didn't go: ${listed(p.documents.map((d) => d.name))}.`,
      );

  const total = sending.reduce(
    (n, p) => n + (opened.has(p.key) ? p.documents.length : 0),
    0,
  );
  let done = 0;
  const packs: PackOutcome[] = [];
  let unnoted = false;
  const leaving = (req.leaving ?? []).filter((l) => !opened.has(l.key)).map(({ key, pack }) => {
    const { label, documentName } = FOUNDRY_TYPES.find((w) => w.key === key)!;
    return { merge: req.merge, exported: { key, label, documentName, documents: [] } as ExportedPack, pack: { pack, label, existed: true, cleared: 0 } as OpenedPack };
  });
  const asBuilt = async () => undefined;
  const writing = sending.flatMap((exported): { exported: ExportedPack; pack: OpenedPack; merge?: ExportRequest['merge'] }[] => {
    const pack = opened.get(exported.key);
    if (!pack) return [];
    const { whole } = req;
    if (!req.merge || !whole) return [{ exported, pack }];
    const part = (isWhole: boolean): ExportedPack => {
      const documents = exported.documents.filter((d) => whole.has(keyOf(exported, d)) === isWhole);
      return { ...exported, documents, folders: foldersInUse(exported.folders ?? [], documents) };
    };
    return [
      { exported: part(true), pack, merge: asBuilt },
      { exported: part(false), pack },
    ].filter((p) => p.exported.documents.length);
  });
  const writeInto = async (exported: ExportedPack, pack: OpenedPack, merge = req.merge): Promise<PackOutcome> => {
    // Not when nothing could be built: that would only lose what's there.
    const cleared = exported.documents.length
      ? ((await emptied.get(exported.key)?.())?.cleared ?? 0)
      : 0;
    // The compendium's folders go with its first batch, before any document in them.
    let folders = exported.folders ?? [];
    const merged = await merge?.({ key: exported.key, pack: pack.pack, documents: exported.documents, folders });
    if (merged) ({ folders } = merged);
    const documents = merged ? merged.write.map((data) => ({ name: String(data.name), data, notes: [] }) as unknown as ExportedDocument) : exported.documents;
    const outcome: PackOutcome = {
      key: exported.key,
      label: exported.label,
      packLabel: pack.label,
      existed: pack.existed,
      cleared,
      documents: documents.length,
      written: 0,
      replaced: 0,
      failed: [],
      notes: exported.documents
        .filter((d) => d.notes.length)
        .map((d) => ({ name: d.name, notes: d.notes })),
      ...(pack.folder ? { folder: pack.folder } : {}),
      folders: folders.length,
      ...(pack.reload ? { reload: true } : {}),
    };
    const remove = [...(merged?.remove ?? [])];
    const batches = writeBatches(documents);
    if (remove.length && !batches.length) batches.push([]);
    const notRemoved: NonNullable<PackWriteResult['notRemoved']> = [];
    for (const [i, all] of batches.entries()) {
      progress(
        `Writing ${exported.label.toLowerCase()} into ${pack.label}`,
        done,
        total,
      );
      let batch = all;
      // Last, when what replaces them is there.
      let removing = i === batches.length - 1 ? remove : [];
      if (merged) {
        const still = await merged.still([...batch.map((d) => d.data._id), ...removing]);
        batch = batch.filter((d) => still.has(d.data._id));
        removing = removing.filter((id) => still.has(id));
        if (!batch.length && !removing.length) continue;
      }
      const result = await io.writePack(
        req.clientId,
        pack.pack,
        batch.map((d) => d.data),
        folders.length
          ? (folders as unknown as Record<string, unknown>[])
          : undefined,
        removing.length ? removing : undefined,
      );
      folders = [];
      outcome.written += result.written;
      outcome.replaced += result.replaced;
      outcome.failed.push(...result.failed);
      notRemoved.push(...(result.notRemoved ?? []));
      done += batch.length;
      const stayed = new Set(result.notRemoved?.map((n) => n.id));
      await merged?.landed(batch.map((d) => d.data._id), removing.filter((id) => !stayed.has(id)), result.failed);
    }
    if (merged) outcome.failed.unshift(...merged.skipped);
    if (notRemoved.length) outcome.notRemoved = notRemoved.map(({ name, error }) => ({ name, error }));
    await req
      .onWritten?.({
        key: exported.key,
        pack: pack.pack,
        emptied: exported.documents.length > 0 && emptied.has(exported.key),
        // An edit can be of its name, and an older bridge tells of one it refused by that.
        documents: exported.documents.map((d) => ({ id: d.data._id, name: String(d.data.name ?? d.name), data: d.data })),
        refused: outcome.failed,
        ...(merged && { merged, notRemoved: notRemoved.map((n) => n.id) }),
      })
      .catch(() => (unnoted = true));
    return outcome;
  };
  for (const { exported, pack, merge } of [...leaving, ...writing]) {
    const outcome = await writeInto(exported, pack, merge);
    const first = packs.findIndex((p) => p.key === outcome.key);
    if (first < 0) packs.push(outcome);
    else packs[first] = joined(packs[first], outcome);
  }
  if (unnoted) warnings.push("What was sent couldn't be noted, so the app may still say it wasn't.");
  let manualSteps = false;
  if (req.manualSteps?.length)
    try {
      progress(`Writing ${MANUAL_STEPS}`, done, total);
      const { openPack = io.openPack, merge } = req.mergeSteps ?? {};
      const pack = await openPack(req.clientId, MANUAL_STEPS, 'JournalEntry', false, folder, {
        source: source.json,
        key: STEPS_KEY,
        ...(layout.colors && source.json && { color: bookColor(source.json) }),
        ...(renameFolder && { renameFolder }),
      });
      const journal = manualStepsJournal(req.manualSteps, source.json, req.file);
      const document = { name: journal.name, data: journal, notes: [] } as unknown as ExportedDocument;
      const exported = { key: STEPS_KEY, label: MANUAL_STEPS, documentName: 'JournalEntry', documents: [document] } as unknown as ExportedPack;
      // `merge` of the rest knows nothing of it.
      const { failed } = await writeInto(exported, pack, merge ?? (async () => undefined));
      for (const f of failed) warnings.push(`The ${MANUAL_STEPS} journal couldn't be written; the notes are on the Send to Foundry page. ${f.error}`);
      manualSteps = !failed.length;
    } catch {
      warnings.push(`The ${MANUAL_STEPS} journal couldn't be written; the notes are on the Send to Foundry page.`);
    }
  progress('Done', done, total);
  return {
    file: req.file,
    packs,
    failed: built.failed,
    ...(intakeMissing.length && { intakeMissing }),
    ...(manualSteps && { manualSteps }),
    warnings,
    elapsedMs: Math.round(performance.now() - started),
  };
}
