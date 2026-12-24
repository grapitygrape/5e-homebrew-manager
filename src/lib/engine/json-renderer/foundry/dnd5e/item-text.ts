// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-text.ts — what an item's text has its bearer do, as
 * dnd5e activities.
 *
 * INTENT
 *   `readItemPowers` (read/item-text.ts) finds, one property at a time, the
 *   save a wand forces, the check a tool asks for, the action a cloak takes.
 *   This writes each as the activity dnd5e has for it, named for its
 *   property: a save with its DC, damage, area and the conditions a failure
 *   puts on its target; a check; healing; or a plain "Use". Each spends what
 *   the text says: the item's charges, its one use ("can't be used again
 *   until the next dawn"), or a use of its own when several properties each
 *   have one.
 *
 *   Everything it writes is also listed (`TextReading`) with the sentence it
 *   came from, so the manager's intake can ask a model to check each
 *   (2026-12-22, decision 97).
 *
 * REUSE NOTES
 *   - Pure. The item writer adds the activities after those the record's
 *     fields gave, and leaves this out where the file's side data gives its
 *     own.
 *   - Range and area stay on the activity; a save right on a hit has none.
 *   - A save whose text gives no DC uses the bearer's own (decision 107):
 *     dnd5e figures 8 + Proficiency Bonus + an ability from
 *     `dc.calculation`. For a weapon that is the ability it attacks with,
 *     for anything else the bearer's spellcasting ability.
 */
import type { Entity } from '../entity.ts';
import { waitsFor, type ItemReading } from '../read/item.ts';
import type { ExtraDamage } from '../read/item-damage.ts';
import { costsOutside, itemText } from '../read/item-text.ts';
import { limitsIn } from '../read/item-tally.ts';
import type {
  ItemPower,
  Lasting,
  PowerSave,
  Unread,
} from '../read/item-text.ts';
import { sentences, untag } from '../read/text.ts';
import {
  activity,
  attackActivity,
  conditionEffect,
  damageActivity,
  damagePart,
  healActivity,
  saveActivity,
  utilityActivity,
  type ActivityData,
  type EffectData,
} from './activities.ts';
import { stableId } from './ids.ts';
import { conditionKey, SKILLS } from './item-effects.ts';
import type { FoundryExportContext, TextReading } from './types.ts';

export type Uses = {
  max: string;
  spent: number;
  recovery: Record<string, string>[];
};

export interface TextActivities {
  activities: ActivityData[];
  effects: EffectData[];
  readings: TextReading[];
  notes: string[];
}

const ABILITY: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** An applied effect's duration, in Foundry 14's shape: a length of time, or
 * dnd5e's own ends (`sourceStart`: the start of the next turn of whoever
 * applied it). */
export const effectDuration = (l: Lasting): Record<string, unknown> =>
  'until' in l
    ? {
        value: null,
        units: 'seconds',
        expiry: `${l.of === 'you' ? 'source' : 'target'}${l.until === 'start' ? 'Start' : 'End'}`,
      }
    : { value: l.value, units: `${l.unit}s` };

/** The bearer's own save DC as dnd5e keeps it, for a text that gives none,
 * and the words for what was assumed. */
function ownDc(r: ItemReading): { dc: Record<string, string>; how: string } {
  const finesse = r.weapon?.properties.includes('F');
  if (finesse)
    return {
      dc: {
        calculation: '',
        formula: '8 + @prof + max(@abilities.str.mod, @abilities.dex.mod)',
      },
      how: 'Strength or Dexterity',
    };
  const calculation = r.weapon
    ? r.weapon.ranged
      ? 'dex'
      : 'str'
    : 'spellcasting';
  return {
    dc: { calculation, formula: '' },
    how: ABILITY[calculation] ?? 'their spellcasting ability',
  };
}

const dcData = (dc: NonNullable<PowerSave['dc']>): Record<string, string> =>
  dc === 'spell'
    ? { calculation: 'spellcasting', formula: '' }
    : 'ability' in dc
      ? { calculation: dc.ability, formula: '' }
      : { calculation: '', formula: String(dc.value) };

