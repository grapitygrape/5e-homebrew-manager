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
 *   A feature listed again at a later level is granted once when it says the
 *   same (numbers aside) or the first listing names that level ("at levels
 *   9, 13, and 17"); one with text of its own is a feature of its own,
 *   "<name> (2)", as dnd5e names one. A variant feature
 *   (`isClassFeatureVariant`) is granted as optional.
 *   Refs inside an `options` entry ("choose one of the following") are a
 *   choice: each is a feature of its own, read into `options`, not text.
 *   An `options` entry with a `count` of optional features
 *   (`refOptionalfeature`) is read into `optionalOptions`.
 *
 * WHAT A FEATURE'S FIELDS GRANT
 *   `readFeatureGrants`: proficiencies, saving throws, Expertise and
 *   resistances or immunities a feature record states in its own fields.
 *
 * CHOICES FROM OTHER CONTENT
 *   `optionalfeatureProgression` (invocations, fighting styles, metamagic:
 *   optional features by `featureType`) and `featProgression` (feats by
 *   category) as `choices`: how many more are chosen at each class level,
 *   from totals by level. An Epic Boon progression is the level's ability
 *   score step instead. A progression's fixed picks (`required`) are noted.
 *
 * USES FROM THE TABLE
 *   `tableUses` reads "the number of times shown … in the Rages column" as
 *   the class table's scale of that name.
 *
 * REUSE NOTES
 *   - Pure. Records are `_copy`-resolved first (the class resolver's `merged`).
 */
import {
  unpackClassFeatureUid,
  unpackSubclassFeatureUid,
} from '../../class/resolve.ts';
import type { Entity } from '../entity.ts';
import {
  readProficiencies,
  type ProficiencyGrants,
  type ProficiencyReading,
} from './proficiency.ts';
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
  /** `cr`: a challenge rating column ("CR Total": 1/4, 1/2, 1). */
  kind: 'number' | 'dice' | 'distance' | 'string' | 'cr';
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
  /** "Choose one of the following": features of their own, one (or
   * `count`) of which the player picks. */
  options?: { count: number; features: FeatureRef[] };
  /** Later levels it's listed at again, saying the same (Expertise at 1 and
   * 6): one document, which its side data may have granted again. */
  repeats?: number[];
  /** Its document's name when it isn't the record's: a later listing with
   * text of its own is "<name> (2)", as dnd5e names one. */
  title?: string;
  /** "Choose one of the following" optional features (`options` of
   * `refOptionalfeature` with a `count`): the player picks `count`. */
  optionalOptions?: OptionalOptions;
  /** Not in the file: the official class's own. */
  official?: boolean;
}

/** A feature's choice of optional features, by name and source. */
export interface OptionalOptions {
  count: number;
  refs: { name: string; source: string }[];
}

/** A choice from other content, as a class or subclass gains it. */
export interface ChoiceReading {
  /** The progression's name ("Eldritch Invocations", "Fighting Style"). */
  name: string;
  /** Optional features by `featureType`, or feats by category. */
  kind: 'optionalfeature' | 'feat';
  types: string[];
  /** Class level → how many more are chosen then (only levels that add). */
  counts: Record<number, number>;
}

export type LevelStep =
  | { level: number; type: 'features'; features: FeatureRef[] }
  | { level: number; type: 'asi'; name: string }
  | { level: number; type: 'subclass'; title: string };

/** One of dnd5e's slot counts, and what the class's table has for it. */
export interface SlotOverride {
  /** "pact", or "spell1" to "spell9". */
  slot: string;
  /** The scale that holds the count by level; null for never any. */
  scale: string | null;
  /** The level the scale starts at, when that isn't 1st: none before it. */
  from?: number;
}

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
  /** The class's own spell slots where dnd5e's progression gives others. */
  slots?: SlotOverride[];
  steps: LevelStep[];
  subclassTitle: string;
  choices: ChoiceReading[];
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
  /** The opening feature is the official subclass's, and so is its text. */
  officialIntro?: boolean;
  spellcasting: Spellcasting;
  scales: ScaleReading[];
  /** Features by level, ascending; each level has at least one. */
  levels: { level: number; features: FeatureRef[] }[];
  choices: ChoiceReading[];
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

/** A subclass's identifier as dnd5e's 2024 classes write theirs: its full
 * name without "of" and "the" ("path-berserker"), for either edition
 * (decision 88). */
export const subclassIdentifier = (name: string): string =>
  slugify(untag(name).replace(/\b(?:of|the)\b/gi, ' ')) || slugify(name);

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
  // A caster without slots (cantrips only, rituals, spells cast another
  // way) still has the ability and prepared count its record states.
  if (!progression && !ABILITIES.has(ability))
    return { progression: 'none', ability: '' };
  const out: Spellcasting = {
    progression: progression ?? 'none',
    ability: ABILITIES.has(ability) ? (ability as Ability) : '',
    ...((rec.casterProgression === 'artificer' ||
      (progression === 'half' && startsAtFirst(rec))) && { roundUp: true }),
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
  // The 0s before a column starts counting ("0" before "1d8") aren't its kind.
  const start = read.findIndex((r) => r.value != null && r.value !== 0);
  const kinds = new Set(
    read
      .slice(Math.max(start, 0))
      .filter((r) => r.value != null)
      .map((r) => r.kind),
  );
  if (!kinds.size) return null;
  let kind = kinds.size === 1 ? [...kinds][0] : 'string';
  // A challenge rating column: "1/4", "1/2", "1" as numbers.
  const fraction = (v: unknown) => {
    const m = /^(\d+)(?:\/(\d+))?$/.exec(String(v).trim());
    return m ? Number(m[1]) / Number(m[2] ?? 1) : NaN;
  };
  if (
    /\bCR\b/.test(label) &&
    read.every((r) => r.value == null || !Number.isNaN(fraction(r.value)))
  ) {
    kind = 'cr';
    read.forEach((r) => {
      if (r.value != null) r.value = fraction(r.value);
    });
  }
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

// --- Spell slots -------------------------------------------------------------

/** dnd5e's slots by caster level (index 0: level 1), its spell slot table. */
const FULL_SLOTS: number[][] = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** dnd5e's pact magic: from a class level on, so many slots of a level. */
const PACT: [level: number, slots: number, slotLevel: number][] = [
  [1, 1, 1],
  [2, 2, 1],
  [3, 2, 2],
  [5, 2, 3],
  [7, 2, 4],
  [9, 2, 5],
  [11, 3, 5],
  [17, 4, 5],
];

const ordinal = (s: string) => ['1st', '2nd', '3rd'][Number(s) - 1] ?? `${s}th`;

/** A level's slots in words: "3 slots of 3rd level", "4/3/2". */
type SlotRow = number[] | { slots: number; level: number };
const slotWords = (r: SlotRow | undefined): string =>
  !r
    ? 'none'
    : Array.isArray(r)
      ? r.length
        ? r.join('/')
        : 'none'
      : `${r.slots} slot${r.slots === 1 ? '' : 's'} of ${ordinal(String(r.level))} level`;

/** What dnd5e's progression gives at a class level, by each rounding it
 * may use (a half or third caster's slots start at 1st or 2nd level,
 * depending on the rules and the class). */
function dnd5eSlots(p: CasterProgression, level: number): SlotRow[] {
  if (p === 'pact') {
    const row = [...PACT].reverse().find(([l]) => l <= level);
    return [row ? { slots: row[1], level: row[2] } : { slots: 0, level: 0 }];
  }
  const div = p === 'full' ? 1 : p === 'half' ? 2 : p === 'third' ? 3 : 0;
  if (!div) return [];
  const levels = new Set([Math.floor(level / div), Math.ceil(level / div)]);
  return [...levels].map((l) => (l > 0 ? FULL_SLOTS[l - 1] : []));
}

/** A slot cell's number, "—" as 0; NaN for anything else ("2+1"). */
const slotCell = (cell: unknown): number => {
  const text = untag(String(cell ?? '')).trim();
  return /^[-–—]*$/.test(text) ? 0 : /^\d+$/.test(text) ? Number(text) : NaN;
};

/** The class table's slots by level: "Spell Slots" and "Slot Level"
 * columns (pact-style), or a column for each spell level (1st…9th). */
function tableSlots(
  rec: Entity,
): { rows: SlotRow[]; columns: { label: string; i: number }[] } | null {
  const groups = Array.isArray(rec.classTableGroups)
    ? (rec.classTableGroups as Record<string, unknown>[])
    : [];
  for (const g of groups) {
    const labels = ((g.colLabels as unknown[]) ?? []).map((c) =>
      untag(String(c)).trim().toLowerCase(),
    );
    // "1st", "2nd"… as plain columns are slots too.
    const bySpellLevel =
      g.rowsSpellProgression ??
      (labels.length && labels.every((l, i) => l === ordinal(String(i + 1)))
        ? g.rows
        : undefined);
    if (Array.isArray(bySpellLevel)) {
      const rows = (bySpellLevel as unknown[][]).map((r) => {
        const out = (r ?? []).map(slotCell);
        while (out.length && out[out.length - 1] === 0) out.pop();
        return out;
      });
      // Numbers it can't read are no reason to take dnd5e's away.
      if (rows.flat().some(Number.isNaN)) return null;
      return {
        rows,
        columns: labels.map((label, i) => ({ label, i })),
      };
    }
    const slots = labels.indexOf('spell slots');
    const level = labels.indexOf('slot level');
    if (slots >= 0 && level >= 0 && Array.isArray(g.rows)) {
      const rows = (g.rows as unknown[][]).map((r) => ({
        slots: slotCell(r?.[slots]),
        level: Number(/\d+/.exec(untag(String(r?.[level] ?? '')))?.[0] ?? 0),
      }));
      if (rows.some((r) => Number.isNaN(r.slots))) return null;
      return {
        rows,
        columns: [
          { label: 'Spell Slots', i: slots },
          { label: 'Slot Level', i: level },
        ],
      };
    }
  }
  return null;
}

/** Whether a half caster's table starts at 1st level, as no 2014 half
 * caster of dnd5e's does. */
function startsAtFirst(rec: Entity): boolean {
  const rows = tableSlots(rec)?.rows;
  return (
    rows?.length === 20 &&
    rows.every((r, i) => sameSlots(FULL_SLOTS[Math.ceil((i + 1) / 2) - 1], r))
  );
}

const sameSlots = (a: SlotRow, b: SlotRow): boolean =>
  JSON.stringify(Array.isArray(a) ? a : [a.slots, a.level]) ===
  JSON.stringify(Array.isArray(b) ? b : [b.slots, b.level]);

/**
 * When the class's own table of spell slots isn't what dnd5e's progression
 * gives (a pact caster with 3 slots at 5th level, where dnd5e gives 2): the
 * table's slot columns as scales, which of dnd5e's counts each replaces, and
 * a note. A table of slots of one level on a class that isn't a pact caster
 * is read as that level's slots, which come back on a Long Rest. Null when
 * they agree, or the table has no slot columns.
 */
function slotMismatch(
  rec: Entity,
  progression: CasterProgression,
): { note: string; scales: ScaleReading[]; slots: SlotOverride[] } | null {
  if (progression === 'none') return null;
  const table = tableSlots(rec);
  if (!table) return null;
  const pact = progression === 'pact';
  if (pact && Array.isArray(table.rows[0])) return null;
  if (!pact)
    table.rows = table.rows.map((r) =>
      Array.isArray(r)
        ? r
        : r.slots && r.level
          ? [...Array<number>(r.level - 1).fill(0), r.slots]
          : [],
    );
  const differ: string[] = [];
  table.rows.forEach((row, i) => {
    const want = dnd5eSlots(progression, i + 1);
    if (!want.length || want.some((w) => sameSlots(w, row))) return;
    differ.push(
      `level ${i + 1}: the table ${slotWords(row)}, dnd5e ${slotWords(want[0])}`,
    );
  });
  if (!differ.length) return null;
  const scales: ScaleReading[] = [];
  const slots: SlotOverride[] = [];
  const counted = (slot: string, s: ScaleReading | null) => {
    const any = !!s && Object.values(s.values).some((v) => v !== 0);
    if (!any) return void slots.push({ slot, scale: null });
    scales.push(s);
    // Each step is one the player confirms, so none says "None to 0".
    const from = Math.min(...Object.keys(s.values).map(Number));
    slots.push({ slot, scale: s.identifier, ...(from > 1 && { from }) });
  };
  let level = '';
  if (pact) {
    const rows = table.rows as { slots: number; level: number }[];
    counted(
      'pact',
      fromArray(
        'Spell Slots',
        'spell-slots',
        rows.map((r) => r.slots),
      ),
    );
    const levels = fromArray(
      'Slot Level',
      'slot-level',
      rows.map((r) => r.level),
    );
    if (levels) scales.push(levels);
    // dnd5e sets the level of the slots itself.
    if (
      rows.some((r, i) => {
        const [want] = dnd5eSlots(progression, i + 1);
        return r.slots && !Array.isArray(want) && want.level !== r.level;
      })
    )
      level =
        ', but their level stays dnd5e\'s: where the "Slot Level" column has another, set it by hand';
  } else
    for (let l = 1; l <= 9; l++) {
      const has = (r: SlotRow | undefined) =>
        Array.isArray(r) && (r[l - 1] ?? 0) > 0;
      if (
        !table.rows.some(has) &&
        !has(dnd5eSlots(progression, table.rows.length)[0])
      )
        continue;
      counted(
        `spell${l}`,
        fromArray(
          `${ordinal(String(l))}-Level Slots`,
          `slots-${l}`,
          (table.rows as number[][]).map((r) => r[l - 1] ?? 0),
        ),
      );
    }
  return {
    note: `spellcasting: the class's own table of spell slots isn't dnd5e's "${progression}" progression (${differ.slice(0, 3).join('; ')}${differ.length > 3 ? `; ${differ.length - 3} more levels` : ''}). An effect on the class puts the table's numbers in their place${level}. A character with a second spellcasting class turns it off and sets the slots by hand`,
    scales,
    slots,
  };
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
    // A choice's options are features of their own (`optionsOf`).
    if (o.type === 'options' && optionRefs(o, kind).length) return n;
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

/** The feature refs an `options` entry offers. */
function optionRefs(o: Record<string, unknown>, kind: Kind): string[] {
  return ((Array.isArray(o.entries) ? o.entries : []) as unknown[])
    .map((e) => e as Record<string, unknown>)
    .filter((e) => e?.type === REF_TYPE[kind] && typeof e[kind] === 'string')
    .map((e) => e[kind] as string);
}

/** A feature's "choose one of the following" options, each a feature. */
function optionsOf(
  record: Entity,
  find: (uid: string) => Entity | undefined,
  kind: Kind,
  notes: string[],
): FeatureRef['options'] {
  const found: { count: number; uids: string[] }[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>;
      const uids = o.type === 'options' ? optionRefs(o, kind) : [];
      if (uids.length) found.push({ count: Number(o.count) || 1, uids });
      else walk(o.entries);
    }
  };
  walk(record.entries);
  if (!found.length) return undefined;
  if (found.length > 1)
    notes.push(
      `"${String(record.name)}" has ${found.length} sets of options; they're offered as one`,
    );
  const unpack =
    kind === 'classFeature' ? unpackClassFeatureUid : unpackSubclassFeatureUid;
  const features: FeatureRef[] = [];
  for (const uid of found.flatMap((f) => f.uids)) {
    const f = find(uid);
    if (!f) {
      notes.push(`option "${unpack(uid).name}" isn't in the file`);
      continue;
    }
    features.push({
      level: Number(f.level ?? record.level),
      record: inlineRefs(f, find, kind),
      kind,
    });
  }
  return features.length
    ? { count: found.reduce((n, f) => n + f.count, 0), features }
    : undefined;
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
): { uid: string; gainSubclass: boolean; hasContent?: boolean } {
  if (typeof item === 'string') return { uid: item, gainSubclass: false };
  const o = (item ?? {}) as Record<string, unknown>;
  return {
    uid: String(o[kind] ?? ''),
    gainSubclass: !!o.gainSubclassFeature,
    hasContent: !!o.gainSubclassFeatureHasContent,
  };
}

const ASI_NAMES = new Set([
  'ability score improvement',
  'ability score increase',
  'epic boon',
]);

/** A level's ability score step, which every class has as its own. */
export const isAsiName = (name: string): boolean => ASI_NAMES.has(norm(name));

/** The lowest level a subclass of this class has a feature at, or Infinity. */
const firstSubclassLevel = (cls: Entity, subclasses: Entity[]): number =>
  Math.min(
    ...subclasses
      .filter(
        (s) =>
          norm(s.className) === norm(cls.name) &&
          norm(s.classSource) === norm(cls.source),
      )
      .flatMap((s) =>
        (Array.isArray(s.subclassFeatures) ? s.subclassFeatures : []).map((x) =>
          Number(uidOf(x, 'subclassFeature').uid.split('|')[5]),
        ),
      )
      .filter((n) => n > 0),
  );

/** A progression's totals (by level, or a list by level) as how many more
 * each level adds. */
function increments(progression: unknown): Record<number, number> {
  const totals: [number, number][] = Array.isArray(progression)
    ? progression.map((n, i) => [i + 1, Number(n) || 0])
    : Object.entries((progression ?? {}) as Record<string, unknown>).map(
        ([l, n]) => [Number(l), Number(n) || 0],
      );
  const out: Record<number, number> = {};
  let last = 0;
  for (const [level, total] of totals
    .filter(([l]) => Number.isFinite(l))
    .sort((a, b) => a[0] - b[0])) {
    if (total > last) out[level] = total - last;
    last = Math.max(last, total);
  }
  return out;
}

/** The choices a class or subclass makes from optional features and feats. */
function readChoices(rec: Entity, notes: string[]): ChoiceReading[] {
  const out: ChoiceReading[] = [];
  const list = (k: string) =>
    (Array.isArray(rec[k]) ? rec[k] : []) as Record<string, unknown>[];
  for (const [key, kind, typesKey] of [
    ['optionalfeatureProgression', 'optionalfeature', 'featureType'],
    ['featProgression', 'feat', 'category'],
  ] as const)
    for (const p of list(key)) {
      const types = (Array.isArray(p[typesKey]) ? p[typesKey] : []).map(String);
      // An Epic Boon is the level's ability score step (`steps`).
      if (kind === 'feat' && types.length && types.every((t) => t === 'EB'))
        continue;
      const counts = increments(p.progression);
      if (!Object.keys(counts).length) continue;
      if (p.required)
        notes.push(
          `"${String(p.name)}": the options it gives outright aren't carried over`,
        );
      out.push({ name: String(p.name ?? ''), kind, types, counts });
    }
  // A table column that counts optional features of a type ("{@filter
  // Recipes Known|optionalfeatures|…|Feature Type=TC:R}") is their choice,
  // when no progression offers that type.
  for (const g of [
    ...list('classTableGroups'),
    ...list('subclassTableGroups'),
  ]) {
    if (!Array.isArray(g.rows)) continue;
    ((g.colLabels as unknown[]) ?? []).forEach((col, i) => {
      const m =
        /\{@filter ([^|}]*)\|optionalfeatures\|[^}]*?feature ?type=([^|}]+)/i.exec(
          String(col),
        );
      // A column of levels, maximums or dice isn't a count of picks.
      if (
        !m ||
        /\b(?:level|max(?:imum)?|dc|bonus|damage|dice|die)\b/i.test(m[1]) ||
        SLOT_COLUMN.test(m[1].trim())
      )
        return;
      // Feature types are upper case ("EI"); a filter may write them lower.
      const types = m[2]
        .split(';')
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean);
      const lower = types.map((t) => t.toLowerCase());
      if (out.some((c) => c.types.some((t) => lower.includes(t.toLowerCase()))))
        return;
      const counts = increments(
        (g.rows as unknown[][]).map((r) => {
          const v = r?.[i];
          return typeof v === 'number'
            ? v
            : Number(untag(String(v ?? ''))) || 0;
        }),
      );
      if (Object.keys(counts).length)
        out.push({
          name: untag(m[1]).trim() || untag(String(col)).trim(),
          kind: 'optionalfeature',
          types,
          counts,
        });
    });
  }
  return out;
}

