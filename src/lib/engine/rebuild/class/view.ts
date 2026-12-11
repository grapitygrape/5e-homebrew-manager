// Generated copy of 5etools-rebuild src/class/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class/view.ts — a class and its subclasses as plain display data.
 *
 * Every output builds from a ClassView or a SubclassView, so what the class
 * page shows lives here once: the sidebar in each style's order, the class
 * table, each feature as the page names it, and the notes the page adds.
 * Text and entries keep their inline tags; each output renders them.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { Entry } from '../core/types.ts';
import {
  authorsText,
  displayNamedClassFeature,
  displayNamedSubclassFeature,
  fauxSubclassFeature,
  nameSubText,
  ordinalForm,
  pbText,
  sidebarSections,
  sourceAndPageText,
  subclassNotes,
  type ClassData,
  type ClassSection,
  type ClassStyle,
  type FeatureData,
  type SubclassData,
} from './format.ts';
import { sourceAbv } from '../core/sources.ts';

export interface ClassTableGroup {
  /** Tagged; "" for an untitled group. */
  title: string;
  span: number;
}

export interface ClassTableRow {
  level: number;
  /** "1st". */
  levelText: string;
  /** "+2". */
  pb: string;
  /** The features named at this level, as the table names them. */
  features: { name: string; level: number; ix: number }[];
  /** One per group column; 0 reads "—" as upstream. */
  cells: Entry[];
}

export interface ClassTable {
  /** Group titles over their columns, after the 3 fixed columns. */
  groups: ClassTableGroup[];
  /** Tagged labels of the group columns. */
  columns: string[];
  rows: ClassTableRow[];
}

export interface ClassFeatureView {
  level: number;
  /** Its place in the level's list; -1 for the page's own "Subclass
   * Feature". */
  ix: number;
  /** The feature as the page renders it ("Level 3: …" in one). */
  entry: FeatureData;
  /** Subclass features follow this one. */
  gainSubclass: boolean;
  /** An optional class feature (Tasha's "variant" features). */
  variant: boolean;
}

export interface ClassView {
  name: string;
  source: string;
  page?: number;
  style: ClassStyle;
  /** Plain facts, for data attributes and frontmatter. */
  facts: {
    edition?: string;
    isSidekick: boolean;
    isHero: boolean;
    /** "d8". */
    hitDie?: string;
  };
  /** "Hero Class • Reskins: …"; "" when none. */
  nameSub: string;
  /** "By …"; "" when none. */
  authors: string;
  sidebar: ClassSection[];
  table: ClassTable;
  features: ClassFeatureView[];
  /** "{@b Class source:} …" after the features, when the class is also
   * found elsewhere; "" when not. */
  classSourceNote: string;
  sourceNotes: string[];
}

export interface ClassViewOptions {
  style: ClassStyle;
  /** The class's subclasses (resolver's `subclassesOf`): the page adds a
   * "Subclass Feature" at a level where one has features the class has no
   * feature for. */
  subclasses?: SubclassData[];
}

const levels = (cls: ClassData) => (cls.classFeatures ?? []) as FeatureData[][];

interface TableGroupData {
  title?: string;
  colLabels?: string[];
  rows?: Entry[][];
  rowsSpellProgression?: Entry[][];
}

/** A table group's cells at a level (js/classes.js
 * `_render_renderClassTable_renderTableGroupRow`): spell slots when the
 * group has them at that level, else its rows; 0 reads "—". */
function groupCells(group: TableGroupData, ixLvl: number): Entry[] {
  const row =
    (group.rowsSpellProgression?.[ixLvl]
      ? group.rowsSpellProgression[ixLvl]
      : group.rows?.[ixLvl]) ?? [];
  return row.map((c) => (c === 0 ? '—' : c));
}

function tableGroups(groups: TableGroupData[] | undefined) {
  return {
    groups: (groups ?? []).map((g) => ({
      title: g.title ?? '',
      span: g.colLabels?.length ?? 0,
    })),
    columns: (groups ?? []).flatMap((g) => g.colLabels ?? []),
  };
}

const hasSubclassFeaturesAt = (subclasses: SubclassData[], level: number) =>
  subclasses.some((sc) =>
    (sc.subclassFeatures ?? []).some((lvl) =>
      lvl.some((f) => f.level === level),
    ),
  );

