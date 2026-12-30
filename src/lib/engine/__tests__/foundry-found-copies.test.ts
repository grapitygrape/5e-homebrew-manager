/**
 * engine/foundry/found-copies.ts: what the View card calls each copy found in
 * the world, and where it says it is.
 */
import { describe, expect, it } from 'vitest';
import { copyPlace, labelCopies } from '../foundry/found-copies.ts';
import type { FoundCopy } from '../foundry/types.ts';

const YEAR = new Date().getFullYear();
const SENT_ID = 'Compendium.world.tallow-spells.Item.a';
const sent = { at: `${YEAR}-12-20T12:00:00Z`, hash: 'v1', docs: [SENT_ID] };

const copy = (uuid: string, more: Partial<FoundCopy> = {}): FoundCopy => ({
  uuid,
  name: 'Ember Lash',
  type: 'spell',
  where: { kind: 'world', label: 'World items' },
  ours: false,
  neptunium: false,
  ...more,
});
const inModule: FoundCopy['where'] = {
  kind: 'compendium',
  label: 'Spells',
  packageType: 'module',
  packageTitle: 'Reef Atlas',
};
const label = (more: Partial<FoundCopy>) =>
  labelCopies([copy('Item.x', more)], sent)[0].label;

describe('labelCopies', () => {
  it('has the day it last went, not the one its version was noted', () => {
    const noted = { ...sent, at: `${YEAR}-12-28T12:00:00Z`, written: sent.at };
    const [mine] = labelCopies([copy(SENT_ID, { ours: true })], noted);
    expect(mine.label).toBe('Sent from here, Dec 20');
  });

  // Each one also fits every line under its own.
  const book = { book: 'TTR' };
  const module = { ...book, where: inModule };
  const neptunium = { ...module, neptunium: true };
  const ours = { ...neptunium, ours: true };
  it.each<[string, Partial<FoundCopy>]>([
    ['Sent from here, Dec 20', { ...ours, uuid: SENT_ID, from: SENT_ID }],
    ['A copy of the one sent', { ...neptunium, from: SENT_ID }],
    ['A copy of the one sent', ours],
    ['From Neptunium', neptunium],
    ['From Reef Atlas', module],
    ['Same name, from TTR', book],
    ['Same name', {}],
  ])('%s', (expected, more) => {
    expect(label(more)).toBe(expected);
  });

  it('calls one copied from something else by what it is', () => {
    expect(label({ from: 'Compendium.reef.spells.Item.b' })).toBe('Same name');
  });

  it('knows of no copies of the one sent when nothing was', () => {
    const found = [copy(SENT_ID), copy('Item.x', { from: SENT_ID })];
    expect(labelCopies(found, undefined).map((c) => c.label)).toEqual([
      'Same name',
      'Same name',
    ]);
  });

  it('has the ones sent from here first, and the rest as they came', () => {
    const found = [copy('Item.c'), copy('Item.b'), copy(SENT_ID)];
    expect(
      labelCopies(found, sent).map((c) => [c.uuid, c.sentFromHere]),
    ).toEqual([
      [SENT_ID, true],
      ['Item.c', false],
      ['Item.b', false],
    ]);
  });
});

describe('copyPlace', () => {
  const place = (more: Partial<FoundCopy>) => copyPlace(copy('Item.x', more));
  const inWorld: FoundCopy['where'] = {
    kind: 'compendium',
    label: 'Spells',
    folder: '1st level',
    packageType: 'world',
    packageTitle: 'Greyhollow',
  };

  it('says the module and the folder', () => {
    expect(
      place({ where: { kind: 'world', label: 'World items', folder: 'Loot' } }),
    ).toBe('World items › Loot');
    expect(place({ where: inModule })).toBe('Reef Atlas › Spells');
    expect(place({ where: inWorld })).toBe('Spells › 1st level');
  });

  it('says the sidebar folders before the compendium', () => {
    const path = ['Imported', 'The Tallow Road'];
    expect(place({ where: { ...inWorld, path } })).toBe(
      'Imported › The Tallow Road › Spells › 1st level',
    );
    expect(place({ where: { ...inModule, path: ['Imported'] } })).toBe(
      'Reef Atlas › Imported › Spells',
    );
  });

  it("doesn't say a module's title twice", () => {
    expect(place({ where: { ...inModule, path: ['reef atlas'] } })).toBe(
      'reef atlas › Spells',
    );
  });
});
