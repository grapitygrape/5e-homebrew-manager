// Generated copy, edits will be replaced.
/**
 * src/api/site.ts — which of the site's data files a homebrew file needs,
 * so a host can load just those and hand them to `resolveFile`
 * (`siteFiles`): the files its embedded records live in (a homebrew
 * creature that embeds an official one then shows it, as the site does
 * with its own data loaded), those its `_copy`s name a base in, and the
 * creature templates its copies apply (upstream applies the site's,
 * data/bestiary/template.json).
 *
 *   const paths = siteDataPaths(file, (p) => readDataFile(p));
 *   const siteFiles = await Promise.all(paths.map(readDataFile));
 *   resolveFile(file, { siteFiles })
 *
 * Paths are relative to the site's data folder ("bestiary/bestiary-mm.json").
 * Records by source (creatures, spells, their fluff) and classes by name go
 * through the site's index files, read with `readIndex`.
 */
import { embedFromEntry, propOfTag } from '../core/embed.ts';
import { featuresNotInFile } from '../foundry/dnd5e/official-features.ts';
import type { EntryObject } from '../core/types.ts';

type Rec = Record<string, unknown>;

/** The site files each tag's records live in. */
const FILES: Record<string, string[]> = {
  item: ['items.json', 'items-base.json', 'magicvariants.json'],
  feat: ['feats.json'],
  background: ['backgrounds.json'],
  race: ['races.json'],
  optfeature: ['optionalfeatures.json'],
  condition: ['conditionsdiseases.json'],
  disease: ['conditionsdiseases.json'],
  status: ['conditionsdiseases.json'],
  reward: ['rewards.json'],
  object: ['objects.json'],
  vehicle: ['vehicles.json'],
  vehupgrade: ['vehicles.json'],
  trap: ['trapshazards.json'],
  hazard: ['trapshazards.json'],
  deity: ['deities.json'],
  language: ['languages.json'],
  table: ['tables.json', 'generated/gendata-tables.json'],
  variantrule: ['variantrules.json', 'generated/gendata-variantrules.json'],
  cult: ['cultsboons.json'],
  boon: ['cultsboons.json'],
  charoption: ['charcreationoptions.json'],
  recipe: ['recipes.json'],
  facility: ['bastions.json'],
  deck: ['decks.json'],
  card: ['decks.json'],
  action: ['actions.json'],
  sense: ['senses.json'],
  skill: ['skills.json'],
  itemProperty: ['items-base.json'],
  itemMastery: ['items-base.json'],
  legroup: ['bestiary/legendarygroups.json'],
};

/** Fluff files by fluff array, where one file holds them all. */
const FLUFF_FILES: Record<string, string> = {
  backgroundFluff: 'fluff-backgrounds.json',
  facilityFluff: 'fluff-bastions.json',
  charoptionFluff: 'fluff-charcreationoptions.json',
  conditionFluff: 'fluff-conditionsdiseases.json',
  diseaseFluff: 'fluff-conditionsdiseases.json',
  featFluff: 'fluff-feats.json',
  itemFluff: 'fluff-items.json',
  languageFluff: 'fluff-languages.json',
  objectFluff: 'fluff-objects.json',
  optionalfeatureFluff: 'fluff-optionalfeatures.json',
  raceFluff: 'fluff-races.json',
  recipeFluff: 'fluff-recipes.json',
  rewardFluff: 'fluff-rewards.json',
  trapFluff: 'fluff-trapshazards.json',
  hazardFluff: 'fluff-trapshazards.json',
  vehicleFluff: 'fluff-vehicles.json',
};

/** Index files that map a source (or a class's name) to its file. */
const INDEXED: Record<
  string,
  { index: string; dir: string; byName?: boolean }
> = {
  creature: { index: 'bestiary/index.json', dir: 'bestiary/' },
  spell: { index: 'spells/index.json', dir: 'spells/' },
  monsterFluff: { index: 'bestiary/fluff-index.json', dir: 'bestiary/' },
  spellFluff: { index: 'spells/fluff-index.json', dir: 'spells/' },
  class: { index: 'class/index.json', dir: 'class/', byName: true },
  subclass: { index: 'class/index.json', dir: 'class/', byName: true },
};

/** The site's index files `siteDataPaths` may read. */
export const SITE_INDEX_PATHS: readonly string[] = [
  ...new Set(Object.values(INDEXED).map((i) => i.index)),
];

/** Every embedded record a file names (`statblock` entries), as tag, data
 * array, name, source and the keys that pick it. */
export function embedRefs(file: unknown) {
  const out: ReturnType<typeof embedFromEntry>[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const o = v as Rec;
    if (o.type === 'statblock') {
      try {
        out.push(embedFromEntry(o as EntryObject));
      } catch {
        // an entry too broken to name a record
      }
    }
    Object.values(o).forEach(walk);
  };
  walk(file);
  return out;
}

