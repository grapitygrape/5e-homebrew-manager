/**
 * engine/preview.ts — one entity, rendered every way the manager can show it.
 *
 * The JSON renderer gives each type it knows its card plus the Markdown,
 * Discord and plain-text outputs. Any other type, and a bare entry, gets the
 * same outputs from its generic entries card. Keyed by the brew file's array
 * ("magicvariant", "subclass"), not the manager's entity type, which files
 * class features under feats. Pure, so the browser and the server agree.
 *
 * Each record goes through its type's homebrew resolver first, as the
 * renderer's own checks do, so versions, subraces and class features come
 * out as the site builds them. `_copy` is the caller's: the Parser resolves
 * it on the server before previewing.
 *
 * engine/json-renderer/ is a synced copy: `npm run renderer:sync` refreshes it.
 */
import './renderer-facts.ts';
import { siteHref } from './json-renderer/core/links.ts';
import type { RenderOptions } from './json-renderer/core/doc.ts';
import {
  embedLength,
  type DiscordEmbed,
  type DiscordOptions,
} from './json-renderer/core/print/discord.ts';
import type { MarkdownOptions } from './json-renderer/core/print/markdown.ts';
import type { Edition } from './json-renderer/core/sources.ts';
import type { Entry } from './json-renderer/core/types.ts';
import type { EmbedResolver } from './json-renderer/core/embed.ts';
import { fileEmbeds } from './json-renderer/embeds/index.ts';
import {
  fluffIndex,
  recordFluff,
  resolveFluffRecords,
  withFluffHtml,
  withFluffMarkdown,
  withFluffText,
  type Fluff,
} from './json-renderer/fluff/index.ts';
import { filesFinder } from './json-renderer/core/page-records.ts';
import {
  recipeToDiscordEmbed,
  recipeToHtml,
  recipeToMarkdown,
  recipeToText,
  resolveBrewRecipes,
  toRecipeView,
} from './json-renderer/recipe/index.ts';
import {
  facilityToDiscordEmbed,
  facilityToHtml,
  facilityToMarkdown,
  facilityToText,
  resolveBrewFacilities,
  toFacilityView,
} from './json-renderer/facility/index.ts';
import {
  cardToDiscordCardEmbed,
  cardToHtml,
  cardToMarkdown,
  cardToText,
  deckToDiscordEmbed,
  deckToHtml,
  deckToMarkdown,
  deckToText,
  resolveBrewCards,
  resolveBrewDecks,
  toCardView,
  toDeckView,
  type CardData,
} from './json-renderer/deck/index.ts';
import {
  resolveBrewSenses,
  senseToDiscordEmbed,
  senseToHtml,
  senseToMarkdown,
  senseToText,
  toSenseView,
} from './json-renderer/sense/index.ts';
import {
  legendaryGroupToDiscordEmbed,
  legendaryGroupToHtml,
  legendaryGroupToMarkdown,
  legendaryGroupToText,
  resolveBrewLegendaryGroups,
  toLegendaryGroupView,
} from './json-renderer/legendarygroup/index.ts';
import {
  entriesToDiscordEmbed,
  entriesToHtml,
  entriesToMarkdown,
  entriesToText,
} from './json-renderer/core/print/entries-card.ts';
import {
  spellToDiscordEmbed,
  spellToHtml,
  spellToMarkdown,
  spellToText,
  toSpellView,
  type SpellData,
  type SpellStyle,
} from './json-renderer/spell/index.ts';
import {
  featToDiscordEmbed,
  featToHtml,
  featToMarkdown,
  featToText,
  resolveBrewFeats,
  toFeatView,
} from './json-renderer/feat/index.ts';
import {
  backgroundToDiscordEmbed,
  backgroundToHtml,
  backgroundToMarkdown,
  backgroundToText,
  resolveBrewBackgrounds,
  toBackgroundView,
} from './json-renderer/background/index.ts';
import {
  optionalfeatureToDiscordEmbed,
  optionalfeatureToHtml,
  optionalfeatureToMarkdown,
  optionalfeatureToText,
  resolveBrewOptionalfeatures,
  toOptionalfeatureView,
} from './json-renderer/optionalfeature/index.ts';
import {
  objectToDiscordEmbed,
  objectToHtml,
  objectToMarkdown,
  objectToText,
  resolveBrewObjects,
  toObjectView,
} from './json-renderer/object/index.ts';
import {
  resolveBrewVehicles,
  toVehicleView,
  vehicleToDiscordEmbed,
  vehicleToHtml,
  vehicleToMarkdown,
  vehicleToText,
} from './json-renderer/vehicle/index.ts';
import {
  resolveBrewTrapsHazards,
  toTrapHazardView,
  trapHazardToDiscordEmbed,
  trapHazardToHtml,
  trapHazardToMarkdown,
  trapHazardToText,
  type TrapHazardProp,
} from './json-renderer/traphazard/index.ts';
import {
  resolveBrewRewards,
  rewardToDiscordEmbed,
  rewardToHtml,
  rewardToMarkdown,
  rewardToText,
  toRewardView,
} from './json-renderer/reward/index.ts';
import {
  languageToDiscordEmbed,
  languageToHtml,
  languageToMarkdown,
  languageToText,
  resolveBrewLanguages,
  toLanguageView,
} from './json-renderer/language/index.ts';
import {
  resolveBrewTables,
  tableToDiscordEmbed,
  tableToHtml,
  tableToMarkdown,
  tableToText,
  toTableView,
  type TableProp,
} from './json-renderer/table/index.ts';
import {
  cultBoonToDiscordEmbed,
  cultBoonToHtml,
  cultBoonToMarkdown,
  cultBoonToText,
  resolveBrewCultsBoons,
  toCultBoonView,
  type CultBoonProp,
} from './json-renderer/cultboon/index.ts';
import {
  charoptionToDiscordEmbed,
  charoptionToHtml,
  charoptionToMarkdown,
  charoptionToText,
  resolveBrewCharoptions,
  toCharoptionView,
} from './json-renderer/charoption/index.ts';
import {
  deityToDiscordEmbed,
  deityToHtml,
  deityToMarkdown,
  deityToText,
  resolveBrewDeities,
  toDeityView,
} from './json-renderer/deity/index.ts';
import {
  actionToDiscordEmbed,
  actionToHtml,
  actionToMarkdown,
  actionToText,
  resolveBrewActions,
  toActionView,
} from './json-renderer/action/index.ts';
import {
  conditionDiseaseToDiscordEmbed,
  conditionDiseaseToHtml,
  conditionDiseaseToMarkdown,
  conditionDiseaseToText,
  resolveBrewConditionsDiseases,
  toConditionDiseaseView,
  type ConditionDiseaseProp,
} from './json-renderer/conditiondisease/index.ts';
import {
  raceToDiscordEmbed,
  raceToHtml,
  raceToMarkdown,
  raceToText,
  resolveBrewRaces,
  subraceName,
  toRaceView,
  type ResolvedRace,
} from './json-renderer/race/index.ts';
import {
  creatureToDiscordEmbed,
  creatureToHtml,
  creatureToMarkdown,
  creatureToText,
  toCreatureView,
  type CreatureData,
} from './json-renderer/creature/index.ts';
import { resolveBrewCreatures } from './json-renderer/creature/resolve.ts';
import {
  itemLookups,
  itemToDiscordEmbed,
  itemToHtml,
  itemToMarkdown,
  itemToText,
  resolveBrewItems,
  toItemView,
  type BrewItemData,
  type ItemLookupData,
} from './json-renderer/item/index.ts';
import { itemOnSite } from './json-renderer/item/discord.ts';
import {
  classToDiscordEmbed,
  classToHtml,
  classToMarkdown,
  classToText,
  subclassToDiscordEmbed,
  subclassToHtml,
  subclassToMarkdown,
  subclassToText,
  toClassView,
  toSubclassView,
  type ClassData,
  type SubclassData,
} from './json-renderer/class/index.ts';
import {
  HASHES,
  resolveBrewClasses,
  type BrewClassFile,
} from './json-renderer/class/resolve.ts';