/** A uses count of the activity's own, or the item's. */
export const usesOf = (limit: NonNullable<ItemPower['limit']>): Uses => ({
  max: String(limit.max),
  spent: 0,
  recovery: !limit.period
    ? []
    : limit.amount
      ? [{ period: limit.period, type: 'formula', formula: limit.amount }]
      : [{ period: limit.period, type: 'recoverAll' }],
});

/** An activity that spends uses of its own. */
export const spendingOwn = (
  a: ActivityData,
  limit: NonNullable<ItemReading['limit']>,
): ActivityData => ({
  ...a,
  uses: usesOf(limit),
  consumption: {
    ...(a.consumption as object),
    targets: [{ type: 'activityUses', value: '1', scaling: {} }],
  },
});

/** Spending `value` of an item's own uses; less than nothing puts them back. */
const itemUsesTarget = (value: number) => ({
  type: 'itemUses',
  target: '',
  value: String(value),
  scaling: {},
});

export const spending = (a: ActivityData, value: number): ActivityData => ({
  ...a,
  consumption: {
    ...(a.consumption as object),
    targets: [itemUsesTarget(value)],
  },
});

/** Whether an activity spends the item's own uses. */
export function spendsOwnUses(a: ActivityData): boolean {
  const targets = (a.consumption as { targets?: unknown[] } | undefined)
    ?.targets;
  return (Array.isArray(targets) ? targets : []).some((t) => {
    const x = (t ?? {}) as Record<string, unknown>;
    if (x.type !== 'itemUses' || x.target) return false;
    const v = String(x.value ?? '1').trim();
    return !v.startsWith('-') && v !== '0';
  });
}

const TIME: Record<string, string> = {
  action: 'Action',
  bonus: 'Bonus Action',
  reaction: 'Reaction',
  minute: 'Minutes',
  hour: 'Hours',
};
export const isUse = (p: ItemPower): boolean =>
  !p.save && !p.check && !p.healing && !p.damage && !p.attack;

/**
 * Each property with the name its activity shows, told apart where two share
 * one: "Gust" and "Gust (Bonus Action)", by the ability of an unnamed save,
 * or by number. Of two plain uses alike in name, action and cost only the
 * first stays: a second button would do the same.
 */
function named(powers: ItemPower[]): ItemPower[] {
  const seen = new Set<string>();
  const kept = powers.filter((p) => {
    if (!isUse(p)) return true;
    const k = JSON.stringify([
      p.name,
      p.activation.type,
      p.activation.condition,
      p.spends,
      p.limit,
    ]);
    return !seen.has(k) && !!seen.add(k);
  });
  const names = new Set<string>();
  return kept.map((p) => {
    let name = p.name || (isUse(p) ? 'Use' : '');
    if (!name && p.save && kept.filter((o) => o.save && !o.name).length > 1)
      name = `${ABILITY[p.save.abilities[0]]} Save`;
    // Two saves alike but for their reach: "Strength Save (30-foot Line)".
    const { area } = p;
    const apart = area
      ? `${area.size}-foot ${area.shape[0].toUpperCase()}${area.shape.slice(1)}`
      : TIME[p.activation.type];
    if (name && names.has(name) && apart) name = `${name} (${apart})`;
    const same = name;
    for (let n = 2; name && names.has(name); n++) name = `${same} ${n}`;
    names.add(name);
    return { ...p, name };
  });
}

/**
 * @param id       the item's document id (activity and effect ids derive
 *                 from it)
 * @param first    the number of activities the item already has
 * @param spends   what the item has to spend: charges, one use only one
 *                 property is limited to, itself (a consumable nothing else
 *                 uses up), or nothing
 */
