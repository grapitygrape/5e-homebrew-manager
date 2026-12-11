/** Tests for engine/drafts.ts — the prose kept beside each conversion. */
import { describe, it, expect } from 'vitest';
import {
  draftFileName,
  draftsFor,
  draftText,
  parseDraft,
  pendingRecords,
  renamedRecords,
  renameInDraft,
  type DraftRecord,
} from '../drafts.ts';

const cloak = { prop: 'item', name: 'Cloak of Embers', source: 'JeffEmbers' };
const ashes = { prop: 'item', name: 'Cloak of Ashes', source: 'JeffEmbers' };
const prose =
  'Cloak of Embers\nWondrous item, uncommon\n\n---\nNot frontmatter.';

describe('drafts', () => {
  it('round-trips records and prose, a --- line in the prose included', () => {
    expect(parseDraft(draftText([cloak, ashes], prose))).toEqual({
      records: [cloak, ashes],
      prose,
    });
  });

  it('reads text with no frontmatter as not a draft', () => {
    expect(parseDraft('just notes')).toBeNull();
  });

  it('names files by local time', () => {
    expect(draftFileName(new Date(2026, 11, 10, 14, 30, 5))).toBe(
      '2026-12-10-143005.md',
    );
  });

  it('finds drafts listing a record, newest first', () => {
    const d = (file: string, records: DraftRecord[]) => ({
      file,
      records,
      prose: '',
    });
    const drafts = [
      d('2026-12-01-090000.md', [cloak]),
      d('2026-12-02-090000.md', [ashes]),
      d('2026-12-03-090000.md', [cloak, ashes]),
    ];
    expect(draftsFor(drafts, cloak).map((x) => x.file)).toEqual([
      '2026-12-03-090000.md',
      '2026-12-01-090000.md',
    ]);
  });

  it('sees a rename at the same index, and rewrites a draft that lists it', () => {
    const before = {
      item: [{ name: 'Cloak of Embers', source: 'JeffEmbers' }],
    };
    const after = {
      item: [{ name: 'Mantle of Embers', source: 'JeffEmbers' }],
    };
    const renames = renamedRecords(before, after);
    expect(renames).toEqual([
      { from: cloak, to: { ...cloak, name: 'Mantle of Embers' } },
    ]);
    const out = renameInDraft(draftText([cloak], prose), renames)!;
    expect(parseDraft(out)!.records).toEqual([
      { ...cloak, name: 'Mantle of Embers' },
    ]);
    expect(renameInDraft(draftText([ashes], prose), renames)).toBeNull();
  });

  it('takes no rename from a delete plus an add, or a swap', () => {
    const item = (name: string) => ({ name, source: 'JeffEmbers' });
    expect(
      renamedRecords(
        { item: [item('A'), item('X'), item('B'), item('C')] },
        { item: [item('A'), item('B'), item('C'), item('Y')] },
      ),
    ).toEqual([]);
    expect(
      renamedRecords(
        { item: [item('A'), item('B')] },
        { item: [item('B'), item('A')] },
      ),
    ).toEqual([]);
  });

  it('reads a draft saved by an editor that adds a BOM and trailing spaces', () => {
    const text =
      '\uFEFF--- \r\nrecords:\r\n  - ' +
      JSON.stringify(cloak) +
      '\r\n---  \r\n' +
      prose;
    expect(parseDraft(text)).toEqual({ records: [cloak], prose });
  });

  it('settles a queued draft against what was saved', () => {
    const merged = {
      item: [
        { name: 'Cloak of Embers', source: 'JeffEmbers' },
        { name: 'Cloak of Ashes', source: 'JeffEmbers' },
      ],
    };
    // Unchanged since the merge.
    expect(pendingRecords([cloak, ashes], merged, merged)).toEqual([
      cloak,
      ashes,
    ]);
    // Renamed before the first Save.
    const renamed = {
      item: [merged.item[0], { name: 'Mantle of Ashes', source: 'JeffEmbers' }],
    };
    expect(pendingRecords([cloak, ashes], merged, renamed)).toEqual([
      cloak,
      { ...ashes, name: 'Mantle of Ashes' },
    ]);
    // The merge was undone: nothing it made is left.
    expect(pendingRecords([cloak, ashes], merged, { item: [] })).toEqual([]);
  });
});
