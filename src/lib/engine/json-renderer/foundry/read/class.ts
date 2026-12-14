// Generated copy, edits will be replaced.
/**
 * src/foundry/read/class.ts — what a class or subclass gives a character, level by level.
 *
 * INTENT
 *   Every export format needs the same facts about a class: its hit die,
 *   primary ability, saving throws and proficiencies (as a new character and
 *   as a multiclass), how it casts spells, the numbers its table tracks by
 *   level (a die that grows, a count of uses), and which features arrive at
 *   which level, including the levels that raise ability scores and the one
 *   that picks a subclass. `readClass` and `readSubclass` read them once from
 *   the site's records; a format's writer only maps this reading to its own
 *   shapes.
 *
 * FEATURES
 *   A class lists its features by uid. A subclass's opening feature is a
 *   container: the features its `refSubclassFeature` entries name are granted,
 *   and its own text is the subclass's introduction. Any other feature's refs
 *   are options it describes (a strike's effects, say), so they're written into
 *   its text as named entries. A feature named "Ability Score
 *   Improvement" or "Epic Boon" is an ability score level, not an item; the
 *   class's subclass feature levels after the first come from the subclass.
 *   A feature listed again at a later level (a use count going up) is granted
 *   once. A variant feature (`isClassFeatureVariant`) is granted as optional.
 *
 * WHAT IT DOESN'T DO YET
 *   Choices made from other content (optional features such as fighting
 *   styles, feats by category, expanded spell lists) are listed in `notes`.
 *
 * REUSE NOTES
 *   - Pure. Records are `_copy`-resolved first (the class resolver's `merged`).
 */
import {
  unpackClassFeatureUid,
  unpackSubclassFeatureUid,
} from '../../class/resolve.ts';
import type { Entity } from '../entity.ts';
import { readProficiencies, type ProficiencyReading } from './proficiency.ts';
import type { Ability } from './spell.ts';
import { untag } from './text.ts';

export type CasterProgression = 'none' | 'full' | 'half' | 'third' | 'pact';

export interface Spellcasting {
  progression: CasterProgression;
  /** A half caster whose slot level rounds up (the 2024 rules' half casters). */
  roundUp?: boolean;
  ability: Ability | '';
  /**
   * How many spells can be prepared: a table column (`scale`, the identifier
   * of a ScaleReading) or the site's formula with `level` and `<ability>_mod`
   * terms ("level / 2 + cha_mod").
   */
  prepared?: { scale: string } | { formula: string };
}

/** A number the class table tracks by level. */
export interface ScaleReading {
  label: string;
  /** A short id for formulas: "cantrips-known", "rage-damage". */
  identifier: string;
  kind: 'number' | 'dice' | 'distance' | 'string';
  /** Level → value, only the levels where it changes. */
  values: Record<
    number,
    number | string | { number: number | null; faces: number }
  >;
}

/** One feature record a class or subclass grants. */
export interface FeatureRef {
  level: number;
  /** The resolved record (`entries`, `name`, `source`…). */
  record: Entity;
  kind: 'classFeature' | 'subclassFeature';
  /** A variant a player may take in place of another (`isClassFeatureVariant`). */
  optional?: boolean;
}

export type LevelStep =
  | { level: number; type: 'features'; features: FeatureRef[] }
  | { level: number; type: 'asi'; name: string }
  | { level: number; type: 'subclass'; title: string };

export interface ClassReading {
  name: string;
  source: string;
  page?: number;
  identifier: string;
  /** "one" for the 2024 rules, as `edition` says. */
  edition?: string;
  hitDie: number | null;
  /** Any one of `value` (all: false), or all of them (all: true). */
  primaryAbility: { value: Ability[]; all: boolean };
  saves: Ability[];
  proficiencies: ProficiencyReading;
  multiclass: ProficiencyReading | null;
  spellcasting: Spellcasting;
  scales: ScaleReading[];
  steps: LevelStep[];
  subclassTitle: string;
  notes: string[];
}

