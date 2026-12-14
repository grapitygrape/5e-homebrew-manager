// Generated copy, edits will be replaced.
/**
 * src/itemtype/view.ts — the item tables items draw on, as display data:
 * an item type (`itemType`: "Martial Weapon", code M), the extra text a
 * type adds to items of that type (`itemTypeAdditionalEntries`), and an
 * item text template (`itemEntry`, which items include with
 * `{#itemEntry}`).
 *
 * Upstream shows none of them on a page of their own: they feed the items
 * page. Each prints as a simple record (src/core/simple-record.ts): its
 * name, a line in italics saying what it is, then its text. An item
 * type's name and text are found as an item property's are (a record with
 * only a template shows its first entry's name); a template's
 * placeholders show their field in italics ("(detail1)").
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';
import { itemPropertyEntries } from '../itemproperty/view.ts';

export type ItemTableStyle = 'classic' | 'one';
export type ItemTypeView = SimpleRecordView & { abbreviation: string };
export type ItemTypeEntriesView = SimpleRecordView & { appliesTo: string };
export type ItemEntryView = SimpleRecordView;

export interface ItemTypeData {
  abbreviation: string;
  source: string;
  name?: string;
  page?: number;
  entries?: Entry[];
  entriesTemplate?: Entry[];
  [k: string]: unknown;
}

export interface ItemTypeEntriesData {
  name?: string;
  source: string;
  /** The item type's uid: "GS|PHB". */
  appliesTo: string;
  entries?: Entry[];
  [k: string]: unknown;
}

export interface ItemEntryData {
  name: string;
  source: string;
  entriesTemplate?: Entry[];
  [k: string]: unknown;
}

/** `{{item.detail1}}` → "(detail1)" in italics: the field an item fills in. */
export const showPlaceholders = (entries: Entry[]): Entry[] =>
  JSON.parse(
    JSON.stringify(entries).replace(
      /{{\s*(?:item\.)?([^}]+?)\s*}}/g,
      (_, field: string) => `{@i (${field})}`,
    ),
  ) as Entry[];

export function toItemTypeView(
  ent: ItemTypeData,
  { style }: { style: ItemTableStyle },
): ItemTypeView {
  const { name } = itemPropertyEntries(ent);
  const entries = ent.entries ?? showPlaceholders(ent.entriesTemplate ?? []);
  return {
    tag: 'itemType',
    abbreviation: ent.abbreviation,
    name: ent.name || name,
    source: ent.source,
    page: ent.page,
    style,
    entries: [`{@i Item type, code ${ent.abbreviation}}`, ...entries],
    depth: 1,
    sourceNotes: sourceNotes(ent as unknown as FooterProps, {
      tag: 'itemType',
    }),
  };
}

export function toItemTypeEntriesView(
  ent: ItemTypeEntriesData,
  { style }: { style: ItemTableStyle },
): ItemTypeEntriesView {
  const [code] = ent.appliesTo.split('|');
  return {
    tag: 'itemTypeAdditionalEntries',
    appliesTo: ent.appliesTo,
    name: ent.name || code,
    source: ent.source,
    style,
    entries: [
      `{@i Added to the text of every item of type ${code}}`,
      ...(ent.entries ?? []),
    ],
    depth: 1,
    sourceNotes: [],
  };
}

export function toItemEntryView(
  ent: ItemEntryData,
  { style }: { style: ItemTableStyle },
): ItemEntryView {
  return {
    tag: 'itemEntry',
    name: ent.name,
    source: ent.source,
    style,
    entries: [
      '{@i Item text, shared by the items that include it}',
      ...showPlaceholders(ent.entriesTemplate ?? []),
    ],
    depth: 1,
    sourceNotes: [],
  };
}
