/**
 * engine/intake/families.ts — a brew's records, grouped the way the intake
 * pass asks a model about them (docs/intake/PROMPTS.md section 4).
 *
 * INTENT
 *   A **family** is what one call can see at once: a class with its
 *   features, one subclass with its features, a species with its traits and
 *   lineages, one creature with its traits and actions, one background with
 *   its feature. Spells, items, feats and optional features are families of
 *   one record each that the planner batches (`batchable`). A vehicle is a
 *   family as a creature is, its stations and weapons among its parts, and a
 *   vehicle upgrade one of a single record. A trap or hazard is one record; an
 *   object also has its actions, by a creature's lists.
 *
 *   Each **record** is named as the exporter matches side data to it
 *   (`IntakeRecordKey`, `recordKeyId`), carries the side-data array it would
 *   be written to, its hash (`recordHash` of the record as the creator wrote
 *   it, so a `_copy` hashes as written), and the text the prompt shows (the
 *   resolved record, so a copy shows what it copies).
 *
 *   A subrace is a species of its own in Foundry, so it's a family too, of its
 *   own record and its own traits. Its race's traits stay with the race's
 *   family, and are only shown to read with it (`base`): an answer about one
 *   reaches every subrace, whose copy of it the exporter keys to the race.
 *
 * REUSE NOTES
 *   - Pure. The caller resolves the file (`resolveFile`, with its site files)
 *     and passes the resolved records in; nothing here reads files.
 *   - The class and subclass records themselves are context, not records the
 *     gate sends (their advancements are the exporter's work), except a class
 *     whose multiclassing is only prose (ADVANCEMENT-CLASSES.md section 3).
 */
import { isObj, type Obj } from '../../util.ts';
import { subraceName } from '../json-renderer/race/resolve.ts';
import { objectParts, readObject } from '../json-renderer/foundry/read/object.ts';
import { readVehicle, vehicleParts } from '../json-renderer/foundry/read/vehicle.ts';
import {
  recordHash,
  recordKeyId,
  valueHash,
  type IntakeRecordKey,
} from './state.ts';

/** Which prompt template a family uses. */
export type IntakeKind =
  | 'spell'
  | 'item'
  | 'creature'
  | 'vehicle'
  | 'feature'
  | 'species'
  | 'background'
  | 'feat'
  | 'reward'
  | 'charoption'
  | 'facility'
  | 'trap';

export interface IntakeRecord {
  /** The record whose document holds this one's text: a feature another one
   * names among its entries has no document of its own (run.ts `foldParts`). */
  within?: string;
  /** A species' trait whose text is in the species' own (run.ts `foldTraits`). */
  folded?: true;
  /** The record that is asked about in its place: the same text in the same document, or a copy's that adds nothing (run.ts `shareTexts`). */
  sharedWith?: string;
  /** An own record's hash of the text it has beside its parts (`ownTextHash`). */
  ownText?: string;
  id: string;
  key: IntakeRecordKey;
  hash: string;
  /** The side-data array an accepted change is written to. */
  sideKey: string;
  /** What the prompt shows as the record's text (trimmed, resolved). */
  text: Obj;
  /** The family's own record (a class, a subclass, a species, a creature):
   * sent as context, and as a record only when the gate says so. */
  parent?: boolean;
  /** The record's own Foundry fields (`foundrySystem`…), as written. */
  inline?: Obj;
}

export interface IntakeFamily {
  id: string;
  kind: IntakeKind;
  /** "Apothecary (class)", "Spells". */
  label: string;
  records: IntakeRecord[];
  /** Independent records the planner may put in one call with others of the kind. */
  batchable: boolean;
  /** A subrace's: the race it belongs to, to read with it. Its `entries` are those the subrace keeps. */
  base?: Obj;
  /** A species' or background's that is a copy: the id of the family it copies, '' for one from elsewhere. */
  copied?: string;
  /** What the prompt's CONTEXT is built from. */
  meta: {
    className?: string;
    classSource?: string;
    subclassShortName?: string;
    subclassSource?: string;
    raceName?: string;
    monsterName?: string;
    monsterSource?: string;
  };
}

