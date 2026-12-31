/**
 * lib/pack-layout.js — which compendium an export writes into, and where it
 * sits in the Compendium sidebar.
 *
 * An export's compendia are found by what they hold, not by their label: the
 * book's source and the export's key for the type ("spell", "monster"), kept
 * in the compendium's metadata flags when the bridge makes it. So labels can
 * be short ("Spells"), as the official modules' are inside a folder named
 * for the book.
 *
 * Inside the book's sidebar folder the compendia keep a fixed order
 * (`PACK_ORDER`, the folder sorted by hand), as the official modules'
 * `packFolders` do.
 *
 * Pure: no `game`, `ui` or `document`, so Vitest runs it directly.
 */

import { packSlug } from './write.js';

/** What marks a compendium as an export's: `flags[SCOPE].export`. */
export const EXPORT_FLAG = 'export';

/**
 * The compendia in a book's sidebar folder, top to bottom, by export key:
 * the book and its rules first, then what a character is made of (classes with
 * their optional features, species, backgrounds, feats, character options,
 * bastion facilities, rewards), spells with their lists, items, creatures, vehicles, traps, objects, then tables with the decks
 * and their cards. A key not listed goes after these.
 */
export const PACK_ORDER = [
  'book',
  'adventure',
  'variantrule',
  'class',
  'optionalfeature',
  'race',
  'background',
  'feat',
  'charoption',
  'facility',
  'reward',
  'boon',
  'spell',
  'spellList',
  'item',
  'monster',
  'vehicle',
  'vehicleUpgrade',
  'trap',
  'object',
  'table',
  'deck',
  'card',
];

/** Foundry's gap between sort values (`CONST.SORT_INTEGER_DENSITY`). */
const DENSITY = 100000;

/** A compendium's `sort` in its book's folder, from its export key. */
export function packSort(key) {
  const at = PACK_ORDER.indexOf(String(key ?? ''));
  return (at < 0 ? PACK_ORDER.length : at) * DENSITY + DENSITY;
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

/** An export identity `{ source, key }`, or null when it lacks either. */
export function exportIdentity(value) {
  if (!value || typeof value !== 'object') return null;
  const source = String(value.source ?? '').trim();
  const key = String(value.key ?? '').trim();
  return source && key ? { source, key } : null;
}

/** The name an export's new compendium gets, unless another has it. */
export const exportPackName = ({ source, key }) => packSlug(`${source} ${key}`);

/**
 * The world compendia an export of this book made. Foundry's Duplicate copies
 * the mark too, so the mark holds the name the compendium was made with
 * (`pack`): under another name it's the GM's own copy, never written to.
 * Compendia from before 1.19.0 have no name in the mark.
 * @param {{ packageType: string, name?: string, flag?: object|null }[]} packs
 * @param {string} source
 */
export const bookPacks = (packs, source) =>
  (packs ?? []).filter((p) => {
    const made = p.packageType === 'world' && exportIdentity(p.flag);
    return !!made && norm(made.source) === norm(source) && (!p.flag.pack || p.flag.pack === p.name);
  });

/**
 * Which compendium an export of `want` writes into: the pack `want.id` names
 * (a module's pack), else the world compendium marked for this book and key.
 * Of two (one is a copy from before the mark held a name), the one with the
 * name an export gives.
 * @param {{ id: string, packageType: string, name?: string, flag?: object|null }[]} packs
 * @param {{ source?: string, key?: string, id?: string }} want
 * @returns {{ id: string, by: 'id'|'flag' } | null}
 */
export function findExportPack(packs, want) {
  const list = packs ?? [];
  if (want?.id) {
    const hit = list.find((p) => p.id === want.id);
    return hit ? { id: hit.id, by: 'id' } : null;
  }
  const me = exportIdentity(want);
  if (!me) return null;
  const marked = bookPacks(list, me.source).filter((p) => exportIdentity(p.flag).key === me.key);
  const hit = marked.find((p) => p.name === exportPackName(me)) ?? marked[0];
  return hit ? { id: hit.id, by: 'flag' } : null;
}

/** A CSS hex colour, or null. */
export function hexColor(value) {
  const s = String(value ?? '').trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : null;
}

/**
 * The sidebar folder the bridge made for a book, wherever it is now and
 * whatever it's called: the one marked with the book's source (`book`).
 * Undefined when there's none.
 * @param {{ id: string, book?: string }[]} folders
 * @param {string} source
 */
export function findBookFolder(folders, source) {
  if (!norm(source)) return undefined;
  return (folders ?? []).find((f) => f.book && norm(f.book) === norm(source))?.id;
}

/**
 * The name a book's folder gets beside the others in the same place: the one
 * asked for, or that with "(Homebrew)" while another folder has it. An
 * official module's folder for the same book is never shared: deleting one
 * would delete the other's compendia.
 * @param {{ id: string, name: string, folder: string|null }[]} folders
 * @param {{ name: string, parent: string|null, own?: string }} want `own`: the book's folder, when it has one
 */
export function freeFolderName(folders, { name, parent, own }) {
  const taken = new Set(
    (folders ?? [])
      .filter((f) => f.id !== own && (f.folder ?? null) === (parent ?? null))
      .map((f) => norm(f.name)),
  );
  const asked = String(name ?? '').trim();
  let free = asked;
  for (let n = 1; taken.has(norm(free)); n++)
    free = `${asked} (Homebrew${n > 1 ? ` ${n}` : ''})`;
  return free;
}

/**
 * Whether a book's folder moves under the parent the export asks for now
 * (Settings → parent folder changed). It moves, name, colour and contents
 * with it, unless the GM put it somewhere else themselves: it moves while
 * it's where the bridge last put it (`placedIn`, an id or null), or when
 * that folder is gone.
 * @param {{ current: string|null, placedIn?: string|null, placedInExists?: boolean }} folder
 * @param {string|null} target the parent it should be in
 */
export function moveBookFolder({ current, placedIn = null, placedInExists = true }, target) {
  const here = current ?? null;
  if (here === (target ?? null)) return false;
  if (placedIn !== null && !placedInExists) return true;
  return here === placedIn;
}
