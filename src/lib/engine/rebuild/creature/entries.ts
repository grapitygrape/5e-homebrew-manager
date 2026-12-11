// Generated copy of 5etools-rebuild src/creature/entries.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature/entries.ts — a creature's text sections as upstream's
 * bestiary page builds them: traits, actions, bonus actions, reactions,
 * legendary and mythic actions (spellcasting woven in where upstream puts
 * it), lair actions and regional effects from the legendary group, and
 * variants (with the dragon-as-innate-spellcaster variant upstream adds).
 *
 * Ports of Renderer.monster.getSubEntries and its helpers, and of
 * RenderBestiary's _getRenderedSection (js/render.js,
 * js/render-bestiary.js). Entries stay 5etools data; spellcasting stays a
 * `spellcasting` entry for core to expand.
 */
import { spellcastingEntries } from '../core/entries.ts';
import type { Entry, EntryObject } from '../core/types.ts';
import {
  abilityMod,
  ascSort,
  ascSortLower,
  crToNumber,
  crToPb,
  legendaryIntro,
  numberToText,
  ordinalForm,
  stripTags,
  type CreatureData,
  type CreatureStyle,
} from './format.ts';

export type SectionKey =
  | 'trait'
  | 'action'
  | 'bonus'
  | 'reaction'
  | 'legendary'
  | 'mythic'
  | 'lairActions'
  | 'regionalEffects';

export interface CreatureSection {
  key: SectionKey;
  /** "Actions"; "" for the classic page's traits, which have a rule
   * instead of a heading. */
  title: string;
  /** The `actionNote` and the like, after the title in brackets. */
  note?: string;
  /** The `actionHeader` and the like, or the legendary actions' intro. */
  intro: Entry[];
  entries: Entry[];
  /** The depth the entries are read at (spellcasting always at 2). */
  depth: number;
}

type Obj = EntryObject;

const TITLES: Record<string, string> = {
  action: 'Actions',
  bonus: 'Bonus Actions',
  reaction: 'Reactions',
  legendary: 'Legendary Actions',
  mythic: 'Mythic Actions',
};

const TRAIT_ORDER = [
  'temporary statblock',
  'special equipment',
  'shapechanger',
];

/** SortUtil.monTraitSort: by `sort`, then "… Only)" names last, then
 * "Special Equipment" and friends first, then by name. */
function traitSort(a: Obj, b: Obj): number {
  const as = a.sort as number | undefined;
  const bs = b.sort as number | undefined;
  if (as != null && bs != null) return as - bs;
  if (as != null) return -1;
  if (bs != null) return 1;
  if (!a.name && !b.name) return 0;
  const ac = stripTags(a.name ?? '')
    .toLowerCase()
    .trim();
  const bc = stripTags(b.name ?? '')
    .toLowerCase()
    .trim();
  const onlyA = !!a.name?.endsWith(' Only)');
  const onlyB = !!b.name?.endsWith(' Only)');
  if (!onlyA && onlyB) return -1;
  if (onlyA && !onlyB) return 1;
  const ia = TRAIT_ORDER.indexOf(ac);
  const ib = TRAIT_ORDER.indexOf(bc);
  if (~ia && ~ib) return ia - ib;
  if (~ia) return -1;
  if (~ib) return 1;
  return ascSort(ac, bc);
}

/** Spellcasting shown as `prop`, as Renderer.monster.getSpellcastingRenderedTraits:
 * a legendary or mythic one with header entries and its spells hidden is a
 * plain list item; one that would print nothing is dropped. */
function spellTraits(mon: CreatureData, prop: string) {
  return ((mon.spellcasting as Obj[] | undefined) ?? [])
    .filter((e) => ((e.displayAs as string | undefined) || 'trait') === prop)
    .flatMap((e): { entry: Obj; isSpell: boolean }[] => {
      const headers = e.headerEntries as Entry[] | undefined;
      if (
        (prop === 'legendary' || prop === 'mythic') &&
        headers?.length &&
        (e.hidden as string[] | undefined)?.includes(prop)
      )
        return [
          {
            entry: { type: 'item', name: e.name, entries: headers },
            isSpell: false,
          },
        ];
      const entry = { ...e, type: e.type || 'spellcasting' };
      if (
        entry.type === 'spellcasting' &&
        !(spellcastingEntries(entry)[0] as Obj).entries?.length
      )
        return [];
      return [{ entry, isSpell: true }];
    });
}