/** Side-data arrays by record prop (the exporter's `SIDE_KEYS`, first array). */
export const SIDE_ARRAY: Readonly<Record<string, string>> = {
  spell: 'foundrySpell',
  item: 'foundryItem',
  baseitem: 'foundryBaseitem',
  magicvariant: 'foundryMagicvariant',
  monster: 'foundryMonster',
  trait: 'foundryMonsterTrait',
  action: 'foundryMonsterAction',
  bonus: 'foundryMonsterBonus',
  reaction: 'foundryMonsterReaction',
  legendary: 'foundryMonsterLegendary',
  mythic: 'foundryMonsterMythic',
  // Only in the overlay: the brew schema has no such array, and no file gets it.
  // A vehicle's parts go by a creature's.
  vehicle: 'foundryVehicle',
  vehicleUpgrade: 'foundryVehicleUpgrade',
  trap: 'foundryTrap',
  hazard: 'foundryHazard',
  object: 'foundryObject',
  class: 'foundryClass',
  subclass: 'foundrySubclass',
  classFeature: 'foundryClassFeature',
  subclassFeature: 'foundrySubclassFeature',
  feat: 'foundryFeat',
  optionalfeature: 'foundryOptionalfeature',
  reward: 'foundryReward',
  // Only in the overlay, as a cult boon's and a vehicle's.
  charoption: 'foundryCharoption',
  facility: 'foundryFacility',
  // Only in the overlay, as a vehicle's.
  boon: 'foundryBoon',
  // A subrace's document is a species'. (Before `race`, which the array is named for.)
  subrace: 'foundryRace',
  race: 'foundryRace',
  raceFeature: 'foundryRaceFeature',
  background: 'foundryBackground',
  backgroundFeature: 'foundryBackgroundFeature',
};

/** A creature's lists whose entries become items on its actor. */
export const CREATURE_PARTS = [
  'trait',
  'action',
  'bonus',
  'reaction',
  'legendary',
  'mythic',
] as const;

/** The own records whose answers are made from the text of the family's parts too, not only from their own. */
export const READS_PARTS: ReadonlySet<string> = new Set(['race', 'subrace', 'background', 'class', 'subclass']);

/** Keys that are noise in a prompt: page numbers, reprint links, class
 * lists, fluff flags, the record's own Foundry fields (shown apart). */
const NOISE = new Set([
  'page',
  'otherSources',
  'additionalSources',
  'reprintedAs',
  'srd',
  'srd52',
  'basicRules',
  'basicRules2024',
  'hasFluff',
  'hasFluffImages',
  'fluff',
  'classes',
  'subschools',
  'tokenHref',
  'tokenCustom',
  'tokenCredit',
  'soundClip',
  'altArt',
  'isNpc',
  'familiar',
  'languageTags',
  'senseTags',
  'traitTags',
  'actionTags',
  'damageTags',
  'damageTagsSpell',
  'miscTags',
  'spellcastingTags',
  'conditionInflictSpell',
  'savingThrowForcedSpell',
  'attachedItems',
  '_versions',
  '_copy',
  '_isInherited',
  '__prop',
]);

/** A record as the prompt shows it: the noise and its Foundry fields left out. */
export function promptText(rec: Obj): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(rec))
    if (!NOISE.has(k) && !k.startsWith('foundry') && k !== '_foundryMerge')
      out[k] = v;
  return out;
}

/** Where an own record's `ownText` stands among the parts its answer was made from (state.ts `parts`). */
export const OWN_TEXT = 'own text';

/**
 * The hash of an own record's text no other record has: a background's lines
 * beside its feature, a species' beside its traits. Its other fields are left
 * out: the exporter reads those itself.
 */
