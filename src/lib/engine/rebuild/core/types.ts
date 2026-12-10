// Generated copy of 5etools-rebuild src/core/types.ts. Edit it there and re-sync (SYNCED.json says how).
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
