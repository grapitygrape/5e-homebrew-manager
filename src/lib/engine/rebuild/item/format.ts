// Generated copy of 5etools-rebuild src/item/format.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/format.ts — the item header lines (type, rarity and attunement;
 * subtype; tier; value and weight; damage, properties, mastery) as text.
 *
 * Ported from upstream's Renderer.item (js/render.js: getTypeRarityAndAttunementHtmlParts,
 * getRenderableTypeEntriesMeta, getAttunementHtmlMeta,
 * getRenderedDamageAndProperties, getRenderedMastery) and the Parser money
 * and weight functions (js/parser.js), so the wording matches the item page.
 * Output keeps 5etools inline tags (`{@damage 1d8}`) for whichever output
 * renders it to resolve.
 *
 * Upstream has two styles: "one" (2024 wording, its default) and "classic"
 * (2014 wording, a site setting).
 */
import { toTitleCase, uppercaseFirst } from '../core/case.ts';
import { resolveCopy } from '../core/copy.ts';
import type { FooterProps } from '../core/footer.ts';
import {
  formatNumber,
  numberToFractional,
  numberToVulgar,
} from '../core/number.ts';
import type { Entry } from '../core/types.ts';
import type { Audit } from '../core/audit.ts';
import { joinConjunct } from '../spell/format.ts';
import { applyTemplate } from './template.ts';

export type ItemStyle = 'classic' | 'one';

export type ItemPropertyRef = string | { uid: string; note?: string };
export type ItemMasteryRef = string | { uid: string; note?: string };

/** An item record as the resolver leaves it (src/item/resolve.ts): the
 * fields the item page reads. */
export interface ItemData extends FooterProps {
  name: string;
  source: string;
  page?: number;
  __prop?: string;
  type?: string;
  typeAlt?: string;
  bardingType?: string;
  rarity?: string;
  reqAttune?: boolean | string;
  reqAttuneAlt?: boolean | string;
  tier?: string;
  wondrous?: boolean;
  tattoo?: boolean;
  staff?: boolean;
  ammo?: boolean;
  age?: string;
  weaponCategory?: string;
  baseItem?: string;
  firearm?: boolean;
  poison?: boolean;
  poisonTypes?: string[];
  sentient?: boolean;
  ac?: number;
  acSpecial?: string;
  dexterityMax?: number | null;
  stealth?: boolean;
  strength?: string | null;
  dmg1?: string;
  dmg2?: string;
  dmgType?: string;
  range?: string;
  ammoType?: string;
  property?: ItemPropertyRef[];
  mastery?: ItemMasteryRef[];
  speed?: number;
  carryingCapacity?: number;
  vehSpeed?: number;
  capCargo?: number;
  capPassenger?: number;
  crew?: number;
  crewMin?: number;
  crewMax?: number;
  vehAc?: number;
  vehHp?: number;
  vehDmgThresh?: number;
  travelCost?: number;
  travelCostMult?: number;
  shippingCost?: number;
  shippingCostMult?: number;
  barDimensions?: { l?: number; w?: number; h?: number };
  value?: number | null;
  valueMult?: number;
  weight?: number;
  weightMult?: number;
  weightNote?: string;
  scfType?: string;
  entries?: Entry[];
  additionalEntries?: Entry[];
  _fullEntries?: Entry[];
  _category?: string;
  _variantName?: string;
  _isItemGroup?: boolean;
  items?: (string | { name: string; source: string })[];
  itemsHidden?: boolean;
  variants?: {
    base: { name: string; source: string };
    specificVariant: { name: string; source: string };
  }[];
  lootTables?: string[];
  seeAlsoDeck?: string[];
  seeAlsoVehicle?: string[];
  noDisplay?: boolean;
  /** 5e-homebrew-manager's price facts (see `hbmPriceParts`). */
  hbmPrice?: HbmPrice;
  /** A specific variant's base item value (copper). */
  _baseValue?: number;
  [key: string]: unknown;
}

/** `hbmPrice`: what 5e-homebrew-manager's Item prices module leaves on an
 * item it priced (not in the 5etools schema). The manager has already
 * written the DM's price into `value`; this keeps the DM's range and the
 * value it replaced, all in copper. `plusBase`: a magic variant's price is
 * on top of its base item's. An empty one only marks the item as priced. */
export interface HbmPrice {
  min?: number;
  max?: number;
  original?: number;
  plusBase?: boolean;
}

