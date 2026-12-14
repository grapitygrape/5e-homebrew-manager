// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/creature-items.ts — a creature's traits and actions as
 * the items on a dnd5e NPC actor.
 *
 * INTENT
 *   As dnd5e's monster compendium has them: a trait is a `feat` item
 *   (monster feature, the `trait` property) with no activity; an attack
 *   that isn't a spell is a natural `weapon` whose first damage roll is its
 *   base damage, with an attack activity that adds the rest; any other
 *   action is a `feat` with a save activity (its DC, damage and what a
 *   success does, its area) or a utility one. Bonus actions, reactions and
 *   legendary actions are activated that way; a legendary action spends
 *   legendary actions, Legendary Resistance spends its own uses, and a
 *   recharge or so-many-a-day limit becomes the item's uses.
 *
 *   Damage that depends on how an attack hits ("or … if it had Advantage",
 *   "takes an extra …") is an attack activity of its own; two-handed
 *   damage is the weapon's versatile damage; what an attack or save goes
 *   on dealing each turn is a damage activity ("Ongoing Damage").
 *
 * REUSE NOTES
 *   - The to-hit and damage bonuses match the stat block: the weapon uses
 *     the ability that gives the printed bonus (Strength or Dexterity
 *     first, then the one that also gives the damage bonus), written out,
 *     and any difference is a bonus of its own. A ranged-only weapon says
 *     so; dnd5e takes any other as melee.
 *   - A damage bonus that is the activity's ability modifier says `@mod`,
 *     as the monster compendium writes it. A save's DC is worked out from
 *     an ability only when that ability gives both the DC and the damage
 *     bonus.
 *   - A flat amount ("1 Piercing damage") is a part with no dice, and an
 *     attack whose first roll is one doesn't roll the weapon's damage (which
 *     would add the ability modifier).
 */
import { renderEntry } from '../../api/index.ts';
import type { CreatureReading } from '../read/creature.ts';
import type { FeatureReading } from '../read/creature-feature.ts';
import type { Roll } from '../read/dice.ts';
import { slugify } from '../read/class.ts';
import {
  activity,
  attackActivity,
  damageActivity,
  damagePart,
  healActivity,
  escapeActivity,
  saveActivity,
  utilityActivity,
  type ActivityData,
  type DamagePart,
} from './activities.ts';
import { stableId } from './ids.ts';
import { findInCompendium, linksOn } from './links.ts';
import type { FoundryExportContext } from './types.ts';

const mod = (score: number) => Math.floor((score - 10) / 2);
const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

/** dnd5e's template types, where the name differs. */
const AREA: Record<string, string> = { emanation: 'radius' };

const ACTIVATION: Record<FeatureReading['kind'], string> = {
  trait: '',
  action: 'action',
  bonus: 'bonus',
  reaction: 'reaction',
  legendary: 'legendary',
  mythic: 'mythic',
};

/** A roll as a damage part; a flat amount ("1 Piercing") as a bonus alone. */
function part(roll: Roll): DamagePart {
  const p = damagePart(roll);
  return roll.die ? p : { ...p, number: null, denomination: 0 };
}

/** A part whose bonus is the activity's ability modifier says `@mod`. */
function withMod(p: DamagePart, abilityMod: number | null): DamagePart {
  return abilityMod && p.bonus !== '' && Number(p.bonus) === abilityMod
    ? { ...p, bonus: '@mod' }
    : p;
}

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
type AbilityKey = (typeof ABILITIES)[number];

type Source = Record<string, unknown>;

export interface FeatureItems {
  items: Record<string, unknown>[];
  /** Legendary Resistance's uses a day, when it has it. */
  legendaryResistance: number;
  notes: string[];
}

