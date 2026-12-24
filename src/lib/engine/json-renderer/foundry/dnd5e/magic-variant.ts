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
 * WHAT THE ENCHANTED ITEM GETS (keys checked in dnd5e 6.1.2)
 *   - A bonus to attack and damage: its magic bonus. One to attack rolls
 *     alone (`bonusWeaponAttack`, when the text gives no damage with it) goes
 *     on its attack (`activities[attack].attack.bonus`), one to damage alone
 *     on `system.damage.bonus`: the magic bonus is always both.
 *   - Dice, damage type, Armor Class, weight, price, properties, a lower
 *     critical hit number, being proficient with it: changes to its fields.
 *   - Light (`light`): a rider on the wielder's token (`token.light.*`, as
 *     dnd5e's own summoned blade of fire has it), on or off as for any item
 *     (`read/item-light.ts`).
 *   - The riders show on the enchanted item only: `flags.dnd5e.riders` on
 *     the variant's own document names them, as dnd5e's
 *     `Item5e#updateRiderFlags` writes it. Without it the variant itself
 *     could cast its spells and gave its bearer what it gives a wielder.
 *   - What the file's side data (or the intake) adds describes the
 *     enchanted item too: `variant-side-data.ts` puts it there.
 *
 * WHAT IT ENCHANTS
 *   From `requires`: any weapon, melee or ranged weapons, simple or
 *   martial, ammunition, any armor or one weight, shields, and weapons
 *   with a property (finesse). dnd5e restricts by item type, category and
 *   property only, so a variant for named base items or kinds is narrowed
 *   as far as those go, and noted: an SRD weapon to its category
 *   ("Longsword": martial melee), SRD armor to its weight, arrows and bolts
 *   to ammunition, a melee kind (swords, axes) to melee weapons and a
 *   ranged one (bows, firearms) to ranged weapons, an instrument or other
 *   tool to its kind, a spellcasting focus to equipment with that property.
 *   A homebrew base item, or a kind dnd5e can't tell (a damage type),
 *   enchants any weapon or armor. One enchant activity takes one item type:
 *   a variant for weapons and ammunition has one for each.
 *
 * REUSE NOTES
 *   - Pure. What a specific item would take from the variant (its name
 *     prefix, bonus, rarity, attunement) is read from `inherits`; the
 *     variant's own fields win.
 */
import { damageTypeName } from '../../item/format.ts';
import type { Entity } from '../entity.ts';
import { slugify } from '../read/class.ts';
import { bonusLimit } from '../read/bonus-limit.ts';
import { parseDice } from '../read/dice.ts';
import {
  bonusIsLimited,
  madeOf,
  readItem,
  saidBonus,
  saidCrit,
} from '../read/item.ts';
import { sentences, strings, untag } from '../read/text.ts';
import { readItemBonuses } from '../read/item-bonuses.ts';
import { readItemSpells } from '../read/item-spells.ts';
import {
  itemText,
  limitedPassages,
  readItemPowers,
} from '../read/item-text.ts';
import { readExtraDamage, type ExtraDamage } from '../read/item-damage.ts';
import {
  activity,
  attackActivity,
  damagePart,
  markMagical,
  type ActivityData,
  type EffectData,
} from './activities.ts';
import { itemDescription } from './item-description.ts';
import { stableId } from './ids.ts';
import { applyUseTimed } from './item-timed.ts';
import {
  itemEffectChanges,
  itemEffects,
  lightChanges,
  lightEffect,
  limitedNotes,
} from './item-effects.ts';
import { itemSpellActivities, settleCasts } from './item-spells.ts';
import {
  extraDamageAttacks,
  hasCharges,
  besideCasts,
  idleNotes,
  turnNotes,
  payment,
  textActivities,
  textOnlyNotes,
  unpaidNote,
  unpaidSaves,
  unreadNotes,
  type TextActivities,
} from './item-text.ts';
import {
  attunementLine,
  homebrewProperty,
  itemUses,
  WEAPON_PROPERTY,
} from './item.ts';
import { baseWeaponCategory, traitKeys } from './traits.ts';
import { FLAG_SCOPE } from './spell.ts';
import type {
  ExportedDocument,
  FoundryExportContext,
  TextReading,
} from './types.ts';

type Raw = Record<string, unknown>;
type Target = 'weapon' | 'equipment' | 'consumable' | 'tool';

