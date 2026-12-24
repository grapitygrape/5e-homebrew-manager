/**
 * Tests for sending a list to Foundry: which targets take which kind of list,
 * how a list entry finds the document it already is, and what a send would
 * add, update, remove and refuse. Imports the module's own lib/list-send.js,
 * like foundry-send.test.ts, so the shipped code is what's tested. Fixtures
 * are found by name and hash, never by position.
 */
import { describe, it, expect } from 'vitest';
import {
  bestMatch,
  buildListTargets,
  canListReceive,
  importPatch,
  matchEntry,
  parseNewTarget,
  planListSend,
  priceInGp,
  readTargetDocs,
  sendRoute,
  serviceItem,
} from '../../../../foundry-homebrew-bridge/scripts/lib/list-send.js';
import { NEPTUNIUM_ID } from '../../../../foundry-homebrew-bridge/scripts/lib/neptunium.js';
import { canReceive, targetKind } from '../../../../foundry-homebrew-bridge/scripts/lib/send.js';
import type { ListSendPlan, ListTargetKind } from '../foundry/types.ts';
import type { ListEntry, ListKind } from '../shop-list.ts';

type Doc = Parameters<typeof matchEntry>[1];

const doc = (name: string, over: Partial<Doc> = {}): Doc => ({
  id: `id-${name.toLowerCase().replace(/\W+/g, '-')}`,
  name,
  source: 'XPHB',
  page: null,
  hash: null,
  type: 'loot',
  quantity: 1,
  price: null,
  ...over,
});

const rope = { h: 'rope_xphb', c: 2, name: 'Rope', source: 'XPHB' };
const torch = { h: 'torch_xphb', c: 5, name: 'Torch', source: 'XPHB', cost: 0.5 };
const fireball = { h: 'fireball_xphb', c: 1, page: 'spells.html', name: 'Fireball', source: 'XPHB', level: 3 };

const plan = (
  entries: ListEntry[],
  docs: Doc[],
  kind: ListKind,
  mode: 'add' | 'replace',
  targetKind: ListTargetKind,
  docType?: string,
): ListSendPlan => planListSend(entries, docs, { kind, mode, targetKind, docType });

const names = (rows: { name: string }[]) => rows.map((r) => r.name).sort();

describe('canListReceive', () => {
  it('sends items to inventories, containers, item folders and item packs', () => {
    for (const kind of ['character', 'npc', 'merchant', 'party', 'group', 'encounter', 'vehicle', 'container'] as const)
      expect(canListReceive('items', kind), kind).toBe(true);
    expect(canListReceive('items', 'folder', 'Item')).toBe(true);
    expect(canListReceive('items', 'pack', 'Item')).toBe(true);
    expect(canListReceive('items', 'folder', 'Actor')).toBe(false);
  });

  it('sends spells to spellbooks, item folders and packs, and spell list pages', () => {
    expect(canListReceive('spells', 'character')).toBe(true);
    expect(canListReceive('spells', 'npc')).toBe(true);
    expect(canListReceive('spells', 'pack', 'Item')).toBe(true);
    expect(canListReceive('spells', 'spellpage')).toBe(true);
    expect(canListReceive('spells', 'party')).toBe(false);
    expect(canListReceive('spells', 'container')).toBe(false);
  });

  it('sends creatures to actor folders and packs and encounters, never an inventory', () => {
    expect(canListReceive('creatures', 'folder', 'Actor')).toBe(true);
    expect(canListReceive('creatures', 'pack', 'Actor')).toBe(true);
    expect(canListReceive('creatures', 'encounter')).toBe(true);
    expect(canListReceive('creatures', 'character')).toBe(false);
    expect(canListReceive('creatures', 'folder', 'Item')).toBe(false);
  });

  it('sends any list to a roll table, and a table to nothing else', () => {
    for (const kind of ['items', 'spells', 'creatures'] as const) expect(canListReceive(kind, 'rolltable'), kind).toBe(true);
    expect(canListReceive('table', 'rolltable')).toBe(true);
    expect(canListReceive('table', 'folder', 'Item')).toBe(false);
  });
});

