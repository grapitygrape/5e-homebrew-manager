// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-effects.ts — an item's bonuses as dnd5e
 * active-effect changes.
 *
 * INTENT
 *   dnd5e's magic items carry what they do for their wearer as an active
 *   effect that transfers to the actor: "+1 to AC and saving throws",
 *   "your Strength is 19", "resistance to fire", "a flying speed of 60
 *   feet". This maps an item's bonuses (`read/item-bonuses.ts`) to the
 *   changes such an effect holds, with dnd5e 6's keys
 *   (`system.rolls.attack.msak.bonus`, `system.attributes.movement.speeds.fly`)
 *   and the change types dnd5e's own compendium uses. Its compendium still
 *   stores the pre-6 keys (`system.bonuses.msak.attack`), which dnd5e
 *   renames only while applying them (`SHIM_FIELDS`, `side-data.ts`
 *   `shimKey`), so a sheet or another reader would show the old key.
 *
 * REUSE NOTES
 *   - Pure. `itemEffect` wraps the changes in an effect document in
 *     Foundry 14's shape (decision 42): changes under `system.changes`, each
 *     with a `type` and a `phase`, as the reference compendia store them.
 *   - `type` is the change's kind: add, upgrade (raise to at least),
 *     override, multiply.
 *   - A bonus that needs no armor or shield carries dnd5e's own condition
 *     for it; any other limit makes a separate effect, turned off
 *     (`itemEffects`).
 *   - Condition immunities use dnd5e's keys (`conditionKey`: 5etools'
 *     "disease" is `diseased`); one dnd5e lacks is noted, not written.
 */
import type { BonusKind, BonusLimit } from '../read/bonus-limit.ts';
import type { ItemBonuses, SpeedMode } from '../read/item-bonuses.ts';
import type { ItemRolls, RollsFor } from '../read/item-rolls.ts';
import type { ItemLight } from '../read/item-light.ts';
import type { EffectData } from './activities.ts';
import { stableId } from './ids.ts';
import { baseItemId } from './traits.ts';

export interface EffectChange {
  key: string;
  value: string;
  /** `dnd5e.bonus` is dnd5e's own: a bonus to the rolls its conditions
   * pick (`key` is `attack` or `damage`). */
  type: 'add' | 'upgrade' | 'override' | 'multiply' | 'dnd5e.bonus';
  /** dnd5e's filter on the bearer for when the change counts. */
  conditions?: string;
  /** What else it depends on, in the text's words: nothing dnd5e can tell. */
  when?: string;
}

type Filter = { k?: string; o?: string; v?: unknown };

/** "If you are wearing no armor and using no shield" as dnd5e's filter. */
function wearing(limit?: BonusLimit | null): Filter[] {
  const none = [
    limit?.armor === false && 'equippedArmor',
    limit?.shield === false && 'equippedShield',
  ].filter(Boolean);
  return none.map((k) => ({ k: `attributes.ac.${String(k)}`, o: 'empty' }));
}

/** dnd5e's skills by name. */
export const SKILLS: Readonly<Record<string, string>> = {
  acrobatics: 'acr',
  'animal handling': 'ani',
  arcana: 'arc',
  athletics: 'ath',
  deception: 'dec',
  history: 'his',
  insight: 'ins',
  intimidation: 'itm',
  investigation: 'inv',
  medicine: 'med',
  nature: 'nat',
  perception: 'prc',
  performance: 'prf',
  persuasion: 'per',
  religion: 'rel',
  'sleight of hand': 'slt',
  stealth: 'ste',
  survival: 'sur',
};

/** dnd5e's language keys where they aren't the name. */
const LANGUAGE_KEYS: Record<string, string> = {
  'common sign language': 'sign',
  'deep speech': 'deep',
};

const SPEEDS: SpeedMode[] = ['walk', 'burrow', 'climb', 'fly', 'swim'];

/** dnd5e's condition keys (CONFIG.DND5E.conditionTypes). */
const CONDITION_KEYS = new Set([
  'bleeding',
  'blinded',
  'burning',
  'charmed',
  'cursed',
  'dehydration',
  'deafened',
  'diseased',
  'exhaustion',
  'falling',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'malnutrition',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'silenced',
  'stunned',
  'suffocation',
  'surprised',
  'transformed',
  'unconscious',
]);

/** 5etools' names where dnd5e's key differs. */
const CONDITION_ALIAS: Record<string, string> = { disease: 'diseased' };

/**
 * A condition's dnd5e key ("disease" is `diseased`), or '' when dnd5e has
 * none.
 */
