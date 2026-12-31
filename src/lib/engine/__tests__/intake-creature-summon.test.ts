/**
 * A creature's own record in the intake: which ones are asked about, what an
 * answer may give (its own numbers, a "Summon" feature for whoever it belongs
 * to, a line for Manual Steps), and what of it reaches the document, the
 * second read and the Send to Foundry page. On made-up creatures.
 */
import { describe, expect, it } from 'vitest';
import {
  checkCall,
  documentToRead,
  emptyIntakeState,
  emptyOverlay,
  finishedDocuments,
  gateAll,
  gateForPlan,
  overlayRecord,
  plainParts,
  planIntake,
  prepareIntake,
  promptForCall,
  secondReadPrompt,
  unreadDocuments,
  withAccepted,
  type IntakeFiles,
} from '../intake/index.ts';
import { applyIntakeOverlay } from '../intake/overlay.ts';
import { noteRecord } from '../intake/state.ts';
import { docKey, goingDocuments, sendRows } from '../foundry/send-rows.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import { brewRules, brewSource, exportableTypes, exportForFoundry } from '../json-renderer/foundry/index.ts';
import type { Obj } from '../../util.ts';

const S = 'TestBrew';
const refs = intakeReference();
const exporter = (brew: Obj) => exportForFoundry(brew, { source: brewSource(brew), rules: brewRules(brew) }) as never;

const creature = (more: Obj): Obj => ({
  source: S, size: ['M'], type: 'construct', ac: [13], hp: { average: 22, formula: '4d8 + 4' }, speed: { walk: 40 },
  str: 14, dex: 14, con: 12, int: 3, wis: 10, cha: 1, passive: 10, cr: '1',
  ...more,
});
/** Hit points and Armor Class from its owner. */
const HOUND = creature({
  name: 'Tin Hound',
  ac: [{ special: '13 plus PB' }],
  hp: { special: '5 + five times your tinker level' },
  action: [{ name: 'Snap', entries: ['{@atk mw} {@hitYourSpellAttack} to hit, reach 5 ft., one target. {@h}{@damage 1d6} piercing damage.'] }],
});
/** A plain number in odd words. */
const TITAN = creature({ name: 'Slag Titan', hp: { special: '200 (Damage Threshold 10)' }, trait: [{ name: 'Molten', entries: ['It sheds bright light for 20 feet.'] }] });
/** More for each player. */
const KING = creature({ name: 'Kiln King', hp: { special: '80 plus 25 per player character' } });
const PLAIN = creature({ name: 'Clay Rat' });

const spell = (more: Obj): Obj => ({
  source: S, level: 1, school: 'C', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true }, duration: [{ type: 'instant' }], ...more,
});
const book = (more: Obj): Obj => ({ _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Brew' }] }, ...more });

const read = (brew: Obj) => {
  const ctx = prepareIntake(brew, { exporter, refs });
  const gated = gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) });
  return { ctx, gated, calls: planIntake(ctx, emptyIntakeState(), gated) };
};
/** The creatures asked about themselves. */
const asked = (brew: Obj, gapsOnly = false): string[] => {
  const { ctx } = read(brew);
  return [...gateForPlan(ctx, emptyIntakeState(), gapsOnly).values()].flat().filter((g) => g.record.key.prop === 'monster').map((g) => g.record.key.name);
};

describe("which creatures' own records are asked about", () => {
  it('asks when words hold a number, or its rolls take one of its owner, and no other time', () => {
    const stray = creature({ name: 'Brass Wasp', action: HOUND.action });
    expect(asked(book({ monster: [HOUND, TITAN, KING, PLAIN, stray] }))).toEqual(['Tin Hound', 'Slag Titan', 'Kiln King', 'Brass Wasp']);
    expect(asked(book({ monster: [HOUND, PLAIN] }), true)).toEqual(['Tin Hound']);
  });

  it("leaves one that an entry's own summon places to that summon", () => {
    const by = (entries: string[], more: Obj = {}) => asked(book({ monster: [{ ...HOUND, ...more }], spell: [spell({ name: 'Call Tin', entries })] }));
    expect(by([`You call {@creature Tin Hound|${S}|a hound}.`])).toEqual([]);
    expect(by(['A hound of metal appears.'], { summonedBySpell: `Call Tin|${S}` })).toEqual([]);
    expect(by(['Sparks fly.'])).toEqual(['Tin Hound']);
  });

  it('asks about one that only a table or another stat block tags', () => {
    const tag = `{@creature Tin Hound|${S}}`;
    const table = { name: 'Road Encounters', source: S, colLabels: ['d2', 'Who'], rows: [['1', tag], ['2', 'nobody']] };
    const smith = { ...PLAIN, trait: [{ name: 'Kennel', entries: [`It keeps two ${tag}s.`] }] };
    expect(asked(book({ monster: [HOUND, smith], table: [table] }))).toEqual(['Tin Hound']);
  });
});