export type { DiscordEmbed, Edition, ItemLookupData, SpellStyle };

/** Upstream's display style: 'one' (2024, its default) or 'classic'. Every
 * type the renderer knows takes the same two. */
export type PreviewStyle = SpellStyle;

/** Every output for one entity, from the JSON renderer. */
export interface RichPreview {
  /** The brew array it was rendered as ("spell", "magicvariant", …), or
   * "entry" for the generic entries card. */
  type: string;
  /** The card: our own markup, styled by json-renderer/core/print/card.css and
   * its type's stylesheet. Its
   * references link to site paths relative to the site's root
   * ("spells.html#fireball_xphb"), for the caller to open. */
  html: string;
  /** The card for the clipboard, linked like the Discord outputs. */
  shareHtml: string;
  /** For Obsidian: wiki-links, no frontmatter. */
  markdown: string;
  /** The Markdown subset Discord renders, for pasting into a message. */
  discord: string;
  embed: DiscordEmbed;
  /** Characters the embed counts toward Discord's 6000. */
  embedLength: number;
  text: string;
}

export interface PreviewOptions {
  style?: PreviewStyle;
  /** The file's `_meta.edition`, for sources upstream doesn't know. */
  edition?: Edition;
  /** The public site, for links in what's copied (the card's HTML, the
   * Discord outputs), which leaves this machine. Empty: no links. */
  siteBase?: string;
  /** The brew file the entity sits in. A class takes its features from it,
   * a subclass its class, a subrace its race, a creature its legendary
   * group, a feat or optional feature the file's own categories. */
  doc?: Record<string, unknown>;
  /** The site's item tables (data/items-base.json), which name an item's
   * type and properties. Without them an item shows their codes. */
  itemData?: ItemLookupData;
  /** What `statblock` entries show. Default: the records of `doc` itself
   * (json-renderer/embeds), so embeds of the file's own records show and
   * others print "See Name.". */
  embed?: EmbedResolver;
  /** The entity's fluff (from `doc`'s fluff arrays) beneath it, in a
   * `record-fluff` section the page can hide. Default true. */
  fluff?: boolean;
  /** Fluff in the Discord outputs too. Default false. */
  discordFluff?: boolean;
}

