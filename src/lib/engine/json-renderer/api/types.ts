// Generated copy, edits will be replaced.
/**
 * src/api/types.ts — every content type a host can hand the API, by the
 * homebrew array it sits in: how its records resolve from a file, and its
 * view's outputs. src/api/index.ts builds `resolveFile` and `renderRecord`
 * on this table; nothing here reads files.
 *
 * Each type resolves from the whole file, so a class finds its features, a
 * subrace its race, a creature its legendary group and a deck its cards, as
 * the site's own loader does.
 */
import type { Block, RenderOptions } from '../core/doc.ts';
import type { DiscordEmbed, DiscordOptions } from '../core/print/discord.ts';
import type { MarkdownOptions } from '../core/print/markdown.ts';
import type { TextOptions } from '../core/print/text.ts';
import type { Edition } from '../core/sources.ts';
import type { Entry } from '../core/types.ts';
import {
  entriesToDiscordEmbed,
  entriesToHtml,
  entriesToMarkdown,
  entriesToText,
} from '../core/print/entries-card.ts';
import * as action from '../action/index.ts';
import {
  BOOK_PROPS,
  bookToHtml,
  bookToMarkdown,
  bookToText,
  resolveBooks,
  toBookDoc,
  type BookDataEntry,
  type BookIndexEntry,
  type BookProp,
  type ResolvedBook,
} from '../adventurebook/index.ts';
import * as background from '../background/index.ts';
import * as charoption from '../charoption/index.ts';
import * as cls from '../class/index.ts';
import { HASHES, resolveBrewClasses } from '../class/resolve.ts';
import { resolveCopy } from '../core/copy.ts';
import { filesFinder } from '../core/page-records.ts';
import * as condition from '../conditiondisease/index.ts';
import * as creature from '../creature/index.ts';
import { resolveBrewCreatures } from '../creature/resolve.ts';
import * as cultboon from '../cultboon/index.ts';
import * as deck from '../deck/index.ts';
import * as deity from '../deity/index.ts';
import * as facility from '../facility/index.ts';
import * as feat from '../feat/index.ts';
import * as item from '../item/index.ts';
import { itemOnSite } from '../item/discord.ts';
import * as itemmastery from '../itemmastery/index.ts';
import * as itemproperty from '../itemproperty/index.ts';
import * as language from '../language/index.ts';
import * as legroup from '../legendarygroup/index.ts';
import * as object from '../object/index.ts';
import * as optfeature from '../optionalfeature/index.ts';
import * as race from '../race/index.ts';
import * as recipe from '../recipe/index.ts';
import * as reward from '../reward/index.ts';
import * as sense from '../sense/index.ts';
import * as skill from '../skill/index.ts';
import * as spell from '../spell/index.ts';
import * as table from '../table/index.ts';
import * as traphazard from '../traphazard/index.ts';
import * as vehicle from '../vehicle/index.ts';
import * as citation from '../citation/index.ts';
import * as encounterShape from '../encountershape/index.ts';
import * as generator from '../generator/index.ts';
import * as itemTable from '../itemtype/index.ts';
import * as lootTable from '../loottable/index.ts';
import * as monsterFeature from '../monsterfeature/index.ts';
import * as spellList from '../spelllist/index.ts';
import * as variantrule from '../variantrule/index.ts';

export type Rec = Record<string, unknown>;
export type Style = 'one' | 'classic';

/** What a type's resolver and view may need. */
export interface TypeContext {
  style: Style;
  /** The file's `_meta.edition`, for sources upstream doesn't know. */
  edition?: Edition;
  /** The whole file. */
  file: Rec;
  /** The site's items-base tables (`data/items-base.json`), which name an
   * item's type and properties. */
  itemData?: item.ItemLookupData;
  /** The host's blocklist, for a generic variant's base items. */
  excluded?: item.Excluded;
  /** Its dependencies and the site files the host loaded. */
  others?: Rec[];
  /** The site files alone (`siteFiles`). */
  siteFiles?: Rec[];
  /** Records of the file its resolver had to leave out, for the resolver to
   * add to. */
  failed?: FailedRecord[];
}