export function ownTextHash(prop: string, rec: Obj): string {
  const isPart = (e: unknown, top: boolean) =>
    isObj(e) && typeof e.name === 'string' && (prop === 'race' || prop === 'subrace' ? top && !!e.name : prop === 'background' && /^Feature:/i.test(e.name));
  const left = (v: unknown, top = false): unknown =>
    Array.isArray(v)
      ? v.filter((e) => !isPart(e, top)).map((e) => left(e))
      : isObj(v)
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, left(x)]))
        : v;
  const texts = (o: Obj): unknown[] =>
    Object.entries(promptText(o))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .flatMap(([k, v]) => (k === 'entries' ? [left(v, true)] : isObj(v) ? texts(v) : []));
  return valueHash(texts(rec));
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const lower = (v: unknown) => String(v ?? '').toLowerCase();
const list = (brew: Obj, prop: string): Obj[] =>
  Array.isArray(brew[prop]) ? (brew[prop] as unknown[]).filter(isObj) : [];

/** The resolved records, by prop: what `resolveFile(brew).records(prop)` gives. */
export type ResolvedRecords = (prop: string) => Obj[];

function makeRecord(
  key: IntakeRecordKey,
  raw: Obj,
  shown: Obj,
  extra: Partial<IntakeRecord> = {},
): IntakeRecord {
  const inline: Obj = {};
  const own = extra.parent && READS_PARTS.has(key.prop);
  for (const [k, v] of Object.entries(raw))
    if (k.startsWith('foundry') || k === '_foundryMerge') inline[k] = v;
  return {
    id: recordKeyId(key),
    key,
    hash: recordHash(raw),
    sideKey: SIDE_ARRAY[key.prop] ?? '',
    text: promptText(shown),
    ...(own ? { ownText: ownTextHash(key.prop, raw) } : {}),
    ...(Object.keys(inline).length ? { inline } : {}),
    ...extra,
  };
}

/** The resolved copy of a brew record (same name and source), else itself. */
function resolvedOf(resolved: ResolvedRecords | undefined, prop: string, rec: Obj): Obj {
  if (!resolved) return rec;
  return (
    resolved(prop).find(
      (r) => lower(r.name) === lower(rec.name) && lower(sourceOf(r)) === lower(sourceOf(rec)),
    ) ?? rec
  );
}

/** A record's source; a magic variant's is in its `inherits`, with the rest
 * of what the items made from it get. */
export const sourceOf = (rec: Obj): string =>
  str(rec.source) || (isObj(rec.inherits) ? str(rec.inherits.source) : '');

/**
 * A part of the file as the prompt shows it: with the tables its text shows by
 * name in the text (`showTables`, which keeps everything else in its place).
 */
type Shown = (rec: Obj) => Obj;

function shownIn(brew: Obj, shown: Obj): Shown {
  const by = new Map<Obj, Obj>();
  for (const prop of ['race', 'subrace', 'background', 'classFeature', 'subclassFeature'])
    list(brew, prop).forEach((r, i) => by.set(r, list(shown, prop)[i] ?? r));
  return (rec) => by.get(rec) ?? rec;
}

/** A copy with what it copies in it, without the fields the resolver keeps for itself; undefined for a record that copies nothing, or something that can't be found. */
function copyOf(brew: Obj, resolved: ResolvedRecords | undefined, prop: string, rec: Obj): Obj | undefined {
  if (!rec._copy || !resolved) return undefined;
  // Of two with one name and source there's no telling which was resolved.
  if (list(brew, prop).some((r) => r !== rec && lower(r.name) === lower(rec.name) && lower(r.source) === lower(rec.source))) return undefined;
  // A race with subraces goes by "… (Base)" when one of them has no name.
  const named = (r: Obj) => (r._rawName && r.name === `${str(r._rawName)} (Base)` ? r._rawName : r.name);
  const found = resolved(prop).find((r) => lower(named(r)) === lower(rec.name) && lower(r.source) === lower(rec.source));
  if (!found || found._copy) return undefined;
  return { ...Object.fromEntries(Object.entries(found).filter(([k]) => !k.startsWith('_'))), name: rec.name };
}

/** The family a copy's original is in, when the file has it. */
const originalId = (kind: IntakeKind, brew: Obj, prop: string, rec: Obj): string => {
  const from = isObj(rec._copy) ? rec._copy : {};
  const own = list(brew, prop).some((r) => lower(r.name) === lower(from.name) && lower(r.source) === lower(from.source));
  return own ? `${kind}:${lower(from.name)}|${lower(from.source)}` : '';
};