type Rec = Record<string, unknown>;

interface Ctx {
  style: PreviewStyle;
  edition?: Edition;
  doc: Rec;
  itemData?: ItemLookupData;
}

/** One record's outputs, bound to its view. */
interface Outputs {
  html(o: RenderOptions): string;
  markdown(o: MarkdownOptions): string;
  embed(o: DiscordOptions): DiscordEmbed;
  text(): string;
}

function outputs<V>(
  view: V,
  f: {
    html: (v: V, o: RenderOptions) => string;
    markdown: (v: V, o: MarkdownOptions) => string;
    embed: (v: V, o: DiscordOptions) => DiscordEmbed;
    text: (v: V) => string;
  },
): Outputs {
  return {
    html: (o) => f.html(view, o),
    markdown: (o) => f.markdown(view, o),
    embed: (o) => f.embed(view, o),
    text: () => f.text(view),
  };
}

/** Schools as Discord embed colors, one hue each. */
const SCHOOL_COLORS: Record<string, number> = {
  abjuration: 0x3c8fd6,
  conjuration: 0xd6a03c,
  divination: 0x9bb7c9,
  enchantment: 0xd65fa8,
  evocation: 0xd64a3c,
  illusion: 0x8a5fd6,
  necromancy: 0x5f9e52,
  transmutation: 0xc9822e,
};

/** A plain copy. The Parser hands over Svelte $state proxies, which
 * structuredClone (and so every resolver) can't copy. Brew data is JSON. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// Only the parts of the file a record uses are copied, not the whole file.
const list = (doc: Rec, prop: string): Rec[] =>
  Array.isArray(doc[prop]) ? plain(doc[prop] as Rec[]) : [];
const meta = (doc: Rec): Rec => plain((doc._meta as Rec | undefined) ?? {});

/** The resolved record for `e`: the one with its name and source (its
 * versions follow it), else the first. */
const pick = <R extends Rec>(records: R[], e: Rec): R | undefined =>
  records.find((r) => r.name === e.name && r.source === e.source) ?? records[0];

/** The class arrays a class or subclass resolves against. */
const classFile = (doc: Rec): BrewClassFile => ({
  _meta: meta(doc),
  class: list(doc, 'class'),
  subclass: list(doc, 'subclass'),
  classFeature: list(doc, 'classFeature'),
  subclassFeature: list(doc, 'subclassFeature'),
  optionalfeature: list(doc, 'optionalfeature'),
  feat: list(doc, 'feat'),
});

/** A file's own item tables, and the `{#itemEntry}` templates it defines. */
const ITEM_TABLES = [
  'itemProperty',
  'itemType',
  'itemMastery',
  'itemTypeAdditionalEntries',
  'itemEntry',
];

