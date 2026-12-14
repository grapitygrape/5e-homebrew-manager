// Generated copy, edits will be replaced.
/**
 * src/spell/sources.ts — the "Classes: …", "Subclasses: …", "Species: …"
 * lines under a spell: who gets it.
 *
 * Ported from upstream's spell page (js/render-spells.js
 * `_getCommonHtmlParts_from`) with its default settings: legacy lines hidden,
 * the rest shown. Entries come from the spell's own lists (homebrew writes
 * them inline) and from the site's generated spell source lookup (official
 * spells), merged once per name and source.
 */
import { isNonstandardSource, isPrereleaseSource } from '../core/sources.ts';
import { ascSort, ascSortLower } from '../core/sort.ts';
import type { SpellData } from './format.ts';

export type SourceLabel =
  | 'Groups'
  | 'Classes'
  | 'Subclasses'
  | 'Optional/Variant Classes'
  | 'Species'
  | 'Backgrounds'
  | 'Feats'
  | 'Other Options/Features';

export interface SourceRef {
  /** The inline tag that links it ("class", "race", …); null for none. */
  tag: string | null;
  name: string;
  source: string;
  /** Text to show when it isn't `name`. */
  display?: string;
  /** For a subclass line: the subclass, linked inside its class. */
  subclass?: { shortName: string; source: string };
}

export interface SourceLine {
  label: SourceLabel;
  refs: SourceRef[];
}

export interface NamedRef {
  name: string;
  source: string;
  definedInSource?: string;
}

export interface SubclassRef {
  class: { name: string; source: string; definedInSource?: string };
  subclass: {
    name: string;
    shortName?: string;
    source: string;
    subSubclass?: string;
  };
}

/** A spell's own source lists, as the data writes them. */
export interface SpellSourceProps {
  classes?: {
    fromClassList?: NamedRef[];
    fromClassListVariant?: NamedRef[];
    fromSubclass?: SubclassRef[];
  };
  races?: NamedRef[];
  backgrounds?: NamedRef[];
  feats?: NamedRef[];
  optionalfeatures?: NamedRef[];
  groups?: NamedRef[];
  // What the site's loaded homebrew adds, written beside the spell's own
  // lists by its spell pass; upstream's page shows both
  // (Renderer.spell.getCombinedClasses, getCombinedGeneric).
  _tmpClasses?: SpellSourceProps['classes'];
  _tmpRaces?: NamedRef[];
  _tmpBackgrounds?: NamedRef[];
  _tmpFeats?: NamedRef[];
  _tmpOptionalfeatures?: NamedRef[];
  _tmpGroups?: NamedRef[];
}

type ClassVal =
  true | { definedInSource?: string; definedInSources?: (string | null)[] };
type SubclassVal = { name: string; subSubclasses?: string[] };

/**
 * data/generated/gendata-spell-source-lookup.json:
 * lookup[spell source][spell name][kind][source][name], spell source and name
 * lowercased. Kinds: class and classVariant (values ClassVal), subclass
 * (lookup…subclass[class source][class name][subclass source][short name]),
 * race, background, feat, optionalfeature.
 */
export type SpellSourceLookup = Record<
  string,
  Record<
    string,
    {
      class?: Record<string, Record<string, ClassVal>>;
      classVariant?: Record<string, Record<string, ClassVal>>;
      subclass?: Record<
        string,
        Record<string, Record<string, Record<string, SubclassVal>>>
      >;
      [kind: string]: unknown;
    }
  >
>;

/**
 * data/generated/gendata-subclass-lookup.json:
 * [class source][class name][subclass source][key] = { name, isReprinted? }.
 */
export type SubclassLookup = Record<
  string,
  Record<
    string,
    Record<string, Record<string, { name: string; isReprinted?: boolean }>>
  >
>;

// --- upstream's sorts (SortUtil) ------------------------------------------------
const byNameThenSource = (a: NamedRef, b: NamedRef) =>
  ascSortLower(a.name, b.name) || ascSortLower(a.source, b.source);

// --- merging the spell's own lists with the lookup -----------------------------
const refKey = (r: NamedRef) => `${r.name}|${r.source}|${r.definedInSource}`;
const subKey = (r: SubclassRef) =>
  [
    r.class.name,
    r.class.source,
    r.subclass.name,
    r.subclass.source,
    r.subclass.subSubclass,
  ].join('|');