/** A trait or feature with a table shown in it: other rows are an edit to it, too. */
function makePart(key: IntakeRecordKey, raw: Obj, shown: Obj): IntakeRecord {
  const r = makeRecord(key, raw, shown);
  return shown === raw ? r : { ...r, hash: valueHash([r.hash, recordHash(shown)]) };
}

/** One record per family, for the kinds the planner batches. */
function single(
  brew: Obj,
  props: string[],
  kind: IntakeKind,
  label: string,
  resolved?: ResolvedRecords,
): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  for (const prop of props)
    for (const rec of list(brew, prop)) {
      const key: IntakeRecordKey = { prop, name: str(rec.name), source: sourceOf(rec) };
      if (!key.name) continue;
      const r = makeRecord(key, rec, resolvedOf(resolved, prop, rec));
      out.push({
        id: `${kind}:${r.id}`,
        kind,
        label: `${key.name} (${label})`,
        records: [r],
        batchable: true,
        meta: {},
      });
    }
  return out;
}

function classFamilies(brew: Obj, shown: Shown): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  const features = list(brew, 'classFeature');
  for (const cls of list(brew, 'class')) {
    const name = str(cls.name);
    const source = str(cls.source);
    const records: IntakeRecord[] = [
      makeRecord({ prop: 'class', name, source }, cls, cls, { parent: true }),
    ];
    for (const f of features) {
      if (lower(f.className) !== lower(name) || lower(f.classSource) !== lower(source)) continue;
      records.push(
        makePart(
          {
            prop: 'classFeature',
            name: str(f.name),
            source: str(f.source),
            className: name,
            classSource: source,
            level: Number(f.level),
          },
          f,
          shown(f),
        ),
      );
    }
    out.push({
      id: `class:${lower(name)}|${lower(source)}`,
      kind: 'feature',
      label: `${name} (class)`,
      records,
      batchable: false,
      meta: { className: name, classSource: source },
    });
  }
  // Features of a class the file doesn't have (a subclass for a site class
  // re-listing class features) stay out: the class is the site's.
  const subFeatures = list(brew, 'subclassFeature');
  for (const sc of list(brew, 'subclass')) {
    const meta = {
      className: str(sc.className),
      classSource: str(sc.classSource),
      subclassShortName: str(sc.shortName),
      subclassSource: str(sc.source),
    };
    const records: IntakeRecord[] = [
      makeRecord(
        {
          prop: 'subclass',
          name: str(sc.name),
          source: meta.subclassSource,
          className: meta.className,
          classSource: meta.classSource,
        },
        sc,
        { ...sc, subclassFeatures: undefined },
        { parent: true },
      ),
    ];
    for (const f of subFeatures) {
      if (
        lower(f.className) !== lower(meta.className) ||
        lower(f.classSource) !== lower(meta.classSource) ||
        lower(f.subclassShortName) !== lower(meta.subclassShortName) ||
        lower(f.subclassSource) !== lower(meta.subclassSource)
      )
        continue;
      records.push(
        makePart(
          {
            prop: 'subclassFeature',
            name: str(f.name),
            source: str(f.source),
            className: meta.className,
            classSource: meta.classSource,
            subclassShortName: meta.subclassShortName,
            subclassSource: meta.subclassSource,
            level: Number(f.level),
          },
          f,
          shown(f),
        ),
      );
    }
    out.push({
      id: `subclass:${lower(meta.className)}|${lower(meta.subclassShortName)}|${lower(meta.subclassSource)}`,
      kind: 'feature',
      label: `${str(sc.name)} (${meta.className} subclass)`,
      records,
      batchable: false,
      meta,
    });
  }
  return out;
}

const entriesOf = (r: Obj): unknown[] => (Array.isArray(r.entries) ? r.entries : []);
/** An entry that is a trait: told by the text as shown, as a table there by its name is none. */
const isTrait = (e: unknown): e is Obj => isObj(e) && typeof e.name === 'string' && !!e.name;