/** Every trait and action as an item. */
export function featureItems(
  actorId: string,
  r: CreatureReading,
  features: FeatureReading[],
  source: Source,
  ctx: FoundryExportContext,
): FeatureItems {
  const notes: string[] = [];
  let legendaryResistance = 0;
  const seen = new Set<string>();
  const items = features.map((f) => {
    // Two features of one name (a form's version of an action) keep apart.
    let key = `${actorId}:item:${f.kind}:${f.name}`;
    while (seen.has(key)) key += "'";
    seen.add(key);
    const id = stableId(key);
    notes.push(...f.notes);
    const activation = {
      type: ACTIVATION[f.kind],
      value:
        f.kind === 'legendary' || f.kind === 'mythic' ? (f.cost ?? 1) : null,
    };
    const base = { ownerId: id, activation };
    const consume = (a: ActivityData): ActivityData => {
      const targets = [];
      if (f.kind === 'legendary')
        targets.push({
          type: 'attribute',
          target: 'resources.legact.value',
          value: String(f.cost ?? 1),
          scaling: {},
        });
      if (f.legendaryResistance)
        targets.push({
          type: 'attribute',
          target: 'resources.legres.value',
          value: '1',
          scaling: {},
        });
      else if (f.recharge || f.perDay)
        targets.push({ type: 'itemUses', target: '', value: '1', scaling: {} });
      if (targets.length)
        a.consumption = { ...(a.consumption as object), targets };
      return a;
    };

    const activities: ActivityData[] = [];
    /** The saving throw it forces (after an attack: on a hit). */
    const save = (n: number): ActivityData => {
      const sv = f.save!;
      // A trait's save happens when it says ("when it dies").
      const a = saveActivity(
        n,
        f.kind === 'trait'
          ? {
              ...base,
              activation: { type: f.timing ?? 'special', value: null },
            }
          : base,
        sv.abilities,
        sv.onSave,
        sv.damage.map(part),
        [],
      );
      // The ability both the DC and the damage bonus come from, when one
      // does: the DC is worked out from it and the damage says `@mod`.
      const bonuses = sv.damage.filter((d) => d.die && d.bonus !== '');
      const from =
        sv.dc != null && bonuses.length
          ? ABILITIES.find(
              (k) =>
                8 + r.pb + mod(r.abilities[k]) === sv.dc &&
                bonuses.every((d) => Number(d.bonus) === mod(r.abilities[k])),
            )
          : undefined;
      (a.save as Record<string, unknown>).dc = from
        ? { calculation: from, formula: '' }
        : { calculation: '', formula: sv.dc != null ? String(sv.dc) : '' };
      if (from)
        (a.damage as { parts: DamagePart[] }).parts = sv.damage.map((d) =>
          withMod(part(d), mod(r.abilities[from])),
        );
      if (f.area)
        (a.target as Record<string, unknown>).template = {
          type: AREA[f.area.shape] ?? f.area.shape,
          size: String(f.area.size),
          ...(f.area.width != null && { width: String(f.area.width) }),
          units: 'ft',
          contiguous: false,
        };
      return a;
    };
    let weapon: Record<string, unknown> | undefined;
    const atk = f.attack;
    if (atk && !atk.spell) {
      // A natural weapon: its first roll is the weapon's own damage. Its
      // ability is the one that gives the printed to-hit (Strength or
      // Dexterity first), and of those the one that gives the damage bonus.
      const ranged = atk.ranged && !atk.melee;
      const dflt = ranged ? 'dex' : 'str';
      const order: AbilityKey[] = [
        dflt,
        ranged ? 'str' : 'dex',
        'con',
        'int',
        'wis',
        'cha',
      ];
      const [first, ...rest] = atk.damage;
      const hits = order.filter(
        (k) => atk.bonus != null && mod(r.abilities[k]) + r.pb === atk.bonus,
      );
      const pick =
        hits.find(
          (k) => first?.die && Number(first.bonus || 0) === mod(r.abilities[k]),
        ) ?? hits[0];
      const ability = pick ?? dflt;
      const abilityMod = mod(r.abilities[ability]);
      // A flat first roll ("1 Piercing damage") gets no ability modifier:
      // it is a part of its own and the weapon's damage isn't rolled.
      const flat = first && !first.die;
      const baseBonus =
        first && first.die ? Number(first.bonus || 0) - abilityMod : 0;
      const restParts = rest.map((d) => withMod(part(d), abilityMod));
      const extra = flat ? [part(first), ...restParts] : restParts;
      // Melee is dnd5e's default; a ranged-only attack says so.
      const attackWith = (n: number, parts: DamagePart[]) => {
        const a = attackActivity(n, base, ranged ? 'ranged' : '', '', parts);
        const attack = a.attack as Record<string, unknown>;
        attack.ability = ability;
        if (!pick && atk.bonus != null)
          attack.bonus = signed(atk.bonus - (abilityMod + r.pb));
        return a;
      };
      const a = attackWith(0, extra);
      if (flat) (a.damage as Record<string, unknown>).includeBase = false;
      activities.push(consume(a));
      // Two-handed damage is the weapon's versatile damage, as dnd5e's
      // weapons have it; other damage that depends on how it hits is an
      // attack of its own.
      const two = (atk.variants ?? []).find(
        (v) =>
          v.versatile &&
          v.damage.length === 1 &&
          v.damage[0].die &&
          first?.die &&
          v.damage[0].bonus === first.bonus,
      );
      for (const v of atk.variants ?? []) {
        if (v === two) continue;
        const parts = v.damage.map((d) => withMod(part(d), abilityMod));
        const va = attackWith(
          activities.length,
          v.replace ? [...parts, ...restParts] : [...extra, ...parts],
        );
        va.name = v.name;
        if (v.replace || flat)
          (va.damage as Record<string, unknown>).includeBase = false;
        activities.push(consume(va));
      }
      if (f.save) activities.push(save(activities.length));
      weapon = {
        type: { value: 'natural', baseItem: '' },
        damage: {
          base:
            first && first.die
              ? {
                  ...part(first),
                  bonus: baseBonus ? String(baseBonus) : '',
                }
              : {
                  number: null,
                  denomination: null,
                  bonus: '',
                  types: first?.types ?? [],
                },
          ...(two && {
            versatile: {
              ...part(two.damage[0]),
              bonus: baseBonus ? String(baseBonus) : '',
            },
          }),
        },
        range: {
          value: atk.range?.normal ?? null,
          long: atk.range?.long ?? null,
          reach: atk.reach && atk.reach !== 5 ? atk.reach : null,
          units: 'ft',
        },
        properties: two ? ['ver'] : [],
        equipped: true,
        proficient: 1,
      };
    } else if (atk) {
      const a = attackActivity(
        0,
        base,
        atk.ranged && !atk.melee ? 'ranged' : 'melee',
        'spell',
        atk.damage.map(part),
      );
      Object.assign(a.attack as object, {
        flat: atk.bonus != null,
        bonus: atk.bonus != null ? String(atk.bonus) : '',
      });
      (a.damage as Record<string, unknown>).includeBase = false;
      activities.push(consume(a));
    } else if (f.save) {
      activities.push(consume(save(0)));
    } else if (
      f.casts &&
      linksOn(ctx) &&
      findInCompendium(ctx, 'spell', f.casts.name)
    ) {
      // It casts a spell: linked, as the Spellcasting feature's are.
      const linked = findInCompendium(ctx, 'spell', f.casts.name)!;
      const a = activity('cast', 0, base);
      delete a.effects;
      a.spell = {
        uuid: linked.uuid,
        level: f.casts.level ?? (linked.level || null),
        properties: [],
        spellbook: true,
        ability: '',
        challenge: { attack: null, save: null, override: false },
      };
      activities.push(consume(a));
    } else if (f.damage?.length || f.heal) {
      // Damage or healing that just happens: on a turn, or when it says.
      const when = {
        ...base,
        activation:
          f.kind === 'trait'
            ? { type: f.timing ?? (f.heal ? 'special' : ''), value: null }
            : activation,
      };
      activities.push(
        consume(
          f.heal
            ? healActivity(0, when, part(f.heal))
            : damageActivity(0, when, f.damage!.map(part)),
        ),
      );
    } else if (f.kind !== 'trait' || f.legendaryResistance) {
      const a = utilityActivity(0, {
        ...base,
        activation: f.legendaryResistance
          ? { type: 'special', value: null }
          : activation,
      });
      activities.push(consume(a));
    }
    if (f.ongoing?.length && (f.attack || f.save)) {
      const a = damageActivity(
        activities.length,
        { ...base, activation: { type: 'special', value: null } },
        f.ongoing.map(part),
      );
      a.name = 'Ongoing Damage';
      activities.push(a);
    }
    if (f.escape != null)
      activities.push(escapeActivity(activities.length, base, f.escape));
    if (f.legendaryResistance) legendaryResistance = f.legendaryResistance;

    const uses = f.legendaryResistance
      ? { max: '', spent: 0, recovery: [] }
      : f.recharge
        ? {
            max: '1',
            spent: 0,
            recovery: [
              {
                period: 'recharge',
                formula: String(f.recharge),
                type: 'recoverAll',
              },
            ],
          }
        : f.perDay
          ? {
              max: String(f.perDay),
              spent: 0,
              recovery: [{ period: 'day', type: 'recoverAll' }],
            }
          : { max: '', spent: 0, recovery: [] };

    return {
      _id: id,
      name: f.name,
      type: weapon ? 'weapon' : 'feat',
      system: {
        description: {
          value: renderEntry(f.entries, 'foundry'),
          chat: '',
        },
        identifier: slugify(f.name),
        source,
        uses,
        activities: Object.fromEntries(activities.map((a) => [a._id, a])),
        ...(weapon ?? {
          type: { value: 'monster', subtype: '' },
          properties: f.kind === 'trait' ? ['trait'] : [],
        }),
      },
    };
  });
  return { items, legendaryResistance, notes };
}