export interface SubclassReading {
  name: string;
  shortName: string;
  source: string;
  page?: number;
  className: string;
  classSource: string;
  identifier: string;
  classIdentifier: string;
  /** The opening feature's own text, without the features it grants. */
  intro: unknown[];
  spellcasting: Spellcasting;
  scales: ScaleReading[];
  /** Features by level, ascending; each level has at least one. */
  levels: { level: number; features: FeatureRef[] }[];
  notes: string[];
}

const ABILITIES = new Set(['str', 'dex', 'con', 'int', 'wis', 'cha']);

/** A Foundry-style identifier: lower case, words joined by hyphens. */
export const slugify = (s: string): string =>
  untag(s)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const PROGRESSION: Record<string, CasterProgression> = {
  full: 'full',
  '1/2': 'half',
  '1/3': 'third',
  pact: 'pact',
  // The site's name for a half caster that rounds up.
  artificer: 'half',
};

function spellcasting(rec: Entity, scales: ScaleReading[]): Spellcasting {
  const progression = PROGRESSION[String(rec.casterProgression ?? '')];
  const ability = String(rec.spellcastingAbility ?? '');
  if (!progression) return { progression: 'none', ability: '' };
  const out: Spellcasting = {
    progression,
    ability: ABILITIES.has(ability) ? (ability as Ability) : '',
    ...(rec.casterProgression === 'artificer' && { roundUp: true }),
  };
  if (scales.some((s) => s.identifier === 'max-prepared'))
    out.prepared = { scale: 'max-prepared' };
  else if (typeof rec.preparedSpells === 'string')
    out.prepared = {
      formula: rec.preparedSpells
        .replace(/<\$([a-z_]+)\$>/g, '$1')
        .replace(/\s+/g, ' ')
        .trim(),
    };
  return out;
}

// --- Table columns -----------------------------------------------------------

/** Column labels that are the spell progressions, read from their own fields. */
const SPELL_COLUMNS: Record<string, string> = {
  cantrips: 'cantrips-known',
  'cantrips known': 'cantrips-known',
  'prepared spells': 'max-prepared',
  'spells known': 'spells-known',
};
const SLOT_COLUMN = /^(spell slots|slot level|\d+(st|nd|rd|th))$/i;

type Cell = number | string | { number: number | null; faces: number } | null;

/** One table cell as a value, or null for "—". */
function cellValue(cell: unknown): { kind: ScaleReading['kind']; value: Cell } {
  if (cell && typeof cell === 'object') {
    const c = cell as Record<string, unknown>;
    if (c.type === 'dice' && Array.isArray(c.toRoll) && c.toRoll.length === 1) {
      const r = c.toRoll[0] as { number?: number; faces?: number };
      return {
        kind: 'dice',
        value: {
          number: r.number && r.number > 1 ? r.number : null,
          faces: Number(r.faces),
        },
      };
    }
    if (c.type === 'bonusSpeed')
      return { kind: 'distance', value: Number(c.value) };
    if (c.type === 'bonus') return { kind: 'number', value: Number(c.value) };
    return { kind: 'string', value: untag(JSON.stringify(c.value ?? '')) };
  }
  const text = untag(String(cell ?? '')).trim();
  if (!text || /^[—–-]$/.test(text)) return { kind: 'number', value: null };
  let m = /^(\d+)?d(\d+)$/.exec(text);
  if (m)
    return {
      kind: 'dice',
      value: {
        number: m[1] && Number(m[1]) > 1 ? Number(m[1]) : null,
        faces: Number(m[2]),
      },
    };
  m = /^\+?(\d+) ?(ft\.?|feet)$/.exec(text);
  if (m) return { kind: 'distance', value: Number(m[1]) };
  m = /^\+?(\d+)$/.exec(text);
  if (m) return { kind: 'number', value: Number(m[1]) };
  return { kind: 'string', value: text };
}

/** A per-level array (index = level - 1) as a scale with only the changes kept. */
function fromArray(
  label: string,
  identifier: string,
  values: unknown[],
): ScaleReading | null {
  const read = values.map(cellValue);
  const kinds = new Set(read.filter((r) => r.value != null).map((r) => r.kind));
  if (!kinds.size) return null;
  const kind = kinds.size === 1 ? [...kinds][0] : 'string';
  const out: ScaleReading['values'] = {};
  let last = '';
  let started = false;
  read.forEach((r, i) => {
    if (r.value == null) return;
    // A 0 before the column starts counting is the table's "—".
    if (!started && r.value === 0) return;
    started = true;
    const key = JSON.stringify(r.value);
    if (key === last) return;
    last = key;
    out[i + 1] =
      kind === 'string'
        ? String(
            typeof r.value === 'object'
              ? `${r.value.number ?? 1}d${r.value.faces}`
              : r.value,
          )
        : r.value;
  });
  return { label, identifier, kind, values: out };
}

