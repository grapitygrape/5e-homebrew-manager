/**
 * Tests for who can receive what from the site browser, and how dice rolls are
 * formatted for Foundry chat. Imports the module's own lib/send.js, like
 * foundry-match.test.ts does, so the shipped code is what's tested.
 */
import { describe, it, expect } from 'vitest';
import {
  addCurrency,
  buildRollChatData,
  buildRollData,
  buildTargets,
  canReceive,
  classifyPacket,
  legacyRollMode,
  normalizeRollMode,
} from '../../../../foundry-homebrew-bridge/scripts/lib/send.js';

const entity = (page: string) => ({ type: 'entity', page });
const loot = { type: '5etools.lootgen.loot' };

const actor = (
  id: string,
  type: string,
  name: string,
  playerCharacters?: unknown[],
) => ({
  id,
  uuid: `Actor.${id}`,
  type,
  name,
  system: { playerCharacters },
});

describe('classifyPacket', () => {
  it('reads loot and currency from the packet type', () => {
    expect(classifyPacket(loot)).toBe('loot');
    expect(classifyPacket({ type: 'currency' })).toBe('currency');
  });

  it('reads entities from their page', () => {
    expect(classifyPacket(entity('items.html'))).toBe('item');
    expect(classifyPacket(entity('spells.html'))).toBe('spell');
    expect(classifyPacket(entity('bestiary.html'))).toBe('actor');
    expect(classifyPacket(entity('vehicles.html'))).toBe('actor');
    expect(classifyPacket(entity('objects.html'))).toBe('actor');
    expect(classifyPacket(entity('feats.html'))).toBe('other');
  });

  it('does not mind a page in another case', () => {
    expect(classifyPacket(entity('Spells.HTML'))).toBe('spell');
  });
});

describe('canReceive', () => {
  it.each(['character', 'npc', 'merchant'])('lets a %s take anything but another actor', (kind) => {
    expect(canReceive(kind, entity('items.html'))).toBe(true);
    expect(canReceive(kind, entity('spells.html'))).toBe(true);
    expect(canReceive(kind, entity('feats.html'))).toBe(true);
    expect(canReceive(kind, loot)).toBe(true);
    expect(canReceive(kind, entity('bestiary.html'))).toBe(false);
  });

  it.each(['party', 'group', 'encounter', 'vehicle'])(
    'lets a %s hold items, spells as scrolls, loot and coins only',
    (kind) => {
      expect(canReceive(kind, entity('items.html'))).toBe(true);
      expect(canReceive(kind, entity('spells.html'))).toBe(true);
      expect(canReceive(kind, loot)).toBe(true);
      expect(canReceive(kind, { type: 'currency' })).toBe(true);
      expect(canReceive(kind, entity('feats.html'))).toBe(false);
      expect(canReceive(kind, entity('bestiary.html'))).toBe(false);
    },
  );
});

describe('buildTargets', () => {
  const pc = actor('pc', 'character', 'Vex');
  const world = [
    actor('enc', 'encounter', 'Goblin Ambush'),
    actor('npc', 'npc', 'Goblin'),
    actor('veh', 'vehicle', 'Wagon'),
    actor('crew', 'group', 'Ship Crew', []),
    actor('adv', 'group', 'Adventurers', [pc]),
    actor('prime', 'group', 'The Company', []),
    pc,
    actor('pc2', 'character', 'Aria'),
  ];

  it('lists actors by kind, then name, with the primary party first', () => {
    const targets = buildTargets(world, 'prime', [entity('items.html')]);
    expect(targets.map((t: { name: string }) => t.name)).toEqual([
      'Aria',
      'Vex',
      'Goblin',
      'The Company',
      'Adventurers',
      'Ship Crew',
      'Goblin Ambush',
      'Wagon',
    ]);
  });

  it('calls an Item Piles merchant a merchant', () => {
    const shop = actor('shop', 'npc', 'Shopkeep');
    const [target] = buildTargets([shop], null, [], (a: object) => (a as { id: string }).id === 'shop');
    expect(target.kind).toBe('merchant');
  });

  it('calls a group a party if it is primary or holds a character', () => {
    const kinds = Object.fromEntries(
      buildTargets(world, 'prime', [entity('items.html')]).map(
        (t: { name: string; kind: string }) => [t.name, t.kind],
      ),
    );
    expect(kinds['The Company']).toBe('party');
    expect(kinds['Adventurers']).toBe('party');
    expect(kinds['Ship Crew']).toBe('group');
    expect(kinds['Goblin Ambush']).toBe('encounter');
    expect(kinds['Vex']).toBe('character');
  });

  it('carries the folder, to tell apart actors with the same name', () => {
    const filed = { ...actor('a', 'character', 'Vex'), folder: { name: 'Archive' } };
    const loose = actor('b', 'character', 'Vex');
    const folders = buildTargets([filed, loose], null, []).map(
      (t: { uuid: string; folder: string }) => [t.uuid, t.folder],
    );
    expect(Object.fromEntries(folders)).toEqual({
      'Actor.a': 'Archive',
      'Actor.b': '',
    });
  });

  it('blocks a target that cannot take everything being sent', () => {
    const blocked = (packets: { type: string; page?: string }[]) =>
      buildTargets(world, null, packets)
        .filter((t: { blocked: boolean }) => t.blocked)
        .map((t: { name: string }) => t.name);

    expect(blocked([entity('items.html')])).toEqual([]);
    expect(blocked([entity('feats.html')])).toEqual([
      'Adventurers',
      'Ship Crew',
      'The Company',
      'Goblin Ambush',
      'Wagon',
    ]);
    // One feat in a batch of items blocks what the feat can't go on.
    expect(blocked([entity('items.html'), entity('feats.html')])).toContain(
      'Goblin Ambush',
    );
    expect(blocked([entity('bestiary.html')])).toHaveLength(8);
  });
});