// --- Lookups: items-base.json's properties, types and masteries -------------

/** An itemProperty or itemType entry of items-base.json. */
export interface ItemPropertyDef {
  abbreviation?: string;
  source?: string;
  name?: string;
  template?: string;
  entries?: Entry[];
  entriesTemplate?: Entry[];
  [key: string]: unknown;
}
export type ItemTypeDef = ItemPropertyDef;

export interface ItemMasteryDef {
  name: string;
  source: string;
  page?: number;
  entries?: Entry[];
  entriesTemplate?: Entry[];
}

export interface ItemLookupData {
  itemProperty?: ItemPropertyDef[];
  itemType?: ItemTypeDef[];
  itemMastery?: ItemMasteryDef[];
  itemTypeAdditionalEntries?: { appliesTo: string; entries: Entry[] }[];
}

export interface ItemLookups {
  property(uid: string): ItemPropertyDef | undefined;
  type(uid: string): ItemTypeDef | undefined;
  mastery(uid: string): ItemMasteryDef | undefined;
  typeAdditionalEntries(uid: string | undefined): Entry[] | undefined;
}

/** "M|XPHB" → ["m", "xphb"]; the source defaults to PHB. */
export function unpackUid(uid: string, defaultSource = 'PHB') {
  const [abv = '', source] = uid
    .toLowerCase()
    .split('|')
    .map((s) => s.trim());
  return [abv, source || defaultSource.toLowerCase()] as const;
}

/** An item type's abbreviation, as written ("MA"). */
const typeAbv = (uid: string | undefined) =>
  uid ? uid.split('|')[0].trim() : undefined;

const nameOf = (ent: ItemPropertyDef) =>
  ent.name ||
  ((ent.entries || ent.entriesTemplate)?.[0] as { name?: string } | undefined)
    ?.name ||
  'Unknown';

/** Types and properties with their `_copy` applied, as upstream's loader
 * does (a `_copy` names its base by abbreviation and source). */
function withCopies(d: ItemLookupData): ItemLookupData {
  const resolve = <T extends ItemPropertyDef>(list: T[] | undefined) => {
    if (!list?.some((e) => e._copy)) return list;
    const named = list.map((e) => {
      const meta = e._copy as { abbreviation?: string } | undefined;
      return meta ? { ...e, _copy: { ...meta, name: meta.abbreviation } } : e;
    });
    const byKey = new Map<string, T>();
    for (const e of named) {
      const key = `${e.abbreviation}|${e.source ?? 'PHB'}`.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, e);
    }
    return named.map((e) =>
      resolveCopy(e, (abv, source) =>
        byKey.get(`${abv}|${source ?? 'PHB'}`.toLowerCase()),
      ),
    );
  };
  return {
    ...d,
    itemProperty: resolve(d.itemProperty),
    itemType: resolve(d.itemType),
  };
}

/**
 * The lookups upstream's item page builds (Renderer.item._addProperty,
 * _addType, _addMastery, _addAdditionalTypeEntries): the site's
 * items-base.json first, then any homebrew. The first entry for a key wins
 * (a type without text takes a later one's), and each is also filed under
 * PHB for data that names no source.
 */
export function itemLookups(...data: ItemLookupData[]): ItemLookups {
  const props = new Map<string, ItemPropertyDef>();
  const types = new Map<string, ItemTypeDef>();
  const masteries = new Map<string, ItemMasteryDef>();
  const extra = new Map<string, Entry[]>();
  const keyOf = (e: ItemPropertyDef) =>
    `${(e.abbreviation || 'UNK').toLowerCase()}|${(e.source || 'PHB').toLowerCase()}`;
  const fallback = (map: Map<string, ItemPropertyDef>, key: string) => {
    const phb = `${key.split('|')[0]}|phb`;
    if (!map.has(phb)) map.set(phb, map.get(key)!);
  };
  for (const d of data.map(withCopies)) {
    for (const p of d.itemProperty ?? []) {
      const key = keyOf(p);
      if (props.has(key)) continue;
      props.set(key, { ...structuredClone(p), name: nameOf(p) });
      fallback(props, key);
    }
    for (const t of d.itemType ?? []) {
      const key = keyOf(t);
      const existing = types.get(key);
      if (existing?.entries || existing?.entriesTemplate) continue;
      const cpy = existing ?? structuredClone(t);
      cpy.name ||= nameOf(cpy);
      if (existing)
        for (const [k, v] of Object.entries(t)) cpy[k] ??= structuredClone(v);
      types.set(key, cpy);
      fallback(types, key);
    }
    for (const m of d.itemMastery ?? []) {
      const key = `${m.name}|${m.source}`.toLowerCase();
      if (!masteries.has(key)) masteries.set(key, m);
    }
    for (const e of d.itemTypeAdditionalEntries ?? []) {
      const key = unpackUid(e.appliesTo).join('|');
      if (!extra.has(key)) extra.set(key, structuredClone(e.entries));
    }
  }
  const find = (map: Map<string, ItemPropertyDef>, uid: string) => {
    const [abv, source] = unpackUid(uid);
    return map.get(`${abv}|${source}`) ?? map.get(`${abv}|phb`);
  };
  return {
    property: (uid) => find(props, uid),
    type: (uid) => find(types, uid),
    mastery: (uid) => masteries.get(unpackUid(uid, 'XPHB').join('|')),
    typeAdditionalEntries: (uid) =>
      uid ? extra.get(unpackUid(uid).join('|')) : undefined,
  };
}

