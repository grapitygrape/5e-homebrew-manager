/**
 * Traps, hazards and objects in the intake: what is asked about, what an answer
 * may give, and what of it reaches the actor, the feature on it and the Send to
 * Foundry page. On made-up ones.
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
import type { IntakeFiles } from '../intake/review.ts';
import { finishedDocuments } from '../intake/second-read.ts';
import { leftOutOf } from '../foundry/left-out.ts';
import { sendRows } from '../foundry/send-rows.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import { brewRules, brewSource, exportForFoundry } from '../json-renderer/foundry/index.ts';
import type { Obj } from '../../util.ts';

const S = 'TestBrew';
const refs = intakeReference();
const exporter = (brew: Obj) => exportForFoundry(brew, { source: brewSource(brew), rules: brewRules(brew) }) as never;
const book = (more: Obj): Obj => ({ _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Brew' }] }, ...more });

const BELL: Obj = {
  name: 'Sour Bell', source: S, trapHazType: 'MAG',
  entries: ['When a creature opens the gate, the bell tolls. Each creature within 20 feet must make a DC 14 Constitution saving throw or take 2d6 thunder damage. The bell has AC 17 and 12 hit points.'],
};
const FROST: Obj = { name: 'Black Rime', source: S, entries: ['A creature that touches the rime takes 1d8 cold damage.'] };
/** Its shot is an action of its own, and its text says what else it does. */
const SLING: Obj = {
  name: 'Tar Sling', source: S, objectType: 'SW', size: ['L'], ac: 15, hp: { special: 'three times your tinker level' },
  entries: ['When it breaks, each creature within 5 feet takes 1d6 fire damage.'],
  actionEntries: [{ type: 'actions', name: 'Hurl', entries: [{ type: 'attack', attackType: 'RW', attackEntries: ['+5 to hit, range 60/240 ft., one target.'], hitEntries: ['7 ({@damage 2d6}) fire damage.'] }] }],
};
const WINCH: Obj = { name: 'Winch', source: S, objectType: 'U', size: ['M'], ac: 12, hp: 9, actionEntries: SLING.actionEntries };

const read = (brew: Obj) => {
  const ctx = prepareIntake(brew, { exporter, refs });
  const [call] = planIntake(ctx, emptyIntakeState(), gateForPlan(ctx, emptyIntakeState()));
  return { ctx, call };
};
/** What an answer for one record comes to, the others kept; `prop` picks it. */
const answer = (brew: Obj, prop: string, given: Obj) => {
  const { ctx, call } = read(brew);
  const records = call.records.map((r) => ({ key: r.key, verdict: 'keep', why: 'x', ...(r.key.prop === prop && { verdict: 'change', ...given }) }));
  // As the schema answers: it knows none of these arrays.
  const validate = (b: Obj) => ['foundryTrap', 'foundryHazard', 'foundryObject'].filter((k) => b[k]).map((k) => `${k}: must NOT have additional properties`);
  const res = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records })}\n\`\`\``, { validate } as never);
  const record = res.records.find((r) => r.key.prop === prop)!;
  const sent = () => {
    const done = applyIntakeOverlay(brew, withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: '' })])).brew;
    return (exporter(done) as { packs: { documents: { data: Obj }[] }[] }).packs[0].documents[0].data as { system: { attributes: Obj }; items: { name: string; system: { activities: Record<string, Obj> } }[] };
  };
  return { ctx, call, record, errors: record.errors.join('\n'), sent, dry: res.dry.get(record.id)! };
};
/** The files of a run in which it was answered, and nobody has looked yet. */
const files = ({ ctx, call, record }: ReturnType<typeof answer>) => ({
  state: { ...emptyIntakeState(), records: { [record.id]: { key: record.key, hash: ctx.record.get(record.id)!.hash, status: 'proposed', call: call.id } }, calls: { [call.id]: { repliedAt: 't1' } } },
  calls: [{ ...call, dnd5e: refs.dnd5e, template: 'x', createdAt: 't0', promptTokens: 1 }],
  results: { [call.id]: { records: [record] } },
  replied: [call.id],
  overlay: emptyOverlay(),
}) as unknown as IntakeFiles;
const toll = (dc: Obj): Obj => ({
  quote: 'must make a DC 14 Constitution saving throw', type: 'save', activation: { type: 'special', condition: 'A creature opens the gate' },
  target: { template: { type: 'radius', size: '20', units: 'ft' } },
  save: { ability: ['con'], dc }, damage: { onSave: 'none', parts: [{ number: 2, denomination: 6, types: ['thunder'] }] },
});
const DC14 = { calculation: '', formula: '14' };

