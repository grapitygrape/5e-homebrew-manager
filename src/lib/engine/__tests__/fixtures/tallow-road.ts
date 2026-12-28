/** A made-up book with every kind of document, built with the real exporter. */
import { sendRows } from '../../foundry/send-rows.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
  FOUNDRY_TYPES,
} from '../../json-renderer/foundry/index.ts';
import type { Obj } from '../../../util.ts';

export const S = 'TTR';
const D6 = (caption: string) => ({
  type: 'table',
  caption,
  colLabels: ['d6', 'What happens'],
  rows: [
    ['1-3', 'Smoke'],
    ['4-6', 'Wax'],
  ],
});
export const spell = (name: string, text: string, extra: Obj = {}) => ({
  name,
  source: S,
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true },
  duration: [{ type: 'instant' }],
  entries: [text],
  ...extra,
});

export const BREW: Obj = {
  _meta: { sources: [{ json: S, abbreviation: S, full: 'The Tallow Road' }] },
  class: [
    {
      name: 'Chandler',
      source: S,
      hd: { number: 1, faces: 8 },
      proficiency: ['int', 'wis'],
      startingProficiencies: {
        skills: [{ choose: { from: ['arcana', 'history'], count: 1 } }],
      },
      classFeatures: [
        `Trimmed Wick|Chandler|${S}|1`,
        `Second Flame|Chandler|${S}|2`,
      ],
      subclassTitle: 'Guild',
    },
  ],
  classFeature: [
    {
      name: 'Trimmed Wick',
      source: S,
      className: 'Chandler',
      classSource: S,
      level: 1,
      entries: [`You learn the {@spell Tallow Spark|${S}} spell.`],
    },
    {
      name: 'Second Flame',
      source: S,
      className: 'Chandler',
      classSource: S,
      level: 2,
      entries: ['You regain {@dice 1d6} hit points.'],
    },
  ],
  subclass: [
    {
      name: 'Guild of Soot',
      shortName: 'Soot',
      source: S,
      className: 'Chandler',
      classSource: S,
      subclassFeatures: [`Soot Step|Chandler|${S}|Soot|${S}|3`],
    },
  ],
  subclassFeature: [
    {
      name: 'Soot Step',
      source: S,
      className: 'Chandler',
      classSource: S,
      subclassShortName: 'Soot',
      subclassSource: S,
      level: 3,
      entries: ['You teleport 10 feet.'],
    },
  ],
  race: [
    {
      name: 'Waxborn',
      source: S,
      size: ['M'],
      speed: 30,
      entries: [
        {
          type: 'entries',
          name: 'Slow Melt',
          entries: ['You have resistance to cold damage.'],
        },
      ],
    },
  ],
  subrace: [
    {
      name: 'Beeswax',
      source: S,
      raceName: 'Waxborn',
      raceSource: S,
      entries: [
        { type: 'entries', name: 'Sweet Smell', entries: ['Bees like you.'] },
      ],
    },
  ],
  monster: [
    {
      name: 'Candle Wight',
      source: S,
      size: ['M'],
      type: 'undead',
      alignment: ['N'],
      ac: [12],
      hp: { average: 9, formula: '2d8' },
      speed: { walk: 30 },
      str: 10,
      dex: 10,
      con: 10,
      int: 10,
      wis: 10,
      cha: 10,
      passive: 10,
      cr: '1/4',
      trait: [{ name: 'Drip', entries: ['Wax drips from it.'] }],
      _versions: [
        {
          name: 'Candle Wight (Snuffed)',
          source: S,
          trait: [{ name: 'Dark', entries: ['It gives no light.'] }],
        },
      ],
    },
  ],
  item: [
    {
      name: 'Cinder Box',
      source: S,
      rarity: 'rare',
      wondrous: true,
      entries: ['Open it and roll.', D6('Cinder Box Contents')],
    },
    {
      name: 'Fenwalker Boots',
      source: S,
      rarity: 'uncommon',
      wondrous: true,
      entries: ['You ignore mud.'],
    },
  ],
  table: [
    {
      name: 'Road Hazards',
      source: S,
      colLabels: ['d6', 'Hazard'],
      rows: [
        ['1-3', 'Mud'],
        ['4-6', 'Bees'],
      ],
    },
  ],
  condition: [
    { name: 'Waxed', source: S, entries: ['You are slow.'] },
    { name: 'Singed', source: S, entries: ['You smell.'] },
  ],
  deck: [
    {
      name: 'Soot Deck',
      source: S,
      cards: [`Ash|Soot Deck|${S}`],
      entries: ['Draw one.'],
    },
  ],
  card: [
    { name: 'Ash', source: S, set: 'Soot Deck', entries: ['You sneeze.'] },
  ],
  book: [
    {
      name: 'The Tallow Road',
      id: S,
      source: S,
      contents: [{ name: 'The Road' }],
    },
  ],
  bookData: [
    {
      id: S,
      source: S,
      data: [
        {
          type: 'section',
          name: 'The Road',
          entries: ['It is long.', D6('Road Weather')],
        },
      ],
    },
  ],
  spell: [
    spell('Tallow Spark', 'The target takes {@damage 1d6} fire damage.'),
    spell('Grave Bloom', 'Flowers grow.'),
  ],
};

/** A trial build's compendia: links in the text need an id for each. */
const PENDING = Object.fromEntries(
  FOUNDRY_TYPES.map((t) => [t.key, `pending.${t.key}`]),
);
const copy = (): Obj => structuredClone(BREW);
export const build = (brew: Obj) =>
  exportForFoundry(
    brew,
    {
      source: brewSource(brew),
      rules: brewRules(brew),
      packs: PENDING,
      world: { everySpell: true },
    },
    { folders: false },
  ).packs as unknown as Parameters<typeof sendRows>[2];