/** Renderer.item.getItemTypeName: "melee weapon", or the uid if unknown. */
const typeName = (uid: string, lookups: ItemLookups) =>
  lookups.type(uid)?.name?.toLowerCase() || uid;

// --- Templates -----------------------------------------------------------------

// Upstream's Renderer.utils.applyTemplate lives in ./template.ts, shared
// with the resolver.
export { applyTemplate } from './template.ts';

// --- Type, rarity, attunement, tier -----------------------------------------

const HIDDEN_RARITIES = new Set([
  'none',
  'unknown',
  'unknown (magic)',
  'varies',
]);

/** The type words: "weapon ({@item longsword|phb})" and "martial weapon,
 * melee weapon", as Renderer.item.getRenderableTypeEntriesMeta. */
export function itemTypes(
  item: ItemData,
  style: ItemStyle,
  lookups: ItemLookups,
): { type: string; subtype: string } {
  const types: string[] = [];
  const subtypes: string[] = [];
  const text: string[] = [];
  let showingBase = false;
  if (item.wondrous) {
    types.push(`wondrous item${item.tattoo ? ' (tattoo)' : ''}`);
    text.push('wondrous item');
  }
  if (item.tattoo) text.push('tattoo');
  if (item.staff) {
    types.push('staff');
    text.push('staff');
  }
  if (item.ammo) {
    types.push('ammunition');
    text.push('ammunition');
  }
  if (item.age) {
    subtypes.push(item.age);
    text.push(item.age);
  }
  if (item.weaponCategory) {
    const base = item.baseItem
      ? ` ({@item ${style === 'classic' ? item.baseItem : toTitleCase(item.baseItem)}})`
      : '';
    types.push(`weapon${base}`);
    subtypes.push(`${item.weaponCategory} weapon`);
    text.push(`${item.weaponCategory} weapon`);
    showingBase = true;
  }
  // DMG p140: a staff can be used as a quarterstaff.
  if (
    item.staff &&
    typeAbv(item.type) !== 'M' &&
    typeAbv(item.typeAlt) !== 'M'
  ) {
    subtypes.push('melee weapon');
    text.push('melee weapon');
  }
  for (const uid of [item.type, item.typeAlt]) {
    if (!uid) continue;
    const full = typeName(uid, lookups);
    const isSub =
      (text.some((t) => t.includes('weapon')) && full.includes('weapon')) ||
      (text.some((t) => t.includes('armor')) && full.includes('armor'));
    const words =
      !showingBase && item.baseItem
        ? `${full} ({@item ${item.baseItem}})`
        : typeAbv(uid) === 'S'
          ? 'armor ({@item shield|phb})'
          : full;
    (isSub ? subtypes : types).push(words);
    text.push(full);
  }
  if (item.firearm) {
    subtypes.push('firearm');
    text.push('firearm');
  }
  if (item.poison)
    types.push(
      `poison${item.poisonTypes ? ` (${joinConjunct(item.poisonTypes, ', ', ' or ')})` : ''}`,
    );
  return { type: types.join(', '), subtype: subtypes.join(', ') };
}

/** "(requires attunement by a wizard)", or "(Requires Attunement by a
 * Wizard)" in "one" style; "" when none (Renderer.item.getAttunementHtmlMeta). */
