// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/creature.ts — a site creature as a dnd5e NPC actor.
 *
 * INTENT
 *   The actor's own data, the way dnd5e's monster compendium (actors24)
 *   writes it: ability scores with the saves and skills it is proficient in
 *   (expertise where the bonus says so), Armor Class (its printed number, as
 *   "natural": bonuses and cover do nothing to a "flat" one), Hit Points with their formula, speeds, senses, damage and
 *   condition immunities, languages and telepathy, size, type, alignment and
 *   Challenge Rating, and legendary actions. What doesn't map to a key is
 *   kept as the record prints it, in the matching `custom` field.
 *
 *   Under the 2014 rules (`ctx.rules`) it follows dnd5e's 2014 monster
 *   compendium where the two differ: a "Legendary Actions" trait, lair
 *   actions on initiative count 20, and the languages it only understands
 *   left to the note.
 *
 *   Its traits and actions are embedded items (creature-items.ts).
 *
 *   Its spellcasting is a feature that casts linked spells, or carries
 *   copies (creature-spellcasting.ts).
 *
 *   Its gear links to the world's compendia (creature-gear.ts).
 *
 *   Its legendary group's lair actions are features activated "lair", with
 *   the text around them as a "Lair Actions" feature and the regional
 *   effects in the biography, under its lore. A boss whose Hit Points are "N (formula) plus
 *   N per player character" gets N (noted); its epic actions are legendary
 *   actions with one legendary action a round written (one player
 *   character, as its Hit Points), noted to be set to the party size.
 */
import { renderEntry } from '../../api/index.ts';
import { legendaryIntro, type CreatureData } from '../../creature/format.ts';
import type { Entity } from '../entity.ts';
import {
  ABILITIES,
  bonusesInWords,
  readCreature,
  type CreatureReading,
} from '../read/creature.ts';
import { slugify } from '../read/class.ts';
import { readFeatures, readLairActions } from '../read/creature-feature.ts';
import { featureItems } from './creature-items.ts';
import { readSpellcasting } from '../read/creature-spellcasting.ts';
import { spellcastingItems } from './creature-spellcasting.ts';
import { gearItems, shieldBonus } from './creature-gear.ts';
import { conditionKey } from './item-effects.ts';
import { stableId } from './ids.ts';
import { loreText } from './lore.ts';
import { FLAG_SCOPE } from './spell.ts';
import { SKILLS } from './traits.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

export const SIZE: Record<string, string> = {
  T: 'tiny',
  S: 'sm',
  M: 'med',
  L: 'lg',
  H: 'huge',
  G: 'grg',
};

/** A token's squares by size. */
export const TOKEN: Record<string, number> = {
  tiny: 0.5,
  sm: 1,
  med: 1,
  lg: 2,
  huge: 3,
  grg: 4,
};

/** Language names as dnd5e's keys (CONFIG.DND5E.languages). */
const LANGUAGES: Record<string, string> = {
  common: 'common',
  'common sign language': 'sign',
  dwarvish: 'dwarvish',
  elvish: 'elvish',
  giant: 'giant',
  gnomish: 'gnomish',
  goblin: 'goblin',
  halfling: 'halfling',
  orc: 'orc',
  abyssal: 'abyssal',
  celestial: 'celestial',
  'deep speech': 'deep',
  draconic: 'draconic',
  infernal: 'infernal',
  primordial: 'primordial',
  aquan: 'aquan',
  auran: 'auran',
  ignan: 'ignan',
  terran: 'terran',
  sylvan: 'sylvan',
  undercommon: 'undercommon',
  druidic: 'druidic',
  "thieves' cant": 'cant',
  gnoll: 'gnoll',
  aarakocra: 'aarakocra',
  gith: 'gith',
};

const BYPASS: Record<string, string> = {
  magical: 'mgc',
  adamantine: 'ada',
  silvered: 'sil',
};

const mod = (score: number) => Math.floor((score - 10) / 2);
const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

/** "Primordial (Auran, Terran)" → auran, terran. */
function languageKeys(name: string): string[] {
  // Every language: dnd5e's two categories, as its own compendium has it.
  if (name.toLowerCase() === 'all') return ['standard', 'exotic'];
  const m = /^(.+?)\s*\((.+)\)$/.exec(name);
  if (m && m[1].toLowerCase() === 'primordial')
    return m[2].split(',').map((d) => LANGUAGES[d.trim().toLowerCase()] ?? '');
  return [LANGUAGES[name.toLowerCase()] ?? ''];
}

export function damage(t: CreatureReading['immune'], custom: string[] = []) {
  return {
    value: t.types,
    bypasses: t.bypasses.map((b) => BYPASS[b]).filter(Boolean),
    custom: [...t.custom, ...custom].join('; '),
  };
}

