// Generated copy of 5etools-rebuild src/vehicle/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/vehicle/doc.ts — a VehicleView read into nodes, ready for any
 * printer. Creature and object vehicles keep their own docs: their
 * printers are called instead (html.ts, …).
 */
import type { Block, Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { Entry } from '../core/types.ts';
import type {
  VehicleKind,
  VehicleLine,
  VehicleSection,
  VehicleStatsView,
  VehicleStyle,
} from './view.ts';

export interface VehicleDocLine {
  key: string;
  label: string;
  colon: boolean;
  value: Inline[];
}

export interface VehicleDoc extends RecordDoc {
  style: VehicleStyle;
  kind: VehicleKind;
  versionOf?: { name: string; source: string };
  /** Set in italics by each printer; empty when none. */
  subtitle: Inline[];
  lines: VehicleDocLine[];
  note?: { value: Inline[]; title: string };
  /** The summary table, the ability table, the defense lines, an
   * upgrade's rule, then the sections: everything after the note. */
  body: Block[];
  sourceNotes: Inline[][];
}

const docLine = (l: VehicleLine): VehicleDocLine => ({
  key: l.key,
  label: l.label,
  colon: l.colon,
  value: parseInline(l.value),
});

/** "Armor Class 15" ("Armor Class: 15") as a paragraph, the label in
 * bold. */
export const lineBlock = (l: VehicleDocLine): Block => ({
  kind: 'paragraph',
  children: [
    {
      kind: 'strong',
      children: [{ kind: 'text', text: `${l.label}${l.colon ? ':' : ''}` }],
    },
    { kind: 'text', text: ' ' },
    ...l.value,
  ],
});

const lineTag = (l: VehicleLine) =>
  `{@b ${l.label}${l.colon ? ':' : ''}} ${l.value}`;

/** One section: titled ones as a section with a heading; an upgrade's
 * untitled text as its blocks. */
export function sectionBlocks(s: VehicleSection, style: VehicleStyle): Block[] {
  const children: Block[] = [
    ...(s.size
      ? [
          {
            kind: 'paragraph',
            children: [{ kind: 'em', children: parseInline(s.size) }],
          } as Block,
        ]
      : []),
    ...s.lines.map((l) => lineBlock(docLine(l))),
    ...s.parts.flatMap((p) => parseEntries(p.entries, p.depth, { style })),
  ];
  if (!s.title) return children;
  return [
    {
      kind: 'section',
      variant: 'entries',
      title: parseInline(s.title),
      titleStyle: 'heading',
      children,
    },
  ];
}

/** The summary rows and ability scores as upstream's table entries. */
function tables(view: VehicleStatsView): Entry[] {
  return [
    ...(view.summary.length
      ? [
          {
            type: 'table',
            style: 'summary',
            colStyles: ['col-6', 'col-6'],
            rows: view.summary.map((row) => row.map(lineTag)),
          } as Entry,
        ]
      : []),
    ...(view.abilities.length
      ? [
          {
            type: 'table',
            colLabels: view.abilities.map((a) => a.abv.toUpperCase()),
            colStyles: view.abilities.map(() => 'col-2 text-center'),
            rows: [view.abilities.map((a) => a.value)],
          } as Entry,
        ]
      : []),
  ];
}

export function toVehicleDoc(view: VehicleStatsView): VehicleDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    view.prop === 'vehicle' ? 'vehicle' : 'vehupgrade',
  );
  return {
    ...record,
    style: view.style,
    kind: view.kind,
    versionOf: view.versionOf,
    subtitle: view.subtitle ? parseInline(view.subtitle) : [],
    lines: view.lines.map(docLine),
    ...(view.note
      ? {
          note: { value: parseInline(view.note.value), title: view.note.title },
        }
      : {}),
    body: [
      ...parseEntries(tables(view), 0, { style: view.style }),
      ...view.defenses.map((l) => lineBlock(docLine(l))),
      ...(view.kind === 'upgrade' ? [{ kind: 'rule' } as Block] : []),
      ...view.sections.flatMap((s) => sectionBlocks(s, view.style)),
    ],
    sourceNotes: view.sourceNotes.map((n) => parseInline(n)),
  };
}
