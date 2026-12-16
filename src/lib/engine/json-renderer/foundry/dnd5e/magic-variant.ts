// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/magic-variant.ts — a generic magic variant ("+1
 * Weapon", a flame-wreathed blade any sword can become) as a dnd5e item
 * that enchants another.
 *
 * INTENT
 *   5etools makes a specific item for every base item a generic variant
 *   fits; dnd5e instead keeps one document per generic variant with an
 *   enchant activity, which a player uses on an item they own to make it
 *   the magic one (decision 40). This writes that: the variant's text, its
 *   rarity, and one enchantment effect that renames the item ("+1 {}"),
 *   sets its magic bonus, rarity, attunement and description, marks it
 *   magical and adds the variant's price; what the variant gives its
 *   wielder (a resistance, a bonus to saves) rides along as an effect the
 *   enchantment adds. Charges and the spells the variant casts go as
 *   dnd5e's own official modules write them: the enchantment sets the
 *   item's uses (`system.uses.max` and its recovery), and each spell is a
 *   cast activity on the variant that the enchantment adds as a rider,
 *   spending those charges (or its own uses, "1/day").
 *
 * WHAT IT ENCHANTS
 *   From `requires`: any weapon, melee or ranged weapons, simple or
 *   martial, ammunition, any armor or one weight, shields, and weapons
 *   with a property (finesse). dnd5e restricts by item type, category and
 *   property only, so a variant for named base items or kinds is narrowed
 *   as far as those go, and noted: an SRD weapon to its category
 *   ("Longsword": martial melee), SRD armor to its weight, arrows and bolts
 *   to ammunition, a melee kind (swords, axes) to melee weapons and a
 *   ranged one (bows, firearms) to ranged weapons. A homebrew base item,
 *   or a kind dnd5e can't tell (a damage type, a focus), enchants any
 *   weapon or armor.
 *
 * REUSE NOTES
 *   - Pure. What a specific item would take from the variant (its name
 *     prefix, bonus, rarity, attunement) is read from `inherits`; the
 *     variant's own fields win.
 */
import { renderEntry } from '../../api/index.ts';
import type { Entity } from '../entity.ts';
import { slugify } from '../read/class.ts';
import { readItem } from '../read/item.ts';
import { untag } from '../read/text.ts';
import { readItemBonuses } from '../read/item-bonuses.ts';
import { readItemSpells } from '../read/item-spells.ts';
import { activity, type EffectData } from './activities.ts';
import { stableId } from './ids.ts';
import { itemEffect, itemEffectChanges } from './item-effects.ts';
import { itemSpellActivities } from './item-spells.ts';
import { itemUses, WEAPON_PROPERTY } from './item.ts';
import { baseWeaponCategory } from './traits.ts';
import { FLAG_SCOPE } from './spell.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

type Raw = Record<string, unknown>;
type Target = 'weapon' | 'equipment' | 'consumable';

/** Whether a record is a generic magic variant (resolved: it has `inherits`). */
/** A generic variant's document id (a journal's `{@item}` link finds it). */
export const variantId = (source: string, name: string): string =>
  stableId(`magicvariant:${source}:${name}`);

export const isGenericVariant = (rec: Entity): boolean =>
  !!rec.inherits && typeof rec.inherits === 'object';

type Restriction = { type: Target; categories: string[]; properties: string[] };

const out = (
  type: Target,
  categories: string[] = [],
  properties: string[] = [],
): Restriction => ({ type, categories, properties });

/** The SRD's ranged weapons (the rest of its weapons are melee). */
const RANGED = new Set([
  'dart',
  'sling',
  'shortbow',
  'light crossbow',
  'blowgun',
  'hand crossbow',
  'heavy crossbow',
  'longbow',
  'musket',
  'net',
  'pistol',
]);

/** The SRD's armor by weight, named without " armor". */
const ARMOR_WEIGHT: Record<string, string> = {
  padded: 'light',
  leather: 'light',
  'studded leather': 'light',
  hide: 'medium',
  'chain shirt': 'medium',
  'scale mail': 'medium',
  breastplate: 'medium',
  'half plate': 'medium',
  'ring mail': 'heavy',
  'chain mail': 'heavy',
  splint: 'heavy',
  plate: 'heavy',
};

