/**
 * lib/module-pack.js — pure parts of writing into a module's compendium
 * ("Export as module", route (b) in the manager's
 * docs/intake/COMPENDIUM-FOLDERS.md).
 *
 * The manager writes a book's module.json into Data/modules; the GM enables
 * the module and reloads; Foundry makes its declared packs, empty. Until
 * then a pack id such as `my-book.spells` finds nothing, and the reason
 * decides what the GM is told.
 */

/** The module a pack id `<module>.<pack>` belongs to, or '' for a world pack. */
export function packModule(id) {
  const [scope, ...rest] = String(id ?? '').split('.');
  return scope && rest.length && scope !== 'world' ? scope : '';
}

/**
 * Why a module pack can't be written, or null when it can.
 * - `not-module`: the id doesn't name a module's pack.
 * - `missing`: Foundry doesn't know the module (the folder is new: Foundry
 *   lists packages when it starts or returns to Setup).
 * - `inactive`: installed but not enabled in this world.
 * - `reload`: enabled, but the pack isn't loaded: module.json gained it
 *   after the world loaded.
 * @param {{ id: string, known: boolean, active: boolean, found: boolean }} state
 */
export function modulePackProblem({ id, known, active, found }) {
  if (!packModule(id)) return 'not-module';
  if (found) return null;
  if (!known) return 'missing';
  if (!active) return 'inactive';
  return 'reload';
}
