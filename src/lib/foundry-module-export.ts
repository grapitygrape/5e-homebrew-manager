/**
 * lib/foundry-module-export.ts — "Export as module": a book's content into a
 * Foundry module of its own instead of world compendia (route (b),
 * docs/intake/COMPENDIUM-FOLDERS.md).
 *
 * FLOW
 *   build the book's module.json (engine/foundry/module-json.ts, keeping
 *   what an earlier export's has) → write it into the world's install
 *   (`<Data>/modules/<id>/module.json`) → run the ordinary export
 *   (lib/foundry-export.ts) with each type's compendium named by its module
 *   pack id (`<id>.spells`), opened with the bridge's `modulePackOpen`. So
 *   links in the documents name the module's packs and work in any world.
 *
 * FIRST RUN
 *   The world doesn't have the module until the GM enables it and reloads
 *   (Foundry then makes its packs, empty, in the folder `packFolders`
 *   names). Until then the first `modulePackOpen` fails, and the error says
 *   what to do; the module.json is already written, so the next export
 *   finds the packs.
 */
import {
  apiIo,
  runFoundryExport,
  type ExportIo,
  type ExportOutcome,
  type ExportRequest,
  withParts,
} from './foundry-export.ts';
import {
  lookupFoundryBookModule,
  openFoundryModulePack,
  writeFoundryBookModule,
  type BookModuleLookup,
  type BookModuleWritten,
} from '#lib/api/foundry-module.ts';
import type { OpenedPack } from '#lib/api/foundry.ts';
import {
  buildModuleJson,
  defaultModuleVersion,
  isModuleSlug,
  isSemver,
  moduleId,
  modulePackIds,
  type ModuleJson,
} from '#lib/engine/foundry/module-json.ts';
import { brewSource } from '#lib/engine/json-renderer/foundry/index.ts';

export interface ModuleExportRequest extends ExportRequest {
  /** The world's origin (BridgeClientInfo.origin): which install to write to. */
  origin: string;
  /** The id the creator chose (first module export only; then it's locked). */
  moduleId?: string;
  /** The version to write (default: module.json's, else `_meta`, else 1.0.0). */
  moduleVersion?: string;
}

/** What the dialog shows for the module: the id (editable until module.json
 * exists) and the version to start from. */
export interface ModuleFields {
  id: string;
  /** module.json exists for this book: the id can't change. */
  idLocked: boolean;
  version: string;
  /** `<Data>/modules/<id>` when it exists. */
  target: string | null;
}

export interface ModuleExportOutcome extends ExportOutcome {
  module: {
    id: string;
    title: string;
    version: string;
    /** `<Data>/modules/<id>`. */
    target: string;
    /** module.json was written this time (new, or changed). */
    changed: boolean;
  };
}

/** Where the module.json is read and written, and how its packs open;
 * lib/api by default, a fake in tests. */
export interface ModuleIo {
  lookup: (origin: string, book: string, id?: string) => Promise<BookModuleLookup>;
  write: (origin: string, module: ModuleJson) => Promise<BookModuleWritten>;
  openPack: (
    clientId: string,
    pack: string,
    documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable',
    clear: boolean,
  ) => Promise<OpenedPack>;
}

const apiModuleIo: ModuleIo = {
  lookup: lookupFoundryBookModule,
  write: writeFoundryBookModule,
  openPack: openFoundryModulePack,
};

/** The id and version the dialog starts from, for the world at `origin`. */
export async function moduleFields(
  file: string,
  origin: string,
  io: Pick<ExportIo, 'read'> = apiIo,
  moduleIo: ModuleIo = apiModuleIo,
): Promise<ModuleFields> {
  const brew = await io.read(file);
  const { own } = await moduleIo.lookup(origin, brewSource(brew).json);
  return {
    id: own?.id ?? moduleId(brew),
    idLocked: !!own,
    version: defaultModuleVersion(brew, own?.existing),
    target: own?.target ?? null,
  };
}

/** What's wrong with the id and version the dialog holds, or ''. */
export function moduleFieldProblem(id: string, version: string): string {
  if (!isModuleSlug(id.trim()))
    return 'The module id needs lowercase letters, digits and dashes, such as my-book.';
  if (!isSemver(version.trim())) return 'The version needs to look like 1.0.0.';
  return '';
}

/** The book's module.json as this export would write it. */
export async function planModule(
  brew: Record<string, unknown>,
  origin: string,
  keys: string[],
  moduleIo: ModuleIo = apiModuleIo,
  chosen: { id?: string; version?: string } = {},
): Promise<ModuleJson> {
  const wanted = chosen.id?.trim() || moduleId(brew);
  const found = await moduleIo.lookup(origin, brewSource(brew).json, wanted);
  // Once the book has a module, its id is locked.
  if (!found.own && found.taken)
    throw new Error(
      `A folder named ${wanted} in Foundry's modules holds a module the Homebrew Manager didn't make for this book, so it won't be overwritten. Choose another id.`,
    );
  return buildModuleJson(brew, {
    keys,
    existing: found.own?.existing ?? null,
    id: wanted,
    version: chosen.version,
  });
}

export async function runModuleExport(
  req: ModuleExportRequest,
  io: ExportIo = apiIo,
  moduleIo: ModuleIo = apiModuleIo,
): Promise<ModuleExportOutcome> {
  req.onProgress?.({ step: 'Writing the module.json', done: 0, total: 0 });
  // The edits first: when they can't be read there is no export, so no module.json either.
  const [brew, edits] = await Promise.all([io.read(req.file), io.edits?.(req.file) ?? []]);
  // A deck's cards go with it, as the ordinary export adds them.
  const keys = Object.keys(withParts(req.packs));
  const module = await planModule(brew, req.origin, keys, moduleIo, {
    id: req.moduleId,
    version: req.moduleVersion,
  });
  const written = await moduleIo.write(req.origin, module);
  const ids = modulePackIds(module);
  const packs = Object.fromEntries(
    keys.filter((k) => ids[k]).map((k) => [k, ids[k]]),
  );
  const info = {
    id: module.id,
    title: module.title,
    version: module.version,
    target: written.target,
    changed: written.changed,
  };
  try {
    const outcome = await runFoundryExport(
      // Foundry places a module's packs from its packFolders. Links stay
      // on compendia, never this world's own documents, and on the originals,
      // not what this GM replaces them with: the module travels. What this
      // send leaves out is linked where an earlier one put it.
      { ...req, packs, knownPacks: ids, folder: null, worldTargets: false },
      {
        ...io,
        edits: async () => edits,
        worldInfo: async (...ask) => ({ ...(await io.worldInfo(...ask)), replacements: undefined }),
        openPack: (clientId, pack, documentName, clear) =>
          moduleIo.openPack(clientId, pack, documentName, clear),
      },
    );
    return { ...outcome, module: info };
  } catch (e) {
    const said = written.changed ? `Wrote ${written.file}. ` : '';
    throw new Error(`${said}${(e as Error).message}`);
  }
}