export function textActivities(
  id: string,
  powers: ItemPower[],
  r: ItemReading,
  ctx: FoundryExportContext,
  first: number,
  spends: { charges: boolean; use: boolean; itself: boolean },
): TextActivities {
  const out: TextActivities = {
    activities: [],
    effects: [],
    readings: [],
    notes: [],
  };
  /** What each effect written says of its time and its failure. */
  const saidOf = new Map<string, string>();
  /** The effect for a condition, one for each length of time it lasts. */
  const imposed = (c: PowerSave['conditions'][number]): string | undefined => {
    const key = conditionKey(c.name);
    if (!key || (ctx.world?.statuses && !ctx.world.statuses.includes(key)))
      return undefined;
    const duration = c.lasts && effectDuration(c.lasts);
    const said = JSON.stringify(duration ?? '') + (c.when ?? '');
    const same = out.effects.find(
      (e) => (e.statuses as string[])[0] === key && saidOf.get(e._id) === said,
    );
    if (same) return same._id;
    const e: EffectData = {
      ...conditionEffect(id, key, ctx.world?.statusIcons?.[key]),
      ...(duration && { duration }),
    };
    if (c.when) e.name = `${e.name} (${c.when})`;
    if (out.effects.some((x) => x._id === e._id))
      e._id = stableId(`${id}:effect:${key}:${said}`);
    out.effects.push(e);
    saidOf.set(e._id, said);
    return e._id;
  };

  const all = named(powers);
  const spender = all.find((p) => !p.later);
  for (const p of all) {
    const n = first + out.activities.length;
    const base = {
      ownerId: id,
      activation: {
        type: p.activation.type,
        value: p.activation.value ?? null,
        ...(p.activation.condition && { condition: p.activation.condition }),
      },
    };
    let a: ActivityData;
    let what: string;
    let assumed: string | undefined;
    if (p.save) {
      const s = p.save;
      const effects = s.conditions.flatMap((c) => imposed(c) ?? []);
      a = saveActivity(
        n,
        base,
        s.abilities,
        s.onSave,
        s.damage.map(damagePart),
        effects,
      );
      const own = s.dc ? undefined : ownDc(r);
      a.save = { ability: s.abilities, dc: own?.dc ?? dcData(s.dc!) };
      if (own) {
        assumed = `the text gives no DC: the bearer's own, by ${own.how}`;
        out.notes.push(
          `its text gives no save DC; written as the bearer's own (8 + Proficiency Bonus + ${own.how}), to check`,
        );
      }
      what = 'save';
    } else if (p.check) {
      const skill = SKILLS[p.check.skill];
      a = {
        ...activity('check', n, base),
        check: {
          ability: p.check.ability,
          associated: skill ? [skill] : [],
          dc: { calculation: '', formula: String(p.check.dc) },
        },
      };
      what = 'check';
    } else if (p.attack) {
      const { ranged, spell, bonus, ability, damage } = p.attack;
      a = attackActivity(
        n,
        base,
        ranged ? 'ranged' : 'melee',
        spell ? 'spell' : 'weapon',
        damage.map(damagePart),
      );
      (a.damage as Record<string, unknown>).includeBase = false;
      // A printed number is the whole of it, whoever holds the item.
      if (ability) a.attack = { ...(a.attack as object), ability };
      if (bonus != null)
        a.attack = {
          ...(a.attack as object),
          ability: 'none',
          bonus: String(bonus),
          flat: true,
        };
      what = 'damage';
    } else if (p.damage) {
      a = damageActivity(n, base, p.damage.map(damagePart));
      // Part of the hit, so a critical doubles it too.
      a.damage = {
        ...(a.damage as object),
        critical: { allow: true, bonus: '' },
      };
      what = 'damage';
    } else if (p.healing) {
      a = healActivity(n, base, damagePart(p.healing));
      what = 'healing';
    } else {
      a = utilityActivity(n, base);
      if (p.roll) {
        const { number, die, bonus } = p.roll;
        a.roll = {
          ...(a.roll as object),
          formula: `${number}d${die}${bonus ? ` + ${bonus}` : ''}`,
        };
      }
      what = 'use';
    }
    if (p.name) a.name = p.name;

    // On a weapon dnd5e puts the weapon's own range in its place unless told.
    const override = !!r.weapon;
    if (p.range != null)
      a.range =
        p.range === 'self'
          ? { override, units: 'self' }
          : { override, units: 'ft', value: String(p.range) };
    const target = a.target as Record<string, unknown>;
    if (p.area)
      target.template = {
        contiguous: false,
        units: 'ft',
        type: p.area.shape === 'emanation' ? 'radius' : p.area.shape,
        size: String(p.area.size),
        ...(p.area.width != null && { width: String(p.area.width) }),
        ...(p.area.height != null && { height: String(p.area.height) }),
      };
    if (p.affects)
      target.affects =
        p.affects === 'one'
          ? { type: 'creature', count: '1', choice: false }
          : { type: 'creature', choice: true };

    const targets: Record<string, unknown>[] = [];
    const itemUses = (value: number) =>
      targets.push({
        type: 'itemUses',
        target: '',
        value: String(value),
        scaling: {},
      });
    if (spends.itself) {
      // Used up once: by what uses it, not by what comes of it.
      if (p === spender) itemUses(1);
    } else {
      if (p.spends && spends.charges) {
        itemUses(p.spends);
        // How many is asked as it is used.
        if (p.upTo != null)
          targets[0].scaling = { mode: 'amount', formula: '' };
      }
      if (p.limit && spends.use) itemUses(1);
      else if (p.limit) {
        a.uses = usesOf(p.limit);
        if (!p.limit.period)
          out.notes.push(
            `${waitsFor(p.name || 'it', p.limit.waits ?? 'when its uses are spent')}, which dnd5e can't time: its own use doesn't come back by itself`,
          );
        targets.push({ type: 'activityUses', value: '1', scaling: {} });
      }
    }
    if (targets.length)
      a.consumption = {
        ...(a.consumption as object),
        targets,
        ...(p.upTo != null &&
          p.spends &&
          spends.charges && {
            scaling: {
              allowed: true,
              max: p.upTo
                ? `min(@item.uses.value,${p.upTo})`
                : '@item.uses.value',
            },
          }),
      };
    out.activities.push(a);
    out.readings.push({
      what: what as TextReading['what'],
      activity: a._id,
      quote: p.quote,
      ...(assumed && { assumed }),
    });
  }
  return out;
}