/** A generic variant's document id (a journal's `{@item}` link finds it). */
export const variantId = (source: string, name: string): string =>
  stableId(`magicvariant:${source}:${name}`);

/** Whether a record is a generic magic variant (resolved: it has `inherits`). */
export const isGenericVariant = (rec: Entity): boolean =>
  !!rec.inherits && typeof rec.inherits === 'object';

type Restriction = {
  type: Target;
  categories: string[];
  properties: string[];
  /** Nothing says what it is: taken for armor or a weapon by its name. */
  guess?: true;
};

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
  'staff',
];
const RANGED_KINDS = ['bow', 'crossbow', 'firearm', 'net'];
const AMMO_KINDS = [
  'arrow',
  'bolt',
  'bulletFirearm',
  'bulletSling',
  'cellEnergy',
  'needleBlowgun',
];

/** 5etools' types that dnd5e has as tools, by dnd5e's kind of tool. */
const TOOL_TYPES: Record<string, string[]> = {
  AT: ['art'],
  GS: ['game'],
  INS: ['music'],
  T: [],
};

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

/** A tool or instrument named in `requires` ("Lyre"): the kind of tool it
 * is, as dnd5e has it or by its own record. Null for anything else. */
function namedTool(req: Raw, ctx: FoundryExportContext): Restriction | null {
  const [name, source] = String(req.name).split('|');
  const key = traitKeys('tools', name.toLowerCase().trim())?.[0];
  if (key) {
    const [, kind, tool] = key.split(':');
    return out('tool', tool ? [kind] : []);
  }
  const base = ctx.findItem?.(
    name.trim(),
    String(req.source ?? source ?? 'phb').trim(),
  );
  const r = base && readItem(base);
  if (r?.category !== 'tool') return null;
  return out('tool', r.toolKind ? [r.toolKind] : []);
}

/** What dnd5e couldn't narrow as far as 5etools, for one note each. */
type Loose = { narrowed: string[]; open: string[]; extra: string[] };

/** One `requires` alternative as dnd5e's enchant restriction. */
function restriction(
  req: Raw,
  loose: Loose,
  ctx: FoundryExportContext,
): Restriction {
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
    if (code === 'SCF') return take(out('equipment', [], ['foc']), 'type');
    if (TOOL_TYPES[code]) return take(out('tool', TOOL_TYPES[code]), 'type');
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
    // What it also says it is, or a property beside the category.
    if (found.type === 'weapon') {
      used.add('weapon');
      const p =
        typeof req.property === 'string' && !used.has('property')
          ? WEAPON_PROPERTY[req.property.split('|')[0]]
          : undefined;
      if (p) take(Object.assign(found, { properties: [p] }), 'property');
    }
    if (found.type === 'equipment') used.add('armor');
    const rest = keys.filter((k) => !used.has(k));
    loose.extra.push(...rest);
    return found;
  }
  // A named base item or a kind (sword, bow): as far as dnd5e narrows it.
  const name = typeof req.name === 'string' ? req.name : '';
  const kindOf = (k: string): Restriction | null =>
    req[k] !== true
      ? null
      : MELEE_KINDS.includes(k)
        ? out('weapon', MELEE)
        : RANGED_KINDS.includes(k)
          ? out('weapon', RANGED_CATS)
          : AMMO_KINDS.includes(k)
            ? out('consumable', ['ammo'])
            : null;
  const by = name ? 'name' : keys.find(kindOf);
  const narrowed = name
    ? (namedBase(name) ?? namedTool(req, ctx))
    : by
      ? kindOf(by)
      : null;
  const what = (list: string[]) =>
    list.map((k) => (k === 'name' ? name.split('|')[0] : k)).join(', ');
  if (narrowed && by) {
    loose.narrowed.push(what([by]));
    loose.extra.push(...keys.filter((k) => k !== by));
    return narrowed;
  }
  if (keys.length) loose.open.push(what(keys));
  // Armor if it's armor, else a weapon.
  const armor = /armor|plate|mail|breastplate|shirt/i.test(name);
  return { ...out(armor ? 'equipment' : 'weapon'), guess: true };
}