export function conditionKey(name: string): string {
  const n = name.toLowerCase().trim();
  const key = CONDITION_ALIAS[n] ?? n;
  return CONDITION_KEYS.has(key) ? key : '';
}
const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

/** The changes an effect on the item makes to whoever carries it. */
export function itemEffectChanges(
  b: ItemBonuses,
  notes: string[] = [],
): EffectChange[] {
  const out: EffectChange[] = [];
  const add = (
    key: string,
    value: string,
    type: EffectChange['type'],
    limit?: BonusLimit,
  ) => {
    const conditions = wearing(limit);
    out.push({
      key,
      value,
      type,
      ...(conditions.length && { conditions: JSON.stringify(conditions) }),
      ...(limit?.other && { when: limit.other }),
    });
  };
  const bonus = (kind: BonusKind, ...keys: string[]) => {
    if (b[kind] != null)
      for (const key of keys) add(key, signed(b[kind]), 'add', b.limits[kind]);
  };
  bonus('ac', 'system.attributes.ac.bonus');
  bonus(
    'save',
    ...(b.limits.save?.saves?.map((a) =>
      a === 'death'
        ? 'system.attributes.death.roll.bonus'
        : `system.abilities.${a}.save.roll.bonus`,
    ) ?? ['system.rolls.ability.save.bonus']),
  );
  if (b.concentration)
    add(
      'system.attributes.concentration.roll.bonus',
      signed(b.concentration),
      'add',
    );
  if (b.proficiency)
    add('system.attributes.prof', signed(b.proficiency), 'add');
  if (b.hitPoints?.more)
    add(
      'system.attributes.hp.bonuses.overall',
      signed(b.hitPoints.more),
      'add',
    );
  if (b.hitPoints?.perLevel)
    add(
      'system.attributes.hp.bonuses.level',
      signed(b.hitPoints.perLevel),
      'add',
    );
  bonus('check', 'system.rolls.ability.check.bonus');
  for (const [skill, n] of Object.entries(b.checks?.skills ?? {}))
    if (SKILLS[skill])
      add(`system.skills.${SKILLS[skill]}.roll.bonus`, signed(n), 'add');
  for (const [a, n] of Object.entries(b.checks?.abilities ?? {}))
    add(`system.abilities.${a}.check.roll.bonus`, signed(n), 'add');
  bonus(
    'spellAttack',
    'system.rolls.attack.msak.bonus',
    'system.rolls.attack.rsak.bonus',
  );
  bonus('spellDc', 'system.bonuses.spell.dc');
  for (const [a, v] of Object.entries(b.abilitySet))
    add(`system.abilities.${a}.value`, String(v), 'upgrade');
  for (const [a, v] of Object.entries(b.abilityAdd))
    add(`system.abilities.${a}.value`, String(v), 'add');
  for (const [kind, key] of [
    ['resist', 'dr'],
    ['immune', 'di'],
    ['vulnerable', 'dv'],
  ] as const)
    for (const v of b[kind])
      add(
        `system.traits.${key}.value`,
        v,
        'add',
        b.grantLimits[`${kind}:${v}`],
      );
  for (const v of b.conditionImmune) {
    const k = conditionKey(v);
    if (k)
      add(
        'system.traits.ci.value',
        k,
        'add',
        b.grantLimits[`conditionImmune:${v}`],
      );
    else notes.push(`condition immunity "${v}" has no dnd5e key`);
  }
  if (b.standing) {
    const { senses, advantage, languages } = b.standing;
    for (const [sense, feet] of Object.entries(senses))
      add(`system.attributes.senses.ranges.${sense}`, String(feet), 'upgrade');
    const modes = [
      ...advantage.saves.map((s) =>
        s === 'death' || s === 'concentration'
          ? `attributes.${s}`
          : `abilities.${s}.save`,
      ),
      ...advantage.checks.map((a) => `abilities.${a}.check`),
      ...advantage.skills.flatMap((s) =>
        SKILLS[s] ? [`skills.${SKILLS[s]}`] : [],
      ),
      ...(advantage.initiative ? ['attributes.init'] : []),
    ];
    for (const m of new Set(modes)) add(`system.${m}.roll.mode`, '1', 'add');
    for (const l of new Set(languages))
      add('system.traits.languages.value', LANGUAGE_KEYS[l] ?? l, 'add');
  }
  const speed = (
    m: string,
    to: string,
    value: string,
    type: 'add' | 'upgrade' | 'multiply',
  ) =>
    add(
      `system.attributes.movement.speeds.${to}`,
      value,
      type,
      b.grantLimits[`speed:${m}`],
    );
  for (const [m, v] of Object.entries(b.speedSet))
    speed(m, m, String(v), 'upgrade');
  for (const [m, v] of Object.entries(b.speedEqual))
    speed(m, m, `@attributes.movement.${v}`, 'upgrade');
  if (b.hover)
    add(
      'system.attributes.movement.hover',
      'true',
      'override',
      b.grantLimits['speed:fly'],
    );
  // To every speed the bearer has: added to one they lack, it would give it.
  for (const [m, v] of Object.entries(b.speedAdd))
    if (m === '*')
      add(
        'system.attributes.movement.bonus',
        signed(v!),
        'add',
        b.grantLimits['speed:*'],
      );
    else speed(m, m, signed(v!), 'add');
  for (const [m, v] of Object.entries(b.speedMultiply))
    for (const s of m === '*' ? SPEEDS : [m])
      speed(m, s, String(v), 'multiply');
  return out;
}

