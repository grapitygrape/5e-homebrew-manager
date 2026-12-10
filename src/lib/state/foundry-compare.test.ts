/**
 * The compare session's contract: it lists and groups copies, builds rows for
 * the chosen one, and merges the picks into the entry through the controller.
 * Fakes are keyed by uuid, not call order.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
  type CopyFailure,
  type CopyMatch,
  type DehydratedCopy,
  type Facts,
} from '#lib/engine/foundry/types.ts';
import type { ParsedNode } from '#lib/engine/audit/homebrew-parse.ts';
import { CompareSession } from './foundry-compare.svelte.ts';

const client = (clientId: string, features: string[] = [BRIDGE_FEATURES.compare]): BridgeClientInfo => ({
  clientId,
  world: `World ${clientId}`,
  worldId: clientId,
  system: 'dnd5e',
  systemVersion: '5.0.0',
  foundryVersion: '13',
  user: 'GM',
  connectedAt: 1,
  origin: 'http://localhost:30000',
  moduleVersion: '1.11.0',
  features,
});

const facts = (over: Partial<Facts> = {}): Facts => ({
  damage: [],
  textDamage: [],
  damageTypes: [],
  saves: [],
  properties: [],
  unmapped: [],
  ...over,
});

const copy = (uuid: string, over: Partial<Facts> = {}, img = 'icons/svg/book.svg'): CopyMatch =>
  ({
    uuid,
    name: 'Zap',
    docType: 'spell',
    pack: 'world',
    packLabel: 'World',
    matchKind: 'exact',
    score: 1,
    typeMatch: true,
    img,
    hasImage: true,
    hasDescription: true,
    descriptionChars: 10,
    activityCount: 1,
    activityTypes: ['attack'],
    source: '',
    where: { kind: 'world', label: 'World' },
    facts: facts(over),
  }) as CopyMatch;

const dehydrated = (over: Partial<DehydratedCopy> = {}): DehydratedCopy => ({
  img: 'icons/svg/book.svg',
  activities: [{ type: 'attack', foundryId: 'a1' }],
  effects: [],
  blocked: [],
  system: {},
  ...over,
});

const entity = {
  name: 'Zap',
  source: 'TEST',
  level: 1,
  entriesHigherLevel: [{ type: 'entries', entries: ['The damage increases by {@scaledamage 1d6|1-9|1d6}.'] }],
};
const doc = { _meta: { sources: [{ json: 'TEST' }] }, spell: [entity] };
const node = { type: 'spell', entity, entityIdx: 0, children: [] } as unknown as ParsedNode;

function setup(opts: {
  copies?: CopyMatch[];
  dehydrate?: Record<string, DehydratedCopy>;
  clients?: BridgeClientInfo[];
  doc?: Record<string, unknown>;
  find?: (clientId: string, candidate: { name: string }) => Promise<CopyMatch[]>;
  failures?: CopyFailure[];
  srdTags?: Record<string, string>;
} = {}) {
  const d = structuredClone(opts.doc ?? doc) as Record<string, Record<string, unknown>[]>;
  // Like the controller: the merged entry is in docRecord once it returns.
  const replaceEntity = vi.fn(async (n: ParsedNode, e: Record<string, unknown>) => {
    d[n.type][n.entityIdx] = e;
  });
  const find = vi.fn(async (c: string, cand: { name: string }) => ({
    copies: opts.find ? await opts.find(c, cand) : (opts.copies ?? []),
    failures: opts.failures ?? [],
  }));
  // A dehydrate sent tags is keyed `uuid|tag,…`.
  const dehydrate = vi.fn(async (_c: string, uuid: string, _s: unknown, tags?: Record<string, string>) => {
    const d = opts.dehydrate?.[tags ? `${uuid}|${Object.values(tags).join(',')}` : uuid];
    if (!d) throw new Error(`no fake for ${uuid}`);
    return d;
  });
  const session = new CompareSession({
    ctl: { docRecord: d, replaceEntity },
    find: find as never,
    dehydrate,
    srdTags: async () => opts.srdTags ?? {},
    clients: () => opts.clients ?? [client('w1')],
  });
  return { session, find, dehydrate, replaceEntity, doc: d };
}

describe('CompareSession', () => {
  it('find lists copies and groups the ones with identical facts', async () => {
    const { session, find } = setup({
      copies: [copy('a'), copy('b'), copy('c', { level: 2 })],
    });
    await session.find(node);
    expect(session.clientId).toBe('w1');
    expect(session.copies.map((c) => c.uuid)).toEqual(['a', 'b', 'c']);
    expect(session.groups).toHaveLength(2);
    expect(find.mock.calls[0][1]).toMatchObject({ id: 'spell:0', name: 'Zap', type: 'spell' });
  });

  it('select builds rows, scales missing when the copy does not scale', async () => {
    const { session } = setup({ copies: [copy('a', { level: 1, scales: false })] });
    await session.find(node);
    session.select('a');
    const row = session.rows.find((r) => r.fact === 'scales');
    expect(row?.status).toBe('missing');
    expect(session.picks).toEqual({ img: false, activities: false, system: [] });
  });

  it('pull merges the picks into the entry', async () => {
    const { session, replaceEntity, dehydrate } = setup({
      copies: [
        copy('a', { level: 1, scales: false, img: 'icons/magic/zap.webp', activities: ['attack'] }, 'icons/magic/zap.webp'),
        copy('b'),
      ],
      dehydrate: { a: dehydrated({ img: 'icons/magic/zap.webp' }) },
    });
    await session.find(node);
    session.select('a');
    session.toggle('img');
    session.toggle('activities');
    await session.pull();
    expect(dehydrate.mock.calls[0].slice(1)).toEqual(['a', []]);
    expect(replaceEntity).toHaveBeenCalledTimes(1);
    const [n, merged] = replaceEntity.mock.calls[0] as unknown as [ParsedNode, Record<string, unknown>];
    expect(n).toBe(node);
    expect(merged.foundryImg).toBe('icons/magic/zap.webp');
    expect(merged.foundryActivities).toEqual([{ type: 'attack', foundryId: 'a1' }]);
    expect(session.note.startsWith('Merged foundryImg, foundryActivities')).toBe(true);
    expect(session.note).toBe('Merged foundryImg, foundryActivities into Zap. Save to keep it.');
  });

  it('pull says how many images it left out', async () => {
    const { session } = setup({
      copies: [copy('a', { activities: ['attack'] })],
      dehydrate: { a: dehydrated({ droppedImages: 2 }) },
    });
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    await session.pull();
    expect(session.note).toBe(
      'Merged foundryActivities into Zap. Left out 2 images only that world has. Save to keep it.',
    );
  });

  it('pull sends only the picked system paths', async () => {
    const wand = { name: 'Wand', source: 'TEST', type: 'RD', rarity: 'rare' };
    const { session, replaceEntity, dehydrate } = setup({
      doc: { _meta: { sources: [{ json: 'TEST' }] }, item: [wand] },
      copies: [copy('a', { uses: '3/lr' })],
      dehydrate: { a: dehydrated({ system: { uses: { max: '3' } } }) },
    });
    await session.find({ type: 'item', entity: wand, entityIdx: 0, children: [] } as unknown as ParsedNode);
    session.select('a');
    session.toggle('system:uses');
    await session.pull();
    expect(dehydrate.mock.calls[0].slice(1)).toEqual(['a', ['uses']]);
    expect(replaceEntity).toHaveBeenCalledTimes(1);
  });

  it('pull reports a blocked copy and leaves the editor alone', async () => {
    const { session, replaceEntity } = setup({
      copies: [copy('a', { activities: ['cast'] })],
      dehydrate: { a: dehydrated({ blocked: [{ activity: 'Cast', reason: 'world-only spell' }] }) },
    });
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    await session.pull();
    expect(session.error).toContain('world-only spell');
    expect(replaceEntity).not.toHaveBeenCalled();
  });

  it("pull tags a cast of dnd5e's own spell from 5etools and merges it", async () => {
    const uuid = 'Compendium.dnd5e.spells.Item.x';
    const tag = "@spell[Bigby's Hand|PHB]";
    const { session, doc } = setup({
      copies: [copy('a', { activities: ['cast'] })],
      dehydrate: {
        a: dehydrated({
          blocked: [{ activity: 'Cast', reason: 'spell.uuid points at a document with no 5etools source' }],
          srd: { [uuid]: { name: 'Arcane Hand', kind: 'spell', rules: '2014' } },
        }),
        [`a|${tag}`]: dehydrated({ activities: [{ type: 'cast', spell: { uuid: tag } }] }),
      },
      srdTags: { [uuid]: tag },
    });
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    await session.pull();
    expect(session.error).toBe('');
    expect(doc.spell[0].foundryActivities).toEqual([{ type: 'cast', spell: { uuid: tag } }]);
  });

  it('pull with nothing picked does not touch the editor', async () => {
    const { session, replaceEntity } = setup({
      copies: [copy('a')],
      dehydrate: { a: dehydrated() },
    });
    await session.find(node);
    session.select('a');
    await session.pull();
    expect(replaceEntity).not.toHaveBeenCalled();
  });

  it('canTake refuses art that is not portable, naming the path', async () => {
    const { session } = setup({
      copies: [copy('a', { img: 'worlds/x/z.png' }, 'worlds/x/z.png'), copy('b', { img: 'icons/a.webp' }, 'icons/a.webp')],
    });
    await session.find(node);
    session.select('a');
    const bad = session.canTake('img');
    expect(bad.ok).toBe(false);
    expect(bad.why).toContain('worlds/x/z.png');
    session.toggle('img');
    expect(session.picks.img).toBe(false);
    session.select('b');
    expect(session.canTake('img').ok).toBe(true);
  });

  it('canTake refuses activities a copy does not have, and takes with no row', async () => {
    const { session } = setup({ copies: [copy('a', { activities: [] })] });
    await session.find(node);
    session.select('a');
    expect(session.canTake('activities').ok).toBe(false);
    expect(session.canTake('system:uses').ok).toBe(false);
  });

  it('two worlds and no pick: find asks for a world and does not call out', async () => {
    const { session, find } = setup({ clients: [client('w1'), client('w2')] });
    expect(session.clientId).toBeNull();
    await session.find(node);
    expect(session.error).toBe('Pick a world first.');
    expect(find).not.toHaveBeenCalled();
    session.clientId = 'w2';
    await session.find(node);
    expect(find).toHaveBeenCalledTimes(1);
    expect(find.mock.calls[0][0]).toBe('w2');
  });

  it('worlds leaves out clients too old for compare', () => {
    const { session } = setup({ clients: [client('old', []), client('new')] });
    expect(session.worlds.map((w) => w.clientId)).toEqual(['new']);
    expect(session.clientId).toBe('new');
  });

  it('an unsupported type is a readable error', async () => {
    const { session, find } = setup();
    await session.find({ ...node, type: 'monster' } as ParsedNode);
    expect(session.error).toMatch(/monster/);
    expect(find).not.toHaveBeenCalled();
  });

  it('a slow find that finishes after a newer one is dropped', async () => {
    const other = { name: 'Bolt', source: 'TEST', level: 1 };
    let releaseZap: (c: CopyMatch[]) => void = () => {};
    const { session } = setup({
      doc: { _meta: { sources: [{ json: 'TEST' }] }, spell: [entity, other] },
      find: (_c, cand) =>
        cand.name === 'Zap'
          ? new Promise<CopyMatch[]>((r) => (releaseZap = r))
          : Promise.resolve([copy('bolt-copy')]),
    });
    const first = session.find(node);
    const boltNode = { type: 'spell', entity: other, entityIdx: 1, children: [] } as unknown as ParsedNode;
    await session.find(boltNode);
    releaseZap([copy('zap-copy')]);
    await first;
    expect(session.node).toBe(boltNode);
    expect(session.copies.map((c) => c.uuid)).toEqual(['bolt-copy']);
  });

  it('pull merges into the entry as it is now, keeping edits made after find', async () => {
    const { session, replaceEntity, doc: d } = setup({
      copies: [copy('a', { activities: ['attack'] })],
      dehydrate: { a: dehydrated() },
    });
    await session.find(node);
    session.select('a');
    d.spell[0] = { ...d.spell[0], foundryImg: 'icons/mine.webp' };
    session.toggle('activities');
    await session.pull();
    const merged = (replaceEntity.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
    expect(merged.foundryImg).toBe('icons/mine.webp');
    expect(merged.foundryActivities).toBeDefined();
  });

  it('pull keeps an edit made while Foundry was dehydrating', async () => {
    const { session, replaceEntity, dehydrate, doc: d } = setup({
      copies: [copy('a', { activities: ['attack'] })],
    });
    dehydrate.mockImplementationOnce(async () => {
      d.spell[0] = { ...d.spell[0], foundryImg: 'icons/mine.webp' };
      return dehydrated();
    });
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    await session.pull();
    const merged = (replaceEntity.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
    expect(merged.foundryImg).toBe('icons/mine.webp');
  });

  it('a second pull carries what the first wrote, and the rows follow', async () => {
    const { session, replaceEntity } = setup({
      copies: [copy('a', { activities: ['attack'], img: 'icons/magic/zap.webp' }, 'icons/magic/zap.webp')],
      dehydrate: { a: dehydrated({ img: 'icons/magic/zap.webp' }) },
    });
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    await session.pull();
    expect(session.rows.find((r) => r.fact === 'activities')?.status).toBe('same');
    expect(session.picks).toEqual({ img: false, activities: false, system: [] });
    session.toggle('img');
    await session.pull();
    const second = (replaceEntity.mock.calls[1] as unknown[])[1] as Record<string, unknown>;
    expect(second.foundryActivities).toBeDefined();
    expect(second.foundryImg).toBe('icons/magic/zap.webp');
    expect(session.note).toContain('Merged foundryImg into Zap');
  });

  it('pull stops when the entry was renamed after find', async () => {
    const { session, replaceEntity, dehydrate, doc: d } = setup({
      copies: [copy('a', { activities: ['attack'] })],
      dehydrate: { a: dehydrated() },
    });
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    // Opening the copy read its activities; the merge mustn't read it again.
    await vi.waitFor(() => expect(session.detail).not.toBeNull());
    dehydrate.mockClear();
    d.spell[0] = { ...d.spell[0], name: 'Zapper' };
    await session.pull();
    expect(session.error).toBe('The entry changed. Find copies again.');
    expect(replaceEntity).not.toHaveBeenCalled();
    expect(dehydrate).not.toHaveBeenCalled();
  });

  it('opening a copy reads its activities for the dialog', async () => {
    const { session } = setup({
      copies: [copy('a')],
      dehydrate: { a: dehydrated({ activities: [{ type: 'save' }] }) },
    });
    await session.find(node);
    session.select('a');
    await vi.waitFor(() => expect(session.detail?.activities).toEqual([{ type: 'save' }]));
  });

  it('changing the world clears the comparison', async () => {
    const { session } = setup({
      clients: [client('w1'), client('w2')],
      copies: [copy('a', { activities: ['attack'] })],
    });
    session.clientId = 'w1';
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    session.clientId = 'w2';
    expect(session.copies).toEqual([]);
    expect(session.groups).toEqual([]);
    expect(session.selected).toBeNull();
    expect(session.rows).toEqual([]);
    expect(session.picks).toEqual({ img: false, activities: false, system: [] });
  });

  it('pull stops when the world find used has gone, and says which', async () => {
    let clients = [client('w1'), client('w2')];
    const session = new CompareSession({
      ctl: { docRecord: structuredClone(doc), replaceEntity: vi.fn() },
      find: async () => ({ copies: [copy('a', { activities: ['attack'] })], failures: [] }),
      dehydrate: vi.fn(async () => dehydrated()),
      clients: () => clients,
    });
    session.clientId = 'w1';
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    clients = [client('w2')];
    await session.pull();
    expect(session.error).toBe('World w1 disconnected. Find copies again.');
  });

  it('pull dehydrates against the world find used', async () => {
    const dehydrate = vi.fn(async () => dehydrated());
    const session = new CompareSession({
      ctl: { docRecord: structuredClone(doc), replaceEntity: vi.fn(async () => {}) },
      find: async () => ({ copies: [copy('a', { activities: ['attack'] })], failures: [] }),
      dehydrate,
      clients: () => [client('w1'), client('w2')],
    });
    session.clientId = 'w1';
    await session.find(node);
    session.select('a');
    session.toggle('activities');
    await session.pull();
    expect((dehydrate.mock.calls[0] as unknown[])[0]).toBe('w1');
  });
});
