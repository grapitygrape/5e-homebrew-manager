/**
 * engine/format/item-type.ts — short item type names for the manager's own
 * tables and shop books ("Gear", "Focus"). Cards name types from the site's
 * item data instead.
 */

/** Base item type code → short label. */
export const ITEM_TYPE_LABELS: Record<string, string> = {
  G: 'Gear',
  A: 'Ammunition',
  T: 'Tool',
  M: 'Melee',
  R: 'Ranged',
  LA: 'Light Armor',
  MA: 'Medium Armor',
  HA: 'Heavy Armor',
  S: 'Shield',
  P: 'Potion',
  SC: 'Scroll',
  RD: 'Rod',
  RG: 'Ring',
  WD: 'Wand',
  SCF: 'Focus',
  FD: 'Food & Drink',
  INS: 'Instrument',
  TG: 'Gaming Set',
  OTH: 'Other',
  GV: 'Variant',
};

/** The label for `code`; an unknown code shows as itself. */
export const itemTypeLabel = (code: string): string =>
  ITEM_TYPE_LABELS[code] ?? code;
