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
 * REUSE NOTES
 *   - The to-hit and damage bonuses match the stat block: the weapon uses
 *     Strength or Dexterity, whichever gives the printed bonus, and any
 *     difference is a bonus of its own.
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

/** A roll as a damage part; a flat amount ("1 Piercing") as a formula. */
function part(roll: Roll): DamagePart {
  const p = damagePart(roll);
  return roll.die
    ? p
    : { ...p, custom: { enabled: true, formula: roll.bonus } };
}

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
      (a.save as Record<string, unknown>).dc = {
        calculation: '',
        formula: sv.dc != null ? String(sv.dc) : '',
      };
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
      // A natural weapon: its first roll is the weapon's own damage.
      const ranged = atk.ranged && !atk.melee;
      const dflt = ranged ? 'dex' : 'str';
      const pick = (['str', 'dex'] as const).find(
        (a) => atk.bonus == null || mod(r.abilities[a]) + r.pb === atk.bonus,
      );
      const ability = pick ?? dflt;
      const [first, ...rest] = atk.damage;
      const baseBonus =
        first && first.die
          ? Number(first.bonus || 0) - mod(r.abilities[ability])
          : 0;
      // Melee or ranged comes from the weapon, as the compendium leaves it.
      const a = attackActivity(0, base, '', '', rest.map(part));
      const attack = a.attack as Record<string, unknown>;
      if (ability !== dflt) attack.ability = ability;
      if (!pick && atk.bonus != null)
        attack.bonus = signed(atk.bonus - (mod(r.abilities[dflt]) + r.pb));
      activities.push(consume(a));
      if (f.save) activities.push(save(1));
      weapon = {
        type: { value: 'natural', baseItem: '' },
        damage: {
          base: first
            ? first.die
              ? {
                  ...part(first),
                  bonus: baseBonus ? String(baseBonus) : '',
                }
              : part(first)
            : { number: null, denomination: null, bonus: '', types: [] },
        },
        range: {
          value: atk.range?.normal ?? null,
          long: atk.range?.long ?? null,
          reach: atk.reach && atk.reach !== 5 ? atk.reach : null,
          units: 'ft',
        },
        properties: [],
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
