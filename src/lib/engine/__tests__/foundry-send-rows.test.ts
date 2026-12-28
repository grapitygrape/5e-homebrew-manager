/**
 * engine/foundry/send-rows.ts: which of an export's documents belong to each
 * entry the Send to Foundry picker lists, on one made-up book with every kind
 * of document that names no entry of its own. Built with the real exporter.
 */
import { describe, expect, it } from 'vitest';
import { docKey, goingDocuments, missingLinks, rowAt, sendRows, versionHash, type SendRow } from '../foundry/send-rows.ts';
import { brewFamilies } from '../intake/families.ts';
import { emptyOverlay, type IntakeOverlay } from '../intake/overlay.ts';
import { brewRules, brewSource, exportForFoundry, FOUNDRY_TYPES } from '../json-renderer/foundry/index.ts';
import type { Obj } from '../../util.ts';

const S = 'TTR';
const D6 = (caption: string) => ({
  type: 'table',
  caption,
  colLabels: ['d6', 'What happens'],
  rows: [['1-3', 'Smoke'], ['4-6', 'Wax']],
});
const spell = (name: string, text: string, extra: Obj = {}) => ({
  name, source: S, level: 1, school: 'V', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true }, duration: [{ type: 'instant' }], entries: [text], ...extra,
});

const BREW: Obj = {
  _meta: { sources: [{ json: S, abbreviation: S, full: 'The Tallow Road' }] },
  class: [{
    name: 'Chandler', source: S, hd: { number: 1, faces: 8 }, proficiency: ['int', 'wis'], startingProficiencies: { skills: [{ choose: { from: ['arcana', 'history'], count: 1 } }] },
    classFeatures: [`Trimmed Wick|Chandler|${S}|1`, `Second Flame|Chandler|${S}|2`], subclassTitle: 'Guild',
  }],
  classFeature: [
    { name: 'Trimmed Wick', source: S, className: 'Chandler', classSource: S, level: 1, entries: [`You learn the {@spell Tallow Spark|${S}} spell.`] },
    { name: 'Second Flame', source: S, className: 'Chandler', classSource: S, level: 2, entries: ['You regain {@dice 1d6} hit points.'] },
  ],
  subclass: [{ name: 'Guild of Soot', shortName: 'Soot', source: S, className: 'Chandler', classSource: S, subclassFeatures: [`Soot Step|Chandler|${S}|Soot|${S}|3`] }],
  subclassFeature: [{ name: 'Soot Step', source: S, className: 'Chandler', classSource: S, subclassShortName: 'Soot', subclassSource: S, level: 3, entries: ['You teleport 10 feet.'] }],
  race: [{ name: 'Waxborn', source: S, size: ['M'], speed: 30, entries: [{ type: 'entries', name: 'Slow Melt', entries: ['You have resistance to cold damage.'] }] }],
  subrace: [{ name: 'Beeswax', source: S, raceName: 'Waxborn', raceSource: S, entries: [{ type: 'entries', name: 'Sweet Smell', entries: ['Bees like you.'] }] }],
  monster: [{
    name: 'Candle Wight', source: S, size: ['M'], type: 'undead', alignment: ['N'], ac: [12], hp: { average: 9, formula: '2d8' }, speed: { walk: 30 },
    str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, passive: 10, cr: '1/4', trait: [{ name: 'Drip', entries: ['Wax drips from it.'] }],
    _versions: [{ name: 'Candle Wight (Snuffed)', source: S, trait: [{ name: 'Dark', entries: ['It gives no light.'] }] }],
  }],
  item: [
    { name: 'Cinder Box', source: S, rarity: 'rare', wondrous: true, entries: ['Open it and roll.', D6('Cinder Box Contents')] },
    { name: 'Fenwalker Boots', source: S, rarity: 'uncommon', wondrous: true, entries: ['You ignore mud.'] },
  ],
  table: [{ name: 'Road Hazards', source: S, colLabels: ['d6', 'Hazard'], rows: [['1-3', 'Mud'], ['4-6', 'Bees']] }],
  condition: [{ name: 'Waxed', source: S, entries: ['You are slow.'] }, { name: 'Singed', source: S, entries: ['You smell.'] }],
  deck: [{ name: 'Soot Deck', source: S, cards: [`Ash|Soot Deck|${S}`], entries: ['Draw one.'] }],
  card: [{ name: 'Ash', source: S, set: 'Soot Deck', entries: ['You sneeze.'] }],
  book: [{ name: 'The Tallow Road', id: S, source: S, contents: [{ name: 'The Road' }] }],
  bookData: [{ id: S, source: S, data: [{ type: 'section', name: 'The Road', entries: ['It is long.', D6('Road Weather')] }] }],
  spell: [spell('Tallow Spark', 'The target takes {@damage 1d6} fire damage.'), spell('Grave Bloom', 'Flowers grow.')],
};