export function attunementText(
  item: ItemData,
  style: ItemStyle,
  prop: 'reqAttune' | 'reqAttuneAlt' = 'reqAttune',
): string {
  const req = item[prop];
  if (req == null || req === false) return '';
  const tc = (s: string) => (style === 'classic' ? s : toTitleCase(s));
  if (req === true) return tc('(requires attunement)');
  if (req === 'optional') return tc('(attunement optional)');
  return style === 'classic'
    ? `(requires attunement ${req})`
    : `(Requires Attunement ${toTitleCase(String(req))})`;
}

/** The italic line under the name, its muted subtype line, and the tier
 * (Renderer.item.getTransformedTypeEntriesMeta). */
export function typeRarityLines(
  item: ItemData,
  style: ItemStyle,
  lookups: ItemLookups,
): { typeRarity: string; subtype: string; tier: string } {
  const tf = style === 'classic' ? uppercaseFirst : toTitleCase;
  const { type, subtype } = itemTypes(item, style, lookups);
  const rarity =
    item.rarity && !HIDDEN_RARITIES.has(item.rarity) ? tf(item.rarity) : '';
  const typeRarity = [type === 'other' ? '' : tf(type), rarity]
    .filter(Boolean)
    .join(', ');
  const attunement = item.reqAttune ? attunementText(item, style) : '';
  return {
    typeRarity: [typeRarity, attunement].filter(Boolean).join(' '),
    subtype: tf(subtype),
    tier: item.tier ? tf(`${item.tier} tier`) : '',
  };
}

// --- Value and weight --------------------------------------------------------

/** Copper pieces as "1 GP, 5 SP" ("1 gp, 5 sp" classic), as
 * Parser.itemValueToFullMultiCurrency with the default coins. Homebrew
 * `currencyConversion` tables aren't read. */
export function valueText(item: ItemData, style: ItemStyle): string {
  const coin = (c: string) => (style === 'classic' ? c : c.toUpperCase());
  if (item.value) {
    // CurrencyUtil.doSimplifyCoins: 10 cp to the sp, 10 sp to the gp.
    let cp = item.value;
    let sp = 0;
    let gp = 0;
    if (Math.abs(cp) >= 10) {
      sp = cp >= 0 ? Math.floor(cp / 10) : Math.ceil(cp / 10);
      cp %= 10;
    }
    if (Math.abs(sp) >= 10) {
      gp = sp >= 0 ? Math.floor(sp / 10) : Math.ceil(sp / 10);
      sp %= 10;
    }
    return (
      [
        [gp, 'gp'],
        [sp, 'sp'],
        [cp, 'cp'],
      ] as const
    )
      .filter(([n]) => n)
      .map(([n, c]) => `${formatNumber(n)} ${coin(c)}`)
      .join(', ');
  }
  if (item.value === 0) return `0 ${coin('gp')}`;
  if (item.valueMult) return `base value ×${item.valueMult}`;
  return '';
}

/** The manager's price facts as text, as ..\5e's compact item view puts
 * them in a hover on the cost (`Renderer.item.getHbmCostHtml`, spliced onto
 * its js/render.js): `range` "DM range: 25 GP – 60 GP" (or "from …", "up
 * to …"), `plusBase` "Plus the base item's cost" (a generic variant, which
 * has no base), `original` "Original: 50 GP" (when it differs). Null when
 * the item has no `hbmPrice` or no value. */
export function hbmPriceParts(
  item: ItemData,
  style: ItemStyle,
): { range: string; plusBase: string; original: string } | null {
  const cost = valueText(item, style);
  const meta = item.hbmPrice;
  if (!cost || !meta) return null;
  const coins = (value: number) =>
    valueText({ name: '', source: '', value }, style);
  const base = meta.plusBase ? item._baseValue || 0 : 0;
  const { min, max, original } = meta;
  const range =
    min != null && max != null
      ? `${coins(min + base)} – ${coins(max + base)}`
      : min != null
        ? `from ${coins(min + base)}`
        : max != null
          ? `up to ${coins(max + base)}`
          : '';
  return {
    range,
    plusBase:
      meta.plusBase && item._baseValue == null
        ? "Plus the base item's cost"
        : '',
    original:
      original != null && original !== item.value
        ? `Original: ${coins(original)}`
        : '',
  };
}

