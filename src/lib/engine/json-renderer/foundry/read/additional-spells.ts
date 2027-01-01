// Generated copy, edits will be replaced.
/**
 * src/foundry/read/additional-spells.ts — the spells a feat, species or
 * feature lets you cast, as data.
 *
 * INTENT
 *   The site writes them in `additionalSpells`: spells cast at will
 *   ("innate": a cantrip, "Mage Armor on yourself at will"), so many times
 *   a day or per rest, known, prepared, from a character level on, or
 *   chosen from a list. `readAdditionalSpells` reads them, so a writer can
 *   give each a way to cast it, and each choice a way to pick it.
 *
 * WHAT IT READS
 *   - One set at a time. Several sets are a choice of one ("Arid Land",
 *     "Polar Land"): `readAdditionalSpellSets` reads each;
 *     `readAdditionalSpells` reads the first and notes the rest.
 *   - `innate`, `known` and `prepared`, at every level key ("_" is from
 *     the start, a number is a character or class level), as `atWill`,
 *     `daily` (with how many, "1e" each), `rest` (a short or long rest),
 *     or a `pb` count (Proficiency Bonus times).
 *   - Choices: `{ choose: "level=0;1|class=Wizard|school=E", count: 2 }`
 *     as a filter (spell levels, class lists, schools), and
 *     `{ choose: { from: [...], count } }` as a list to pick from. Filter
 *     parts dnd5e can't restrict by (components, subclass lists) are kept
 *     in `other`.
 *   - `expanded`: spells added to a class's list, not granted. Named ones
 *     are read (by class level, or by spell level for "s1" keys); a whole
 *     list by filter ("all") is kept as its filter.
 *   - A homebrew class's own list (`readClassSpellList`): its
 *     `classSpells`, and the spells whose `classes.fromClassList` names it.
 *
 * REUSE NOTES
 *   - Pure.
 */
type Raw = Record<string, unknown>;

type SpellUse =
  /** `said`: the data has "will". A plain list only names the spells, and
   * creators often write one for spells cast once a rest. */
  | { kind: 'atWill'; said?: true }
  /** `limited`: so many casts in all, none of them regained (a charm's). */
  | {
      kind: 'daily' | 'rest' | 'limited';
      count: number | 'pb';
      each: boolean;
    }
  | { kind: 'ritual' };

export interface FeatureSpell {
  /** As written, lower case: "mage armor". */
  name: string;
  source?: string;
  /** The character level it comes at (0: from the start). */
  level: number;
  /** How it's cast: at will (or a known cantrip), so many a day or per rest. */
  use: SpellUse;
  /** Known or prepared rather than innate: cast with spell slots too. */
  slots: boolean;
  /** Learned, for a class that prepares from what it knows (a spellbook). */
  known?: true;
}

/** What a choice allows, from a filter string ("level=0;1|class=Wizard"). */
export interface SpellFilter {
  /** Spell levels allowed (0 is a cantrip); empty: any level. */
  levels: number[];
  /** Class spell lists, as identifiers ("wizard"). */
  classes: string[];
  /** dnd5e school keys ("evo"). */
  schools: string[];
  /** Parts dnd5e can't restrict by, as written ("components & miscellaneous=ritual"). */
  other: string[];
}

/** Spells the player picks: from a filter or from a list. */
export interface SpellChoice {
  /** The character or class level it comes at (0: from the start). */
  level: number;
  count: number;
  use: SpellUse;
  slots: boolean;
  /** `innate`, `known` or `prepared`, as the site groups it. */
  kind: 'innate' | 'known' | 'prepared';
  filter?: SpellFilter;
  from?: { name: string; source?: string }[];
}

/** Spells added to a class's list: named ones, and whole lists by filter. */
export interface ExpandedSpells {
  spells: { name: string; source?: string; spellLevel?: number }[];
  filters: SpellFilter[];
}

export interface AdditionalSpellsReading {
  /** The set's own name, when it has one ("Arid Land"). */
  name?: string;
  spells: FeatureSpell[];
  choices: SpellChoice[];
  /** The spellcasting ability, or the abilities to choose from ("int"…). */
  ability: string[];
  expanded?: ExpandedSpells;
  notes: string[];
}

/** "control flames|xge#c": a name, its source, and how it's cast ("#c" a
 * cantrip, "#2" at 2nd level), which isn't part of the source. */
const ref = (s: string) => {
  const [name, source] = s.split('#')[0].split('|');
  return {
    name: name.trim().toLowerCase(),
    ...(source && { source: source.trim().toLowerCase() }),
  };
};

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** The site's school letters as dnd5e's keys (psionics has none). */
const SCHOOLS: Record<string, string> = {
  a: 'abj',
  c: 'con',
  d: 'div',
  e: 'enc',
  v: 'evo',
  i: 'ill',
  n: 'nec',
  t: 'trs',
};

