/**
 * What the source says it has (engine/convert/expected.ts, roadmap SAFE-3):
 * a spell the config names no section for is read where its Casting Time
 * line is, and a stat block the reader can't read is a need with its page.
 * Then the misses SAFE-3 found in real books, each made up here: an AC line
 * marked as a heading, a creature's name at the end of a prose line, a 2024
 * spell's level line, and a magic item outside the items section.
 */
import { describe, it, expect } from 'vitest';
import { convertBook, type RefNames } from '../convert/index.ts';

const REFS: RefNames = { creatures: [], spells: [], items: [], conditions: [] };
const page = (n: number) => `<span id="page-${n - 1}-0"></span>`;

describe('convertBook: records the book has', () => {
  const r = convertBook({
    markdown: [
      `${page(1)}# Chapter 1: The Mill`,
      '',
      'The mill grinds bones.',
      '',
      `${page(2)}## Giant Noggin`,
      '',
      '*Large fiend (demon), lawful evil*',
      '',
      '**Hit Points** 69 (8d10 + 24)',
      '',
      `${page(3)}# Appendix: Spells`,
      '',
      '## Ember Lash',
      '',
      '*1st-level evocation*',
      '',
      '**Casting Time:** 1 action',
      '',
      '**Range:** 30 feet',
      '',
      '**Components:** V, S',
      '',
      '**Duration:** Instantaneous',
      '',
      'A whip of fire strikes a creature you can see.',
    ].join('\n'),
    refs: REFS,
    source: 'TestBook',
    sections: {},
  });

  it('reads a spell where its Casting Time line is when the config names no spells section', () => {
    expect(r.spell.map((s) => s.name)).toEqual(['Ember Lash']);
  });

  it('says where a stat block that was not read is', () => {
    expect(r.report.needs.filter((n) => /not read/.test(n))).toEqual([
      "1 creature not read: the 'Hit Points' line on page 2 is in no creature, so it stays plain book text",
    ]);
  });

  it('names the record a not-read line belongs to, by the heading above it, so the run can find it later', () => {
    expect(r.report.records).toEqual([
      {
        prop: 'monster',
        name: 'Giant Noggin',
        text: "the converter couldn't read it (its 'Hit Points' line is in no creature)",
        tone: 'info',
        page: 2,
      },
    ]);
    expect(
      r.report.covered.has(r.report.needs.find((n) => /not read/.test(n))!),
    ).toBe(true);
  });
});

