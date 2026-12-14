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
 * LINEAGES
 *   A species' versions (the site's "Elf; Drow Lineage") are lineage feats
 *   (type "race", subtype "lineage") in the same compendium, each holding
 *   what its version changes (its trait text, a longer darkvision, a faster
 *   walk, its spells), offered by an ItemChoice on the trait the versions
 *   change ("Elven Lineage"), as dnd5e's 2024 compendium has them.
 *
 * WHAT TRAITS DO
 *   A trait's uses, activity and lasting effect come from its text
 *   (`feature-activities.ts`). A 2024 species' proficiencies and
 *   resistances sit on the trait that gives them, a 2014 one's on the
 *   species. Every named trait is its own feat, where dnd5e's 2014
 *   compendium folds the ones that only grant proficiencies into the
 *   species' Trait.
 *
 * NOT YET
 *   Spells a base species casts outside its lineages (the base's own
 *   `additionalSpells` are its versions' in the site's data).
 *
 * REUSE NOTES
 *   - Pure. Records come through `resolveFile` (subraces merged in, as the
 *     site lists them); descriptions through the renderer.
 */
import { renderEntry, resolveFile } from '../../api/index.ts';
import type { Entity } from '../entity.ts';
import type { ProficiencyKind } from '../read/proficiency.ts';
import {
  mergeChanges,
  readFeatureText,
  withoutCastingUses,
  type FeatureChange,
} from '../read/feature-text.ts';
import { readAdditionalSpells } from '../read/additional-spells.ts';
import { featureSpellGrants } from './feature-spells.ts';
import { strings, untag } from '../read/text.ts';
import { readRace, type RaceReading } from '../read/race.ts';
import { featureData } from './feature-activities.ts';
import {
  abilityImprovement,
  advancementMap,
  advId,
  itemChoice,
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

/** A species' skill, tool, armor and weapon proficiencies as one Trait configuration. */
function proficiencyConfig(r: RaceReading, notes: string[]): TraitConfig {
  const kinds: ProficiencyKind[] = ['skills', 'tools', 'armor', 'weapons'];
  const merged: TraitConfig = { grants: [], choices: [] };
  for (const k of kinds) {
    const c = traitConfig(k, r.proficiencies[k], notes);
    merged.grants.push(...c.grants);
    merged.choices.push(...c.choices);
  }
  return merged;
}

const has = (c: TraitConfig) => c.grants.length > 0 || c.choices.length > 0;

/** "Dragonborn (Silver)", "Elf; Drow Lineage" → the species' own name. */
const baseName = (name: string) =>
  name
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/;.*$/, '')
    .trim();

/** "Elf; Drow Lineage" → "Drow"; "Dragonborn (Black)" → "Black". */
const lineageName = (name: string): string => {
  const after = name.includes(';')
    ? name.slice(name.indexOf(';') + 1)
    : (/\(([^)]+)\)\s*$/.exec(name)?.[1] ?? name);
  return after.replace(/\s+(lineage|legacy|ancestry)$/i, '').trim();
};

/**
 * A species' versions (the site's "Elf; Drow Lineage") as lineage feats,
 * the way dnd5e's 2024 compendium has them: each holds what its version
 * changes (its own trait text, a longer darkvision, a faster walk, its
 * spells), and the base trait the versions change ("Elven Lineage")
 * offers them as a choice. `host` is that trait's name, or null when the
 * versions change none (the choice goes on the species).
 */
