// Generated copy of 5etools-rebuild src/core/prerequisite.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/prerequisite.ts — a record's or an entry's `prerequisite` in
 * upstream's wording ("Prerequisite: Level 5+ Warlock, {@spell Eldritch
 * Blast} Cantrip"), as a tagged string.
 *
 * Ported from upstream's Renderer.utils.prerequisite.getEntry (not its list
 * mode): shared parts, notes, the common suffix and the joiners as there.
 * Every key upstream knows is ported except `itemType` and `itemProperty`,
 * which need the item type and property lists (no feat, optional feature
 * or class feature uses them); those, and any key upstream doesn't know,
 * throw, as upstream does.
 */
import { ascSortAtts, attAbvToFull } from './ability.ts';
import { alignmentListToFull } from './alignment.ts';
import { toTitleCase } from './case.ts';
import { getArticle, numberToText } from './number.ts';
import { joinConjunct, ordinalForm } from './proficiency.ts';

export type Prerequisite = Record<string, unknown>;

export interface PrerequisiteOptions {
  style: 'classic' | 'one';
  /** Leave off the "Prerequisite: " lead-in. */
  isSkipPrefix?: boolean;
  /** Feat category names beyond the site's (a homebrew file's
   * `_meta.featCategories`: code → name), as upstream's
   * Parser.featCategoryToFull reads them. */
  featCategories?: Record<string, string>;
}

/** Parser.FEAT_CATEGORY_TO_FULL. */
export const FEAT_CATEGORY_TO_FULL: Record<string, string> = {
  D: 'Dragonmark',
  DG: 'Dark Gift',
  G: 'General',
  O: 'Origin',
  FS: 'Fighting Style',
  'FS:P': 'Fighting Style Replacement (Paladin)',
  'FS:R': 'Fighting Style Replacement (Ranger)',
  EB: 'Epic Boon',
};

/** Parser.featCategoryToFull: the site's name, else `extra`'s (homebrew
 * `_meta.featCategories`), else the code itself. */
export const featCategoryToFull = (
  category: string,
  extra?: Record<string, string>,
): string => FEAT_CATEGORY_TO_FULL[category] ?? extra?.[category] ?? category;

// Upstream's order of keys within one prerequisite.
const WEIGHTS: Record<string, number> = Object.fromEntries(
  [
    'level',
    'pact',
    'patron',
    'spell',
    'race',
    'alignment',
    'ability',
    'proficiency',
    'expertise',
    'spellcasting',
    'spellcasting2020',
    'spellcastingFeature',
    'spellcastingPrepared',
    'spellcastingFocus',
    'psionics',
    'feature',
    'feat',
    'featCategory',
    'optionalfeature',
    'background',
    'item',
    'itemType',
    'itemProperty',
    'campaign',
    'culture',
    'group',
    'other',
    'otherSummary',
    'exclusiveFeatCategory',
  ].map((k, i) => [k, i]),
);

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** CollectionUtil.deepEquals, for JSON data. */
function deepEquals(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => deepEquals(x, b[i]))
    );
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a);
    return (
      ka.length === Object.keys(b).length &&
      ka.every((k) => k in b && deepEquals(a[k], b[k]))
    );
  }
  return false;
}

