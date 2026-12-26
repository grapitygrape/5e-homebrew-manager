// Generated copy, edits will be replaced.
/**
 * src/foundry/read/background.ts — what a background grants, as data.
 *
 * INTENT
 *   A character sheet needs three things from a background beyond its text:
 *   the ability scores it raises (2024 backgrounds: "+2 and +1, or +1 to
 *   three"), the feat it grants, and its proficiencies. `readBackground`
 *   reads those from a site or homebrew background so a writer never parses
 *   site data.
 *
 * WHAT IT READS
 *   - `ability` through `readAbilityImprovement`.
 *   - `feats` (`readFeatGrants`, a species' too): named feats
 *     (`"name|source": true`) as name and source, a feat version ("x; y")
 *     keeping its base name, the document a compendium holds; a free pick
 *     (`any`, `anyFromCategory`) as a choice; several options of one feat
 *     or one pick each as a choice of one. Options of several feats: the
 *     first is read, the rest noted.
 *   - Skill, tool, language, armor and weapon proficiencies through
 *     `readProficiencies`.
 *   - Starting equipment through `readStartingEquipment`.
 *   - A 2014 background's feature: a named entry "Feature: …" (or marked
 *     `data.isFeature`), here or one level down.
 *
 * REUSE NOTES
 *   - Pure.
 */
import type { Entry } from '../../core/types.ts';
import type { Entity } from '../entity.ts';
import {
  readAbilityImprovement,
  type AbilityImprovementReading,
} from './ability.ts';
import {
  readStartingEquipment,
  type StartingEquipmentReading,
} from './equipment.ts';
import { readExpertise, type FeatReading } from './feat.ts';
import { readProficiencies, type ProficiencyReading } from './proficiency.ts';

type Raw = Record<string, unknown>;

export interface FeatRef {
  name: string;
  /** The source as written (lower case when the ref gave one), else the background's. */
  source: string;
  /** The version after "; " ("Cleric"), when the ref names one. */
  version?: string;
}

/**
 * A feat the player picks: one of named feats, or any feat (of one of the
 * site's categories, "O" for origin), or both ("Alert, or any origin
 * feat").
 */
export interface FeatChoice {
  count: number;
  /** Named feats to pick from. */
  from: FeatRef[];
  /** Whether any feat may be picked, besides `from`. */
  any: boolean;
  /** The site's categories a free pick is limited to; empty for any feat. */
  categories: string[];
}

/** A 2014 background's feature ("Feature: Shelter of the Faithful"). */
export interface BackgroundFeature {
  /** Its name without "Feature: ". */
  name: string;
  entries: Entry[];
}

export interface BackgroundReading {
  name: string;
  source: string;
  page?: number;
  ability: AbilityImprovementReading | null;
  feats: FeatRef[];
  /** Feats the player picks (`any`, `anyFromCategory`, alternatives). */
  featChoices: FeatChoice[];
  proficiencies: ProficiencyReading;
  expertise?: FeatReading['expertise'];
  equipment: StartingEquipmentReading;
  features: BackgroundFeature[];
  notes: string[];
}

/** `"alert|xphb"` as a feat ref (a version keeps its base name). */
function featRef(key: string, rec: Entity): FeatRef {
  const [full, source] = key.split('|');
  const [name, version] = full.split(/;\s*/);
  return {
    name: name.trim(),
    source: (source || String(rec.source ?? '')).trim(),
    ...(version && { version: version.trim() }),
  };
}

/** A free pick in one `feats` object: `any: 1`, `anyFromCategory`. */
function freePick(key: string, v: unknown): FeatChoice | null {
  if (key === 'any' && typeof v === 'number')
    return { count: v, from: [], any: true, categories: [] };
  if (key === 'anyFromCategory' && v && typeof v === 'object') {
    const c = v as Raw;
    const cats = Array.isArray(c.category) ? c.category : [c.category];
    return {
      count: typeof c.count === 'number' ? c.count : 1,
      from: [],
      any: true,
      categories: cats.filter((x): x is string => typeof x === 'string'),
    };
  }
  return null;
}

