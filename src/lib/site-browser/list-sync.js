// The rules for keeping the site's saved pinned lists and the manager's lists
// in step (docs/LISTS-PLAN.md, phase 6). Pure: list-sync-run.js gathers both
// sides, asks for a plan here, and carries it out.
//
// A site save and a manager list are linked by the save's `saveId`, which the
// list file keeps as `site.saveId`. Each browser keeps its own base on the
// save, `manager_hbmSync: { saveId, fp }`: the fingerprint both sides had at its last
// sync. Whichever side still matches the base hasn't changed, so the other wins.
// A list locked in the manager (`locked: true`) syncs edits as usual but can't
// be lost: a save emptied on the site is refilled, and one deleted comes back.

/** The site page that holds each kind of list. Tables have none. */
export const SYNC_PAGES = {
  'items.html': 'items',
  'spells.html': 'spells',
  'bestiary.html': 'creatures',
};

/** The page a new entry of each kind gets; an item has none. */
const ENTRY_PAGES = { items: undefined, spells: 'spells.html', creatures: 'bestiary.html' };

/** Whether an entry of a list of `kind` can be on the site's page: an items list's spells can't. */
const onSitePage = (kind, entry) => !!entry.h && (kind !== 'items' || !entry.page);

const keyOf = (e) => `${e.h}\u0000${e.customHashId ?? ''}`;

/** A list's entries as the site saves them. */
export const siteItems = (list) =>
  list.items
    .filter((e) => onSitePage(list.kind, e))
    .map((e) => ({ h: e.h, c: e.c ?? 1, ...(e.customHashId ? { customHashId: e.customHashId } : {}) }));

/** The snapshot sources of the entries the site holds, for its Load list. */
export const siteSources = (list) => [
  ...new Set(list.items.filter((e) => onSitePage(list.kind, e) && e.source).map((e) => e.source)),
];

/** FNV-1a, as hex. Only compared with itself, so any stable hash will do. */
const hash = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
};

/** A list's name and entries, ignoring order. */
export const fingerprint = (name, items) =>
  hash([String(name ?? ''), ...items.map((e) => `${keyOf(e)}\u0000${e.c ?? 1}`).sort()].join('\n'));

/**
 * The list's entries after taking the site's: entries still on the site keep
 * the manager's own fields with the site's count, ones gone from the site go,
 * and new ones come from `snapshot` (the page's data) where it knows them.
 * Entries the site can't hold are kept.
 * @param {{ kind: string, items: any[] }} list
 * @param {any[]} saveItems
 * @param {(entry: any) => any} [snapshot]
 */
export const mergeFromSite = (list, saveItems, snapshot = () => null) => {
  const site = new Map(saveItems.filter((e) => e?.h).map((e) => [keyOf(e), e]));
  const out = [];
  for (const entry of list.items) {
    if (!onSitePage(list.kind, entry)) {
      out.push(entry);
      continue;
    }
    const there = site.get(keyOf(entry));
    if (!there) continue;
    out.push({ ...entry, c: there.c ?? 1 });
    site.delete(keyOf(entry));
  }
  for (const e of site.values()) {
    const page = ENTRY_PAGES[list.kind];
    out.push({
      ...(snapshot(e) ?? {}),
      h: e.h,
      c: e.c ?? 1,
      ...(e.customHashId ? { customHashId: e.customHashId } : {}),
      ...(page ? { page } : {}),
    });
  }
  return out;
};

/**
 * What to do to bring one page's saves and the manager's lists of its kind
 * into step. Each step is one of:
 * - `pull`: the save onto `list`, or into a new list when `list` is null;
 * - `push`: `list` onto `save`, or into a new save when `save` is null;
 * - `mark`: both already match, so only the save's base moves;
 * - `detach`: the save's list was deleted in the manager, so it stops syncing;
 * - `conflict`: both changed since the last sync.
 * @param {{
 *   kind: string,
 *   saves: any[],
 *   lists: any[],
 *   seen?: Set<string>,
 * }} input `saves` are the site's saved entities; `seen` the saveIds this
 *   browser has synced, so one deleted here isn't brought back.
 */
export const planSync = ({ kind, saves, lists, seen = new Set() }) => {
  const mine = lists.filter((l) => l.kind === kind);
  const byId = new Map(mine.filter((l) => l.site?.saveId).map((l) => [l.site.saveId, l]));
  const steps = [];
  const here = new Set();

  for (const save of saves) {
    if (!save?.manager_isSaved || !save.name || !save.saveId || save.manager_hbmDetached) continue;
    here.add(save.saveId);
    const list = byId.get(save.saveId);
    const base = save.manager_hbmSync?.saveId === save.saveId ? save.manager_hbmSync.fp : null;
    if (!list) {
      steps.push(base ? { type: 'detach', save } : { type: 'pull', save, list: null });
      continue;
    }
    const siteFp = fingerprint(save.name, save.items ?? []);
    const listFp = fingerprint(list.name, siteItems(list));
    if (siteFp === listFp) {
      if (base !== siteFp) steps.push({ type: 'mark', save, list });
    } else if (base === siteFp || (list.locked && !save.items?.length)) steps.push({ type: 'push', save, list });
    else if (base === listFp) steps.push({ type: 'pull', save, list });
    else steps.push({ type: 'conflict', save, list });
  }

  for (const list of mine) {
    const id = list.site?.saveId;
    if (id && (here.has(id) || (seen.has(id) && !list.locked))) continue;
    steps.push({ type: 'push', save: null, list });
  }
  return steps;
};

/** The site save that manager list `file` is synced to, or null. Saves are the SaveManager's rows. */
export const saveToShow = (file, lists, saves) => {
  const id = lists.find((l) => l.file === file)?.site?.saveId;
  return (id && saves.find((s) => s.entity.saveId === id && !s.entity.manager_hbmDetached)) || null;
};