/** The file's one creature asked about: its prompt, and a reply for it. */
const asking = (monster: Obj, more: Obj = {}) => {
  const brew = book({ monster: [monster], ...more });
  const { ctx, calls } = read(brew);
  const key = { prop: 'monster', name: monster.name as string, source: S };
  const call = calls.find((c) => c.records.some((r) => r.key.prop === 'monster'))!;
  const id = call.records.find((r) => r.key.prop === 'monster')!.id;
  const reply = (answer: Obj) => {
    const res = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key, verdict: 'change', why: 'x', ...answer }] })}\n\`\`\``);
    return { record: res.records.find((r) => r.id === id)!, dry: res.dry.get(id)! };
  };
  const errors = (answer: Obj) => reply(answer).record.errors.join('\n');
  return { ctx, call, id, brew, reply, errors, text: promptForCall(ctx, call).text };
};
const summon = (more: Obj = {}): Obj => ({ quote: '5 + five times your tinker level', type: 'summon', activation: { type: 'action' }, ...more });
const RIGHT = { bonuses: { hp: '5 + 5 * @classes.tinker.levels', ac: '1 + @prof' }, match: { proficiency: true, attacks: true }, description: 'Your hound of tin, with hit points that grow with your tinker level.' };

describe('the request for one', () => {
  it('shows what its document lacks, and the parts another request asks about', () => {
    const { text } = asking(HOUND);
    expect(text).toContain('its document has Armor Class 12, its stat block says "13 plus PB"; and 0 hit points, its stat block says "5 + five times your tinker level"');
    expect(text).toContain('no entry of the file that is asked about places it');
  });
});

