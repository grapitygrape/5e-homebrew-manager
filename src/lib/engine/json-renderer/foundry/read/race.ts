// Generated copy, edits will be replaced.
/**
 * src/foundry/read/race.ts — what a species (race) grants, as data.
 *
 * INTENT
 *   A character sheet takes a species' size, speeds, senses and creature
 *   type from its fields, its ability scores and proficiencies as questions
 *   to ask, and each of its traits ("Stonecunning") as a feature of its own.
 *   `readRace` reads those from a site or homebrew race, as the API
 *   resolves it (subraces merged in), so a writer never parses site data.
 *
 * WHAT IT READS
 *   - `size` as dnd5e's size keys; `sizeEntry`'s words as the hint.
 *   - `speed` (a number, or walk/fly/swim/climb/burrow; `true` is the
 *     walking speed); `darkvision` and `blindsight` in feet.
 *   - `creatureTypes`: the first as the type ("humanoid" when none), the others
 *     and `creatureTypeTags` as its subtype ("Humanoid (Plant)").
 *   - `ability` through `readAbilityImprovement`, proficiencies through
 *     `readProficiencies`, `feats` through `readFeatGrants`.
 *   - `resist`, `immune`, `vulnerable` and `conditionImmune` as trait keys
 *     (`dr:poison`), a choice ("one of acid, cold…") as a choice.
 *   - Traits: every named entry, except the ones the fields above already
 *     carry or that only describe (Age, Alignment, Size, Speed, Languages,
 *     Creature Type, Ability Score Increase, and Darkvision when the race
 *     gives its range).
 *
 * REUSE NOTES
 *   - Pure. What isn't exported yet (spells) goes to `notes`.
 */
import type { Entry } from '../../core/types.ts';
import type { Entity } from '../entity.ts';
import {
  readAbilityImprovement,
  type AbilityImprovementReading,
} from './ability.ts';
import { readProficiencies, type ProficiencyReading } from './proficiency.ts';
import { readFeatGrants, type FeatChoice, type FeatRef } from './background.ts';

type Raw = Record<string, unknown>;

export type SpeedMode = 'walk' | 'fly' | 'swim' | 'climb' | 'burrow';

export interface RaceTrait {
  name: string;
  entries: Entry[];
}

export interface RaceReading {
  name: string;
  source: string;
  page?: number;
  /** dnd5e's size keys: "tiny", "sm", "med", "lg", "huge", "grg". */
  sizes: string[];
  /** The size line's words ("Medium (about 4–5 feet tall)"). */
  sizeHint: string;
  speeds: Partial<Record<SpeedMode, number>>;
  senses: { darkvision?: number; blindsight?: number };
  creatureType: string;
  /** Its other types and tags, in words. */
  creatureSubtype: string;
  ability: AbilityImprovementReading | null;
  proficiencies: ProficiencyReading;
  /** Damage resistances, immunities and vulnerabilities and condition
   * immunities as trait keys: `dr:poison`, or a choice of one. */
  defenses: { grants: string[]; choices: { count: number; pool: string[] }[] };
  traits: RaceTrait[];
  /** Feats it grants, and feats the player picks ("an Origin feat of
   * your choice"). */
  feats: FeatRef[];
  featChoices: FeatChoice[];
  /** Text before the first trait ("Your elf character has…"). */
  intro: Entry[];
  notes: string[];
}

const SIZES: Record<string, string> = {
  T: 'tiny',
  S: 'sm',
  M: 'med',
  L: 'lg',
  H: 'huge',
  G: 'grg',
};

/** Named entries that only describe, or that the race's fields carry. */
const NOT_TRAITS = new Set([
  'age',
  'alignment',
  'size',
  'speed',
  'languages',
  'language',
  'creature type',
  'ability score increase',
  'ability score increases',
]);

const DEFENSE_KEYS: [string, string][] = [
  ['resist', 'dr'],
  ['immune', 'di'],
  ['vulnerable', 'dv'],
  ['conditionImmune', 'ci'],
];

