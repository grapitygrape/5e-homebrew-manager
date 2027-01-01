// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/class-text.ts — what a class's description says beside
 * its lore: how to become one, its traits, and its table by level.
 *
 * INTENT
 *   dnd5e's 2014 classes print all of it in the description. Its 2024 ones
 *   print "Becoming a …" and link a journal page for the rest; a file has no
 *   such page, so the traits and the table stand under it. The facts and
 *   their wording are the class page's own (`class/format.ts`).
 */
import {
  sidebarSections,
  type ClassData,
  type ClassLine,
} from '../../class/format.ts';
import { unpackClassFeatureUid } from '../../class/resolve.ts';
import { toClassView } from '../../class/view.ts';
import type { Entry } from '../../core/types.ts';
import type { Entity } from '../entity.ts';
import type { Rules } from './rules.ts';

/** A class feature the table names, as its uid does. */
export interface NamedFeature {
  name: string;
  source: string;
  level: number;
}

const entries = (name: string, list: Entry[]): Entry =>
  ({ type: 'entries', name, entries: list }) as Entry;

const lineEntries = (l: ClassLine): Entry[] =>
  l.entries ?? [
    [l.label && `{@b ${l.label}}`, l.text].filter(Boolean).join(' '),
  ];

/** The class with its features by level, as the class page takes them. */
function withFeatures(
  rec: Entity,
  show: (f: NamedFeature, text: string) => string,
): ClassData {
  const byLevel: { name: string; gainSubclassFeature: boolean }[][] =
    Array.from({ length: 20 }, () => []);
  for (const ref of (rec.classFeatures as unknown[] | undefined) ?? []) {
    const o = (typeof ref === 'string' ? { classFeature: ref } : ref) as {
      classFeature?: unknown;
      gainSubclassFeature?: boolean;
      tableDisplayName?: string;
    };
    if (typeof o?.classFeature !== 'string') continue;
    const u = unpackClassFeatureUid(o.classFeature);
    byLevel[u.level - 1]?.push({
      name: show(u, o.tableDisplayName || u.displayText || u.name),
      gainSubclassFeature: !!o.gainSubclassFeature,
    });
  }
  return { ...rec, classFeatures: byLevel } as unknown as ClassData;
}

/** "a Tidecaller", "an Artificer". */
const withArticle = (name: string) =>
  `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

/** How a 2024 class says to take its first level, in either way. */
function becoming(rec: Entity, name: string, gained: ClassLine[]): Entry {
  const features = `Gain the ${name}'s level 1 features, which are listed in the ${name} Features table.`;
  const list = (items: Entry[]) => ({ type: 'list', items }) as Entry;
  const traits = [
    ...(rec.hd ? ['Hit Point Die'] : []),
    ...gained.filter((l) => l.label).map((l) => `${l.label} ${l.text}`),
  ];
  return entries(`Becoming ${withArticle(name)} …`, [
    entries('As a Level 1 Character', [
      list([`Gain all the traits in the Core ${name} Traits table.`, features]),
    ]),
    ...(rec.multiclassing
      ? [
          entries('As a Multiclass Character', [
            ...gained.filter((l) => !l.label).flatMap(lineEntries),
            list([
              ...(traits.length
                ? [
                    {
                      type: 'entries',
                      entries: [
                        `Gain the following traits from the Core ${name} Traits table:`,
                        list(traits),
                      ],
                    } as Entry,
                  ]
                : []),
              rec.casterProgression
                ? `${features} See the multiclassing rules to determine your available spell slots.`
                : features,
            ]),
          ]),
        ]
      : []),
  ]);
}

/** The traits as the 2024 rules print them: a table of two columns. */
function traitTable(name: string, lines: ClassLine[]): Entry {
  const row = (l: ClassLine): Entry[] => {
    if (!l.entries)
      return [`{@b ${(l.label ?? '').replace(/:$/, '')}}`, l.text ?? ''];
    // Its starting equipment, whose label leads its own text.
    const text = JSON.stringify(l.entries).replace(
      '{@b Starting Equipment:} ',
      '',
    );
    return [
      '{@b Starting Equipment}',
      { type: 'entries', entries: JSON.parse(text) } as Entry,
    ];
  };
  return {
    type: 'table',
    caption: `Core ${name} Traits`,
    colStyles: ['col-4', 'col-8'],
    rows: lines.map(row),
  } as unknown as Entry;
}

/** The class's table by level, with the titles over its own columns. */
function levelTable(cls: ClassData, caption: string): Entry {
  const { table } = toClassView(cls, { style: 'classic' });
  const head = (entry: string, width = 1) => ({
    type: 'cellHeader',
    entry,
    width,
  });
  const titled = table.groups.some((g) => g.title);
  return {
    type: 'table',
    caption,
    colLabelRows: [
      ...(titled
        ? [[head('', 3), ...table.groups.map((g) => head(g.title, g.span))]]
        : []),
      [
        'Level',
        'Proficiency Bonus',
        'Features',
        // A filter's tag is the site's: its words are the label.
        ...table.columns,
      ].map((c) => head(c)),
    ],
    colStyles: [
      'text-center',
      'text-center',
      '',
      ...table.columns.map(() => 'text-center'),
    ],
    rows: table.rows.map((r) => [
      String(r.level),
      r.pb,
      r.features.map((f) => f.name).join(', ') || '—',
      ...r.cells,
    ]),
  } as unknown as Entry;
}

/**
 * A class's description after its lore. `show` gives the table's text for a
 * feature, so the caller can link the ones that have a document.
 */
export function classEntries(
  rec: Entity,
  rules: Rules,
  show: (f: NamedFeature, text: string) => string,
): Entry[] {
  const name = String(rec.name ?? '');
  const cls = withFeatures(rec, show);
  const style = rules === '2024' ? 'one' : 'classic';
  const sections = sidebarSections(cls, style);
  const named = (key: string) => sections.find((s) => s.key === key);
  const table = (caption: string) =>
    (cls.classFeatures ?? []).some((l) => l.length) || cls.classTableGroups
      ? [levelTable(cls, caption)]
      : [];
  const before = ['groups', 'requirements'].flatMap((key) => {
    const s = named(key);
    return s ? [entries(s.title, s.lines.flatMap(lineEntries))] : [];
  });
  if (style === 'classic')
    return [
      ...before,
      `As ${withArticle(name.toLowerCase())}, you gain the following class features.`,
      ...sections
        .filter((s) => !['groups', 'requirements'].includes(s.key))
        .map((s) => entries(s.title, s.lines.flatMap(lineEntries))),
      ...table(`The ${name}`),
    ];
  return [
    ...before,
    becoming(rec, name, named('multiclassing')?.lines ?? []),
    traitTable(name, named('coreTraits')?.lines ?? []),
    ...table(`${name} Features`),
  ];
}