const item = (e: Rec, prop: string, { style, doc, itemData }: Ctx) => {
  const tables = Object.fromEntries(ITEM_TABLES.map((k) => [k, list(doc, k)]));
  const brew = { ...tables, [prop]: [e] } as BrewItemData;
  const rec = pick(resolveBrewItems(brew, { style }), {
    ...e,
    source: e.source ?? (e.inherits as Rec | undefined)?.source,
  });
  if (!rec) return null;
  const view = toItemView(rec, {
    style,
    lookups: itemLookups(itemData ?? {}, tables as ItemLookupData),
  });
  return outputs(view, {
    html: itemToHtml,
    markdown: itemToMarkdown,
    embed: (v, o) => itemToDiscordEmbed(v, { ...o, onSite: itemOnSite(rec) }),
    text: itemToText,
  });
};

/** Entries with no record around them, through the bare-entry card. */
const entryOutputs = (e: Entry, style: PreviewStyle): Outputs => ({
  html: (o) => entriesToHtml(e, { ...o, style }),
  markdown: (o) => entriesToMarkdown(e, { ...o, style }),
  embed: (o) => entriesToDiscordEmbed(e, { ...o, style }),
  text: () => entriesToText(e, { style }),
});

/** A class or subclass feature alone, as upstream's hover shows one: a
 * named entry, its refs filled in from the file. `e` stands in for the
 * file's own copy, so an edited feature previews as edited. */
const feature =
  (prop: 'classFeature' | 'subclassFeature') =>
  (e: Rec, { style, doc }: Ctx): Outputs | null => {
    const hash = HASHES[prop](e);
    const others = list(doc, prop).filter((f) => HASHES[prop](f) !== hash);
    const res = resolveBrewClasses({
      ...classFile(doc),
      [prop]: [...others, e],
    });
    const all =
      prop === 'classFeature' ? res.classFeatures : res.subclassFeatures;
    const f = all.find((x) => HASHES[prop](x) === hash);
    if (!f) return null;
    const entry = { type: 'entries', name: f.name, entries: f.entries };
    return entryOutputs(entry as Entry, style);
  };

