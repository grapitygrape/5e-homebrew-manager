// Generated copy, edits will be replaced.
/**
 * src/foundry/read/proficiency.ts — the proficiencies an entity grants, as data.
 *
 * INTENT
 *   Classes, backgrounds, species and feats grant proficiencies the same few
 *   ways: a fixed set ("light armor, shields"), a choice from a list ("two of
 *   Acrobatics, Athletics, …"), or a choice from a category ("one artisan's
 *   tool of your choice"). `readProficiencies` reads a site proficiency block
 *   (a class's `startingProficiencies`, its multiclass `proficienciesGained`,
 *   a background's `skillProficiencies`…) into that shape, so a writer maps
 *   names to its own keys and never parses site markup.
 *
 * WHAT IT READS
 *   - The structured fields first (`armorProficiencies`, `weaponProficiencies`,
 *     `toolProficiencies`, `languageProficiencies`, and `skills`, which is
 *     always structured). The printed strings (`armor`, `weapons`, `tools`)
 *     are read only when there's no structured field beside them.
 *   - Names are lower case with tags removed: "thieves' tools", "hand crossbow".
 *   - Categories are `*` tokens: `*artisan`, `*instrument`, `*gaming`, `*any`,
 *     `*standard`, `*exotic`, and a weapon filter as `*martial:finesse;light`.
 *
 * REUSE NOTES
 *   - Pure. Several alternatives ("an artisan's tool or a musical instrument")
 *     become one choice from both pools when each is a single choice of the
 *     same count, and one choice of a name when each is a single name
 *     ("Draconic or Elvish"); otherwise the first is read and the rest are
 *     noted.
 */
import { untag } from './text.ts';

export interface ProficiencyChoice {
  count: number;
  from: string[];
}

export interface ProficiencyGrants {
  fixed: string[];
  choose: ProficiencyChoice[];
}

export type ProficiencyKind =
  'skills' | 'armor' | 'weapons' | 'tools' | 'languages';

export type ProficiencyReading = Record<ProficiencyKind, ProficiencyGrants> & {
  /** What was printed but couldn't be read. */
  notes: string[];
};

type Raw = Record<string, unknown>;

const empty = (): ProficiencyGrants => ({ fixed: [], choose: [] });

/** Structured keys that name a category rather than an item. */
const ANY_KEYS: Record<string, string> = {
  any: '*any',
  anyArtisansTool: '*artisan',
  anyMusicalInstrument: '*instrument',
  anyGamingSet: '*gaming',
  anyTool: '*any',
  anyStandard: '*standard',
  anyExotic: '*exotic',
  anyRare: '*exotic',
  anySkill: '*any',
  anyLanguage: '*any',
};

/** `{@item hand crossbow|phb|hand crossbows}` → "hand crossbow"; other text untagged. */
function itemName(text: string): string {
  const m = /^\s*\{@item ([^|}]+)[^}]*\}\s*$/.exec(text);
  return (m ? m[1] : untag(text)).trim().toLowerCase();
}

/** A site filter ("type=martial weapon|property=finesse;light") as a weapon category token. */
function weaponFilter(filter: string): string | null {
  const parts = Object.fromEntries(
    filter.split('|').map((p) => {
      const [k, v = ''] = p.split('=');
      return [k.trim().toLowerCase(), v.trim().toLowerCase()];
    }),
  );
  // "martial weapon;melee weapon;!ranged weapon" → "martial melee weapon"
  const kinds = (parts.type ?? '')
    .split(';')
    .map((t) => t.trim())
    .filter((t) => t && !t.startsWith('!'))
    .map((t) => t.replace(/ weapon$/, ''));
  const [, type, reach] =
    /^(simple|martial)(?: (ranged|melee))?$/.exec(kinds.join(' ')) ?? [];
  if (!type) return null;
  // dnd5e's list for it, unless properties narrow it further.
  if (reach) return parts.property ? null : `*${type}:${reach}`;
  const props = (parts.property ?? '')
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
    .sort();
  return props.length ? `*${type}:${props.join(';')}` : type;
}