/** The note for each property left whole: the intake asks the model for it
 * (`gaps.ts` makes it a gap). */
export const unreadNotes = (unread: Unread[]): string[] => [
  ...new Set(
    unread.map(
      (u) => `left to the model, for ${u.what} code can't place: "${u.quote}"`,
    ),
  ),
];

/** What an item's text gives beside the spells it casts: not a use that only
 * starts one of them, which its cast activity is, and a save that comes with
 * one hasn't its limit a second time. Charges it names stay where they are. */
export function besideCasts(
  powers: ItemPower[],
  activities: ActivityData[],
): ItemPower[] {
  const casts = activities.filter((a) => a.type === 'cast');
  if (!casts.length) return powers;
  const paid = casts.some(
    (a) => (a.consumption as { targets: unknown[] }).targets.length,
  );
  return powers
    .filter((p) => !p.casts || !isUse(p) || p.spends || (p.limit && !paid))
    .map((p) => {
      if (!p.casts || !p.limit || !paid) return p;
      const { limit: _limit, ...rest } = p;
      return { ...rest, follows: true as const };
    });
}

/** The note for what only the text tells beside what was built. */
export const textOnlyNotes = (noted: string[]): string[] =>
  noted.length
    ? [`left in the text only: ${noted.map((s) => `"${s}"`).join(' ')}`]
    : [];

/**
 * How a property's cost is paid, given what the item has. `charges`: what it
 * has are charges its text speaks of; otherwise its count is how often a
 * property can be used, which the record or the text gives, `turn`: each turn. `limited`: how
 * many of its properties its text limits. That count is spent by the one
 * property with a limit; when several have one, each counts its own and the
 * item none (`own`), so there are never two counters for one thing. `taken`:
 * something else already spends it.
 */
export function payment(
  powers: ItemPower[],
  item: {
    charges: boolean;
    max: string;
    turn: boolean;
    limited: number;
    taken: boolean;
  },
): { charges: boolean; use: boolean; own: boolean } {
  const mine = powers.filter((p) => p.limit);
  // A count the text gives none of its properties is something it spends.
  // Nor is a day's count what "once per turn" limits.
  const counts = mine.some(
    (p) =>
      item.max === String(p.limit!.max) &&
      item.turn === (p.limit!.period === 'turn'),
  );
  const free = !item.charges && !item.taken && counts;
  const use = free && mine.length === 1 && item.limited <= 1;
  return {
    charges: !!item.max && (item.charges || !use),
    use,
    own: free && !use,
  };
}

/** The saves that say nothing of the uses their item has: whether one takes
 * a use is the model's to say. Not one a hit or somebody's step sets off,
 * which takes none, nor one that follows what does. */
