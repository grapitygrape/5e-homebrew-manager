// Generated copy, edits will be replaced.
/**
 * src/itemproperty/view.ts — an item property (Finesse, Two-Handed, …) as
 * display data.
 *
 * Properties have no page: an `{@itemProperty}` link opens a hover
 * (Renderer.itemProperty.getCompactRenderedString, on
 * Renderer.generic without the page row). Its name is the record's, else
 * its first entry's; a lone entry of that name gives its entries; a
 * template's placeholders read "(n)" in italics. Printed by
 * src/core/simple-record.ts; scripts/itemproperty-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry, EntryObject } from '../core/types.ts';

export type ItemPropertyStyle = 'classic' | 'one';
export type ItemPropertyView = SimpleRecordView & { abbreviation: string };

export interface ItemPropertyData {
  abbreviation: string;
  source: string;
  name?: string;
  page?: number;
  entries?: Entry[];
  entriesTemplate?: Entry[];
  [k: string]: unknown;
}

const firstName = (list: Entry[] | undefined) =>
  (list?.[0] as EntryObject | undefined)?.name;

/** A lone entry named as the property is its entries; else the list. */
const unwrap = (list: Entry[], name: string): Entry[] => {
  const [only] = list as EntryObject[];
  return list.length === 1 && only?.name === name && only.entries
    ? (only.entries as Entry[])
    : list;
};

/** Renderer.itemProperty.getItemPropertyRenderableEntriesMeta's faux
 * record: its name and entries. */
export function itemPropertyEntries(ent: ItemPropertyData): {
  name: string;
  entries: Entry[];
} {
  const name =
    ent.name ||
    firstName(ent.entries) ||
    firstName(ent.entriesTemplate) ||
    'Unknown';
  if (ent.entries) return { name, entries: unwrap(ent.entries, name) };
  if (ent.entriesTemplate)
    // Upstream builds the letter once, so every placeholder reads "(n)".
    return {
      name,
      entries: JSON.parse(
        JSON.stringify(unwrap(ent.entriesTemplate, name)).replace(
          /{{[^}]+}}/g,
          '{@i (n)}',
        ),
      ),
    };
  return { name, entries: [] };
}

export function toItemPropertyView(
  ent: ItemPropertyData,
  { style }: { style: ItemPropertyStyle },
): ItemPropertyView {
  const { name, entries } = itemPropertyEntries(ent);
  return {
    tag: 'itemProperty',
    abbreviation: ent.abbreviation,
    name,
    source: ent.source,
    page: ent.page,
    style,
    // `{entries}` at depth 0: its children sit at depth 1.
    entries,
    depth: 1,
    sourceNotes: sourceNotes(ent as unknown as FooterProps, {
      tag: 'itemProperty',
    }),
  };
}
