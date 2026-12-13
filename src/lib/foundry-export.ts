/**
 * lib/foundry-export.ts — export a homebrew file into a connected Foundry world.
 *
 * FLOW
 *   read the file → ask the world what it supports (worldInfo) → build the
 *   documents (engine/export, pure) → for each compendium: open or make it
 *   (packOpen), then write the documents in batches (packWrite) so every
 *   command finishes well inside the bridge's timeout and progress can show.
 *
 * The conversion is entirely in engine/export; the bridge module only writes
 * what it's handed. Runs the same in the desktop webview and the web app: it
 * only uses lib/api calls.
 */
import {
  getFoundryWorldInfo,
  openFoundryPack,
  readHomebrewFile,
  writeFoundryPack,
  type OpenedPack,
  type PackWriteResult,
} from '#lib/api/index.ts';
import type { FoundryWorldInfo } from '#lib/engine/export/index.ts';
import {
  brewRules,
  brewSource,
  defaultPackLabel,
  exportableTypes,
  exportForFoundry,
  writeBatches,
} from '#lib/engine/export/index.ts';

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
  onProgress?: (p: ExportProgress) => void;
}

/** What an export reads and writes through; lib/api by default, a fake in tests. */
export interface ExportIo {
  read: (file: string) => Promise<Record<string, unknown>>;
  worldInfo: (clientId: string) => Promise<FoundryWorldInfo>;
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

const apiIo: ExportIo = {
  read: readHomebrewFile,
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
  const brew = await io.read(req.file);
  progress('Asking the world what it supports');
  const world = await io.worldInfo(req.clientId);
  progress('Building documents');
  const built = exportForFoundry(
    brew,
    { source: brewSource(brew), rules: brewRules(brew), world },
    { types: Object.keys(req.packs) },
  );

  const total = built.packs.reduce((n, p) => n + p.documents.length, 0);
  let done = 0;
  const packs: PackOutcome[] = [];
  for (const exported of built.packs) {
    const packLabel = req.packs[exported.key];
    progress(`Opening ${packLabel}`, done, total);
    const opened = await io.openPack(
      req.clientId,
      packLabel,
      exported.documentName,
      req.clear,
    );
    const outcome: PackOutcome = {
      key: exported.key,
      label: exported.label,
      packLabel: opened.label,
      existed: opened.existed,
      cleared: opened.cleared,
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
        `Writing ${exported.label.toLowerCase()} into ${opened.label}`,
        done,
        total,
      );
      const result = await io.writePack(
        req.clientId,
        opened.pack,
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
