// Generated copy, edits will be replaced.
/**
 * src/generator/view.ts — encounter and name tables (the Encounter
 * Generator and Names pages) as display data.
 *
 * A record is a group ("Forest Encounters", "Dragonborn") holding one or
 * more random tables. Upstream's pages list each table on its own
 * (Renderer.encounter / Renderer.namez, on
 * Renderer.table.getConvertedEncounterOrNamesTable): a caption, then a
 * table of the roll and the result (and an attitude column when the table
 * rolls one), a d100's rolls padded to two digits. Here a group prints
 * once, with each of its tables in that form. Printed by
 * src/core/simple-record.ts; scripts/generator-parity.ts checks each table
 * against upstream's.
 */
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type GeneratorStyle = 'classic' | 'one';
export type GeneratorKind = 'encounter' | 'name';
export type GeneratorView = SimpleRecordView & { kind: GeneratorKind };

export interface GeneratorRow {
  min: number;
  max?: number;
  result: string;
  resultAttitude?: string;
}

export interface GeneratorTable {
  diceExpression: string;
  table: GeneratorRow[];
  caption?: string;
  captionPrefix?: string;
  captionSuffix?: string;
  minlvl?: number;
  maxlvl?: number;
  /** Names: "Female", "Clan". */
  option?: string;
  rollAttitude?: boolean;
  footnotes?: Entry[];
  source?: string;
  page?: number;
  [k: string]: unknown;
}

export interface GeneratorData {
  name: string;
  source: string;
  page?: number;
  tables?: GeneratorTable[];
  [k: string]: unknown;
}

/** Renderer.table.getConvertedEncounterTableName. */
export function encounterTableName(
  group: GeneratorData,
  tbl: GeneratorTable,
): string {
  const base = tbl.caption
    ? tbl.caption
    : [
        tbl.captionPrefix,
        group.name,
        tbl.captionSuffix,
        /\bencounters?\b/i.test(group.name) ? '' : 'Encounters',
      ]
        .filter(Boolean)
        .join(' ');
  return `${base}${tbl.minlvl && tbl.maxlvl ? ` (Levels ${tbl.minlvl}—${tbl.maxlvl})` : ''}`;
}

/** Renderer.table.getConvertedNameTableName. */
export const nameTableName = (group: GeneratorData, tbl: GeneratorTable) =>
  `${group.name} Names – ${tbl.option}`;

/** One table as upstream converts it (getConvertedEncounterOrNamesTable). */
export function generatorTable(
  kind: GeneratorKind,
  group: GeneratorData,
  tbl: GeneratorTable,
): Entry {
  const pad = (n: number) =>
    tbl.diceExpression === 'd100' ? String(n).padStart(2, '0') : String(n);
  const caption =
    kind === 'encounter' ? encounterTableName(group, tbl) : nameTableName(group, tbl);
  return {
    type: 'table',
    caption,
    colLabels: [
      `{@dice ${tbl.diceExpression}}`,
      kind === 'encounter' ? 'Encounter' : 'Name',
      ...(tbl.rollAttitude ? ['Attitude'] : []),
    ],
    colStyles: [
      'col-2 text-center',
      tbl.rollAttitude ? 'col-8' : 'col-10',
      ...(tbl.rollAttitude ? ['col-2 text-center'] : []),
    ],
    rows: tbl.table.map((r) => [
      `${pad(r.min)}${r.max != null && r.max !== r.min ? `-${pad(r.max)}` : ''}`,
      r.result,
      ...(tbl.rollAttitude ? [r.resultAttitude || '—'] : []),
    ]),
    ...(tbl.footnotes ? { footnotes: tbl.footnotes } : {}),
  } as Entry;
}

export function toGeneratorView(
  kind: GeneratorKind,
  ent: GeneratorData,
  { style }: { style: GeneratorStyle },
): GeneratorView {
  return {
    tag: kind,
    kind,
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    entries: (ent.tables ?? []).map((t) => generatorTable(kind, ent, t)),
    depth: 1,
    sourceNotes: [],
  };
}