/** Each type the renderer knows, by brew array. */
const BUILDERS: Record<string, (e: Rec, ctx: Ctx) => Outputs | null> = {
  spell: (e, { style, edition }) =>
    outputs(toSpellView(e as unknown as SpellData, { style, edition }), {
      html: spellToHtml,
      markdown: spellToMarkdown,
      embed: (v, o) =>
        spellToDiscordEmbed(v, { ...o, schoolColor: (s) => SCHOOL_COLORS[s] }),
      text: spellToText,
    }),

  feat: (e, { style, doc }) => {
    const rec = pick(resolveBrewFeats({ feat: [e] }), e);
    if (!rec) return null;
    const categories = meta(doc).featCategories as
      Record<string, string> | undefined;
    return outputs(toFeatView(rec, { style, categories }), {
      html: featToHtml,
      markdown: featToMarkdown,
      embed: featToDiscordEmbed,
      text: featToText,
    });
  },

  background: (e, { style }) => {
    const rec = pick(resolveBrewBackgrounds({ background: [e] }), e);
    if (!rec) return null;
    return outputs(toBackgroundView(rec, { style }), {
      html: backgroundToHtml,
      markdown: backgroundToMarkdown,
      embed: backgroundToDiscordEmbed,
      text: backgroundToText,
    });
  },

  optionalfeature: (e, { style, doc }) => {
    const rec = pick(resolveBrewOptionalfeatures({ optionalfeature: [e] }), e);
    if (!rec) return null;
    const types = meta(doc).optionalFeatureTypes as
      Record<string, string> | undefined;
    return outputs(toOptionalfeatureView(rec, { style, types }), {
      html: optionalfeatureToHtml,
      markdown: optionalfeatureToMarkdown,
      embed: optionalfeatureToDiscordEmbed,
      text: optionalfeatureToText,
    });
  },

  // A race with subraces in the file shows as its base race, as the site
  // lists it; a subrace needs its race in the same file.
  race: (e, { style, doc }) => {
    const subrace = list(doc, 'subrace').filter(
      (sr) => sr.raceName === e.name && sr.raceSource === e.source,
    );
    const rec = resolveBrewRaces({ race: [e], subrace })[0];
    return rec ? raceOutputs(rec, style) : null;
  },
  subrace: (e, { style, doc }) => {
    const race = list(doc, 'race').filter(
      (r) => r.name === e.raceName && r.source === e.raceSource,
    );
    const name = subraceName(String(e.raceName ?? ''), e.name as string);
    const rec = resolveBrewRaces(
      { race, subrace: [e] },
      { baseRaces: false },
    ).find((r) => r.name === name);
    return rec ? raceOutputs(rec, style) : null;
  },

  monster: (e, { style, doc }) => {
    const res = resolveBrewCreatures({
      monster: [e],
      legendaryGroup: list(doc, 'legendaryGroup'),
      monsterTemplate: list(doc, 'monsterTemplate'),
    });
    const m = pick(res.creatures, e);
    if (!m) return null;
    const ref = m.legendaryGroup as
      { name?: string; source?: string } | undefined;
    const legendaryGroup =
      ref?.name && ref.source
        ? res.legendaryGroup({ name: ref.name, source: ref.source })
        : undefined;
    return outputs(
      toCreatureView(m as CreatureData, { style, legendaryGroup }),
      {
        html: creatureToHtml,
        markdown: creatureToMarkdown,
        embed: creatureToDiscordEmbed,
        text: creatureToText,
      },
    );
  },

  item: (e, ctx) => item(e, 'item', ctx),
  baseitem: (e, ctx) => item(e, 'baseitem', ctx),
  magicvariant: (e, ctx) => item(e, 'magicvariant', ctx),
  // Older brew files' name for magicvariant.
  variant: (e, ctx) => item(e, 'magicvariant', ctx),
  itemGroup: (e, ctx) => item(e, 'itemGroup', ctx),

  // Features come from the same file; a class's own features named from
  // another file show by name only.
  class: (e, { style, doc }) => {
    const res = resolveBrewClasses({ ...classFile(doc), class: [e] });
    const cls = pick(res.classes, e);
    if (!cls) return null;
    const view = toClassView(cls as ClassData, {
      style,
      subclasses: res.subclassesOf(cls) as SubclassData[],
    });
    return outputs(view, {
      html: classToHtml,
      markdown: classToMarkdown,
      embed: classToDiscordEmbed,
      text: classToText,
    });
  },
  subclass: (e, { style, doc }) => {
    const res = resolveBrewClasses({ ...classFile(doc), subclass: [e] });
    const cls = res.classes.find(
      (c) => c.name === e.className && c.source === (e.classSource ?? 'PHB'),
    );
    // As the class page shows it: source and short name defaulted.
    const subclasses = cls ? res.subclassesOf(cls) : [];
    const sc =
      subclasses.find((x) => x.name === e.name) ??
      res.subclasses.find((x) => x.name === e.name);
    if (!sc) return null;
    const view = toSubclassView(sc as SubclassData, {
      style,
      cls: (cls ?? {
        name: e.className,
        source: e.classSource ?? 'PHB',
      }) as ClassData,
      subclasses: (subclasses.length ? subclasses : [sc]) as SubclassData[],
    });
    return outputs(view, {
      html: subclassToHtml,
      markdown: subclassToMarkdown,
      embed: subclassToDiscordEmbed,
      text: subclassToText,
    });
  },
  classFeature: feature('classFeature'),
  subclassFeature: feature('subclassFeature'),

  condition: conditionDisease('condition'),
  disease: conditionDisease('disease'),
  status: conditionDisease('status'),

  object: (e, { style }) => {
    const rec = pick(resolveBrewObjects({ object: [e] }), e);
    if (!rec) return null;
    return outputs(toObjectView(rec, { style }), {
      html: objectToHtml,
      markdown: objectToMarkdown,
      embed: objectToDiscordEmbed,
      text: objectToText,
    });
  },
  vehicle: (e, ctx) => vehicle(e, 'vehicle', ctx),
  vehicleUpgrade: (e, ctx) => vehicle(e, 'vehicleUpgrade', ctx),
  trap: trapHazard('trap'),
  hazard: trapHazard('hazard'),
  deity: (e, { style }) => {
    const [rec] = resolveBrewDeities({ deity: [e] });
    if (!rec) return null;
    return outputs(toDeityView(rec, { style }), {
      html: deityToHtml,
      markdown: deityToMarkdown,
      embed: deityToDiscordEmbed,
      text: deityToText,
    });
  },
  charoption: (e, { style }) => {
    const rec = pick(resolveBrewCharoptions({ charoption: [e] }), e);
    if (!rec) return null;
    return outputs(toCharoptionView(rec, { style }), {
      html: charoptionToHtml,
      markdown: charoptionToMarkdown,
      embed: charoptionToDiscordEmbed,
      text: charoptionToText,
    });
  },
  cult: cultBoon('cult'),
  boon: cultBoon('boon'),
  table: tableRecord('table'),
  tableGroup: tableRecord('tableGroup'),
  language: (e, { style }) => {
    const rec = pick(resolveBrewLanguages({ language: [e] }), e);
    if (!rec) return null;
    return outputs(toLanguageView(rec, { style }), {
      html: languageToHtml,
      markdown: languageToMarkdown,
      embed: languageToDiscordEmbed,
      text: languageToText,
    });
  },
  reward: (e, { style }) => {
    const rec = pick(resolveBrewRewards({ reward: [e] }), e);
    if (!rec) return null;
    return outputs(toRewardView(rec, { style }), {
      html: rewardToHtml,
      markdown: rewardToMarkdown,
      embed: rewardToDiscordEmbed,
      text: rewardToText,
    });
  },
  action: (e, { style }) => {
    const rec = pick(resolveBrewActions({ action: [e] }), e);
    if (!rec) return null;
    return outputs(toActionView(rec, { style }), {
      html: actionToHtml,
      markdown: actionToMarkdown,
      embed: actionToDiscordEmbed,
      text: actionToText,
    });
  },
  recipe: (e, { style }) => {
    const rec = pick(resolveBrewRecipes({ recipe: [e] }), e);
    if (!rec) return null;
    return outputs(toRecipeView(rec, { style }), {
      html: recipeToHtml,
      markdown: recipeToMarkdown,
      embed: recipeToDiscordEmbed,
      text: recipeToText,
    });
  },
  facility: (e, { style }) => {
    const rec = pick(resolveBrewFacilities({ facility: [e] }), e);
    if (!rec) return null;
    return outputs(toFacilityView(rec, { style }), {
      html: facilityToHtml,
      markdown: facilityToMarkdown,
      embed: facilityToDiscordEmbed,
      text: facilityToText,
    });
  },
  // A deck takes its cards from the file.
  deck: (e, { style, doc }) => {
    const rec = pick(
      resolveBrewDecks({ deck: [e], card: list(doc, 'card') }),
      e,
    );
    if (!rec) return null;
    return outputs(toDeckView(rec, { style }), {
      html: deckToHtml,
      markdown: deckToMarkdown,
      embed: deckToDiscordEmbed,
      text: deckToText,
    });
  },
  card: (e, { style }) => {
    const [rec] = resolveBrewCards({ card: [e] });
    if (!rec) return null;
    return outputs(toCardView(rec as unknown as CardData, { style }), {
      html: cardToHtml,
      markdown: cardToMarkdown,
      embed: cardToDiscordCardEmbed,
      text: cardToText,
    });
  },
  sense: (e, { style }) => {
    const rec = pick(resolveBrewSenses({ sense: [e] }), e);
    if (!rec) return null;
    return outputs(toSenseView(rec, { style }), {
      html: senseToHtml,
      markdown: senseToMarkdown,
      embed: senseToDiscordEmbed,
      text: senseToText,
    });
  },
  legendaryGroup: (e, { style }) => {
    const rec = pick(resolveBrewLegendaryGroups({ legendaryGroup: [e] }), e);
    if (!rec) return null;
    return outputs(toLegendaryGroupView(rec, { style }), {
      html: legendaryGroupToHtml,
      markdown: legendaryGroupToMarkdown,
      embed: legendaryGroupToDiscordEmbed,
      text: legendaryGroupToText,
    });
  },
};