/** Condition immunities by dnd5e's keys ("disease" is `diseased`); one it
 * lacks is kept in the custom note. */
export const conditionTraits = (r: CreatureReading) => ({
  value: r.conditionImmune.conditions.map(conditionKey).filter(Boolean),
  custom: [
    ...r.conditionImmune.conditions.filter((c) => !conditionKey(c)),
    ...r.conditionImmune.custom,
  ].join('; '),
});

function typeData(r: CreatureReading, notes: string[]) {
  const tags = r.type.tags.map((t) =>
    t.replace(/\b\w/g, (c) => c.toUpperCase()),
  );
  const out = {
    value: r.type.value.toLowerCase(),
    subtype: tags.join(', '),
    swarm: r.type.swarm ? (SIZE[r.type.swarm] ?? '') : '',
    custom: '',
  };
  if (r.type.choose.length) {
    out.value = 'custom';
    out.custom = r.type.choose
      .map((c) => c[0].toUpperCase() + c.slice(1))
      .join(' or ');
    notes.push(`its type is a choice (${out.custom})`);
  }
  return out;
}

/** A number and so many times the proficiency bonus as one bonus: "+2",
 * "2 + @prof", "-1 + 2 * @prof"; '' for neither. */
function withProf(n: number, times: number): string {
  if (!times) return n ? signed(n) : '';
  const prof = times === 1 ? '@prof' : `${times} * @prof`;
  return n ? `${n} + ${prof}` : prof;
}

/** A creature's actor id (a journal's `{@creature}` link finds it). */
export const creatureId = (source: string, name: string): string =>
  stableId(`monster:${source}:${name}`);

