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
 *   recharge, so-many-a-day, so-many-a-turn or once-a-rest limit becomes
 *   the item's uses. A feature that makes an ability check ("Detect") is a
 *   check activity; one that offers a list of saves ("uses one of the
 *   following breath weapons") has a save activity for each.
 *
 *   Damage that depends on how an attack hits ("or … if it had Advantage",
 *   "takes an extra …") is an attack activity of its own; two-handed
 *   damage is the weapon's versatile damage; what an attack or save goes
 *   on dealing each turn is a damage activity ("Ongoing Damage").
 *
 *   A lair action is a feature activated "lair" (dnd5e's sheet lists those
 *   under Lair Actions). An epic action is activated and paid for as a
 *   legendary action (dnd5e has no epic actions; see creature.ts); the
 *   epics' header is a feature with no activity. "(1/Round)" comes back at
 *   the start of its turn. A condition a save or hit imposes is a condition
 *   effect on the item that the activity applies, as dnd5e's monsters have
 *   it; a book's own condition (a tag with another source) isn't dnd5e's
 *   and is left out. "Failure by 5 or More" is a damage activity of its own.
 *
 *   A trait's damage, healing or save is activated "special" (or on its
 *   turn's start or end), with what sets it off as the condition ("A
 *   creature that starts its turn within 30 feet of the dragon"); dnd5e's
 *   2024 compendium leaves some unset, which the sheet can't use. An
 *   action whose save comes later ("At the end of its next turn, … explodes")
 *   is a utility used now and the save, "special", when the text says. A
 *   list option that forces no save but deals damage is a damage activity.
 *   A hit followed by such a list ("the target is subjected to one of the
 *   following effects") is the attack, then one activity per option.
 *   A cylinder's template has its height.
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
import type {
  Condition,
  FeatureReading,
  FeatureSave,
} from '../read/creature-feature.ts';
import type { Roll } from '../read/dice.ts';
import { slugify } from '../read/class.ts';
import {
  activity,
  attackActivity,
  conditionEffect,
  damageActivity,
  damagePart,
  healActivity,
  escapeActivity,
  saveActivity,
  utilityActivity,
  type ActivityData,
  type DamagePart,
  type EffectData,
} from './activities.ts';
import { conditionKey } from './item-effects.ts';
import { stableId } from './ids.ts';
import { castLevel, findSpellInWorld, linksOn } from './links.ts';
import { SKILLS } from './traits.ts';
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
  lair: 'lair',
};

/** The sources whose conditions are dnd5e's own (a book's own "Burning"
 * isn't dnd5e's). */
const CORE = /^(?:x?phb|srd|srd52|basicrules(?:2024)?|freerules2024)$/i;

/** A roll as a damage part; a flat amount ("1 Piercing") as a bonus alone. */
const part = (roll: Roll): DamagePart => damagePart(roll);

/** A part whose bonus is the activity's ability modifier says `@mod`. */
function withMod(p: DamagePart, abilityMod: number | null): DamagePart {
  return abilityMod && p.bonus !== '' && Number(p.bonus) === abilityMod
    ? { ...p, bonus: '@mod' }
    : p;
}

/** A bonus's flat number and the formula after it ("2 + @prof" → 2 and
 * "@prof"; "@prof" → 0 and "@prof"). */
function splitBonus(bonus: string): { flat: number; formula: string } {
  const m = /^\s*(-?\d+)?\s*(?:\+\s*)?(.*?)\s*$/.exec(bonus)!;
  return { flat: Number(m[1] ?? 0), formula: m[2] };
}

/** A flat number and a formula as one bonus ("-2 + @prof"). */
const joinBonus = (flat: number, formula: string): string =>
  [flat ? String(flat) : '', formula].filter(Boolean).join(' + ');

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
type AbilityKey = (typeof ABILITIES)[number];

type Source = Record<string, unknown>;

export interface FeatureItems {
  items: Record<string, unknown>[];
  /** Legendary Resistance's uses a day, when it has it. */
  legendaryResistance: number;
  notes: string[];
}

/**
 * Every trait and action as an item. `flat`: with the numbers as printed and
 * nothing of the actor's own in them, for a vehicle: dnd5e gives one no
 * proficiency bonus and no legendary actions.
 */
export function featureItems(
  actorId: string,
  r: CreatureReading,
  features: FeatureReading[],
  source: Source,
  ctx: FoundryExportContext,
  { flat: asPrinted = false }: { flat?: boolean } = {},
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
    // An epic action is used as a legendary action is (see `featureItems`).
    const legendary = f.kind === 'legendary' || f.epic === 'action';
    const activation = {
      type: f.epic === 'action' ? 'legendary' : ACTIVATION[f.kind],
      value: legendary || f.kind === 'mythic' ? (f.cost ?? 1) : null,
    };
    const base = { ownerId: id, activation };
    // The conditions an activity imposes, as effects on the item.
    const effects: EffectData[] = [];
    const effectIds = (conds: Condition[] = []): string[] =>
      conds.flatMap((c) => {
        const key =
          c.source && !CORE.test(c.source) ? '' : conditionKey(c.name);
        if (!key) return [];
        if (ctx.world?.statuses && !ctx.world.statuses.includes(key)) {
          notes.push(`the world has no "${key}" condition`);
          return [];
        }
        let e = effects.find((x) => (x.statuses as string[])[0] === key);
        if (!e) {
          e = conditionEffect(id, key, ctx.world?.statusIcons?.[key]);
          effects.push(e);
        }
        return [e._id];
      });
    const consume = (a: ActivityData): ActivityData => {
      const targets = [];
      if (legendary && !asPrinted)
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
      else if (f.recharge || f.perDay || f.rest || f.perTurn || f.perRound)
        targets.push({ type: 'itemUses', target: '', value: '1', scaling: {} });
      if (targets.length)
        a.consumption = { ...(a.consumption as object), targets };
      return a;
    };

    const activities: ActivityData[] = [];
    /** The saving throw it forces (after an attack: on a hit). */
    const save = (n: number, sv = f.save!, area = f.area): ActivityData => {
      // A trait's save happens when it says ("when it dies").
      const a = saveActivity(
        n,
        f.kind === 'trait'
          ? {
              ...base,
              activation: {
                type: f.timing ?? 'special',
                value: null,
                ...(f.trigger && { condition: f.trigger }),
              },
            }
          : base,
        sv.abilities,
        sv.onSave,
        sv.damage.map(part),
        effectIds(sv.conditions),
      );
      // The ability both the DC and the damage bonus come from, when one
      // does: the DC is worked out from it and the damage says `@mod`.
      const bonuses = sv.damage.filter((d) => d.die && d.bonus !== '');
      const from =
        sv.dc != null && bonuses.length && !asPrinted
          ? ABILITIES.find(
              (k) =>
                8 + r.pbNow + mod(r.abilities[k]) === sv.dc &&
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
      // Its own save ("it must succeed … or drop to 0 Hit Points"): aimed
      // at itself, as the module packs write it.
      if (sv.own) {
        a.range = { units: 'self', override: false };
        (a.target as Record<string, unknown>).affects = {
          type: 'self',
          choice: false,
        };
      }
      if (area)
        (a.target as Record<string, unknown>).template = {
          type: AREA[area.shape] ?? area.shape,
          size: String(area.size),
          ...(area.width != null && { width: String(area.width) }),
          ...(area.height != null && { height: String(area.height) }),
          units: 'ft',
          contiguous: false,
        };
      return a;
    };
    /** "Failure by 5 or More": what that failure deals instead. */
    const failBy = (sv: FeatureSave | undefined, name = '') => {
      if (!sv?.failBy) return;
      const a = damageActivity(
        activities.length,
        { ...base, activation: { type: 'special', value: null } },
        sv.failBy.damage.map(part),
      );
      a.name = `${name ? `${name}: ` : ''}Failure by ${sv.failBy.margin} or More`;
      activities.push(a);
    };
    // A choice of saves (or of a hit's outcomes): one activity each, named
    // for it.
    const addOptions = () => {
      for (const opt of f.options ?? []) {
        const a = opt.save
          ? save(activities.length, opt.save, opt.area)
          : damageActivity(
              activities.length,
              base,
              (opt.damage ?? []).map(part),
            );
        a.name = opt.name;
        activities.push(consume(a));
        failBy(opt.save, opt.name);
        if (opt.ongoing?.length) {
          const o = damageActivity(
            activities.length,
            { ...base, activation: { type: 'special', value: null } },
            opt.ongoing.map(part),
          );
          o.name = `${opt.name}: Ongoing Damage`;
          activities.push(o);
        }
      }
    };
    let weapon: Record<string, unknown> | undefined;
    const atk = f.attack;
    // A creature's own numbers stand in for it; a vehicle has none.
    if (asPrinted && atk && atk.bonus == null)
      notes.push(`${f.name}: its bonus to hit isn't read`);
    if (f.epic === 'header') {
      // The epic actions' header only describes them.
    } else if (atk && !atk.spell) {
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
        (k) =>
          !asPrinted &&
          atk.bonus != null &&
          mod(r.abilities[k]) + r.pb === atk.bonus,
      );
      const pick =
        hits.find(
          (k) =>
            first?.die && splitBonus(first.bonus).flat === mod(r.abilities[k]),
        ) ?? hits[0];
      const ability = pick ?? dflt;
      const abilityMod = asPrinted ? 0 : mod(r.abilities[ability]);
      // A flat first roll ("1 Piercing damage") gets no ability modifier:
      // it is a part of its own and the weapon's damage isn't rolled.
      const flat = first && !first.die;
      // A formula in the roll ("1d8 + 2 + PB": "2 + @prof") stays beside it.
      const firstBonus = splitBonus(first?.bonus ?? '');
      const baseBonus =
        first && first.die
          ? joinBonus(firstBonus.flat - abilityMod, firstBonus.formula)
          : '';
      const restParts = rest.map((d) => withMod(part(d), abilityMod));
      const extra = flat ? [part(first), ...restParts] : restParts;
      // Melee is dnd5e's default; a ranged-only attack says so.
      const attackWith = (n: number, parts: DamagePart[]) => {
        const a = attackActivity(n, base, ranged ? 'ranged' : '', '', parts);
        const attack = a.attack as Record<string, unknown>;
        attack.ability = asPrinted ? 'none' : ability;
        if (asPrinted)
          Object.assign(attack, {
            flat: true,
            bonus: String(atk.bonus ?? 0),
          });
        else if (atk.bonus != null && atk.bonus !== abilityMod + r.pbNow)
          attack.bonus = signed(atk.bonus - (abilityMod + r.pbNow));
        return a;
      };
      const a = attackWith(0, extra);
      if (flat) (a.damage as Record<string, unknown>).includeBase = false;
      a.effects = effectIds(atk.conditions).map((_id) => ({ _id }));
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
      addOptions();
      weapon = {
        type: { value: 'natural', baseItem: '' },
        damage: {
          base:
            first && first.die
              ? {
                  ...part(first),
                  bonus: baseBonus,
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
              bonus: baseBonus,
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
      addOptions();
    } else if (f.options) {
      addOptions();
    } else if (f.save?.trigger && f.kind !== 'trait') {
      // Used now, its save later ("At the end of its next turn, … explodes"):
      // the use, then the save when it says.
      activities.push(consume(utilityActivity(0, base)));
      const a = save(activities.length, f.save);
      a.activation = {
        type: 'special',
        value: null,
        condition: f.save.trigger,
        override: false,
      };
      activities.push(a);
      failBy(f.save);
    } else if (f.save) {
      activities.push(consume(save(0)));
      failBy(f.save);
    } else if (f.casts && linksOn(ctx) && findSpellInWorld(ctx, f.casts)) {
      // It casts a spell: linked, as the Spellcasting feature's are.
      const linked = findSpellInWorld(ctx, f.casts)!;
      const a = activity('cast', 0, base);
      delete a.effects;
      a.spell = {
        uuid: linked.uuid,
        level: castLevel(f.casts.level, linked),
        properties: [],
        spellbook: true,
        ability: '',
        challenge: { attack: null, save: null, override: false },
      };
      activities.push(consume(a));
    } else if (f.check) {
      // "The dragon makes a Wisdom (Perception) check."
      const skill = SKILLS[f.check.skill.toLowerCase()];
      const a = activity('check', 0, base);
      a.check = {
        ability: skill ? '' : f.check.ability,
        associated: skill ? [skill] : [],
        dc: { calculation: '', formula: '' },
      };
      activities.push(consume(a));
    } else if (f.damage?.length || f.heal) {
      // Damage or healing that just happens: on a turn, or when it says
      // ("special", with what sets it off). dnd5e's 2024 compendium leaves
      // some traits' damage unset, which the sheet can't use.
      const when = {
        ...base,
        activation:
          f.kind === 'trait'
            ? {
                type: f.timing ?? 'special',
                value: null,
                ...(f.trigger && { condition: f.trigger }),
              }
            : activation,
      };
      activities.push(
        consume(
          f.heal
            ? healActivity(0, when, part(f.heal))
            : damageActivity(0, when, f.damage!.map(part)),
        ),
      );
    } else if (f.kind !== 'trait' || f.legendaryResistance || f.bonusAction) {
      const a = utilityActivity(0, {
        ...base,
        activation: f.legendaryResistance
          ? { type: 'special', value: null }
          : f.bonusAction
            ? { type: 'bonus', value: null }
            : activation,
      });
      activities.push(consume(a));
    }
    // What it goes on dealing each turn: after an attack or save, or after
    // the use that starts it ("is swallowed … takes 56 (16d6) Acid damage
    // at the start of each of its turns").
    if (f.ongoing?.length && (f.attack || f.save || !f.damage?.length)) {
      const a = damageActivity(
        activities.length,
        { ...base, activation: { type: 'special', value: null } },
        f.ongoing.map(part),
      );
      a.name = 'Ongoing Damage';
      activities.push(a);
    }
    // Damage per 10 feet thrown: scaled by the steps, as the 2014
    // compendium writes a fling ("Solid Surface Collision"); a save that
    // deals "the same damage" gets it too.
    if (f.collision) {
      const parts = () =>
        f.collision!.damage.map((d) =>
          damagePart({ ...d, scaling: { mode: 'whole', number: 1 } }),
        );
      const scaling = {
        allowed: true,
        max: f.collision.steps ? String(f.collision.steps) : '',
      };
      const a = damageActivity(activities.length, base, parts());
      a.name = 'Collision Damage';
      (a.consumption as Record<string, unknown>).scaling = scaling;
      activities.push(a);
      const sv = f.collision.save
        ? activities.find(
            (x) =>
              x.type === 'save' &&
              !(x.damage as { parts: unknown[] }).parts.length,
          )
        : undefined;
      if (sv) {
        (sv.damage as { parts: DamagePart[] }).parts = parts();
        (sv.consumption as Record<string, unknown>).scaling = scaling;
      }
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
        : f.perDay || f.rest || f.perTurn || f.perRound
          ? {
              max: String(
                f.perDay ?? f.perTurn ?? f.perRound ?? f.restUses ?? 1,
              ),
              spent: 0,
              recovery: [
                {
                  // "(1/Round)": back at the start of its turn.
                  period: f.perDay
                    ? 'day'
                    : (f.rest ?? (f.perRound ? 'turnStart' : 'turn')),
                  type: 'recoverAll',
                },
              ],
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
      ...(effects.length && { effects }),
    };
  });
  return { items, legendaryResistance, notes };
}
