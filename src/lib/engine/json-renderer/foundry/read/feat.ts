// Generated copy, edits will be replaced.
/**
 * src/foundry/read/feat.ts — what a feat grants, as data.
 *
 * INTENT
 *   A feat is mostly text, but a few of its fields decide how a character
 *   sheet treats it: its category (origin, general, fighting style, epic
 *   boon), who can take it (a character level, a feature they need, and
 *   everything else as words), whether it can be taken again, the ability
 *   scores it raises, and the proficiencies it grants. `readFeat` reads
 *   those from a site or homebrew feat so a writer never parses site data.
 *
 * WHAT IT READS
 *   - `prerequisite`: a character level every alternative shares becomes
 *     `level`; a `feature` every alternative names becomes `features`, an
 *     `optionalfeature` `optionalFeatures`; the rest is printed the
 *     renderer's way (`prerequisiteText`, tags as plain words) as
 *     `requirements`. A class level ("Level 5+ Warlock") stays in the
 *     words, it isn't a character level, unless `classLevel` asks for it
 *     (an optional feature's).
 *   - `ability` through `readAbilityImprovement` (`./ability.ts`).
 *   - Proficiencies through `readProficiencies`; `skillToolLanguageProficiencies`
 *     (one choice across skills, tools and languages) as mixed choices;
 *     `savingThrowProficiencies` and `expertise` (skills by name, or "any
 *     skill you're proficient in").
 *
 * REUSE NOTES
 *   - Pure. What it can't read goes to `notes`.
 */
import { prerequisiteText } from '../../core/prerequisite.ts';
import type { Entity } from '../entity.ts';
import { untag } from './text.ts';
import {
  readAbilityImprovement,
  type AbilityImprovementReading,
} from './ability.ts';
import { readProficiencies, type ProficiencyReading } from './proficiency.ts';

type Raw = Record<string, unknown>;

/** One choice that may mix skills, tools and languages ("three skills or tools"). */
export interface MixedChoice {
  count: number;
  /** `skills:*`, `tool:*`, `languages:*` for "any", else names as written. */
  from: string[];
}

export interface FeatReading {
  name: string;
  source: string;
  page?: number;
  /** The site's category code (`O`, `G`, `FS`, `EB`, …), when it has one. */
  category?: string;
  /** The character level it needs, when every alternative needs the same one. */
  level: number | null;
  /** Features it needs ("Fighting Style"). */
  features: string[];
  /** Optional features it needs ("Thirsting Blade"), by name. */
  optionalFeatures: string[];
  /** The class whose level `level` is, when it's a class level ("Warlock"). */
  levelClass?: string;
  /** Every other prerequisite, in the renderer's words. */
  requirements: string;
  repeatable: boolean;
  ability: AbilityImprovementReading | null;
  proficiencies: ProficiencyReading;
  mixed: MixedChoice[];
  /** Saving throws it grants ("con"), and choices of them. */
  saves?: { fixed: string[]; choose: { count: number; from: string[] }[] };
  /** Skills it gives Expertise in: by name, and how many of the skills
   * the character is proficient in (`anyProficientSkill`). */
  expertise?: { fixed: string[]; anyProficient: number };
  notes: string[];
}

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** The first alternative of a list field, noting the rest. */
function firstOf(rec: Entity, key: string, notes: string[]): Raw {
  const list = (Array.isArray(rec[key]) ? rec[key] : []) as Raw[];
  if (list.length > 1)
    notes.push(`${key}: only the first of ${list.length} alternatives is read`);
  return list[0] ?? {};
}

/** `savingThrowProficiencies`: `{ con: true }`, `{ choose: { from } }`. */
function readSaves(rec: Entity, notes: string[]): FeatReading['saves'] {
  const out: NonNullable<FeatReading['saves']> = { fixed: [], choose: [] };
  for (const [k, v] of Object.entries(
    firstOf(rec, 'savingThrowProficiencies', notes),
  )) {
    const c = v as Raw | undefined;
    if (ABILITIES.includes(k) && v === true) out.fixed.push(k);
    else if (k === 'choose' && Array.isArray(c?.from))
      out.choose.push({
        count: typeof c.count === 'number' ? c.count : 1,
        from: (c.from as unknown[]).filter((a): a is string =>
          ABILITIES.includes(String(a)),
        ),
      });
    else notes.push(`savingThrowProficiencies: "${k}" isn't read`);
  }
  return out;
}

/** `expertise`: `{ anyProficientSkill: 1 }`, `{ stealth: true }`. */
export function readExpertise(
  rec: Entity,
  notes: string[],
): NonNullable<FeatReading['expertise']> {
  const out = { fixed: [] as string[], anyProficient: 0 };
  for (const [k, v] of Object.entries(firstOf(rec, 'expertise', notes))) {
    if (k === 'anyProficientSkill' && typeof v === 'number')
      out.anyProficient += v;
    else if (v === true) out.fixed.push(k);
    else notes.push(`expertise: "${k}" isn't read`);
  }
  return out;
}