/** `resist: ["poison"]`, or `[{ choose: { from: [...] } }]`, as trait keys. */
function readDefenses(rec: Entity, notes: string[]): RaceReading['defenses'] {
  const out: RaceReading['defenses'] = { grants: [], choices: [] };
  const key = (prefix: string, v: unknown) => {
    const name = String(v).toLowerCase();
    // dnd5e's key for a disease is "diseased".
    return `${prefix}:${prefix === 'ci' && name === 'disease' ? 'diseased' : name}`;
  };
  for (const [field, prefix] of DEFENSE_KEYS)
    for (const v of Array.isArray(rec[field])
      ? (rec[field] as unknown[])
      : []) {
      if (typeof v === 'string') out.grants.push(key(prefix, v));
      else if (
        v &&
        typeof v === 'object' &&
        Array.isArray(((v as Raw).choose as Raw | undefined)?.from)
      ) {
        const c = (v as Raw).choose as Raw;
        out.choices.push({
          count: typeof c.count === 'number' ? c.count : 1,
          pool: (c.from as unknown[]).map((x) => key(prefix, x)),
        });
      } else notes.push(`${field}: an entry that isn't a name or a choice`);
    }
  return out;
}

function readSpeeds(
  speed: unknown,
  notes: string[],
): Partial<Record<SpeedMode, number>> {
  if (typeof speed === 'number') return { walk: speed };
  if (!speed || typeof speed !== 'object') return {};
  const s = speed as Raw;
  const out: Partial<Record<SpeedMode, number>> = {};
  const walk = typeof s.walk === 'number' ? s.walk : undefined;
  for (const mode of ['walk', 'fly', 'swim', 'climb', 'burrow'] as const) {
    const v = s[mode];
    if (typeof v === 'number') out[mode] = v;
    else if (v === true && walk != null) out[mode] = walk;
    else if (
      v &&
      typeof v === 'object' &&
      typeof (v as Raw).number === 'number'
    ) {
      // "30 feet, if you aren't wearing heavy armor": the speed, the
      // condition noted.
      out[mode] = (v as Raw).number as number;
      notes.push(`speed: ${mode} has a condition dnd5e can't hold`);
    } else if (v != null) notes.push(`speed: ${mode} "${JSON.stringify(v)}"`);
  }
  return out;
}

/** The words of an entry, for the size hint. */
const words = (e: unknown): string =>
  typeof e === 'string'
    ? e
    : e && typeof e === 'object' && Array.isArray((e as Raw).entries)
      ? ((e as Raw).entries as unknown[]).map(words).join(' ')
      : '';

export function readRace(rec: Entity): RaceReading {
  const notes: string[] = [];
  const proficiencies = readProficiencies({
    skills: rec.skillProficiencies,
    armorProficiencies: rec.armorProficiencies,
    weaponProficiencies: rec.weaponProficiencies,
    toolProficiencies: rec.toolProficiencies,
    languageProficiencies: rec.languageProficiencies,
  });
  if (rec.additionalSpells != null)
    notes.push('additionalSpells: not exported yet');
  const feats = readFeatGrants(rec, notes);

  const sizes = (Array.isArray(rec.size) ? rec.size : []).flatMap((s) => {
    const key = SIZES[String(s)];
    if (!key) notes.push(`size "${String(s)}" has no dnd5e key`);
    return key ? [key] : [];
  });
  const senses: RaceReading['senses'] = {};
  if (typeof rec.darkvision === 'number') senses.darkvision = rec.darkvision;
  if (typeof rec.blindsight === 'number') senses.blindsight = rec.blindsight;

  const intro: Entry[] = [];
  const traits: RaceTrait[] = [];
  for (const e of rec.entries ?? []) {
    const named =
      e && typeof e === 'object' && typeof (e as Raw).name === 'string'
        ? (e as Raw)
        : null;
    if (!named) {
      if (!traits.length) intro.push(e);
      continue;
    }
    const name = String(named.name).trim();
    const key = name.toLowerCase().replace(/[.:]$/, '');
    if (NOT_TRAITS.has(key)) continue;
    if (key === 'darkvision' && senses.darkvision != null) continue;
    traits.push({
      name,
      entries: Array.isArray(named.entries) ? (named.entries as Entry[]) : [],
    });
  }

  const types = Array.isArray(rec.creatureTypes) ? rec.creatureTypes : [];
  return {
    name: String(rec.name ?? ''),
    source: String(rec.source ?? ''),
    ...(typeof rec.page === 'number' && { page: rec.page }),
    sizes,
    sizeHint: words(rec.sizeEntry).trim(),
    speeds: readSpeeds(rec.speed, notes),
    senses,
    creatureType: String(types[0] ?? 'humanoid'),
    creatureSubtype: [
      ...types.slice(1),
      ...(Array.isArray(rec.creatureTypeTags) ? rec.creatureTypeTags : []),
    ]
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
      .join(', '),
    ability: readAbilityImprovement(rec.ability, notes),
    proficiencies,
    defenses: readDefenses(rec, notes),
    traits,
    feats: feats.feats,
    featChoices: feats.choices,
    intro,
    notes: [...notes, ...proficiencies.notes],
  };
}
