/**
 * Magic items in Build New Source (engine/build/item-request.ts): code finds
 * them in the book, the request names them and gives the rules' facts, and
 * the model writes the records. Made-up book text and replies.
 */
import { describe, expect, it } from 'vitest';
import {
  checkConvertReply,
  convertCalls,
  itemFacts,
  outlineOf,
  outlineText,
  sectionItems,
  withItemRest,
  type BuildSource,
  type SectionType,
} from '../build/index.ts';

const source: BuildSource = { json: 'FenBook', abbreviation: 'FB', full: 'Book of the Fen', author: 'Tester', rules: '2014', file: 'Tester; Book of the Fen.json' };
const BASE = [
  { name: 'Longsword', source: 'PHB', type: 'M', weapon: true, sword: true, srd: true, weaponCategory: 'martial', dmg1: '1d8', dmg2: '1d10', dmgType: 'S', property: ['V'], weight: 3 },
  { name: 'Longsword', source: 'XPHB', type: 'M|XPHB', weapon: true, sword: true, weaponCategory: 'martial', dmg1: '1d8', dmg2: '1d10', dmgType: 'S', property: ['V|XPHB'], mastery: ['Sap|XPHB'], weight: 3 },
  { name: 'Chain Mail', source: 'PHB', type: 'HA', armor: true, ac: 16, strength: '13', stealth: true, weight: 55 },
  { name: 'Alms Box', source: 'PHB', type: 'G', weight: 1 },
];

const BOOK = [
  '# Treasures',
  '',
  'What the fen hides.',
  '',
  '## Mire Brand',
  '',
  '*Weapon (longsword), rare (requires attunement)*',
  '',
  'You gain a +1 bonus to attack and damage rolls made with this magic weapon.',
  '',
  '## Making the Brand',
  '',
  'It takes a week and a dragon tooth.',
  '',
  '## Reed Mail',
  '',
  '*Armor (medium or heavy), uncommon*',
  '',
  'You can breathe through reeds.',
  '',
  '# The Old Mill',
  '',
  'The miller keeps a key.',
  '',
  '##### Bone Key',
  '',
  '##### *Wondrous Item, Rare*',
  '',
  'It opens any lock once.',
].join('\n');
const lines = outlineText(BOOK).split('\n');
const outline = outlineOf(BOOK);
const id = (heading: string): string => outline.find((s) => s.heading === heading)!.id;
const types: Record<string, SectionType> = {
  [id('Treasures')]: 'book',
  [id('Mire Brand')]: 'item',
  [id('Making the Brand')]: 'item',
  [id('Reed Mail')]: 'item',
  [id('The Old Mill')]: 'book',
};
const passages = [
  { name: 'Mire Brand', page: 12 },
  { name: 'Reed Mail', page: 13 },
  { name: 'Bone Key', page: 20 },
];
const items = sectionItems(outline, lines, passages, types);
const calls = (callTokens: number, more: object = {}) =>
  convertCalls({ sections: outline, types, markdown: lines, source, guides: {}, callTokens, items, baseItems: BASE, ...more });

describe('sectionItems', () => {
  it('gives each section the items found in it, with their pages', () => {
    expect(items).toEqual({
      [id('Mire Brand')]: { list: [{ name: 'Mire Brand', page: 12 }] },
      [id('Reed Mail')]: { list: [{ name: 'Reed Mail', page: 13 }] },
      [id('The Old Mill')]: { list: [{ name: 'Bone Key', page: 20 }], only: true },
    });
  });

  it('puts an item whose name the export lost in the section it follows', () => {
    const lost = sectionItems(outline, lines, [{ name: 'Gull Horn', page: 13, after: 'Reed Mail' }], types);
    expect(lost[id('Reed Mail')].list).toEqual([{ name: 'Reed Mail' }, { name: 'Gull Horn', page: 13, lost: true }]);
    const [call] = calls(1e6, { items: lost, types: { [id('Reed Mail')]: 'item' } });
    expect(call.prompt).toContain('The export lost the name and type line of Gull Horn (page 13).');
  });
});

