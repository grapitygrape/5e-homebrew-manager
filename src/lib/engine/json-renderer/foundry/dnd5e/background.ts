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
 *   (`ctx.packs.background`), as dnd5e's 2014 compendium has it. A copied
 *   background (`_copy`, "Variant …") whose feature is its base's grants
 *   the base's document rather than writing a second one. With several, a
 *   choice or a variant beside the usual one as often as not, the sheet lists
 *   them ticked and the player unticks what they don't take.
 *
 * FEAT CHOICES
 *   A feat the player picks (`any`, `anyFromCategory`, or several options)
 *   is an ItemChoice (`featChoices`): the named feats as its pool, a free
 *   pick limited to its category's dnd5e subtype. Feats the data grants
 *   together while the text says "or" are granted, and noted.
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
  type FeatChoice,
  type FeatRef,
} from '../read/background.ts';
import { strings, untag } from '../read/text.ts';
import type { ProficiencyKind } from '../read/proficiency.ts';
import { renderEntry } from '../../api/index.ts';
import {
  abilityImprovement,
  advancementMap,
  advId,
  itemChoiceByLevel,
  itemGrant,
  trait,
  type AdvancementData,
} from './advancement.ts';
import { startingEquipment } from './equipment.ts';
import { expertiseTrait, FEAT_SUBTYPES, featId } from './feat.ts';
import { featureSpellChoices, featureSpellGrants } from './feature-spells.ts';
import { readAdditionalSpells } from '../read/additional-spells.ts';
import { readFeatureText, withoutCastingUses } from '../read/feature-text.ts';
import { featureData } from './feature-activities.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import { findInCompendium } from './links.ts';
import { gearEffects } from './own-gear.ts';
import { FLAG_SCOPE } from './spell.ts';
import { languageGrants, traitConfig, type TraitConfig } from './traits.ts';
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

/** A feat's UUID: the export's own document for a feat in the file, else
 * the world's compendia, else the export's pack (noted). */
export function featUuid(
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
  const found = findInCompendium(ctx, 'feat', f.name, f.source);
  if (inFile && !found?.replaces) return own();
  if (found) return found.uuid;
  notes.push(`feat "${f.name}" isn't in the world's compendia`);
  return own();
}

/**
 * Feats the player picks (a background's or a species'), as ItemChoices:
 * named feats are the pool, and a free pick may drop in any feat of its
 * category's dnd5e subtype ("origin"), as dnd5e's 2024 Versatile does.
 */
export function featChoices(
  ownerId: string,
  choices: FeatChoice[],
  ctx: FoundryExportContext,
  notes: string[],
): AdvancementData[] {
  return choices.map((c, i) => {
    const subtypes = c.categories.map((cat) => FEAT_SUBTYPES[cat] ?? '');
    if (subtypes.some((s) => !s) || subtypes.length > 1)
      notes.push(
        `feats: a pick from "${c.categories.join(', ')}" can't be limited to one dnd5e feat subtype, so any feat can be dropped in`,
      );
    const subtype = subtypes.length === 1 ? subtypes[0] : '';
    return itemChoiceByLevel(
      ownerId,
      `feat:${i}`,
      c.count > 1 ? `Choose ${c.count} Feats` : 'Choose a Feat',
      {
        counts: { 0: c.count },
        uuids: c.from.map((f) => featUuid(f, ctx, notes)),
        restriction: { type: 'feat', subtype },
        fixed: !c.any,
      },
    );
  });
}

/** Whether a record's text offers the feats its data grants together as
 * a choice ("Bookworm or Magic Initiate"). */
export function featsOfferedAsChoice(rec: Entity, feats: FeatRef[]): boolean {
  if (feats.length < 2) return false;
  const text = untag(strings(rec.entries ?? []).join(' ')).toLowerCase();
  const [a, b] = feats.slice(-2).map((f) => f.name.toLowerCase());
  const i = text.indexOf(a);
  const j = i < 0 ? -1 : text.indexOf(b, i + a.length);
  const between = j < 0 ? '' : text.slice(i + a.length, j);
  return j > i && between.length < 40 && /\bor\b/.test(between);
}

/** A background feature's document id, by the background that writes it. */
const featureId = (
  r: { source: string; name: string },
  f: BackgroundFeature,
): string => stableId(`background:${r.source}:${r.name}:feature:${f.name}`);

/**
 * For a copied background, the background in the file that already writes
 * each of its features (the same name and text), so its grant links that
 * one. Feature name → that background.
 */