/** The variant's restrictions, merged across its alternatives. */
function restrictions(rec: Entity, notes: string[], ctx: FoundryExportContext) {
  const reqs = (Array.isArray(rec.requires) ? rec.requires : []) as Raw[];
  const loose: Loose = { narrowed: [], open: [], extra: [] };
  const each = reqs.map((r) => restriction(r, loose, ctx));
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
  // An alternative dnd5e knows tells the type before one it doesn't.
  const known = each.filter((r) => !r.guess);
  const types = [...new Set((known.length ? known : each).map((r) => r.type))];
  if (!types.length) types.push('weapon');
  // The document is a weapon when it's for weapons and ammunition both.
  types.sort((a, b) => Number(b === 'weapon') - Number(a === 'weapon'));
  if (rec.excludes)
    notes.push("what it excludes (`excludes`) isn't carried over");
  return types.map((type) => {
    const same = each.filter((r) => r.type === type);
    // An alternative with no category ("any weapon") opens it to all.
    const categories = same.every((r) => r.categories.length)
      ? [...new Set(same.flatMap((r) => r.categories))]
      : [];
    // dnd5e asks for a category and a property at once, so beside categories
    // only a property every alternative asks for counts.
    const all = [...new Set(same.flatMap((r) => r.properties))];
    const properties = categories.length
      ? all.filter((p) => same.every((r) => r.properties.includes(p)))
      : same.every((r) => r.properties.length)
        ? all
        : [];
    return { type, categories, properties };
  });
}

/** The variant's price on top of the base item, in gp, when it has one. */
function addedPrice(rec: Entity): number | null {
  const expr =
    /\[\[baseItem\.value\]\]\s*\+\s*(\d+)|(\d+)\s*\+\s*\[\[baseItem\.value\]\]/.exec(
      String(rec.valueExpression ?? ''),
    );
  if (expr) return Number(expr[1] ?? expr[2]) / 100;
  return typeof rec.value === 'number' ? rec.value / 100 : null;
}

/** What it multiplies the base item's price or weight by, when it does. */
function times(rec: Entity, of: 'value' | 'weight'): string | null {
  const n =
    rec[`${of}Mult`] ??
    new RegExp(`^\\[\\[baseItem\\.${of}\\]\\]\\s*\\*\\s*([\\d.]+)$`).exec(
      String(rec[`${of}Expression`] ?? '').trim(),
    )?.[1];
  return Number(n) > 0 ? String(Number(n)) : null;
}

export const change = (key: string, value: unknown, type: string) => ({
  key,
  value,
  type,
  phase: 'initial',
  priority: null,
});
type Change = ReturnType<typeof change>;

const textOf = (v: Entity): string[] =>
  sentences(untag(strings(v.entries ?? []).join(' ')));

/** "considered proficient with this magic weapon", "considered trained with
 * this armor"; not proficiency with something else it gives, nor only under
 * a condition ("If you are proficient with either…"). */
const PROFICIENT =
  /^(?!if\b).*\b(?:proficient|trained) (?:with|in) (?:this|the|it)\b/i;

/** "+1 bonus to attack and damage rolls": a bonus to attack rolls that is
 * one to damage too, whatever field it was given in. */
const alsoDamage = (v: Entity, n: number): boolean =>
  textOf(v).some((s) =>
    new RegExp(
      `\\+${n} bonus (?:to|on) (?:the |your )?attack(?: rolls?)?(?:,| and) (?:the |your )?damage\\b`,
      'i',
    ).test(s),
  );

const plus = (v: unknown): number => Number.parseInt(String(v ?? ''), 10) || 0;

/**
 * The changes to the enchanted item that a variant's fields state beyond its
 * magic bonus: dice, damage type, Armor Class, weight, price, properties, a
 * bonus to attack or damage alone, a lower critical hit number, proficiency.
 */
