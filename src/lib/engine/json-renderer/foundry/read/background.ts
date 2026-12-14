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
 *   - `feats`: the first alternative's named feats (`"name|source": true`)
 *     as name and source; a feat version ("x; y") keeps its base name, the
 *     document a compendium holds. A choice of feat (`any`,
 *     `anyFromCategory`) or a second alternative is noted.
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
import { readProficiencies, type ProficiencyReading } from './proficiency.ts';

type Raw = Record<string, unknown>;

export interface FeatRef {
  name: string;
  /** The source as written (lower case when the ref gave one), else the background's. */
  source: string;
  /** The version after "; " ("Cleric"), when the ref names one. */
  version?: string;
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
  proficiencies: ProficiencyReading;
  equipment: StartingEquipmentReading;
  features: BackgroundFeature[];
  notes: string[];
}

function readFeats(rec: Entity, notes: string[]): FeatRef[] {
  const alts = (Array.isArray(rec.feats) ? rec.feats : []) as Raw[];
  if (alts.length > 1)
    notes.push(`feats: only the first of ${alts.length} alternatives is read`);
  const out: FeatRef[] = [];
  for (const [key, v] of Object.entries(alts[0] ?? {})) {
    if (v !== true) {
      notes.push(`feats: a choice of feat ("${key}") isn't exported yet`);
      continue;
    }
    const [full, source] = key.split('|');
    const [name, version] = full.split(/;\s*/);
    out.push({
      name: name.trim(),
      source: (source || String(rec.source ?? '')).trim(),
      ...(version && { version: version.trim() }),
    });
  }
  return out;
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
  for (const k of ['additionalSpells', 'expertise'])
    if (rec[k] != null) notes.push(`${k}: not exported yet`);
  return {
    name: String(rec.name ?? ''),
    source: String(rec.source ?? ''),
    ...(typeof rec.page === 'number' && { page: rec.page }),
    ability: readAbilityImprovement(rec.ability, notes),
    feats: readFeats(rec, notes),
    proficiencies,
    equipment: readStartingEquipment(rec.startingEquipment, notes),
    features: readFeatures(rec.entries ?? []),
    notes: [...notes, ...proficiencies.notes],
  };
}