const AMMO_NAMES = new Set([
  'arrow',
  'arrows',
  'bolt',
  'bolts',
  'crossbow bolt',
  'blowgun needle',
  'needle',
  'sling bullet',
]);

/** Kinds 5etools flags base items with that are melee or ranged weapons
 * whatever else they are. */
const MELEE_KINDS = [
  'sword',
  'axe',
  'hammer',
  'polearm',
  'dagger',
  'club',
  'mace',
  'spear',
  'rapier',
  'lance',
];
const RANGED_KINDS = ['bow', 'crossbow', 'firearm', 'bulletFirearm'];
const AMMO_KINDS = ['arrow', 'bolt'];

const MELEE = ['simpleM', 'martialM'];
const RANGED_CATS = ['simpleR', 'martialR'];

/** A base item named in `requires` ("Longsword", "Plate Armor"), when it's
 * one the SRD defines: the restriction its category gives. */
function namedBase(name: string): Restriction | null {
  const n = name.split('|')[0].toLowerCase().trim();
  const cat = baseWeaponCategory(n);
  if (cat) return out('weapon', [`${cat}${RANGED.has(n) ? 'R' : 'M'}`]);
  const weight = ARMOR_WEIGHT[n.replace(/ armor$/, '')];
  if (weight) return out('equipment', [weight]);
  if (n === 'shield') return out('equipment', ['shield']);
  if (AMMO_NAMES.has(n)) return out('consumable', ['ammo']);
  return null;
}

/** What dnd5e couldn't narrow as far as 5etools, for one note each. */
type Loose = { narrowed: string[]; open: string[]; extra: string[] };

/** One `requires` alternative as dnd5e's enchant restriction. */
function restriction(req: Raw, loose: Loose): Restriction {
  const keys = Object.keys(req).filter((k) => k !== 'source');
  const code = String(req.type ?? '').split('|')[0];
  // The keys the restriction took in; the rest are noted.
  const used = new Set<string>();
  const take = (r: Restriction, ...ks: string[]) => {
    ks.forEach((k) => used.add(k));
    return r;
  };
  const found = ((): Restriction | null => {
    if (code === 'M') return take(out('weapon', MELEE), 'type');
    if (code === 'R') return take(out('weapon', RANGED_CATS), 'type');
    if (code === 'A' || code === 'AF')
      return take(out('consumable', ['ammo']), 'type');
    if (code === 'LA') return take(out('equipment', ['light']), 'type');
    if (code === 'MA') return take(out('equipment', ['medium']), 'type');
    if (code === 'HA') return take(out('equipment', ['heavy']), 'type');
    if (code === 'S') return take(out('equipment', ['shield']), 'type');
    if (req.armor === true)
      return take(out('equipment', ['light', 'medium', 'heavy']), 'armor');
    if (req.weaponCategory === 'simple')
      return take(out('weapon', ['simpleM', 'simpleR']), 'weaponCategory');
    if (req.weaponCategory === 'martial')
      return take(out('weapon', ['martialM', 'martialR']), 'weaponCategory');
    if (typeof req.property === 'string') {
      const p = WEAPON_PROPERTY[req.property.split('|')[0]];
      if (p) return take(out('weapon', [], [p]), 'property');
    }
    if (req.weapon === true) return take(out('weapon'), 'weapon');
    return null;
  })();
  if (found) {
    const rest = keys.filter((k) => !used.has(k));
    loose.extra.push(...rest);
    return found;
  }
  // A named base item or a kind (sword, bow): as far as dnd5e narrows it.
  const name = typeof req.name === 'string' ? req.name : '';
  const narrowed = name
    ? namedBase(name)
    : keys.length === 1 && req[keys[0]] === true
      ? MELEE_KINDS.includes(keys[0])
        ? out('weapon', MELEE)
        : RANGED_KINDS.includes(keys[0])
          ? out('weapon', RANGED_CATS)
          : AMMO_KINDS.includes(keys[0])
            ? out('consumable', ['ammo'])
            : null
      : null;
  const what = keys
    .map((k) => (k === 'name' ? name.split('|')[0] : k))
    .join(', ');
  if (narrowed) {
    loose.narrowed.push(what);
    return narrowed;
  }
  if (keys.length) loose.open.push(what);
  // Armor if it's armor, else a weapon.
  return /armor|plate|mail|breastplate|shirt/i.test(name)
    ? out('equipment')
    : out('weapon');
}