/** Whether a creature or legendary group in the file copies with
 * `_templates`. */
const usesTemplates = (file: unknown) =>
  ['monster', 'legendaryGroup'].some((prop) => {
    const list = (file as Rec | null)?.[prop];
    return (
      Array.isArray(list) &&
      list.some((r) => !!((r as Rec)?._copy as Rec | undefined)?._templates)
    );
  });

/** The sources of the spells the file's records cast or grant by field
 * (`attachedSpells`, `additionalSpells`); a spell that names none is PHB's. */
function grantedSpellSources(file: unknown): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === 'string') {
      // A filter ("level=1|class=Wizard") names no spell.
      if (!v.includes('=')) out.add(v.split('#')[0].split('|')[1] || 'PHB');
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  for (const list of Object.values((file as Rec | null) ?? {}))
    for (const rec of Array.isArray(list) ? list : []) {
      const r = rec as Rec | null;
      walk(r?.attachedSpells);
      walk(r?.additionalSpells);
    }
  return out;
}

/** The tag whose files hold a `_copy` base, by the array the copy is in. */
const COPY_TAG: Record<string, string> = {
  monster: 'creature',
  spell: 'spell',
  item: 'item',
  baseitem: 'item',
  magicvariant: 'item',
  itemGroup: 'item',
  subrace: 'race',
  optionalfeature: 'optfeature',
  vehicleUpgrade: 'vehupgrade',
  tableGroup: 'table',
  legendaryGroup: 'legroup',
  classFeature: 'subclass',
  subclassFeature: 'subclass',
  ...Object.fromEntries(
    [
      'feat',
      'background',
      'race',
      'condition',
      'disease',
      'status',
      'reward',
      'object',
      'vehicle',
      'trap',
      'hazard',
      'deity',
      'language',
      'table',
      'cult',
      'boon',
      'charoption',
      'recipe',
      'facility',
      'deck',
      'card',
      'action',
      'sense',
      'skill',
      'itemProperty',
      'itemMastery',
      'class',
      'subclass',
    ].map((t) => [t, t]),
  ),
};

/** The site's data files the file needs: those its embedded records live
 * in, those its `_copy`s name a base in, and the creature templates when
 * its copies use them. */