/** A record that can't be resolved, by the name it would have had. */
export interface FailedRecord {
  name: string;
  error: string;
}

/** Where a `_copy` looks after the file: its dependencies, then the site
 * files the host loaded (`siteDataPaths` names those its copies need). */
const copyFrom = (ctx: TypeContext) => ({ dependencies: ctx.others ?? [] });

/** One record's outputs, bound to its view. */
export interface Outputs {
  html(o: RenderOptions): string;
  markdown(o: MarkdownOptions): string;
  embed(o: DiscordOptions): DiscordEmbed;
  text(o: TextOptions): string;
}

function outputs<V>(
  view: V,
  f: {
    html: (v: V, o: RenderOptions) => string;
    markdown: (v: V, o: MarkdownOptions) => string;
    embed: (v: V, o: DiscordOptions) => DiscordEmbed;
    text: (v: V, o: TextOptions) => string;
  },
): Outputs {
  return {
    html: (o) => f.html(view, o),
    markdown: (o) => f.markdown(view, o),
    embed: (o) => f.embed(view, o),
    text: (o) => f.text(view, o),
  };
}

/** Entries with no record around them, on the generic entries card. */
export const entryOutputs = (e: Entry, style: Style): Outputs => ({
  html: (o) => entriesToHtml(e, { ...o, style }),
  markdown: (o) => entriesToMarkdown(e, { ...o, style }),
  embed: (o) => entriesToDiscordEmbed(e, { ...o, style }),
  text: (o) => entriesToText(e, { ...o, style }),
});

/** A plain copy: hosts may hand over proxies (a Svelte `$state`), which
 * structuredClone, and so the resolvers, can't copy. Brew data is JSON. */
export const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export const list = (file: Rec, prop: string): Rec[] =>
  Array.isArray(file[prop]) ? (file[prop] as Rec[]) : [];
const meta = (file: Rec): Rec => (file._meta as Rec | undefined) ?? {};

/** A file's arrays a group of types resolves from (plus `_meta`). */
const pickArrays = (file: Rec, props: string[]): Rec => ({
  _meta: meta(file),
  ...Object.fromEntries(props.map((p) => [p, list(file, p)])),
});

export interface TypeDef {
  /** The arrays this type's records live in, resolved together. */
  props: readonly string[];
  /** Every record of `props` in the file, resolved (each with `__prop`). */
  resolve(ctx: TypeContext): Rec[];
  /** A resolved record's outputs, or null when it can't be laid out. */
  view(rec: Rec, ctx: TypeContext): Outputs | null;
}

/** A type whose resolver takes its arrays alone, and whose view takes the
 * style alone. */
function simple<D>(
  props: string[],
  resolve: (file: never, opts: never) => unknown[],
  toView: (rec: never, o: { style: Style }) => D,
  out: Parameters<typeof outputs<D>>[1],
): TypeDef {
  return {
    props,
    resolve: (ctx) =>
      resolve(
        pickArrays(ctx.file, props) as never,
        copyFrom(ctx) as never,
      ) as Rec[],
    view: (rec, ctx) =>
      outputs(toView(rec as never, { style: ctx.style }), out),
  };
}

const ITEM_TABLES = [
  'itemProperty',
  'itemType',
  'itemMastery',
  'itemTypeAdditionalEntries',
  'itemEntry',
];

const CLASS_ARRAYS = [
  'class',
  'subclass',
  'classFeature',
  'subclassFeature',
  'optionalfeature',
  'feat',
];

/** The file's classes, resolved once per context. */
const classCache = new WeakMap<Rec, ReturnType<typeof resolveBrewClasses>>();
const classesOf = (ctx: TypeContext) => {
  let r = classCache.get(ctx.file);
  if (!r) {
    // Only the files with classes: each dependency is resolved in turn.
    const dependencies = (ctx.others ?? []).filter((f) =>
      ['class', 'subclass', 'classFeature', 'subclassFeature'].some(
        (p) => list(f, p).length,
      ),
    );
    r = resolveBrewClasses(pickArrays(ctx.file, CLASS_ARRAYS) as never, {
      dependencies: dependencies as never,
    });
    classCache.set(ctx.file, r);
  }
  return r;
};

