// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/traits.ts — proficiency names as dnd5e trait keys.
 *
 * INTENT
 *   dnd5e's Trait advancement grants proficiencies by key: `skills:ath`,
 *   `armor:lgt`, `weapon:mar:rapier`, `tool:art:smith`, `languages:standard:common`.
 *   A pool ends in `*` (`tool:music:*`). These tables turn a proficiency
 *   reading's names into those keys; a name with no key is a note, not a
 *   failure, so a world still gets everything else. A language the book made
 *   up goes on the sheet through an effect (`languageGrants`), as text.
 *
 * REUSE NOTES
 *   - The tables follow dnd5e's own config (CONFIG.DND5E.skills, weaponIds,
 *     tools, languages) and the SRD's weapon and tool lists.
 */
import type { EffectData } from './activities.ts';
import { stableId } from './ids.ts';
import { itemEffect } from './item-effects.ts';
import type {
  ProficiencyGrants,
  ProficiencyKind,
} from '../read/proficiency.ts';

export const SKILLS: Record<string, string> = {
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

const ARMOR: Record<string, string> = {
  light: 'lgt',
  'light armor': 'lgt',
  medium: 'med',
  'medium armor': 'med',
  heavy: 'hvy',
  'heavy armor': 'hvy',
  shield: 'shl',
  shields: 'shl',
};

const SIMPLE = [
  'club',
  'dagger',
  'greatclub',
  'handaxe',
  'javelin',
  'light hammer',
  'mace',
  'quarterstaff',
  'sickle',
  'spear',
  'dart',
  'light crossbow',
  'shortbow',
  'sling',
];
const MARTIAL = [
  'battleaxe',
  'flail',
  'glaive',
  'greataxe',
  'greatsword',
  'halberd',
  'lance',
  'longsword',
  'maul',
  'morningstar',
  'pike',
  'rapier',
  'scimitar',
  'shortsword',
  'trident',
  'warhammer',
  'war pick',
  'whip',
  'blowgun',
  'hand crossbow',
  'heavy crossbow',
  'longbow',
  'musket',
  'net',
  'pistol',
];
/** The SRD's weapon properties a proficiency filter can name. */
const WEAPON_PROPERTIES: Record<string, string[]> = {
  dagger: ['finesse', 'light'],
  dart: ['finesse'],
  handaxe: ['light'],
  'light hammer': ['light'],
  sickle: ['light'],
  club: ['light'],
  'hand crossbow': ['light'],
  rapier: ['finesse'],
  scimitar: ['finesse', 'light'],
  shortsword: ['finesse', 'light'],
  whip: ['finesse'],
};
/** The weapons used at range, of both categories. */
const RANGED = [
  'light crossbow',
  'dart',
  'shortbow',
  'sling',
  'blowgun',
  'hand crossbow',
  'heavy crossbow',
  'longbow',
  'musket',
  'net',
  'pistol',
];
const weaponId = (name: string) => name.replace(/[^a-z]/g, '');

function weaponKey(name: string): string[] | null {
  if (name === 'simple' || name === 'simple weapons') return ['weapon:sim'];
  if (name === 'martial' || name === 'martial weapons') return ['weapon:mar'];
  // dnd5e has no category for them, only the two it knows.
  if (name === 'firearms') return ['weapon:mar:musket', 'weapon:mar:pistol'];
  const filter = /^\*(simple|martial):(.+)$/.exec(name);
  if (filter) {
    const props = filter[2].split(';');
    const list = filter[1] === 'simple' ? SIMPLE : MARTIAL;
    const cat = filter[1] === 'simple' ? 'sim' : 'mar';
    return list
      .filter((w) =>
        props[0] === 'ranged' || props[0] === 'melee'
          ? RANGED.includes(w) === (props[0] === 'ranged')
          : WEAPON_PROPERTIES[w]?.some((p) => props.includes(p)),
      )
      .map((w) => `weapon:${cat}:${weaponId(w)}`);
  }
  const single = name.replace(/s$/, '');
  for (const n of [name, single]) {
    if (SIMPLE.includes(n)) return [`weapon:sim:${weaponId(n)}`];
    if (MARTIAL.includes(n)) return [`weapon:mar:${weaponId(n)}`];
  }
  return null;
}

const TOOLS: Record<string, string> = {
  "alchemist's supplies": 'art:alchemist',
  "brewer's supplies": 'art:brewer',
  "calligrapher's supplies": 'art:calligrapher',
  "carpenter's tools": 'art:carpenter',
  "cartographer's tools": 'art:cartographer',
  "cobbler's tools": 'art:cobbler',
  "cook's utensils": 'art:cook',
  "glassblower's tools": 'art:glassblower',
  "jeweler's tools": 'art:jeweler',
  "leatherworker's tools": 'art:leatherworker',
  "mason's tools": 'art:mason',
  "painter's supplies": 'art:painter',
  "potter's tools": 'art:potter',
  "smith's tools": 'art:smith',
  "tinker's tools": 'art:tinker',
  "weaver's tools": 'art:weaver',
  "woodcarver's tools": 'art:woodcarver',
  'disguise kit': 'disg',
  'forgery kit': 'forg',
  'herbalism kit': 'herb',
  "navigator's tools": 'navg',
  "poisoner's kit": 'pois',
  "thieves' tools": 'thief',
  'dice set': 'game:dice',
  'dragonchess set': 'game:chess',
  'playing card set': 'game:card',
  'playing cards': 'game:card',
  bagpipes: 'music:bagpipes',
  drum: 'music:drum',
  dulcimer: 'music:dulcimer',
  flute: 'music:flute',
  horn: 'music:horn',
  lute: 'music:lute',
  lyre: 'music:lyre',
  'pan flute': 'music:panflute',
  shawm: 'music:shawm',
  viol: 'music:viol',
  'vehicles (air)': 'vehicle:air',
  'vehicles (land)': 'vehicle:land',
  'vehicles (space)': 'vehicle:space',
  'vehicles (water)': 'vehicle:water',
};

/** dnd5e's armor ids (CONFIG.DND5E.armorIds), by name without " armor". */
const ARMOR_IDS: Record<string, string> = {
  padded: 'padded',
  leather: 'leather',
  'studded leather': 'studded',
  hide: 'hide',
  'chain shirt': 'chainshirt',
  'scale mail': 'scalemail',
  breastplate: 'breastplate',
  'half plate': 'halfplate',
  'ring mail': 'ringmail',
  'chain mail': 'chainmail',
  splint: 'splint',
  plate: 'plate',
  shield: 'shield',
};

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

/** "light", "medium" or "heavy", for an armor of the SRD's. */
export const armorWeight = (name: string): string | undefined =>
  ARMOR_WEIGHT[
    name
      .toLowerCase()
      .trim()
      .replace(/ armor$/, '')
  ];

/** A base weapon's category, when dnd5e knows the weapon: "simple", "martial" or ''. */
export const baseWeaponCategory = (name: string): 'simple' | 'martial' | '' => {
  const n = name.toLowerCase().trim();
  return SIMPLE.includes(n) ? 'simple' : MARTIAL.includes(n) ? 'martial' : '';
};

/**
 * dnd5e's id for a base weapon, armor, shield or tool ("longsword",
 * "halfplate", "thief"), which proficiency checks go by; '' for an item
 * dnd5e has no id for.
 */
export function baseItemId(
  kind: 'weapon' | 'armor' | 'tool',
  name: string,
): string {
  const n = name.toLowerCase().trim();
  if (kind === 'weapon')
    return SIMPLE.includes(n) || MARTIAL.includes(n) ? weaponId(n) : '';
  if (kind === 'armor') return ARMOR_IDS[n.replace(/ armor$/, '')] ?? '';
  return TOOLS[n]?.split(':').pop() ?? '';
}

const LANGUAGES: Record<string, string> = {
  common: 'standard:common',
  'common sign language': 'standard:sign',
  draconic: 'standard:draconic',
  dwarvish: 'standard:dwarvish',
  elvish: 'standard:elvish',
  giant: 'standard:giant',
  gnomish: 'standard:gnomish',
  goblin: 'standard:goblin',
  halfling: 'standard:halfling',
  orc: 'standard:orc',
  aarakocra: 'exotic:aarakocra',
  abyssal: 'exotic:abyssal',
  celestial: 'exotic:celestial',
  'deep speech': 'exotic:deep',
  druidic: 'exotic:druidic',
  gith: 'exotic:gith',
  gnoll: 'exotic:gnoll',
  infernal: 'exotic:infernal',
  primordial: 'exotic:primordial',
  aquan: 'exotic:primordial:aquan',
  auran: 'exotic:primordial:auran',
  ignan: 'exotic:primordial:ignan',
  terran: 'exotic:primordial:terran',
  sylvan: 'exotic:sylvan',
  "thieves' cant": 'exotic:cant',
  undercommon: 'exotic:undercommon',
};

const POOLS: Record<ProficiencyKind, Record<string, string>> = {
  skills: { '*any': 'skills:*' },
  armor: {},
  weapons: {
    '*any': 'weapon:*',
    simple: 'weapon:sim:*',
    martial: 'weapon:mar:*',
  },
  tools: {
    '*any': 'tool:*',
    '*artisan': 'tool:art:*',
    '*instrument': 'tool:music:*',
    '*gaming': 'tool:game:*',
  },
  languages: {
    '*any': 'languages:*',
    '*standard': 'languages:standard:*',
    '*exotic': 'languages:exotic:*',
  },
};

/** Generic names that are a pick from a pool ("artisan's tools": any one
 * artisan's tool), as `POOLS` tokens. */
const GENERIC: Partial<Record<ProficiencyKind, Record<string, string>>> = {
  tools: {
    "artisan's tools": '*artisan',
    "artisan's tool": '*artisan',
    'artisan tools': '*artisan',
    'musical instrument': '*instrument',
    'musical instruments': '*instrument',
    'gaming set': '*gaming',
    'gaming sets': '*gaming',
    'any tool': '*any',
    tool: '*any',
  },
};

/** A category of armor, or one armor of it ("breastplate"). */
function armorKey(name: string): string[] | null {
  if (ARMOR[name]) return [`armor:${ARMOR[name]}`];
  const id = baseItemId('armor', name);
  const weight = armorWeight(name);
  return id && weight ? [`armor:${ARMOR[weight]}:${id}`] : null;
}

/** One name as its trait keys, or null when dnd5e has no key for it. */
export function traitKeys(
  kind: ProficiencyKind,
  name: string,
): string[] | null {
  switch (kind) {
    case 'skills':
      return SKILLS[name] ? [`skills:${SKILLS[name]}`] : null;
    case 'armor':
      return armorKey(name);
    case 'weapons':
      return weaponKey(name);
    case 'tools':
      return TOOLS[name] ? [`tool:${TOOLS[name]}`] : null;
    case 'languages':
      return LANGUAGES[name] ? [`languages:${LANGUAGES[name]}`] : null;
  }
}

export interface TraitConfig {
  grants: string[];
  choices: { count: number; pool: string[] }[];
}

/** A kind's grants as a Trait configuration; names with no key go to `notes`,
 * but weapons and armor given outright, which `gearEffects` gives. */
export function traitConfig(
  kind: ProficiencyKind,
  grants: ProficiencyGrants,
  notes: string[],
): TraitConfig {
  const generic = GENERIC[kind] ?? {};
  const keys = (name: string, pool: boolean): string[] => {
    const k =
      (pool && POOLS[kind][generic[name] ?? name]
        ? [POOLS[kind][generic[name] ?? name]]
        : null) ?? traitKeys(kind, name);
    if (!k && (pool || (kind !== 'weapons' && kind !== 'armor')))
      notes.push(`${kind}: "${name}" has no dnd5e key`);
    return k ?? [];
  };
  // A choice from every skill is a choice from any skill.
  const allSkills = Object.values(SKILLS).map((k) => `skills:${k}`);
  const whole = (pool: string[]) =>
    kind === 'skills' && allSkills.every((k) => pool.includes(k))
      ? ['skills:*']
      : pool;
  // A generic name granted outright ("artisan's tools") is a pick of one.
  const fixed = grants.fixed.filter((n) => !generic[n]);
  const picks = grants.fixed
    .filter((n) => generic[n])
    .map((n) => ({ count: 1, from: [generic[n]] }));
  return {
    grants: [...new Set(fixed.flatMap((n) => keys(n, false)))],
    choices: [...grants.choose, ...picks]
      .map((c) => ({
        count: c.count,
        pool: whole([...new Set(c.from.flatMap((n) => keys(n, true)))]),
      }))
      .filter((c) => c.pool.length),
  };
}

const SMALL_WORDS = new Set(['of', 'the', 'and']);

/** "scharde tongue" → "Scharde Tongue"; the grants hold names in lower case. */
export const titled = (name: string): string =>
  name.replace(/[^\s-]+/g, (w, at: number) =>
    at && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1),
  );