export const unpaidSaves = (
  powers: ItemPower[],
  item: { max: string; turn: boolean; stated: boolean; taken: boolean },
): ItemPower[] =>
  !item.max ||
  item.turn ||
  (item.stated && (item.taken || powers.some((p) => p.spends || p.limit)))
    ? []
    : powers.filter(
        (p) =>
          p.save &&
          !p.spends &&
          !p.limit &&
          !p.follows &&
          !(p.activation.type === 'special' && p.activation.condition),
      );
const takesUse = (a: ActivityData): boolean =>
  !!((a.consumption as { targets?: unknown[] } | undefined)?.targets ?? [])
    .length;
/** The note for a count no button spends: the text says what does, so nobody
 * takes it for a button's. */
export function idleNotes(
  rec: Entity,
  told: string[],
  uses: { max: string; recovery?: { period?: string }[] } | null | undefined,
  activities: ActivityData[],
): string[] {
  const spends = activities.some(takesUse);
  if (!uses?.max || uses.recovery?.[0]?.period === 'turn' || spends) return [];
  const [said] = [
    ...costsOutside(rec, told.join(' ')),
    ...limitsIn(itemText(rec)),
  ];
  return said
    ? [`no button spends its uses, which the text gives to: "${said}"`]
    : [];
}

const EACH_TURN =
  /\b(?:once|twice|\w+ times|\d+ ?x) ?(?:per|each|every|a|\/) ?turn\b/i;
/** The note for a count that comes back each turn and that no button spends:
 * what it limits is the model's to build. */
export function turnNotes(
  rec: Entity,
  told: string[],
  uses: { max: string; recovery?: { period?: string }[] } | null | undefined,
  activities: ActivityData[],
): string[] {
  if (!uses?.max || uses.recovery?.[0]?.period !== 'turn') return [];
  if (activities.some(takesUse)) return [];
  const quote = sentences(itemText(rec))
    .map((s) => untag(s).trim())
    .find((s) => EACH_TURN.test(s));
  return quote && !told.some((n) => n.includes(quote))
    ? unreadNotes([{ what: 'what takes its use each turn', quote }])
    : [];
}

export const unpaidNote = (p: ItemPower): Unread => ({
  what: 'whether it takes one of the item’s uses',
  quote: p.quote,
});

/** Whether the uses an item has are charges its text speaks of. */
export const hasCharges = (r: ItemReading, text: string): boolean =>
  r.charges != null && /\bcharges?\b/i.test(text);

/**
 * A weapon's extra damage (`read/item-damage.ts`): on its attack when every
 * hit deals it; where only some do, on a second attack named for them
 * ("Longsword (Dragons)"), with the rest of the damage, so the plain attack
 * stays right (2026-12-22, decisions 98 and 99).
 */
export function extraDamageAttacks(
  id: string,
  name: string,
  extras: ExtraDamage[],
  attack: ActivityData,
  first: number,
): { attack: ActivityData; more: ActivityData[]; readings: TextReading[] } {
  const readings: TextReading[] = [];
  const always = extras.filter((e) => !e.when);
  const damage = attack.damage as { parts: unknown[] };
  const parts = [...damage.parts, ...always.map((e) => damagePart(e.roll))];
  const main: ActivityData = always.length
    ? { ...attack, damage: { ...damage, parts } }
    : attack;
  for (const quote of new Set(always.map((e) => e.quote)))
    readings.push({ what: 'damage', activity: attack._id, quote });
  const more = [...new Set(extras.flatMap((e) => e.when ?? []))].map(
    (when, i) => {
      const own = extras.filter((e) => e.when === when);
      const n = first + i;
      const a: ActivityData = {
        ...attack,
        _id: stableId(`${id}:activity:${n}`),
        sort: n * 100000,
        name: `${name} (${when})`,
        damage: {
          ...damage,
          parts: [
            // One that takes the place of what always applies leaves it out.
            ...(own.some((e) => e.instead) ? damage.parts : parts),
            ...own.map((e) => damagePart(e.roll)),
          ],
        },
      };
      readings.push({ what: 'damage', activity: a._id, quote: own[0].quote });
      return a;
    },
  );
  return { attack: main, more, readings };
}