/** The keys every alternative has with the same value. */
function sharedValue(list: Raw[], key: string): unknown {
  const first = JSON.stringify(list[0]?.[key]);
  return list.length && list.every((p) => JSON.stringify(p[key]) === first)
    ? list[0][key]
    : undefined;
}

function readPrerequisites(
  rec: Entity,
  style: 'classic' | 'one',
  classLevel: boolean,
  notes: string[],
): Pick<
  FeatReading,
  'level' | 'levelClass' | 'features' | 'optionalFeatures' | 'requirements'
> {
  const list = (
    Array.isArray(rec.prerequisite) ? rec.prerequisite : []
  ) as Raw[];
  const lv = sharedValue(list, 'level');
  const level =
    typeof lv === 'number'
      ? lv
      : classLevel && typeof (lv as Raw | undefined)?.level === 'number'
        ? ((lv as Raw).level as number)
        : null;
  const cls =
    level != null && typeof lv === 'object' ? (lv as Raw).class : null;
  const levelClass =
    cls && typeof (cls as Raw).name === 'string'
      ? String((cls as Raw).name)
      : undefined;
  const feat = sharedValue(list, 'feature');
  const features = Array.isArray(feat) ? feat.map(String) : [];
  // "thirsting blade|xphb" → "thirsting blade".
  const opt = sharedValue(list, 'optionalfeature');
  const optionalFeatures = Array.isArray(opt)
    ? opt.map((o) => String(o).split('|')[0].trim())
    : [];
  const rest = list
    .map((p) => {
      const out = { ...p };
      if (level != null) delete out.level;
      if (features.length) delete out.feature;
      if (optionalFeatures.length) delete out.optionalfeature;
      return out;
    })
    .filter((p) => Object.keys(p).length);
  let requirements = '';
  try {
    // Plain words: dnd5e shows the line as text.
    requirements = untag(prerequisiteText(rest, { style, isSkipPrefix: true }));
  } catch (e) {
    notes.push(`prerequisite: ${(e as Error).message}`);
  }
  return {
    level,
    ...(levelClass && { levelClass }),
    features,
    optionalFeatures,
    requirements,
  };
}

const MIXED_ANY: Record<string, string> = {
  anySkill: 'skills:*',
  anyTool: 'tool:*',
  anyLanguage: 'languages:*',
  anyArtisansTool: 'tool:art:*',
  anyMusicalInstrument: 'tool:music:*',
};

function readMixed(rec: Entity, notes: string[]): MixedChoice[] {
  const list = Array.isArray(rec.skillToolLanguageProficiencies)
    ? (rec.skillToolLanguageProficiencies as Raw[])
    : [];
  if (list.length > 1)
    notes.push(
      'skillToolLanguageProficiencies: only the first alternative is read',
    );
  const out: MixedChoice[] = [];
  for (const c of (Array.isArray(list[0]?.choose)
    ? list[0].choose
    : []) as Raw[]) {
    const from = (Array.isArray(c.from) ? c.from : []).map(
      (f) => MIXED_ANY[String(f)] ?? String(f).toLowerCase(),
    );
    if (from.length)
      out.push({ count: typeof c.count === 'number' ? c.count : 1, from });
  }
  return out;
}

export interface ReadFeatOptions {
  /** A class level ("Level 5+ Warlock") is the level it needs, as dnd5e
   * writes an optional feature's (an invocation's); for a feat it stays
   * in the words. */
  classLevel?: boolean;
}

/** "Repeatable" as a field, or as a named entry (2024 invocations). */
const repeatable = (rec: Entity): boolean =>
  rec.repeatable === true ||
  JSON.stringify(rec.entries ?? []).includes('"name":"Repeatable"');

export function readFeat(
  rec: Entity,
  style: 'classic' | 'one' = 'one',
  opts: ReadFeatOptions = {},
): FeatReading {
  const notes: string[] = [];
  const proficiencies = readProficiencies({
    skills: rec.skillProficiencies,
    armorProficiencies: rec.armorProficiencies,
    weaponProficiencies: rec.weaponProficiencies,
    toolProficiencies: rec.toolProficiencies,
    languageProficiencies: rec.languageProficiencies,
  });
  return {
    name: String(rec.name ?? ''),
    source: String(rec.source ?? ''),
    ...(typeof rec.page === 'number' && { page: rec.page }),
    ...(typeof rec.category === 'string' && { category: rec.category }),
    ...readPrerequisites(rec, style, !!opts.classLevel, notes),
    repeatable: repeatable(rec),
    ability: readAbilityImprovement(rec.ability, notes),
    proficiencies,
    mixed: readMixed(rec, notes),
    ...(rec.savingThrowProficiencies != null && {
      saves: readSaves(rec, notes),
    }),
    ...(rec.expertise != null && { expertise: readExpertise(rec, notes) }),
    notes: [...notes, ...proficiencies.notes],
  };
}