/** Parser.itemWeightToFull: "3 lb.", "½ lb.", "4 oz.", "base weight ×2". */
export function weightText(item: ItemData): string {
  const { weight, weightNote } = item;
  const note = weightNote ? ` ${weightNote}` : '';
  if (weight) {
    if (Math.round(weight) === weight) return `${weight} lb.${note}`;
    const int = Math.floor(weight);
    const glyph = numberToVulgar(weight - int, {
      isFallbackOnFractional: false,
    });
    if (glyph) return `${int || ''}${glyph} lb.${note}`;
    return `${formatNumber(weight < 1 ? weight * 16 : weight)} ${weight < 1 ? 'oz' : 'lb'}.${note}`;
  }
  if (item.weightMult) return `base weight ×${item.weightMult}`;
  return '';
}

/** "15 GP, 3 lb.", the left of upstream's stats row. */
export const costWeight = (item: ItemData, style: ItemStyle) =>
  uppercaseFirst(
    [valueText(item, style), weightText(item)].filter(Boolean).join(', '),
  );

/** Parser._moneyToFull, for a vehicle's travel and shipping costs. */
function moneyText(item: ItemData, prop: 'travelCost' | 'shippingCost') {
  const v = item[prop];
  const mult = item[`${prop}Mult`];
  if (v != null) {
    // Parser.getCurrencyAndMultiplier, default coins.
    const coins = [
      { coin: 'cp', mult: 1 },
      { coin: 'sp', mult: 0.1 },
      { coin: 'gp', mult: 0.01 },
    ];
    const pick = !v
      ? coins[2]
      : !Number.isInteger(v) && v < coins[0].mult
        ? coins[0]
        : ([...coins].reverse().find((c) => Number.isInteger(v * c.mult)) ??
          coins[2]);
    return `${formatNumber(v * pick.mult)} ${pick.coin}`;
  }
  if (mult != null) return `base value ×${mult}`;
  return '';
}

// --- Damage, properties, mastery ---------------------------------------------

const DAMAGE_TYPES: Record<string, string> = {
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
};

/** Parser.dmgTypeToFull: "S" → "slashing", "Slashing" in "one" style. */
export function damageTypeName(abv: string, style: ItemStyle): string {
  const full = DAMAGE_TYPES[abv.trim()] ?? abv.trim();
  return style === 'classic' ? full : toTitleCase(full);
}

/** Parser.getInchesToFull, short: 14 → "1 ft. 2 in.". */
const inchesText = (inches: number) =>
  [
    Math.floor(inches / 12) ? `${Math.floor(inches / 12)} ft.` : '',
    inches % 12 ? `${numberToVulgar(inches % 12)} in.` : '',
  ]
    .filter(Boolean)
    .join(' ');

/** AC, damage, a mount's speed, a vehicle's block, a bar's size: one line
 * each, as Renderer.item.getRenderedDamageAndProperties joins them (", ",
 * and line breaks inside a vehicle's block). */
