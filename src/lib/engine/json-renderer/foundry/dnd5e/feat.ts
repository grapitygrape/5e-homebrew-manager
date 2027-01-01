// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/feat.ts — a feat as a dnd5e feat item.
 *
 * INTENT
 *   `readFeat` says what a feat grants; this maps it to dnd5e's feat data
 *   the way the 2024 compendium writes its own: the category as the feat
 *   subtype, the character level and repeatability as prerequisites, needed
 *   features as feature identifiers, the rest of the prerequisite as the
 *   requirements line, and the ability scores and proficiencies it grants
 *   as advancement (so the sheet asks when the feat is added).
 *
 * WHAT IT DOES
 *   Its uses, an activity and a lasting effect from its text and its
 *   `senses` and `resist` (`feature-activities.ts`).
 *
 * SPELLS
 *   Each spell it names (`additionalSpells`) is a cast activity linked to
 *   the world's compendia (`feature-spells.ts`); each spell the player
 *   picks is an ItemChoice of spells, with its uses. Sets that differ only
 *   in their class list are one choice from every list (Magic Initiate, as
 *   dnd5e writes it); other choices of sets are noted.
 *
 * SAVES AND EXPERTISE
 *   Saving throw proficiencies are a Trait ("saves:con", a choice of any
 *   "saves:*"); Expertise a Trait in dnd5e's "expertise" mode.
 *
 * REUSE NOTES
 *   - Pure. Descriptions are printed by the renderer (`renderEntry`).
 */
import type { Entity } from '../entity.ts';
import { readFeat, type FeatReading } from '../read/feat.ts';
import {
  fieldChanges,
  mergeChanges,
  readFeatureText,
  type FeatureUses,
} from '../read/feature-text.ts';
import { featureData } from './feature-activities.ts';
import {
  featureSpellActivities,
  featureSpellChoices,
  featureSpellGrants,
  learnedSpells,
} from './feature-spells.ts';
import {
  mergeSpellSets,
  readAdditionalSpells,
  readAdditionalSpellSets,
  type FeatureSpell,
} from '../read/additional-spells.ts';
import { renderEntry } from '../../api/index.ts';
import {
  abilityImprovement,
  advancementMap,
  trait,
  type AdvancementData,
} from './advancement.ts';
import { stableId } from './ids.ts';
import { gearEffects } from './own-gear.ts';
import { FLAG_SCOPE } from './spell.ts';
import { traitConfig, traitKeys } from './traits.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';
import type { ProficiencyKind } from '../read/proficiency.ts';

/** The site's feat categories as dnd5e's feat subtypes (CONFIG.DND5E.featureTypes.feat). */
const SUBTYPES: Record<string, string> = {
  O: 'origin',
  G: 'general',
  FS: 'fightingStyle',
  'FS:P': 'fightingStyle',
  'FS:R': 'fightingStyle',
  EB: 'epicBoon',
};

/** dnd5e's subtype for each of the site's feat categories (a class's
 * choices restrict to it). */
export const FEAT_SUBTYPES: Readonly<Record<string, string>> = SUBTYPES;

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** A feat's document id; site refs are case-insensitive, so the key is too. */
export const featId = (source: string, name: string): string =>
  stableId(`feat:${source.toLowerCase()}:${name.toLowerCase()}`);

const KINDS: ProficiencyKind[] = [
  'skills',
  'armor',
  'weapons',
  'tools',
  'languages',
];

function traitAdvancement(
  id: string,
  r: FeatReading,
  notes: string[],
): AdvancementData[] {
  const out: AdvancementData[] = [];
  for (const kind of KINDS) {
    const config = traitConfig(kind, r.proficiencies[kind], notes);
    if (config.grants.length || config.choices.length)
      out.push(trait(id, kind, 0, '', config));
  }
  if (r.mixed.length) {
    const choices = r.mixed
      .map((c) => ({
        count: c.count,
        pool: c.from.flatMap((f) => {
          if (f.includes(':')) return [f];
          const k = KINDS.map((kind) => traitKeys(kind, f)).find(Boolean);
          if (!k) notes.push(`proficiency: "${f}" has no dnd5e key`);
          return k ?? [];
        }),
      }))
      .filter((c) => c.pool.length);
    if (choices.length)
      out.push(trait(id, 'mixed', 0, '', { grants: [], choices }));
  }
  // Saving throws, as dnd5e's 2024 Resilient grants them ("saves:*").
  const saves = r.saves;
  if (saves && (saves.fixed.length || saves.choose.length))
    out.push(
      trait(id, 'saves', 0, '', {
        grants: saves.fixed.map((a) => `saves:${a}`),
        choices: saves.choose.map((c) => ({
          count: c.count,
          pool:
            !c.from.length || c.from.length === 6
              ? ['saves:*']
              : c.from.map((a) => `saves:${a}`),
        })),
      }),
    );
  return [...out, ...expertiseTrait(id, r.expertise, notes)];
}

/**
 * Expertise: dnd5e's "expertise" mode, which only raises a skill the
 * character is proficient in (its 2024 Skill Expert). A background's too.
 */