const identifier = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** A filter string ("level=0;1|class=Wizard|school=E") as what it allows. */
export function readSpellFilter(s: string): SpellFilter {
  const out: SpellFilter = { levels: [], classes: [], schools: [], other: [] };
  for (const part of s.split('|')) {
    if (!part.trim()) continue;
    const eq = part.indexOf('=');
    const key = (eq < 0 ? part : part.slice(0, eq)).trim().toLowerCase();
    const values = (eq < 0 ? '' : part.slice(eq + 1))
      .split(';')
      .map((v) => v.trim())
      .filter(Boolean);
    const negated = values.some((v) => v.startsWith('!'));
    if (key === 'level' && !negated) {
      const levels = values.map((v) => Number.parseInt(v, 10));
      if (levels.every(Number.isFinite)) {
        out.levels = [...new Set(levels)].sort((a, b) => a - b);
        continue;
      }
    } else if (key === 'class' && !negated) {
      out.classes = values.map(identifier);
      continue;
    } else if (key === 'school' && !negated) {
      const schools = values.map((v) => SCHOOLS[v.toLowerCase()]);
      if (schools.every(Boolean)) {
        out.schools = schools;
        continue;
      }
    }
    out.other.push(part.trim());
  }
  return out;
}

/** Every set in a record's `additionalSpells`, each read on its own. */
export function readAdditionalSpellSets(rec: Raw): AdditionalSpellsReading[] {
  const blocks = (
    Array.isArray(rec.additionalSpells) ? rec.additionalSpells : []
  ).filter((b): b is Raw => !!b && typeof b === 'object');
  return blocks.map(readSet);
}

/** The first set of a record's `additionalSpells` (several are a choice: noted). */
export function readAdditionalSpells(rec: Raw): AdditionalSpellsReading {
  const sets = readAdditionalSpellSets(rec);
  if (!sets.length) return { spells: [], choices: [], ability: [], notes: [] };
  const [first] = sets;
  if (sets.length > 1)
    first.notes.unshift(
      `additionalSpells: a choice of ${sets.length} sets; the first is read`,
    );
  return first;
}

function readSet(block: Raw): AdditionalSpellsReading {
  const notes: string[] = [];
  const spells: FeatureSpell[] = [];
  const choices: SpellChoice[] = [];
  let unread = 0;
  const add = (
    list: unknown,
    level: number,
    use: SpellUse,
    kind: SpellChoice['kind'],
  ) => {
    const slots = kind !== 'innate';
    for (const x of Array.isArray(list) ? list : []) {
      if (typeof x === 'string') {
        spells.push({
          ...ref(x),
          level,
          use,
          slots,
          ...(kind === 'known' && { known: true }),
        });
        continue;
      }
      const o = (x ?? {}) as Raw;
      const count = Number.isInteger(o.count) ? Number(o.count) : 1;
      const c = o.choose;
      if (typeof c === 'string')
        choices.push({
          level,
          count,
          use,
          slots,
          kind,
          filter: readSpellFilter(c),
        });
      else if (c && typeof c === 'object' && Array.isArray((c as Raw).from)) {
        const from = ((c as Raw).from as unknown[])
          .filter((s): s is string => typeof s === 'string')
          .map(ref);
        const n = Number.isInteger((c as Raw).count)
          ? Number((c as Raw).count)
          : count;
        choices.push({ level, count: n, use, slots, kind, from });
      } else unread++;
    }
  };
  const ab = block.ability as unknown;
  const ability = (
    typeof ab === 'string'
      ? [ab]
      : Array.isArray((ab as Raw | undefined)?.choose)
        ? ((ab as Raw).choose as unknown[]).map(String)
        : []
  ).filter((a) => ABILITIES.includes(a));
  for (const kind of ['innate', 'known', 'prepared'] as const) {
    const byLevel = (block[kind] ?? {}) as Raw;
    for (const [key, v] of Object.entries(byLevel)) {
      const level = key === '_' ? 0 : Number.parseInt(key, 10);
      if (!Number.isFinite(level)) continue; // "s1"…: by spell level, a list
      if (Array.isArray(v)) {
        add(v, level, { kind: 'atWill' }, kind);
        continue;
      }
      const o = (v ?? {}) as Raw;
      add(o.will, level, { kind: 'atWill', said: true }, kind);
      add(o._, level, { kind: 'atWill' }, kind);
      add(o.ritual, level, { kind: 'ritual' }, kind);
      for (const period of ['daily', 'rest', 'limited'] as const)
        for (const [n, list] of Object.entries((o[period] ?? {}) as Raw)) {
          const count = n === 'pb' ? 'pb' : Number.parseInt(n, 10);
          if (count !== 'pb' && !Number.isFinite(count)) continue;
          add(
            list,
            level,
            { kind: period, count, each: n.endsWith('e') },
            kind,
          );
        }
      for (const k of Object.keys(o))
        if (!['will', '_', 'ritual', 'daily', 'rest', 'limited'].includes(k))
          notes.push(`additionalSpells: "${k}" spells aren't read`);
    }
  }
  if (unread)
    notes.push(`additionalSpells: ${unread} spell entries aren't read`);
  // From the start first, then by the level they come at.
  spells.sort((a, b) => a.level - b.level);
  choices.sort((a, b) => a.level - b.level);
  const expanded = readExpanded(block.expanded);
  return {
    ...(typeof block.name === 'string' && { name: block.name }),
    spells,
    choices,
    ability,
    ...(expanded && { expanded }),
    notes,
  };
}

