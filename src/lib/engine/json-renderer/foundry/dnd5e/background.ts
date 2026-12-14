// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/background.ts — a background as a dnd5e background item.
 *
 * INTENT
 *   `readBackground` says what a background grants; this writes it the way
 *   the 2024 compendium writes its own: the ability score increase, one
 *   Trait for skills and tools (and armor and weapons), one for languages,
 *   and an ItemGrant for its feat, all at level 0 so the sheet asks when
 *   the background is added; and its starting equipment and the coin
 *   offered instead (`equipment.ts`).
 *
 * LINKS
 *   A feat in the exported file (`ctx.hasRecord`, else by its source) links
 *   to the export's own feat document (`ctx.packs.feat`); any other is
 *   looked up in the world's compendia (`world.compendium`), then falls back
 *   to the export's pack. A feat
 *   version ("x; y") links to its base feat, as the compendium does.
 *
 * FEATURES
 *   A 2014 background's feature ("Feature: …") is a feat of type
 *   "background" in the same compendium, granted by UUID
 *   (`ctx.packs.background`), as dnd5e's 2014 compendium has it.
 *
 * NOT YET
 *   A choice of feat (`any`, `anyFromCategory`): noted.
 *
 * LANGUAGES
 *   The 2024 rules give every character Common and two standard languages;
 *   dnd5e's 2024 compendium grants them through the background, so a 2024
 *   background with no languages of its own does too.
 *
 * REUSE NOTES
 *   - Pure. Descriptions are printed by the renderer (`renderEntry`).
 */
import type { Entity } from '../entity.ts';
import {
  readBackground,
  type BackgroundFeature,
  type BackgroundReading,
  type FeatRef,
} from '../read/background.ts';
import type { ProficiencyKind } from '../read/proficiency.ts';
import { renderEntry } from '../../api/index.ts';
import {
  abilityImprovement,
  advancementMap,
  advId,
  itemGrant,
  trait,
  type AdvancementData,
} from './advancement.ts';
import { startingEquipment } from './equipment.ts';
import { featId } from './feat.ts';
import { readFeatureText, withoutCastingUses } from '../read/feature-text.ts';
import { featureData } from './feature-activities.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import { findInCompendium } from './links.ts';
import { FLAG_SCOPE } from './spell.ts';
import { traitConfig, type TraitConfig } from './traits.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

/** The brew key the background compendium is keyed by in `ctx.packs`. */
export const BACKGROUND_PACK_KEY = 'background';

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const merge = (configs: TraitConfig[]): TraitConfig => ({
  grants: [...new Set(configs.flatMap((c) => c.grants))],
  choices: configs.flatMap((c) => c.choices),
});

const RULES_2024_LANGUAGES: TraitConfig = {
  grants: ['languages:standard:common'],
  choices: [{ count: 2, pool: ['languages:standard:*'] }],
};

const has = (c: TraitConfig) => c.grants.length > 0 || c.choices.length > 0;

function featUuid(
  f: FeatRef,
  ctx: FoundryExportContext,
  notes: string[],
): string {
  const own = () => {
    if (!ctx.packs?.feat)
      notes.push(
        `feat "${f.name}": the export's feat compendium isn't known, so its link points at ${UNLINKED_PACK}`,
      );
    return compendiumUuid(ctx.packs?.feat, featId(f.source, f.name));
  };
  const inFile = ctx.hasRecord
    ? ctx.hasRecord('feat', f.name, f.source)
    : f.source.toLowerCase() === ctx.source.json.toLowerCase();
  if (inFile) return own();
  const found = findInCompendium(ctx, 'feat', f.name);
  if (found) return found.uuid;
  notes.push(`feat "${f.name}" isn't in the world's compendia`);
  return own();
}

/** A 2014 background's feature as a feat of type "background". */
function featureDocument(
  f: BackgroundFeature,
  r: BackgroundReading,
  ctx: FoundryExportContext,
): ExportedDocument {
  const id = stableId(`background:${r.source}:${r.name}:feature:${f.name}`);
  const does = featureData(
    id,
    f.name,
    withoutCastingUses(readFeatureText(f.entries)),
  );
  return {
    name: f.name,
    notes: [],
    data: {
      _id: id,
      name: f.name,
      type: 'feat',
      system: {
        description: { value: renderEntry(f.entries, 'foundry'), chat: '' },
        source: {
          book: ctx.source.abbreviation || ctx.source.json,
          page: r.page != null ? String(r.page) : '',
          custom: '',
          rules: ctx.rules,
          revision: 1,
          license: '',
        },
        type: { value: 'background', subtype: '' },
        prerequisites: { level: null, repeatable: false },
        requirements: r.name,
        properties: [],
        uses: does.uses,
        activities: does.activities,
        advancement: {},
        identifier: slug(f.name),
      },
      effects: does.effects,
      flags: {
        [FLAG_SCOPE]: {
          source: r.source,
          name: f.name,
          exporter: 'background-feature@1',
        },
      },
    },
  };
}

/** A background, then its feature (a 2014 background's), if it has one. */
export function backgroundToFoundry(
  background: Entity,
  ctx: FoundryExportContext,
): ExportedDocument[] {
  const r = readBackground(background);
  const id = stableId(`background:${r.source}:${r.name}`);
  const notes = [...r.notes];

  const kinds: ProficiencyKind[] = ['skills', 'tools', 'armor', 'weapons'];
  const proficiencies = merge(
    kinds.map((k) => traitConfig(k, r.proficiencies[k], notes)),
  );
  // Under the 2024 rules every character knows Common and two standard
  // languages; dnd5e's compendium grants them through the background.
  const languages =
    ctx.rules === '2024' && background.languageProficiencies == null
      ? RULES_2024_LANGUAGES
      : traitConfig('languages', r.proficiencies.languages, notes);
  const advancement: AdvancementData[] = [
    ...(r.ability ? [abilityImprovement(id, r.ability)] : []),
    ...(has(proficiencies)
      ? [trait(id, 'proficiencies', 0, '', proficiencies)]
      : []),
    ...(r.feats.length
      ? [
          itemGrant(
            id,
            0,
            r.feats.map((f) => ({ uuid: featUuid(f, ctx, notes) })),
          ),
        ]
      : []),
    ...(has(languages) ? [trait(id, 'languages', 0, '', languages)] : []),
  ];
  const features = r.features.map((f) => featureDocument(f, r, ctx));
  if (features.length) {
    const pack = ctx.packs?.[BACKGROUND_PACK_KEY];
    if (!pack)
      notes.push(
        `the background compendium isn't known, so its feature links to ${UNLINKED_PACK}`,
      );
    advancement.push({
      ...itemGrant(
        id,
        0,
        features.map((f) => ({ uuid: compendiumUuid(pack, f.data._id) })),
        'Feature',
      ),
      // A feat grant may share the level: the feature's has its own id.
      _id: advId(id, 'grant:feature', 0),
    });
  }

  const data = {
    _id: id,
    name: r.name,
    type: 'background',
    system: {
      description: {
        value: renderEntry(background.entries ?? [], 'foundry'),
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
      advancement: advancementMap(advancement),
      ...startingEquipment(id, r.equipment, ctx, notes),
      identifier: slug(r.name),
    },
    effects: [],
    flags: {
      [FLAG_SCOPE]: {
        source: r.source,
        name: r.name,
        exporter: 'background@1',
      },
    },
  };
  return [{ name: r.name, data, notes }, ...features];
}