/** The attacks a bonus is for, as dnd5e's filter on a roll. Undefined for
 * weapons dnd5e has no id for. */
function rollFilter(to: RollsFor): Filter[] | undefined {
  const range = 'range' in to && to.range;
  const attack = range ? [{ k: 'roll.attack.type', v: range }] : [];
  if (to.of === 'attacks')
    return [
      ...attack,
      ...(to.weapon
        ? [
            {
              k: 'roll.attack.classification',
              o: 'in',
              v: ['weapon', 'unarmed'],
            },
          ]
        : []),
    ];
  if (to.of === 'unarmed')
    return [
      {
        o: 'OR',
        v: [
          { k: 'roll.attack.classification', v: 'unarmed' },
          // The 2014 compendium's is a weapon attack.
          { k: 'roll.item.identifier', v: 'unarmed-strike' },
          ...(to.natural ? [{ k: 'roll.item.type.value', v: 'natural' }] : []),
        ],
      },
    ];
  if (to.kind) {
    const m = to.kind === 'melee' ? 'M' : 'R';
    return [
      { k: 'roll.item.type.value', o: 'in', v: [`simple${m}`, `martial${m}`] },
    ];
  }
  const ids = (to.names ?? []).map((n) => baseItemId('weapon', n));
  return ids.length && ids.every(Boolean)
    ? [{ k: 'roll.item.type.baseItem', o: 'in', v: ids }, ...attack]
    : undefined;
}

/** A bonus to some of its bearer's attacks as changes: dnd5e adds it to the
 * rolls its conditions pick. */
export function rollChanges(
  r: ItemRolls | null,
  notes: string[] = [],
): EffectChange[] {
  if (!r) return [];
  const filter = rollFilter(r.for);
  if (!filter) {
    notes.push(
      `its ${signed(r.bonus)} to attacks is left out: dnd5e has no id for the weapons it's for`,
    );
    return [];
  }
  const conditions = [...wearing(r.limit), ...filter];
  return [r.attack && 'attack', r.damage && 'damage']
    .filter((k): k is string => !!k)
    .map((key) => ({
      key,
      value: String(r.bonus),
      type: 'dnd5e.bonus',
      ...(conditions.length && { conditions: JSON.stringify(conditions) }),
      ...(r.limit?.other && { when: r.limit.other }),
    }));
}

/**
 * The light an item sheds, on its bearer's token (Foundry applies a change
 * whose key starts with `token.` to the actor's tokens). The furthest of
 * several lights wins; a cone is as wide as it's long.
 */
export const lightChanges = (light: ItemLight | null): EffectChange[] =>
  !light
    ? []
    : [
        ['bright', light.bright, 'upgrade'],
        ['dim', light.dim, 'upgrade'],
        ['angle', light.cone ? 53 : 0, 'override'],
      ]
        .filter(([, feet]) => feet)
        .map(([key, feet, type]) => ({
          key: `token.light.${key}`,
          value: String(feet),
          type: type as EffectChange['type'],
          ...(light.when !== 'always' && { when: light.when }),
        }));

/** That light as an effect of its own, to turn off or on: always on, or off
 * until it's lit. */
export function lightEffect(
  ownerId: string,
  name: string,
  light: ItemLight | null,
): EffectData | undefined {
  if (!light) return undefined;
  const off = light.when !== 'always';
  return {
    ...itemEffect(
      ownerId,
      `${name}: light${off ? ` ${lead(light.when)}` : ''}`,
      lightChanges(light),
      true,
    ),
    _id: stableId(`${ownerId}:effect:light`),
    disabled: off,
  };
}

/** Whether an effect only lights up its bearer's token or adds to its
 * bearer's attacks: beside what the item's text has it do, neither tells
 * that any of that is done. */