const creatureCache = new WeakMap<
  Rec,
  ReturnType<typeof resolveBrewCreatures>
>();
const creaturesOf = (ctx: TypeContext) => {
  let r = creatureCache.get(ctx.file);
  if (!r) {
    // Templates: the file's own, then the site's (upstream applies the
    // site's, data/bestiary/template.json).
    const arrays = pickArrays(ctx.file, ['monster', 'legendaryGroup']);
    for (const prop of ['monsterTemplate', 'legendaryGroupTemplate'])
      arrays[prop] = [
        ...list(ctx.file, prop),
        ...(ctx.others ?? []).flatMap((f) => list(f, prop)),
      ];
    r = resolveBrewCreatures(arrays as never, copyFrom(ctx) as never);
    creatureCache.set(ctx.file, r);
  }
  return r;
};

/** A class or subclass feature alone, as upstream's hover shows one. */
const featureDef = (prop: 'classFeature' | 'subclassFeature'): TypeDef => ({
  props: [prop],
  resolve: (ctx) =>
    (prop === 'classFeature'
      ? classesOf(ctx).classFeatures
      : classesOf(ctx).subclassFeatures
    ).map((f) => ({ ...(f as Rec), __prop: prop })),
  view: (f, ctx) =>
    entryOutputs(
      { type: 'entries', name: f.name, entries: f.entries } as Entry,
      ctx.style,
    ),
});

/** Every type the renderer has a card for, by brew array. */
// --- Books and adventures ---------------------------------------------------

/** Each book record's book, for its view. */
const BOOKS = new WeakMap<Rec, ResolvedBook>();

const sameId = (a: unknown, b: unknown) =>
  String(a).toLowerCase() === String(b).toLowerCase();

/** A book's name and chapter list, for the outputs a whole book doesn't fit. */
const bookContentsEntry = (name: string, chapters: string[], byline = '') => ({
  type: 'entries',
  name,
  entries: [
    ...(byline ? [`{@i ${byline}}`] : []),
    ...(chapters.length ? [{ type: 'list', items: chapters }] : []),
  ],
});

/**
 * Books and adventures: the index entry (`book`, `adventure`) and its text
 * (`bookData`, `adventureData`), paired by id as the site's book page pairs
 * them. Either record prints the whole book, as the book page does (an
 * embed shows its name and chapters). A text with no index entry in the
 * file prints under its id; an index entry with no text shows its contents.
 * renderFile prints books after every other type, so it skips these.
 */
const bookDef = (prop: BookProp): TypeDef => {
  const dataProp = `${prop}Data`;
  return {
    props: [prop, dataProp],
    resolve: (ctx) => {
      const index = list(ctx.file, prop) as BookIndexEntry[];
      const texts = list(ctx.file, dataProp) as unknown as BookDataEntry[];
      const unindexed = texts
        .filter((t) => !index.some((m) => sameId(m.id, t.id)))
        .map((t) => ({ name: String(t.id), id: t.id, source: t.source ?? '' }));
      const books = resolveBooks([
        { [prop]: [...index, ...unindexed], [dataProp]: texts },
      ]);
      const out: Rec[] = [];
      for (const meta of index) {
        const rec: Rec = { ...meta, __prop: prop };
        const book = books.find((b) => b.meta === meta);
        if (book) BOOKS.set(rec, book);
        out.push(rec);
      }
      for (const text of texts) {
        const rec: Rec = { ...(text as unknown as Rec), __prop: dataProp };
        const book = books.find((b) => sameId(b.id, text.id));
        if (book) BOOKS.set(rec, book);
        out.push(rec);
      }
      return out;
    },
    view: (rec, ctx) => {
      const book = BOOKS.get(rec);
      if (!book) {
        // An index entry alone: its name and the chapters it lists.
        const contents = (rec.contents as { name?: unknown }[] | undefined) ?? [];
        return entryOutputs(
          bookContentsEntry(
            String(rec.name ?? rec.id ?? ''),
            contents.map((c) => String(c.name ?? '')),
          ) as Entry,
          ctx.style,
        );
      }
      const doc = toBookDoc(book, { style: ctx.style });
      const contents = bookContentsEntry(
        doc.name,
        doc.chapters.map((c) => c.name).filter(Boolean),
        doc.byline,
      ) as Entry;
      return {
        html: (o) => bookToHtml(doc, o),
        markdown: (o) => bookToMarkdown(doc, o),
        embed: (o) => entriesToDiscordEmbed(contents, { ...o, style: ctx.style }),
        text: (o) => bookToText(doc, o),
      };
    },
  };
};