function fieldChanges(
  v: Entity,
  type: Target,
  ctx: FoundryExportContext,
  notes: string[],
): Change[] {
  const out: Change[] = [];
  const add = (key: string, value: string, how: string) =>
    out.push(change(key, value, how));
  const weapon = type === 'weapon';

  // A bonus to attack rolls alone, or to damage alone.
  const attack = v.bonusWeapon == null ? plus(v.bonusWeaponAttack) : 0;
  if (attack && !weapon)
    notes.push(
      `its +${attack} to attack rolls alone isn't written: only a weapon has them`,
    );
  else if (attack && !alsoDamage(v, attack))
    add('activities[attack].attack.bonus', String(attack), 'add');
  const damage = v.bonusWeapon == null ? plus(v.bonusWeaponDamage) : 0;
  if (damage && weapon) {
    if (textOf(v).some((s) => /\bminimum of \+?\d+\)?.*\bdamage\b/i.test(s)))
      notes.push(
        `its +${damage} to damage is only the least of what its text adds; not written`,
      );
    else add('system.damage.bonus', String(damage), 'add');
  }
  if (Number(v.critThreshold) > 0 && weapon)
    add(
      'activities[attack].attack.critical.threshold',
      String(v.critThreshold),
      'downgrade',
    );

  // Its own dice and damage type in place of the base weapon's.
  const dice = weapon ? parseDice(untag(String(v.dmg1 ?? ''))) : null;
  if (dice) {
    add('system.damage.base.number', String(dice.number), 'override');
    add('system.damage.base.denomination', String(dice.die), 'override');
  }
  if (weapon && typeof v.dmgType === 'string' && v.dmgType)
    add(
      'system.damage.base.types',
      damageTypeName(v.dmgType, 'classic'),
      'override',
    );
  if (type === 'equipment' && typeof v.ac === 'number')
    add('system.armor.value', String(v.ac), 'override');

  // Properties it gains or loses.
  const codes = (list: unknown) =>
    (Array.isArray(list) ? list : []).map((p) => String(p).split('|')[0]);
  for (const [list, sign] of [
    [[...codes(v.property), ...codes(v.propertyAdd)], ''],
    [codes(v.propertyRemove), '-'],
  ] as const)
    for (const p of new Set(list)) {
      const key = weapon && (WEAPON_PROPERTY[p] ?? homebrewProperty(p, ctx));
      if (key) add('system.properties', `${sign}${key}`, 'add');
      else
        notes.push(
          `dnd5e has no property "${p}", which it ${sign ? 'takes away' : 'gives'}`,
        );
    }
  // dnd5e has them on weapons, and adamantine on armor too.
  for (const metal of madeOf(v))
    if (weapon || (metal === 'adamantine' && type === 'equipment'))
      add('system.properties', metal === 'silvered' ? 'sil' : 'ada', 'add');

  // Armor that loses its Strength requirement or its Stealth disadvantage, or
  // gains one.
  if ('strength' in v && !v.strength) add('system.strength', '0', 'downgrade');
  if (typeof v.stealth === 'boolean' && type === 'equipment')
    add(
      'system.properties',
      v.stealth ? 'stealthDisadvantage' : '-stealthDisadvantage',
      'add',
    );

  if (v.grantsProficiency === true) {
    if (type !== 'consumable' && textOf(v).some((s) => PROFICIENT.test(s)))
      add('system.proficient', '1', 'upgrade');
    else
      notes.push(
        "a proficiency it gives isn't written: its text doesn't give it with the item itself",
      );
  }

  const heavier = times(v, 'weight');
  if (heavier) add('system.weight.value', heavier, 'multiply');
  else if (typeof v.weight === 'number')
    add('system.weight.value', String(v.weight), 'override');
  const dearer = times(v, 'value');
  if (dearer) add('system.price.value', dearer, 'multiply');
  if (typeof v.nameRemove === 'string' && v.nameRemove)
    notes.push(
      `dnd5e can't take "${v.nameRemove.trim()}" off the item's name, as 5etools does`,
    );
  return out;
}

/**
 * Who an enchanted item's own activities are for: whoever is attuned to it,
 * where it asks for that, and not in an antimagic field, as dnd5e's official
 * variants have theirs.
 */
export const riderVisibility = (attunement: unknown) => ({
  requireAttunement: attunement === 'required',
  requireIdentification: true,
  requireMagic: true,
});

/**
 * `flags.dnd5e.riders` for a document whose enchantments have riders, as
 * dnd5e's `Item5e#updateRiderFlags` writes it: it hides them and keeps them
 * from working on the document itself. In place.
 */
export function flagRiders(data: Raw): void {
  const ids = { activity: new Set<string>(), effect: new Set<string>() };
  const acts = ((data.system as Raw).activities ?? {}) as Record<string, Raw>;
  for (const a of Object.values(acts))
    if (a.type === 'enchant')
      for (const e of (a.effects ?? []) as { riders?: Raw }[])
        for (const k of ['activity', 'effect'] as const)
          for (const id of (e.riders?.[k] ?? []) as string[]) ids[k].add(id);
  const riders = Object.fromEntries(
    Object.entries(ids).flatMap(([k, set]) =>
      set.size ? [[k, [...set]]] : [],
    ),
  );
  const flags = { ...((data.flags ?? {}) as Raw) };
  const { riders: _, ...dnd5e } = (flags.dnd5e ?? {}) as Raw;
  if (Object.keys(riders).length) flags.dnd5e = { ...dnd5e, riders };
  else if (Object.keys(dnd5e).length) flags.dnd5e = dnd5e;
  else delete flags.dnd5e;
  data.flags = flags;
}