describe('a trap or hazard in the intake', () => {
  it('is asked about with its own guide, though its converter only says its text is unread', () => {
    const { ctx, call } = read(book({ trap: [BELL], hazard: [FROST] }));
    expect(call.records.map((r) => r.key.prop)).toEqual(['trap', 'hazard']);
    const { text } = promptForCall(ctx, call);
    expect(text).toContain('KIND: traps, hazards and objects');
    expect(text).toContain('nobody has read its text yet');
  });

  it("puts the buttons on its feature, and what breaks it on its actor's sheet", () => {
    const a = answer(book({ trap: [BELL] }), 'trap', { system: { ac: 17, hp: 12 }, activities: [toll(DC14)] });
    const { ctx, record, errors, sent, dry } = a;
    expect(errors).toBe('');
    expect(dry.errors).toEqual([]);
    expect(dry.after[0]).toContain('Armor Class 17, 12 hit points');
    const { system, items } = sent();
    expect(system.attributes.ac).toEqual({ calc: 'natural', flat: 17 });
    expect(system.attributes.hp).toMatchObject({ value: 12, max: 12 });
    expect(Object.values(items[0].system.activities).map((a) => a.type)).toEqual(['save']);
    expect(plainParts(finishedDocuments(ctx, files(a)).get(record.id)!).slice(0, 2)).toEqual([{ label: 'Armor Class', value: '17' }, { label: 'Hit points', value: '12' }]);
  });

  it('refuses a number its text lacks, and one it could only work out for itself', () => {
    const errors = (given: Obj) => answer(book({ trap: [BELL] }), 'trap', given).errors;
    expect(errors({ system: { ac: 16 } })).toContain("ac 16 isn't in the record's text");
    expect(errors({ activities: [toll({ calculation: 'con', formula: '' })] })).toContain('a trap works out no DC by itself');
    expect(errors({ activities: [{ quote: 'the bell tolls', type: 'attack', attack: { ability: 'dex', bonus: '' } }] })).toContain('a trap adds nothing to an attack by itself');
  });
});

describe('an object in the intake', () => {
  it('has its text and each action as records of their own, with its numbers in words told', () => {
    const { ctx, call } = read(book({ object: [{ ...SLING, immune: ['poison'] }] }));
    expect(call.records.map((r) => [r.key.prop, r.key.name])).toEqual([['object', 'Tar Sling'], ['action', 'Hurl']]);
    const { text } = promptForCall(ctx, call);
    expect(text).toContain('Hit Points: three times your tinker level');
    expect(text).toContain('"sheet":{"armorClass":15,"immuneTo":["poison"]}');
  });

  it('takes an action’s printed bonus onto its attack, and nothing of its text’s with it', () => {
    const { ctx } = read(book({ object: [SLING] }));
    const attack = Object.keys((ctx.reading.byRecord.get(ctx.families[0].records[1].id)!.data.system as { activities: Obj }).activities)[0];
    const { errors, sent } = answer(book({ object: [SLING] }), 'action', { activities: [{ foundryId: attack, quote: '+5 to hit', attack: { flat: true, bonus: '5' } }] });
    expect(errors).toBe('');
    const [text, hurl] = sent().items;
    expect(Object.values(hurl.system.activities)[0].attack).toMatchObject({ ability: 'none', flat: true, bonus: '5' });
    expect(text.system.activities).toEqual({});
  });

  it('with no text is asked about for its actions alone', () => {
    expect(read(book({ object: [WINCH] })).call.records.map((r) => r.key.prop)).toEqual(['action']);
  });
});

describe('the Send to Foundry page', () => {
  it('has them under one heading, and no longer among what is left out', () => {
    const brew = book({ trap: [BELL], hazard: [FROST], object: [SLING, WINCH] });
    const { ctx } = read(brew);
    const rows = sendRows(brew, ctx.families, (exporter(brew) as { packs: never[] }).packs);
    expect(rows.map((r) => [r.group, r.name])).toEqual([['trap', 'Sour Bell'], ['trap', 'Black Rime'], ['trap', 'Tar Sling'], ['trap', 'Winch']]);
    expect(leftOutOf(brew)).toEqual([]);
  });
});