/** A trial build's compendia: links in the text need an id for each. */
const PENDING = Object.fromEntries(FOUNDRY_TYPES.map((t) => [t.key, `pending.${t.key}`]));
const copy = (): Obj => structuredClone(BREW);
const build = (brew: Obj) =>
  exportForFoundry(brew, { source: brewSource(brew), rules: brewRules(brew), packs: PENDING, world: { everySpell: true } }, { folders: false }).packs as unknown as Parameters<typeof sendRows>[2];
const rowsOf = (brew: Obj, packs = build(brew)): SendRow[] => sendRows(brew, brewFamilies(brew), packs);
const named = (rows: SendRow[], name: string): SendRow => {
  const row = rows.find((r) => r.name === name);
  if (!row) throw new Error(`no row ${name}: ${rows.map((r) => r.name).join(', ')}`);
  return row;
};
/** The names of the documents that go with these rows ticked. */
function goes(names: string[]): string[] {
  const packs = build(BREW);
  const rows = rowsOf(BREW, packs);
  const going = goingDocuments(rows, new Set(names.map((n) => named(rows, n).id)), packs);
  return packs.flatMap((p) => p.documents.filter((d) => going.has(docKey(p.key, String(d.data._id)))).map((d) => `${p.key}: ${d.name}`)).sort();
}
/** The rows whose hash an edit changes. */
function changedBy(edit: (brew: Obj) => void): string[] {
  const before = new Map(rowsOf(BREW).map((r) => [r.id, r.hash]));
  const brew = copy();
  edit(brew);
  return rowsOf(brew).filter((r) => before.get(r.id) !== r.hash).map((r) => r.name);
}