export const TYPES: TypeDef[] = [
  {
    props: ['spell'],
    // A spell's `_copy` applied (the file, then its dependencies and the
    // site); the rest its page derives from lookups.
    resolve: (ctx) => {
      const find = filesFinder('spell', [ctx.file, ...(ctx.others ?? [])]);
      return list(ctx.file, 'spell').map((s) => {
        let rec = s;
        try {
          rec = resolveCopy(s, find, { prop: 'spell', onMissing: 'keep' });
        } catch {
          // a spell that copies itself stays as written
        }
        return { ...rec, __prop: 'spell' };
      });
    },
    view: (rec, { style, edition }) =>
      outputs(
        spell.toSpellView(rec as unknown as spell.SpellData, {
          style,
          edition,
        }),
        {
          html: spell.spellToHtml,
          markdown: spell.spellToMarkdown,
          embed: spell.spellToDiscordEmbed,
          text: spell.spellToText,
        },
      ),
  },
  {
    props: ['feat'],
    resolve: (ctx) =>
      feat.resolveBrewFeats(
        pickArrays(ctx.file, ['feat']) as never,
        copyFrom(ctx) as never,
      ) as Rec[],
    view: (rec, ctx) =>
      outputs(
        feat.toFeatView(rec as never, {
          style: ctx.style,
          categories: meta(ctx.file).featCategories as
            Record<string, string> | undefined,
        }),
        {
          html: feat.featToHtml,
          markdown: feat.featToMarkdown,
          embed: feat.featToDiscordEmbed,
          text: feat.featToText,
        },
      ),
  },
  simple(
    ['background'],
    background.resolveBrewBackgrounds,
    background.toBackgroundView,
    {
      html: background.backgroundToHtml,
      markdown: background.backgroundToMarkdown,
      embed: background.backgroundToDiscordEmbed,
      text: background.backgroundToText,
    },
  ),
  {
    props: ['optionalfeature'],
    resolve: (ctx) =>
      optfeature.resolveBrewOptionalfeatures(
        pickArrays(ctx.file, ['optionalfeature']) as never,
        copyFrom(ctx) as never,
      ) as Rec[],
    view: (rec, ctx) =>
      outputs(
        optfeature.toOptionalfeatureView(rec as never, {
          style: ctx.style,
          types: meta(ctx.file).optionalFeatureTypes as
            Record<string, string> | undefined,
        }),
        {
          html: optfeature.optionalfeatureToHtml,
          markdown: optfeature.optionalfeatureToMarkdown,
          embed: optfeature.optionalfeatureToDiscordEmbed,
          text: optfeature.optionalfeatureToText,
        },
      ),
  },
  // Races with their subraces merged in, as the site lists them, and each
  // subrace as its own race ("Elf (High)").
  // A `_copy` finds a site race among the site's merged races, as
  // upstream does, so the site's race files go in as `site`.
  {
    ...simple(['race', 'subrace'], race.resolveBrewRaces, race.toRaceView, {
      html: race.raceToHtml,
      markdown: race.raceToMarkdown,
      embed: race.raceToDiscordEmbed,
      text: race.raceToText,
    }),
    resolve: (ctx) => {
      const arrays = pickArrays(ctx.file, ['race', 'subrace']) as never;
      const siteFiles = ctx.siteFiles ?? [];
      const dependencies = (ctx.others ?? []).filter(
        (f) => !siteFiles.includes(f),
      ) as never;
      const site = {
        race: siteFiles.flatMap((f) => list(f, 'race')),
        subrace: siteFiles.flatMap((f) => list(f, 'subrace')),
      } as never;
      // One that can't be merged costs the file that subrace alone.
      const resolve = (files: race.BrewRaceOptions) => {
        const failed: FailedRecord[] = [];
        const all = race.resolveBrewRaces(arrays, {
          ...files,
          onUnmerged: (sr, base, err) =>
            failed.push({
              name: race.subraceName(String(base.name), sr.name as string),
              error: `its fields can't be put together with its race, ${String(base.name)}: ${err instanceof Error ? err.message : String(err)}`,
            }),
        });
        ctx.failed?.push(...failed);
        return all as Rec[];
      };
      try {
        return resolve({ site, dependencies });
      } catch {
        // Site files that don't resolve alone: look in them as written.
        return resolve(copyFrom(ctx) as never);
      }
    },
  },
  {
    props: ['monster'],
    resolve: (ctx) =>
      creaturesOf(ctx).creatures.map((c) => ({
        ...(c as Rec),
        __prop: 'monster',
      })),
    view: (m, ctx) => {
      const ref = m.legendaryGroup as
        { name?: string; source?: string } | undefined;
      const legendaryGroup =
        ref?.name && ref.source
          ? creaturesOf(ctx).legendaryGroup({
              name: ref.name,
              source: ref.source,
            })
          : undefined;
      return outputs(
        creature.toCreatureView(m as creature.CreatureData, {
          style: ctx.style,
          legendaryGroup,
        }),
        {
          html: creature.creatureToHtml,
          markdown: creature.creatureToMarkdown,
          embed: creature.creatureToDiscordEmbed,
          text: creature.creatureToText,
        },
      );
    },
  },
  {
    props: ['item', 'baseitem', 'magicvariant', 'itemGroup'],
    resolve: (ctx) =>
      item.resolveBrewItems(
        pickArrays(ctx.file, [
          'item',
          'baseitem',
          'magicvariant',
          'itemGroup',
          ...ITEM_TABLES,
        ]) as item.BrewItemData,
        { style: ctx.style, dependencies: (ctx.others ?? []) as never },
      ) as Rec[],
    view: (rec, ctx) => {
      const tables = pickArrays(ctx.file, ITEM_TABLES) as item.ItemLookupData;
      const view = item.toItemView(rec as never, {
        style: ctx.style,
        lookups: item.itemLookups(ctx.itemData ?? {}, tables),
        excluded: ctx.excluded,
      });
      return outputs(view, {
        html: item.itemToHtml,
        markdown: item.itemToMarkdown,
        embed: (v, o) =>
          item.itemToDiscordEmbed(v, {
            ...o,
            onSite: itemOnSite(rec as never),
          }),
        text: item.itemToText,
      });
    },
  },
  {
    props: ['class'],
    resolve: (ctx) =>
      classesOf(ctx).classes.map((c) => ({ ...(c as Rec), __prop: 'class' })),
    view: (c, ctx) =>
      outputs(
        cls.toClassView(c as cls.ClassData, {
          style: ctx.style,
          subclasses: classesOf(ctx).subclassesOf(
            c as never,
          ) as cls.SubclassData[],
        }),
        {
          html: cls.classToHtml,
          markdown: cls.classToMarkdown,
          embed: cls.classToDiscordEmbed,
          text: cls.classToText,
        },
      ),
  },
  {
    props: ['subclass'],
    resolve: (ctx) =>
      classesOf(ctx).subclasses.map((s) => ({
        ...(s as Rec),
        __prop: 'subclass',
      })),
    view: (sc, ctx) => {
      const res = classesOf(ctx);
      const parent = res.classes.find(
        (c) =>
          c.name === sc.className && c.source === (sc.classSource ?? 'PHB'),
      );
      const siblings = parent ? res.subclassesOf(parent) : [];
      return outputs(
        cls.toSubclassView(sc as cls.SubclassData, {
          style: ctx.style,
          cls: (parent ?? {
            name: sc.className,
            source: sc.classSource ?? 'PHB',
          }) as cls.ClassData,
          subclasses: (siblings.length ? siblings : [sc]) as cls.SubclassData[],
        }),
        {
          html: cls.subclassToHtml,
          markdown: cls.subclassToMarkdown,
          embed: cls.subclassToDiscordEmbed,
          text: cls.subclassToText,
        },
      );
    },
  },
  featureDef('classFeature'),
  featureDef('subclassFeature'),
  simple(
    ['condition', 'disease', 'status'],
    condition.resolveBrewConditionsDiseases,
    condition.toConditionDiseaseView,
    {
      html: condition.conditionDiseaseToHtml,
      markdown: condition.conditionDiseaseToMarkdown,
      embed: condition.conditionDiseaseToDiscordEmbed,
      text: condition.conditionDiseaseToText,
    },
  ),
  simple(['object'], object.resolveBrewObjects, object.toObjectView, {
    html: object.objectToHtml,
    markdown: object.objectToMarkdown,
    embed: object.objectToDiscordEmbed,
    text: object.objectToText,
  }),
  {
    props: ['vehicle', 'vehicleUpgrade'],
    resolve: (ctx) =>
      vehicle.resolveBrewVehicles(
        pickArrays(ctx.file, ['vehicle', 'vehicleUpgrade']) as never,
        copyFrom(ctx) as never,
      ) as Rec[],
    view: (rec, ctx) =>
      outputs(
        vehicle.toVehicleView(rec as never, {
          style: ctx.style,
          upgradeTypes: meta(ctx.file).vehicleUpgradeTypes as
            Record<string, string> | undefined,
        }),
        {
          html: vehicle.vehicleToHtml,
          markdown: vehicle.vehicleToMarkdown,
          embed: vehicle.vehicleToDiscordEmbed,
          text: vehicle.vehicleToText,
        },
      ),
  },
  simple(
    ['trap', 'hazard'],
    traphazard.resolveBrewTrapsHazards,
    traphazard.toTrapHazardView,
    {
      html: traphazard.trapHazardToHtml,
      markdown: traphazard.trapHazardToMarkdown,
      embed: traphazard.trapHazardToDiscordEmbed,
      text: traphazard.trapHazardToText,
    },
  ),
  simple(['deity'], deity.resolveBrewDeities, deity.toDeityView, {
    html: deity.deityToHtml,
    markdown: deity.deityToMarkdown,
    embed: deity.deityToDiscordEmbed,
    text: deity.deityToText,
  }),
  simple(
    ['charoption'],
    charoption.resolveBrewCharoptions,
    charoption.toCharoptionView,
    {
      html: charoption.charoptionToHtml,
      markdown: charoption.charoptionToMarkdown,
      embed: charoption.charoptionToDiscordEmbed,
      text: charoption.charoptionToText,
    },
  ),
  simple(
    ['cult', 'boon'],
    cultboon.resolveBrewCultsBoons,
    cultboon.toCultBoonView,
    {
      html: cultboon.cultBoonToHtml,
      markdown: cultboon.cultBoonToMarkdown,
      embed: cultboon.cultBoonToDiscordEmbed,
      text: cultboon.cultBoonToText,
    },
  ),
  simple(['table', 'tableGroup'], table.resolveBrewTables, table.toTableView, {
    html: table.tableToHtml,
    markdown: table.tableToMarkdown,
    embed: table.tableToDiscordEmbed,
    text: table.tableToText,
  }),
  simple(['language'], language.resolveBrewLanguages, language.toLanguageView, {
    html: language.languageToHtml,
    markdown: language.languageToMarkdown,
    embed: language.languageToDiscordEmbed,
    text: language.languageToText,
  }),
  simple(['reward'], reward.resolveBrewRewards, reward.toRewardView, {
    html: reward.rewardToHtml,
    markdown: reward.rewardToMarkdown,
    embed: reward.rewardToDiscordEmbed,
    text: reward.rewardToText,
  }),
  simple(['action'], action.resolveBrewActions, action.toActionView, {
    html: action.actionToHtml,
    markdown: action.actionToMarkdown,
    embed: action.actionToDiscordEmbed,
    text: action.actionToText,
  }),
  simple(['recipe'], recipe.resolveBrewRecipes, recipe.toRecipeView, {
    html: recipe.recipeToHtml,
    markdown: recipe.recipeToMarkdown,
    embed: recipe.recipeToDiscordEmbed,
    text: recipe.recipeToText,
  }),
  simple(
    ['facility'],
    facility.resolveBrewFacilities,
    facility.toFacilityView,
    {
      html: facility.facilityToHtml,
      markdown: facility.facilityToMarkdown,
      embed: facility.facilityToDiscordEmbed,
      text: facility.facilityToText,
    },
  ),
  // A deck takes its cards from the file.
  {
    props: ['deck'],
    resolve: (ctx) =>
      deck.resolveBrewDecks(
        pickArrays(ctx.file, ['deck', 'card']) as never,
        copyFrom(ctx) as never,
      ) as Rec[],
    view: (rec, ctx) =>
      outputs(deck.toDeckView(rec as never, { style: ctx.style }), {
        html: deck.deckToHtml,
        markdown: deck.deckToMarkdown,
        embed: deck.deckToDiscordEmbed,
        text: deck.deckToText,
      }),
  },
  {
    props: ['card'],
    resolve: (ctx) =>
      deck.resolveBrewCards(
        pickArrays(ctx.file, ['card']) as never,
        copyFrom(ctx) as never,
      ) as Rec[],
    view: (rec, ctx) =>
      outputs(deck.toCardView(rec as never, { style: ctx.style }), {
        html: deck.cardToHtml,
        markdown: deck.cardToMarkdown,
        embed: deck.cardToDiscordCardEmbed,
        text: deck.cardToText,
      }),
  },
  simple(['sense'], sense.resolveBrewSenses, sense.toSenseView, {
    html: sense.senseToHtml,
    markdown: sense.senseToMarkdown,
    embed: sense.senseToDiscordEmbed,
    text: sense.senseToText,
  }),
  simple(['skill'], skill.resolveBrewSkills, skill.toSkillView, {
    html: skill.skillToHtml,
    markdown: skill.skillToMarkdown,
    embed: skill.skillToDiscordEmbed,
    text: skill.skillToText,
  }),
  simple(
    ['itemProperty'],
    itemproperty.resolveBrewItemProperties,
    itemproperty.toItemPropertyView,
    {
      html: itemproperty.itemPropertyToHtml,
      markdown: itemproperty.itemPropertyToMarkdown,
      embed: itemproperty.itemPropertyToDiscordEmbed,
      text: itemproperty.itemPropertyToText,
    },
  ),
  simple(
    ['itemMastery'],
    itemmastery.resolveBrewItemMasteries,
    itemmastery.toItemMasteryView,
    {
      html: itemmastery.itemMasteryToHtml,
      markdown: itemmastery.itemMasteryToMarkdown,
      embed: itemmastery.itemMasteryToDiscordEmbed,
      text: itemmastery.itemMasteryToText,
    },
  ),
  simple(
    ['legendaryGroup'],
    legroup.resolveBrewLegendaryGroups,
    legroup.toLegendaryGroupView,
    {
      html: legroup.legendaryGroupToHtml,
      markdown: legroup.legendaryGroupToMarkdown,
      embed: legroup.legendaryGroupToDiscordEmbed,
      text: legroup.legendaryGroupToText,
    },
  ),
  simple(
    ['variantrule'],
    variantrule.resolveBrewVariantRules,
    variantrule.toVariantRuleView,
    {
      html: variantrule.variantRuleToHtml,
      markdown: variantrule.variantRuleToMarkdown,
      embed: variantrule.variantRuleToDiscordEmbed,
      text: variantrule.variantRuleToText,
    },
  ),
  simple(['citation'], citation.resolveBrewCitations, citation.toCitationView, {
    html: citation.citationToHtml,
    markdown: citation.citationToMarkdown,
    embed: citation.citationToDiscordEmbed,
    text: citation.citationToText,
  }),
  // The item tables items draw on, each on its own (items use them too).
  ...(
    [
      ['itemType', itemTable.resolveBrewItemTypes, itemTable.toItemTypeView],
      [
        'itemTypeAdditionalEntries',
        itemTable.resolveBrewItemTypeEntries,
        itemTable.toItemTypeEntriesView,
      ],
      ['itemEntry', itemTable.resolveBrewItemEntries, itemTable.toItemEntryView],
    ] as const
  ).map(([prop, resolve, toView]) =>
    simple([prop], resolve as never, toView as never, {
      html: itemTable.itemTableToHtml,
      markdown: itemTable.itemTableToMarkdown,
      embed: itemTable.itemTableToDiscordEmbed,
      text: itemTable.itemTableToText,
    }),
  ),
  // Encounter and name tables (the Encounter Generator and Names pages).
  ...(['encounter', 'name'] as const).map((kind) =>
    simple(
      [kind],
      kind === 'encounter'
        ? generator.resolveBrewEncounters
        : generator.resolveBrewNames,
      (rec: generator.GeneratorData, o: { style: Style }) =>
        generator.toGeneratorView(kind, rec, o),
      {
        html: generator.generatorToHtml,
        markdown: generator.generatorToMarkdown,
        embed: generator.generatorToDiscordEmbed,
        text: generator.generatorToText,
      },
    ),
  ),
  simple(
    ['encounterShape'],
    encounterShape.resolveBrewEncounterShapes,
    encounterShape.toEncounterShapeView,
    {
      html: encounterShape.encounterShapeToHtml,
      markdown: encounterShape.encounterShapeToMarkdown,
      embed: encounterShape.encounterShapeToDiscordEmbed,
      text: encounterShape.encounterShapeToText,
    },
  ),
  simple(
    ['monsterfeatures'],
    monsterFeature.resolveBrewMonsterFeatures,
    monsterFeature.toMonsterFeatureView,
    {
      html: monsterFeature.monsterFeatureToHtml,
      markdown: monsterFeature.monsterFeatureToMarkdown,
      embed: monsterFeature.monsterFeatureToDiscordEmbed,
      text: monsterFeature.monsterFeatureToText,
    },
  ),
  simple(['spellList'], spellList.resolveBrewSpellLists, spellList.toSpellListView, {
    html: spellList.spellListToHtml,
    markdown: spellList.spellListToMarkdown,
    embed: spellList.spellListToDiscordEmbed,
    text: spellList.spellListToText,
  }),
  // One object (source → item → tables), not a list: a record per source.
  {
    props: ['linkedLootTables'],
    resolve: (ctx) =>
      lootTable.resolveBrewLootTables({
        linkedLootTables: ctx.file.linkedLootTables as never,
      }),
    view: (rec, ctx) =>
      outputs(lootTable.toLootTableView(rec as never, { style: ctx.style }), {
        html: lootTable.lootTableToHtml,
        markdown: lootTable.lootTableToMarkdown,
        embed: lootTable.lootTableToDiscordEmbed,
        text: lootTable.lootTableToText,
      }),
  },
  ...BOOK_PROPS.map(bookDef),
];

/** Each type by every array it covers. */
export const TYPE_OF: ReadonlyMap<string, TypeDef> = new Map(
  TYPES.flatMap((t) => t.props.map((p) => [p, t] as const)),
);

export type { Block };
