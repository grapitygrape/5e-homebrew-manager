/**
 * lib/vocab.js — the 5etools ↔ dnd5e key tables the comparison reads from
 * both sides. PURE: plain data and string helpers, no Foundry globals.
 */

/** 5etools school letters → dnd5e school keys. */
export const SCHOOLS = Object.freeze({
  A: 'abj',
  C: 'con',
  D: 'div',
  E: 'enc',
  V: 'evo',
  I: 'ill',
  N: 'nec',
  T: 'trs',
});

/** dnd5e long ability names → the short keys 5etools and activities use. */
export const ABILITIES = Object.freeze({
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
});

/** 5etools damage type codes → dnd5e damage types. */
export const DAMAGE_TYPES = Object.freeze({
  A: 'acid',
  B: 'bludgeoning',
  C: 'cold',
  F: 'fire',
  O: 'force',
  L: 'lightning',
  N: 'necrotic',
  P: 'piercing',
  I: 'poison',
  Y: 'psychic',
  R: 'radiant',
  S: 'slashing',
  T: 'thunder',
});

/**
 * 5etools item property codes → dnd5e property keys, as Plutonium maps them
 * (`DataConverterItem._ITEM_PROP_MAP`). `BF` has no mapping there either.
 */
export const ITEM_PROPERTIES = Object.freeze({
  A: 'amm',
  AF: 'amm',
  F: 'fin',
  H: 'hvy',
  L: 'lgt',
  LD: 'lod',
  R: 'rch',
  RLD: 'rel',
  S: 'spc',
  T: 'thr',
  '2H': 'two',
  V: 'ver',
});

/** Art that means "nothing chosen": a file with it states no image. */
export const PLACEHOLDER_IMGS = Object.freeze([
  '',
  'https://cdn.5e.tools/2024/img/blank.webp',
  'icons/svg/mystery-man.svg',
  'systems/dnd5e/icons/svg/items/feature.svg',
  'icons/svg/item-bag.svg',
]);

/**
 * Only core and dnd5e art, or art on the web, exists in every install; the
 * rest is one world's.
 * @param {string} path
 * @returns {boolean}
 */
export function isPortableImg(path) {
  return (
    path.startsWith('icons/') || path.startsWith('systems/dnd5e/') || /^https?:\/\//i.test(path)
  );
}

/**
 * A dice formula in comparable form: lowercase, no whitespace.
 * @param {string} s
 * @returns {string}
 */
export function normalizeFormula(s) {
  return String(s ?? '').toLowerCase().replace(/\s+/g, '');
}