/** A vehicle or vehicle upgrade: one page, two arrays. Upgrade type names
 * come from the file's `_meta.vehicleUpgradeTypes`. */
function vehicle(
  e: Rec,
  prop: 'vehicle' | 'vehicleUpgrade',
  { style, doc }: Ctx,
): Outputs | null {
  const rec = pick(resolveBrewVehicles({ [prop]: [e] }), e);
  if (!rec) return null;
  const upgradeTypes = meta(doc).vehicleUpgradeTypes as
    Record<string, string> | undefined;
  return outputs(toVehicleView(rec, { style, upgradeTypes }), {
    html: vehicleToHtml,
    markdown: vehicleToMarkdown,
    embed: vehicleToDiscordEmbed,
    text: vehicleToText,
  });
}

/** A cult or boon: one page, two arrays. */
function cultBoon(prop: CultBoonProp) {
  return (e: Rec, { style }: Ctx): Outputs | null => {
    const rec = pick(resolveBrewCultsBoons({ [prop]: [e] }), e);
    if (!rec) return null;
    return outputs(toCultBoonView(rec, { style }), {
      html: cultBoonToHtml,
      markdown: cultBoonToMarkdown,
      embed: cultBoonToDiscordEmbed,
      text: cultBoonToText,
    });
  };
}