describe('an item request', () => {
  it('names the items, and gives the base items, codes and tags of the rules once', () => {
    const [call] = calls(1e6).filter((c) => c.type === 'item');
    expect(call.sections).toEqual([id('Mire Brand'), id('Making the Brand'), id('Reed Mail')]);
    expect(call.prompt).toContain('\nMagic items here: Mire Brand (page 12).\n');
    expect(call.prompt.split('=== ITEM FACTS')).toHaveLength(2);
    expect(call.prompt).toContain('longsword|phb; M; martial; 1d8; 1d10; S; V; 3');
    expect(call.prompt).toContain('the magic variants under "magicvariant"');
    expect(calls(1e6).find((c) => c.type === 'book')!.prompt).not.toContain('ITEM FACTS');
  });

  it('keeps an item and the section after it that has none in one request', () => {
    // Too small for all three sections, big enough for the first two.
    const two = calls(1e6, { types: { [id('Mire Brand')]: 'item', [id('Making the Brand')]: 'item' } })[0].meta.tokens;
    const own = calls(two + 5).filter((c) => c.type === 'item');
    expect(own.map((c) => c.sections)).toEqual([[id('Mire Brand'), id('Making the Brand')], [id('Reed Mail')]]);
    // Asked again, it takes that section along.
    expect(withItemRest([id('Mire Brand')], outline, types, items)).toEqual([id('Mire Brand'), id('Making the Brand')]);
    expect(withItemRest([id('Reed Mail')], outline, types, items)).toEqual([id('Reed Mail')]);
  });

  it('asks only the items found of a section sorted as something else', () => {
    const [call] = calls(1e6, { types: { [id('The Old Mill')]: 'item' } });
    expect(call.prompt).toContain('Bone Key (page 20). Convert only these; the rest of the section is asked apart.');
  });
});

describe('itemFacts', () => {
  it("has only the book's own rules, and leaves out what is no equipment and what no item fills", () => {
    const old = itemFacts(source, BASE);
    expect(old).toContain('baseItem; type; weaponCategory; dmg1; dmg2; dmgType; property; weight\n');
    expect(old).toContain('chain mail|phb; HA; 16; 13; true; 55');
    expect(old).toContain('each as {"sword": true}: weapon, sword, armor.');
    expect(old).not.toMatch(/alms box|xphb/i);
    const now = itemFacts({ ...source, rules: '2024' }, BASE);
    expect(now).toContain('longsword|xphb; M|XPHB; martial; 1d8; 1d10; S; V|XPHB; Sap|XPHB; 3');
    expect(now).toContain('GV|XDMG');
    expect(now).not.toContain('|phb');
  });
});

describe('a reply', () => {
  it('gives an item and a magic variant, each checked by itself', () => {
    const item = { name: 'Mire Brand', page: 12, rarity: 'rare', reqAttune: true, baseItem: 'longsword|phb', type: 'M', bonusWeapon: '+1', entries: ['You gain a +1 bonus.', 'It takes a week and a dragon tooth.'] };
    const variant = { name: 'Reed Mail', type: 'GV|DMG', requires: [{ type: 'MA' }, { type: 'HA' }], inherits: { namePrefix: 'Reed Mail ', page: 13, rarity: 'uncommon', entries: ['You can breathe through reeds.'] } };
    const [call] = calls(1e6);
    const got = checkConvertReply(`\`\`\`json\n${JSON.stringify({ item: [item], magicvariant: [variant] })}\n\`\`\``, call.type === 'item' ? call : calls(1e6).find((c) => c.type === 'item')!, { source, taken: new Set() });
    expect(got.failed).toEqual([]);
    expect(got.records.item).toEqual([{ ...item, source: 'FenBook' }]);
    expect(got.records.magicvariant).toEqual([{ ...variant, inherits: { ...variant.inherits, source: 'FenBook' } }]);
  });
});

describe('outlineOf: an item whose type line the export set as a heading', () => {
  it("keeps it in the item's section, and the other sections their ids", () => {
    const o = outlineOf(['## Fen Key', '', '## *Wondrous Item, Rare*', '', 'A key of bone.', '', '## *Rare Birds*', '', 'Herons.'].join('\n'));
    expect(o.map((s) => [s.id, s.heading, s.start, s.end])).toEqual([
      ['s000', 'Fen Key', 0, 6],
      ['s002', '*Rare Birds*', 6, 9],
    ]);
  });
});
