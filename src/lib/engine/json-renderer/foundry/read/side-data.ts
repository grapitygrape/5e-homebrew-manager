// Generated copy, edits will be replaced.
/**
 * src/foundry/read/side-data.ts — the Foundry side data a homebrew file
 * carries for a record.
 *
 * INTENT
 *   Homebrew files can hold Foundry data that 5etools fields can't say:
 *   top-level arrays named `foundrySpell`, `foundryClassFeature`,
 *   `foundryMonsterAction`… (the brew schema's `util-foundry.json`), each
 *   entry keyed to a record, and the same fields inline on a record
 *   (`foundrySystem`, `foundryActivities`, `foundryImg`…). Creators wrote
 *   them for the import tool; the exporter reads the same fields so their
 *   work carries over. This finds a record's side data; what it does to a
 *   document is `dnd5e/side-data.ts`'s.
 *
 * MATCHING (as the import tool matches)
 *   - Every key case-insensitively; a number (a feature's level) as a number.
 *   - By kind: name and source; a subclass adds its class
 *     (`className`, `classSource`); a class feature its class and `level`;
 *     a subclass feature also its subclass (`subclassShortName`,
 *     `subclassSource`); a creature's trait or action its creature
 *     vehicle or object (`monsterName`, `monsterSource`); a species trait its species
 *     (`raceName`, `raceSource`); a background feature its background.
 *   - Base items look in `foundryBaseitem`, then `foundryItem` (the import
 *     tool reads every item's from `foundryItem`).
 *   - Several matches (side data passed with the export, then the
 *     record's inline fields, then the file's arrays, then each
 *     dependency's): the first that has a field gives it; a later one's
 *     joins only when every earlier one holding that field asks with
 *     `_merge` (lists joined, objects merged, the earlier winning).
 *
 * SIDE DATA FROM OUTSIDE THE FILE
 *   The manager keeps a creator's accepted intake results in its own app
 *   data, not in the homebrew file (2026-12-15). They come in as
 *   extra objects shaped like a file's `foundry*` arrays and are looked in
 *   first, so they apply over the creator's own side data; matched the
 *   same way, and reported like the file's when they match nothing.
 *
 * REUSE NOTES
 *   - Pure. `find` remembers what matched, so the export can report side
 *     data that matched nothing (`unused`).
 */

type Raw = Record<string, unknown>;

/** One record's side data, in the brew schema's shape
 * (`foundrySideDataGenericObject` and its feature and actor kinds). */
export type SideData = Raw;

/** One entry of a top-level side-data array. */
export interface SideEntry {
  /** The array it's in: "foundryClassFeature". */
  key: string;
  /** 0 for the file itself, then its dependencies in order; below 0 for
   * side data passed with the export (the first -1). */
  file: number;
  entry: SideData;
}

export interface SideMatch {
  /** Everything that matched, combined. */
  data: SideData;
  /** The top-level entries that matched. */
  entries: SideEntry[];
  /** The record had side data of its own (`foundrySystem`…). */
  inline: boolean;
}

/** The side-data arrays for each record prop the exporter writes, first
 * looked in first. A creature's traits and actions go by their list. */
export const SIDE_KEYS: Readonly<Record<string, string[]>> = {
  spell: ['foundrySpell'],
  item: ['foundryItem'],
  baseitem: ['foundryBaseitem', 'foundryItem'],
  magicvariant: ['foundryMagicvariant'],
  monster: ['foundryMonster'],
  // No file has a `foundryVehicle` (the brew schema has no place for one: a
  // vehicle's own fields are on it). The manager's answers go by it. Its parts
  // go by a creature's lists.
  vehicle: ['foundryVehicle'],
  vehicleUpgrade: ['foundryVehicleUpgrade'],
  // Nor these three. An object's actions go by a creature's list too.
  trap: ['foundryTrap'],
  hazard: ['foundryHazard'],
  object: ['foundryObject'],
  trait: ['foundryMonsterTrait'],
  action: ['foundryMonsterAction'],
  bonus: ['foundryMonsterBonus'],
  reaction: ['foundryMonsterReaction'],
  legendary: ['foundryMonsterLegendary'],
  mythic: ['foundryMonsterMythic'],
  class: ['foundryClass'],
  subclass: ['foundrySubclass'],
  classFeature: ['foundryClassFeature'],
  subclassFeature: ['foundrySubclassFeature'],
  feat: ['foundryFeat'],
  optionalfeature: ['foundryOptionalfeature'],
  reward: ['foundryReward'],
  // Not in the brew schema: a character option, a bastion facility and a
  // cult's boon as the manager's own data names them.
  charoption: ['foundryCharoption'],
  facility: ['foundryFacility'],
  boon: ['foundryBoon'],
  race: ['foundryRace'],
  raceFeature: ['foundryRaceFeature'],
  // Not in the brew schema, but the import tool reads it.
  background: ['foundryBackground'],
  backgroundFeature: ['foundryBackgroundFeature'],
};