export function damageLines(item: ItemData, style: ItemStyle): string[] {
  const parts: string[] = [];
  const abv = typeAbv(item.bardingType || item.type);

  if (item.ac != null) {
    const dexMax =
      abv === 'MA' && item.dexterityMax === undefined ? 2 : item.dexterityMax;
    const addDex =
      item.dexterityMax !== undefined || !['HA', 'S'].includes(abv!);
    const dex = addDex ? ` + Dex${dexMax ? ` (max ${dexMax})` : ''}` : '';
    parts.push(`AC ${abv === 'S' ? '+' : ''}${item.ac}${dex}`);
  }
  if (item.acSpecial != null)
    parts.push(item.ac != null ? item.acSpecial : `AC ${item.acSpecial}`);

  if (item.dmg1)
    parts.push(
      [
        `{@damage ${item.dmg1}}`,
        item.dmgType ? damageTypeName(item.dmgType, style) : '',
      ]
        .filter(Boolean)
        .join(' '),
    );

  if (item.speed != null) parts.push(`Speed: ${item.speed}`);
  if (item.carryingCapacity)
    parts.push(`Carrying Capacity: ${item.carryingCapacity} lb.`);

  const isVehicle = (
    [
      'vehSpeed',
      'capCargo',
      'capPassenger',
      'crew',
      'crewMin',
      'crewMax',
      'vehAc',
      'vehHp',
      'vehDmgThresh',
      'travelCost',
      'shippingCost',
    ] as const
  ).some((k) => item[k]);
  if (isVehicle) {
    const cargo = item.capCargo
      ? `${numberToFractional(item.capCargo)} ton${item.capCargo > 1 ? 's' : ''} cargo`
      : '';
    const passengers = item.capPassenger
      ? `${item.capPassenger} passenger${item.capPassenger === 1 ? '' : 's'}`
      : '';
    const travel = moneyText(item, 'travelCost');
    const shipping = moneyText(item, 'shippingCost');
    const lower = [
      item.crew ? `Crew ${item.crew}` : '',
      item.crewMin && item.crewMax
        ? `Crew ${item.crewMin}-${item.crewMax}`
        : '',
      item.vehAc ? `AC ${item.vehAc}` : '',
      item.vehHp
        ? `HP ${item.vehHp}${item.vehDmgThresh ? `, Damage Threshold ${item.vehDmgThresh}` : ''}`
        : '',
    ]
      .filter(Boolean)
      .join(', ');
    parts.push(
      [
        item.vehSpeed ? `Speed: ${numberToVulgar(item.vehSpeed)} mph` : '',
        cargo || passengers
          ? `Carrying Capacity: ${[cargo, passengers].filter(Boolean).join(', ')}`
          : '',
        travel ? `Personal Travel Cost: ${travel} per mile per passenger` : '',
        shipping ? `Shipping Cost: ${shipping} per 100 pounds per mile` : '',
        lower,
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }

  const bar = item.barDimensions;
  if (bar)
    parts.push(
      [
        bar.l ? `${inchesText(bar.l)} long` : '',
        bar.w ? `${inchesText(bar.w)} wide` : '',
        bar.h ? `${inchesText(bar.h)} thick` : '',
      ]
        .filter(Boolean)
        .join(' × '),
    );

  const text = uppercaseFirst(parts.join(', '));
  return text ? text.split('\n') : [];
}

const propUid = (p: ItemPropertyRef) => (typeof p === 'string' ? p : p.uid);

/** "Finesse, Light, Thrown (range 20/60)", sorted by name, as
 * Renderer.item._getPropertiesText. An unknown property is left out. */
export function propertiesText(
  item: ItemData,
  style: ItemStyle,
  lookups: ItemLookups,
  audit?: Audit,
): string {
  const used = { dmg2: false, range: false };
  const altDmg = () => `alt. {@damage ${item.dmg2}}`;
  const range = () => `range ${item.range} ft.`;
  const nameOfRef = (p: ItemPropertyRef) =>
    lookups.property(propUid(p))?.name || '';
  const parts = [...(item.property ?? [])]
    .sort((a, b) => {
      const x = nameOfRef(a);
      const y = nameOfRef(b);
      return x === y ? 0 : y < x ? 1 : -1;
    })
    .map((p) => {
      const def = lookups.property(propUid(p));
      if (!def) return '';
      const note = typeof p === 'object' && p.note ? ` (${p.note})` : '';
      if (!def.template) return `${def.name}${note}`;
      const name = def.name!.replace(/-/g, '‑');
      const words = applyTemplate(item, def.template, {
        style,
        audit,
        where: `property template ${propUid(p)}`,
        onKey: (k) => {
          if (k === 'item.dmg2') used.dmg2 = true;
          if (k === 'item.range') used.range = true;
        },
        custom: {
          prop_name: () => name,
          prop_name_lower: () => name.toLowerCase(),
          'item.dmg1': () => (item.dmg1 ? `{@damage ${item.dmg1}}` : ''),
          'item.dmg2': () => (item.dmg2 ? `{@damage ${item.dmg2}}` : ''),
          'item.ammoType': () =>
            item.ammoType ? `{@item ${toTitleCase(item.ammoType)}}` : '',
        },
      });
      return `${words}${note}`;
    })
    .filter(Boolean);
  if (!used.dmg2 && item.dmg2) parts.unshift(altDmg());
  if (!used.range && item.range) parts.push(range());
  return uppercaseFirst(parts.join(', '));
}

/** "Mastery: {@itemMastery Sap|XPHB}", as Renderer.item.getRenderedMastery. */
export function masteryText(item: ItemData): string {
  if (!item.mastery) return '';
  const list = item.mastery
    .map((m) =>
      typeof m === 'string'
        ? `{@itemMastery ${m}}`
        : `{@itemMastery ${m.uid}} {@style (${m.note})|small}`,
    )
    .join(', ');
  return `Mastery: ${list}`;
}