export function creatureToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const r = readCreature(rec, ctx.sideDataCr);
  const id = creatureId(r.source, r.name);
  const notes = [...r.notes];
  if (r.size.length > 1)
    notes.push(`it can be ${r.size.join(' or ')}: the largest is used`);
  const size =
    SIZE[
      [...r.size]
        .sort((a, b) => 'TSMLHG'.indexOf(a) - 'TSMLHG'.indexOf(b))
        .at(-1) ?? 'M'
    ] ?? 'med';

  const abilities = Object.fromEntries(
    ABILITIES.map((a) => {
      const save = r.saves[a];
      // A save no better than the ability's modifier isn't proficient: some
      // creators list every save, the modifier alone where there's no
      // proficiency.
      const proficient = save != null && save > mod(r.abilities[a]) ? 1 : 0;
      const extra =
        save == null ? 0 : save - (mod(r.abilities[a]) + proficient * r.pbNow);
      return [
        a,
        {
          value: r.abilities[a],
          proficient,
          ...(extra && { bonuses: { check: '', save: signed(extra) } }),
        },
      ];
    }),
  );

  const skills: Record<string, unknown> = {};
  for (const [name, bonus] of Object.entries(r.skills)) {
    const key = SKILLS[name];
    if (!key) {
      notes.push(`skill "${name}" has no dnd5e key`);
      continue;
    }
    const ability = SKILL_ABILITY[key];
    const over = bonus - mod(r.abilities[ability]);
    // Proficient or expertise, whichever the bonus reaches; the rest a bonus.
    const value = Math.max(0, Math.min(2, Math.floor(over / r.pb)));
    const extra = over - value * r.pbNow;
    // Always with its ability: dnd5e stores a skill that has none as Dexterity's.
    skills[key] = {
      value,
      ability,
      ...(extra && { bonuses: { check: signed(extra), passive: '' } }),
    };
  }

  // The sheet works its Passive Perception out: what the printed one differs
  // by is a bonus to it.
  if (r.passive) {
    const own = skills.prc as { value: number; bonuses?: { check: string } };
    const value = own?.value ?? 0;
    const check = Number(own?.bonuses?.check || 0);
    const worked = r.passive.native
      ? 10
      : 10 +
        mod(r.abilities.wis) +
        check +
        (r.passive.pb ? 0 : value * r.pbNow);
    const passive = withProf(
      r.passive.value - worked,
      r.passive.pb ? r.passive.pb - value : 0,
    );
    if (passive)
      skills.prc = {
        ...(own ?? { value: 0, ability: 'wis' }),
        bonuses: { check: own?.bonuses?.check ?? '', passive },
      };
  }

  const langs: string[] = [];
  const langCustom = [...r.languageNotes];
  // dnd5e's 2024 compendium lists the languages a creature understands but
  // can't speak; its 2014 one leaves them to the note.
  const known = [
    ...r.languages,
    ...(ctx.rules === '2014' ? [] : r.understands),
  ];
  for (const name of known) {
    const keys = languageKeys(name);
    if (keys.every(Boolean)) langs.push(...keys);
    else langCustom.unshift(name);
  }

  const movement: Record<string, unknown> = {
    units: 'ft',
    hover: r.speed.hover,
  };
  for (const m of ['walk', 'fly', 'swim', 'climb', 'burrow'] as const)
    if (r.speed[m] != null) movement[m] = String(r.speed[m]);

  const ranges: Record<string, number> = {};
  for (const s of [
    'darkvision',
    'blindsight',
    'tremorsense',
    'truesight',
  ] as const)
    if (r.senses[s] != null) ranges[s] = r.senses[s]!;

  if (r.ac.value != null && r.ac.text && !r.ac.natural)
    notes.push(`its Armor Class (${r.ac.value}) comes from ${r.ac.text}`);
  if (r.hp.special)
    notes.push(
      r.hp.average != null && rec.hp && (rec.hp as Entity).average == null
        ? `Hit Points: ${r.hp.special} (${r.hp.average} is written, for one)`
        : `Hit Points: ${r.hp.special}`,
    );
  const source = {
    book: ctx.source.abbreviation || ctx.source.json,
    page: r.page != null ? String(r.page) : '',
    custom: '',
    rules: ctx.rules,
    revision: 1,
    license: '',
  };
  const group = legendaryGroup(rec, ctx);
  const lair = readLairActions(group, r.name);
  const read = readFeatures(rec);
  const features = featureItems(id, r, [...read, ...lair.actions], source, ctx);
  notes.push(...features.notes);
  // Epic actions (a boss that acts at the end of each player character's
  // turn) are used as legendary actions: one a turn, so as many a round as
  // there are player characters. Written for one, as its Hit Points are.
  const epic = read.some((f) => f.epic === 'action');
  if (epic)
    notes.push(
      'its epic actions are legendary actions: it has one for each player character (1 is written; set Legendary Actions to the party size)',
    );
  const casting = spellcastingItems(
    id,
    r,
    (Array.isArray(rec.spellcasting) ? rec.spellcasting : [])
      .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
      .map(readSpellcasting),
    source,
    ctx,
  );
  notes.push(...casting.notes);
  const gear = gearItems(
    id,
    r,
    [
      ...features.items,
      ...legendaryItem(id, rec, r, source, ctx),
      ...lairItem(id, lair.intro, source),
      ...casting.items,
    ],
    ctx,
  );
  notes.push(...gear.notes);
  // dnd5e adds a shield it holds to "natural": the printed number has it.
  const ac =
    r.ac.value == null
      ? { calc: 'default' }
      : { calc: 'natural', flat: r.ac.value - shieldBonus(gear.items) };
  const spells = Object.fromEntries(
    Object.entries(casting.actor.slots).map(([lv, n]) => [
      `spell${lv}`,
      { value: n, override: n },
    ]),
  );

  const data = {
    _id: id,
    name: r.name,
    type: 'npc',
    system: {
      identifier: slugify(r.name),
      abilities,
      skills,
      ...(Object.keys(spells).length && { spells }),
      attributes: {
        ac,
        hp: {
          value: r.hp.average,
          max: r.hp.average,
          formula: r.hp.formula,
        },
        init: {
          ability: '',
          bonus:
            r.initiativeProficiency && !r.pbNow
              ? String(r.initiativeProficiency * r.pb)
              : r.initiativeProficiency === 2
                ? '@prof * 2'
                : r.initiativeProficiency === 1
                  ? '@prof'
                  : '',
        },
        movement,
        senses: {
          units: 'ft',
          ranges,
          special: [
            ...r.senses.special,
            ...(r.passive?.text
              ? [`Passive Perception ${r.passive.text}`]
              : []),
          ].join('; '),
        },
        ...(casting.actor.ability && { spellcasting: casting.actor.ability }),
        ...(casting.actor.casterLevel && {
          spell: { level: casting.actor.casterLevel },
        }),
      },
      details: {
        alignment: r.alignment,
        cr: r.cr,
        type: typeData(r, notes),
        // What no item holds: a rating's words, its lore and a lair's regional
        // effects. Its pictures come last, once copied (`pictures.ts`).
        biography: {
          value:
            (r.crText
              ? renderEntry(`{@b Challenge Rating:} ${r.crText}`, 'foundry')
              : '') +
            [
              ['Saving Throws', bonusesInWords(rec.save)],
              ['Skills', bonusesInWords(rec.skill)],
            ]
              .filter(([, words]) => words)
              .map(([name, words]) =>
                renderEntry(`{@b ${name}:} ${words}`, 'foundry'),
              )
              .join('') +
            loreText(rec, 'monster', ctx) +
            (Array.isArray(group?.regionalEffects)
              ? `<h2>Regional Effects</h2>${renderEntry(group.regionalEffects as never, 'foundry')}`
              : ''),
          public: '',
        },
      },
      traits: {
        size,
        di: damage(r.immune),
        dr: damage(r.resist),
        dv: damage(r.vulnerable),
        ci: conditionTraits(r),
        languages: {
          value: [...new Set(langs)],
          custom: langCustom.join('; '),
          communication: r.telepathy
            ? {
                telepathy: {
                  value: r.telepathy.value,
                  units: r.telepathy.units,
                },
              }
            : {},
        },
      },
      resources: {
        legact: {
          max: r.legendaryActions || (epic ? 1 : 0),
          spent: 0,
        },
        legres: { max: features.legendaryResistance, spent: 0 },
        lair: lairOf(rec, group, ctx),
      },
      source,
    },
    prototypeToken: {
      name: r.name,
      width: TOKEN[size] ?? 1,
      height: TOKEN[size] ?? 1,
    },
    items: gear.items,
    effects: [],
    flags: {
      [FLAG_SCOPE]: { source: r.source, name: r.name, exporter: 'monster@1' },
    },
  };
  return { name: r.name, data, notes };
}