export function siteDataPaths(
  file: unknown,
  readIndex: (path: string) => Rec | null | undefined,
  {
    castSpells = false,
  }: {
    /** Also the lore its creatures' copies, the spells its creatures cast, the items they carry, the base
     * items its own items take their numbers from and the decks of the cards
     * its text tags (the Foundry export copies them when a world's compendia
     * lack them, and writes the decks with it). */
    castSpells?: boolean;
  } = {},
): string[] {
  const paths = new Set<string>();
  const indexes = new Map<string, Rec | null | undefined>();
  const index = (path: string) => {
    if (!indexes.has(path)) indexes.set(path, readIndex(path));
    return indexes.get(path);
  };
  /** The files a record of `key` (a tag, or an indexed fluff array) lives
   * in. */
  const add = (
    key: string,
    ref: { name?: unknown; source?: unknown; className?: unknown },
  ) => {
    const indexed = INDEXED[key];
    if (indexed) {
      // A class by its name ("Death Knight" → "deathknight"), else by source.
      const norm = (v: unknown) =>
        indexed.byName
          ? String(v)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '')
          : String(v).toLowerCase();
      const want = norm(
        indexed.byName
          ? key === 'subclass'
            ? (ref.className ?? '')
            : (ref.name ?? '')
          : (ref.source ?? ''),
      );
      const hit = Object.entries(index(indexed.index) ?? {}).find(
        ([k]) => norm(k) === want,
      )?.[1];
      if (typeof hit === 'string') paths.add(indexed.dir + hit);
      if (key === 'creature') paths.add('bestiary/legendarygroups.json');
      return;
    }
    for (const f of FILES[key] ?? []) paths.add(f);
  };
  for (const ref of embedRefs(file)) {
    const prop = ref.prop ?? propOfTag(ref.tag);
    const key = prop.endsWith('Fluff') ? prop : ref.tag;
    const named = { ...ref, className: ref.keys?.className };
    if (INDEXED[key]) add(key, named);
    else {
      add(ref.tag, named);
      if (FLUFF_FILES[prop]) paths.add(FLUFF_FILES[prop]);
    }
  }
  // A copy whose base is in the file itself needs no site file.
  const key = (r: Rec) =>
    `${String(r.name).toLowerCase()}|${String(r.source).toLowerCase()}`;
  const own = new Set(
    Object.keys(COPY_TAG).flatMap((prop) => {
      const list = (file as Rec | null)?.[prop];
      return Array.isArray(list) ? list.map((r) => key(r as Rec)) : [];
    }),
  );
  for (const [prop, tag] of Object.entries(COPY_TAG)) {
    const list = (file as Rec | null)?.[prop];
    if (!Array.isArray(list)) continue;
    for (const rec of list) {
      const copy = (rec as Rec | null)?._copy as Rec | undefined;
      if (copy?.name && !own.has(key(copy))) add(tag, copy);
    }
  }
  // So does a subrace whose race is in the file; any other's is the site's.
  const races = (file as Rec | null)?.race;
  const ownRaces = new Set(
    Array.isArray(races) ? races.map((r) => key(r as Rec)) : [],
  );
  const subraces = (file as Rec | null)?.subrace;
  if (
    Array.isArray(subraces) &&
    subraces.some(
      (s) =>
        s?.raceName &&
        !ownRaces.has(key({ name: s.raceName, source: s.raceSource })),
    )
  )
    add('race', {});
  // A creature's legendary group not in the file is the site's, as a
  // homebrew dragon using the official one's.
  const fileGroups = (file as Rec | null)?.legendaryGroup;
  const ownGroups = new Set(
    Array.isArray(fileGroups) ? fileGroups.map((g) => key(g as Rec)) : [],
  );
  const monsters = (file as Rec | null)?.monster;
  if (
    Array.isArray(monsters) &&
    monsters.some((m) => {
      const ref = (m as Rec | null)?.legendaryGroup as Rec | undefined;
      return !!ref?.name && !ownGroups.has(key(ref));
    })
  )
    add('legroup', {});
  // The official lore a creature's or vehicle's own copies or names.
  if (castSpells)
    for (const [prop, fluffProp] of [
      ['monster', 'monsterFluff'],
      ['vehicle', 'vehicleFluff'],
    ]) {
      const list = (p: string) => {
        const l = (file as Rec | null)?.[p];
        return Array.isArray(l) ? (l as Rec[]) : [];
      };
      const written = list(fluffProp);
      const ownLore = new Set(written.map((r) => key(r)));
      const cap = fluffProp[0].toUpperCase() + fluffProp.slice(1);
      for (const ref of [
        ...written.map((r) => r?._copy),
        ...list(prop).flatMap((r) => {
          const own = r?.fluff as Rec | undefined;
          return [own?.[`_${fluffProp}`], own?.[`_append${cap}`]];
        }),
      ] as (Rec | undefined)[]) {
        if (!ref?.name || ownLore.has(key(ref))) continue;
        if (INDEXED[fluffProp]) add(fluffProp, ref);
        else paths.add(FLUFF_FILES[fluffProp]);
      }
    }
  if (castSpells)
    for (const mon of ((file as Rec | null)?.monster as Rec[] | undefined) ??
      [])
      for (const m of JSON.stringify(mon?.spellcasting ?? []).matchAll(
        /\{@spell [^}|]+\|([^}|]+)/g,
      ))
        add('spell', { source: m[1] });
  // The spells an item casts and a feature grants, for their levels.
  if (castSpells)
    for (const source of grantedSpellSources(file)) add('spell', { source });
  if (
    castSpells &&
    (((file as Rec | null)?.monster as Rec[] | undefined) ?? []).some(
      (mon) => Array.isArray(mon?.gear) && mon.gear.length,
    )
  )
    add('item', {});
  // The official features a homebrew class lists, and what they do.
  if (castSpells) {
    const owners = featuresNotInFile(file);
    for (const { className } of owners) add('class', { name: className });
    if (owners.length && [...paths].some((p) => p.startsWith('class/class-')))
      paths.add('class/foundry.json');
  }
  // A weapon or armor whose numbers are only in the base item it names.
  if (
    castSpells &&
    (((file as Rec | null)?.item as Rec[] | undefined) ?? []).some(
      (it) => typeof it?.baseItem === 'string' && !it.dmg1 && it.ac == null,
    )
  )
    add('item', {});
  // A card the file doesn't define: the Foundry export writes its deck.
  if (castSpells) {
    const ownCards = new Set(
      (((file as Rec | null)?.card as Rec[] | undefined) ?? []).map(
        (c) =>
          `${String(c?.name).toLowerCase()}|${String(c?.source).toLowerCase()}`,
      ),
    );
    for (const m of JSON.stringify(file ?? null).matchAll(
      /\{@card ([^}|]+)(?:\|[^}|]*)?(?:\|([^}|]+))?/g,
    ))
      if (
        !ownCards.has(
          `${m[1].trim().toLowerCase()}|${(m[2] ?? 'DMG').trim().toLowerCase()}`,
        )
      ) {
        add('card', {});
        break;
      }
  }
  if (usesTemplates(file)) paths.add('bestiary/template.json');
  return [...paths];
}