/** A table or table group: one page, two arrays. */
function tableRecord(prop: TableProp) {
  return (e: Rec, { style }: Ctx): Outputs | null => {
    const rec = pick(resolveBrewTables({ [prop]: [e] }), e);
    if (!rec) return null;
    return outputs(toTableView(rec, { style }), {
      html: tableToHtml,
      markdown: tableToMarkdown,
      embed: tableToDiscordEmbed,
      text: tableToText,
    });
  };
}

/** A trap or hazard: one page, two arrays. */
function trapHazard(prop: TrapHazardProp) {
  return (e: Rec, { style }: Ctx): Outputs | null => {
    const rec = pick(resolveBrewTrapsHazards({ [prop]: [e] }), e);
    if (!rec) return null;
    return outputs(toTrapHazardView(rec, { style }), {
      html: trapHazardToHtml,
      markdown: trapHazardToMarkdown,
      embed: trapHazardToDiscordEmbed,
      text: trapHazardToText,
    });
  };
}

/** A condition, disease or status: one page, three arrays. */
function conditionDisease(prop: ConditionDiseaseProp) {
  return (e: Rec, { style }: Ctx): Outputs | null => {
    const rec = pick(resolveBrewConditionsDiseases({ [prop]: [e] }), e);
    if (!rec) return null;
    return outputs(toConditionDiseaseView(rec, { style }), {
      html: conditionDiseaseToHtml,
      markdown: conditionDiseaseToMarkdown,
      embed: conditionDiseaseToDiscordEmbed,
      text: conditionDiseaseToText,
    });
  };
}

function raceOutputs(rec: ResolvedRace, style: PreviewStyle): Outputs {
  return outputs(toRaceView(rec, { style }), {
    html: raceToHtml,
    markdown: raceToMarkdown,
    embed: raceToDiscordEmbed,
    text: raceToText,
  });
}

/** Brew arrays the renderer has a card for. */
export const RICH_TYPES: ReadonlySet<string> = new Set(Object.keys(BUILDERS));

/**
 * The renderer's outputs for `entity` from brew array `type`, or null when
 * it has no card for that array (or the entity is too broken to read).
 * entityPreview falls back for you.
 */
export function richPreview(
  type: string,
  entity: unknown,
  {
    style = 'one',
    edition,
    siteBase = '',
    doc = {},
    itemData,
    embed,
    fluff = true,
    discordFluff = false,
  }: PreviewOptions = {},
): RichPreview | null {
  const build = BUILDERS[type];
  if (!build || !isNamed(entity)) return null;
  try {
    const e = plain(entity);
    const out = build(e, { style, edition, doc, itemData });
    return out
      ? allOutputs(type, out, siteBase, {
          name: e.name,
          embed: embed ?? docEmbeds(doc, style, itemData),
          fluff: fluff || discordFluff ? docFluff(doc, type, e) : null,
          pageFluff: fluff,
          discordFluff,
        })
      : null;
  } catch {
    return null;
  }
}

/**
 * Every output for `entity`: its type's card, else its name and entries on
 * the generic entries card, as the site shows a type it has no page for. A
 * fluff record (monsterFluff, spellFluff, …) shows its pictures after its
 * entries, as the site's Info and Images tabs. Null only when `entity` isn't
 * an object or can't be read at all.
 */
export function entityPreview(
  type: string,
  entity: unknown,
  options: PreviewOptions = {},
): RichPreview | null {
  const rich = richPreview(type, entity, options);
  if (rich || !entity || typeof entity !== 'object') return rich;
  const e = type.endsWith('Fluff')
    ? fluffRecord(type, entity as Rec, options.doc ?? {})
    : (entity as Rec);
  return entryPreview(
    {
      type: 'entries',
      name: typeof e.name === 'string' ? e.name : type,
      entries: [...asList(e.entries), ...asList(e.images)],
    },
    options,
  );
}