function lineageDocs(
  r: RaceReading,
  base: Entity,
  versions: Entity[],
  ctx: FoundryExportContext,
): { docs: ExportedDocument[]; host: string | null } {
  const key = (t: { name: string; entries: unknown }) =>
    `${t.name}|${JSON.stringify(t.entries)}`;
  const baseKeys = new Set(r.traits.map(key));
  const baseSpells = JSON.stringify(base.additionalSpells ?? null);
  let host: string | null = null;
  const docs = versions.map((v) => {
    const vr = readRace(v);
    const changed = vr.traits.filter((t) => !baseKeys.has(key(t)));
    const dropped = r.traits.filter(
      (t) => !vr.traits.some((x) => x.name === t.name),
    );
    // The trait a version drops or renames ("Elven Lineage" →
    // "Elven Lineage (Drow)"), before one whose text it only edits.
    host ??=
      dropped[0]?.name ??
      r.traits.find((t) => changed.some((c) => c.name.startsWith(t.name)))
        ?.name ??
      null;
    const name = lineageName(vr.name);
    const id = stableId(`race-lineage:${r.source}:${vr.name}`);
    const entries = changed.flatMap((c) => c.entries);
    const text = readFeatureText(entries);
    const fields: FeatureChange[] = [];
    if (
      vr.senses.darkvision != null &&
      vr.senses.darkvision !== r.senses.darkvision
    )
      fields.push({
        kind: 'sense',
        sense: 'darkvision',
        range: vr.senses.darkvision,
      });
    for (const [mode, feet] of Object.entries(vr.speeds))
      if (feet != null && feet !== r.speeds[mode as keyof typeof r.speeds])
        fields.push({ kind: 'speed', mode: mode as never, feet });
    const resist = vr.defenses.grants
      .filter((g) => g.startsWith('dr:') && !r.defenses.grants.includes(g))
      .map((g) => g.slice(3));
    // Resistances as a Trait, as dnd5e's 2024 lineages grant them.
    const resists = [
      ...new Set([
        ...resist,
        ...text.changes.flatMap((c) => (c.kind === 'resist' ? c.types : [])),
      ]),
    ];
    const does = featureData(id, name, {
      ...withoutCastingUses(text),
      changes: mergeChanges(text.changes, fields).filter(
        (c) => c.kind !== 'resist',
      ),
    });
    // Its spells are granted, always prepared, as dnd5e's lineages have them.
    const notes: string[] = [];
    const spells =
      JSON.stringify(v.additionalSpells ?? null) !== baseSpells
        ? featureSpellGrants(id, readAdditionalSpells(v), ctx, `${name} Spells`)
        : { advancement: [], notes: [] };
    notes.push(...spells.notes);
    if (spells.advancement.length)
      for (const [k, a] of Object.entries(does.activities))
        if (a.type === 'utility') delete does.activities[k];
    return {
      name,
      notes,
      data: {
        _id: id,
        name,
        type: 'feat',
        system: {
          description: { value: renderEntry(entries, 'foundry'), chat: '' },
          source: source(r, ctx),
          type: { value: 'race', subtype: 'lineage' },
          // Its species, as dnd5e names one it needs ("race:elf").
          prerequisites: {
            level: null,
            repeatable: false,
            items: [`race:${slug(baseName(r.name))}`],
          },
          requirements: baseName(r.name),
          properties: [],
          uses: does.uses,
          activities: does.activities,
          advancement: advancementMap([
            ...(resists.length
              ? [
                  trait(id, 'resist', 0, '', {
                    grants: resists.map((x) => `dr:${x}`),
                    choices: [],
                  }),
                ]
              : []),
            ...spells.advancement,
          ]),
          identifier: slug(name),
        },
        effects: does.effects,
        flags: flags({ source: r.source, name: vr.name }, 'race-lineage@1'),
      },
    } satisfies ExportedDocument;
  });
  return { docs, host };
}