describe('rows of a send', () => {
  it('gives every document a row, or takes it along with one', () => {
    const packs = build(BREW);
    const rows = rowsOf(BREW, packs);
    const every = packs.flatMap((p) => p.documents.map((d) => docKey(p.key, String(d.data._id)))).sort();
    expect(packs.map((p) => p.key).sort()).toEqual(['book', 'card', 'class', 'deck', 'item', 'monster', 'race', 'spell', 'table', 'variantrule']);
    expect([...goingDocuments(rows, new Set(rows.map((r) => r.id)), packs)].sort()).toEqual(every);
  });

  it('sends a class whole, and nothing of its subclass', () => {
    expect(goes(['Chandler'])).toEqual(['class: Chandler', 'class: Second Flame', 'class: Trimmed Wick']);
    expect(goes(['Guild of Soot (Chandler)'])).toEqual(['class: Guild of Soot', 'class: Soot Step']);
  });

  it("gives a variant, a subrace and a book's table rows of their own", () => {
    expect(goes(['Candle Wight'])).toEqual(['monster: Candle Wight']);
    expect(goes(['Candle Wight (Snuffed)'])).toEqual(['monster: Candle Wight (Snuffed)']);
    const rows = rowsOf(BREW);
    expect(rows.filter((r) => r.group === 'table').map((r) => r.name).sort()).toEqual(expect.arrayContaining(['Road Hazards']));
    expect(rows.filter((r) => r.group === 'table')).toHaveLength(2);
  });

  it('gives the tables nobody rolls on one row, which an edit of another table leaves alone', () => {
    const brew = copy();
    const prices = { name: 'Candle Prices', source: S, colLabels: ['Candle', 'Price'], rows: [['Tallow', '1 cp']] };
    (brew.table as Obj[]).push(prices);
    const row = (b: Obj) => named(rowsOf(b), 'Tables without dice');
    const was = row(brew);
    expect([was.group, was.docs.length]).toEqual(['table', 1]);
    ((brew.table as Obj[])[0].rows as string[][])[0][1] = 'Deep mud';
    expect(row(brew).hash).toBe(was.hash);
    // The exporter writing the same tables another way isn't a change to them.
    const packs = build(brew);
    for (const p of packs) for (const d of p.documents) if (d.name === 'Tables') d.data.sort = 5;
    expect(named(rowsOf(brew, packs), 'Tables without dice').hash).toBe(was.hash);
    prices.rows[0][1] = '2 cp';
    expect(row(brew).hash).not.toBe(was.hash);
  });

  it("lists a species that is only sent as its subraces under them, with the base's traits to translate", () => {
    const species = rowsOf(BREW).filter((r) => r.group === 'species');
    expect(species.map((r) => r.name)).toEqual(['Beeswax Waxborn']);
    expect(species[0].records.join()).toContain('slow melt');
    expect(goes(['Beeswax Waxborn'])).toEqual(['race: Beeswax Waxborn', 'race: Slow Melt', 'race: Sweet Smell']);
  });

  it("sends an item's table with the item", () => {
    const sent = goes(['Cinder Box']);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toBe('item: Cinder Box');
    expect(sent[1]).toMatch(/^table: Cinder Box/);
    expect(goes(['Fenwalker Boots'])).toEqual(['item: Fenwalker Boots']);
  });

  it('sends the rules of a kind together, a deck with its cards and a book whole', () => {
    expect(rowsOf(BREW).filter((r) => r.group === 'rule').map((r) => r.name)).toEqual(['Conditions']);
    expect(goes(['Soot Deck'])).toEqual(['card: Soot Deck', 'deck: Soot Deck']);
    expect(goes(['The Tallow Road']).every((d) => d.startsWith('book: '))).toBe(true);
  });

  it('names the records a translation asks about, and none for a table', () => {
    const rows = rowsOf(BREW);
    expect(named(rows, 'Chandler').records).toHaveLength(3);
    expect(named(rows, 'Road Hazards').records).toEqual([]);
  });

  it('lists two records of one name and source once', () => {
    const brew = copy();
    (brew.spell as Obj[]).push(spell('Grave Bloom', 'Flowers grow again.'));
    expect(rowsOf(brew).filter((r) => r.name === 'Grave Bloom')).toHaveLength(1);
    const twice = build(BREW).map((p) => ({ ...p, documents: p.documents.flatMap((d) => (d.name === 'Second Flame' ? [d, d] : [d])) }));
    expect(named(rowsOf(BREW, twice), 'Chandler').docs).toHaveLength(3);
  });
});