/** The spell's own list first, then the lookup's, each once. */
function merge<T>(own: T[] | undefined, more: T[], key: (t: T) => string) {
  const seen = new Set<string>();
  return [...(own ?? []), ...more].filter((t) => {
    const k = key(t);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** One entry per defined-in source, as DataUtil.spell._mutSpell_class. */
function fromClassLookup(
  bySource: Record<string, Record<string, ClassVal>> | undefined,
): NamedRef[] {
  return Object.entries(bySource ?? {}).flatMap(([source, names]) =>
    Object.entries(names).flatMap(([name, val]) => {
      if (val === true) return [{ name, source }];
      if (val.definedInSource)
        return [{ name, source, definedInSource: val.definedInSource }];
      return (val.definedInSources ?? []).map((d) =>
        d == null ? { name, source } : { name, source, definedInSource: d },
      );
    }),
  );
}

function fromSubclassLookup(
  bySource: NonNullable<SpellSourceLookup[string][string]['subclass']>,
): SubclassRef[] {
  return Object.entries(bySource).flatMap(([classSource, byClass]) =>
    Object.entries(byClass).flatMap(([className, bySubSource]) =>
      Object.entries(bySubSource).flatMap(([source, byName]) =>
        Object.entries(byName).flatMap(([shortName, val]) => {
          const ref = (subSubclass?: string): SubclassRef => ({
            class: { name: className, source: classSource },
            subclass: {
              name: val.name,
              shortName,
              source,
              ...(subSubclass ? { subSubclass } : {}),
            },
          });
          return val.subSubclasses?.length
            ? val.subSubclasses.map(ref)
            : [ref()];
        }),
      ),
    ),
  );
}

function fromGenericLookup(bySource: unknown): NamedRef[] {
  return Object.entries((bySource ?? {}) as Record<string, object>).flatMap(
    ([source, names]) => Object.keys(names).map((name) => ({ name, source })),
  );
}

// --- the lines -----------------------------------------------------------------
const named = (tag: string | null) => (r: NamedRef) => ({
  tag,
  name: r.name,
  source: r.source,
});

// Superseded playtest classes (Parser.spClassesToCurrentAndLegacy).
const isLegacyClass = (c: NamedRef) =>
  (c.name === 'Artificer' && c.source === 'UAArtificer') ||
  (c.name === 'Artificer (Revisited)' && c.source === 'UAArtificerRevisited');

// Parser._spSubclassesToCurrentAndLegacyFull.mapClassShortNameToMostRecent
const RENAMED: Record<string, string> = {
  'Favored Soul': 'Divine Soul',
  'Undying Light': 'Celestial',
  'Deep Stalker': 'Gloom Stalker',
};

/** Current subclasses, as upstream: reprinted ones and playtest versions of a
 * subclass already listed are legacy (hidden). Playtest ones go last. */
function currentSubclasses(
  subs: SubclassRef[],
  subclassLookup: SubclassLookup | undefined,
): SourceRef[] {
  const current: SubclassRef[] = [];
  const playtest: SubclassRef[] = [];
  const names = new Set<string>();
  const sorted = [...subs].sort(
    (a, b) =>
      ascSort(a.subclass.name, b.subclass.name) ||
      ascSort(a.class.name, b.class.name),
  );
  for (const s of sorted) {
    // Upstream looks this up by full name, so it only finds the entries
    // whose short name is the same.
    const known =
      subclassLookup?.[s.class.source]?.[s.class.name]?.[s.subclass.source]?.[
        s.subclass.name
      ];
    if (known?.isReprinted) continue;
    if (isNonstandardSource(s.subclass.source)) playtest.push(s);
    else {
      current.push(s);
      names.add(s.subclass.name);
    }
  }
  const cleanName = (n: string) => {
    const base = n.split('(')[0].trim().split(/v\d+/)[0].trim();
    return RENAMED[base] ?? base;
  };
  return [
    ...current,
    ...playtest.filter((s) => !names.has(cleanName(s.subclass.name))),
  ].map((s) => {
    const shortName = s.subclass.shortName ?? s.subclass.name;
    return {
      tag: 'class',
      name: s.class.name,
      source: s.class.source,
      display: `${shortName}${s.subclass.subSubclass ? ` (${s.subclass.subSubclass})` : ''}`,
      subclass: { shortName, source: s.subclass.source },
    };
  });
}

export function spellSources(
  spell: SpellData,
  {
    lookup,
    subclassLookup,
  }: { lookup?: SpellSourceLookup; subclassLookup?: SubclassLookup },
): SourceLine[] {
  const found =
    lookup?.[spell.source.toLowerCase()]?.[spell.name.toLowerCase()] ?? {};
  const both = <T>(a: T[] | undefined, b: T[] | undefined) => [
    ...(a ?? []),
    ...(b ?? []),
  ];
  const mine = spell.classes ?? {};
  const tmp = spell._tmpClasses ?? {};
  const own = {
    fromClassList: both(mine.fromClassList, tmp.fromClassList),
    fromClassListVariant: both(
      mine.fromClassListVariant,
      tmp.fromClassListVariant,
    ),
    fromSubclass: both(mine.fromSubclass, tmp.fromSubclass),
  };

  const classes = merge(
    own.fromClassList,
    fromClassLookup(found.class),
    refKey,
  );
  const variants = merge(
    own.fromClassListVariant,
    fromClassLookup(found.classVariant),
    refKey,
  );
  const subclasses = merge(
    own.fromSubclass,
    fromSubclassLookup(found.subclass ?? {}),
    subKey,
  );
  const generic = (mine: NamedRef[] | undefined, kind: string) =>
    merge(mine, fromGenericLookup(found[kind]), refKey).sort(byNameThenSource);
  const byName = (a: NamedRef, b: NamedRef) => ascSort(a.name, b.name);

  const lines: SourceLine[] = [
    {
      label: 'Groups',
      refs: both(spell.groups, spell._tmpGroups)
        .sort(byNameThenSource)
        .map(named(null)),
    },
    {
      label: 'Classes',
      refs: classes
        .filter((c) => !isLegacyClass(c))
        .sort(byName)
        .map(named('class')),
    },
    {
      label: 'Subclasses',
      refs: currentSubclasses(subclasses, subclassLookup),
    },
    {
      label: 'Optional/Variant Classes',
      refs: variants
        .filter((c) => !isPrereleaseSource(c.definedInSource))
        .sort(byName)
        .map(named('class')),
    },
    {
      label: 'Species',
      refs: generic(both(spell.races, spell._tmpRaces), 'race').map(
        named('race'),
      ),
    },
    {
      label: 'Backgrounds',
      refs: generic(
        both(spell.backgrounds, spell._tmpBackgrounds),
        'background',
      ).map(named('background')),
    },
    {
      label: 'Feats',
      refs: generic(both(spell.feats, spell._tmpFeats), 'feat').map(
        named('feat'),
      ),
    },
    {
      label: 'Other Options/Features',
      refs: generic(
        both(spell.optionalfeatures, spell._tmpOptionalfeatures),
        'optionalfeature',
      ).map(named('optfeature')),
    },
  ];
  return lines.filter((l) => l.refs.length);
}

/** Upstream adds this under any 5th-level-or-higher PHB Wizard spell. */
export function sourcesNote(spell: SpellData, lines: SourceLine[]) {
  const wizard = lines
    .find((l) => l.label === 'Classes')
    ?.refs.some((r) => r.name === 'Wizard' && r.source === 'PHB');
  return (spell.level ?? 0) >= 5 && wizard
    ? '{@italic Note: Both the {@class fighter||Fighter (Eldritch Knight)|eldritch knight} and the {@class rogue||Rogue (Arcane Trickster)|arcane trickster} spell lists include all {@class Wizard} spells. Spells of 5th level or higher may be cast with the aid of a spell scroll or similar.}'
    : '';
}

/** A source ref as inline-tagged text, linked the way upstream links it.
 * Upstream italicizes the subclass; we italicize its class instead, since
 * the subclass is what the line is about. The words are the same. */
export function sourceRefTagged(r: SourceRef): string {
  if (!r.tag) return r.name;
  if (r.subclass)
    return `{@class ${r.name}|${r.source}|${r.display}|${r.subclass.shortName}|${r.subclass.source}} {@italic {@class ${r.name}|${r.source}}}`;
  return `{@${r.tag} ${r.name}|${r.source}}`;
}
