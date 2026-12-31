/**
 * Vehicles in the intake: what is asked about, what an answer for the vehicle's
 * own record, a part of it or an upgrade may give, and what of it reaches the
 * sheet and the Send to Foundry page. On made-up vehicles.
 */
import { describe, expect, it } from 'vitest';
import {
  checkCall,
  emptyIntakeState,
  emptyOverlay,
  gateForPlan,
  overlayRecord,
  plainParts,
  planIntake,
  prepareIntake,
  promptForCall,
  withAccepted,
} from '../intake/index.ts';
import { applyIntakeOverlay } from '../intake/overlay.ts';
import { sendRows } from '../foundry/send-rows.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import { brewRules, brewSource, exportForFoundry } from '../json-renderer/foundry/index.ts';
import type { Obj } from '../../util.ts';

const S = 'TestBrew';
const refs = intakeReference();
const exporter = (brew: Obj) => exportForFoundry(brew, { source: brewSource(brew), rules: brewRules(brew) }) as never;
const book = (more: Obj): Obj => ({ _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Brew' }] }, ...more });

/** A ship whose numbers are all in its text. */
const COMET: Obj = {
  name: 'Comet Skiff',
  source: S,
  vehicleType: 'SHIP',
  capCargo: 5,
  other: [
    {
      name: 'Ship Stats',
      entries: [
        'Armor Class 17. Hull Points 1,240, ignoring any hit of less than 15. Crew 12. It sails between stars at a speed of 300 feet.',
        'On its turn the skiff can take 2 actions, only one with fewer than 8 crew, and none with fewer than 3.',
      ],
    },
    { name: 'Traits', entries: [{ type: 'entries', name: 'Tail of Sparks', entries: ['It leaves a trail that glows for 1 hour.'] }] },
    {
      name: 'Weapons',
      entries: [{ type: 'entries', name: 'Star Lance', entries: ['{@atk rw} +9 to hit, range 600 ft., one target. {@h}{@damage 4d8} mega radiant damage.'] }],
    },
  ],
};
/** One whose fields have everything. */
const BARGE: Obj = {
  name: 'Mud Barge', source: S, vehicleType: 'SHIP', terrain: ['sea'], size: 'G', capCrew: 4, capPassenger: 10, pace: 2,
  hull: { ac: 11, hp: 90 },
  weapon: [{ name: 'Bow Sling', ac: 13, hp: 20, crew: 1, entries: ['{@atk rw} {@hit 4} to hit, range 60/240 ft., one target. {@h}7 ({@damage 2d6}) bludgeoning damage.'] }],
};
const PLATES: Obj = { name: 'Moss Plates', source: S, upgradeType: ['SHP:H'], entries: ["The hull's Armor Class increases by 2."] };

const read = (brew: Obj) => {
  const ctx = prepareIntake(brew, { exporter, refs });
  const gated = gateForPlan(ctx, emptyIntakeState());
  return { ctx, gated, calls: planIntake(ctx, emptyIntakeState(), gated) };
};
/** The request that has a record, and a reply that answers it and keeps the others. */
const asking = (brew: Obj, key: Obj) => {
  const { ctx, calls } = read(brew);
  const is = (k: object) => Object.entries(key).every(([f, v]) => (k as Obj)[f] === v);
  const call = calls.find((c) => c.records.some((r) => is(r.key)))!;
  const id = call.records.find((r) => is(r.key))!.id;
  const reply = (answer: Obj) => {
    const records = call.records.map((r) => (r.id === id ? { key: r.key, verdict: 'change', why: 'x', ...answer } : { key: r.key, verdict: 'keep', why: 'x' }));
    const res = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records })}\n\`\`\``);
    return { record: res.records.find((r) => r.id === id)!, dry: res.dry.get(id)! };
  };
  return { ctx, call, reply, errors: (a: Obj) => reply(a).record.errors.join('\n'), text: promptForCall(ctx, call).text };
};
const own = (v: Obj) => asking(book({ vehicle: [v] }), { prop: 'vehicle' });
const RIGHT = { kind: 'space', ac: 17, hp: 1240, dt: 15, crew: 12, speed: { fly: 300 }, actions: [3, 8] };

describe('what is asked about', () => {
  it('asks about a vehicle and each of its parts together, and an upgrade by itself', () => {
    const { calls } = read(book({ vehicle: [COMET], vehicleUpgrade: [PLATES] }));
    expect(calls.map((c) => [c.kind, c.records.map((r) => `${r.key.prop} ${r.key.name}`)])).toEqual([
      ['vehicle', ['vehicle Comet Skiff', 'trait Tail of Sparks', 'action Star Lance']],
      ['vehicle', ['vehicleUpgrade Moss Plates']],
    ]);
  });

  it("asks for only a gap's sake when its fields leave out a number, not when they have them all", () => {
    const { ctx } = read(book({ vehicle: [COMET, BARGE] }));
    const names = [...gateForPlan(ctx, emptyIntakeState(), true).values()].flat().map((g) => g.record.key.name);
    expect(names).toContain('Comet Skiff');
    expect(names).not.toContain('Mud Barge');
  });

  it('asks once about a weapon two ships have, and again when its hit points differ', () => {
    const named = (name: string, more: Obj = {}) => ({ ...BARGE, name, weapon: [{ ...(BARGE.weapon as Obj[])[0], ...more }] });
    const slings = (...ships: Obj[]) => read(book({ vehicle: ships })).calls.flatMap((c) => c.records).filter((r) => r.key.name === 'Bow Sling').length;
    expect(slings(BARGE, named('Reed Barge'))).toBe(1);
    expect(slings(BARGE, named('Reed Barge', { hp: 45 }))).toBe(2);
  });

  it('shows what the sheet has now, and the text beside its parts', () => {
    const { text } = own(COMET);
    expect(text).toContain('its sheet now: {"kind":"water","size":"lg","cargo":{"value":5,"units":"tn"}}');
    expect(text).toContain('Hull Points 1,240');
    expect(text).toContain('KIND: vehicles');
  });
});