/**
 * The `feats` field (a species' or background's): each object is one
 * option, its keys all granted together. One option: its named feats are
 * granted and its free picks (`any`, `anyFromCategory`) are choices.
 * Several options, each one feat or one free pick: a choice of one.
 */
export function readFeatGrants(
  rec: Entity,
  notes: string[],
): { feats: FeatRef[]; choices: FeatChoice[] } {
  const alts = (Array.isArray(rec.feats) ? rec.feats : []) as Raw[];
  const feats: FeatRef[] = [];
  const choices: FeatChoice[] = [];
  const unknown = (key: string) =>
    notes.push(`feats: "${key}" isn't a feat or a choice of one`);
  const single = alts.every((a) => Object.keys(a ?? {}).length === 1);
  if (alts.length > 1 && single) {
    const from: FeatRef[] = [];
    const cats = new Set<string>();
    let anyFeat = false;
    for (const a of alts) {
      const [[key, v]] = Object.entries(a);
      const free = freePick(key, v);
      if (v === true) from.push(featRef(key, rec));
      else if (free && !free.categories.length) anyFeat = true;
      else if (free) free.categories.forEach((c) => cats.add(c));
      else unknown(key);
    }
    const any = anyFeat || cats.size > 0;
    // Any feat at all is wider than any of a category.
    const categories = anyFeat ? [] : [...cats];
    return { feats, choices: [{ count: 1, from, any, categories }] };
  }
  if (alts.length > 1)
    notes.push(`feats: only the first of ${alts.length} alternatives is read`);
  for (const [key, v] of Object.entries(alts[0] ?? {})) {
    const free = freePick(key, v);
    if (v === true) feats.push(featRef(key, rec));
    else if (free) choices.push(free);
    else unknown(key);
  }
  return { feats, choices };
}

/** Named entries marked as the background's feature, here or one level down. */
function readFeatures(entries: unknown[]): BackgroundFeature[] {
  const out: BackgroundFeature[] = [];
  const visit = (list: unknown[], depth: number) => {
    for (const e of list) {
      if (!e || typeof e !== 'object') continue;
      const x = e as Raw;
      const name = typeof x.name === 'string' ? x.name : '';
      const marked =
        /^feature:/i.test(name) || (x.data as Raw | undefined)?.isFeature;
      if (name && marked)
        out.push({
          name: name.replace(/^feature:\s*/i, '').trim(),
          entries: Array.isArray(x.entries) ? (x.entries as Entry[]) : [],
        });
      else if (depth < 1 && Array.isArray(x.entries))
        visit(x.entries as unknown[], depth + 1);
    }
  };
  visit(entries, 0);
  return out;
}

export function readBackground(rec: Entity): BackgroundReading {
  const notes: string[] = [];
  const proficiencies = readProficiencies({
    skills: rec.skillProficiencies,
    armorProficiencies: rec.armorProficiencies,
    weaponProficiencies: rec.weaponProficiencies,
    toolProficiencies: rec.toolProficiencies,
    languageProficiencies: rec.languageProficiencies,
  });
  const feats = readFeatGrants(rec, notes);
  return {
    name: String(rec.name ?? ''),
    source: String(rec.source ?? ''),
    ...(typeof rec.page === 'number' && { page: rec.page }),
    ability: readAbilityImprovement(rec.ability, notes),
    feats: feats.feats,
    featChoices: feats.choices,
    proficiencies,
    ...(rec.expertise != null && { expertise: readExpertise(rec, notes) }),
    equipment: readStartingEquipment(rec.startingEquipment, notes),
    features: readFeatures(rec.entries ?? []),
    notes: [...notes, ...proficiencies.notes],
  };
}