/**
 * Uses a feature's text counts on the class table: "the number of times
 * shown for your Barbarian level in the Rages column", "… shown in the
 * Channel Divinity column", with the rests that restore them. The scale is
 * the identifier of the table column by that name, when `scales` has one.
 * "You regain one expended use when you finish a Short Rest" is
 * `shortRestOne`: a Short Rest gives back one, a Long Rest all.
 */
export function tableUses(
  text: string,
  scales: ScaleReading[],
):
  | { scale: string; recovery: ('lr' | 'sr')[]; shortRestOne: boolean }
  | undefined {
  const plain = untag(text);
  const m =
    /\b(?:times|uses|points)\b[^.]*?\bshown\b[^.]*?\bin the ([\w’' ]+?) column\b/i.exec(
      plain,
    );
  if (!m) return undefined;
  const label = norm(m[1]);
  const scale = scales.find((s) => norm(s.label) === label)?.identifier;
  if (!scale) return undefined;
  const recovery = new Set<'lr' | 'sr'>();
  for (const r of plain.matchAll(
    /\bfinish (?:a|your) (short (?:rest )?or long rest|long rest|short rest)/gi,
  ))
    recovery.add(/^short/i.test(r[1]) ? 'sr' : 'lr');
  const shortRestOne =
    /\bregain one expended use when you finish a short rest\b/i.test(plain);
  return { scale, recovery: [...recovery], shortRestOne };
}

/** A proficiency a feature's text grants, in the regular phrasings. */
export type FeatureTrait =
  /** "proficiency in Wisdom and Charisma saving throws" ("or": one of them). */
  | { kind: 'saves'; abilities: Ability[]; choose: boolean }
  /** "Expertise in two of your skill proficiencies". */
  | { kind: 'expertise'; count: number }
  /** "the mastery properties of two kinds of … weapons", more as a table
   * column shows: how many more kinds at each level. */
  | {
      kind: 'mastery';
      counts: Record<number, number>;
      weapons: 'any' | 'simpleMartial';
    };

const NUMBER: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};
const ABILITY_NAME: Record<string, Ability> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