describe('what counts as a change', () => {
  it("is an edit to the entry's own text", () => {
    expect(changedBy((b) => ((b.spell as Obj[])[1].entries = ['Weeds grow.']))).toEqual(['Grave Bloom']);
    expect(changedBy((b) => ((b.classFeature as Obj[])[1].entries = ['Nothing.']))).toEqual(['Chandler']);
    expect(changedBy((b) => ((b.condition as Obj[])[0].entries = ['You are fast.']))).toEqual(['Conditions']);
    expect(changedBy((b) => ((b.card as Obj[])[0].entries = ['You cough.']))).toEqual(['Soot Deck']);
    expect(changedBy((b) => ((b.table as Obj[])[0].rows = [['1-6', 'Bees']]))).toEqual(['Road Hazards']);
  });

  it("is an edit to the creator's own Foundry data", () => {
    const system = { 'target.affects.count': 2 };
    expect(changedBy((b) => ((b.spell as Obj[])[1].foundrySystem = system))).toEqual(['Grave Bloom']);
    expect(changedBy((b) => (b.foundrySpell = [{ name: 'Grave Bloom', source: S, system }]))).toEqual(['Grave Bloom']);
    const flame = { name: 'Second Flame', source: S, className: 'Chandler', classSource: S, level: 2, system };
    expect(changedBy((b) => (b.foundryClassFeature = [flame]))).toEqual(['Chandler']);
  });

  it('is another accepted translation', () => {
    const row = named(rowsOf(BREW), 'Grave Bloom');
    const with_ = (name: string): IntakeOverlay => ({
      ...emptyOverlay(),
      records: { [row.records[0]]: { side: { array: 'foundrySpell', entry: { name } } } },
    }) as unknown as IntakeOverlay;
    expect(versionHash(row, with_('A'))).toBe(versionHash(row, with_('A')));
    expect(new Set([versionHash(row, emptyOverlay()), versionHash(row, with_('A')), versionHash(row, with_('B'))]).size).toBe(3);
  });
});

describe('links to what stays behind', () => {
  const left = (inWorld: (rows: SendRow[]) => string[]) => {
    const packs = build(BREW);
    const rows = rowsOf(BREW, packs);
    return missingLinks(rows, new Set([named(rows, 'Chandler').id]), packs, new Set(inWorld(rows))).map((l) => [l.row.name, l.from]);
  };

  it('names the entry a ticked one links to, until the world has it', () => {
    expect(left(() => [])).toEqual([['Tallow Spark', ['Chandler']]]);
    expect(left((rows) => [named(rows, 'Tallow Spark').docs[0].split('|')[1]])).toEqual([]);
  });
});

describe('the row that holds an object of the file', () => {
  const rows = rowsOf(BREW);
  const at = (prop: string, entity: Obj, among = rows) => rowAt(among, prop, entity)?.name;
  const first = (prop: string) => (BREW[prop] as Obj[])[0];

  it("is the one whose records have it: a feature stands for its class or subclass", () => {
    expect(at('classFeature', first('classFeature'))).toBe('Chandler');
    expect(at('subclassFeature', first('subclassFeature'))).toBe('Guild of Soot (Chandler)');
    expect(at('race', first('race'))).toBe('Beeswax Waxborn');
    expect(at('spell', first('spell'))).toBe('Tallow Spark');
    expect(at('class', first('class'))).toBe('Chandler');
  });

  it('is else the one that is the object itself, a subclass only of its own class', () => {
    // As a row is when nothing of it is translated.
    const bare = rows.map((r) => ({ ...r, records: [] }));
    expect(at('monster', first('monster'), bare)).toBe('Candle Wight');
    expect(at('table', first('table'), bare)).toBe('Road Hazards');
    expect(at('subclass', first('subclass'), bare)).toBe('Guild of Soot (Chandler)');
    expect(at('subclass', { ...first('subclass'), className: 'Tanner' }, bare)).toBeUndefined();
  });

  it("is a card's deck, and a side entry's record", () => {
    expect(at('card', first('card'))).toBe('Soot Deck');
    expect(at('foundrySpell', { name: 'Grave Bloom', source: S })).toBe('Grave Bloom');
    const flame = { name: 'Second Flame', source: S, className: 'Chandler', classSource: S, level: 2 };
    expect(at('foundryClassFeature', flame)).toBe('Chandler');
  });

  it("is a book's by its id, and the one of its kind for a rule or a table without dice", () => {
    expect(at('bookData', first('bookData'))).toBe('The Tallow Road');
    expect(at('condition', (BREW.condition as Obj[])[1])).toBe('Conditions');
    const prices = { name: 'Candle Prices', source: S, colLabels: ['Candle', 'Price'], rows: [['Tallow', '1 cp']] };
    const brew = { ...copy(), table: [prices] };
    expect(at('table', prices, rowsOf(brew))).toBe('Tables without dice');
  });

  it('is none for what goes nowhere', () => {
    expect(at('_meta', BREW._meta as Obj)).toBeUndefined();
    expect(at('spell', { name: 'Unwritten', source: S })).toBeUndefined();
    expect(at('foundrySpell', { name: 'Unwritten', source: S })).toBeUndefined();
    // A rolled table with no row isn't one of those nobody rolls on.
    const brew = { ...copy(), table: [{ name: 'Candle Prices', source: S, colLabels: ['Candle'], rows: [['Tallow']] }] };
    expect(at('table', first('table'), rowsOf(brew))).toBeUndefined();
  });
});