/** The records of a species' (or subrace's) named trait entries, and its lineages (`_versions`). `full`: `raw` as shown. */
function traitRecords(raceName: string, source: string, raw: Obj, full: Obj): IntakeRecord[] {
  const trait = (n: string): IntakeRecordKey => ({ prop: 'raceFeature', name: n, source, raceName, raceSource: source });
  const versionsOf = (r: Obj): unknown[] => (Array.isArray(r._versions) ? r._versions : []);
  const records: IntakeRecord[] = [];
  entriesOf(raw).forEach((e, i) => {
    const text = entriesOf(full)[i];
    if (isObj(e) && isTrait(text)) records.push(makePart(trait(str(e.name)), e, text));
  });
  for (const [i, v] of versionsOf(raw).entries()) {
    if (!isObj(v) || typeof v.name !== 'string') continue;
    // "Elf; Drow Lineage" → the lineage document is named "Drow".
    const lineage = v.name.split('; ')[1]?.replace(/\s+Lineage$/i, '') ?? v.name;
    const text = versionsOf(full)[i] as Obj;
    const r = makePart(trait(lineage), v, text);
    records.push({ ...r, text: { name: lineage, ...promptText(text) } });
  }
  return records;
}

/** A species with its traits, which are records of their own, only named. */
const traitsNamed = (full: Obj): Obj => ({
  ...full,
  entries: entriesOf(full).map((e) => (isTrait(e) ? `(trait: ${str(e.name)}, below)` : e)),
});

function speciesFamilies(brew: Obj, shownOf: Shown, resolved?: ResolvedRecords): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  for (const race of list(brew, 'race')) {
    const name = str(race.name);
    const source = str(race.source);
    const copy = copyOf(brew, resolved, 'race', race);
    const full = copy ?? shownOf(race);
    out.push({
      id: `species:${lower(name)}|${lower(source)}`,
      kind: 'species',
      label: `${name} (species)`,
      records: [
        makeRecord({ prop: 'race', name, source }, race, traitsNamed(full), { parent: true, ...(copy && { ownText: ownTextHash('race', copy) }) }),
        // What a copy's traits say is as resolved: an edit to what it copies is one to them.
        ...traitRecords(name, source, copy ? { ...copy, _versions: race._versions } : race, copy ? { ...copy, _versions: shownOf(race)._versions } : full),
      ],
      batchable: false,
      ...(copy && { copied: originalId('species', brew, 'race', race) }),
      meta: { raceName: name },
    });
  }
  return out;
}

/**
 * A family per subrace, of what it adds to its race: "Elf (Sun)". A trait it
 * has word for word from its race is the race's. One whose race can't be found
 * has none, as it has no document.
 */
function subraceFamilies(brew: Obj, shownOf: Shown, resolved?: ResolvedRecords): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  const races = resolved?.('race') ?? [];
  const is = (r: Obj, name: unknown, source: unknown) => lower(r.name) === lower(name) && lower(r.source) === lower(source);
  for (const sub of list(brew, 'subrace')) {
    const raceName = str(sub.raceName);
    const raceSource = str(sub.raceSource);
    if (!raceName) continue;
    const name = str(sub.name);
    const source = str(sub.source) || raceSource;
    const species = subraceName(raceName, name);
    const merged = races.find((r) => r._baseName !== undefined && is(r, species, source));
    if (resolved && !merged) continue;
    const race = list(brew, 'race').find((r) => is(r, raceName, raceSource));
    const inFile = race && (copyOf(brew, resolved, 'race', race) ?? shownOf(race));
    const from = isObj(sub._copy) ? sub._copy : undefined;
    const copied = from && list(brew, 'subrace').find((s) => is(s, from.name, from.source) && lower(s.raceName) === lower(from.raceName ?? raceName));

    // The race's traits as the subrace has them: all it has, but its own.
    const left = entriesOf(merged ?? inFile ?? {}).map((e) => ({ e, id: valueHash(e) }));
    const has = (e: unknown, all: { id: string }[]) => all.some((x) => x.id === valueHash(e));
    let raw = sub;
    let full = shownOf(sub);
    if (from) {
      // What a copy adds isn't in it as written.
      const races = entriesOf(inFile ?? {}).map((e) => ({ id: valueHash(e) }));
      raw = full = { ...copied, _versions: undefined, ...sub, entries: left.filter(({ e }) => !has(e, races)).map(({ e }) => e) };
    }
    for (const e of merged ? entriesOf(full) : []) {
      const at = left.findLastIndex((x) => x.id === valueHash(e));
      if (at >= 0) left.splice(at, 1);
    }
    const own = entriesOf(full).map((e) => !has(e, left));
    const mine = (r: Obj): Obj => (own.every(Boolean) ? r : { ...r, entries: entriesOf(r).filter((_, i) => own[i]) });

    const key: IntakeRecordKey = { prop: 'subrace', name, source: str(sub.source), raceName, raceSource };
    out.push({
      id: `species:${lower(species)}|${lower(source)}`,
      kind: 'species',
      label: `${species} (species)`,
      records: [
        makeRecord(key, sub, traitsNamed(mine(full)), { parent: true, ...(from && { ownText: ownTextHash('subrace', full) }) }),
        ...traitRecords(species, source, mine(raw), mine(full)),
      ],
      batchable: false,
      base: { ...promptText(inFile ?? { name: raceName, source: raceSource }), entries: left.map(({ e }) => e) },
      meta: { raceName: species },
    });
  }
  return out;
}