/** The variant's restrictions, merged across its alternatives. */
function restrictions(rec: Entity, notes: string[]) {
  const reqs = (Array.isArray(rec.requires) ? rec.requires : []) as Raw[];
  const loose: Loose = { narrowed: [], open: [], extra: [] };
  const each = reqs.map((r) => restriction(r, loose));
  const list = (l: string[]) => [...new Set(l)].join(', ');
  if (loose.narrowed.length)
    notes.push(
      `it enchants only ${list(loose.narrowed)} in 5etools; dnd5e narrows it only to their category`,
    );
  if (loose.open.length)
    notes.push(
      `it enchants only ${list(loose.open)} in 5etools; dnd5e can't narrow it so far`,
    );
  if (loose.extra.length)
    notes.push(
      `it also requires ${list(loose.extra)} in 5etools; dnd5e can't narrow it so far`,
    );
  const type = each[0]?.type ?? 'weapon';
  if (each.some((r) => r.type !== type))
    notes.push(
      'it enchants more than one kind of item; dnd5e takes one: the first',
    );
  const same = each.filter((r) => r.type === type);
  // An alternative with no category ("any weapon") opens it to all.
  const categories = same.some(
    (r) => !r.categories.length && !r.properties.length,
  )
    ? []
    : [...new Set(same.flatMap((r) => r.categories))];
  const properties = categories.length
    ? []
    : [...new Set(same.flatMap((r) => r.properties))];
  if (rec.excludes)
    notes.push("what it excludes (`excludes`) isn't carried over");
  return { type, categories, properties };
}

/** The most a roll of charges gives: "{@dice 1d8 + 1}" is 9. */
function mostRolled(v: unknown): number | null {
  const m = /^(\d+)d(\d+)\s*(?:([+-])\s*(\d+))?$/.exec(
    untag(String(v ?? '')).trim(),
  );
  if (!m) return null;
  const add = m[3] ? Number(`${m[3]}${m[4]}`) : 0;
  return Number(m[1]) * Number(m[2]) + add;
}

/** The variant's price on top of the base item, in gp, when it has one. */
function addedPrice(rec: Entity): number | null {
  const expr = /\[\[baseItem\.value\]\]\s*\+\s*(\d+)/.exec(
    String(rec.valueExpression ?? ''),
  );
  if (expr) return Number(expr[1]) / 100;
  return typeof rec.value === 'number' ? rec.value / 100 : null;
}

const change = (key: string, value: unknown, type: string) => ({
  key,
  value,
  type,
  phase: 'initial',
  priority: null,
});