describe('what an answer for one may give', () => {
  it('has nothing asked of a number alone, which the converter reads', () => {
    const { text, errors } = asking({ ...HOUND, ac: [13], hp: { special: '20' } });
    expect(text).toContain('its document has the Armor Class, hit points and Challenge Rating of its stat block');
    expect(errors({ verdict: 'keep' })).toBe('');
  });

  it('takes a summon that fills what the document lacks, and places the creature itself', () => {
    const { reply } = asking(HOUND);
    const { record, dry } = reply({ activities: [summon(RIGHT)] });
    expect(record.errors).toEqual([]);
    expect(JSON.stringify(record.side)).toContain(`@creature[Tin Hound|${S}]`);
    const after = dry.after.join('\n');
    expect(after).toContain('Summon Tin Hound');
    expect(after).toContain('5 + 5 * @classes.tinker.levels');
  });

  it('refuses one that leaves the hit points or the Armor Class out, unless it says why', () => {
    const { errors } = asking(HOUND);
    const hp = { hp: RIGHT.bonuses.hp };
    expect(errors({ activities: [summon({ bonuses: hp })] })).toContain('has Armor Class 12');
    expect(errors({ activities: [summon({ bonuses: { ac: '1' } })] })).toContain('has 0 hit points');
    expect(errors({ activities: [summon({ bonuses: hp })], leftOut: [{ quote: '13 plus PB', reason: 'Armor Class: add your proficiency bonus by hand' }] })).toBe('');
    expect(errors({ verdict: 'keep' })).toContain('has 0 hit points');
  });

  it("refuses a slot's level, another creature, and anything that isn't its own to give", () => {
    const { errors } = asking(HOUND);
    expect(errors({ activities: [summon({ ...RIGHT, bonuses: { ...RIGHT.bonuses, hp: '5 * @item.level' } })] })).toContain('@item.level');
    expect(errors({ activities: [summon({ ...RIGHT, profiles: [{ uuid: '@creature[Wolf|MM]' }] })] })).toContain('Wolf');
    expect(errors({ activities: [summon(RIGHT), { quote: 'to hit', type: 'utility', name: 'Bark', activation: { type: 'action' } }] })).toContain('only a "summon"');
    expect(errors({ activities: [summon(RIGHT)], effects: [{ quote: 'to hit', foundryId: 'tough', name: 'Tough' }] })).toContain('no effects');
    expect(errors({ activities: [summon(RIGHT)], system: { attributes: { hp: { max: 5 } } } })).toContain('"attributes"');
  });

  it('writes a plain number into the document, and nothing else of it changes', () => {
    const { reply, errors, ctx, brew } = asking(TITAN);
    const { record, dry } = reply({ system: { hp: 200 } });
    expect(record.errors).toEqual([]);
    expect(dry.after.join('\n')).toContain('200 hit points');
    const doc = (b: Obj) => (exporter(b) as { packs: { key: string; documents: { data: Obj }[] }[] }).packs.find((p) => p.key === 'monster')!.documents[0].data;
    const done = applyIntakeOverlay(brew, withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: '' })])).brew;
    const was = structuredClone((doc(ctx.brew).system as Obj).attributes as Obj);
    expect((doc(done).system as Obj).attributes).toEqual({ ...was, hp: { ...(was.hp as Obj), value: 200, max: 200 } });
    expect(errors({ system: { hp: 250 } })).toContain('250');
    expect(asking({ ...TITAN, hp: { special: '1,230 (60d20 + 600)' } }).errors({ system: { hp: 1230 } })).toBe('');
    expect(errors({ system: { hp: 200, ac: 13 } })).toContain('Armor Class');
    expect(errors({ system: { hp: 'lots' } })).toContain('plain number');
  });

  it('writes a Challenge Rating that stands in words, whose bonus its rolls then have', () => {
    const golem = creature({ name: 'Kiln Golem', cr: "same as its maker's level (minimum CR of 9)", save: { con: '+5' }, action: [{ name: 'Slam', entries: ['{@atk mw} {@hit 6} to hit, reach 5 ft., one target. {@h}{@damage 1d8 + 2} bludgeoning damage.'] }] });
    const { reply, errors, text } = asking(golem);
    expect(text).toContain('no Challenge Rating, its stat block says "same as its maker');
    expect(errors({ verdict: 'keep' })).toContain('has no Challenge Rating');
    expect(errors({ system: { cr: 12 } })).toContain('Challenge Rating 12');
    expect(errors({ system: { cr: 'nine' } })).toContain('not "nine"');
    const { record, dry } = reply({ system: { cr: 9 } });
    expect(record.errors).toEqual([]);
    expect(dry.after.join('\n')).toContain('Challenge Rating 9');
    // Constitution 12 is +1, and challenge 9 a bonus of 4.
    const done = applyIntakeOverlay(book({ monster: [golem] }), withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: '' })])).brew;
    const { packs } = exporter(done) as { packs: { key: string; documents: { data: Obj }[] }[] };
    const { system, items } = packs.find((p) => p.key === 'monster')!.documents[0].data as { system: { details: Obj; abilities: { con: Obj } }; items: { system: { activities: Record<string, { attack: Obj }> } }[] };
    expect(Object.values(items[0].system.activities)[0].attack.bonus).toBe('');
    expect([system.details.cr, system.abilities.con]).toEqual([9, { value: 12, proficient: 1 }]);
    const { errors: rider } = asking(creature({ name: 'Moss Mount', cr: '— with a rider (1/4 by itself)' }));
    expect([rider({ system: { cr: '1/4' } }), rider({ system: { cr: 4 } })]).toEqual(['', expect.stringContaining('Challenge Rating 4')]);
  });

  it('asks for a Challenge Rating also of one that an entry places, but not of one that has none', () => {
    const tag = `{@creature Tin Hound|${S}}`;
    const by = (cr: string) => asked(book({ monster: [{ ...HOUND, cr }], spell: [spell({ name: 'Call Tin', entries: [`You call ${tag}.`] })] }));
    expect([by('spell level'), by('Unknown'), by('—'), by('4 (3 by day)')]).toEqual([['Tin Hound'], [], [], []]);
  });

  it('has what no document can hold said for Manual Steps', () => {
    const { reply, errors } = asking(KING);
    expect(errors({ verdict: 'keep' })).toContain('80 plus 25 per player character');
    const { record } = reply({ verdict: 'keep', leftOut: [{ quote: '80 plus 25 per player character', reason: 'Hit points: add 25 for each player character.' }] });
    expect([record.verdict, record.errors]).toEqual(['keep', []]);
  });
});