describe('convertBook: records the export got wrong around', () => {
  const r = convertBook({
    markdown: [
      '# Chapter 1: The Coast',
      '',
      '## Striga',
      '',
      'Large Undead, Chaotic Evil',
      '',
      '#### **AC** 17 **Initiative** +6 (16)',
      '',
      '**HP** 57 (6d10 + 24) **Speed** 40 ft., Fly 60 ft.',
      '',
      '| | | MOD | SAVE | | | MOD | SAVE | | | MOD | SAVE |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|',
      '| STR | 23 | +6 | +6 | DEX | 15 | +2 | +6 | CON | 16 | +3 | +7 |',
      '| INT | 6 | -2 | -2 | WIS | 17 | +3 | +7 | CHA | 13 | +1 | +1 |',
      '',
      '**Senses** Passive Perception 13 **Languages** Common **CR** 11 (XP 7,200; PB +4)',
      '',
      '## Actions',
      '',
      '**Claw.** *Melee Attack Roll:* +10, reach 5 ft. *Hit:* 13 (2d6 + 6) Slashing damage.',
      '',
      '# Deep Dregs',
      '',
      'Mortals changed by the tide. Deep Knight',
      '',
      'Large aberration (chaotic evil)',
      '',
      '**Armor Class** 18 (natural armor)',
      '',
      '**Hit Points** 59 (7d10 + 21)',
      '',
      '**Speed** 20 ft., swim 60 ft.',
      '',
      '| STR | DEX | CON | INT | WIS | CHA |',
      '|---|---|---|---|---|---|',
      '| 18 (+4) | 15 (+2) | 17 (+3) | 12 (+1) | 15 (+2) | 12 (+1) |',
      '',
      '**Challenge** 3 (700 XP)',
      '',
      '***Bite.*** *Melee Weapon Attack:* +6 to hit, reach 5 ft., one target. *Hit:* 8 (1d8 + 4) piercing damage.',
      '',
      '# New Spell',
      '',
      '## Purge Contamination',
      '',
      '*Level 3 Abjuration (Cleric, Wizard)*',
      '',
      '**Casting Time:** 1 hour **Range**: Touch',
      '',
      '**Components:** V, S',
      '',
      '**Duration:** Instantaneous',
      '',
      'You expel the contamination from a creature.',
    ].join('\n'),
    refs: REFS,
    source: 'TestBook',
    sections: {},
  });

  it('reads a 2024 stat block whose AC line is a heading, and a name at the end of the prose line above', () => {
    expect(r.monster.map((m) => m.name)).toEqual(['Striga', 'Deep Knight']);
    expect(r.report.needs.filter((n) => /not read/.test(n))).toEqual([]);
  });

  it("reads a 2024 spell's level line, with its classes, and fields run together, one with its colon after the bold", () => {
    expect(r.spell).toEqual([
      expect.objectContaining({
        name: 'Purge Contamination',
        level: 3,
        school: 'A',
        time: [{ number: 1, unit: 'hour' }],
        range: { type: 'point', distance: { type: 'touch' } },
        classes: {
          fromClassList: [
            { name: 'Cleric', source: 'PHB' },
            { name: 'Wizard', source: 'PHB' },
          ],
        },
      }),
    ]);
  });

  it("reads a spell whose class line an export made a heading, naming only the book's own class", () => {
    const { spell } = convertBook({
      markdown: [
        '# Spells',
        '',
        '##### Bond Item',
        '',
        '*1st-level conjuration*',
        '',
        '## **Classes:** Inventor **Casting Time:** 1 minute **Range:** Touch **Components:** V, S **Duration:** 8 hours',
        '',
        'You bond with an item.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { spells: { start: 'Spells', end: null } },
    });
    expect(spell).toHaveLength(1);
    expect(spell[0]).toMatchObject({
      name: 'Bond Item',
      time: [{ number: 1, unit: 'minute' }],
      range: { type: 'point', distance: { type: 'touch' } },
      duration: [{ type: 'timed', duration: { type: 'hour', amount: 8 } }],
    });
    // Not an empty list, which the schema refuses.
    expect(spell[0]).not.toHaveProperty('classes');
  });

  it('reads a psionic spell', () => {
    const { spell } = convertBook({
      markdown: [
        '# Spells',
        '',
        '##### Mind Spike',
        '',
        '*2nd-level psionic*',
        '',
        '**Casting Time:** 1 action',
        '',
        '**Range:** 60 feet',
        '',
        '**Components:** V',
        '',
        '**Duration:** Instantaneous',
        '',
        'A spike of thought.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { spells: { start: 'Spells', end: null } },
    });
    expect(spell).toEqual([
      expect.objectContaining({ name: 'Mind Spike', level: 2, school: 'P' }),
    ]);
  });

  it('reads a magic item printed outside the items section', () => {
    const items = convertBook({
      markdown: [
        '# Treasure',
        '',
        '## Ember Wand',
        '',
        '*Wand, uncommon*',
        '',
        'Sparks fly from its tip.',
        '',
        '# The Lair',
        '',
        'The moth guards its hoard.',
        '',
        '## Bone Key',
        '',
        '*Wondrous Item, Rare*',
        '',
        'This bone key opens a gate to the Ethereal Plane.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { items: { start: 'Treasure', end: 'The Lair' } },
    });
    expect(items.item.map((i) => i.name)).toEqual([
      'Ember Wand',
      'Bone Key',
    ]);
    expect(items.report.needs.filter((n) => /not read/.test(n))).toEqual([]);
  });

  it('reads a spell printed outside the spells section, as a subclass that teaches its own cantrip', () => {
    const spells = convertBook({
      markdown: [
        '# Spells',
        '',
        '## Ember Lash',
        '',
        '*1st-level evocation*',
        '',
        '**Casting Time:** 1 action',
        '',
        'A whip of fire.',
        '',
        '# Subclasses',
        '',
        'Starting at 7th level, you learn the Jolt cantrip.',
        '',
        '##### **JOLT**',
        '',
        '*Evocation cantrip* (Bard, Wizard)',
        '',
        '**Casting Time:** 1 action',
        '',
        'A jolt of electricity.',
        '',
        '## Sheep Dragon Shepherd',
        '',
        'A monk tradition.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { spells: { start: 'Spells', end: 'Subclasses' } },
    });
    expect(spells.spell.map((x) => x.name)).toEqual(['Ember Lash', 'Jolt']);
    expect(spells.report.needs.filter((n) => /not read/.test(n))).toEqual([]);
  });

  it("counts a subclass's copy of a spell the spells section has as read", () => {
    const jolt = ['##### **JOLT**', '', '*Evocation cantrip (Bard, Wizard)*', '', '**Casting Time:** 1 action', '', 'A jolt of electricity.', ''];
    const spells = convertBook({
      markdown: ['# Spells', '', ...jolt, '# Subclasses', '', 'You learn the Jolt cantrip.', '', ...jolt, '## Sheep Dragon Shepherd', '', 'A monk tradition.'].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { spells: { start: 'Spells', end: 'Subclasses' } },
    });
    expect(spells.spell.map((x) => x.name)).toEqual(['Jolt']);
    expect(spells.report.needs.filter((n) => /not read/.test(n))).toEqual([]);
  });

  it('counts no magic item in a price table row that names a rarity', () => {
    const prices = convertBook({
      markdown: [
        '# Treasure',
        '',
        '## Ember Wand',
        '',
        '*Wand, uncommon*',
        '',
        'Sparks fly from its tip.',
        '',
        '# Brewing',
        '',
        '| Potion          | Cost                  |',
        '|-----------------|-----------------------|',
        '| Uncommon Potion | 75 Gold worth of Muk  |',
        '| Rare Potion     | 300 Gold worth of Muk |',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { items: { start: 'Treasure', end: 'Brewing' } },
    });
    expect(prices.report.needs.filter((n) => /not read/.test(n))).toEqual([]);
  });
});

describe('convertBook: an item heading that made no record', () => {
  const needs = (...lines: string[]) => {
    const r = convertBook({
      markdown: [
        '# Treasure',
        '',
        '## Ember Wand',
        '',
        '*Wand, uncommon*',
        '',
        'Sparks fly from its tip.',
        '',
        '## Odd Thing',
        '',
        ...lines,
        '',
        '# The End',
        '',
        'The moth sleeps.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { items: { start: 'Treasure', end: 'The End' } },
    });
    return {
      items: r.item.map((i) => i.name),
      needs: r.report.needs.filter((n) => /not read/.test(n)),
      records: r.report.records.map((x) => x.name),
    };
  };

  it.each([
    ['not in italics', ['Weapon (any sword). Rare. Requires Attunement.']],
    ['not in italics, before its text', ['Ring, rare This band is cold.']],
    ['another kind, with a period', ['*Trinket (bone). Rare.*']],
    ['another kind, before its text', ['*Trinket, rare (requires attunement)* A bone.']],
    ['another mark between', ['*Armor (light) – Very Rare* It is soft.']],
    ['after a first line', ['*A gift of the fen.*', '', '*Ring, rare* The band is cold.']],
    ['after a first line, with attunement', ['*A gift of the fen.*', '', '*Ring, rare (requires attunement)*']],
    ['a heading split in two', ['## *Weapon (any sword),*', '', '*Rare*']],
  ])('is told when its type line is %s', (_, lines) => {
    const r = needs(...lines);
    expect(r.items).toEqual(['Ember Wand']);
    expect(r.needs).toHaveLength(1);
    expect(r.needs[0]).toMatch(/^1 magic item not read/);
    expect(r.records).toEqual(['Odd Thing']);
  });

  it.each([
    ['Armor, rare in these hills, costs double.'],
    ['*Potion, rare* bottles cost 50 gp.'],
    ['*Ring the bell, for rare is the guest.*'],
    ['*Deep Speech, Common*'],
    ['A rare ring lies here.'],
    ['Weapons. Rarely found here.'],
  ])('stays quiet on "%s"', (line) => {
    expect(needs(line).needs).toEqual([]);
  });
});