export function variantToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  // What a specific item takes from the variant lives in `inherits`.
  const v: Entity = { ...((rec.inherits ?? {}) as Raw), ...rec };
  const said = saidBonus(v);
  if (said) v.bonusWeapon = `+${said}`;
  v.critThreshold ??= saidCrit(v) ?? undefined;
  // A bonus to damage alone and a lower critical hit number are changes here
  // (`fieldChanges`), not a weapon's own fields.
  const r = readItem({
    ...v,
    type: undefined,
    critThreshold: undefined,
    bonusWeaponDamage: undefined,
  });
  const name = String(rec.name ?? '');
  const source = String(rec.source ?? r.source);
  const id = variantId(source, name);
  const notes: string[] = [...r.notes];
  const targets = restrictions(rec, notes, ctx);
  const [target] = targets;
  const description =
    attunementLine(r.attunementBy) +
    itemDescription(id, (rec.entries ?? []) as unknown[]);

  // What it does for its wielder, beyond the item's own numbers: a rider.
  // (A weapon's bonus to Armor Class is one, when its text gives it outright.)
  const ac = target.type === 'equipment' ? 0 : plus(v.bonusAc);
  const givesAc =
    ac > 0 &&
    textOf(v).some((s) =>
      new RegExp(
        `\\+${ac} bonus (?:to|on) (?:your )?(?:AC|Armou?r Class)\\b`,
        'i',
      ).test(s),
    );
  if (ac && !givesAc)
    notes.push(
      `its +${ac} to Armor Class isn't written: its text doesn't give it outright`,
    );
  const bonuses = readItemBonuses({
    ...v,
    bonusAc: givesAc ? v.bonusAc : undefined,
    critThreshold: undefined,
  });
  notes.push(...bonuses.notes);
  const riderChanges = itemEffectChanges(bonuses, notes);
  const light = lightEffect(id, name, r.light);
  notes.push(...limitedNotes([...riderChanges, ...lightChanges(r.light)]));
  const riders: EffectData[] = [
    ...itemEffects(id, name, riderChanges, true).map((e) =>
      e.disabled ? e : { ...e, _id: stableId(`${id}:effect:rider`) },
    ),
    ...(light ? [light] : []),
  ];
  riders.forEach(markMagical);

  // Its charges, which the enchantment gives the item it enchants; rolled
  // ones ("1d3 charges") are rolled once (`readItem`).
  if (v.charges != null && r.charges == null)
    notes.push(`its charges (${String(v.charges)}) aren't a number`);
  // Its spells: cast activities the enchantment adds, on those charges or
  // each on its own uses ("1/day"), as dnd5e's official modules have them.
  const spells = itemSpellActivities(id, readItemSpells(v), ctx, 1, true);
  notes.push(...spells.notes);
  // Else the uses its text limits it to ("can't be used again until the next
  // dawn"), unless that's the count its spells already have.
  const usesLimited =
    r.limit &&
    target.type !== 'consumable' &&
    (r.limit.apart ||
      !spells.activities.some((a) => (a.uses as { max?: string })?.max));
  let uses =
    r.charges != null || usesLimited ? itemUses(r, target.type, notes) : null;
  // What its text has the enchanted item do (`item-text.ts`).
  const extra = extraDamage(
    id,
    name,
    v,
    target.type,
    ctx,
    1 + spells.activities.length,
  );
  let text: TextActivities | undefined;
  if (!ctx.sideDataActivities) {
    const read = readItemPowers(v, {
      dealt: extra.readings.map((t) => t.quote),
    });
    const taken = spells.activities.some((a) =>
      (a.consumption as { targets: { type: string }[] }).targets.some(
        (t) => t.type === 'itemUses',
      ),
    );
    const turn = uses?.recovery?.[0]?.period === 'turn';
    const given = besideCasts(read.powers, spells.activities);
    const unpaid = unpaidSaves(given, {
      max: uses?.max ?? '',
      turn,
      stated: r.charges == null && r.uses == null,
      taken,
    });
    const powers = given.filter((p) => !unpaid.includes(p));
    notes.push(
      ...unreadNotes([...read.unread, ...unpaid.map(unpaidNote)]),
      ...textOnlyNotes(read.noted),
    );
    const pay = payment(powers, {
      charges: hasCharges(r, itemText(v)),
      max: uses?.max ?? '',
      turn,
      limited: limitedPassages(v),
      taken,
    });
    text = textActivities(
      id,
      powers,
      r,
      ctx,
      1 + spells.activities.length + extra.riders.length,
      { ...pay, itself: false },
    );
    notes.push(...text.notes);
    // What a button gives for a time; not what the enchanted item always has.
    if (!ctx.sideDataAdds) {
      const timed = applyUseTimed(
        id,
        name,
        v,
        Object.fromEntries(text.activities.map((a) => [a._id, a])),
        { effects: riders, notes, uses: text.readings },
      );
      riders.splice(
        0,
        riders.length,
        ...timed.effects.filter((e) => e.transfer),
      );
      text.effects.push(...timed.effects.filter((e) => !e.transfer));
      text.readings.push(...timed.readings);
      notes.splice(0, notes.length, ...timed.notes);
    }
    if (pay.own) uses = null;
    if (powers.length)
      notes.push(
        ...idleNotes(v, notes, uses, [
          ...spells.activities,
          ...text.activities,
        ]),
      );
    notes.push(
      ...turnNotes(v, notes, uses, [...spells.activities, ...text.activities]),
    );
  }
  // Its spells nothing pays for yet, beside what its text has it do.
  if (!ctx.sideDataActivities && spells.of.size) {
    const all = [...spells.activities, ...(text?.activities ?? [])];
    const settled = settleCasts(v, spells.of, {
      activities: Object.fromEntries(all.map((a) => [a._id, a])),
      uses: (uses ?? undefined) as never,
      stated: r.charges == null && r.uses == null,
      consumed: target.type === 'consumable',
      notes,
    });
    spells.activities = spells.activities.map((a) => settled.activities[a._id]);
    uses = settled.uses?.max ? (settled.uses as typeof uses) : null;
    notes.push(...settled.notes);
  }
  const added = [
    ...spells.activities,
    ...extra.riders,
    ...(text?.activities ?? []),
  ];
  for (const a of added) a.visibility = riderVisibility(r.attunement);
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
  // A bonus given to attack rolls alone is the magic bonus when the text gives
  // it to damage too.
  const attack = plus(v.bonusWeaponAttack);
  const stated =
    target.type === 'equipment'
      ? Number.parseInt(String(v.bonusAc ?? ''), 10)
      : Number.parseInt(
          String(
            v.bonusWeapon ??
              (attack && alsoDamage(v, attack) ? v.bonusWeaponAttack : ''),
          ),
          10,
        );
  const limited = bonusIsLimited(
    v,
    target.type === 'equipment' ? 'ac' : 'weapon',
  );
  if (limited && target.type === 'equipment')
    notes.push(
      `its +${stated} holds only against or while something, so it isn't written as the item's own bonus`,
    );
  const bonus = limited ? NaN : stated;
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
    ...(r.rarity ? [change('system.rarities', r.rarity, 'override')] : []),
    change('system.description.value', `{}<hr>${description}`, 'override'),
    change('system.properties', 'mgc', 'add'),
    ...(r.attunement
      ? [change('system.attunement', r.attunement, 'override')]
      : []),
    ...fieldChanges(v, target.type, ctx, notes),
    ...extra.changes,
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
  // One enchant activity for each type of item it enchants.
  const kinds = {
    weapon: 'Weapon',
    equipment: 'Equipment',
    consumable: 'Ammunition',
    tool: 'Tool',
  };
  const enchants = targets.map((to, i): ActivityData => {
    const act = activity('enchant', i, {
      ownerId: i ? `${id}:enchant` : id,
      activation: { type: '', value: null },
    });
    if (targets.length > 1) act.name = `Enchant ${kinds[to.type]}`;
    act.effects = [
      {
        _id: enchantment._id,
        riders: {
          activity: added.map((a) => a._id),
          effect: riders.map((e) => e._id),
          item: [],
        },
      },
    ];
    act.enchant = { identifier: '' };
    act.restrictions = {
      allowMagical: false,
      type: to.type,
      categories: to.categories,
      properties: to.properties,
    };
    return act;
  });

  const doc: ExportedDocument = {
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
        // One for ammunition or a kind of tool is filed as that kind.
        ...(['consumable', 'tool'].includes(target.type) &&
          target.categories.length === 1 && {
            type: { value: target.categories[0] },
          }),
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
        // A limit its text states is the enchanted item's alone; charges are
        // also what its own spells here spend.
        ...(uses && r.charges != null && { uses }),
        activities: Object.fromEntries(
          [...enchants, ...added].map((a) => [a._id, a]),
        ),
      },
      effects: [enchantment, ...riders, ...(text?.effects ?? [])],
      flags: {
        [FLAG_SCOPE]: { source, name, exporter: 'magicvariant@1' },
      },
    },
  };
  (text?.effects ?? []).forEach(markMagical);
  flagRiders(doc.data);
  const fromText: TextReading[] = [
    ...(bonuses.standing?.quotes ?? []).map((quote) => ({
      what: 'effect' as const,
      effect: stableId(`${id}:effect:rider`),
      quote,
    })),
    ...extra.readings.map((t) =>
      t.field ? { ...t, effect: enchantment._id } : t,
    ),
    ...(text?.readings ?? []),
  ];
  if (fromText.length) doc.fromText = fromText;
  return doc;
}