describe('addCurrency', () => {
  it('adds to what the actor holds and leaves other coins alone', () => {
    expect(addCurrency({ gp: 10, sp: 5, cp: 0 }, { gp: 3, cp: 7 })).toEqual({
      gp: 13,
      sp: 5,
      cp: 7,
    });
  });

  it('copes with an actor holding nothing yet', () => {
    expect(addCurrency(undefined, { pp: 2 })).toEqual({ pp: 2 });
  });
});

describe('roll mode helpers', () => {
  it('accepts v14 roll modes and defaults unknown values to public', () => {
    expect(normalizeRollMode('public')).toBe('public');
    expect(normalizeRollMode('gm')).toBe('gm');
    expect(normalizeRollMode('blind')).toBe('blind');
    expect(normalizeRollMode('self')).toBe('self');
    expect(normalizeRollMode('bogus')).toBe('public');
    expect(normalizeRollMode(undefined)).toBe('public');
  });

  it('maps v14 message modes to v13 rollMode strings', () => {
    expect(legacyRollMode('public')).toBe('publicroll');
    expect(legacyRollMode('gm')).toBe('gmroll');
    expect(legacyRollMode('blind')).toBe('blindroll');
    expect(legacyRollMode('self')).toBe('selfroll');
    expect(legacyRollMode(undefined)).toBe('publicroll');
  });
});

describe('buildRollData', () => {
  it('builds a pre-evaluated Foundry Roll payload for numeric results', () => {
    expect(buildRollData('1d20 + 4', 18)).toEqual({
      class: 'Roll',
      options: {},
      dice: [],
      formula: '1d20 + 4',
      terms: [{ class: 'NumericTerm', options: {}, evaluated: true, number: 18 }],
      total: 18,
      evaluated: true,
    });
    expect(buildRollData('', '0')?.formula).toBe('0');
  });

  it('returns null when the result is empty, boolean, or non-numeric', () => {
    expect(buildRollData('1d100', 'Success!')).toBeNull();
    expect(buildRollData('1d20', '')).toBeNull();
    expect(buildRollData('1d20', null)).toBeNull();
    expect(buildRollData('1d20', true)).toBeNull();
  });
});

describe('buildRollChatData', () => {
  it('builds a Foundry dice-roll card with flavor from rolledBy and label', () => {
    const { mode, chatData, rollData } = buildRollChatData({
      dice: '1d20 + 4',
      result: 18,
      rolledBy: 'Goblin',
      label: 'Scimitar',
      rollMode: 'gm',
    });
    expect(mode).toBe('gm');
    expect(chatData.flavor).toBe('Goblin \u2014 Scimitar');
    expect(chatData.content).toContain('<div class="dice-formula">1d20 + 4</div>');
    expect(chatData.content).toContain('<h4 class="dice-total">18</h4>');
    expect(rollData?.formula).toBe('1d20 + 4');
    expect(rollData?.total).toBe(18);
  });

  it('omits Anon and deduplicates matching rolledBy and label', () => {
    expect(
      buildRollChatData({ dice: '1d20', result: 0, rolledBy: 'Anon', label: '' }).chatData,
    ).toEqual({
      content:
        '<div class="dice-roll"><div class="dice-result"><div class="dice-formula">1d20</div><h4 class="dice-total">0</h4></div></div>',
    });

    expect(
      buildRollChatData({ dice: '8d6', result: 28, rolledBy: 'Fireball', label: 'fireball' })
        .chatData.flavor,
    ).toBe('Fireball');
  });

  it('strips table-roll HTML markup and escapes special characters', () => {
    const { chatData } = buildRollChatData({
      dice: '1d100 < 50',
      result: 7,
      rolledBy: 'Wild & Magic',
      label: 'Effect \u2013 <a href="spells.html#fireball_phb" onclick="evil()">Fireball</a> &amp; <b>boom</b>',
      rollMode: 'self',
    });
    expect(chatData.flavor).toBe('Wild &amp; Magic \u2014 Effect \u2013 Fireball &amp; boom');
    expect(chatData.content).toContain('<div class="dice-formula">1d100 &lt; 50</div>');
  });
});
