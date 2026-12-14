/**
 * lib/foundry-export.ts — export a homebrew file into a connected Foundry world.
 *
 * FLOW
 *   read the file → ask the world what it supports (worldInfo) → open or make
 *   each compendium (packOpen), so documents can link into it → build the
 *   documents (json-renderer/foundry, pure) → write each compendium's documents in
 *   batches (packWrite) so every command finishes well inside the bridge's
 *   timeout and progress can show.
 *
 * The conversion is entirely in json-renderer/foundry (synced from 5etools-rebuild); the bridge module only writes
 * what it's handed. Runs the same in the desktop webview and the web app: it
 * only uses lib/api calls.
 */
import {
  getFoundryWorldInfo,
  getItemPrices,
  getPreviewData,
  getPreviewSiteFiles,
  openFoundryPack,
  readHomebrewFile,
  writeFoundryPack,
  type OpenedPack,
  type PackWriteResult,
} from '#lib/api/index.ts';
import type { FoundryWorldInfo } from '#lib/engine/json-renderer/foundry/index.ts';
import {
  priceDocument,
  type ItemPrice,
  type RarityPricing,
} from '#lib/engine/item-prices.ts';
import { siteDataPaths } from '#lib/engine/json-renderer/api/site.ts';
import {
  brewRules,
  brewSource,
  defaultPackLabel,
  exportableTypes,
  exportForFoundry,
  FOUNDRY_TYPES,
  writeBatches,
} from '#lib/engine/json-renderer/foundry/index.ts';

export interface ExportChoice {
  key: string;
  label: string;
  count: number;
  supported: boolean;
  /** The compendium it goes to. */
  packLabel: string;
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
    choices: exportableTypes(brew).map((t) => ({
      ...t,
      packLabel: defaultPackLabel(source, t.label),
    })),
  };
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
  failed: { name: string; error: string }[];
  /** What the exporter couldn't carry over, per document. */
  notes: { name: string; notes: string[] }[];
}

export interface ExportOutcome {
  file: string;
  packs: PackOutcome[];
  /** Entries the exporter couldn't build at all. */
  failed: { key: string; name: string; error: string }[];
  elapsedMs: number;
}

export interface ExportRequest {
  file: string;
  clientId: string;
  /** Brew key → compendium label, for each type to export. */
  packs: Record<string, string>;
  /** Empty each compendium before writing. */
  clear: boolean;
  /** A creature's spells and gear: links to the world's compendia (the
   * default, copying only what they lack), or copies on every creature. */
  references?: 'links' | 'copies';
  onProgress?: (p: ExportProgress) => void;
}

/** What an export reads and writes through; lib/api by default, a fake in tests. */
export interface ExportIo {
  read: (file: string) => Promise<Record<string, unknown>>;
  /** The site data files the file's copies name a base in (and its
   * embeds and templates need). None: copies of site records fail. */
  siteFiles?: (brew: Record<string, unknown>) => Promise<unknown[]>;
  worldInfo: (clientId: string) => Promise<FoundryWorldInfo>;
  /** Lists > Prices, applied to the file before it's built, as a deploy
   * applies them for the site. None: the file's own prices. */
  prices?: () => Promise<{ rows: ItemPrice[]; rarity?: RarityPricing }>;
  openPack: (
    clientId: string,
    label: string,
    documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable',
    clear: boolean,
  ) => Promise<OpenedPack>;
  writePack: (
    clientId: string,
    pack: string,
    documents: Record<string, unknown>[],
  ) => Promise<PackWriteResult>;
}

/** The site files `brew` needs (siteDataPaths), through the preview's
 * cached reads. Offline or with no site checkout, none. */
async function loadSiteFiles(
  brew: Record<string, unknown>,
): Promise<unknown[]> {
  try {
    const { indexes = {} } = await getPreviewData();
    const paths = siteDataPaths(brew, (p) => indexes[p], { castSpells: true });
    if (!paths.length) return [];
    const got = await getPreviewSiteFiles(paths);
    return paths.map((p) => got[p]).filter((f) => !!f);
  } catch {
    return [];
  }
}

const apiIo: ExportIo = {
  read: readHomebrewFile,
  siteFiles: loadSiteFiles,
  prices: getItemPrices,
  worldInfo: getFoundryWorldInfo,
  openPack: openFoundryPack,
  writePack: writeFoundryPack,
};

export async function runFoundryExport(
  req: ExportRequest,
  io: ExportIo = apiIo,
): Promise<ExportOutcome> {
  const started = performance.now();
  const progress = (step: string, done = 0, total = 0) =>
    req.onProgress?.({ step, done, total });
  progress('Reading the file');
  // The DM's prices (and rarity pricing) reach Foundry as they reach the
  // site, on a copy: the read may be cached. A price list that won't load
  // leaves the file's own prices.
  const read = await io.read(req.file);
  const prices = await io.prices?.().catch(() => null);
  const brew = prices ? structuredClone(read) : read;
  if (prices) priceDocument(brew, prices.rows, prices.rarity);
  progress('Loading the official records it copies');
  const siteFiles = (await io.siteFiles?.(brew)) ?? [];
  progress('Asking the world what it supports');
  const world = await io.worldInfo(req.clientId);
  // Open (or make) each compendium first: documents that link to each other
  // need the compendium's id to build their links.
  const opened = new Map<string, OpenedPack>();
  for (const t of exportableTypes(brew)) {
    const packLabel = req.packs[t.key];
    const writer = FOUNDRY_TYPES.find((w) => w.key === t.key);
    if (!t.supported || !packLabel || !writer) continue;
    progress(`Opening ${packLabel}`);
    opened.set(
      t.key,
      await io.openPack(
        req.clientId,
        packLabel,
        writer.documentName,
        req.clear,
      ),
    );
  }
  progress('Building documents');
  const built = exportForFoundry(
    brew,
    {
      source: brewSource(brew),
      rules: brewRules(brew),
      world,
      references: req.references ?? 'links',
      packs: Object.fromEntries(
        [...opened].map(([key, pack]) => [key, pack.pack]),
      ),
    },
    { types: [...opened.keys()], siteFiles },
  );

  const total = built.packs.reduce((n, p) => n + p.documents.length, 0);
  let done = 0;
  const packs: PackOutcome[] = [];
  for (const exported of built.packs) {
    const pack = opened.get(exported.key);
    if (!pack) continue;
    const outcome: PackOutcome = {
      key: exported.key,
      label: exported.label,
      packLabel: pack.label,
      existed: pack.existed,
      cleared: pack.cleared,
      documents: exported.documents.length,
      written: 0,
      replaced: 0,
      failed: [],
      notes: exported.documents
        .filter((d) => d.notes.length)
        .map((d) => ({ name: d.name, notes: d.notes })),
    };
    for (const batch of writeBatches(exported.documents)) {
      progress(
        `Writing ${exported.label.toLowerCase()} into ${pack.label}`,
        done,
        total,
      );
      const result = await io.writePack(
        req.clientId,
        pack.pack,
        batch.map((d) => d.data),
      );
      outcome.written += result.written;
      outcome.replaced += result.replaced;
      outcome.failed.push(...result.failed);
      done += batch.length;
    }
    packs.push(outcome);
  }
  progress('Done', done, total);
  return {
    file: req.file,
    packs,
    failed: built.failed,
    elapsedMs: Math.round(performance.now() - started),
  };
}