function sharedFeatures(
  background: Entity,
  r: BackgroundReading,
  ctx: FoundryExportContext,
): Map<string, BackgroundReading> {
  const out = new Map<string, BackgroundReading>();
  if (!background._isCopy || !ctx.records || !r.features.length) return out;
  const same = (a: BackgroundFeature, b: BackgroundFeature) =>
    a.name === b.name &&
    JSON.stringify(a.entries) === JSON.stringify(b.entries);
  for (const other of ctx.records('background')) {
    if (other._isCopy || other.name === background.name) continue;
    const o = readBackground(other);
    if (o.source !== r.source) continue;
    for (const f of r.features)
      if (!out.has(f.name) && o.features.some((g) => same(f, g)))
        out.set(f.name, o);
  }
  return out;
}

/** A 2014 background's feature as a feat of type "background". */
function featureDocument(
  f: BackgroundFeature,
  r: BackgroundReading,
  ctx: FoundryExportContext,
): ExportedDocument {
  const id = featureId(r, f);
  const does = featureData(
    id,
    f.name,
    withoutCastingUses(readFeatureText(f.entries)),
  );
  return {
    name: f.name,
    notes: [],
    origin: {
      prop: 'backgroundFeature',
      record: {
        name: f.name,
        source: r.source,
        backgroundName: r.name,
        backgroundSource: r.source,
      },
      // The site names it "Feature: …"; side data may leave that off.
      also: [
        {
          name: f.name.replace(/^Feature:\s*/i, ''),
          source: r.source,
          backgroundName: r.name,
          backgroundSource: r.source,
        },
      ],
    },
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

/** A background's document id (a journal's `{@background}` link finds it). */
export const backgroundId = (source: string, name: string): string =>
  stableId(`background:${source}:${name}`);

/** A background, then its feature (a 2014 background's), if it has one. */
export function backgroundToFoundry(
  background: Entity,
  ctx: FoundryExportContext,
): ExportedDocument[] {
  const r = readBackground(background);
  const id = backgroundId(r.source, r.name);
  const notes = [...r.notes];
  // The data is followed; the creator may mean one of them.
  if (featsOfferedAsChoice(background, r.feats))
    notes.push(
      `feats: the text offers ${r.feats.map((f) => f.name).join(', ')} as a choice, but the data grants them all`,
    );

  const kinds: ProficiencyKind[] = ['skills', 'tools', 'armor', 'weapons'];
  const proficiencies = merge(
    kinds.map((k) => traitConfig(k, r.proficiencies[k], notes)),
  );
  // Under the 2024 rules every character knows Common and two standard
  // languages; dnd5e's compendium grants them through the background.
  const { config: languages, effects } =
    ctx.rules === '2024' && background.languageProficiencies == null
      ? { config: RULES_2024_LANGUAGES, effects: [] }
      : languageGrants(
          id,
          r.proficiencies.languages,
          notes,
          ctx.records?.('language'),
        );
  // The spells it teaches: granted as a species' are, or picked. A list it only
  // adds to a class's (`expanded`) is for the spell lists, not the sheet.
  const spells = readAdditionalSpells(background);
  const taught = featureSpellGrants(id, spells, ctx, r.name);
  const picked = featureSpellChoices(id, { ...spells, notes: [] }, ctx, {
    name: r.name,
  });
  notes.push(...taught.notes, ...picked.notes);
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
    ...featChoices(id, r.featChoices, ctx, notes),
    ...(has(languages) ? [trait(id, 'languages', 0, '', languages)] : []),
    ...expertiseTrait(id, r.expertise, notes),
    ...taught.advancement,
    ...picked.advancement,
  ];
  const shared = sharedFeatures(background, r, ctx);
  const features = r.features
    .filter((f) => !shared.has(f.name))
    .map((f) => featureDocument(f, r, ctx));
  for (const [name, base] of shared)
    notes.push(`feature "${name}" is ${base.name}'s, so it grants that one`);
  if (r.features.length) {
    const pack = ctx.packs?.[BACKGROUND_PACK_KEY];
    if (!pack)
      notes.push(
        `the background compendium isn't known, so its feature links to ${UNLINKED_PACK}`,
      );
    const grant = itemGrant(
      id,
      0,
      r.features.map((f) => ({
        uuid: compendiumUuid(pack, featureId(shared.get(f.name) ?? r, f)),
      })),
      'Feature',
    );
    advancement.push({
      ...grant,
      configuration: {
        ...(grant.configuration as Record<string, unknown>),
        optional: r.features.length > 1,
      },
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
    effects: [...effects, ...gearEffects(id, r.proficiencies, ctx)],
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
