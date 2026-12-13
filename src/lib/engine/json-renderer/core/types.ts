// Generated copy, edits will be replaced.
/** A 5etools "entries" node: string, number, nested object, or array thereof. */
export type Entry = string | number | EntryObject | Entry[];

export interface EntryObject {
  type?: string;
  name?: string;
  entries?: Entry[];
  items?: Entry[] | EntryItem[];
  [key: string]: unknown;
}

export interface EntryItem {
  type?: string;
  name?: string;
  entry?: Entry;
  entries?: Entry[];
  [key: string]: unknown;
}