describe('the row of an object that has no records or entity of its own', () => {
  const rows = rowsOf(BREW);
  const at = (prop: string, entity: Obj, among = rows) => rowAt(among, prop, entity)?.name;
  const first = (prop: string) => (BREW[prop] as Obj[])[0];

  it("is a subrace's merged species, else its species", () => {
    expect(at('subrace', first('subrace'))).toBe('Beeswax Waxborn');
    const plain = rowsOf({ ...copy(), subrace: [] });
    expect(at('subrace', first('subrace'), plain)).toBe('Waxborn');
    expect(at('subrace', { ...first('subrace'), raceName: 'Gone' })).toBeUndefined();
  });

  it("is the class's, subclass's, species' or background's that a feature names, when the file doesn't have that", () => {
    const of = { source: S, classSource: 'OTH', className: 'Tanner', level: 1 };
    const features: [string, string, Obj][] = [
      ['class', 'classFeature', { ...of, name: 'Scrape' }],
      ['class', 'subclassFeature', { ...of, name: 'Soak', subclassShortName: 'Bark', subclassSource: S }],
      ['race', 'raceFeature', { name: 'Keen Ear', source: S, raceName: 'Mothkin', raceSource: 'OTH' }],
      ['background', 'backgroundFeature', { name: 'Hearth', source: S, backgroundName: 'Drover', backgroundSource: 'OTH' }],
    ];
    // What the exporter would make of them, each with the record it names.
    const made = features.map(([key, prop, f], i) => ({ key, label: key, documents: [{ name: String(f.name), data: { _id: `feature${i}` }, record: { prop, ...f } }] }));
    const among = rowsOf(BREW, [...build(BREW), ...made]);
    expect(features.map(([, prop, f]) => at(prop, f, among))).toEqual(['Tanner', 'Bark (Tanner)', 'Mothkin', 'Drover']);
    // With no document there's no row.
    expect(features.map(([, prop, f]) => at(prop, f))).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("is the book's for its place in the index", () => {
    expect(at('book', first('book'))).toBe('The Tallow Road');
    expect(at('book', { ...first('book'), id: 'GONE' })).toBeUndefined();
  });

  it('is none for an object still being written, whatever it lacks', () => {
    const halfWritten: [string, Obj][] = [
      ['subrace', { name: 'Beeswax', source: S }],
      ['subrace', { name: null, source: 7, raceName: null }],
      ['tableGroup', { name: 'Candle Prices', source: S, tables: [null] }],
      ['tableGroup', { tables: null }],
      ['table', { name: 3, rows: null, colLabels: null }],
      ['subclassFeature', { level: null, className: null }],
      ['spell', {}],
    ];
    expect(halfWritten.map(([prop, entity]) => at(prop, entity))).toEqual(halfWritten.map(() => undefined));
  });

  it("is the journal's for a group of tables nobody rolls on", () => {
    const prices = { name: 'Candle Prices', source: S, tables: [{ colLabels: ['Candle', 'Price'], rows: [['Tallow', '1 cp']] }] };
    const brew = { ...copy(), table: [], tableGroup: [prices] };
    const among = rowsOf(brew);
    expect(at('tableGroup', prices, among)).toBe('Tables without dice');
    const rolled = { name: 'Unwritten', source: S, tables: [(BREW.table as Obj[])[0]] };
    expect(at('tableGroup', rolled, among)).toBeUndefined();
  });
});