type Part = { entry: Obj; isSpell: boolean };
const own = (mon: CreatureData, prop: string): Part[] =>
  ((mon[prop] as Obj[] | undefined) ?? []).map((e) => ({
    entry: structuredClone(e),
    isSpell: false,
  }));

/** Renderer.monster._getOrderedActionsBonusActions: spellcasting goes into
 * the actions after the last attack, at its place by name. */
function ordered(mon: CreatureData, prop: string): Part[] {
  const actions = own(mon, prop);
  const spells = spellTraits(mon, prop);
  if (!spells.length || !actions.length) return [...actions, ...spells];
  const ixLastAttack = actions.findLastIndex(({ entry: e }) => {
    const first = e.entries?.[0];
    return typeof first === 'string' && /\{@atkr? /.test(first);
  });
  const attacks = ~ixLastAttack ? actions.slice(0, ixLastAttack) : [];
  const other = ~ixLastAttack ? actions.slice(ixLastAttack) : actions;
  for (const s of spells) {
    if (!s.entry.name) {
      other.push(s);
      continue;
    }
    const ix = other.findIndex(
      ({ entry: e }) => !!e.name && ascSortLower(e.name, s.entry.name!) >= 0,
    );
    if (~ix) other.splice(ix, 0, s);
    else other.push(s);
  }
  return [...attacks, ...other];
}

/** Legendary and mythic actions as upstream lays them out: runs of
 * actions as hanging lists, spellcasting between them. */
function asLists(parts: Part[]): Entry[] {
  const out: Entry[] = [];
  let list: Entry[] | null = null;
  for (const { entry, isSpell } of parts) {
    if (isSpell) {
      out.push(entry);
      list = null;
      continue;
    }
    if (entry.name && entry.entries) entry.type ||= 'item';
    if (!list) {
      list = [];
      out.push({ type: 'list', style: 'list-hang-notitle', items: list });
    }
    list.push(entry);
  }
  return out;
}

const intro = (mon: CreatureData, prop: string): Entry[] =>
  (mon[`${prop}Header`] as Entry[] | undefined) ?? [];

/** Every section with something in it, in page order. `legendaryGroup`:
 * the creature's group (lair actions, regional effects). */
export function creatureSections(
  mon: CreatureData,
  style: CreatureStyle,
  legendaryGroup?: Record<string, unknown> | null,
): CreatureSection[] {
  const out: CreatureSection[] = [];
  const note = (prop: string) =>
    mon[`${prop}Note`] != null ? { note: String(mon[`${prop}Note`]) } : {};

  const traits = [...own(mon, 'trait'), ...spellTraits(mon, 'trait')].sort(
    (a, b) => traitSort(a.entry, b.entry),
  );
  if (traits.length)
    out.push({
      key: 'trait',
      title: style === 'classic' ? '' : 'Traits',
      ...(style === 'classic' ? {} : note('trait')),
      intro: [],
      entries: traits.map((t) => t.entry),
      depth: 2,
    });

  for (const prop of ['action', 'bonus', 'reaction'] as const) {
    const parts = ordered(mon, prop);
    if (parts.length)
      out.push({
        key: prop,
        title: TITLES[prop],
        ...note(prop),
        intro: intro(mon, prop),
        entries: parts.map((p) => p.entry),
        depth: 2,
      });
  }

  for (const prop of ['legendary', 'mythic'] as const) {
    const parts = ordered(mon, prop);
    if (parts.length)
      out.push({
        key: prop,
        title: TITLES[prop],
        ...note(prop),
        intro:
          prop === 'legendary' ? legendaryIntro(mon, style) : intro(mon, prop),
        entries: asLists(parts),
        depth: 1,
      });
  }

  const group = legendaryGroup ?? undefined;
  for (const [key, title] of [
    ['lairActions', 'Lair Actions'],
    ['regionalEffects', 'Regional Effects'],
  ] as const)
    if (group?.[key])
      out.push({
        key,
        title,
        intro: [],
        entries: group[key] as Entry[],
        depth: 1,
      });
  return out;
}

// --- variants -----------------------------------------------------------------------

// Renderer.monster.dragonCasterVariant's spell lists, by highest spell level
// and color: the community's (legacy) and Fizban's.
const SPELLS_UNOFFICIAL: Record<number, Record<string, string[]>> = {
  2: {
    black: ['darkness', "Melf's acid arrow", 'fog cloud', 'scorching ray'],
    green: [
      'ray of sickness',
      'charm person',
      'detect thoughts',
      'invisibility',
      'suggestion',
    ],
    white: ['ice knife|XGE', "Snilloc's snowball swarm|XGE"],
    brass: [
      'see invisibility',
      'magic mouth',
      'blindness/deafness',
      'sleep',
      'detect thoughts',
    ],
    bronze: [
      'gust of wind',
      'misty step',
      'locate object',
      'blur',
      'witch bolt',
      'thunderwave',
      'shield',
    ],
    copper: [
      'knock',
      'sleep',
      'detect thoughts',
      'blindness/deafness',
      "tasha's hideous laughter",
    ],
  },
  3: {
    blue: [
      'wall of sand|XGE',
      'thunder step|XGE',
      'lightning bolt',
      'blink',
      'magic missile',
      'slow',
    ],
    red: [
      'fireball',
      'scorching ray',
      'haste',
      'erupting earth|XGE',
      "Aganazzar's scorcher|XGE",
    ],
    gold: [
      'slow',
      'fireball',
      'dispel magic',
      'counterspell',
      "Aganazzar's scorcher|XGE",
      'shield',
    ],
    silver: [
      'sleet storm',
      'protection from energy',
      'catnap|XGE',
      'locate object',
      'identify',
      "Leomund's tiny hut",
    ],
  },
  4: {
    black: [
      'vitriolic sphere|XGE',
      'sickening radiance|XGE',
      "Evard's black tentacles",
      'blight',
      'hunger of Hadar',
    ],
    white: ['fire shield', 'ice storm', 'sleet storm'],
    brass: [
      'charm monster|XGE',
      'sending',
      'wall of sand|XGE',
      'hypnotic pattern',
      'tongues',
    ],
    copper: [
      'polymorph',
      'greater invisibility',
      'confusion',
      'stinking cloud',
      'major image',
      'charm monster|XGE',
    ],
  },
  5: {
    blue: [
      'telekinesis',
      'hold monster',
      'dimension door',
      'wall of stone',
      'wall of force',
    ],
    green: [
      'cloudkill',
      'charm monster|XGE',
      'modify memory',
      'mislead',
      'hallucinatory terrain',
      'dimension door',
    ],
    bronze: [
      'steel wind strike|XGE',
      'control winds|XGE',
      'watery sphere|XGE',
      'storm sphere|XGE',
      'tidal wave|XGE',
    ],
    gold: [
      'hold monster',
      'immolation|XGE',
      'wall of fire',
      'greater invisibility',
      'dimension door',
    ],
    silver: [
      'cone of cold',
      'ice storm',
      'teleportation circle',
      'skill empowerment|XGE',
      'creation',
      "Mordenkainen's private sanctum",
    ],
  },
  6: {
    white: ['cone of cold', 'wall of ice'],
    brass: [
      'scrying',
      "Rary's telepathic bond",
      "Otto's irresistible dance",
      'legend lore',
      'hold monster',
      'dream',
    ],
  },
  7: {
    black: [
      'power word pain|XGE',
      'finger of death',
      'disintegrate',
      'hold monster',
    ],
    blue: ['chain lightning', 'forcecage', 'teleport', 'etherealness'],
    green: ['project image', 'mirage arcane', 'prismatic spray', 'teleport'],
    bronze: [
      'whirlwind|XGE',
      'chain lightning',
      'scatter|XGE',
      'teleport',
      'disintegrate',
      'lightning bolt',
    ],
    copper: [
      'symbol',
      'simulacrum',
      'reverse gravity',
      'project image',
      "Bigby's hand",
      'mental prison|XGE',
      'seeming',
    ],
    silver: [
      "Otiluke's freezing sphere",
      'prismatic spray',
      'wall of ice',
      'contingency',
      'arcane gate',
    ],
  },
  8: {
    gold: [
      'sunburst',
      'delayed blast fireball',
      'antimagic field',
      'teleport',
      'globe of invulnerability',
      'maze',
    ],
  },
};
const SPELLS_FTD: Record<number, Record<string, string[]>> = {
  1: { deep: ['command', 'dissonant whispers', 'faerie fire'] },
  2: {
    black: ['blindness/deafness', 'create or destroy water'],
    green: ['invisibility', 'speak with animals'],
    white: ['gust of wind'],
    brass: ['create or destroy water', 'speak with animals'],
    bronze: ['beast sense', 'detect thoughts', 'speak with animals'],
    copper: ['lesser restoration', 'phantasmal force'],
  },
  3: {
    blue: ['create or destroy water', 'major image'],
    red: ['bane', 'heat metal', 'hypnotic pattern', 'suggestion'],
    gold: ['bless', 'cure wounds', 'slow', 'suggestion', 'zone of truth'],
    silver: ['beacon of hope', 'calm emotions', 'hold person', 'zone of truth'],
    deep: ['command', 'dissonant whispers', 'faerie fire', 'water breathing'],
  },
  4: {
    black: ['blindness/deafness', 'create or destroy water', 'plant growth'],
    white: ['gust of wind'],
    brass: ['create or destroy water', 'speak with animals', 'suggestion'],
    copper: ['lesser restoration', 'phantasmal force', 'stone shape'],
  },
  5: {
    blue: ['arcane eye', 'create or destroy water', 'major image'],
    red: [
      'bane',
      'dominate person',
      'heat metal',
      'hypnotic pattern',
      'suggestion',
    ],
    green: ['invisibility', 'plant growth', 'speak with animals'],
    bronze: [
      'beast sense',
      'control water',
      'detect thoughts',
      'speak with animals',
    ],
    gold: [
      'bless',
      'commune',
      'cure wounds',
      'geas',
      'slow',
      'suggestion',
      'zone of truth',
    ],
    silver: [
      'beacon of hope',
      'calm emotions',
      'hold person',
      'polymorph',
      'zone of truth',
    ],
  },
  6: {
    white: ['gust of wind', 'ice storm'],
    brass: [
      'create or destroy water',
      'locate creature',
      'speak with animals',
      'suggestion',
    ],
    deep: [
      'command',
      'dissonant whispers',
      'faerie fire',
      'passwall',
      'water breathing',
    ],
  },
  7: {
    black: [
      'blindness/deafness',
      'create or destroy water',
      'insect plague',
      'plant growth',
    ],
    blue: [
      'arcane eye',
      'create or destroy water',
      'major image',
      'project image',
    ],
    red: [
      'bane',
      'dominate person',
      'heat metal',
      'hypnotic pattern',
      'power word stun',
      'suggestion',
    ],
    green: [
      'invisibility',
      'mass suggestion',
      'plant growth',
      'speak with animals',
    ],
    bronze: [
      'beast sense',
      'control water',
      'detect thoughts',
      "heroes' feast",
      'speak with animals',
    ],
    copper: [
      'lesser restoration',
      'move earth',
      'phantasmal force',
      'stone shape',
    ],
    silver: [
      'beacon of hope',
      'calm emotions',
      'hold person',
      'polymorph',
      'teleport',
      'zone of truth',
    ],
  },
  8: {
    gold: [
      'bless',
      'commune',
      'cure wounds',
      'geas',
      'plane shift',
      'slow',
      'suggestion',
      'word of recall',
      'zone of truth',
    ],
  },
};

/** The spells for the highest level, else the nearest lower level that has
 * the color (dragonCasterVariant._getMeta_getExampleSpells). */
function exampleSpells(
  lookup: Record<number, Record<string, string[]>>,
  color: string,
  maxLevel: number,
): string[] {
  if (lookup[maxLevel]?.[color]) return lookup[maxLevel][color];
  while (--maxLevel > -1)
    if (lookup[maxLevel]?.[color]) return lookup[maxLevel][color];
  return [];
}

/** Renderer.monster.dragonCasterVariant.getVariantEntries: for a dragon
 * with a `dragonCastingColor` and no spellcasting of its own. */
export function dragonCasterVariants(mon: CreatureData): Entry[] {
  const color = mon.dragonCastingColor as string | undefined;
  if (!color || mon.spellcasting) return [];
  const chaMod = abilityMod(mon.cha as number);
  const pb = crToPb(mon.cr) ?? 0;
  const maxLevel = Math.floor(crToNumber(mon.cr) / 3);
  const dc = pb + chaMod + 8;
  const toHit = pb + chaMod;
  const details = (seeSpells: boolean) => {
    const level =
      maxLevel === 0
        ? `${chaMod === 1 ? 'This' : 'These'} spells are Cantrips.`
        : `${chaMod === 1 ? 'The' : 'Each'} spell's level can be no higher than ${ordinalForm(maxLevel)}.`;
    const filter = seeSpells
      ? ` See the {@filter spell page|spells|level=${[...Array(maxLevel + 1).keys()].join(';')}} for a list of spells the dragon is capable of casting.`
      : '';
    return `This dragon can innately cast ${numberToText(chaMod)} spell${chaMod === 1 ? '' : 's'}, once per day${chaMod === 1 ? '' : ' each'}, requiring no material components. ${level} The dragon's spell save DC is {@dc ${dc}}, and it has {@hit ${toHit}} to hit with spell attacks.${filter}`;
  };
  const ftd = exampleSpells(SPELLS_FTD, color, maxLevel);
  const unofficial = exampleSpells(SPELLS_UNOFFICIAL, color, maxLevel);
  const out: Entry[] = [];
  if (ftd.length)
    out.push({
      type: 'variant',
      name: 'Dragons as Innate Spellcasters',
      source: 'FTD',
      entries: [
        details(false),
        "A suggested spell list is shown below, but you can also choose spells to reflect the dragon's character. A dragon who innately casts {@filter druid|spells|class=druid} spells feels different from one who casts {@filter warlock|spells|class=warlock} spells. You can also give a dragon spells of a higher level than this rule allows, but such a tweak might increase the dragon's challenge rating—especially if those spells deal damage or impose conditions on targets.",
        { type: 'list', items: ftd.map((s) => `{@spell ${s}}`) },
      ],
    });
  out.push({
    type: 'variant',
    name: 'Dragons as Innate Spellcasters',
    ...(mon.source !== 'MM' ? { source: 'MM', page: 86 } : {}),
    entries: [
      'Dragons are innately magical creatures that can master a few spells as they age, using this variant.',
      "A young or older dragon can innately cast a number of spells equal to its Charisma modifier. Each spell can be cast once per day, requiring no material components, and the spell's level can be no higher than one-third the dragon's challenge rating (rounded down). The dragon's bonus to hit with spell attacks is equal to its proficiency bonus + its Charisma bonus. The dragon's spell save DC equals 8 + its proficiency bonus + its Charisma modifier.",
      `{@note ${details(true)}${unofficial.length ? ' A selection of examples are shown below:' : ''}}`,
      // Upstream adds the list even when it's empty; it prints nothing.
      ...(unofficial.length
        ? [
            {
              type: 'list',
              style: 'list-italic',
              items: unofficial.map((s) => `{@spell ${s}}`),
            },
          ]
        : []),
    ],
  });
  return out;
}

/** The creature's own variants, then the dragon caster variant. */
export const creatureVariants = (mon: CreatureData): Entry[] => [
  ...((mon.variant as Entry[] | undefined) ?? []),
  ...dragonCasterVariants(mon),
];