const asList = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** A fluff record with its `_copy` applied (from the file's own fluff array). */
function fluffRecord(prop: string, e: Rec, doc: Rec): Rec {
  const [rec] = resolveFluffRecords([plain(e)], prop, {
    fallback: filesFinder(prop, [doc]),
  });
  return (rec as Rec | undefined) ?? e;
}

/**
 * The renderer's outputs for a bare entry (the Parser's entry mode, no
 * record around it), or null when it can't read it. `type` is "entry".
 */
export function entryPreview(
  entry: unknown,
  {
    style = 'one',
    siteBase = '',
  }: Pick<PreviewOptions, 'style' | 'siteBase'> = {},
): RichPreview | null {
  if (
    entry === null ||
    (typeof entry !== 'object' && typeof entry !== 'string')
  )
    return null;
  try {
    return allOutputs(
      'entry',
      entryOutputs(plain(entry) as Entry, style),
      siteBase,
    );
  } catch {
    return null;
  }
}

/** What a record's outputs add: embeds, and its fluff beneath it. */
interface Extras {
  name?: string;
  embed?: EmbedResolver;
  fluff?: Fluff | null;
  /** The fluff in the card, Markdown and text. */
  pageFluff?: boolean;
  /** The fluff in the Discord outputs. */
  discordFluff?: boolean;
}

/** The file's own records as embeds (json-renderer/embeds). */
const docEmbeds = (
  doc: Rec,
  style: PreviewStyle,
  itemData?: ItemLookupData,
): EmbedResolver => fileEmbeds([plain(doc)], { style, itemData });

/** The entity's fluff from the file's fluff arrays (json-renderer/fluff),
 * a creature's with its legendary group's text. */
function docFluff(doc: Rec, type: string, e: Rec): Fluff | null {
  const prop = `${type}Fluff`;
  const records = resolveFluffRecords(list(doc, prop), prop, {
    fallback: filesFinder(prop, [doc]),
  });
  const groups =
    type === 'monster'
      ? resolveBrewLegendaryGroups({
          legendaryGroup: list(doc, 'legendaryGroup'),
        })
      : [];
  return recordFluff({ ...e, __prop: type }, fluffIndex(records), {
    legendaryGroup: (ref) =>
      groups.find((g) => g.name === ref.name && g.source === ref.source),
  });
}

/** Every output, linked as each place it goes needs. */
function allOutputs(
  type: string,
  out: Outputs,
  siteBase: string,
  extras: Extras = {},
): RichPreview {
  // The preview sits under the manager's own headings.
  const opts = { headingLevel: 3, embed: extras.embed } as const;
  const shared = {
    ...opts,
    href: siteBase ? siteHref(siteBase) : undefined,
  };
  const name = extras.name ?? '';
  const fluff = extras.pageFluff === false ? null : (extras.fluff ?? null);
  const discordFluff = extras.discordFluff ? (extras.fluff ?? null) : null;
  const embed = out.embed({
    ...shared,
    ...(discordFluff ? { fluff: () => discordFluff } : {}),
  });
  const html = (o: RenderOptions) => withFluffHtml(out.html(o), name, fluff, o);
  return {
    type,
    html: html({ ...opts, href: siteHref() }),
    shareHtml: html(shared),
    // Obsidian links to notes, not the site.
    markdown: withFluffMarkdown(
      out.markdown({ ...opts, flavor: 'obsidian' }),
      name,
      fluff,
      { ...opts, flavor: 'obsidian' },
    ),
    discord: withFluffMarkdown(
      out.markdown({ ...shared, flavor: 'discord' }),
      name,
      discordFluff,
      { ...shared, flavor: 'discord' },
    ),
    embed,
    embedLength: embedLength(embed),
    text: withFluffText(out.text(), name, fluff),
  };
}

/** A name, and a source of its own or (a generic variant's) in `inherits`. */
function isNamed(v: unknown): v is Rec & { name: string } {
  if (!v || typeof v !== 'object') return false;
  const o = v as Rec;
  const source = o.source ?? (o.inherits as Rec | undefined)?.source;
  return typeof o.name === 'string' && typeof source === 'string';
}
