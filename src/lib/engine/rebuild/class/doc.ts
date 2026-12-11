// Generated copy of 5etools-rebuild src/class/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class/doc.ts — a ClassView or SubclassView read into nodes, ready for
 * any printer.
 *
 * The views keep 5etools' own tagged strings and entries; this parses them
 * once per render, so every output prints the same words. The class table
 * is a TableBlock (its group titles in `groups`), each feature its blocks.
 * `classPageBlocks` lays out the class page as upstream does: each subclass
 * feature after the class feature that grants it.
 */
import {
  text,
  type Block,
  type Inline,
  type RefNode,
  type TableBlock,
} from '../core/doc.ts';
import { parseEntries, type EntryContext } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { Entry } from '../core/types.ts';
import type { ClassLine, ClassStyle } from './format.ts';
import type { ClassTableGroup, ClassView, SubclassView } from './view.ts';

export interface ClassDocSection {
  key: string;
  title: string;
  blocks: Block[];
}

export interface ClassDocFeature {
  level: number;
  ix: number;
  /** Its title, as the page names it ("Level 3: Subclass"). */
  name: string;
  gainSubclass: boolean;
  variant: boolean;
  blocks: Block[];
}

export interface ClassDoc extends RecordDoc {
  style: ClassStyle;
  facts: ClassView['facts'];
  nameSub: Inline[];
  authors: Inline[];
  sidebar: ClassDocSection[];
  /** Level, Proficiency Bonus, Features, then the class's own columns. */
  table: TableBlock;
  features: ClassDocFeature[];
  classSourceNote: Inline[];
  sourceNotes: Inline[][];
}

export interface SubclassDocFeature {
  level: number;
  ix: number;
  name: string;
  variant: boolean;
  blocks: Block[];
}

export interface SubclassDoc extends RecordDoc {
  style: ClassStyle;
  shortName: string;
  className: string;
  classSource: string;
  facts: SubclassView['facts'];
  /** The subclass's columns, one row per class level; null when none. */
  table: TableBlock | null;
  features: SubclassDocFeature[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);
const paragraph = (children: Inline[]): Block => ({
  kind: 'paragraph',
  children,
});
const cellBlocks = (c: Entry, ctx: EntryContext): Block[] =>
  typeof c === 'string' || typeof c === 'number'
    ? [paragraph(parseInline(String(c)))]
    : parseEntries(c, 0, ctx);

/** A sidebar line: "**Label** text", plain text, or its entries' blocks. */
export function lineBlocks(l: ClassLine, ctx: EntryContext): Block[] {
  if (l.entries) return parseEntries(l.entries, 0, ctx);
  const value = parse(l.text ?? '');
  if (!l.label) return [paragraph(value)];
  return [
    paragraph([
      { kind: 'strong', children: [text(l.label)] },
      ...(value.length ? [text(' '), ...value] : []),
    ]),
  ];
}

const groupsOf = (groups: ClassTableGroup[], lead = 0) =>
  groups.some((g) => g.title)
    ? {
        groups: [
          ...(lead ? [{ label: [] as Inline[], span: lead }] : []),
          ...groups.map((g) => ({ label: parse(g.title), span: g.span })),
        ],
      }
    : {};

/** A feature's title as plain text (for tables of contents and links). */
const featureName = (e: { _displayName?: string; name?: string }) =>
  (e._displayName || e.name || '').trim();

export function toClassDoc(view: ClassView): ClassDoc {
  const ctx: EntryContext = { style: view.style };
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'class',
  );
  const table: TableBlock = {
    kind: 'table',
    ...groupsOf(view.table.groups, 3),
    columns: [
      { label: [text('Level')], align: 'center' },
      { label: [text('Proficiency Bonus')], align: 'center' },
      { label: [text('Features')] },
      ...view.table.columns.map((c) => ({
        label: parseInline(c),
        align: 'center' as const,
      })),
    ],
    rows: view.table.rows.map((r) => [
      [paragraph([text(r.levelText)])],
      [paragraph([text(r.pb)])],
      [
        paragraph(
          r.features.length
            ? r.features.flatMap((f, i) => [
                ...(i ? [text(', ')] : []),
                ...parseInline(f.name),
              ])
            : [text('—')],
        ),
      ],
      ...r.cells.map((c) => cellBlocks(c, ctx)),
    ]),
  };
  const features = view.features.map((f) => ({
    level: f.level,
    ix: f.ix,
    name: featureName(f.entry),
    gainSubclass: f.gainSubclass,
    variant: f.variant,
    blocks: parseEntries(f.entry, 0, ctx),
  }));
  const classSourceNote = parse(view.classSourceNote);
  return {
    ...record,
    style: view.style,
    facts: view.facts,
    nameSub: parse(view.nameSub),
    authors: parse(view.authors),
    sidebar: view.sidebar.map((s) => ({
      key: s.key,
      title: s.title,
      blocks: s.lines.flatMap((l) => lineBlocks(l, ctx)),
    })),
    table,
    features,
    classSourceNote,
    sourceNotes: view.sourceNotes.map(parse),
    body: [
      ...features.flatMap((f) => f.blocks),
      ...(classSourceNote.length ? [paragraph(classSourceNote)] : []),
    ],
  };
}

export function toSubclassDoc(view: SubclassView): SubclassDoc {
  const ctx: EntryContext = { style: view.style };
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'subclass',
  );
  // {@subclass ShortName|Class|ClassSource|Source}: how the site links one.
  const self: RefNode = {
    ...record.self,
    name: view.shortName,
    parts: [view.shortName, view.className, view.classSource, view.source],
  };
  const t = view.table;
  const table: TableBlock | null = t
    ? {
        kind: 'table',
        caption: parse(t.title),
        ...groupsOf(t.groups, 1),
        columns: [
          { label: [text('Level')], align: 'center' },
          ...t.columns.map((c) => ({
            label: parseInline(c),
            align: 'center' as const,
          })),
        ],
        rows: t.rows.map((r) => [
          [paragraph([text(`${r.level}`)])],
          ...r.cells.map((c) => cellBlocks(c, ctx)),
        ]),
      }
    : null;
  const features = view.features.map((f) => ({
    level: f.level,
    ix: f.ix,
    name: featureName(f.entry),
    variant: f.variant,
    blocks: parseEntries(f.entry, 0, ctx),
  }));
  return {
    ...record,
    self,
    style: view.style,
    shortName: view.shortName,
    className: view.className,
    classSource: view.classSource,
    facts: view.facts,
    table,
    features,
    sourceNotes: view.sourceNotes.map(parse),
    body: features.flatMap((f) => f.blocks),
  };
}

/** The class page's text as upstream lays it out: each class feature, and
 * after one that grants subclass features, each subclass's features of
 * that level; then the "Class source" note. */
export function classPageBlocks(
  cls: ClassDoc,
  subclasses: SubclassDoc[] = [],
): Block[] {
  const out: Block[] = [];
  for (const f of cls.features) {
    out.push(...f.blocks);
    if (!f.gainSubclass) continue;
    for (const sc of subclasses) {
      // The page shows a subclass's first group at that level.
      const lvl = sc.features.find((x) => x.level === f.level)?.level;
      if (lvl == null) continue;
      for (const sf of sc.features.filter((x) => x.level === lvl))
        out.push(...sf.blocks);
    }
  }
  if (cls.classSourceNote.length) out.push(paragraph(cls.classSourceNote));
  return out;
}