describe('parseNewTarget', () => {
  it('reads the targets a send makes, and nothing else', () => {
    expect(parseNewTarget('new:pack:Item#2')).toEqual({ kind: 'pack', docType: 'Item' });
    expect(parseNewTarget('new:folder:Actor#1')).toEqual({ kind: 'folder', docType: 'Actor' });
    expect(parseNewTarget('new:spellpage#0')).toEqual({ kind: 'spellpage', docType: 'JournalEntryPage' });
    expect(parseNewTarget('new:merchant#1')).toEqual({ kind: 'merchant', docType: 'Actor' });
    expect(parseNewTarget('new:summon#1')).toEqual({ kind: 'summon', docType: 'Activity' });
    expect(parseNewTarget('new:pack:Scene#1')).toBeNull();
    expect(parseNewTarget('Compendium.world.goods')).toBeNull();
  });
});

describe('matchEntry', () => {
  it('matches Neptunium’s hash and page without case', () => {
    expect(matchEntry(rope, doc('Rope (50 feet)', { hash: 'Rope_XPHB', page: 'items.html', source: 'PHB' }))).toBe(true);
    expect(matchEntry(fireball, doc('Fireball', { hash: 'fireball_xphb', page: 'spells.html', type: 'spell' }))).toBe(true);
    // Same hash on another page is something else.
    expect(matchEntry(fireball, doc('Fireball', { hash: 'fireball_xphb', page: 'items.html' }))).toBe(false);
    // A flag that names something else wins over a matching name.
    expect(matchEntry(rope, doc('Rope', { hash: 'rope_phb', page: 'items.html' }))).toBe(false);
  });

  it('falls back to name and source for documents without flags', () => {
    expect(matchEntry(rope, doc('rope'))).toBe(true);
    expect(matchEntry(rope, doc('Rope', { source: 'PHB 2024' }))).toBe(true);
    expect(matchEntry(rope, doc('Rope', { source: 'PHB' }))).toBe(false);
    expect(matchEntry(rope, doc('Rope', { source: '' }))).toBe(true);
    // Without a snapshot, the name comes from the hash.
    expect(matchEntry({ h: 'potion%20of%20healing_xphb', c: 1 }, doc('Potion of Healing'))).toBe(true);
  });

  it('matches a spell only to a spell, and a text row only to a text result', () => {
    expect(matchEntry(fireball, doc('Fireball', { type: 'consumable' }))).toBe(false);
    expect(matchEntry(fireball, doc('Fireball', { type: 'spell' }))).toBe(true);
    expect(matchEntry({ text: 'Rain.' }, doc('rain', { type: 'text', source: '' }))).toBe(true);
    expect(matchEntry({ text: 'Rain' }, doc('Rain', { type: 'loot' }))).toBe(false);
  });
});