/** The sentence that grants saving throw proficiencies (a save activity
 * shouldn't be read from it). */
export const SAVE_PROFICIENCY =
  /[^.]*\bproficiency in ((?:all|(?:strength|dexterity|constitution|intelligence|wisdom|charisma)(?:,? (?:and|or) |, )?)+) saving throws[^.]*\.?/gi;

/**
 * The proficiencies a feature's text grants: saving throws, Expertise,
 * weapon mastery. `level` is the feature's; a mastery count that grows
 * comes from the table column the text names.
 */
export function featureTraits(
  entries: unknown,
  level: number,
  scales: ScaleReading[],
): FeatureTrait[] {
  // Not from a table (a row of afflictions says "lose proficiency in all saving
  // throws") nor a list, which mostly holds options or forms to choose from.
  const plain = untag(
    JSON.stringify(entries ?? [], (_k, v) =>
      ['table', 'list', 'options'].includes(String((v as Entity | null)?.type))
        ? ''
        : v,
    ),
  );
  const out: FeatureTrait[] = [];
  for (const m of plain.matchAll(SAVE_PROFICIENCY)) {
    const list = m[1].toLowerCase();
    const abilities =
      list === 'all'
        ? (Object.values(ABILITY_NAME) as Ability[])
        : [...list.matchAll(/[a-z]+/g)]
            .map((w) => ABILITY_NAME[w[0]])
            .filter(Boolean);
    if (abilities.length)
      out.push({
        kind: 'saves',
        abilities,
        choose: / or /.test(list) && abilities.length > 1,
      });
  }
  const expertise =
    /\bexpertise in (one|two|three|four|\d+) (?:more )?of your skill proficiencies/i.exec(
      plain,
    ) ??
    /\bchoose (one|two|three|four|\d+) (?:more )?of your skill proficiencies[^.]*\. you gain expertise\b/i.exec(
      plain,
    );
  if (expertise)
    out.push({
      kind: 'expertise',
      count: NUMBER[expertise[1].toLowerCase()] ?? Number(expertise[1]),
    });
  const mastery =
    /\bmastery properties of (one|two|three|four|\d+) kinds of ([^.]*?)weapons\b/i.exec(
      plain,
    );
  if (mastery) {
    const counts: Record<number, number> = {
      [level]: NUMBER[mastery[1].toLowerCase()] ?? Number(mastery[1]),
    };
    const column = /\bshown in the ([\w’' ]+?) column\b/i.exec(plain);
    const scale = column
      ? scales.find((s) => norm(s.label) === norm(column[1]))
      : undefined;
    if (scale?.kind === 'number') {
      let last = counts[level];
      for (const [l, v] of Object.entries(scale.values)
        .map(([l, v]) => [Number(l), Number(v)] as const)
        .sort((a, b) => a[0] - b[0]))
        if (l > level && v > last) {
          counts[l] = v - last;
          last = v;
        } else if (l <= level) last = Math.max(last, v);
    }
    out.push({
      kind: 'mastery',
      counts,
      weapons: /\bsimple or martial (?!melee)/i.test(mastery[2] + ' ')
        ? 'simpleMartial'
        : 'any',
    });
  }
  return out;
}

/** A feature's text without the level it is listed at ("at 7th level, two
 * more" and "at 10th level, two more" say the same; "becomes a d8" and
 * "becomes a d10" don't), for comparing listings. */
const wordsOf = (r: Entity, level: number): string =>
  untag(JSON.stringify(r.entries ?? []))
    .replace(new RegExp(`(?<![\\dd])${level}(?:st|nd|rd|th)?\\b`, 'g'), '#')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Whether a later listing of a feature ("Improved Brutal Strike" at 13 and
 * at 17) says something the first doesn't: its text differs, and the
 * first's text doesn't name that level ("at levels 9, 13, and 17", "at 13th
 * level"), which makes the later one a restatement. The bare number is no
 * level: a table's row 6 or 14 feet once lost the later text altogether.
 */
function ownText(first: Entity, later: Entity, level: number): boolean {
  const a = wordsOf(first, Number(first.level));
  const b = wordsOf(later, level);
  if (!b || b === '[]' || a === b) return false;
  return !new RegExp(
    `\\b${level}(?:st|nd|rd|th)\\b|\\blevels? (?:\\d+(?: \\([^)]*\\))?(?:, and |, | and | or ))*${level}\\b`,
    'i',
  ).test(untag(JSON.stringify(first.entries ?? [])));
}

/**
 * A feature's "choose one of the following" of optional features: an
 * `options` entry with a `count`, holding `refOptionalfeature` entries. One
 * without a count is left as text: it may list options the player has
 * already, or all of which the feature gives.
 */
export function optionalOptionsOf(record: Entity): OptionalOptions | undefined {
  let out: OptionalOptions | undefined;
  const walk = (n: unknown): void => {
    if (out) return;
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>;
      if (o.type === 'options' && typeof o.count === 'number') {
        const refs = ((Array.isArray(o.entries) ? o.entries : []) as unknown[])
          .map((e) => e as Record<string, unknown>)
          .filter(
            (e) =>
              e?.type === 'refOptionalfeature' &&
              typeof e.optionalfeature === 'string',
          )
          .map((e) => {
            const [name, source = ''] = String(e.optionalfeature).split('|');
            return { name: name.trim(), source: source.trim() };
          });
        if (refs.length) out = { count: o.count, refs };
        return;
      }
      walk(o.entries);
    }
  };
  walk(record.entries);
  return out;
}

/** A feature ref with the options its own text offers, if any. */
function withOptions(
  ref: FeatureRef,
  record: Entity,
  find: (uid: string) => Entity | undefined,
  notes: string[],
): FeatureRef {
  const options = optionsOf(record, find, ref.kind, notes);
  const optionalOptions = optionalOptionsOf(record);
  return {
    ...ref,
    ...(options && { options }),
    ...(optionalOptions && { optionalOptions }),
  };
}

/**
 * The class's features that its own list leaves out and no other feature
 * holds: nobody gets them, here or on the site, which is nearly always a slip.
 */
function unlisted(rec: Entity, classFeatures: Entity[]): Entity[] {
  const listed = new Set(
    ((rec.classFeatures as unknown[]) ?? []).map((x) => {
      const u = unpackClassFeatureUid(uidOf(x, 'classFeature').uid);
      return `${norm(u.name)}|${u.level}`;
    }),
  );
  const own = classFeatures.filter(
    (f) =>
      norm(f.className) === norm(rec.name) &&
      norm(f.classSource) === norm(rec.source),
  );
  const text = norm(JSON.stringify(own.map((f) => f.entries ?? [])));
  return own.filter(
    (f) =>
      !listed.has(`${norm(f.name)}|${Number(f.level)}`) &&
      !f.isClassFeatureVariant &&
      !text.includes(`"${norm(f.name)}|`),
  );
}

/**
 * The abilities a class asks of who multiclasses into it, as its primary
 * ones: that is what dnd5e's field is for, and most class files give no
 * other. "Intelligence, and Strength or Dexterity" doesn't fit in it.
 */
export function multiclassAbilities(
  rec: Entity,
): ClassReading['primaryAbility'] {
  const req = (rec.multiclassing as Entity | undefined)?.requirements as
    Record<string, unknown> | undefined;
  const names = (o: unknown) =>
    Object.keys((o ?? {}) as object).filter((k) => ABILITIES.has(k));
  if (!req) return { value: [], all: false };
  const own = names(req);
  if (!Array.isArray(req.or)) return { value: own as Ability[], all: true };
  const any = req.or.map(names);
  const fits =
    !own.length && (any.length === 1 || any.every((x) => x.length === 1));
  return { value: (fits ? any.flat() : []) as Ability[], all: false };
}

/** `rules`: under the 2014 rules the feature that brings the subclass is granted,
 * as dnd5e's own 2014 classes do; `subclasses`: the file's, whose first feature says when one is picked if
 * the class's own list marks a later feature first; `official`: the site's
 * records, for the features it lists that the file doesn't have. */
export function readClass(
  rec: Entity,
  classFeatures: Entity[],
  subclasses: Entity[] = [],
  rules: '2014' | '2024' = '2024',
  official: Entity[] = [],
): ClassReading {
  const name = String(rec.name);
  const source = String(rec.source ?? '');
  const notes: string[] = [];
  const choices = readChoices(rec, notes);
  const find = featureIndex(classFeatures, 'classFeature');
  const findOfficial = featureIndex(official, 'classFeature');
  const tableScales = scales(rec, 'classTableGroups');
  // A slot table dnd5e's progression doesn't match: noted, kept as scales.
  const slots = slotMismatch(
    rec,
    PROGRESSION[String(rec.casterProgression ?? '')] ?? 'none',
  );
  if (slots) {
    notes.push(slots.note);
    for (const s of slots.scales)
      if (!tableScales.some((x) => x.identifier === s.identifier))
        tableScales.push(s);
  }
  for (const f of unlisted(rec, classFeatures))
    notes.push(
      `feature "${String(f.name)}" (level ${String(f.level)}) is in the file, but the class's list of features leaves it out, so no level gives it`,
    );
  const steps: LevelStep[] = [];
  const granted = new Set<string>();
  let subclassTaken = false;
  const byLevel = new Map<number, FeatureRef[]>();
  for (const item of (rec.classFeatures as unknown[]) ?? []) {
    const { uid, gainSubclass, hasContent } = uidOf(item, 'classFeature');
    const u = unpackClassFeatureUid(uid);
    if (gainSubclass) {
      if (!subclassTaken)
        steps.push({
          level: Math.min(u.level, firstSubclassLevel(rec, subclasses)),
          type: 'subclass',
          title: String(rec.subclassTitle ?? u.name),
        });
      const first = !subclassTaken;
      subclassTaken = true;
      // The one that brings the subclass often has rules of its own (a save
      // DC), and any of them may hold other features or say it has content of
      // its own. The rest only say that the subclass gives something here.
      const own = find(uid)?.entries;
      if (
        !Array.isArray(own) ||
        !own.length ||
        (!hasContent &&
          !(first && rules === '2014') &&
          !refsIn(own, 'classFeature').length &&
          !JSON.stringify(own).includes('"refOptionalfeature"'))
      )
        continue;
    }
    if (isAsiName(u.name)) {
      steps.push({
        level: u.level,
        type: 'asi',
        name: norm(u.name) === 'epic boon' ? u.name : '',
      });
      continue;
    }
    const own = find(uid);
    const record = own ?? findOfficial(uid);
    if (!record) {
      notes.push(`feature "${u.name}" (level ${u.level}) isn't in the file`);
      continue;
    }
    // Official text only goes with an official feature.
    const from = own ? find : findOfficial;
    const same = [...byLevel.values()]
      .flat()
      .filter((f) => norm(f.record.name) === norm(record.name));
    const earlier = same.find((f) => !f.title);
    let title: string | undefined;
    if (earlier) {
      if (
        u.level <= earlier.level ||
        !ownText(earlier.record, record, u.level)
      ) {
        if (u.level > earlier.level)
          earlier.repeats = [...(earlier.repeats ?? []), u.level];
        continue;
      }
      title = `${String(record.name)} (${same.length + 1})`;
    } else if (granted.has(norm(record.name))) continue;
    granted.add(norm(record.name));
    byLevel.set(u.level, [
      ...(byLevel.get(u.level) ?? []),
      withOptions(
        {
          level: u.level,
          record: inlineRefs(record, from, 'classFeature'),
          kind: 'classFeature',
          ...(record.isClassFeatureVariant === true && { optional: true }),
          ...(title && { title }),
          ...(!own && { official: true }),
        },
        record,
        from,
        notes,
      ),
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
  const proficiencies = withToolProse(
    readProficiencies(rec.startingProficiencies),
    rec.startingProficiencies,
  );
  const multiclass = mc ? withToolProse(readProficiencies(mc), mc) : null;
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
    ...(slots && { slots: slots.slots }),
    steps,
    subclassTitle: String(rec.subclassTitle ?? ''),
    choices,
    notes,
  };
}

export function readSubclass(
  rec: Entity,
  subclassFeatures: Entity[],
  official: Entity[] = [],
): SubclassReading {
  const notes: string[] = [];
  const choices = readChoices(rec, notes);
  const find = featureIndex(subclassFeatures, 'subclassFeature');
  const findOfficial = featureIndex(official, 'subclassFeature');
  const tableScales = scales(rec, 'subclassTableGroups');
  let intro: unknown[] = [];
  let officialIntro = false;
  const byLevel = new Map<number, FeatureRef[]>();
  const granted = new Set<string>();
  // The file's opening feature, and an official one listed before it.
  const opened = { own: false, official: false };
  for (const item of (rec.subclassFeatures as unknown[]) ?? []) {
    const { uid } = uidOf(item, 'subclassFeature');
    const u = unpackSubclassFeatureUid(uid);
    const own = find(uid);
    const record = own ?? findOfficial(uid);
    if (!record) {
      notes.push(`feature "${u.name}" (level ${u.level}) isn't in the file`);
      continue;
    }
    // Official text only goes with an official feature.
    const from = own ? find : findOfficial;
    const whose = own ? 'own' : 'official';
    const refs = opened[whose] ? [] : refsIn(record.entries, 'subclassFeature');
    // The creator's words before the official ones.
    if (refs.length && (own || !intro.length)) {
      intro = withoutRefs(record.entries, 'subclassFeature');
      officialIntro = !own;
    }
    // An opening feature of the subclass's name that lists no others tells of
    // the subclass too. It may hold rules as well, so it stays a feature.
    if (
      own &&
      !opened.own &&
      !refs.length &&
      [rec.name, rec.shortName].some((n) => norm(n) === norm(record.name))
    ) {
      intro = (record.entries as unknown[]) ?? [];
      officialIntro = false;
    }
    opened[whose] = true;
    const list = refs.length
      ? refs
          .map((r) => {
            const f = find(r) ?? findOfficial(r);
            if (!f)
              notes.push(
                `feature "${unpackSubclassFeatureUid(r).name}" isn't in the file`,
              );
            return f;
          })
          .filter((r): r is Entity => !!r)
      : [record];
    for (const f of list) {
      const level = Number(f.level ?? u.level);
      const isOwn = subclassFeatures.includes(f);
      const from = isOwn ? find : findOfficial;
      let title: string | undefined;
      if (granted.has(norm(f.name))) {
        const same = [...byLevel.values()]
          .flat()
          .filter((x) => norm(x.record.name) === norm(f.name));
        const earlier = same.find((x) => !x.title);
        if (!earlier || level <= earlier.level) continue;
        if (!ownText(earlier.record, f, level)) {
          earlier.repeats = [...(earlier.repeats ?? []), level];
          continue;
        }
        title = `${String(f.name)} (${same.length + 1})`;
      }
      granted.add(norm(f.name));
      byLevel.set(level, [
        ...(byLevel.get(level) ?? []),
        withOptions(
          {
            level,
            record: inlineRefs(f, from, 'subclassFeature'),
            kind: 'subclassFeature',
            ...(f.isClassFeatureVariant === true && { optional: true }),
            ...(title && { title }),
            ...(!isOwn && { official: true }),
          },
          f,
          from,
          notes,
        ),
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
    identifier: subclassIdentifier(String(rec.name)),
    classIdentifier: slugify(className),
    intro,
    ...(officialIntro && { officialIntro }),
    spellcasting: spellcasting(rec, tableScales),
    scales: tableScales,
    levels: [...byLevel.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([level, features]) => ({ level, features })),
    choices,
    notes,
  };
}

// --- Tools in prose ----------------------------------------------------------

/** Words for a pick from a kind of tool, as `readProficiencies`' tokens. */
const TOOL_KINDS: [RegExp, string][] = [
  [/\bartisan'?s? (?:tools?|kits?|supplies)\b/, '*artisan'],
  [/\b(?:musical )?instruments?\b/, '*instrument'],
  [/\bgaming sets?\b/, '*gaming'],
  [
    /^(?:(?:any|one|two|three|an?|other|another) )*(?:tools?|tool proficienc(?:y|ies)|kits?)(?: of your choice)?$/,
    '*any',
  ],
];
const COUNTS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  any: 1,
  another: 1,
  two: 2,
  three: 3,
  four: 4,
};
const CHOICE_WORDS =
  /\b(?:of your choice|your choice of|choose|any|one|two|three|four|type of|set of|sets of|types of|from the following|another|either)\b/;

/** A tool's name or kind: "*artisan", or the name ("herbalism kit"). */
function toolToken(text: string): string {
  const t = text
    .replace(
      /\b(?:any|one|two|three|four|an?|other|another|type of|types of|set of|sets of|of your choice|your choice of|choose|either|plus)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  for (const [rx, token] of TOOL_KINDS)
    if (rx.test(text) || rx.test(t)) return token;
  return t;
}

/**
 * A printed tool sentence as grants: "any one tool proficiency" (a pick
 * from any tool), "one type of artisan's tools of your choice", "your
 * choice of the following: poisoner's kit, herbalism kit, or alchemist's
 * supplies", "disguise kit and one musical instrument". Null for what it
 * can't read.
 */
export function readToolProse(text: string): ProficiencyGrants | null {
  const t = untag(text)
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[.;]+$/, '')
    .replace(
      /,? (?:in which you gain expertise|and gain expertise with it)\b.*$/,
      '',
    )
    .replace(/^plus\s+/, '')
    .replace(/\(\w\)\s*/g, '')
    .trim();
  const out: ProficiencyGrants = { fixed: [], choose: [] };
  const countIn = (s: string) => {
    const m = /\b(two|three|four|\d+)\b/.exec(s);
    return m ? (COUNTS[m[1]] ?? (Number(m[1]) || 1)) : 1;
  };
  // "… of your choice from the following: A, B, or C", "one of: A, B".
  // "A, B, or C" is a choice of one of them.
  const list =
    /^(.*?)(?:from the following|one of|from)\s*[:,]\s*(.+)$/.exec(t) ??
    /^(.*?\byour choice of)\s+(.+\bor\b.+)$/.exec(t) ??
    /^()(.+,\s*or\s+.+)$/.exec(t);
  const parts = list
    ? [{ head: list[1], alts: list[2].split(/,\s*(?:or\s+|and\s+)?|\s+or\s+/) }]
    : t
        .split(/,\s*(?:and\s+)?|\s+and\s+/)
        .map((p) => ({ head: p, alts: p.split(/\s+or\s+/) }));
  for (const { head, alts } of parts) {
    const tokens = [...new Set(alts.map(toolToken).filter(Boolean))];
    if (!tokens.length) return null;
    const chosen =
      list || alts.length > 1 || tokens.some((x) => x.startsWith('*'));
    if (!chosen) {
      if (CHOICE_WORDS.test(head)) return null;
      out.fixed.push(tokens[0]);
    } else
      out.choose.push({ count: countIn(list ? head : alts[0]), from: tokens });
  }
  return out;
}

/** A class's tool proficiencies with its printed sentences read
 * (`readToolProse`), when the block has no structured `toolProficiencies`.
 * A sentence still unread stays noted. */
function withToolProse(
  r: ProficiencyReading,
  block: unknown,
): ProficiencyReading {
  const b = (block ?? {}) as Record<string, unknown>;
  if (Array.isArray(b.toolProficiencies) || !Array.isArray(b.tools)) return r;
  const tools: ProficiencyGrants = { fixed: [], choose: [] };
  const notes = r.notes.filter((n) => !n.startsWith('tools:'));
  for (const item of b.tools) {
    if (typeof item !== 'string') continue;
    const read = readToolProse(item);
    if (read) {
      tools.fixed.push(...read.fixed);
      tools.choose.push(...read.choose);
    } else notes.push(`tools: "${untag(item)}" isn't read`);
  }
  return { ...r, tools, notes };
}

// --- Starting equipment in prose ------------------------------------------

const QTY: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };

/** A kind of weapon or armor in words ("any simple weapon", "a martial
 * melee weapon", a `{@filter …|items|type=simple weapon}`), as the site's
 * `equipmentType`. */
function equipmentKind(text: string): string | undefined {
  const m =
    /\b(simple|martial)(?: (melee|ranged))? weapons?\b/.exec(text) ??
    /type=(simple|martial)(?: (melee|ranged))? weapon/.exec(text);
  if (m) {
    const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
    return `weapon${cap(m[1])}${m[2] ? cap(m[2]) : ''}`;
  }
  const armor = /^(light|medium|heavy) armor$/.exec(text);
  if (armor) return `armor${armor[1][0].toUpperCase()}${armor[1].slice(1)}`;
  if (/^(?:artisan'?s? tools?)$/.test(text)) return 'toolArtisan';
  if (/^(?:musical instruments?)$/.test(text)) return 'instrumentMusical';
  if (/^(?:gaming sets?)$/.test(text)) return 'setGaming';
  return undefined;
}

/** One piece of a printed equipment line ("two {@item dagger|phb|daggers}",
 * "any simple weapon", "10 gp") as a `defaultData` entry. */
function equipmentPiece(piece: string): unknown {
  let t = piece
    .replace(/^\s*(?:or|and)\s+/i, '')
    .replace(/\s*of your choice\s*$/i, '')
    .trim();
  const q = /^(a|an|one|any|two|three|four|five|\d+)\s+(?:set of\s+)?/i.exec(t);
  const word = q?.[1].toLowerCase() ?? '';
  const quantity = QTY[word] ?? (/^\d+$/.test(word) ? Number(word) : 1);
  if (q && !/^\d+$/.test(word)) t = t.slice(q[0].length);
  const coin = /^(\d+)\s*(gp|sp|cp)$/i.exec(untag(piece).trim());
  if (coin)
    return {
      value:
        Number(coin[1]) *
        ({ gp: 100, sp: 10, cp: 1 } as Record<string, number>)[
          coin[2].toLowerCase()
        ],
    };
  const item = /^\{@item ([^|}]+)(?:\|([^|}]*))?[^}]*\}$/i.exec(t);
  if (item)
    return {
      item: `${item[1].trim().toLowerCase()}${item[2] ? `|${item[2].trim()}` : ''}`,
      ...(quantity > 1 && { quantity }),
    };
  const kind = equipmentKind(
    (/^\{@filter [^}]*\}$/.test(t) ? t : untag(t)).toLowerCase(),
  );
  if (kind) return { equipmentType: kind, ...(quantity > 1 && { quantity }) };
  return { special: untag(piece).trim() };
}

/**
 * A 2014 class's printed starting equipment (`startingEquipment.default`,
 * when it has no `defaultData`) in the `defaultData` shape: a line per
 * group, "(a) X or (b) Y" a choice, "X, Y, and Z" all of them; tagged
 * items as items, "any simple weapon" as a kind, coin as coin, other words
 * as words.
 */
export function readDefaultEquipment(lines: unknown): unknown[] {
  if (!Array.isArray(lines)) return [];
  const out: unknown[] = [];
  for (const raw of lines) {
    if (typeof raw !== 'string') continue;
    // A tag holds no separators: hide them while splitting.
    const tags: string[] = [];
    const line = raw
      .replace(/\$(?=\{@)/g, '')
      .replace(/\{@[^{}]*\}/g, (m) => `\u0000${tags.push(m) - 1}\u0000`)
      .replace(/[.;]\s*$/, '');
    const back = (x: string) =>
      x.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => tags[Number(i)]);
    const options = line
      .split(/\(\s*[a-z]\s*\)/i)
      .map((x) =>
        x.replace(/^[\s,]*(?:or\b)?|[\s,]*(?:or)?[\s,]*$/gi, '').trim(),
      )
      .filter(Boolean);
    const marked = /\(\s*[a-z]\s*\)/i.test(line);
    const alts = marked ? options : [line];
    const pieces = (x: string) =>
      x
        .split(/,\s*(?:and\s+)?|\s+and\s+/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => equipmentPiece(back(p)));
    if (alts.length > 1)
      out.push(
        Object.fromEntries(
          alts.map((x, i) => [String.fromCharCode(97 + i), pieces(x)]),
        ),
      );
    else out.push({ _: pieces(alts[0] ?? '') });
  }
  return out;
}

// --- What a feature's own fields grant ------------------------------------

/**
 * What a class or subclass feature's structured fields grant, the way a
 * feat's or background's do: proficiencies (`skillProficiencies`,
 * `toolProficiencies`, `weaponProficiencies`, `armorProficiencies`,
 * `languageProficiencies`), saving throws (`savingThrowProficiencies`),
 * Expertise (`expertise`: skills and tools by name, or `anyProficientSkill`),
 * and resistances and immunities (`resist`, `immune`, `vulnerable`,
 * `conditionImmune`) as dnd5e trait keys. A conditional entry ("while
 * raging") is noted, not granted.
 */
export interface FeatureGrants {
  proficiencies: ProficiencyReading;
  saves: { fixed: Ability[]; choose: { count: number; from: Ability[] }[] };
  /** Skill and tool names; `*skill` and `*tool` are any proficient one. */
  expertise: { fixed: string[]; choose: { count: number; from: string[] }[] };
  /** Skills it gives proficiency in, or Expertise to who has that already:
   * a proficiency whose Expertise has an empty alternative ("[{ stealth }, {}]"). */
  upgrade: string[];
  /** Trait keys: "dr:fire", "ci:poisoned". */
  defenses: { grants: string[]; choices: { count: number; pool: string[] }[] };
  notes: string[];
}

/** 5etools' condition names that dnd5e spells another way. */
const CONDITION_KEYS: Record<string, string> = { disease: 'diseased' };

export function readFeatureGrants(rec: Entity): FeatureGrants {
  const notes: string[] = [];
  const list = (k: string): unknown[] =>
    Array.isArray(rec[k]) ? (rec[k] as unknown[]) : [];
  const proficiencies = readProficiencies({
    skills: rec.skillProficiencies,
    armorProficiencies: rec.armorProficiencies,
    weaponProficiencies: rec.weaponProficiencies,
    toolProficiencies: rec.toolProficiencies,
    languageProficiencies: rec.languageProficiencies,
  });
  notes.push(...proficiencies.notes);

  const saves: FeatureGrants['saves'] = { fixed: [], choose: [] };
  for (const o of list('savingThrowProficiencies')) {
    if (!o || typeof o !== 'object') continue;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (ABILITIES.has(k) && v === true) saves.fixed.push(k as Ability);
      else if (k === 'choose' && v && typeof v === 'object') {
        const c = v as Record<string, unknown>;
        const from = (Array.isArray(c.from) ? c.from : [])
          .map(String)
          .filter((a) => ABILITIES.has(a)) as Ability[];
        if (from.length)
          saves.choose.push({ count: Number(c.count) || 1, from });
      }
    }
  }

  const expertise: FeatureGrants['expertise'] = { fixed: [], choose: [] };
  for (const o of list('expertise')) {
    if (!o || typeof o !== 'object') continue;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      if (k === 'anyProficientSkill' || k === 'anyProficientTool')
        expertise.choose.push({
          count: Number(v) || 1,
          from: [k === 'anyProficientSkill' ? '*skill' : '*tool'],
        });
      else if (v === true) expertise.fixed.push(k.toLowerCase());
    }
  }

  // Several alternatives are one choice, when it comes to a number from all
  // of their names: "any two of your skills or tools", "Arcana or Religion".
  const ways = list('expertise').map((o) =>
    Object.entries((o ?? {}) as Record<string, unknown>)
      .filter(([, v]) => v === true || Number(v) > 0)
      .map(([k, v]) => ({
        name:
          { anyProficientSkill: '*skill', anyProficientTool: '*tool' }[k] ??
          k.toLowerCase(),
        count: Number(v),
      })),
  );
  const total = (w: (typeof ways)[number]) =>
    w.reduce((n, x) => n + x.count, 0);
  const count = ways.length > 1 ? total(ways[0]) : 0;
  if (
    count &&
    ways.every(
      (w) =>
        total(w) === count &&
        (count === 1 || w.every((x) => x.name.startsWith('*'))),
    )
  ) {
    expertise.fixed = [];
    expertise.choose = [
      { count, from: [...new Set(ways.flat().map((x) => x.name))] },
    ];
  }

  const upgrade = list('expertise').some(
    (o) => !!o && typeof o === 'object' && !Object.keys(o).length,
  )
    ? proficiencies.skills.fixed.filter((s) => expertise.fixed.includes(s))
    : [];
  const rest = (names: string[]) => names.filter((n) => !upgrade.includes(n));
  proficiencies.skills.fixed = rest(proficiencies.skills.fixed);
  expertise.fixed = rest(expertise.fixed);

  const defenses: FeatureGrants['defenses'] = { grants: [], choices: [] };
  for (const [field, prefix] of [
    ['resist', 'dr'],
    ['immune', 'di'],
    ['vulnerable', 'dv'],
    ['conditionImmune', 'ci'],
  ] as const) {
    const key = (x: unknown) => {
      const name = String(x).toLowerCase();
      return `${prefix}:${(prefix === 'ci' && CONDITION_KEYS[name]) || name}`;
    };
    for (const v of list(field)) {
      if (typeof v === 'string') defenses.grants.push(key(v));
      else if (
        v &&
        typeof v === 'object' &&
        Array.isArray(((v as Record<string, unknown>).choose as Entity)?.from)
      ) {
        const c = (v as Record<string, unknown>).choose as Record<
          string,
          unknown
        >;
        defenses.choices.push({
          count: Number(c.count) || 1,
          pool: (c.from as unknown[]).map(key),
        });
      } else
        notes.push(`${field}: a conditional or special entry isn't granted`);
    }
  }
  return { proficiencies, saves, expertise, upgrade, defenses, notes };
}
