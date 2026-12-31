// Generated copy, edits will be replaced.
/**
 * src/race/resolve.ts — raw race data into the records the races (species)
 * page and its links work from.
 *
 * As upstream's loader leaves them (js/utils.js DataUtil.race, js/render.js
 * Renderer.race.mergeSubraces):
 * 1. `_copy` applied, to races and to subraces (a subrace's `_copy` names
 *    its race too: `{name, source, raceName, raceSource}`);
 * 2. each `subrace` record attached to its race (`raceName`/`raceSource`);
 * 3. each race with subraces split into one record per subrace ("Elf
 *    (High)"), plus, on the page, the base race ("Elf", or "Dragonborn
 *    (Base)" when a subrace has no name) listing them;
 * 4. `__prop` set to "race", then any `_versions` added as records of
 *    their own, one record per name and source (src/core/page-records.ts).
 *
 * Homebrew (DataUtil.race.getPostProcessedPrereleaseBrewJson): a brew
 * subrace attaches to the site's race first, else the file's; the file's
 * races come first, with base races, then the site races its subraces
 * used, merged without base races.
 */
import { auditRecord, type Audit } from '../core/audit.ts';
import {
  copyFinder,
  deepCopy,
  keyedCopyFinder,
  resolveCopy,
  type CopyFinder,
  type Rec,
} from '../core/copy.ts';
import { addVersions, type PageRecord } from '../core/page-records.ts';
import { ascSortLower } from '../core/sort.ts';
import { ABILITY_ABVS } from '../core/ability.ts';
import { sourceAbv } from '../core/sources.ts';

export type ResolvedRace = PageRecord;

/** data/races.json, or any file with `race` or `subrace` arrays. */
export interface RaceFile {
  race?: Rec[];
  subrace?: Rec[];
  _meta?: Rec;
}

export interface RaceResolveOptions {
  /** Add a record for each base race (the page does; default true). */
  baseRaces?: boolean;
  /** Notes `_copy` bases kept missing and subraces with no race
   * (src/core/audit.ts). */
  audit?: Audit;
}

/** A subrace that can't be merged into its race, and why. */
export type OnUnmerged = (subrace: Rec, race: Rec, err: unknown) => void;

export interface BrewRaceOptions extends RaceResolveOptions {
  /** Told of each subrace of the file that can't be merged into its race,
   * which is then left out. Unset, the merge throws, as upstream's does. */
  onUnmerged?: OnUnmerged;
  /** The site's file (data/races.json): subraces may attach to its races,
   * and `_copy` bases are looked for there. */
  site?: RaceFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: RaceFile[];
}

/** UrlUtil.URL_TO_HASH_BUILDER["subrace"]'s key: "variant (human)|phb". */
const subraceKey = (r: Rec) =>
  `${r.name} (${r.raceName})|${r.source}`.toLowerCase();

const subraceFinder = (list: Rec[]) =>
  keyedCopyFinder<Rec>({ subrace: list }, subraceKey);

/** The site's races, in upstream's order. A `_copy` whose base is missing
 * throws, as upstream's site load does. */
export function resolveRaces(
  data: RaceFile,
  { baseRaces = true, audit }: RaceResolveOptions = {},
): ResolvedRace[] {
  const { races, subraces } = copied(data, undefined, 'throw', audit);
  attach(subraces, [races], audit);
  return finish(mergeSubraces(races, { baseRaces }), audit);
}

/** One homebrew file's races. */
export function resolveBrewRaces(
  brew: RaceFile,
  {
    baseRaces = true,
    site = {},
    dependencies = [],
    audit,
    onUnmerged,
  }: BrewRaceOptions = {},
): ResolvedRace[] {
  const siteFile = copied(site, undefined, 'throw', audit);
  // Upstream reads the site's raw races (without their subraces) for the
  // ones a brew subrace attaches to, and finds a brew `_copy` base among
  // the site's loaded races (merged, so a site subrace is never found).
  const siteRaces = siteFile.races.map(deepCopy);
  attach(siteFile.subraces, [siteFile.races]);
  const siteMerged = mergeSubraces(siteFile.races, { baseRaces: true });
  const { races, subraces } = copied(
    brew,
    [...dependencies, { race: siteMerged }],
    'keep',
    audit,
  );
  const used = attach(subraces, [siteRaces, races], audit, siteRaces);
  return finish(
    [
      ...mergeSubraces(races, { baseRaces, onUnmerged }),
      ...mergeSubraces(used, { baseRaces: false, onUnmerged }),
    ],
    audit,
  );
}