/** Damage that takes the place of what always applies, as what it adds to it
 * ("1d6, or 2d6 against Undead": 1d6 more): the attack that rolls it has the
 * other already. None when the dice differ, which adding can't give. */
function overAlways(e: ExtraDamage, always: ExtraDamage[]): ExtraDamage[] {
  if (!e.instead) return [e];
  const [base] = always;
  const more = Number(e.roll.number) - Number(base?.roll.number);
  return base &&
    more > 0 &&
    e.roll.die === base.roll.die &&
    !e.roll.bonus &&
    !base.roll.bonus &&
    e.roll.types.join() === base.roll.types.join()
    ? [{ ...e, roll: { ...e.roll, number: more } }]
    : [];
}

/**
 * The damage a variant's text adds to the weapon's own: on every attack of
 * the enchanted weapon as a change (what dnd5e's own variants do with
 * `system.damage.parts`, which would add it to the saves they bring too), or
 * as a second attack it gains, named for the only hits that deal it.
 * Ammunition has no attack: its own damage, which dnd5e adds to the attack
 * that fires it, is set instead.
 */
function extraDamage(
  id: string,
  name: string,
  v: Entity,
  type: Target,
  ctx: FoundryExportContext,
  first: number,
): { changes: Change[]; riders: ActivityData[]; readings: TextReading[] } {
  const ammo = type === 'consumable';
  const extras =
    (ammo || type === 'weapon') && !ctx.sideDataActivities
      ? readExtraDamage(v)
      : [];
  const always = extras.filter((e) => !e.when);
  const readings: TextReading[] = always.map((e) => ({
    what: 'damage',
    field: ammo ? 'system.damage.base' : 'activities[attack].damage.parts',
    quote: e.quote,
  }));
  if (ammo) {
    // One damage is all it has, and nothing tells its targets apart.
    if (extras.length !== 1 || !always.length)
      return { changes: [], riders: [], readings: [] };
    const { number, denomination, bonus, types } = damagePart(always[0].roll);
    const set = (key: string, value: string) =>
      change(`system.damage.base.${key}`, value, 'override');
    return {
      changes: [
        set('number', String(number)),
        set('denomination', String(denomination)),
        ...(bonus ? [set('bonus', bonus)] : []),
        ...types.map((t) => change('system.damage.base.types', t, 'add')),
      ],
      riders: [],
      readings,
    };
  }
  // The change reaches the attacks it gains too, so they hold only their own.
  const attacks = extraDamageAttacks(
    id,
    name,
    extras.filter((e) => e.when).flatMap((e) => overAlways(e, always)),
    attackActivity(
      0,
      { ownerId: id, activation: { type: 'action', value: null } },
      '',
      '',
      [],
    ),
    first,
  );
  return {
    changes: always.map((e) =>
      change('activities[attack].damage.parts', damagePart(e.roll), 'add'),
    ),
    riders: attacks.more,
    readings: [...readings, ...attacks.readings],
  };
}