/** The creature lists whose entries become items on the actor. */
export const CREATURE_FEATURE_PROPS = [
  'trait',
  'action',
  'bonus',
  'reaction',
  'legendary',
  'mythic',
];

const CREATURE_KEYS = ['monsterSource', 'monsterName', 'source', 'name'];

/** The keys an entry is matched by, beyond name and source. */
const MATCH_KEYS: Readonly<Record<string, string[]>> = {
  subclass: ['classSource', 'className', 'source', 'name'],
  classFeature: ['classSource', 'className', 'level', 'source', 'name'],
  subclassFeature: [
    'classSource',
    'className',
    'subclassSource',
    'subclassShortName',
    'level',
    'source',
    'name',
  ],
  raceFeature: ['raceSource', 'raceName', 'source', 'name'],
  backgroundFeature: ['backgroundSource', 'backgroundName', 'source', 'name'],
  ...Object.fromEntries(CREATURE_FEATURE_PROPS.map((p) => [p, CREATURE_KEYS])),
};

/** The keys a record of `prop` is matched by. */
export const matchKeys = (prop: string): string[] =>
  MATCH_KEYS[prop] ?? ['source', 'name'];

/** A record's own side data fields and the field each stands for. */
const INLINE: Readonly<Record<string, string>> = {
  foundrySystem: 'system',
  foundryActivities: 'activities',
  foundryEffects: 'effects',
  foundryImg: 'img',
  foundryFlags: 'flags',
  foundryAdvancement: 'advancement',
  foundryIsIgnored: 'isIgnored',
  foundryAdvice: 'advice',
  foundryPrototypeToken: 'prototypeToken',
  foundryIdentifier: 'identifier',
  foundryType: 'type',
  foundryIgnoreSrdActivities: 'ignoreSrdActivities',
  foundryIgnoreSrdEffects: 'ignoreSrdEffects',
  _foundryMerge: '_merge',
};

/** A record's inline side data in an entry's shape, or undefined. */
export function inlineSideData(rec: Raw): SideData | undefined {
  const out: SideData = {};
  for (const [k, field] of Object.entries(INLINE))
    if (rec[k] != null) out[field] = rec[k];
  const fields = Object.keys(out).filter((k) => k !== '_merge');
  return fields.length ? out : undefined;
}