export const isAsideEffect = (e: Record<string, unknown>): boolean => {
  const { changes } = (e.system ?? {}) as {
    changes?: { key?: unknown; type?: unknown }[];
  };
  return (
    !!changes?.length &&
    changes.every(
      (c) =>
        c.type === 'dnd5e.bonus' || String(c.key).startsWith('token.light.'),
    )
  );
};

/** The id of the effect that carries an item's own bonuses. */
export const bonusEffectId = (ownerId: string): string =>
  stableId(`${ownerId}:effect:bonuses`);

/**
 * An item's effects: one always on, and one turned off for each bonus,
 * resistance, immunity or speed that counts only against or while something, named for when to turn it on ("+2
 * against ranged attacks"). dnd5e can't tell when that is; off, it can't
 * count when it shouldn't, and is a click away when it does.
 */
export function itemEffects(
  ownerId: string,
  name: string,
  changes: EffectChange[],
  transfer: boolean,
): EffectData[] {
  const always = transfer ? changes.filter((c) => !c.when) : changes;
  const out = always.length
    ? [itemEffect(ownerId, name, always, transfer)]
    : [];
  for (const when of new Set(
    changes.filter((c) => transfer && c.when).map((c) => c.when!),
  )) {
    const own = changes.filter((c) => c.when === when);
    out.push({
      ...itemEffect(ownerId, `${name}: ${gives(own)} ${lead(when)}`, own, true),
      _id: stableId(`${ownerId}:${LIMITED}:${when}`),
      disabled: true,
    });
  }
  return out;
}
const LIMITED = 'effect:limited';

const TRAITS: Record<string, string> = {
  dr: 'resistance to',
  di: 'immunity to',
  dv: 'vulnerability to',
  ci: 'immunity to',
};
const lead = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** What a limited effect gives, in a few words: "+2", "resistance to fire
 * and cold", "fly speed". */
function gives(changes: EffectChange[]): string {
  const said = changes.map(({ key, value, type }): [string, string] => {
    if (type === 'dnd5e.bonus')
      return [
        `${signed(Number(value))} to`,
        key === 'attack' ? 'attacks' : key,
      ];
    const mode = /\.movement\.speeds\.(\w+)$/.exec(key)?.[1];
    if (mode && type === 'multiply') return [`speed ×${value}`, ''];
    if (mode)
      return [`${mode === 'walk' ? '' : `${mode} `}speed`, ''].map((s) =>
        type === 'add' && s ? `${value} ${s}` : s,
      ) as [string, string];
    const trait = /^system\.traits\.(\w+)\.value$/.exec(key)?.[1] ?? '';
    return TRAITS[trait] ? [TRAITS[trait], value] : [value, ''];
  });
  const and = (l: string[]) =>
    [l.slice(0, -1).join(', '), l.at(-1) ?? ''].filter(Boolean).join(' and ');
  return and(
    [...new Set(said.map(([what]) => what))].map((what) =>
      [
        what,
        and([...new Set(said.filter((s) => s[0] === what).map((s) => s[1]))]),
      ]
        .filter(Boolean)
        .join(' '),
    ),
  );
}

/** Whether an effect of the item named is one of its limited bonuses. */
export const isLimitedEffect = (
  e: Record<string, unknown>,
  item: unknown,
): boolean =>
  e.disabled === true && String(e.name ?? '').startsWith(`${String(item)}: `);

/** Whether a note on a limited bonus speaks of an effect the item lost (its
 * side data's effects took the place of ours). */
export function limitedNoteGone(note: string, effects: unknown): boolean {
  const when = /^part of what it gives counts only "(.*)": its effect/.exec(
    note,
  )?.[1];
  const names = (Array.isArray(effects) ? effects : []) as { name?: string }[];
  return !!when && !names.some((e) => e.name?.endsWith(` ${lead(when)}`));
}

/** The note on the bonuses an item gives only against or while something. */
export const limitedNotes = (changes: EffectChange[]): string[] =>
  [...new Set(changes.flatMap((c) => c.when ?? []))].map(
    (when) =>
      `part of what it gives counts only "${when}": its effect is turned off, for the player to turn on`,
  );

/**
 * The effect that carries an item's changes: transferred to whoever carries
 * it, or (`transfer: false`) applied when the item is used up.
 */
export function itemEffect(
  ownerId: string,
  name: string,
  changes: EffectChange[],
  transfer: boolean,
): EffectData {
  return {
    _id: bonusEffectId(ownerId),
    name,
    type: 'base',
    system: {
      changes: changes.map(({ when: _, ...c }) => ({
        ...c,
        phase: 'initial',
        priority: null,
      })),
    },
    transfer,
    disabled: false,
    statuses: [],
  };
}
