// Generated copy, edits will be replaced.
/**
 * src/embeds — one embed resolver for whatever files a host has loaded (a
 * homebrew file, its dependencies, the site's files it fetched): every
 * type's records resolved from them and shown as that type's compact view,
 * plus tables, variant rules and fluff. Nothing here reads files; a record
 * the files don't hold prints as "See Name." (core/embed.ts).
 *
 * Each file is resolved on its own, without the site, so a `_copy` of a
 * site record the host didn't load stays unresolved and isn't shown.
 * Resolving waits for the first embed that needs it.
 */
import type { Rec } from '../core/copy.ts';
import {
  embedResolvers,
  entriesEmbed,
  type EmbedResolver,
} from '../core/embed.ts';
import { fluffEmbed, fluffIndex, resolveFluffRecords } from '../core/fluff.ts';
import { filesFinder } from '../core/page-records.ts';
import { actionEmbed, resolveBrewActions } from '../action/index.ts';
import {
  backgroundEmbed,
  resolveBrewBackgrounds,
} from '../background/index.ts';
import {
  charoptionEmbed,
  resolveBrewCharoptions,
} from '../charoption/index.ts';
import { classEmbed } from '../class/embed.ts';
import { resolveBrewClasses } from '../class/resolve.ts';
import {
  conditionDiseaseEmbed,
  resolveBrewConditionsDiseases,
} from '../conditiondisease/index.ts';
import { creatureEmbed } from '../creature/doc.ts';
import { resolveBrewCreatures } from '../creature/resolve.ts';
import { cultBoonEmbed, resolveBrewCultsBoons } from '../cultboon/index.ts';
import {
  cardEmbed,
  deckEmbed,
  resolveBrewCards,
  resolveBrewDecks,
} from '../deck/index.ts';
import { deityEmbed, resolveBrewDeities } from '../deity/index.ts';
import { facilityEmbed, resolveBrewFacilities } from '../facility/index.ts';
import { featEmbed, resolveBrewFeats } from '../feat/index.ts';
import { itemEmbed } from '../item/doc.ts';
import { itemLookups, type ItemLookupData } from '../item/format.ts';
import type { Excluded } from '../item/exclude.ts';
import { resolveBrewItems } from '../item/resolve.ts';
import {
  itemPropertyEmbed,
  resolveBrewItemProperties,
} from '../itemproperty/index.ts';
import { languageEmbed, resolveBrewLanguages } from '../language/index.ts';
import {
  legendaryGroupEmbed,
  resolveBrewLegendaryGroups,
} from '../legendarygroup/index.ts';
import { objectEmbed, resolveBrewObjects } from '../object/index.ts';
import {
  optionalfeatureEmbed,
  resolveBrewOptionalfeatures,
} from '../optionalfeature/index.ts';
import { raceEmbed, resolveBrewRaces } from '../race/index.ts';
import { recipeEmbed, resolveBrewRecipes } from '../recipe/index.ts';
import { resolveBrewRewards, rewardEmbed } from '../reward/index.ts';
import { resolveBrewSenses, senseEmbed } from '../sense/index.ts';
import { resolveBrewSkills, skillEmbed } from '../skill/index.ts';
import {
  itemMasteryEmbed,
  resolveBrewItemMasteries,
} from '../itemmastery/index.ts';
import { spellEmbed } from '../spell/embed.ts';
import type { SpellData } from '../spell/index.ts';
import {
  resolveBrewTrapsHazards,
  trapHazardEmbed,
} from '../traphazard/index.ts';
import { resolveBrewVehicles, vehicleEmbed } from '../vehicle/index.ts';

type Style = 'classic' | 'one';

export interface FileEmbedOptions {
  style: Style;
  /** The site's item tables (data/items-base.json), so an embedded item
   * names its type and properties. */
  itemData?: ItemLookupData;
  /** The host's blocklist, for an embedded generic variant's base items. */
  excluded?: Excluded;
}

/** A resolver built on first use. */
const lazy = (make: () => EmbedResolver): EmbedResolver => {
  let r: EmbedResolver | undefined;
  return (node) => (r ??= make())(node);
};

/** Every file's records from `resolve`; a file it can't read adds none. */
function each(files: Rec[], resolve: (f: never) => unknown): Rec[] {
  return files.flatMap((f) => {
    try {
      return resolve(f as never) as Rec[];
    } catch {
      return [];
    }
  });
}

const arrays = (files: Rec[], prop: string): Rec[] =>
  files.flatMap((f) => (Array.isArray(f[prop]) ? (f[prop] as Rec[]) : []));