export function toClassView(
  cls: ClassData,
  { style, subclasses = [] }: ClassViewOptions,
): ClassView {
  const groupData = cls.classTableGroups as TableGroupData[] | undefined;
  const rows: ClassTableRow[] = levels(cls).map((list, ixLvl) => ({
    level: ixLvl + 1,
    levelText: ordinalForm(ixLvl + 1),
    pb: pbText(ixLvl + 1),
    features: list
      .filter((f) => f.name && f.type !== 'inset')
      .map((f, ix) => ({
        name: f._displayNameTable || f._displayName || f.name!,
        level: ixLvl + 1,
        ix,
      })),
    cells: (groupData ?? []).flatMap((g) => groupCells(g, ixLvl)),
  }));

  const features: ClassFeatureView[] = levels(cls).flatMap((list, ixLvl) => {
    const out = list.map((f, ix) => ({
      level: ixLvl + 1,
      ix,
      entry: displayNamedClassFeature(f, style),
      gainSubclass: !!f.gainSubclassFeature,
      variant: !!f.isClassFeatureVariant,
    }));
    // A level whose subclass features nothing in the class grants.
    if (
      !list.some((f) => f.gainSubclassFeature) &&
      hasSubclassFeaturesAt(subclasses, ixLvl + 1)
    )
      out.push({
        level: ixLvl + 1,
        ix: -1,
        entry: displayNamedClassFeature(
          fauxSubclassFeature(cls, ixLvl + 1),
          style,
        ),
        gainSubclass: true,
        variant: false,
      });
    return out;
  });

  const hd = cls.hd as { faces?: number } | undefined;
  return {
    name: cls.name,
    source: cls.source,
    page: cls.page,
    style,
    facts: {
      ...(typeof cls.edition === 'string' ? { edition: cls.edition } : {}),
      isSidekick: !!cls.isSidekick,
      isHero: !!cls.isHero,
      ...(hd?.faces ? { hitDie: `d${hd.faces}` } : {}),
    },
    nameSub: nameSubText(cls),
    authors: authorsText(cls),
    sidebar: sidebarSections(cls, style),
    table: { ...tableGroups(groupData), rows },
    features,
    classSourceNote: cls.otherSources
      ? `{@b Class source:} ${sourceAndPageText(cls as never, 'class')}`
      : '',
    sourceNotes: sourceNotes(cls as FooterProps, { tag: 'class' }),
  };
}

// --- subclasses ----------------------------------------------------------------------

export interface SubclassFeatureView {
  level: number;
  /** Its place in the level's list. */
  ix: number;
  /** As the page renders it: "Level 6: …" parts, and on the subclass's
   * first feature the page's notes. */
  entry: FeatureData;
  variant: boolean;
}

export interface SubclassTable {
  /** "Eldritch Knight", plus "(XPHB)" when two of the class's subclasses
   * with tables share the name. */
  title: string;
  groups: ClassTableGroup[];
  columns: string[];
  /** One per class level: the subclass's cells. */
  rows: { level: number; cells: Entry[] }[];
}

export interface SubclassView {
  name: string;
  shortName: string;
  source: string;
  page?: number;
  className: string;
  classSource: string;
  style: ClassStyle;
  facts: { edition?: string };
  /** The subclass's own columns, which the page adds to the class table. */
  table: SubclassTable | null;
  features: SubclassFeatureView[];
  sourceNotes: string[];
}

export interface SubclassViewOptions {
  style: ClassStyle;
  /** The subclass's class, as for `toClassView`. */
  cls: ClassData;
  /** All of the class's subclasses, as for `toClassView` (default: this
   * one alone). */
  subclasses?: SubclassData[];
}

/** The class's first level that grants subclass features: where the page
 * puts a subclass's notes. */
export function firstSubclassLevel(
  cls: ClassData,
  subclasses: SubclassData[],
): number | null {
  const list = levels(cls);
  for (let i = 0; i < list.length; i++)
    if (
      list[i].some((f) => f.gainSubclassFeature) ||
      hasSubclassFeaturesAt(subclasses, i + 1)
    )
      return i + 1;
  return null;
}

export function toSubclassView(
  sc: SubclassData,
  { style, cls, subclasses = [sc] }: SubclassViewOptions,
): SubclassView {
  const isEditionMismatch =
    !!cls.edition && !!sc.edition && cls.edition !== sc.edition;
  const first = firstSubclassLevel(cls, subclasses);
  const groupData = sc.subclassTableGroups as TableGroupData[] | undefined;
  const withTables = subclasses.filter((s) => s.subclassTableGroups);
  const repeated = withTables.filter((s) => s.name === sc.name).length > 1;
  const table: SubclassTable | null = groupData
    ? {
        title: `${sc.name}${repeated ? ` (${sourceAbv(sc.source)})` : ''}`,
        ...tableGroups(groupData),
        rows: levels(cls).map((_, ixLvl) => ({
          level: ixLvl + 1,
          cells: groupData.flatMap((g) => groupCells(g, ixLvl)),
        })),
      }
    : null;

  const features = (sc.subclassFeatures ?? []).flatMap((list) =>
    list.map((f, ix): SubclassFeatureView => {
      let entry: FeatureData = f;
      if (ix === 0 && first != null && list[0]?.level === first) {
        const { before, after } = subclassNotes(sc, { isEditionMismatch });
        if (Array.isArray(f.entries) && (before.length || after.length))
          entry = { ...f, entries: [...before, ...f.entries, ...after] };
      }
      return {
        level: f.level ?? list[0]?.level ?? 0,
        ix,
        entry: displayNamedSubclassFeature(entry, { isEditionMismatch }),
        variant: !!f.isClassFeatureVariant,
      };
    }),
  );

  return {
    // A homebrew `_copy` whose base is missing has neither.
    name: sc.name ?? sc.shortName ?? '',
    shortName: sc.shortName ?? sc.name ?? '',
    source: sc.source,
    page: sc.page,
    className: sc.className,
    classSource: sc.classSource ?? 'PHB',
    style,
    facts: typeof sc.edition === 'string' ? { edition: sc.edition } : {},
    table,
    features,
    sourceNotes: sourceNotes(sc as FooterProps, { tag: 'subclass' }),
  };
}
