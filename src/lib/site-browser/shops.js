// List integration for items.html, spells.html and bestiary.html in the site browser.
// Spells sell as scrolls or as a spellcasting service; the manager's Lists page picks which.
// What each kind of list takes matches src/lib/engine/shop-list.ts and crates/hm-core/src/shops.rs.

import { invoke, toast } from './transport.js';

/** The kind of list each page's entries belong in. */
const PAGE_KINDS = {
  'items.html': 'items',
  'spells.html': 'spells',
  'bestiary.html': 'creatures',
};

export const SHOP_PAGES = new Set(Object.keys(PAGE_KINDS));

const KINDS = ['items', 'spells', 'creatures', 'table'];

/** The pages each kind of list takes entries from. */
const TAKES = {
  items: ['items.html', 'spells.html'],
  spells: ['spells.html'],
  creatures: ['bestiary.html'],
  table: [...SHOP_PAGES],
};

/** Whether a list of `kind` takes entries from `page`. A list with no kind predates kinds: items. */
export const listTakes = (kind, page) => (TAKES[kind] ?? TAKES.items).includes(page);

/** The kinds a new list could be for entries from `page`, the page's own first. */
export const newListKinds = (page) => {
  const own = PAGE_KINDS[page];
  return [own, ...KINDS.filter((kind) => kind !== own && listTakes(kind, page))].filter(Boolean);
};

export const currentPage = () =>
  typeof UrlUtil !== 'undefined' && typeof UrlUtil.getCurrentPage === 'function'
    ? UrlUtil.getCurrentPage()
    : '';

export const isShopPage = () => SHOP_PAGES.has(currentPage());

/** The site's CR: a string, or `{ cr, lair, coven }` for a creature with more than one. */
const crText = (cr) => {
  const plain = cr && typeof cr === 'object' ? cr.cr : cr;
  return typeof plain === 'string' || typeof plain === 'number' ? String(plain) : '';
};

/**
 * A list entry: the site's hash and count, plus what it shows for the manager.
 * @param {any} entity
 * @param {number} [count]
 * @param {any} [listPage]
 */
export const toShopEntry = (entity, count = 1, listPage = null) => {
  const entry = {
    h: UrlUtil.autoEncodeHash(entity),
    c: count,
    name: String(entity._displayName || entity.name || ''),
    source: String(entity.source ?? ''),
  };
  const customHashId = listPage?._sublistManager?._getCustomHashId?.({ entity });
  if (customHashId) entry.customHashId = String(customHashId);
  const page = currentPage();
  if (page === 'spells.html') {
    entry.page = page;
    if (Number.isInteger(entity.level)) entry.level = entity.level;
  } else if (page === 'bestiary.html') {
    entry.page = page;
    const cr = crText(entity.cr);
    if (cr) entry.cr = cr;
  } else if (typeof entity.value === 'number') {
    entry.value = entity.value;
  }
  return entry;
};

export const shownEntries = (listPage) => {
  const entity = listPage?._lastRender?.entity;
  return entity ? [toShopEntry(entity, 1, listPage)] : [];
};

export const pinnedEntries = (listPage) =>
  (listPage?._sublistManager?.getSublistedEntityMetas?.() ?? []).map(({ entity, count }) =>
    toShopEntry(entity, count ?? 1, listPage),
  );

export const addToShop = async (target, entries, invokeFn = invoke, toastFn = toast) => {
  try {
    const added = await invokeFn('shop_add', { ...target, entries });
    const what =
      entries.length === 1 ? entries[0].name || 'it' : `${entries.length} entries`;
    toastFn(`Added ${what} to ${added.name} in the manager.`, 'success');
  } catch (err) {
    toastFn(`Could not add to the list: ${err?.message ?? err}`, 'danger');
  }
};

/** Opens the picker on the lists that take this page's entries, and the kinds a new one could be. */
export const openShopPicker = async (
  entries,
  showShopPicker,
  invokeFn = invoke,
  toastFn = toast,
) => {
  if (!entries.length) return;
  let lists;
  try {
    lists = await invokeFn('shop_list');
  } catch (err) {
    toastFn(`Could not read the manager's lists: ${err?.message ?? err}`, 'danger');
    return;
  }
  const page = currentPage();
  showShopPicker(
    lists.filter((list) => listTakes(list.kind, page)),
    entries,
    newListKinds(page),
  );
};