const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** `b` merged into `a`, `a` winning (the import tool's `mergeObject(b, a)`). */
function mergePreferFirst(a: Raw, b: Raw): Raw {
  const out: Raw = { ...b };
  for (const [k, v] of Object.entries(a))
    out[k] = isObject(v) && isObject(b[k]) ? mergePreferFirst(v, b[k]) : v;
  return out;
}

/** An activity's or effect's `foundryId` as the export writes it. */
const idOf = (v: unknown): string =>
  isObject(v) && typeof v.foundryId === 'string'
    ? v.foundryId.slice(0, 16).padEnd(16, 'x')
    : '';

/** Two lists of activities or effects joined: one in the later list that the
 * earlier one writes again (the same `foundryId`) is replaced, not doubled. */
function joinLists(have: unknown[], more: unknown[]): unknown[] {
  const ids = new Set(have.map(idOf).filter(Boolean));
  return [...have, ...more.filter((x) => !ids.has(idOf(x)))];
}

/**
 * Several matches as one, the first first: a field comes from the first
 * that has it; a later one's joins only when every earlier one holding it
 * asks with `_merge` (lists joined, objects merged, the earlier winning).
 */
export function combineSideData(list: SideData[]): SideData {
  if (!list.length) return {};
  const { _merge: _, ...first } = list[0];
  const out: SideData = { ...first };
  list.slice(1).forEach((found, i) => {
    for (const [prop, v] of Object.entries(found)) {
      if (prop === '_merge') continue;
      if (out[prop] === undefined) {
        out[prop] = v;
        continue;
      }
      const asked = list
        .slice(0, i + 1)
        .every(
          (prev) =>
            prev[prop] === undefined ||
            (prev._merge as Raw | undefined)?.[prop],
        );
      if (!asked) continue;
      const have = out[prop];
      if (Array.isArray(have) && Array.isArray(v))
        out[prop] = joinLists(have, v);
      else if (isObject(have) && isObject(v))
        out[prop] = mergePreferFirst(have, v);
      else if (have == null || typeof have !== 'object') out[prop] = v;
    }
  });
  // The fields every match holding them asks to merge: the writer adds
  // those to its own (the import tool's last source) instead of replacing.
  const merge: Raw = {};
  for (const prop of Object.keys(out))
    if (
      list.every(
        (s) => s[prop] === undefined || (s._merge as Raw | undefined)?.[prop],
      )
    )
      merge[prop] = true;
  if (Object.keys(merge).length) out._merge = merge;
  return out;
}

const lower = (v: unknown) => String(v ?? '').toLowerCase();

/** Whether an entry's keys agree with a record's, as the import tool compares them. */
function matches(keys: string[], rec: Raw, entry: Raw): boolean {
  return keys.every((k) =>
    typeof rec[k] === 'number' || typeof entry[k] === 'number'
      ? Number(rec[k]) === Number(entry[k])
      : lower(rec[k]) === lower(entry[k]),
  );
}

export interface SideDataIndex {
  /** Every top-level entry, the file's first. */
  entries: SideEntry[];
  /**
   * A record's side data: entries passed with the export, its inline
   * fields, then the file's entries keyed to it (or to one of `also`, the
   * other names it goes by). Undefined when it has none.
   */
  find(prop: string, rec: Raw, also?: Raw[]): SideMatch | undefined;
  /** As `find`, without counting the entries as used (a writer asking
   * ahead, as the item writer does for `type`). */
  peek(prop: string, rec: Raw, also?: Raw[]): SideMatch | undefined;
  /** Top-level entries of the file, or passed with the export, that no
   * `find` has matched yet. */
  unused(): SideEntry[];
  /** Side-data arrays of a kind the exporter doesn't write, with how many. */
  unsupported(): { key: string; count: number }[];
}

/** The side data in a file and the files loaded with it, and `extra`:
 * side data from outside the file, in the same shape, applied over it. */
export function readSideData(
  brew: unknown,
  dependencies: unknown[] = [],
  extra: unknown[] = [],
): SideDataIndex {
  const entries: SideEntry[] = [];
  const known = new Set(Object.values(SIDE_KEYS).flat());
  const other = new Map<string, number>();
  [...extra, brew, ...dependencies].forEach((f, i) => {
    const file = i - extra.length;
    if (!isObject(f)) return;
    for (const [key, list] of Object.entries(f)) {
      if (!/^foundry[A-Z]/.test(key) || !Array.isArray(list)) continue;
      if (!known.has(key)) {
        if (file <= 0) other.set(key, (other.get(key) ?? 0) + list.length);
        continue;
      }
      for (const entry of list)
        if (isObject(entry)) entries.push({ key, file, entry });
    }
  });
  // By array and lower-case name, for a quick first cut.
  const byName = new Map<string, SideEntry[]>();
  for (const e of entries) {
    const k = `${e.key}|${lower(e.entry.name)}`;
    byName.set(k, [...(byName.get(k) ?? []), e]);
  }
  const used = new Set<SideEntry>();
  const lookup = (
    prop: string,
    rec: Raw,
    also: Raw[],
    mark: boolean,
  ): SideMatch | undefined => {
    const keys = SIDE_KEYS[prop];
    if (!keys) return undefined;
    const inline = inlineSideData(rec);
    const found: SideEntry[] = [];
    for (const r of [rec, ...also])
      for (const key of keys)
        for (const e of byName.get(`${key}|${lower(r.name)}`) ?? [])
          if (!found.includes(e) && matches(matchKeys(prop), r, e.entry))
            found.push(e);
    found.sort((a, b) => a.file - b.file);
    if (!inline && !found.length) return undefined;
    if (mark) for (const e of found) used.add(e);
    // Side data passed with the export goes before the record's own.
    const outside = found.filter((e) => e.file < 0);
    const inFiles = found.filter((e) => e.file >= 0);
    const data = combineSideData([
      ...outside.map((e) => e.entry),
      ...(inline ? [inline] : []),
      ...inFiles.map((e) => e.entry),
    ]);
    return { data, entries: found, inline: !!inline };
  };
  return {
    entries,
    find: (prop, rec, also = []) => lookup(prop, rec, also, true),
    peek: (prop, rec, also = []) => lookup(prop, rec, also, false),
    unused: () => entries.filter((e) => e.file <= 0 && !used.has(e)),
    unsupported: () => [...other].map(([key, count]) => ({ key, count })),
  };
}