/**
 * A record's languages: those dnd5e has keys for as a Trait configuration,
 * and those it hasn't ("umbral|TestBook") as an effect that adds their names
 * to the sheet's own list. That list is one text parted by semicolons, and an
 * effect's "add" puts its value right behind what is there, so the value starts
 * with one. 5etools' "other" names no language: a note asks for it.
 */
export function languageGrants(
  ownerId: string,
  grants: ProficiencyGrants,
  notes: string[],
  known: readonly { name?: unknown }[] = [],
): { config: TraitConfig; effects: EffectData[] } {
  const own = grants.fixed.filter(
    (n) => n !== 'other' && !traitKeys('languages', n),
  );
  if (grants.fixed.includes('other'))
    notes.push(
      'languages: "other" in the data names no language, so one is missing',
    );
  const config = traitConfig(
    'languages',
    {
      ...grants,
      fixed: grants.fixed.filter((n) => n !== 'other' && !own.includes(n)),
    },
    notes,
  );
  if (!own.length) return { config, effects: [] };
  const names = own.map((n) =>
    String(
      known.find((l) => String(l.name).toLowerCase() === n)?.name ?? titled(n),
    ),
  );
  const effect = itemEffect(
    ownerId,
    `Languages: ${names.join(', ')}`,
    [
      {
        key: 'system.traits.languages.custom',
        type: 'add',
        value: `; ${names.join('; ')}`,
      },
    ],
    true,
  );
  return {
    config,
    effects: [{ ...effect, _id: stableId(`${ownerId}:effect:languages`) }],
  };
}