/** One species: the race item first, then its traits. */
export function raceToFoundry(
  race: Entity,
  ctx: FoundryExportContext,
  /** Its versions ("Elf; Drow Lineage"), written as lineages to choose. */
  versions: Entity[] = [],
): ExportedDocument[] {
  const r = readRace(race);
  const id = raceId(r);
  const notes = [...r.notes];
  const pack = ctx.packs?.[RACE_PACK_KEY];
  if (!pack && r.traits.length)
    notes.push(
      `the species compendium isn't known, so its traits link to ${UNLINKED_PACK}`,
    );

  // dnd5e's 2024 species keep proficiencies and resistances on the trait
  // that gives them ("Keen Senses", "Dwarven Resilience"); its 2014 ones
  // on the species.
  const modern = ctx.rules === '2024';
  const proficiencies = proficiencyConfig(r, notes);
  const languages = traitConfig('languages', r.proficiencies.languages, notes);
  const readings = r.traits.map((t) => readFeatureText(t.entries));
  const profTrait =
    modern && has(proficiencies)
      ? r.traits.findIndex((t) =>
          /\bproficiency in\b/i.test(untag(strings(t.entries).join(' '))),
        )
      : -1;

  const traits: ExportedDocument[] = r.traits.map((t, i) => {
    // The same trait (a base race's, in each of its subraces) is one document.
    const tid = stableId(
      `race-trait:${r.source}:${t.name}:${JSON.stringify(t.entries)}`,
    );
    const text = readings[i];
    const resists = modern
      ? text.changes.flatMap((c) => (c.kind === 'resist' ? c.types : []))
      : [];
    // A 2014 species' resistances are on the species already (its Trait).
    const moved = modern || r.defenses.grants.length > 0;
    const does = featureData(tid, t.name, {
      ...withoutCastingUses(text),
      changes: moved
        ? text.changes.filter((c) => c.kind !== 'resist')
        : text.changes,
    });
    const adv: AdvancementData[] = [];
    if (resists.length)
      adv.push(
        trait(tid, 'resist', 0, '', {
          grants: resists.map((x) => `dr:${x}`),
          choices: [],
        }),
      );
    if (i === profTrait)
      adv.push(trait(tid, 'proficiencies', 0, '', proficiencies));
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
          prerequisites: { level: text.level ?? null, repeatable: false },
          requirements: baseName(r.name),
          properties: [],
          uses: does.uses,
          activities: does.activities,
          advancement: advancementMap(adv),
          identifier: slug(t.name),
        },
        effects: does.effects,
        flags: flags({ source: r.source, name: t.name }, 'race-trait@1'),
      },
    };
  });

  const defenses = r.defenses.grants.length + r.defenses.choices.length;
  const raceTrait: TraitConfig = modern
    ? profTrait >= 0
      ? { grants: [], choices: [] }
      : proficiencies
    : {
        grants: [...proficiencies.grants, ...r.defenses.grants],
        choices: [...proficiencies.choices, ...r.defenses.choices],
      };
  if (
    modern &&
    defenses &&
    !readings.some((x) => x.changes.some((c) => c.kind === 'resist'))
  )
    notes.push(
      "resistances and immunities: no trait's text grants them, so they aren't exported",
    );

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
    ...(has(raceTrait) ? [trait(id, 'proficiencies', 0, '', raceTrait)] : []),
    ...(has(languages) ? [trait(id, 'languages', 0, '', languages)] : []),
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
  if (!versions.length) return [doc, ...traits];
  const lineages = lineageDocs(r, race, versions, ctx);
  const host = traits.find((t) => t.name === lineages.host)?.data ?? doc.data;
  const system = host.system as Record<string, unknown>;
  // What the host trait says it does is what its lineages do.
  if (host !== doc.data) {
    system.uses = { max: '', spent: 0, recovery: [] };
    system.activities = {};
  }
  const choice = itemChoice(
    String(host._id),
    lineages.host ? `Choose ${lineages.host}` : 'Choose Lineage',
    lineages.docs.map((d) => compendiumUuid(pack, d.data._id)),
    { type: 'race', subtype: 'lineage' },
  );
  system.advancement = {
    ...(system.advancement as object),
    [choice._id]: choice,
  };
  return [doc, ...traits, ...lineages.docs];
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
  const all = resolveFile(brew, files as never)
    .records('race')
    .map((rec) => {
      const { __prop: _, ...race } = rec as Entity;
      return race;
    });
  // A version ("Elf; Drow Lineage") goes with its base, as a lineage.
  const baseOf = (r: Entity) =>
    `${String(r._versionBase_name ?? '').toLowerCase()}|${String(r._versionBase_source ?? r.source).toLowerCase()}`;
  const isVersion = (r: Entity) => typeof r._versionBase_name === 'string';
  const versionsOf = new Map<string, Entity[]>();
  for (const r of all.filter(isVersion))
    versionsOf.set(baseOf(r), [...(versionsOf.get(baseOf(r)) ?? []), r]);
  const bases = new Set(
    all
      .filter((r) => !isVersion(r))
      .map(
        (r) =>
          `${String(r.name).toLowerCase()}|${String(r.source).toLowerCase()}`,
      ),
  );
  for (const race of all) {
    if (isVersion(race) && bases.has(baseOf(race))) continue;
    try {
      if (race._copy)
        throw new Error(
          `copies ${String((race._copy as Entity).name)}, which isn't in this file or the files loaded with it`,
        );
      const versions = isVersion(race)
        ? []
        : (versionsOf.get(
            `${String(race.name).toLowerCase()}|${String(race.source).toLowerCase()}`,
          ) ?? []);
      for (const d of raceToFoundry(race, ctx, versions))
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