/** The table columns (`classTableGroups`) and spell progressions as scales. */
function scales(rec: Entity, groupsKey: string): ScaleReading[] {
  const out: ScaleReading[] = [];
  const add = (s: ScaleReading | null) => {
    if (s && !out.some((x) => x.identifier === s.identifier)) out.push(s);
  };
  const labels: Record<string, string> = {};
  const groups = Array.isArray(rec[groupsKey])
    ? (rec[groupsKey] as Record<string, unknown>[])
    : [];
  for (const g of groups) {
    if (!Array.isArray(g.rows)) continue; // rowsSpellProgression: slots, from the progression
    const cols = (g.colLabels as unknown[]) ?? [];
    cols.forEach((col, i) => {
      const label = untag(String(col)).trim();
      const spell = SPELL_COLUMNS[label.toLowerCase()];
      if (spell) {
        labels[spell] = label;
        return;
      }
      if (SLOT_COLUMN.test(label)) return;
      add(
        fromArray(
          label,
          slugify(label),
          (g.rows as unknown[][]).map((r) => r?.[i]),
        ),
      );
    });
  }
  const arr = (k: string) =>
    Array.isArray(rec[k]) ? (rec[k] as unknown[]) : null;
  const cantrips = arr('cantripProgression');
  if (cantrips)
    add(
      fromArray(
        labels['cantrips-known'] ?? 'Cantrips',
        'cantrips-known',
        cantrips,
      ),
    );
  const prepared = arr('preparedSpellsProgression');
  if (prepared)
    add(
      fromArray(
        labels['max-prepared'] ?? 'Prepared Spells',
        'max-prepared',
        prepared,
      ),
    );
  const known = arr('spellsKnownProgression');
  if (known)
    add(
      fromArray(
        labels['spells-known'] ?? 'Spells Known',
        'spells-known',
        known,
      ),
    );
  return out;
}

// --- Features ----------------------------------------------------------------

type Kind = FeatureRef['kind'];
const REF_TYPE: Record<Kind, string> = {
  classFeature: 'refClassFeature',
  subclassFeature: 'refSubclassFeature',
};

/** The uids of `refClassFeature`/`refSubclassFeature` entries anywhere in `entries`. */
function refsIn(entries: unknown, kind: Kind): string[] {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>;
      if (o.type === REF_TYPE[kind] && typeof o[kind] === 'string')
        out.push(o[kind] as string);
      else walk(o.entries);
    }
  };
  walk(entries);
  return out;
}

/** `entries` without the ref entries of `kind`. */
function withoutRefs(entries: unknown, kind: Kind): unknown[] {
  const strip = (n: unknown): unknown => {
    if (Array.isArray(n))
      return n
        .filter(
          (x) =>
            !(
              x &&
              typeof x === 'object' &&
              (x as Record<string, unknown>).type === REF_TYPE[kind]
            ),
        )
        .map(strip);
    if (
      n &&
      typeof n === 'object' &&
      Array.isArray((n as Record<string, unknown>).entries)
    )
      return {
        ...(n as object),
        entries: strip((n as Record<string, unknown>).entries),
      };
    return n;
  };
  return (strip(Array.isArray(entries) ? entries : []) as unknown[]).filter(
    (x) =>
      !(
        x &&
        typeof x === 'object' &&
        Array.isArray((x as Record<string, unknown>).entries) &&
        !((x as Record<string, unknown>).entries as unknown[]).length
      ),
  );
}

const norm = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase();