/** A background, and its "Feature: …" entry as the exporter writes it. */
function backgroundFamilies(brew: Obj, shownOf: Shown, resolved?: ResolvedRecords): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  for (const bg of list(brew, 'background')) {
    const name = str(bg.name);
    const source = str(bg.source);
    const copy = copyOf(brew, resolved, 'background', bg);
    const full = copy ?? shownOf(bg);
    // The background's own record goes along with its feature (gate.ts);
    // its text holds the feature's, so on its own it would always look bare.
    const records: IntakeRecord[] = [
      makeRecord({ prop: 'background', name, source }, bg, full, { parent: true, ...(copy && { ownText: ownTextHash('background', copy) }) }),
    ];
    /** `shown`: the same place with its tables shown. */
    const walk = (v: unknown, shown: unknown): void => {
      if (Array.isArray(v)) return v.forEach((x, i) => walk(x, (shown as unknown[])[i]));
      if (!isObj(v) || !isObj(shown)) return;
      if (typeof v.name === 'string' && /^Feature:/i.test(v.name)) {
        records.push(
          makePart(
            {
              // The exporter names the feature without "Feature: ".
              prop: 'backgroundFeature',
              name: v.name.replace(/^Feature:\s*/i, ''),
              source,
              backgroundName: name,
              backgroundSource: source,
            },
            v,
            shown,
          ),
        );
        return;
      }
      walk(v.entries, shown.entries);
    };
    walk((copy ?? bg).entries, full.entries);
    out.push({
      id: `background:${lower(name)}|${lower(source)}`,
      kind: 'background',
      label: `${name} (background)`,
      records,
      batchable: true,
      ...(copy && { copied: originalId('background', brew, 'background', bg) }),
      meta: {},
    });
  }
  return out;
}

/** One family per creature: its traits and actions are the records. */
function creatureFamilies(brew: Obj, resolved?: ResolvedRecords): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  for (const raw of list(brew, 'monster')) {
    const mon = resolvedOf(resolved, 'monster', raw);
    const name = str(raw.name);
    const source = str(raw.source);
    if (!name) continue;
    const records: IntakeRecord[] = [
      makeRecord({ prop: 'monster', name, source }, raw, summaryOf(mon), {
        parent: true,
      }),
    ];
    for (const part of CREATURE_PARTS)
      for (const e of Array.isArray(mon[part]) ? (mon[part] as unknown[]) : []) {
        if (!isObj(e) || typeof e.name !== 'string' || !e.name) continue;
        const key: IntakeRecordKey = {
          prop: part,
          name: e.name,
          source,
          monsterName: name,
          monsterSource: source,
        };
        // A copy's parts hash with the creature as written, so an edit to
        // the copy's `_mod` reads as an edit to every part.
        const r = makeRecord(key, e, e);
        if (raw._copy) r.hash = valueHash([r.hash, recordHash(raw)]);
        records.push(r);
      }
    out.push({
      id: `creature:${lower(name)}|${lower(source)}`,
      kind: 'creature',
      label: `${name} (creature)`,
      records,
      batchable: false,
      meta: { monsterName: name, monsterSource: source },
    });
  }
  return out;
}

