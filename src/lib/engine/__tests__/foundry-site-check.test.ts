/**
 * Browse Foundry's comparisons (engine/foundry/site-check.ts): which local
 * entry a Foundry document can be a copy of, what goes to the model, and what
 * is taken of its answer. Entries are made up.
 */
import { describe, it, expect } from 'vitest';
import {
  docForPrompt,
  likeliest,
  localCopies,
  localLists,
  namesOf,
  readSiteCheck,
  siteCheckPrompt,
  type LocalCopy,
} from '../foundry/site-check.ts';
import type { CatalogRow } from '../foundry/types.ts';

const row = (r: Partial<CatalogRow> = {}): CatalogRow => ({
  uuid: 'Compendium.a.b.Item.x',
  name: 'Ember Lash',
  doc: 'Item',
  type: 'spell',
  source: 'a.b',
  ...r,
});
const copy = (
  source: string,
  entity: object = {},
  names = [source],
): LocalCopy => ({
  type: 'spell',
  name: 'Ember Lash',
  source,
  sourceNames: names,
  entity: { name: 'Ember Lash', source, ...entity } as LocalCopy['entity'],
});
const sourcesOf = (copies: LocalCopy[]) => copies.map((c) => c.source);

describe('the local copy', () => {
  it("is only ever of the document's own book, by any of its names", () => {
    const copies = [
      copy('PHB'),
      copy('XPHB'),
      copy('MyBrew', {}, ['MyBrew', 'MB', 'My Big Brew']),
    ];
    expect(
      sourcesOf(localCopies(row({ book: 'PHB 2024' }), 'x', copies)),
    ).toEqual(['XPHB']);
    expect(
      sourcesOf(localCopies(row({ book: 'My Big Brew' }), 'x', copies)),
    ).toEqual(['MyBrew']);
    expect(localCopies(row({ book: 'Other' }), 'x', copies)).toEqual([]);
  });

  it("of the system's own compendiums is the SRD's of that edition", () => {
    const copies = [
      copy('PHB', { srd: true }),
      copy('XPHB', { srd52: true }),
      copy('MyBrew'),
    ];
    expect(
      sourcesOf(localCopies(row({ rules: '2024' }), 'dnd5e', copies)),
    ).toEqual(['XPHB']);
    expect(
      sourcesOf(localCopies(row({ rules: '2014' }), 'dnd5e', copies)),
    ).toEqual(['PHB']);
    // Another package's that doesn't say could be any of them.
    expect(localCopies(row(), 'mod', copies).length).toBe(3);
  });

  it("is found by the SRD's name for it too", () => {
    expect(
      namesOf({
        name: 'Zorn’s Lash',
        srd52: 'Arcane Lash',
        srd: true,
      } as never),
    ).toEqual(['zorns lash', 'arcane lash']);
  });

  it("isn't looked for when the site has no such entry", () => {
    expect(localLists(row({ type: 'feat', sub: 'monster' }))).toEqual([]);
    expect(localLists(row({ doc: 'Actor', type: 'character' }))).toEqual([]);
    expect(localLists(row({ doc: 'Actor', type: 'npc' }))).toContain('monster');
  });

  it("of a feature is its own class's first", () => {
    const of = (className: string, level: number) =>
      copy('PHB', { className, level });
    const picked = likeliest(
      [
        of('Bard', 5),
        of('Monk', 9),
        of('Monk', 5),
        ...Array.from({ length: 6 }, () => of('Bard', 1)),
      ],
      { system: { requirements: 'Monk 5' } },
    );
    expect(picked[0].entity).toMatchObject({ className: 'Monk', level: 5 });
    expect(picked.length).toBe(5);
  });
});

describe('the request', () => {
  it('leaves out bookkeeping and blanks, and keeps 0 and false', () => {
    expect(
      docForPrompt({
        name: 'X',
        img: 'a.webp',
        _stats: { a: 1 },
        flags: { a: 1 },
        system: {
          level: 0,
          ritual: false,
          note: '',
          uses: { max: null },
          list: [],
        },
      }),
    ).toEqual({ name: 'X', system: { level: 0, ritual: false } });
  });

  it('holds the document and each entry by its label', () => {
    const text = siteCheckPrompt({ name: 'X', system: { level: 3 } }, [
      copy('PHB', { level: 4 }),
      copy('XPHB'),
    ]);
    expect(text).toContain('{"name":"X","system":{"level":3}}');
    expect(text).toContain('## Local spell: Ember Lash|PHB');
    expect(text).toContain('## Local spell: Ember Lash|XPHB');
  });
});

describe('the answer', () => {
  const copies = [copy('PHB')];
  const reply = (o: object) =>
    `Here:\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\``;
  const differences = [{ what: 'Range', foundry: '60 feet', local: 120 }];

  it('is read with what differs', () => {
    expect(
      readSiteCheck(
        reply({
          local: 'ember lash|phb',
          verdict: 'wrong',
          summary: 'Too short.',
          differences,
        }),
        copies,
      ),
    ).toEqual({
      state: 'checked',
      local: 'Ember Lash|PHB',
      verdict: 'wrong',
      summary: 'Too short.',
      differences: [{ what: 'Range', foundry: '60 feet', local: '120' }],
    });
  });

  it('can say none of them is the same thing', () => {
    expect(readSiteCheck(reply({ local: null }), copies)).toEqual({
      state: 'none',
    });
  });

  it.each([
    ['no JSON', 'It matches.'],
    [
      'an entry it was not given',
      reply({ local: 'Ember Lash|XGE', verdict: 'right' }),
    ],
    ['no verdict', reply({ local: 'Ember Lash|PHB', verdict: 'fine' })],
    [
      'a difference it does not name',
      reply({ local: 'Ember Lash|PHB', verdict: 'wrong', differences: [] }),
    ],
  ])("isn't taken with %s", (_, text) => {
    expect(() => readSiteCheck(text, copies)).toThrow();
  });
});