/**
 * Whether it has a lair: its legendary group has lair actions, or it has
 * more legendary actions in its lair. Under the 2014 rules lair actions
 * happen on initiative count 20, which is how dnd5e's sheet shows them;
 * the 2024 sheet goes by `value`.
 */
function lairOf(
  rec: Entity,
  group: Entity | undefined,
  ctx: FoundryExportContext,
) {
  const actions =
    Array.isArray(group?.lairActions) && group.lairActions.length > 0;
  const value = actions || rec.legendaryActionsLair != null;
  return {
    value,
    initiative: value && actions && ctx.rules === '2014' ? 20 : null,
    inside: false,
  };
}

/** The creature's legendary group (its lair actions and regional effects). */
function legendaryGroup(
  rec: Entity,
  ctx: FoundryExportContext,
): Entity | undefined {
  const ref = (rec.legendaryGroup ?? {}) as { name?: string; source?: string };
  return ref.name && ref.source
    ? ctx.findLegendaryGroup?.(ref.name, ref.source)
    : undefined;
}

/**
 * A "Lair Actions" feature holding the text around a lair's actions (when
 * they happen, what can't be repeated); each action is a feature of its own
 * with activation "lair", which dnd5e's sheet lists under Lair Actions.
 */
function lairItem(
  actorId: string,
  intro: unknown[],
  source: Record<string, unknown>,
): Record<string, unknown>[] {
  if (!intro.length) return [];
  return [
    {
      _id: stableId(`${actorId}:item:lair-actions`),
      name: 'Lair Actions',
      type: 'feat',
      system: {
        description: {
          value: renderEntry(intro as never, 'foundry'),
          chat: '',
        },
        identifier: 'lair-actions',
        source,
        uses: { max: '', spent: 0, recovery: [] },
        activities: {},
        type: { value: 'monster', subtype: '' },
        properties: ['trait'],
      },
    },
  ];
}

/**
 * Under the 2014 rules, dnd5e's monster compendium gives a creature with
 * legendary actions a "Legendary Actions" trait holding the stat block's
 * introduction to them; the 2024 one doesn't.
 */
function legendaryItem(
  actorId: string,
  rec: Entity,
  r: CreatureReading,
  source: Record<string, unknown>,
  ctx: FoundryExportContext,
): Record<string, unknown>[] {
  if (ctx.rules !== '2014' || !r.legendaryActions) return [];
  return [
    {
      _id: stableId(`${actorId}:item:legendary-actions`),
      name: 'Legendary Actions',
      type: 'feat',
      system: {
        description: {
          value: renderEntry(
            legendaryIntro(rec as unknown as CreatureData, 'classic'),
            'foundry',
          ),
          chat: '',
        },
        identifier: 'legendary-actions',
        source,
        uses: { max: '', spent: 0, recovery: [] },
        activities: {},
        type: { value: 'monster', subtype: '' },
        properties: ['trait'],
      },
    },
  ];
}

/** Each skill key's ability (CONFIG.DND5E.skills). */
const SKILL_ABILITY: Record<string, (typeof ABILITIES)[number]> = {
  acr: 'dex',
  ani: 'wis',
  arc: 'int',
  ath: 'str',
  dec: 'cha',
  his: 'int',
  ins: 'wis',
  itm: 'cha',
  inv: 'int',
  med: 'wis',
  nat: 'int',
  prc: 'wis',
  prf: 'cha',
  per: 'cha',
  rel: 'int',
  slt: 'dex',
  ste: 'dex',
  sur: 'wis',
};
