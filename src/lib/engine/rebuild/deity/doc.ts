// Generated copy of 5etools-rebuild src/deity/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/deity/doc.ts — a DeityView read into nodes, ready for any printer.
 */
import type { Block, Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { DeityBody, DeityStyle, DeityView } from './view.ts';

/** One printing's parts as nodes. */
export interface DeityBodyDoc {
  /** One line each: "Alignment: Lawful Evil". */
  attributes: Inline[][];
  /** The symbol image; empty when none. */
  symbol: Block[];
  body: Block[];
}

export interface DeityPrintingDoc extends DeityBodyDoc {
  source: string;
  page?: number;
  note: Inline[];
}

export interface DeityDoc extends RecordDoc, DeityBodyDoc {
  style: DeityStyle;
  /** The title after the name ("God of Tyranny"); empty when none. Its
   * tags render (upstream prints them as written). */
  title: Inline[];
  pantheon?: string;
  previousVersions: DeityPrintingDoc[];
  sourceNotes: Inline[][];
}

function bodyDoc(b: DeityBody, style: DeityStyle): DeityBodyDoc {
  return {
    attributes: b.attributes.map((a) => parseInline(a)),
    symbol: b.symbolImg ? parseEntries([b.symbolImg], 1, { style }) : [],
    // Depth 1: upstream renders `{entries}`, a nameless entries at depth 0,
    // so named parts are headings, as on the conditions page.
    body: parseEntries(b.entries, 1, { style }),
  };
}

export function toDeityDoc(view: DeityView): DeityDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'deity',
  );
  // {@deity Name|Pantheon|Source}: the pantheon is part of its address.
  record.self.parts = [view.name, view.pantheon ?? '', view.source];
  return {
    ...record,
    ...bodyDoc(view, view.style),
    style: view.style,
    title: view.title ? parseInline(view.title) : [],
    pantheon: view.pantheon,
    previousVersions: view.previousVersions.map((p) => ({
      source: p.source,
      page: p.page,
      note: parseInline(p.note),
      ...bodyDoc(p, view.style),
    })),
    sourceNotes: view.sourceNotes.map((n) => parseInline(n)),
  };
}

/** "Bane, God of Tyranny": the name as the page shows it, as nodes. */
export const deityFullName = (doc: DeityDoc): Inline[] =>
  doc.title.length
    ? [{ kind: 'text', text: `${doc.name}, ` }, ...doc.title]
    : [{ kind: 'text', text: doc.name }];