function copied(
  file: RaceFile,
  fallbacks: RaceFile[] | undefined,
  onMissing: 'throw' | 'keep',
  audit?: Audit,
) {
  const tag = (list: Rec[] | undefined, prop: string) =>
    (list ?? []).map((r) => ({ ...r, __prop: prop }));
  const races = tag(file.race, 'race');
  const subraces = tag(file.subrace, 'subrace');
  const ownRace = copyFinder<Rec>({ race: races });
  const ownSub = subraceFinder(subraces);
  const others = (fallbacks ?? []).map((f) => ({
    race: copyFinder<Rec>({ race: tag(f.race, 'race') }),
    sub: subraceFinder(tag(f.subrace, 'subrace')),
  }));
  const find: CopyFinder<Rec> = (n, s, p, m) => {
    const pick = (x: { race: CopyFinder<Rec>; sub: CopyFinder<Rec> }) =>
      p === 'subrace' ? x.sub(n, s, p, m) : x.race(n, s, p, m);
    for (const x of [{ race: ownRace, sub: ownSub }, ...others]) {
      const hit = pick(x);
      if (hit) return hit;
    }
    return undefined;
  };
  const resolve = (rec: Rec) =>
    deepCopy(resolveCopy(rec, find, { onMissing, audit }));
  return { races: races.map(resolve), subraces: subraces.map(resolve) };
}

/** Each subrace pushed onto the first race (of `lists`, in order) it names.
 * Returns the races of `track` that took one, in first-use order. */
function attach(
  subraces: Rec[],
  lists: Rec[][],
  audit?: Audit,
  track?: Rec[],
): Rec[] {
  const used: Rec[] = [];
  for (const sr of subraces) {
    const race = lists
      .map((l) =>
        l.find((r) => r.name === sr.raceName && r.source === sr.raceSource),
      )
      .find(Boolean);
    if (!race) {
      // Upstream shows an error toast and leaves the subrace out.
      audit?.note({
        kind: 'subrace-parent-missing',
        record: auditRecord(sr),
        where: 'raceName',
        detail: `${sr.raceName}|${sr.raceSource}`,
      });
      continue;
    }
    // Upstream pushes the subrace as written, raceName and all.
    ((race.subraces as Rec[] | undefined) ??= []).push(sr);
    if (track?.includes(race) && !used.includes(race)) used.push(race);
  }
  return used;
}

function finish(list: Rec[], audit?: Audit): ResolvedRace[] {
  for (const r of list) r.__prop = 'race';
  return addVersions(list as PageRecord[], { onMissing: 'keep', audit });
}

// --- Renderer.race.mergeSubraces ------------------------------------------------

/** Renderer.race.getSubraceName: "Elf (High)", "Human (Thornreach; Greywater)". */
export function subraceName(raceName: string, name?: string): string {
  if (!name) return raceName;
  const m = /^(.*?)(\(.*?\))$/i.exec(raceName || '');
  if (!m) return `${raceName} (${name})`;
  return `${m[1]}(${[m[2].slice(1, -1), name].join('; ')})`;
}

/** Renderer.race.mergeSubraces: one record per subrace, plus (with
 * `baseRaces`) one per base race. The inputs are not changed. With
 * `onUnmerged`, a race left without subraces is one that has none. */
export function mergeSubraces(
  races: Rec[],
  {
    baseRaces = false,
    onUnmerged,
  }: { baseRaces?: boolean; onUnmerged?: OnUnmerged } = {},
): Rec[] {
  const out: Rec[] = [];
  for (let race of races) {
    race = deepCopy(race);
    if (typeof race.size === 'string') race.size = [race.size];
    if (
      race.lineage &&
      race.lineage !== true &&
      (race.edition === 'classic' || race.edition == null)
    )
      lineageDefaults(race);

    let subs = race.subraces as Rec[] | undefined;
    if (subs && !subs.length) delete race.subraces;
    subs = race.subraces as Rec[] | undefined;
    if (subs) {
      for (const sr of subs) {
        sr.source = sr.source || race.source;
        sr._isSubRace = true;
      }
      subs.sort(
        (a, b) =>
          ascSortLower(String(a.name || '_'), String(b.name || '_')) ||
          ascSortLower(
            sourceAbv(String(a.source)),
            sourceAbv(String(b.source)),
          ),
      );
    }
    if (!subs) {
      out.push(race);
      continue;
    }
    const kept: Rec[] = [];
    const merged: Rec[] = [];
    for (const sr of subs) {
      try {
        merged.push(mergedSubrace(race, sr));
        kept.push(sr);
      } catch (err) {
        if (!onUnmerged) throw err;
        onUnmerged(sr, race, err);
      }
    }
    if (baseRaces && kept.length) out.push(baseRace(race, kept));
    else if (baseRaces) {
      delete race.subraces;
      out.push(race);
    }
    out.push(...merged);
  }
  return out;
}

/** Legacy lineages (VRGR, UA1): a default ability choice, and Common plus
 * one language when none are given. */
function lineageDefaults(race: Rec) {
  const weighted = (weights: number[]) => ({
    choose: { weighted: { from: [...ABILITY_ABVS], weights } },
  });
  if (race.lineage === 'VRGR')
    race.ability ??= [weighted([2, 1]), weighted([1, 1, 1])];
  else if (race.lineage === 'UA1') race.ability ??= [weighted([2, 1])];
  if (!race.languageProficiencies) {
    ((race.entries as unknown[] | undefined) ??= []).push({
      type: 'entries',
      name: 'Languages',
      entries: [
        'You can speak, read, and write Common and one other language that you and your DM agree is appropriate for your character.',
      ],
    });
    race.languageProficiencies = [{ common: true, anyStandard: 1 }];
  }
}