/** A feature with its ref entries replaced by the features they name, as named entries. */
function inlineRefs(
  record: Entity,
  find: (uid: string) => Entity | undefined,
  kind: Kind,
): Entity {
  const swap = (n: unknown, depth: number): unknown => {
    if (Array.isArray(n)) return n.map((x) => swap(x, depth));
    if (!n || typeof n !== 'object') return n;
    const o = n as Record<string, unknown>;
    if (o.type === REF_TYPE[kind] && typeof o[kind] === 'string') {
      const f = depth < 5 ? find(o[kind] as string) : undefined;
      return f
        ? {
            type: 'entries',
            name: f.name,
            entries: swap(f.entries ?? [], depth + 1),
          }
        : n;
    }
    return Array.isArray(o.entries)
      ? { ...o, entries: swap(o.entries, depth) }
      : n;
  };
  return refsIn(record.entries, kind).length
    ? { ...record, entries: swap(record.entries, 0) as Entity['entries'] }
    : record;
}

/** A lookup for feature records by their uid's parts. */
export function featureIndex(records: Entity[], kind: Kind) {
  const key = (r: {
    name?: unknown;
    className?: unknown;
    classSource?: unknown;
    subclassShortName?: unknown;
    subclassSource?: unknown;
    level?: unknown;
    source?: unknown;
  }) =>
    [
      r.name,
      r.className,
      r.classSource,
      ...(kind === 'subclassFeature'
        ? [r.subclassShortName, r.subclassSource]
        : []),
      Number(r.level),
      r.source,
    ]
      .map(norm)
      .join('|');
  const map = new Map(records.map((r) => [key(r), r]));
  const unpack =
    kind === 'classFeature' ? unpackClassFeatureUid : unpackSubclassFeatureUid;
  return (uid: string): Entity | undefined => map.get(key(unpack(uid)));
}

/** A uid from a class's or subclass's feature list (a string or `{ classFeature, … }`). */
function uidOf(
  item: unknown,
  kind: Kind,
): { uid: string; gainSubclass: boolean } {
  if (typeof item === 'string') return { uid: item, gainSubclass: false };
  const o = (item ?? {}) as Record<string, unknown>;
  return { uid: String(o[kind] ?? ''), gainSubclass: !!o.gainSubclassFeature };
}

const ASI_NAMES = new Set(['ability score improvement', 'epic boon']);

/** Notes for choices the class makes from other content, which aren't carried over yet. */
function choiceNotes(rec: Entity): string[] {
  const notes: string[] = [];
  for (const p of (rec.optionalfeatureProgression as Record<
    string,
    unknown
  >[]) ?? [])
    notes.push(
      `"${String(p.name)}" choices (optional features) aren't carried over yet`,
    );
  for (const p of (rec.featProgression as Record<string, unknown>[]) ?? [])
    if (!(p.category as string[] | undefined)?.includes('EB'))
      notes.push(`"${String(p.name)}" feat choices aren't carried over yet`);
  if (rec.additionalSpells)
    notes.push("always-prepared and expanded spells aren't carried over yet");
  return notes;
}

