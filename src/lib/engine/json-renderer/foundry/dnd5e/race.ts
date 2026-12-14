// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/race.ts — a species (race) as a dnd5e race item and
 * its traits as feats.
 *
 * INTENT
 *   The way dnd5e's 2024 compendium writes a species: the race item holds
 *   its size (a Size advancement), speeds, senses and creature type, its
 *   ability scores and proficiencies as advancement, and an ItemGrant of
 *   its traits, each a feat of type "race" in the same compendium
 *   ("Stonecunning", requirements "Dwarf").
 *
 * LINKS
 *   A trait shared by a race and its subraces is one document. The traits
 *   link by UUID into the export's species compendium
 *   (`ctx.packs.race`); without it they point at `world.unlinked` and the
 *   race says so.
 *
 * NOT YET
 *   Lineage choices (dnd5e's ItemChoice; 5etools' versions export as their
 *   own species), spells, and the traits' own activities and effects.
 *   Every named trait is its own feat, where dnd5e's 2014 compendium folds
 *   the ones that only grant proficiencies into the race's Trait.
 *
 * REUSE NOTES
 *   - Pure. Records come through `resolveFile` (subraces merged in, as the
 *     site lists them); descriptions through the renderer.
 */
import { renderEntry, resolveFile } from '../../api/index.ts';
import type { Entity } from '../entity.ts';
import type { ProficiencyKind } from '../read/proficiency.ts';
import { readRace, type RaceReading } from '../read/race.ts';
import {
  abilityImprovement,
  advancementMap,
  advId,
  itemGrant,
  trait,
  type AdvancementData,
} from './advancement.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import { FLAG_SCOPE } from './spell.ts';
import { traitConfig, type TraitConfig } from './traits.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

/** The brew key the species compendium is keyed by in `ctx.packs`. */
export const RACE_PACK_KEY = 'race';

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const raceId = (r: { source: string; name: string }) =>
  stableId(`race:${r.source}:${r.name}`);

const source = (r: RaceReading, ctx: FoundryExportContext) => ({
  book: ctx.source.abbreviation || ctx.source.json,
  page: r.page != null ? String(r.page) : '',
  custom: '',
  rules: ctx.rules,
  revision: 1,
  license: '',
});

const flags = (r: { source: string; name: string }, exporter: string) => ({
  [FLAG_SCOPE]: { source: r.source, name: r.name, exporter },
});

function proficiencyAdvancement(
  id: string,
  r: RaceReading,
  rules: FoundryExportContext['rules'],
  notes: string[],
): AdvancementData[] {
  const kinds: ProficiencyKind[] = ['skills', 'tools', 'armor', 'weapons'];
  const merged: TraitConfig = { grants: [], choices: [] };
  for (const k of kinds) {
    const c = traitConfig(k, r.proficiencies[k], notes);
    merged.grants.push(...c.grants);
    merged.choices.push(...c.choices);
  }
  const languages = traitConfig('languages', r.proficiencies.languages, notes);
  // dnd5e's 2014 species grant their resistances through a Trait; its 2024
  // ones through an effect on the trait that gives them (not written yet).
  const defenses = r.defenses.grants.length + r.defenses.choices.length;
  if (rules === '2014') {
    merged.grants.push(...r.defenses.grants);
    merged.choices.push(...r.defenses.choices);
  } else if (defenses)
    notes.push(
      "resistances and immunities: the 2024 traits' effects aren't written yet",
    );
  const has = (c: TraitConfig) => c.grants.length > 0 || c.choices.length > 0;
  return [
    ...(has(merged) ? [trait(id, 'proficiencies', 0, '', merged)] : []),
    ...(has(languages) ? [trait(id, 'languages', 0, '', languages)] : []),
  ];
}

/** One species: the race item first, then its traits. */
export function raceToFoundry(
  race: Entity,
  ctx: FoundryExportContext,
): ExportedDocument[] {
  const r = readRace(race);
  const id = raceId(r);
  const notes = [...r.notes];
  const pack = ctx.packs?.[RACE_PACK_KEY];
  if (!pack && r.traits.length)
    notes.push(
      `the species compendium isn't known, so its traits link to ${UNLINKED_PACK}`,
    );

  const traits: ExportedDocument[] = r.traits.map((t) => {
    // The same trait (a base race's, in each of its subraces) is one document.
    const tid = stableId(
      `race-trait:${r.source}:${t.name}:${JSON.stringify(t.entries)}`,
    );
    return {
      name: t.name,
      notes: [],
      data: {
        _id: tid,
        name: t.name,
        type: 'feat',
        system: {
          description: { value: renderEntry(t.entries, 'foundry'), chat: '' },
          source: source(r, ctx),
          type: { value: 'race', subtype: '' },
          prerequisites: { level: null, repeatable: false },
          requirements: r.name,
          properties: [],
          uses: { max: '', spent: 0, recovery: [] },
          activities: {},
          advancement: {},
          identifier: slug(t.name),
        },
        effects: [],
        flags: flags({ source: r.source, name: t.name }, 'race-trait@1'),
      },
    };
  });

  const advancement: AdvancementData[] = [
    {
      _id: advId(id, 'size', 0),
      type: 'Size',
      configuration: { sizes: r.sizes },
      value: {},
      level: 0,
      name: '',
      hint: r.sizeHint,
      flags: {},
    },
    ...(r.ability ? [abilityImprovement(id, r.ability)] : []),
    ...proficiencyAdvancement(id, r, ctx.rules, notes),
    ...(traits.length
      ? [
          itemGrant(
            id,
            0,
            traits.map((t) => ({ uuid: compendiumUuid(pack, t.data._id) })),
            `${r.name} Traits`,
          ),
        ]
      : []),
  ];

  const speeds = Object.fromEntries(
    Object.entries(r.speeds).map(([k, v]) => [k, String(v)]),
  );
  const doc: ExportedDocument = {
    name: r.name,
    notes,
    data: {
      _id: id,
      name: r.name,
      type: 'race',
      system: {
        description: {
          value: renderEntry(r.intro, 'foundry'),
          chat: '',
        },
        source: source(r, ctx),
        identifier: slug(r.name),
        type: { value: r.creatureType, subtype: '', custom: '' },
        movement: { units: 'ft', hover: false, speeds },
        senses: {
          units: 'ft',
          special: '',
          ranges: {
            darkvision: r.senses.darkvision ?? null,
            blindsight: r.senses.blindsight ?? null,
            tremorsense: null,
            truesight: null,
          },
        },
        advancement: advancementMap(advancement),
      },
      effects: [],
      flags: flags(r, 'race@1'),
    },
  };
  return [doc, ...traits];
}

/** Every species in a file, as `resolveFile` gives them, with their traits. */
export function racesToFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: { dependencies?: unknown[]; siteFiles?: unknown[] } = {},
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  const documents: ExportedDocument[] = [];
  const failed: FoundryExport['failed'] = [];
  const seen = new Set<string>();
  for (const rec of resolveFile(brew, files as never).records('race')) {
    const { __prop: _, ...race } = rec as Entity;
    try {
      if (race._copy)
        throw new Error(
          `copies ${String((race._copy as Entity).name)}, which isn't in this file or the files loaded with it`,
        );
      for (const d of raceToFoundry(race, ctx))
        if (!seen.has(d.data._id)) {
          seen.add(d.data._id);
          documents.push(d);
        }
    } catch (err) {
      failed.push({
        key: 'race',
        name: String(race.name ?? '?'),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { documents, failed };
}