/** The base race: its own record, whose page lists the subraces then its
 * traits (Renderer.race._mutBaseRaceEntries). */
function baseRace(race: Rec, subs: Rec[]): Rec {
  const base = deepCopy(race);
  base._isBaseRace = true;
  if (subs.some((sr) => !sr.name)) {
    base._rawName = base.name;
    base.name = `${base.name} (Base)`;
  }
  const count = (n: unknown) =>
    subs.filter(
      (sr) =>
        String(sr.name || '_').toLowerCase() === String(n || '_').toLowerCase(),
    ).length;
  const items = subs.map((sr) => {
    const id = subraceName(String(race.name), sr.name as string | undefined);
    // Upstream's display text wraps the source in a <span title="Full
    // source name">; ours is the abbreviation alone (same words).
    return `{@race ${id}|${sr.source}${count(sr.name) > 1 ? `|${id} (${sourceAbv(String(sr.source))})` : ''}}`;
  });
  base._baseRaceEntries = [
    {
      type: 'section',
      entries: [
        'This race has multiple subraces, as listed below:',
        { type: 'list', items },
      ],
    },
    ...(base.entries
      ? [
          {
            type: 'section',
            entries: [
              {
                type: 'entries',
                entries: [
                  {
                    type: 'entries',
                    name: 'Traits',
                    entries: deepCopy(base.entries),
                  },
                ],
              },
            ],
          },
        ]
      : []),
  ];
  base._subraces = subs.map((sr) => ({
    name: subraceName(String(race.name), sr.name as string | undefined),
    source: sr.source,
  }));
  delete base.subraces;
  return base;
}

const BASE_ONLY = [
  'subraces',
  'srd',
  'srd52',
  'basicRules',
  'basicRules2024',
  '_versions',
  'hasFluff',
  'hasFluffImages',
  'reprintedAs',
];

/** Renderer.race._getMergedSubrace: the race with one subrace laid over it. */
function mergedSubrace(race: Rec, subrace: Rec): Rec {
  const cpy = deepCopy(race);
  const sr = deepCopy(subrace);
  Object.assign(cpy, {
    _baseName: cpy.name,
    _baseSource: cpy.source,
    _baseSrd: cpy.srd,
    _baseSrd52: cpy.srd52,
    _baseBasicRules: cpy.basicRules,
    _baseFreeRules2024: cpy.basicRules2024,
  });
  for (const k of BASE_ONLY) delete cpy[k];
  delete sr.__prop;
  const overwrite = (sr.overwrite as Rec | undefined) ?? {};

  if (sr.name) {
    cpy._subraceName = sr.name;
    cpy.name = subraceName(String(cpy.name), String(sr.name));
    delete sr.name;
  }
  if (sr.ability) {
    const ab = sr.ability as Rec[];
    if (overwrite.ability || !cpy.ability) cpy.ability = ab.map(() => ({}));
    const own = cpy.ability as Rec[];
    if (own.length !== ab.length)
      throw new Error(
        `"race" and "subrace" ability array lengths did not match!`,
      );
    ab.forEach((obj, i) => Object.assign(own[i], obj));
    delete sr.ability;
  }
  if (sr.entries) {
    const own = cpy.entries as Rec[];
    for (const ent of sr.entries as Rec[]) {
      const name = (ent?.data as Rec | undefined)?.overwrite as
        string | undefined;
      const at = name
        ? own.findIndex(
            (e) =>
              String(e?.name ?? '')
                .toLowerCase()
                .trim() === name.toLowerCase().trim(),
          )
        : -1;
      if (at >= 0) own[at] = ent;
      else own.push(ent);
    }
    delete sr.entries;
  }
  for (const k of ['traitTags', 'languageProficiencies']) {
    if (!sr[k]) continue;
    cpy[k] = overwrite[k]
      ? sr[k]
      : [...((cpy[k] as unknown[] | undefined) ?? []), ...(sr[k] as unknown[])];
    delete sr[k];
  }
  if (sr.skillProficiencies) {
    const mine = sr.skillProficiencies as Rec[];
    if (!cpy.skillProficiencies || overwrite.skillProficiencies)
      cpy.skillProficiencies = mine;
    else {
      const own = cpy.skillProficiencies as Rec[];
      if (!mine.length || !own.length) throw new Error('No items!');
      if (mine.length > 1 || own.length > 1)
        throw new Error('Merging "subrace" does not handle choices!');
      Object.assign(own[0], mine[0]);
    }
    delete sr.skillProficiencies;
  }
  Object.assign(cpy, sr);
  for (const [k, v] of Object.entries(cpy)) if (v == null) delete cpy[k];
  return cpy;
}
