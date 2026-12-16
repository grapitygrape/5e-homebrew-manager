/**
 * module-pack.js — open a module's compendium for an export ("Export as
 * module").
 *
 * The manager writes a book's module.json (packs, packFolders) into
 * Data/modules. Once the GM enables that module and reloads, its packs exist,
 * empty, in the folder `packFolders` names, and `modulePackOpen` opens one by
 * its id (`<module>.<pack>`) so `packWrite` can fill it, as for a world
 * compendium. A module's packs are locked by default: this unlocks the pack
 * (the setting is the world's, `core.compendiumConfiguration`). Placing it in
 * the sidebar is Foundry's job, from `packFolders`, so nothing is moved here.
 */

import { modulePackProblem, packModule } from './lib/module-pack.js';

const folders = () => foundry.utils.getDocumentClass('Folder');

const ERRORS = {
  'not-module': 'HM-BRIDGE.err-module-pack-id',
  missing: 'HM-BRIDGE.err-module-missing',
  inactive: 'HM-BRIDGE.err-module-inactive',
  reload: 'HM-BRIDGE.err-module-reload',
};

/**
 * The module pack `pack`, unlocked; with `clear`, emptied first, folders and
 * all.
 * @param {{ pack: string, documentName: string, clear?: boolean }} command
 */
export async function openModulePack({ pack: id, documentName, clear = false }) {
  const moduleId = packModule(id);
  const mod = moduleId ? game.modules.get(moduleId) : null;
  const pack = game.packs.get(id);
  const problem = modulePackProblem({
    id,
    known: Boolean(mod),
    active: Boolean(mod?.active),
    found: Boolean(pack),
  });
  if (problem)
    throw new Error(
      game.i18n.format(ERRORS[problem], {
        pack: id,
        module: mod?.title ?? moduleId,
      }),
    );
  if (pack.documentName !== documentName)
    throw new Error(
      game.i18n.format('HM-BRIDGE.err-pack-type', {
        label: pack.metadata.label,
        has: pack.documentName,
        wants: documentName,
      }),
    );
  if (pack.locked) await pack.configure({ locked: false });
  const ids = [...(await pack.getIndex()).keys()];
  let cleared = 0;
  if (clear && ids.length) {
    await pack.documentClass.deleteDocuments(ids, { pack: pack.collection });
    cleared = ids.length;
  }
  if (clear) {
    const roots = pack.folders.filter((f) => !f.folder).map((f) => f.id);
    if (roots.length)
      await folders().deleteDocuments(roots, {
        pack: pack.collection,
        deleteSubfolders: true,
        deleteContents: true,
      });
  }
  return {
    pack: pack.collection,
    label: pack.metadata.label,
    existed: ids.length > 0,
    cleared,
    makesFolders: true,
    module: moduleId,
  };
}