export function readClass(rec: Entity, classFeatures: Entity[]): ClassReading {
  const name = String(rec.name);
  const source = String(rec.source ?? '');
  const notes = choiceNotes(rec);
  const find = featureIndex(classFeatures, 'classFeature');
  const tableScales = scales(rec, 'classTableGroups');
  const steps: LevelStep[] = [];
  const granted = new Set<string>();
  let subclassTaken = false;
  const byLevel = new Map<number, FeatureRef[]>();
  for (const item of (rec.classFeatures as unknown[]) ?? []) {
    const { uid, gainSubclass } = uidOf(item, 'classFeature');
    const u = unpackClassFeatureUid(uid);
    if (gainSubclass) {
      if (!subclassTaken)
        steps.push({
          level: u.level,
          type: 'subclass',
          title: String(rec.subclassTitle ?? u.name),
        });
      subclassTaken = true;
      continue;
    }
    if (ASI_NAMES.has(norm(u.name))) {
      steps.push({
        level: u.level,
        type: 'asi',
        name: norm(u.name) === 'epic boon' ? u.name : '',
      });
      continue;
    }
    const record = find(uid);
    if (!record) {
      notes.push(`feature "${u.name}" (level ${u.level}) isn't in the file`);
      continue;
    }
    if (granted.has(norm(record.name))) continue;
    granted.add(norm(record.name));
    byLevel.set(u.level, [
      ...(byLevel.get(u.level) ?? []),
      {
        level: u.level,
        record: inlineRefs(record, find, 'classFeature'),
        kind: 'classFeature',
        ...(record.isClassFeatureVariant === true && { optional: true }),
      },
    ]);
  }
  for (const [level, features] of byLevel)
    steps.push({ level, type: 'features', features });
  steps.sort((a, b) => a.level - b.level);

  const pa = Array.isArray(rec.primaryAbility)
    ? (rec.primaryAbility as Record<string, boolean>[])
    : [];
  const keys = pa.map((o) =>
    Object.keys(o).filter((k) => o[k] && ABILITIES.has(k)),
  );
  const hd = rec.hd as { faces?: number } | undefined;
  const mc = (rec.multiclassing as Record<string, unknown> | undefined)
    ?.proficienciesGained;
  const proficiencies = readProficiencies(rec.startingProficiencies);
  const multiclass = mc ? readProficiencies(mc) : null;
  notes.push(
    ...proficiencies.notes,
    ...(multiclass?.notes ?? []).map((n) => `multiclass ${n}`),
  );
  return {
    name,
    source,
    page: typeof rec.page === 'number' ? rec.page : undefined,
    identifier: slugify(name),
    edition: typeof rec.edition === 'string' ? rec.edition : undefined,
    hitDie: hd?.faces ? Number(hd.faces) : null,
    primaryAbility: {
      value: [...new Set(keys.flat())] as Ability[],
      all: keys.length === 1,
    },
    saves: ((rec.proficiency as string[]) ?? []).filter((a) =>
      ABILITIES.has(a),
    ) as Ability[],
    proficiencies,
    multiclass,
    spellcasting: spellcasting(rec, tableScales),
    scales: tableScales,
    steps,
    subclassTitle: String(rec.subclassTitle ?? ''),
    notes,
  };
}

export function readSubclass(
  rec: Entity,
  subclassFeatures: Entity[],
): SubclassReading {
  const notes = choiceNotes(rec);
  const find = featureIndex(subclassFeatures, 'subclassFeature');
  const tableScales = scales(rec, 'subclassTableGroups');
  let intro: unknown[] = [];
  const byLevel = new Map<number, FeatureRef[]>();
  const granted = new Set<string>();
  let first = true;
  for (const item of (rec.subclassFeatures as unknown[]) ?? []) {
    const { uid } = uidOf(item, 'subclassFeature');
    const u = unpackSubclassFeatureUid(uid);
    const record = find(uid);
    if (!record) {
      notes.push(`feature "${u.name}" (level ${u.level}) isn't in the file`);
      continue;
    }
    const refs = first ? refsIn(record.entries, 'subclassFeature') : [];
    if (refs.length) intro = withoutRefs(record.entries, 'subclassFeature');
    first = false;
    const list = refs.length
      ? refs
          .map((r) => {
            const f = find(r);
            if (!f)
              notes.push(
                `feature "${unpackSubclassFeatureUid(r).name}" isn't in the file`,
              );
            return f;
          })
          .filter((r): r is Entity => !!r)
      : [record];
    for (const f of list) {
      if (granted.has(norm(f.name))) continue;
      granted.add(norm(f.name));
      const level = Number(f.level ?? u.level);
      byLevel.set(level, [
        ...(byLevel.get(level) ?? []),
        {
          level,
          record: inlineRefs(f, find, 'subclassFeature'),
          kind: 'subclassFeature',
          ...(f.isClassFeatureVariant === true && { optional: true }),
        },
      ]);
    }
  }
  const className = String(rec.className ?? '');
  const shortName = String(rec.shortName || rec.name);
  return {
    name: String(rec.name),
    shortName,
    source: String(rec.source ?? ''),
    page: typeof rec.page === 'number' ? rec.page : undefined,
    className,
    classSource: String(rec.classSource ?? ''),
    identifier: slugify(shortName),
    classIdentifier: slugify(className),
    intro,
    spellcasting: spellcasting(rec, tableScales),
    scales: tableScales,
    levels: [...byLevel.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([level, features]) => ({ level, features })),
    notes,
  };
}