describe("one asked about for the creator's note", () => {
  const noted = (monster: Obj, more: Obj = {}) => {
    const { ctx } = read(book({ monster: [monster], ...more }));
    const key = { prop: 'monster', name: monster.name as string, source: S };
    const id = [...ctx.record.values()].find((r) => r.key.prop === 'monster')!.id;
    const state = noteRecord(emptyIntakeState(), key, 'Its owner calls it.', 't1');
    const call = planIntake(ctx, state, gateForPlan(ctx, state)).find((c) => c.records.some((r) => r.id === id))!;
    const errors = (answer: Obj) => checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key, verdict: 'change', why: 'x', ...answer }] })}\n\`\`\``).records.find((r) => r.id === id)!.errors.join('\n');
    return { errors, text: promptForCall(ctx, call, state).text };
  };

  it('may get a summon, unless another entry places it, and any field the note asks for', () => {
    const { errors } = noted({ ...PLAIN, trait: [{ name: 'Loyal', entries: ['It comes when called.'] }] });
    expect(errors({ activities: [summon({ quote: 'It comes when called.' })] })).toBe('');
    expect(errors({ system: { abilities: { con: { proficient: 1 } } } })).toBe('');
    const placed = noted(HOUND, { spell: [spell({ name: 'Call Tin', entries: [`You call {@creature Tin Hound|${S}}.`] })] });
    expect(placed.text).toContain('another entry of the file places it');
    expect(placed.errors({ activities: [summon(RIGHT)] })).toContain('a second one');
    expect(placed.errors({ verdict: 'keep' })).toBe('');
  });
});

/** An app's files with this answer waiting for a decision. */
const files = (a: ReturnType<typeof asking>, record: ReturnType<ReturnType<typeof asking>['reply']>['record']) => ({
  state: {
    ...emptyIntakeState(),
    records: { [a.id]: { key: record.key, hash: a.ctx.record.get(a.id)!.hash, status: record.verdict === 'keep' ? 'kept' : 'proposed', call: a.call.id } },
    calls: { [a.call.id]: { repliedAt: 't1' } },
  },
  calls: [{ ...a.call, dnd5e: refs.dnd5e, template: 'intake-28', createdAt: 't0', promptTokens: 1 }],
  results: { [a.call.id]: { records: [record] } },
  replied: [a.call.id],
  overlay: emptyOverlay(),
}) as unknown as IntakeFiles;

describe('what a reader and the creator see of it', () => {
  it('shows both the numbers and the feature, and what is left to do by hand', () => {
    const a = asking(HOUND);
    const { record } = a.reply({ activities: [summon(RIGHT)], leftOut: [{ quote: 'to hit', reason: 'Its bite counts as magical: say so when it matters.' }] });
    const [entry] = unreadDocuments(a.ctx, files(a, record));
    const shown = JSON.stringify(documentToRead(entry.doc));
    expect(shown).toContain('1 + @prof');
    expect(shown).not.toContain('"movement"');
    expect(secondReadPrompt([entry])).toContain('Its bite counts as magical');
    const said = plainParts(finishedDocuments(a.ctx, files(a, record)).get(a.id)!).map((p) => `${p.label}: ${p.value}`).join('\n');
    expect(said).toMatch(/Summon Tin Hound: .*hit points/);
    expect(said).not.toContain('Buttons: None');
  });

  it("shows a creature's own numbers", () => {
    const a = asking(TITAN);
    const { record } = a.reply({ system: { hp: 200 } });
    expect(plainParts(finishedDocuments(a.ctx, files(a, record)).get(a.id)!)).toContainEqual({ label: 'Hit points', value: '200' });
  });
});

describe('its feature on the way to Foundry', () => {
  it("goes with its creature's row, and is gone when the answer is", () => {
    const a = asking(HOUND, { spell: [spell({ name: 'Ember Lash', entries: ['A whip of fire.'] })] });
    const { record } = a.reply({ activities: [summon(RIGHT)] });
    const overlay = withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: '' })]);
    const sent = (brew: Obj) => {
      const { packs } = exporter(brew) as { packs: Parameters<typeof sendRows>[2] };
      const rows = sendRows(brew, a.ctx.families, packs);
      const row = rows.find((r) => r.name === 'Tin Hound')!;
      const going = goingDocuments(rows, new Set([row.id]), packs);
      return packs.flatMap((p) => p.documents.filter((d) => going.has(docKey(p.key, String(d.data._id)))).map((d) => `${p.key}: ${d.name}`));
    };
    const brew = applyIntakeOverlay(a.brew, overlay).brew;
    expect(sent(brew)).toEqual(['monster: Tin Hound', 'feat: Summon Tin Hound']);
    expect(sent(a.brew)).toEqual(['monster: Tin Hound']);
    expect(exportableTypes(brew).map((t) => t.key)).toContain('feat');
    expect(exportableTypes(a.brew).map((t) => t.key)).not.toContain('feat');
  });
});
