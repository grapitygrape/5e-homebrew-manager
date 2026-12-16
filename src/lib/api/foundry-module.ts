/**
 * lib/api/foundry-module.ts — "Export as module": the book module's
 * module.json (services/foundry-module-export.ts) and opening its packs
 * through the bridge (`modulePackOpen`, module 1.16.0).
 */
import { postJson, rpc } from './transport';
import { foundryCommand } from './desktop-shell';
import {
  lookupBookModule,
  writeBookModule,
  type BookModuleLookup,
  type BookModuleWritten,
} from '#lib/services/foundry-module-export.ts';
import type { ModuleJson } from '#lib/engine/foundry/module-json.ts';
import type { OpenedPack } from './foundry';

export type { BookModuleLookup, BookModuleWritten };

/** The book's module from an earlier export, in the install a world at
 * `origin` runs in; with `id`, whether a folder of that id holds another. */
export const lookupFoundryBookModule = (
  origin: string | null | undefined,
  book: string,
  id?: string,
): Promise<BookModuleLookup> =>
  rpc(
    () => lookupBookModule(origin, book, id),
    () => postJson('/api/foundry/module', { origin, find: { book, id } }),
  );

/** Write the book module's module.json into that install. */
export const writeFoundryBookModule = (
  origin: string | null | undefined,
  module: ModuleJson,
): Promise<BookModuleWritten> =>
  rpc(
    () => writeBookModule(origin, module),
    () => postJson('/api/foundry/module', { origin, module }),
  );

/** A module's pack (`<module>.<pack>`), unlocked; with `clear`, emptied
 * first. Fails, saying what the GM should do, until the module is enabled
 * and the world reloaded. */
export const openFoundryModulePack = async (
  clientId: string,
  pack: string,
  documentName: 'Item' | 'Actor' | 'JournalEntry' | 'RollTable',
  clear: boolean,
): Promise<OpenedPack> => {
  const result = await foundryCommand(clientId, {
    action: 'modulePackOpen',
    pack,
    documentName,
    clear,
  });
  if (!result.ok)
    throw new Error(result.error ?? 'Foundry could not open the compendium.');
  return {
    pack: result.pack ?? pack,
    label: result.label ?? pack,
    existed: result.existed ?? false,
    cleared: result.cleared ?? 0,
    makesFolders: result.makesFolders ?? false,
  };
};