describe('planListSend: add missing', () => {
  it('adds only what the target lacks, with its count and price, and leaves the rest alone', () => {
    const docs = [doc('Rope', { quantity: 9, price: 3 }), doc('Bedroll')];
    const out = plan([rope, torch], docs, 'items', 'add', 'character');
    expect(names(out.add)).toEqual(['Torch']);
    expect(out.add.find((a) => a.name === 'Torch')).toMatchObject({ quantity: 5, price: 0.5, as: 'item' });
    expect(out.update).toEqual([]);
    expect(out.remove).toEqual([]);
    expect(out.refuse).toEqual([]);
  });

  it('sells a spell as a service on a merchant, and as a scroll elsewhere, saying so', () => {
    const service = { ...fireball, as: 'spell' as const, cost: 150 };
    const onMerchant = plan([service], [], 'items', 'add', 'merchant');
    expect(onMerchant.add[0]).toMatchObject({ name: 'Fireball', as: 'service', price: 150 });
    const onCharacter = plan([service], [], 'items', 'add', 'character');
    expect(onCharacter.add[0]).toMatchObject({ as: 'scroll' });
    expect(onCharacter.add[0].note).toMatch(/merchant/);
    expect(plan([fireball], [], 'items', 'add', 'merchant').add[0]).toMatchObject({ as: 'scroll' });
  });

  it('adds a spells list as spells, without counts', () => {
    const out = plan([fireball], [], 'spells', 'add', 'npc');
    expect(out.add[0]).toMatchObject({ name: 'Fireball', as: 'spell' });
    expect(out.add[0]).not.toHaveProperty('quantity');
  });

  it('refuses everything when the target can’t take the list', () => {
    const out = plan([rope, torch], [], 'creatures', 'add', 'character');
    expect(out.add).toEqual([]);
    expect(names(out.refuse)).toEqual(['Rope', 'Torch']);
    expect(out.refuse[0].reason).toMatch(/can't take/);
  });
});

describe('planListSend: replace', () => {
  it('sets counts and prices on matches, adds the rest and removes only the list’s kind', () => {
    const docs = [
      doc('Rope', { quantity: 9, price: 1 }),
      doc('Torch', { quantity: 5, price: 0.5 }),
      doc('Longsword', { type: 'weapon' }),
      doc('Fireball', { type: 'spell' }),
      doc('Second Wind', { type: 'feat' }),
    ];
    const out = plan([rope, torch, { h: 'bedroll_xphb', c: 1, name: 'Bedroll' }], docs, 'items', 'replace', 'character');
    expect(names(out.add)).toEqual(['Bedroll']);
    // Rope's count differs and it has no list price, so its price is left alone.
    expect(out.update).toEqual([{ id: 'id-rope', name: 'Rope', quantity: 2 }]);
    expect(names(out.remove)).toEqual(['Longsword']);
  });

  it('rebuilds a roll table from an items list, without counts or prices', () => {
    const docs = [doc('Rope', { type: 'loot' }), doc('Fireball', { type: 'spell' })];
    const out = plan([rope, torch], docs, 'items', 'add', 'rolltable');
    expect(out.add).toEqual([expect.objectContaining({ name: 'Torch' })]);
    expect(out.add[0]).not.toHaveProperty('quantity');
    expect(out.add[0]).not.toHaveProperty('price');
    expect(names(out.remove)).toEqual(['Fireball']);
  });

  it('removes only spells for a spells list, and never class features', () => {
    const docs = [doc('Fireball', { type: 'spell' }), doc('Shield', { type: 'spell' }), doc('Rope'), doc('Rage', { type: 'feat' })];
    const out = plan([fireball], docs, 'spells', 'replace', 'character');
    expect(out.add).toEqual([]);
    expect(out.update).toEqual([]);
    expect(names(out.remove)).toEqual(['Shield']);
  });

  it('sets an encounter’s creature counts and removes other members', () => {
    const goblin = { h: 'goblin_xmm', c: 4, page: 'bestiary.html', name: 'Goblin', source: 'XMM' };
    const docs = [
      doc('Goblin', { type: 'npc', source: 'XMM', quantity: 2 }),
      doc('Wolf', { type: 'npc', source: 'XMM' }),
    ];
    const out = plan([goblin], docs, 'creatures', 'replace', 'encounter');
    expect(out.update).toEqual([{ id: 'id-goblin', name: 'Goblin', quantity: 4 }]);
    expect(names(out.remove)).toEqual(['Wolf']);
  });

  it('leaves player characters in an actor folder alone', () => {
    const docs = [doc('Aria', { type: 'character' }), doc('Wolf', { type: 'npc', source: 'XMM' })];
    const out = plan([], docs, 'creatures', 'replace', 'folder', 'Actor');
    expect(names(out.remove)).toEqual(['Wolf']);
  });

  it('matches each document once, so a doubled entry adds a second copy', () => {
    const out = plan([rope, { ...rope }], [doc('Rope', { quantity: 2 })], 'items', 'replace', 'party');
    expect(names(out.add)).toEqual(['Rope']);
    expect(out.update).toEqual([]);
  });

  it('replaces a table’s results, text rows included', () => {
    const docs = [doc('Rain', { type: 'text', source: '' }), doc('Snow', { type: 'text', source: '' }), doc('Rope')];
    const out = plan([{ text: 'Rain' }, { h: 'torch_xphb', c: 1, name: 'Torch' }], docs, 'table', 'add', 'rolltable');
    // A table is always replaced, whatever mode is asked for.
    expect(names(out.add)).toEqual(['Torch']);
    expect(names(out.remove)).toEqual(['Rope', 'Snow']);
  });
});

describe('targetKind', () => {
  const actor = (id: string, type: string, playerCharacters?: unknown[]) => ({
    id,
    type,
    system: { playerCharacters },
  });

  it('adds NPCs, merchants and vehicles to the site browser’s kinds', () => {
    expect(targetKind(actor('a', 'character'), null, false)).toBe('character');
    expect(targetKind(actor('b', 'npc'), null, false)).toBe('npc');
    expect(targetKind(actor('c', 'npc'), null, true)).toBe('merchant');
    expect(targetKind(actor('d', 'vehicle'), null, false)).toBe('vehicle');
    expect(targetKind(actor('e', 'group'), 'e', false)).toBe('party');
    expect(targetKind(actor('f', 'group'), null, false)).toBe('group');
    expect(targetKind(actor('g', 'encounter'), null, false)).toBe('encounter');
    expect(targetKind(actor('h', 'faction'), null, false)).toBeNull();
  });
});

describe('buildListTargets', () => {
  type Candidate = Parameters<typeof buildListTargets>[0][number];
  const candidate = (name: string, kind: ListTargetKind, over: Partial<Candidate> = {}): Candidate => ({
    uuid: `uuid-${name}`,
    name,
    kind,
    docType: kind === 'folder' || kind === 'pack' || kind === 'container' ? 'Item' : 'Actor',
    folder: '',
    locked: false,
    ...over,
  });
  const world = [
    candidate('Zed', 'character'),
    candidate('Aria', 'character'),
    candidate('Bram’s Wares', 'merchant'),
    candidate('Wolf', 'npc'),
    candidate('Backpack', 'container', { folder: 'Aria' }),
    candidate('Loot', 'folder'),
    candidate('Beasts', 'folder', { docType: 'Actor' }),
    candidate('Shop Stock', 'pack', { locked: true }),
    candidate('Monsters', 'pack', { docType: 'Actor' }),
    candidate('The Road', 'encounter'),
  ];
  const by = (targets: { name: string }[]) => targets.map((t) => t.name);

  it('offers only what takes the kind, grouped by kind and then by name', () => {
    expect(by(buildListTargets(world, 'items'))).toEqual([
      'Aria',
      'Zed',
      'Wolf',
      'Bram’s Wares',
      'The Road',
      'Backpack',
      'Loot',
      'Shop Stock',
    ]);
    expect(by(buildListTargets(world, 'creatures'))).toEqual(['The Road', 'Beasts', 'Monsters']);
    expect(by(buildListTargets(world, 'spells'))).toEqual(['Aria', 'Zed', 'Wolf', 'Loot', 'Shop Stock']);
  });

  it('blocks a locked compendium, saying how to fix it', () => {
    const stock = buildListTargets(world, 'items').find((t) => t.name === 'Shop Stock');
    expect(stock).toMatchObject({ blocked: true, locked: true });
    expect(stock?.reason).toMatch(/[Uu]nlock/);
    const aria = buildListTargets(world, 'items').find((t) => t.name === 'Aria');
    expect(aria).toMatchObject({ blocked: false });
    expect(aria).not.toHaveProperty('reason');
  });
});

const CURRENCIES = { pp: { conversion: 0.1 }, gp: { conversion: 1 }, sp: { conversion: 10 }, cp: { conversion: 100 } };

describe('priceInGp', () => {
  it("converts by the currency's rate", () => {
    expect(priceInGp({ value: 5, denomination: 'sp' }, CURRENCIES)).toBe(0.5);
    expect(priceInGp({ value: 2, denomination: 'pp' }, CURRENCIES)).toBe(20);
    expect(priceInGp({ value: 3 }, CURRENCIES)).toBe(3);
  });
});

describe('readTargetDocs', () => {
  const raw = [
    {
      id: 'rope',
      name: 'Rope',
      type: 'loot',
      flags: { [NEPTUNIUM_ID]: { page: 'items.html', hash: 'rope_xphb' } },
      system: { quantity: 2, price: { value: 10, denomination: 'sp' }, source: { book: 'XPHB' } },
    },
    { _id: 'torch', name: 'Torch', type: 'consumable', system: { quantity: 5, container: 'pack' } },
    { id: 'fireball', name: 'Fireball', type: 'spell', system: {} },
    { id: 'bag', name: 'Bag', type: 'container', system: { source: 'PHB' } },
  ];

  it('reads flags, quantity, price in gp and source', () => {
    const rope = readTargetDocs(raw, { kind: 'items', currencies: CURRENCIES }).find((d) => d.name === 'Rope');
    expect(rope).toEqual({
      id: 'rope',
      name: 'Rope',
      source: 'XPHB',
      rules: null,
      page: 'items.html',
      hash: 'rope_xphb',
      type: 'loot',
      quantity: 2,
      level: null,
      price: 1,
      container: null,
      customHashId: null,
    });
  });

  it('leaves out what sits in another container, and spells from an items list', () => {
    const names = readTargetDocs(raw, { kind: 'items', currencies: CURRENCIES }).map((d) => d.name);
    expect(names.sort()).toEqual(['Bag', 'Rope']);
  });

  it("reads only a container's own contents", () => {
    const names = readTargetDocs(raw, { kind: 'items', container: 'pack', currencies: CURRENCIES }).map((d) => d.name);
    expect(names).toEqual(['Torch']);
  });
});

describe('the Site Browser and the Lists page agree', () => {
  it.each(['character', 'npc', 'merchant', 'party', 'group', 'encounter', 'vehicle'])(
    'on whether a %s takes items',
    (kind) => {
      expect(canReceive(kind, { type: 'entity', page: 'items.html' })).toBe(canListReceive('items', kind));
    },
  );
});

describe('spells lists', () => {
  it("doesn't take a scroll for the spell itself", () => {
    const scroll = doc('Spell Scroll: Fireball', { type: 'consumable', page: 'spells.html', hash: 'fireball_xphb' });
    const docs = readTargetDocs([{ ...scroll, flags: { [NEPTUNIUM_ID]: { page: 'spells.html', hash: 'fireball_xphb' } } }], {
      kind: 'spells',
      currencies: CURRENCIES,
    });
    const plan = planListSend([{ h: 'fireball_xphb', c: 1, page: 'spells.html' }], docs, {
      kind: 'spells',
      mode: 'add',
      targetKind: 'character',
    });
    expect(plan.add.map((a) => a.name)).toEqual(['fireball']);
  });
});

describe('scaled creatures', () => {
  const goblin = (customHashId?: string) =>
    doc('Goblin', { type: 'npc', page: 'bestiary.html', hash: 'goblin_xmm', customHashId });

  it('match only a creature scaled the same way', () => {
    const scaled: ListEntry = { h: 'goblin_xmm', c: 2, page: 'bestiary.html', customHashId: 'goblin__xmm__3' };
    expect(matchEntry(scaled, goblin())).toBe(false);
    expect(matchEntry(scaled, goblin('goblin__xmm__3'))).toBe(true);
    expect(matchEntry({ h: 'goblin_xmm', c: 1, page: 'bestiary.html' }, goblin('goblin__xmm__3'))).toBe(false);
  });
});

describe('spellcasting services', () => {
  const entry: ListEntry = { h: 'fireball_xphb', c: 1, page: 'spells.html', as: 'spell', cost: 300 };
  const spell = { name: 'Fireball', source: 'XPHB' };

  it('makes a priced Item Piles service that links the spell', () => {
    const [add] = planListSend([entry], [], { kind: 'items', mode: 'add', targetKind: 'merchant' }).add;
    const data = serviceItem(add, spell);
    expect(data).toMatchObject({
      name: 'Spellcasting: Fireball',
      type: 'loot',
      system: { price: { value: 300, denomination: 'gp' } },
      // Casting isn't stock: it mustn't sell out after one sale.
      flags: { 'item-piles': { item: { isService: true, infiniteQuantity: 'yes' } } },
    });
    expect(data.system.description.value).toContain('@spell[Fireball|XPHB]');
  });

  it('is found again on the next send, so Add missing leaves it', () => {
    const [add] = planListSend([entry], [], { kind: 'items', mode: 'add', targetKind: 'merchant' }).add;
    const docs = readTargetDocs([{ id: 'svc', ...serviceItem(add, spell) }], { kind: 'items', currencies: CURRENCIES });
    const again = planListSend([entry], docs, { kind: 'items', mode: 'add', targetKind: 'merchant' });
    expect(again.add).toEqual([]);
  });
});

describe('an items list sent to an encounter', () => {
  it("goes to its inventory; only creatures become its members", () => {
    expect(sendRoute('items', 'encounter')).toBe('holder');
    expect(sendRoute('creatures', 'encounter')).toBe('members');
  });
});

describe('what an import leaves undone', () => {
  const list = { file: 'shop.json', name: 'Shop' };
  const scroll = { name: 'Cure Wounds', entry: { ...fireball, h: 'cure%20wounds_xphb', c: 2 }, as: 'scroll' as const, quantity: 2 };

  it("sets a scroll's count, and puts it in the container it was sent to", () => {
    const patch = importPatch(scroll, { quantity: 1, container: null, hash: 'cure%20wounds_xphb' }, { list, containerId: 'bag' });
    expect(patch['system.quantity']).toBe(2);
    expect(patch['system.container']).toBe('bag');
  });

  it('marks what a replacement rule swapped in, so Add missing finds it next time', () => {
    const add = { name: 'Fireball', entry: fireball, as: 'spell' as const };
    // Fireblast landed in Fireball's place, with no hash of its own.
    const patch = importPatch(add, { hash: null }, { list });
    const landed = { id: 'fb', name: 'Fireblast', type: 'spell', system: { source: { book: 'Spellbound Sea' } }, flags: {} as Record<string, unknown> };
    landed.flags['foundry-homebrew-bridge'] = { entry: patch['flags.foundry-homebrew-bridge.entry'] };
    const docs = readTargetDocs([landed], { kind: 'spells', currencies: CURRENCIES });
    expect(plan([fireball], docs, 'spells', 'add', 'character').add).toEqual([]);
  });
});

describe('linking what the world has', () => {
  const srd14 = doc('Fireball', { id: 'srd14', type: 'spell', source: '', rules: '2014' });
  const srd24 = doc('Fireball', { id: 'srd24', type: 'spell', source: '', rules: '2024' });
  const phb24 = doc('Fireball', { id: 'phb24', type: 'spell', source: 'PHB 2024', rules: '2024' });

  it("prefers the entry's own book, wherever its compendium comes", () => {
    expect(bestMatch(fireball, [srd14, srd24, phb24])?.id).toBe('phb24');
  });

  it('else takes the copy from the same edition of the rules', () => {
    expect(bestMatch(fireball, [srd14, srd24])?.id).toBe('srd24');
    expect(bestMatch({ ...fireball, h: 'fireball_phb', source: 'PHB' }, [srd24, srd14])?.id).toBe('srd14');
  });
});

describe('a creatures list on a transform or summon activity', () => {
  const wolf = { h: 'wolf_xmm', c: 2, page: 'bestiary.html', name: 'Wolf', source: 'XMM', cr: '1/4' };
  const bear = { h: 'brown%20bear_xmm', c: 1, page: 'bestiary.html', name: 'Brown Bear', source: 'XMM', cr: '1' };
  const filter = doc('Filter: CR 1/4 beast', { id: 'p-filter', type: 'filter', source: '' });
  const owl = doc('Owl', { id: 'p-owl', type: 'npc', source: 'XMM' });

  it('goes to either, and nothing else does', () => {
    for (const kind of ['transform', 'summon'] as const) {
      expect(canListReceive('creatures', kind), kind).toBe(true);
      expect(canListReceive('items', kind), kind).toBe(false);
      expect(canListReceive('spells', kind), kind).toBe(false);
    }
  });

  it('drops the CR filters even when only adding, and leaves other creatures', () => {
    const out = plan([wolf, bear], [filter, owl], 'creatures', 'add', 'transform');
    expect(names(out.add)).toEqual(['Brown Bear', 'Wolf']);
    expect(names(out.remove)).toEqual(['Filter: CR 1/4 beast']);
    expect(out.add.every((a) => a.quantity === undefined)).toBe(true);
  });

  it('counts how many a summon brings, and Replace sets them', () => {
    const had = doc('Wolf', { id: 'p-wolf', type: 'npc', source: 'XMM', quantity: 1 });
    const out = plan([wolf, bear], [had, owl], 'creatures', 'replace', 'summon');
    expect(out.add.map((a) => [a.name, a.quantity])).toEqual([['Brown Bear', 1]]);
    expect(out.update).toEqual([{ id: 'p-wolf', name: 'Wolf', quantity: 2 }]);
    expect(names(out.remove)).toEqual(['Owl']);
  });
});

describe('a merchant that is not an Item Piles one', () => {
  it('sells a spell as a scroll, since it has no services', () => {
    const entries = [{ ...fireball, as: 'spell' as const, cost: 150 }];
    const out = planListSend(entries, [], { kind: 'items', mode: 'add', targetKind: 'merchant', services: false });
    expect(out.add[0].as).toBe('scroll');
  });
});

describe("a creature's source", () => {
  const owl = { h: 'owl_xmm', c: 1, page: 'bestiary.html', name: 'Owl', source: 'XMM' };
  // dnd5e 6 keeps an NPC's source at system.source, as Neptunium writes it.
  const npc = (id: string, book: string) => ({ id, name: 'Owl', type: 'npc', system: { source: { book } } });

  it("is read from the actor, so another book's creature of the same name isn't taken for it", () => {
    const docs = readTargetDocs([npc('conflux', 'ConfC'), npc('mm', "MM'25")], { kind: 'creatures', currencies: {} });
    expect(docs.map((d) => d.source)).toEqual(['ConfC', "MM'25"]);
    expect(bestMatch(owl, docs)?.id).toBe('mm');
  });
});