export function variantToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  // What a specific item takes from the variant lives in `inherits`.
  const v: Entity = { ...((rec.inherits ?? {}) as Raw), ...rec };
  const r = readItem({ ...v, type: undefined });
  const name = String(rec.name ?? '');
  const source = String(rec.source ?? r.source);
  const id = variantId(source, name);
  const notes: string[] = [...r.notes];
  const target = restrictions(rec, notes);
  const description = renderEntry((rec.entries ?? []) as never, 'foundry');

  // What it does for its wielder, beyond the item's own numbers: a rider.
  const bonuses = readItemBonuses({ ...v, bonusAc: undefined });
  notes.push(...bonuses.notes);
  const riderChanges = itemEffectChanges(bonuses, notes);
  const riders: EffectData[] = riderChanges.length
    ? [
        {
          ...itemEffect(id, name, riderChanges, true),
          _id: stableId(`${id}:effect:rider`),
        },
      ]
    : [];

  // Its charges, which the enchantment gives the item it enchants. Rolled
  // ones ("1d3 charges") are the most the roll gives, as dnd5e's own are.
  const rolled = r.charges == null ? mostRolled(v.charges) : null;
  if (rolled != null)
    notes.push(
      `its charges are rolled (${untag(String(v.charges))}); written as the most the roll gives, ${rolled}`,
    );
  else if (v.charges != null && r.charges == null)
    notes.push(`its charges (${String(v.charges)}) aren't a number`);
  const charged =
    rolled != null ? readItem({ ...v, type: undefined, charges: rolled }) : r;
  const uses =
    charged.charges != null ? itemUses(charged, target.type, notes) : null;
  // Its spells: cast activities the enchantment adds, on those charges or
  // each on its own uses ("1/day"), as dnd5e's official modules have them.
  const spells = itemSpellActivities(id, readItemSpells(v), ctx, 1, true);
  notes.push(...spells.notes);
  if (
    !uses &&
    spells.activities.some((a) =>
      (a.consumption as { targets: { type: string }[] }).targets.some(
        (t) => t.type === 'itemUses',
      ),
    )
  )
    notes.push('its spells cost charges, but it has none');

  const prefix = String(v.namePrefix ?? '');
  const suffix = String(v.nameSuffix ?? '');
  const bonus =
    target.type === 'equipment'
      ? Number.parseInt(String(v.bonusAc ?? ''), 10)
      : Number.parseInt(String(v.bonusWeapon ?? ''), 10);
  const bonusKey =
    target.type === 'equipment'
      ? 'system.armor.magicalBonus'
      : 'system.magicalBonus';
  const price = addedPrice(v);
  const changes = [
    change('name', `${prefix}{}${suffix}`, 'override'),
    ...(Number.isFinite(bonus)
      ? [change(bonusKey, String(bonus), 'upgrade')]
      : []),
    ...(r.rarity ? [change('system.rarity', r.rarity, 'override')] : []),
    change('system.description.value', `{}<hr>${description}`, 'override'),
    change('system.properties', 'mgc', 'add'),
    ...(r.attunement
      ? [change('system.attunement', r.attunement, 'override')]
      : []),
    // Armor that loses its Strength requirement or its Stealth disadvantage.
    ...('strength' in v && !v.strength
      ? [change('system.strength', '0', 'downgrade')]
      : []),
    ...(v.stealth === false
      ? [change('system.properties', '-stealthDisadvantage', 'add')]
      : []),
    ...(price
      ? [
          change('system.price.value', String(price), 'add'),
          change('system.price.denomination', 'gp', 'override'),
        ]
      : []),
    ...(uses
      ? [
          change('system.uses.max', uses.max, 'override'),
          change('system.uses.recovery', uses.recovery, 'override'),
        ]
      : []),
  ];
  const enchantment: EffectData = {
    _id: stableId(`${id}:effect:enchantment`),
    name,
    type: 'enchantment',
    system: { changes },
    transfer: true,
    disabled: true,
    statuses: [],
  };
  const act = activity('enchant' as never, 0, {
    ownerId: id,
    activation: { type: '', value: null },
  });
  act.effects = [
    {
      _id: enchantment._id,
      riders: {
        activity: spells.activities.map((a) => a._id),
        effect: riders.map((e) => e._id),
        item: [],
      },
    },
  ];
  act.enchant = { identifier: '' };
  act.restrictions = {
    allowMagical: false,
    type: target.type,
    categories: target.categories,
    properties: target.properties,
  };

  return {
    name,
    notes,
    data: {
      _id: id,
      name,
      type: target.type,
      system: {
        description: { value: description, chat: '' },
        source: {
          book: ctx.source.abbreviation || ctx.source.json,
          page: r.page != null ? String(r.page) : '',
          custom: '',
          rules: ctx.rules,
          revision: 1,
          license: '',
        },
        identifier: slugify(name),
        rarity: r.rarity,
        attunement: r.attunement,
        properties: ['mgc'],
        // The variant's own price is what it adds to the item it enchants.
        price: { value: price ?? 0, denomination: 'gp' },
        ...(Number.isFinite(bonus)
          ? target.type === 'equipment'
            ? { armor: { magicalBonus: bonus } }
            : { magicalBonus: bonus }
          : {}),
        ...(uses && { uses }),
        activities: Object.fromEntries(
          [act, ...spells.activities].map((a) => [a._id, a]),
        ),
      },
      effects: [enchantment, ...riders],
      flags: {
        [FLAG_SCOPE]: { source, name, exporter: 'magicvariant@1' },
      },
    },
  };
}