/** A vehicle's fields that hold its parts, or text its own record shows as `entries`. */
const VEHICLE_PARTS = new Set(['trait', 'action', 'bonus', 'reaction', 'legendary', 'control', 'movement', 'weapon', 'station', 'actionStation', 'other', 'entries', 'fluff']);

/**
 * One family per vehicle. Its parts are the records, as the exporter tells them
 * apart: what is mounted on it with its own numbers beside its text. What the
 * text says beside them is its own record's.
 */
function vehicleFamilies(brew: Obj, resolved?: ResolvedRecords): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  for (const raw of list(brew, 'vehicle')) {
    const veh = resolvedOf(resolved, 'vehicle', raw);
    const name = str(raw.name);
    const source = str(raw.source);
    if (!name) continue;
    const own: Obj = { ...Object.fromEntries(Object.entries(veh).filter(([k]) => !VEHICLE_PARTS.has(k))), entries: readVehicle(veh as never).text };
    const records = [makeRecord({ prop: 'vehicle', name, source }, raw, own, { parent: true })];
    for (const { prop, entry, mounted } of vehicleParts(veh as never)) {
      if (!entry.name) continue;
      const has = Object.entries(mounted ?? {}).filter(([k, v]) => v != null && !(k === 'count' && v === 1));
      const text: Obj = { ...entry, ...(mounted ? { mounted: Object.fromEntries(has) } : {}) };
      const r = makeRecord({ prop, name: entry.name, source, monsterName: name, monsterSource: source }, text, text);
      if (raw._copy) r.hash = valueHash([r.hash, recordHash(raw)]);
      records.push(r);
    }
    out.push({
      id: `vehicle:${lower(name)}|${lower(source)}`,
      kind: 'vehicle',
      label: `${name} (vehicle)`,
      records,
      batchable: false,
      meta: { monsterName: name, monsterSource: source },
    });
  }
  return out;
}

/**
 * One family per object: its own record, which is its text, and its actions.
 * One with no text has nothing to ask about on its own record, so that is the
 * family's `parent`, as a creature's is.
 */
function objectFamilies(brew: Obj, resolved?: ResolvedRecords): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  for (const raw of list(brew, 'object')) {
    const full = resolvedOf(resolved, 'object', raw);
    const name = str(raw.name);
    const source = str(raw.source);
    if (!name) continue;
    const { text } = readObject(full as never);
    const parts = objectParts(full as never);
    const own: Obj = { ...Object.fromEntries(Object.entries(full).filter(([k]) => k !== 'actionEntries')), ...(text.length && { entries: text }) };
    const records = [makeRecord({ prop: 'object', name, source }, raw, own, text.length ? {} : { parent: true })];
    for (const { prop, entry } of parts) {
      const r = makeRecord({ prop, name: entry.name, source, monsterName: name, monsterSource: source }, entry, entry);
      if (raw._copy) r.hash = valueHash([r.hash, recordHash(raw)]);
      records.push(r);
    }
    out.push({
      id: `object:${lower(name)}|${lower(source)}`,
      kind: 'trap',
      label: `${name} (object)`,
      records,
      batchable: true,
      meta: { monsterName: name, monsterSource: source },
    });
  }
  return out;
}

/** A creature's statblock without its traits and actions (they're records). */
function summaryOf(mon: Obj): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(mon))
    if (!(CREATURE_PARTS as readonly string[]).includes(k) && k !== 'fluff') out[k] = v;
  return out;
}

/**
 * Every family in a brew. `resolved` gives the records with `_copy`
 * applied (`resolveFile(brew, files).records`); without it, records are
 * shown as written. `shown`: the brew with the tables its text shows by name
 * in the text (`showTables`), for the records `resolved` doesn't give.
 */
