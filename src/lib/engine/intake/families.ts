/**
 * engine/intake/families.ts — a brew's records, grouped the way the intake
 * pass asks a model about them (docs/intake/PROMPTS.md section 4).
 *
 * INTENT
 *   A **family** is what one call can see at once: a class with its
 *   features, one subclass with its features, a species with its traits and
 *   lineages, one creature with its traits and actions, one background with
 *   its feature. Spells, items, feats and optional features are families of
 *   one record each that the planner batches (`batchable`).
 *
 *   Each **record** is named as the exporter matches side data to it
 *   (`IntakeRecordKey`, `recordKeyId`), carries the side-data array it would
 *   be written to, its hash (`recordHash` of the record as the creator wrote
 *   it, so a `_copy` hashes as written), and the text the prompt shows (the
 *   resolved record, so a copy shows what it copies).
 *
 * REUSE NOTES
 *   - Pure. The caller resolves the file (`resolveFile`, with its site files)
 *     and passes the resolved records in; nothing here reads files.
 *   - The class and subclass records themselves are context, not records the
 *     gate sends (their advancements are the exporter's work), except a class
 *     whose multiclassing is only prose (ADVANCEMENT-CLASSES.md section 3).
 */
import { isObj, type Obj } from '../../util.ts';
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
  | 'feature'
  | 'species'
  | 'background'
  | 'feat';

export interface IntakeRecord {
  /** The record whose document holds this one's text: a feature another one
   * names among its entries has no document of its own (run.ts `foldParts`). */
  within?: string;
  /** A species' trait whose text is in the species' own (run.ts `foldTraits`). */
  folded?: true;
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
  class: 'foundryClass',
  subclass: 'foundrySubclass',
  classFeature: 'foundryClassFeature',
  subclassFeature: 'foundrySubclassFeature',
  feat: 'foundryFeat',
  optionalfeature: 'foundryOptionalfeature',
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
export const READS_PARTS: ReadonlySet<string> = new Set(['race', 'background', 'class', 'subclass']);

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
    isObj(e) && typeof e.name === 'string' && (prop === 'race' ? top && !!e.name : prop === 'background' && /^Feature:/i.test(e.name));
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
  for (const prop of ['race', 'background', 'classFeature', 'subclassFeature'])
    list(brew, prop).forEach((r, i) => by.set(r, list(shown, prop)[i] ?? r));
  return (rec) => by.get(rec) ?? rec;
}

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

/** A species' named trait entries, and its lineages (`_versions`). */
function speciesFamilies(brew: Obj, shownOf: Shown): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  for (const race of list(brew, 'race')) {
    const name = str(race.name);
    const source = str(race.source);
    const trait = (n: string): IntakeRecordKey => ({
      prop: 'raceFeature',
      name: n,
      source,
      raceName: name,
      raceSource: source,
    });
    const full = shownOf(race);
    const entriesOf = (r: Obj): unknown[] => (Array.isArray(r.entries) ? r.entries : []);
    const versionsOf = (r: Obj): unknown[] => (Array.isArray(r._versions) ? r._versions : []);
    // Told by the text as shown: a table there by its name is no trait.
    const isTrait = (e: unknown): e is Obj => isObj(e) && typeof e.name === 'string' && !!e.name;
    const shown: Obj = {
      ...full,
      entries: entriesOf(full).map((e) => (isTrait(e) ? `(trait: ${str(e.name)}, below)` : e)),
    };
    const records: IntakeRecord[] = [
      makeRecord({ prop: 'race', name, source }, race, shown, { parent: true }),
    ];
    entriesOf(race).forEach((e, i) => {
      const text = entriesOf(full)[i];
      if (isObj(e) && isTrait(text)) records.push(makePart(trait(str(e.name)), e, text));
    });
    for (const [i, v] of versionsOf(race).entries()) {
      if (!isObj(v) || typeof v.name !== 'string') continue;
      // "Elf; Drow Lineage" → the lineage document is named "Drow".
      const lineage = v.name.split('; ')[1]?.replace(/\s+Lineage$/i, '') ?? v.name;
      const text = versionsOf(full)[i] as Obj;
      const r = makePart(trait(lineage), v, text);
      records.push({ ...r, text: { name: lineage, ...promptText(text) } });
    }
    out.push({
      id: `species:${lower(name)}|${lower(source)}`,
      kind: 'species',
      label: `${name} (species)`,
      records,
      batchable: false,
      meta: { raceName: name },
    });
  }
  return out;
}

/** A background, and its "Feature: …" entry as the exporter writes it. */
function backgroundFamilies(brew: Obj, shown: Shown): IntakeFamily[] {
  const out: IntakeFamily[] = [];
  for (const bg of list(brew, 'background')) {
    const name = str(bg.name);
    const source = str(bg.source);
    // The background's own record goes along with its feature (gate.ts);
    // its text holds the feature's, so on its own it would always look bare.
    const records: IntakeRecord[] = [
      makeRecord({ prop: 'background', name, source }, bg, shown(bg), { parent: true }),
    ];
    /** `full`: the same place with its tables shown. */
    const walk = (v: unknown, full: unknown): void => {
      if (Array.isArray(v)) return v.forEach((x, i) => walk(x, (full as unknown[])[i]));
      if (!isObj(v) || !isObj(full)) return;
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
            full,
          ),
        );
        return;
      }
      walk(v.entries, full.entries);
    };
    walk(bg.entries, shown(bg).entries);
    out.push({
      id: `background:${lower(name)}|${lower(source)}`,
      kind: 'background',
      label: `${name} (background)`,
      records,
      batchable: true,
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
    ...speciesFamilies(brew, of),
    ...classFamilies(brew, of),
    ...single(brew, ['feat'], 'feat', 'feat', resolved),
    ...backgroundFamilies(brew, of),
    ...single(brew, ['optionalfeature'], 'feat', 'optional feature', resolved),
    ...single(brew, ['spell'], 'spell', 'spell', resolved),
    ...single(brew, ['item', 'baseitem', 'magicvariant'], 'item', 'item', resolved),
    ...creatureFamilies(brew, resolved),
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