/** `expanded`: { "s1": ["faerie fire"], "3": [{ all: "level=0|class=Wizard" }] }. */
function readExpanded(v: unknown): ExpandedSpells | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const out: ExpandedSpells = { spells: [], filters: [] };
  for (const [key, list] of Object.entries(v as Raw)) {
    const spellLevel = /^s(\d)$/.exec(key)?.[1];
    for (const x of Array.isArray(list) ? list : []) {
      if (typeof x === 'string')
        out.spells.push({
          ...ref(x),
          ...(spellLevel != null && { spellLevel: Number(spellLevel) }),
        });
      else if (typeof (x as Raw)?.all === 'string')
        out.filters.push(readSpellFilter(String((x as Raw).all)));
    }
  }
  return out.spells.length || out.filters.length ? out : undefined;
}

/** A spell a list names: its name and source as `ref` gives them, and its
 * spell level when the file's own spell says it. */
type ListedSpell = ExpandedSpells['spells'][number];

/**
 * A homebrew class's own spell list: the spells its `classSpells` names
 * ("acid splash", "acid burn|mybook"; the PHB when no source is given, as
 * the schema says) and the file's spells whose `classes.fromClassList`
 * names the class. A list it borrows whole (another class's or subclass's,
 * a group's) isn't listed: noted. Levels come from the file's spells.
 */
export function readClassSpellList(
  cls: Raw,
  spells: Raw[],
): { spells: ListedSpell[]; notes: string[] } {
  const notes: string[] = [];
  const lower = (v: unknown) =>
    String(v ?? '')
      .trim()
      .toLowerCase();
  const own = new Map<string, Raw>();
  for (const s of spells) own.set(`${lower(s.name)}|${lower(s.source)}`, s);
  const out = new Map<string, ListedSpell>();
  const add = (name: string, source: string) => {
    const key = `${name}|${source}`;
    if (out.has(key)) return;
    const rec = own.get(key);
    out.set(key, {
      name,
      source,
      ...(typeof rec?.level === 'number' && { spellLevel: rec.level }),
    });
  };
  for (const x of Array.isArray(cls.classSpells) ? cls.classSpells : []) {
    if (typeof x === 'string') {
      const r = ref(x);
      add(r.name, r.source ?? 'phb');
    } else if (x && typeof x === 'object') {
      const o = x as Raw;
      const whose = o.subclassName
        ? `the ${String(o.subclassName)} subclass's`
        : o.className
          ? `the ${String(o.className)} class's`
          : o.groupName
            ? `the ${String(o.groupName)} group's`
            : 'another';
      notes.push(`classSpells: ${whose} whole list isn't listed`);
    }
  }
  const name = lower(cls.name);
  const source = lower(cls.source);
  for (const s of spells) {
    const from = (s.classes as Raw | undefined)?.fromClassList;
    if (
      Array.isArray(from) &&
      from.some(
        (c) =>
          lower((c as Raw)?.name) === name &&
          (!(c as Raw)?.source || lower((c as Raw).source) === source),
      )
    )
      add(lower(s.name), lower(s.source));
  }
  return { spells: [...out.values()], notes };
}

/**
 * Sets that differ only in the class list their choices come from ("two
 * Cleric cantrips and one 1st-level Cleric spell", the same for Druid and
 * Wizard) as one set choosing from every list, as dnd5e writes such a
 * feat; null when the sets differ in anything else. The player can then
 * mix lists (noted).
 */
export function mergeSpellSets(
  sets: AdditionalSpellsReading[],
): AdditionalSpellsReading | null {
  if (sets.length < 2) return null;
  const shape = (s: AdditionalSpellsReading) =>
    JSON.stringify({
      ...s,
      name: undefined,
      notes: undefined,
      choices: s.choices.map((c) => ({
        ...c,
        filter: c.filter && { ...c.filter, classes: undefined },
      })),
    });
  const [first, ...rest] = sets;
  if (
    !first.choices.length ||
    first.choices.some((c) => !c.filter?.classes.length) ||
    rest.some((s) => shape(s) !== shape(first))
  )
    return null;
  return {
    spells: first.spells,
    ability: first.ability,
    ...(first.expanded && { expanded: first.expanded }),
    choices: first.choices.map((c, i) => ({
      ...c,
      filter: {
        ...c.filter!,
        classes: [
          ...new Set(sets.flatMap((s) => s.choices[i].filter!.classes)),
        ],
      },
    })),
    notes: [
      ...new Set(sets.flatMap((s) => s.notes)),
      `additionalSpells: ${sets.length} sets that differ only in their class list are one choice from every list, so the player can mix lists`,
    ],
  };
}
