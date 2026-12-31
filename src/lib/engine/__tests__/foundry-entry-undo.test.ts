/**
 * engine/foundry/entry-undo.ts: how many updates one undo file holds. Fewer, and
 * a press on Undo can't bring back what the creator did; without a limit, each
 * leaves another copy of all the entry was sent as.
 */
import { expect, it } from 'vitest';
import { STEPS, withUndo, type EntryUndo } from '../foundry/entry-undo.ts';

const undo = (n: number, more: Partial<EntryUndo> = {}): EntryUndo => ({
  row: 'spell:spark',
  at: `2026-12-20T12:00:${String(n).padStart(2, '0')}Z`,
  packs: {},
  before: {},
  wrote: {},
  after: {},
  copies: {},
  line: null,
  sentAt: '',
  lost: {},
  ...more,
});
/** One that only saved an edit in the app. */
const small = (n: number) =>
  undo(n, { edits: { saved: { [n]: 'x' }, was: [], order: [] } });
const save = (file: EntryUndo | null, one: EntryUndo) =>
  withUndo(file, { world: 'w', row: one.row, undo: one });
const steps = (file: EntryUndo | null): string[] =>
  file ? [file.at.slice(17, 19), ...steps(file.was ?? null)] : [];

it('holds the last updates that wrote nothing in Foundry, and a noted version costs none', () => {
  let file: EntryUndo | null = null;
  for (let n = 1; n <= STEPS + 2; n++) file = save(file, small(n));
  const all = steps(file);
  expect(all).toHaveLength(STEPS);
  expect(all[0]).toBe('12');
  for (let n = 20; n < 23; n++) file = save(file, undo(n));
  expect(steps(file).slice(1)).toEqual(all);
});