export function brewFamilies(brew: Obj, resolved?: ResolvedRecords, shown: Obj = brew): IntakeFamily[] {
  const of = shownIn(brew, shown);
  return apart([
    ...speciesFamilies(brew, of, resolved),
    ...subraceFamilies(brew, of, resolved),
    ...classFamilies(brew, of),
    ...single(brew, ['feat'], 'feat', 'feat', resolved),
    ...backgroundFamilies(brew, of, resolved),
    ...single(brew, ['optionalfeature'], 'feat', 'optional feature', resolved),
    ...single(brew, ['charoption'], 'charoption', 'character option', resolved),
    ...single(brew, ['facility'], 'facility', 'bastion facility', resolved),
    ...single(brew, ['reward'], 'reward', 'reward', resolved),
    ...single(brew, ['boon'], 'reward', 'cult boon', resolved),
    ...single(brew, ['spell'], 'spell', 'spell', resolved),
    ...single(brew, ['item', 'baseitem', 'magicvariant'], 'item', 'item', resolved),
    ...creatureFamilies(brew, resolved),
    ...vehicleFamilies(brew, resolved),
    ...single(brew, ['vehicleUpgrade'], 'vehicle', 'vehicle upgrade', resolved),
    ...single(brew, ['trap'], 'trap', 'trap', resolved),
    ...single(brew, ['hazard'], 'trap', 'hazard', resolved),
    ...objectFamilies(brew, resolved),
  ]);
}

/**
 * Families of one id told apart: a book that has a subclass for both editions'
 * class gives two of one name and source, and only the last was asked about.
 * A record two of them share stays with the first.
 */
function apart(families: IntakeFamily[]): IntakeFamily[] {
  const seen = new Map<string, Set<string>>();
  return families.map((f) => {
    const had = seen.get(f.id);
    if (!had) {
      seen.set(f.id, new Set(f.records.map((r) => r.id)));
      return f;
    }
    const records = f.records.filter((r) => !had.has(r.id));
    if (!records.length) return f;
    const more = f.meta.classSource && `${f.id}|${lower(f.meta.classSource)}`;
    let id = more && !seen.has(more) ? more : '';
    for (let n = 2; !id; n++) if (!seen.has(`${f.id}|${n}`)) id = `${f.id}|${n}`;
    seen.set(id, new Set(records.map((r) => r.id)));
    for (const r of records) had.add(r.id);
    return { ...f, id, records };
  });
}

/** A subrace's family, or a copy's: what it says may be another's too. */
export const mayShare = (f: IntakeFamily): boolean => !!f.base || f.copied !== undefined;

/** The families, with those that may share a text after those it may be from. */
export const ownersFirst = (families: IntakeFamily[]): IntakeFamily[] => [...families.filter((f) => !mayShare(f)), ...families.filter(mayShare)];

/**
 * The parts of subraces and copies that say what an earlier record says, by id,
 * with that record: two subraces with one trait, a copy's trait as it was.
 */
export function leadsOf(families: IntakeFamily[]): Map<string, IntakeRecord> {
  const first = new Map<string, IntakeRecord>();
  const out = new Map<string, IntakeRecord>();
  for (const f of ownersFirst(families)) {
    if (f.kind !== 'species' && f.kind !== 'background') continue;
    for (const r of f.records) {
      if (r.parent) continue;
      // Species of two sources each have a document; a background's copy has its original's.
      const same = `${r.key.prop}|${f.kind === 'species' ? lower(r.key.source) : ''}|${valueHash(r.text)}`;
      const lead = first.get(same);
      if (!lead) first.set(same, r);
      else if (mayShare(f) && lead.id !== r.id) out.set(r.id, lead);
    }
  }
  return out;
}

/** Every record of every family, by id. */
export function recordsById(families: IntakeFamily[]): Map<string, IntakeRecord> {
  const out = new Map<string, IntakeRecord>();
  for (const f of families) for (const r of f.records) out.set(r.id, r);
  return out;
}

/** The family a record belongs to, by record id. */
export function familyOf(families: IntakeFamily[]): Map<string, IntakeFamily> {
  const out = new Map<string, IntakeFamily>();
  for (const f of families) for (const r of f.records) out.set(r.id, f);
  return out;
}