/** One resolver for every embed `files` can answer. */
export function fileEmbeds(
  files: Rec[],
  { style, itemData, excluded }: FileEmbedOptions,
): EmbedResolver {
  const o = { style };
  const simple = (
    tags: string[],
    resolve: (f: never) => unknown,
    embed: (records: never, opts: { style: Style }) => EmbedResolver,
  ) =>
    Object.fromEntries(
      tags.map((t) => [t, lazy(() => embed(each(files, resolve) as never, o))]),
    );
  const templates = Object.fromEntries(
    ['monsterTemplate', 'legendaryGroupTemplate'].map((p) => [
      p,
      arrays(files, p),
    ]),
  );
  const creatures = lazy(() => {
    const all = files.map((f) => {
      try {
        // Templates from any loaded file (the site's template.json).
        return resolveBrewCreatures({ ...f, ...templates } as never);
      } catch {
        return null;
      }
    });
    const ok = all.filter((r) => !!r);
    return creatureEmbed(
      {
        creatures: ok.flatMap((r) => r.creatures as never[]),
        legendaryGroup: (ref) => {
          for (const r of ok) {
            const g = r.legendaryGroup(ref);
            if (g) return g;
          }
          return undefined;
        },
      },
      o,
    );
  });
  const classes = lazy(() => {
    const all = each(files, (f) => [resolveBrewClasses(f)]) as never[];
    return classEmbed(
      {
        classes: all.flatMap((r: { classes: never[] }) => r.classes),
        subclasses: all.flatMap((r: { subclasses: never[] }) => r.subclasses),
      },
      o,
    );
  });
  const items = lazy(() =>
    itemEmbed(each(files, (f) => resolveBrewItems(f, { style })) as never[], {
      style,
      lookups: itemLookups(itemData ?? {}, ...(files as ItemLookupData[])),
      excluded,
    }),
  );
  const fluff = lazy(() => {
    const props = new Set(
      files.flatMap((f) => Object.keys(f).filter((k) => k.endsWith('Fluff'))),
    );
    return fluffEmbed(
      fluffIndex(
        [...props].flatMap((p) =>
          resolveFluffRecords(arrays(files, p), p, {
            fallback: filesFinder(p, files),
          }),
        ),
      ),
    );
  });
  const typed = embedResolvers({
    spell: lazy(() =>
      spellEmbed(arrays(files, 'spell') as unknown as SpellData[], o),
    ),
    item: items,
    creature: creatures,
    class: classes,
    subclass: classes,
    ...simple(['feat'], resolveBrewFeats, featEmbed),
    ...simple(['background'], resolveBrewBackgrounds, backgroundEmbed),
    ...simple(['race'], resolveBrewRaces, raceEmbed),
    ...simple(
      ['optfeature'],
      resolveBrewOptionalfeatures,
      optionalfeatureEmbed,
    ),
    ...simple(['deity'], resolveBrewDeities, deityEmbed),
    ...simple(['action'], resolveBrewActions, actionEmbed),
    ...simple(['reward'], resolveBrewRewards, rewardEmbed),
    ...simple(['language'], resolveBrewLanguages, languageEmbed),
    ...simple(['charoption'], resolveBrewCharoptions, charoptionEmbed),
    ...simple(
      ['condition', 'disease', 'status'],
      resolveBrewConditionsDiseases,
      conditionDiseaseEmbed,
    ),
    ...simple(['trap', 'hazard'], resolveBrewTrapsHazards, trapHazardEmbed),
    ...simple(['cult', 'boon'], resolveBrewCultsBoons, cultBoonEmbed),
    ...simple(['vehicle', 'vehupgrade'], resolveBrewVehicles, vehicleEmbed),
    ...simple(['object'], resolveBrewObjects, objectEmbed),
    ...simple(['recipe'], resolveBrewRecipes, recipeEmbed),
    ...simple(['facility'], resolveBrewFacilities, facilityEmbed),
    ...simple(['deck'], resolveBrewDecks, deckEmbed),
    ...simple(['card'], resolveBrewCards, cardEmbed),
    ...simple(['sense'], resolveBrewSenses, senseEmbed),
    ...simple(['skill'], resolveBrewSkills, skillEmbed),
    ...simple(['itemProperty'], resolveBrewItemProperties, itemPropertyEmbed),
    ...simple(['itemMastery'], resolveBrewItemMasteries, itemMasteryEmbed),
    ...simple(['legroup'], resolveBrewLegendaryGroups, legendaryGroupEmbed),
    table: lazy(() => entriesEmbed({ table: arrays(files, 'table') })),
    variantrule: lazy(() =>
      entriesEmbed({ variantrule: arrays(files, 'variantrule') }),
    ),
  });
  return (node) => typed(node) ?? fluff(node);
}