/** One structured object ({ light: true, choose: {...}, anyArtisansTool: 1 }) as grants. */
function structured(obj: Raw, kind: ProficiencyKind): ProficiencyGrants {
  const out = empty();
  for (const [key, value] of Object.entries(obj)) {
    if (key === 'choose') {
      const c = (value ?? {}) as Raw;
      const from = Array.isArray(c.from)
        ? c.from.map(
            (x) =>
              ANY_KEYS[String(x)] ??
              // "smith's tools|phb" → "smith's tools"
              itemName(String(x).replace(/^([^{|]+)\|.*$/, '$1')),
          )
        : [];
      if (typeof c.fromFilter === 'string') {
        const token = weaponFilter(c.fromFilter);
        if (token) from.push(token);
      }
      if (from.length) out.choose.push({ count: Number(c.count ?? 1), from });
    } else if (key === 'all' && kind === 'weapons') {
      const token = weaponFilter(String((value as Raw)?.fromFilter ?? ''));
      if (token) out.fixed.push(token);
    } else if (key in ANY_KEYS) {
      out.choose.push({ count: Number(value) || 1, from: [ANY_KEYS[key]] });
    } else if (value === true) {
      // "dagger|phb" → "dagger"
      out.fixed.push(key.split('|')[0].trim().toLowerCase());
    }
  }
  return out;
}

/** Alternatives (an array of structured objects) as one set of grants. */
function alternatives(
  list: unknown[],
  kind: ProficiencyKind,
  notes: string[],
): ProficiencyGrants {
  const read = list
    .filter((x): x is Raw => !!x && typeof x === 'object')
    .map((x) => structured(x, kind));
  if (read.length <= 1) return read[0] ?? empty();
  // "One artisan's tool or one musical instrument": one choice from both pools.
  const single = read.every((r) => !r.fixed.length && r.choose.length === 1);
  const count = read[0].choose[0]?.count;
  if (single && read.every((r) => r.choose[0].count === count))
    return {
      fixed: [],
      choose: [{ count, from: read.flatMap((r) => r.choose[0].from) }],
    };
  // "Draconic or Elvish" (one name in each alternative): a choice of one.
  if (read.every((r) => r.fixed.length === 1 && !r.choose.length))
    return {
      fixed: [],
      choose: [{ count: 1, from: [...new Set(read.map((r) => r.fixed[0]))] }],
    };
  notes.push(`${kind}: only the first of ${read.length} alternatives was read`);
  return read[0];
}

/** Printed strings ("light", "{@item dagger|phb|daggers}") as grants; what isn't a name is noted. */
function printed(
  list: unknown[],
  kind: ProficiencyKind,
  notes: string[],
): ProficiencyGrants {
  const out = empty();
  for (const item of list) {
    if (item && typeof item === 'object') {
      // { proficiency: "shield", full: "shields (…)" } / { proficiency: "firearms", optional: true }
      const o = item as Raw;
      if (o.optional) {
        notes.push(`${kind}: optional "${String(o.proficiency)}" left out`);
        continue;
      }
      if (typeof o.proficiency === 'string')
        out.fixed.push(o.proficiency.toLowerCase());
      continue;
    }
    // "whip|phb" → "whip"
    const text = String(item).replace(/^([^{|]+)\|[^|\s]*$/, '$1');
    const filter = /\{@filter [^|}]*\|items\|([^}]*)\}/.exec(text);
    if (filter) {
      const token = weaponFilter(filter[1]);
      if (token) {
        out.fixed.push(token);
        continue;
      }
    }
    const name = itemName(text);
    // "melee simple", "martial ranged weapons"
    const reach =
      kind === 'weapons' &&
      /^(?=.*\b(simple|martial)\b)(?=.*\b(melee|ranged)\b)\w+ \w+(?: weapons?)?$/.exec(
        name,
      );
    if (reach) {
      out.fixed.push(`*${reach[1]}:${reach[2]}`);
      continue;
    }
    // A sentence ("one type of artisan's tools of your choice") isn't a name.
    if (/\b(of your choice|choose|any|one|two|three)\b/.test(name))
      notes.push(`${kind}: "${untag(text)}" isn't read`);
    else out.fixed.push(name);
  }
  return out;
}

/**
 * A site proficiency block as grants by kind. `block` is the object holding
 * `skills`, `armor`, `armorProficiencies`, … (any may be missing).
 */
export function readProficiencies(block: unknown): ProficiencyReading {
  const b = (block ?? {}) as Raw;
  const notes: string[] = [];
  const list = (k: string): unknown[] | null =>
    Array.isArray(b[k]) ? (b[k] as unknown[]) : null;
  const pick = (
    kind: ProficiencyKind,
    structuredKey: string,
    printedKey: string,
  ): ProficiencyGrants => {
    const s = list(structuredKey);
    if (s) return alternatives(s, kind, notes);
    const p = list(printedKey);
    return p ? printed(p, kind, notes) : empty();
  };
  return {
    skills: pick('skills', 'skills', 'skills'),
    armor: pick('armor', 'armorProficiencies', 'armor'),
    weapons: pick('weapons', 'weaponProficiencies', 'weapons'),
    tools: pick('tools', 'toolProficiencies', 'tools'),
    languages: pick('languages', 'languageProficiencies', 'languages'),
    notes,
  };
}