/** CollectionUtil.objectIntersect. */
function objectIntersect(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const v = deepEquals(a[k], b[k])
      ? a[k]
      : isObj(a[k]) && isObj(b[k])
        ? objectIntersect(a[k], b[k])
        : undefined;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** MiscUtil.findCommonSuffix with word boundaries. */
function commonSuffix(list: string[]): string {
  let tks: string[] | null = null;
  let lenMax = -1;
  for (const str of list) {
    lenMax = Math.max(lenMax, str.length);
    const words = str.split(' ').reverse();
    if (tks == null) {
      tks = [...words];
      continue;
    }
    const minLen = Math.min(words.length, tks.length);
    while (tks.length > minLen) tks.pop();
    for (let i = 0; i < minLen; ++i)
      if (tks[i] !== words[i]) {
        tks = tks.slice(0, i);
        break;
      }
  }
  if (!tks?.length) return '';
  const out = [...tks].reverse().join(' ');
  return out.length === lenMax ? out : ` ${out}`;
}

type Part = (
  v: never,
  style: PrerequisiteOptions['style'],
  opts: PrerequisiteOptions,
) => string;

interface LevelReq {
  level: number;
  class?: { name: string; visible?: boolean; visibleStats?: boolean };
  subclass?: { name: string; visible?: boolean; visibleStats?: boolean };
}

const level = (v: number | LevelReq, style: string) => {
  const lvl = (n: number) =>
    style === 'classic' ? `${ordinalForm(n)} level` : `Level ${n}+`;
  if (typeof v === 'number') return lvl(v);
  if (!v.class && !v.subclass) return lvl(v.level);
  // The "implicit" 1st level stays hidden.
  const levelVisible = v.level !== 1;
  const subclassVisible = !!(v.subclass?.visible || v.subclass?.visibleStats);
  const classVisible =
    !!v.class && !!(v.class.visible || subclassVisible || v.class.visibleStats);
  // Upstream leads with a space here too, which HTML swallows.
  const classPart =
    classVisible && subclassVisible
      ? `${v.class!.name} (${v.subclass!.name})`
      : classVisible
        ? v.class!.name
        : subclassVisible
          ? `<remember to insert class name here> (${v.subclass!.name})`
          : '';
  return [levelVisible ? lvl(v.level) : '', classPart]
    .filter(Boolean)
    .join(' ');
};

const PACTS: Record<string, string> = {
  Chain: 'Pact of the Chain',
  Tome: 'Pact of the Tome',
  Blade: 'Pact of the Blade',
  Talisman: 'Pact of the Talisman',
};

type SpellReq = string | { entry: string; choose: string };

interface NamedReq {
  name: string;
  subrace?: string;
  displayEntry?: string;
}

/** _getEntry_ability: `v` is OR'd, each object's abilities AND'd. */
function ability(v: Record<string, number>[], style: string): string {
  let hadMultipleInner = false;
  let hadMultiMultipleInner = false;
  let allValuesEqual: number | null = null;
  outer: for (const abMeta of v)
    for (const req of Object.values(abMeta)) {
      if (allValuesEqual == null) allValuesEqual = req;
      else if (req !== allValuesEqual) {
        allValuesEqual = null;
        break outer;
      }
    }
  const higher = style === 'classic' ? ' or higher' : '+';
  const options = v.map((abMeta) => {
    if (allValuesEqual) {
      const abs = Object.keys(abMeta);
      hadMultipleInner ||= abs.length > 1;
      return joinConjunct(abs.map(attAbvToFull), ', ', ' and ');
    }
    const groups: Record<string, string[]> = {};
    for (const [ab, req] of Object.entries(abMeta))
      (groups[req] ||= []).push(ab);
    let isMulti = false;
    const byScore = Object.entries(groups)
      .sort(([a], [b]) => Number(b) - Number(a))
      .map(([req, abs]) => {
        hadMultipleInner ||= abs.length > 1;
        if (abs.length > 1) hadMultiMultipleInner = isMulti = true;
        abs = [...abs].sort(ascSortAtts);
        return `${joinConjunct(abs.map(attAbvToFull), ', ', ' and ')} ${req}${higher}`;
      });
    return isMulti
      ? joinConjunct(byScore, '; ', ' and ')
      : joinConjunct(byScore, ', ', ' and ');
  });
  const isComplex =
    hadMultiMultipleInner || hadMultipleInner || allValuesEqual == null;
  const joined = joinConjunct(
    options,
    hadMultiMultipleInner ? ' - ' : hadMultipleInner ? '; ' : ', ',
    isComplex ? ' {@i or} ' : ' or ',
  );
  return `${joined}${allValuesEqual != null ? ` ${allValuesEqual}${higher}` : ''}`;
}

/** _getEntry_proficiency. */
function proficiency(v: Record<string, unknown>[], style: string): string {
  if (v.length > 1 && v.every((obj) => Object.keys(obj).length === 1)) {
    for (const prop of ['weapon', 'weaponGroup', 'skill', 'tool']) {
      const isList = prop === 'skill' || prop === 'tool';
      if (
        !v.every((obj) =>
          isList
            ? Array.isArray(obj[prop]) && (obj[prop] as unknown[]).length === 1
            : typeof obj[prop] === 'string',
        )
      )
        continue;
      const vals = v.map((obj) =>
        isList ? String((obj[prop] as unknown[])[0]) : String(obj[prop]),
      );
      const or = (list: string[]) => joinConjunct(list, ', ', ' or ');
      switch (prop) {
        case 'weapon':
          return `Proficiency with a ${or(vals)} weapon`;
        case 'weaponGroup':
          return `${or(vals.map(toTitleCase))} Weapon Proficiency`;
        case 'skill':
          return `Proficiency in the ${or(vals.map((s) => `{@skill ${toTitleCase(s)}}`))} skill`;
        default:
          return `Proficiency with ${or(vals.map(toTitleCase))}`;
      }
    }
  }
  const parts = v.map((obj) =>
    joinConjunct(
      Object.entries(obj).map(([type, prof]) => {
        switch (type) {
          case 'armor': {
            const p = String(prof);
            if (p === 'shield')
              return style === 'classic'
                ? `Proficiency with ${p}s`
                : `${toTitleCase(p)} Training`;
            return style === 'classic'
              ? `Proficiency with ${p} armor`
              : `${toTitleCase(p)} Armor Training`;
          }
          case 'weapon':
            return `Proficiency with a ${prof} weapon`;
          case 'weaponGroup':
            return `${toTitleCase(String(prof))} Weapon Proficiency`;
          case 'skill': {
            if (prof === true) return 'Proficiency in a skill';
            const list = prof as string[];
            return `Proficiency in the ${joinConjunct(
              list.map((s) => `{@skill ${toTitleCase(s)}}`),
              ', ',
              ' and ',
            )} skill${list.length === 1 ? '' : 's'}`;
          }
          case 'tool': {
            if (prof === true) return 'Proficiency with a Tool';
            return `Proficiency with ${joinConjunct((prof as string[]).map(toTitleCase), ', ', ' and ')}`;
          }
          default:
            throw new Error(`Unhandled proficiency type: "${type}"`);
        }
      }),
      ', ',
      ' and ',
    ),
  );
  return joinConjunct(parts, ', ', ' or ');
}

const SCF_TYPE_TO_NAME: Record<string, string> = {
  arcane: 'Arcane Focus',
  druid: 'Druidic Focus',
  holy: 'Holy Symbol',
  artisansTool: 'Artisan’s Tools',
};

/** _getEntry_spellcastingFocus. */
function spellcastingFocus(v: true | string[], style: string): string {
  const suffix =
    style === 'classic'
      ? 'spellcasting focus'
      : '{@variantrule Spellcasting Focus|XPHB}';
  if (v === true) return `Ability to use a ${suffix}`;
  const xphb = style === 'classic' ? '' : '|XPHB';
  const scf = joinConjunct(
    v.map((s, i) => {
      const name = SCF_TYPE_TO_NAME[s];
      if (!i) {
        const a = getArticle(name || s);
        return name ? `${a} {@item ${name}${xphb}}` : `${a} ${s}`;
      }
      return name ? `{@item ${name}${xphb}}` : s;
    }),
    ', ',
    ' or ',
  );
  return `Ability to use ${scf} as a ${suffix}`;
}

const uidTags = (tag: string) => (v: string[], style: string) =>
  joinConjunct(
    v.map((uid) => {
      const u =
        style === 'classic'
          ? uid
          : uid
              .split('|')
              .map((pt, i) => (i === 0 ? toTitleCase(pt) : pt))
              .join('|');
      return `{@${tag} ${u}}`;
    }),
    ', ',
    ' or ',
  );

const PARTS: Record<string, Part> = {
  level: level as Part,
  pact: ((v: string) => PACTS[v] ?? v) as Part,
  patron: ((v: string) => `${v} patron`) as Part,
  spell: ((v: SpellReq[]) =>
    joinConjunct(
      v.map((sp) => {
        if (typeof sp !== 'string')
          return `{@filter ${sp.entry}|spells|${sp.choose}}`;
        const [name, suffix] = sp.split('#');
        if (!suffix) return `{@spell ${sp}}`;
        if (suffix === 'c') return `{@spell ${name}} cantrip`;
        if (suffix === 'x')
          return '{@spell hex} spell or a warlock feature that curses';
        return sp;
      }),
      ', ',
      ' or ',
    )) as Part,
  feat: uidTags('feat') as Part,
  optionalfeature: uidTags('optfeature') as Part,
  feature: ((v: string[], style: string) => {
    const names = joinConjunct(v, ', ', ' or ');
    return style === 'classic'
      ? names
      : `${names} Feature${v.length === 1 ? '' : 's'}`;
  }) as Part,
  item: ((v: string[]) => joinConjunct(v, ', ', ' or ')) as Part,
  otherSummary: ((v: { entry: string }) => v.entry) as Part,
  other: ((v: string) => v) as Part,
  featCategory: ((
    v: (string | { category: string; count: number })[],
    _s: string,
    o: PrerequisiteOptions,
  ) => {
    const types = joinConjunct(
      v.map((c) =>
        typeof c === 'string'
          ? featCategoryToFull(c, o.featCategories)
          : `${numberToText(c.count)} ${featCategoryToFull(c.category, o.featCategories)}`,
      ),
      ', ',
      ' or ',
    );
    return `Any ${types} Feat${typeof v.at(-1) !== 'string' ? 's' : ''}`;
  }) as Part,
  exclusiveFeatCategory: ((v: string[], _s: string, o: PrerequisiteOptions) =>
    `Can't Have Another ${joinConjunct(
      v.map((c) => featCategoryToFull(c, o.featCategories)),
      ', ',
      ' or ',
    )} Feat`) as Part,
  race: ((v: NamedReq[], style: string) =>
    `${joinConjunct(
      v.map((it, i) => {
        const name = it.displayEntry
          ? it.displayEntry
          : i === 0 || style !== 'classic'
            ? toTitleCase(it.name)
            : it.name;
        return `${name}${it.subrace != null ? ` (${it.subrace})` : ''}`;
      }),
      ', ',
      ' or ',
    )}${style === 'one' ? ' Species' : ''}`) as Part,
  background: ((v: NamedReq[], style: string) =>
    joinConjunct(
      v.map((it, i) =>
        it.displayEntry
          ? it.displayEntry
          : i === 0 || style !== 'classic'
            ? toTitleCase(it.name)
            : it.name,
      ),
      ', ',
      ' or ',
    )) as Part,
  ability: ability as Part,
  proficiency: proficiency as Part,
  expertise: ((v: Record<string, unknown>[]) =>
    joinConjunct(
      v.map((obj) =>
        Object.entries(obj).map(([type, prof]) => {
          if (type !== 'skill')
            throw new Error(`Unhandled expertise type: "${type}"`);
          return prof === true
            ? 'Expertise in a skill'
            : `Expertise in ${toTitleCase(String(prof))}`;
        }),
      ) as unknown as string[],
      ', ',
      ' or ',
    )) as Part,
  spellcasting: (() => 'The ability to cast at least one spell') as Part,
  spellcasting2020: ((_v: unknown, style: string) =>
    style === 'classic'
      ? 'Spellcasting or Pact Magic feature'
      : 'Spellcasting or Pact Magic Feature') as Part,
  spellcastingFeature: (() => 'Spellcasting Feature') as Part,
  spellcastingPrepared: (() =>
    'Spellcasting feature from a class that prepares spells') as Part,
  spellcastingFocus: spellcastingFocus as Part,
  psionics: (() => 'Psionic Talent feature or Wild Talent feat') as Part,
  alignment: ((v: unknown[]) => alignmentListToFull(v)) as Part,
  campaign: ((v: string[]) =>
    `${joinConjunct(v, ', ', ' or ')} Campaign`) as Part,
  culture: ((v: string[]) =>
    `${joinConjunct(v, ', ', ' or ')} Culture`) as Part,
  membership: ((v: string[]) =>
    `Membership in the ${joinConjunct(v, ', ', ' or ')}`) as Part,
  group: ((v: string[]) =>
    `${joinConjunct(v.map(toTitleCase), ', ', ' or ')} Group`) as Part,
};

/** Renderer.utils.prerequisite.getEntry, outside list mode. */
export function prerequisiteText(
  prerequisites: Prerequisite[] | Prerequisite | undefined,
  opts: PrerequisiteOptions,
): string {
  const list = prerequisites ? [prerequisites].flat() : [];
  if (!list.length) return '';
  const { style, isSkipPrefix = false } = opts;

  const shared: Prerequisite =
    list.length === 1
      ? {}
      : Object.fromEntries(
          Object.entries(list.slice(1).reduce(objectIntersect, list[0])).filter(
            ([k, v]) => list.every((pre) => deepEquals(pre[k], v)),
          ),
        );
  const sharedText = Object.keys(shared).length
    ? prerequisiteText([shared], { ...opts, isSkipPrefix: true })
    : null;

  let count = 0;
  let hasNote = false;
  const choices = list
    .map((pr) => {
      const note = typeof pr.note === 'string' && pr.note ? pr.note : null;
      if (note) hasNote = true;
      const parts = Object.entries(pr)
        .filter(([k]) => !(k in shared))
        .sort(([a], [b]) => WEIGHTS[a] - WEIGHTS[b])
        .map(([k, v]) => {
          if (k === 'note') return '';
          count += 1;
          const part = PARTS[k];
          if (!part) throw new Error(`Unhandled prerequisite: ${k}`);
          return part(v as never, style, opts);
        })
        .filter(Boolean);
      const joined = parts.join(
        parts.some((p) => / or /.test(p)) ? '; ' : ', ',
      );
      return [joined, note].filter(Boolean).join('. ');
    })
    .filter(Boolean);

  if (!choices.length && !sharedText) return '';

  const suffix = commonSuffix(choices);
  const trimmed = suffix
    ? choices.map((c) => c.slice(0, -suffix.length))
    : choices;
  const joinedChoices =
    (hasNote
      ? trimmed.join(' Or, ')
      : joinConjunct(
          trimmed,
          trimmed.some((c) => / or /.test(c)) ? '; ' : ', ',
          ' or ',
        )) + suffix;

  const prefix = isSkipPrefix ? '' : `Prerequisite${count === 1 ? '' : 's'}: `;
  const both = [sharedText, joinedChoices].filter(Boolean) as string[];
  if (both.length < 2) return `${prefix}${both.join(', ')}`;
  const joiner = both.some((p) => p.includes(','))
    ? both.some((p) => p.includes(';'))
      ? '; plus '
      : '; '
    : ', ';
  return `${prefix}${both.join(joiner)}`;
}