describe("an answer for the vehicle's own record", () => {
  it('puts the numbers of its text on the sheet, and leaves the rest of it', () => {
    const { ctx, reply } = own(COMET);
    const { record, dry } = reply({ system: RIGHT });
    expect(record.errors).toEqual([]);
    expect(dry.errors).toEqual([]);
    const done = applyIntakeOverlay(ctx.brew, withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: '' })])).brew;
    const doc = (exporter(done) as { packs: { key: string; documents: { data: Obj }[] }[] }).packs.find((p) => p.key === 'vehicle')!.documents[0].data;
    expect(doc.system).toMatchObject({
      details: { type: 'space' },
      crew: { max: 12 },
      attributes: {
        ac: { calc: 'natural', flat: 17 },
        hp: { value: 1240, max: 1240, dt: 15 },
        movement: { fly: '300', units: 'ft' },
        capacity: { cargo: { value: 5, units: 'tn' } },
        actions: { stations: false, max: 2, thresholds: { 0: 3, 1: 8, 2: null } },
      },
    });
    expect(plainParts(doc)).toContainEqual({ label: 'Actions a turn', value: '1 with 3 crew, 2 with 8 crew' });
  });

  it('refuses a number its text lacks, and one left out without a word', () => {
    const { errors } = own(COMET);
    expect(errors({ system: { ...RIGHT, ac: 19 } })).toContain('ac 19');
    expect(errors({ system: { ...RIGHT, ac: undefined } })).toContain('no armor class');
    expect(errors({ verdict: 'keep' })).toContain('no hit points');
    expect(errors({ system: { ...RIGHT, ac: undefined }, leftOut: [{ quote: 'Armor Class 17', reason: 'Armor Class: it changes with its shields.' }] })).toBe('');
    expect(own(BARGE).errors({ verdict: 'keep' })).toBe('');
  });

  it("refuses anything that isn't its own to give", () => {
    const { errors } = own(COMET);
    expect(errors({ system: { ...RIGHT, attributes: {} } })).toContain('"attributes"');
    expect(errors({ system: RIGHT, activities: [{ quote: 'Crew 12', type: 'utility' }] })).toContain('no "activities"');
    expect(errors({ system: { ...RIGHT, kind: 'spaceship' } })).toContain('spaceship');
    expect(errors({ system: { ...RIGHT, actions: [3, 8, 12, 15] } })).toContain('three at most');
  });
});

describe('an answer for a part', () => {
  const lance = () => {
    const at = asking(book({ vehicle: [COMET] }), { name: 'Star Lance' });
    const doc = at.ctx.reading.byRecord.get(at.call.records.find((r) => r.key.name === 'Star Lance')!.id)!;
    const id = Object.keys((doc.data.system as { activities: Obj }).activities)[0];
    // Its own record's numbers aren't what is looked at here.
    return { ...at, answer: (attack: Obj, more: Obj = {}) => ({ activities: [{ quote: '+9 to hit', foundryId: id, attack }], system: { damage: { base: { number: 4, denomination: 8, types: ['radiant'] } } }, ...more }) };
  };

  it('fills in the bonus and damage the converter could not read, with nothing of the ship in it', () => {
    const { reply, answer } = lance();
    const { record, dry } = reply(answer({ flat: true, bonus: '9' }));
    expect(record.errors).toEqual([]);
    expect(dry.errors).toEqual([]);
    expect(dry.after.join('\n')).toMatch(/9/);
    expect(JSON.stringify(record.side)).toContain('"ability":"none"');
  });

  it("refuses numbers a vehicle doesn't have", () => {
    const { errors, answer } = lance();
    expect(errors(answer({ flat: false, bonus: '@prof' }))).toContain('adds nothing to an attack by itself');
    expect(errors(answer({ flat: true, bonus: '7' }))).toContain('7 to hit');
    const save = { quote: 'one target', type: 'save', activation: { type: 'action' }, save: { ability: ['dex'], dc: { calculation: 'spellcasting' } } };
    expect(errors({ activities: [save] })).toContain('works out no DC by itself');
  });
});

describe('on the Send to Foundry page', () => {
  it('has a row for the vehicle with its parts, and one for the upgrade', () => {
    const brew = book({ vehicle: [COMET], vehicleUpgrade: [PLATES] });
    const { ctx } = read(brew);
    const rows = sendRows(brew, ctx.families, (exporter(brew) as { packs: never[] }).packs);
    expect(rows.map((r) => [r.group, r.name, r.records.length, r.docs.length])).toEqual([
      ['vehicle', 'Comet Skiff', 3, 1],
      ['vehicle', 'Moss Plates', 1, 1],
    ]);
  });
});