export function expertiseTrait(
  id: string,
  ex: FeatReading['expertise'],
  notes: string[],
): AdvancementData[] {
  if (!ex) return [];
  const grants = ex.fixed.flatMap((name) => {
    const k = traitKeys('skills', name) ?? traitKeys('tools', name);
    if (!k) notes.push(`expertise: "${name}" has no dnd5e key`);
    return k ?? [];
  });
  if (!grants.length && !ex.anyProficient) return [];
  const t = trait(id, 'expertise', 0, '', {
    grants,
    choices: ex.anyProficient
      ? [{ count: ex.anyProficient, pool: ['skills:*'] }]
      : [],
  });
  (t.configuration as Record<string, unknown>).mode = 'expertise';
  return [t];
}

/** How a feat-like record is written: its id, dnd5e type and exporter. */
export interface FeatDocumentOptions {
  id: string;
  type: { value: string; subtype: string };
  exporter: string;
  /** Lines before its text (a reward's type), which nothing is read from. */
  lead?: unknown[];
}

/**
 * The uses of a charm: its casts, when none come back and they are all the
 * same ones (one spell, or several that share them). dnd5e keeps a charm's on
 * the charm, where the sheet counts them.
 */
function limitedUses(cast: FeatureSpell[]): FeatureUses | undefined {
  const [first] = cast;
  if (first?.use.kind !== 'limited') return undefined;
  const { count, each } = first.use;
  if (cast.length > 1 && each) return undefined;
  const same = cast.every(
    ({ use }) =>
      use.kind === 'limited' && use.count === count && use.each === each,
  );
  if (!same) return undefined;
  const max = count === 'pb' ? '@prof' : String(count);
  return { max, recovery: [], casting: true };
}

/**
 * A feat-like record (a feat, an optional feature) as a dnd5e feat item:
 * its prerequisites, requirements, and ability scores and proficiencies as
 * advancement. `notes` collects what couldn't be carried over.
 */
export function featDocument(
  rec: Entity,
  r: FeatReading,
  ctx: FoundryExportContext,
  opts: FeatDocumentOptions,
  notes: string[],
): ExportedDocument {
  const { id } = opts;
  const text = readFeatureText(rec.entries ?? []);
  const spells =
    mergeSpellSets(readAdditionalSpellSets(rec)) ?? readAdditionalSpells(rec);
  notes.push(...spells.notes);
  // "Cast it once without a spell slot" with no spell named (one chosen
  // later): the uses belong to a cast activity there's no spell for.
  const { granted, cast } = learnedSpells(spells, ctx);
  const uses =
    text.uses?.casting && !cast.length
      ? undefined
      : (text.uses ?? limitedUses(cast));
  const does = featureData(id, r.name, {
    ...text,
    uses,
    changes: mergeChanges(text.changes, fieldChanges(rec)),
  });
  const casts = featureSpellActivities(
    id,
    { ...spells, spells: cast, notes: [] },
    ctx,
    Object.keys(does.activities).length,
    !!uses,
    !!uses?.slot,
  );
  notes.push(...casts.notes);
  const learned = featureSpellGrants(
    id,
    { ...spells, spells: granted, notes: [] },
    ctx,
    r.name,
  );
  const chosen = featureSpellChoices(id, spells, ctx, { name: r.name });
  notes.push(...chosen.notes);
  if (casts.activities.length) {
    // Casting is what it's used for: a bare utility activity adds nothing.
    for (const [k, a] of Object.entries(does.activities))
      if (a.type === 'utility') delete does.activities[k];
    for (const a of casts.activities) does.activities[a._id] = a;
  }
  const data = {
    _id: id,
    name: r.name,
    type: 'feat',
    system: {
      description: {
        value: renderEntry(
          [
            ...(opts.lead ?? []),
            ...((rec.entries ?? []) as unknown[]),
          ] as never,
          'foundry',
        ),
        chat: '',
      },
      source: {
        book: ctx.source.abbreviation || ctx.source.json,
        page: r.page != null ? String(r.page) : '',
        custom: '',
        rules: ctx.rules,
        revision: 1,
        license: '',
      },
      type: opts.type,
      prerequisites: {
        level: r.level,
        repeatable: r.repeatable,
        // dnd5e names a needed optional feature as "feat:<identifier>".
        ...((r.features.length || r.optionalFeatures.length) && {
          items: [
            ...r.features.map(slug),
            ...r.optionalFeatures.map((n) => `feat:${slug(n)}`),
          ],
        }),
      },
      requirements: r.requirements,
      properties: [],
      uses: does.uses,
      activities: does.activities,
      advancement: advancementMap([
        ...(r.ability ? [abilityImprovement(id, r.ability)] : []),
        ...traitAdvancement(id, r, notes),
        ...learned.advancement,
        ...chosen.advancement,
      ]),
      identifier: slug(r.name),
    },
    effects: [...does.effects, ...gearEffects(id, r.proficiencies, ctx)],
    flags: {
      [FLAG_SCOPE]: { source: r.source, name: r.name, exporter: opts.exporter },
    },
  };
  return { name: r.name, data, notes };
}

export function featToFoundry(
  feat: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const r = readFeat(feat, ctx.rules === '2024' ? 'one' : 'classic');
  const notes = [...r.notes];
  const subtype = r.category ? SUBTYPES[r.category] : undefined;
  if (r.category && !subtype)
    notes.push(`category "${r.category}" has no dnd5e feat subtype`);
  return featDocument(
    feat,
    r,
    ctx,
    {
      id: featId(r.source, r.name),
      type: { value: 'feat', subtype: subtype ?? '' },
      exporter: 'feat@1',
    },
    notes,
  );
}
