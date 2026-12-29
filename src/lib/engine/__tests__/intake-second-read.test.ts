/** Tests for the second read (engine/intake/second-read.ts, state.ts
 * `markSecondRead`) and the plain-words view of a document (plain.ts); on
 * made-up records. */
import { describe, it, expect } from 'vitest';
import {
  decide,
  documentToRead,
  emptyIntakeState,
  entryState,
  intakeStateText,
  lastAnswers,
  markReplied,
  markSecondRead,
  markSent,
  parseIntakeState,
  plainParts,
  planRun,
  readSecondReply,
  secondReadBatches,
  secondReadNote,
  secondReadPrompt,
  SECOND_READ_RECORDS,
  type IntakeResultFile,
  type IntakeResultRecord,
  type SecondReadRecord,
} from '../intake/index.ts';

const key = { prop: 'item', name: 'Tide Bell', source: 'TestBrew' };
const id = 'item|tide bell|testbrew';
const doc = {
  name: 'Tide Bell',
  type: 'equipment',
  img: 'icons/bell.webp',
  system: {
    description: { value: 'long' },
    attunement: 'required',
    uses: { max: '3', spent: 0, recovery: [{ period: 'dawn', type: 'recoverAll' }] },
    activities: {
      aaaaaaaaaaaaaaaa: {
        _id: 'aaaaaaaaaaaaaaaa',
        type: 'save',
        name: 'Ring the Bell',
        activation: { type: 'action', value: null, override: false },
        consumption: { targets: [{ type: 'itemUses', value: '1' }] },
        save: { ability: ['con'], dc: { calculation: 'spellcasting', formula: '' } },
        damage: { onSave: 'none', parts: [{ number: 3, denomination: 6, types: ['thunder'] }] },
        target: { template: { type: 'cone', size: '30' } },
        effects: [{ _id: 'deafxxxxxxxxxxxx' }],
      },
      bbbbbbbbbbbbbbbb: { _id: 'bbbbbbbbbbbbbbbb', type: 'attack', attack: { type: { value: 'melee', classification: 'weapon' } } },
    },
  },
  effects: [{ _id: 'deafxxxxxxxxxxxx', name: 'Ringing Ears', statuses: ['deafened'], duration: { value: 1, units: 'rounds' }, system: { changes: [] } }],
};
const record = (n = 1): SecondReadRecord => ({
  id: `${id}${n}`,
  name: 'Tide Bell',
  text: { name: 'Tide Bell', source: 'TestBrew', charges: 3, entries: ['You can ring this bell. {@damage 3d6} thunder damage.'] },
  doc,
});

describe('the second read: request and reply', () => {
  it("shows the text, the record's own fields and the document without its empty fields", () => {
    const text = secondReadPrompt([record()]);
    expect(text).toContain('===== ENTRY 1: Tide Bell');
    expect(text).toContain('You can ring this bell. 3d6 thunder damage.');
    expect(text).toContain('"charges":3');
    expect(text).not.toContain('bell.webp');
    expect(text).not.toContain('"override":false');
  });

  it('says which spells its subclass already gives, so a list of them is no fault', () => {
    expect(secondReadPrompt([{ ...record(), spells: ['level 3: bane, shield'] }])).toContain('already puts on the sheet, prepared: no fault that this document lacks them\nlevel 3: bane, shield');
    expect(secondReadPrompt([record()])).not.toContain('already puts on the sheet');
  });

  it("shows a class what its features say, as its own text has none of it", () => {
    const text = secondReadPrompt([{ ...record(), features: ['**Wicks** (level 1): You learn two wicks.'] }]);
    expect(text).toMatch(/--- Its features' text\..*\n\*\*Wicks\*\* \(level 1\): You learn two wicks\.\n--- The Foundry document/);
    expect(secondReadPrompt([record()])).not.toContain("Its features' text");
  });

  it("says whether an attack adds the weapon's damage, which an empty field would hide", () => {
    const shown = documentToRead(doc) as { system: { activities: Record<string, { damage: { includeBase: boolean } }> } };
    expect(shown.system.activities.bbbbbbbbbbbbbbbb.damage.includeBase).toBe(true);
    const off = structuredClone(doc) as unknown as { system: { activities: Record<string, { damage?: unknown }> } };
    off.system.activities.bbbbbbbbbbbbbbbb.damage = { includeBase: false };
    expect(JSON.stringify(documentToRead(off))).toContain('"includeBase":false');
  });

  it('says when a base Armor Class counts only without armor', () => {
    const gate = (visibility: object) => JSON.stringify(documentToRead({ type: 'feat', system: { activities: { a: { type: 'utility', visibility } } } }));
    expect(gate({ level: { min: 5, max: null }, identifier: 'monk', requireMagic: true })).toContain('"visibility":{"level":{"min":5},"identifier":"monk"}');
    expect(gate({ level: { min: null, max: null }, identifier: '' })).not.toContain('visibility');
    const worn = { type: 'feat', system: {}, effects: [{ transfer: true, disabled: false, system: { changes: [{ key: 'system.attributes.ac.formulas', value: { formula: '13', armored: false } }] } }] };
    const shown = JSON.stringify(documentToRead(worn));
    expect(shown).toContain('"armored":false');
    expect(shown).not.toContain('disabled');
  });

  it('keeps a request to a size a reader does well', () => {
    const many = Array.from({ length: SECOND_READ_RECORDS + 1 }, (_, i) => record(i));
    expect(secondReadBatches(many).map((b) => b.length)).toEqual([SECOND_READ_RECORDS, 1]);
    const long = { ...record(), text: { entries: ['word '.repeat(20_000)] } };
    expect(secondReadBatches([long, record()]).map((b) => b.length)).toEqual([1, 1]);
  });

  it('reads the verdicts by entry without the written check, and leaves out what the reply garbled', () => {
    const got = readSecondReply([record(1), record(2), record(3)], '```json\n{"1":{"check":[["3d8 fire","3d6 fire","no"]],"verdict":"wrong","why":"It rolls 3d6."},"2":{"verdict":"great"}}\n```', 'now');
    expect([...got]).toEqual([[`${id}1`, { verdict: 'wrong', why: 'It rolls 3d6.', at: 'now' }]]);
    expect(() => readSecondReply([record()], 'Sorry, no.', 'now')).toThrow();
  });
});

describe('the second read: what happens to a record', () => {
  const gated = { key, hash: 'h1' };
  const answered = () => {
    const sent = markSent(emptyIntakeState(), { id: 'c1', sentAt: 't0' }, [gated]);
    return markReplied(sent, 'c1', [{ id, outcome: 'change' }], 't1');
  };
  const wrong = new Map([[id, { verdict: 'wrong' as const, why: 'It rolls 2d6; the text says 3d6.', at: 't2' }]]);

  it('asks again once with the reason, then leaves a second "wrong" to the creator', () => {
    let state = markSecondRead(answered(), wrong, secondReadNote);
    expect(state.records[id].redo).toContain('It rolls 2d6; the text says 3d6.');
    expect(planRun(state, [gated]).send).toHaveLength(1);

    state = markSent(state, { id: 'c2', sentAt: 't3' }, [gated]);
    expect(state.records[id].second).toBeUndefined();
    state = markReplied(state, 'c2', [{ id, outcome: 'change' }], 't4');
    state = markSecondRead(state, wrong, secondReadNote);
    expect(state.records[id].redo).toBeUndefined();
    expect(state.records[id].second?.verdict).toBe('wrong');
  });

  it('puts one accepted before in front of the creator when it is wrong again', () => {
    const accepted = decide(answered(), id, 'accepted', 't2');
    expect(markSecondRead(accepted, wrong, secondReadNote).records[id]).toMatchObject({ status: 'accepted', first: { status: 'proposed' } });
    const fixed = { ...accepted, records: { [id]: { ...accepted.records[id], secondFix: true as const } } };
    expect(markSecondRead(fixed, wrong, secondReadNote).records[id]).toMatchObject({ status: 'proposed', second: { verdict: 'wrong' } });
  });

  const heals = new Map([[id, { verdict: 'wrong' as const, why: 'It heals 2d8, not 3d8.', at: 't2' }]]);
  const correcting = () => {
    const called = markSecondRead(markReplied(markSent(emptyIntakeState(), { id: 'c1', sentAt: 't0' }, [{ key, hash: 'h' }]), 'c1', [{ id, outcome: 'change' }], 't1'), heals, secondReadNote);
    return markSent(called, { id: 'c2', sentAt: 't3' }, [{ key, hash: 'h' }]);
  };

  it('comes back, still called wrong, when no correction passes the checks', () => {
    const bad = [{ id, outcome: 'invalid' as const, reason: 'no such key' }];
    const once = parseIntakeState(intakeStateText(markReplied(correcting(), 'c2', bad, 't4'))).state;
    expect(once.records[id]).toMatchObject({ status: 'invalid', problems: 'no such key', last: 'c2' });
    const twice = markReplied(markSent(once, { id: 'c3', sentAt: 't5' }, [{ key, hash: 'h' }]), 'c3', bad, 't6');
    expect(twice.records[id]).toMatchObject({ status: 'proposed', call: 'c1', second: { verdict: 'wrong', why: 'It heals 2d8, not 3d8.' } });
    expect(entryState({ status: 'proposed', result: { flags: [], leftOut: [] } as unknown as IntakeResultRecord }, twice.records[id]).stand).toBe('look');
  });

  it('shows the model the answer it is to correct, and no other', () => {
    const answer = (n: number) => ({ call: `c${n}`, checkedAt: '', errors: [], records: [{ id, key, verdict: 'change', why: `answer ${n}`, leftOut: [], proposed: { activities: [{ type: 'heal' }] } }] }) as unknown as IntakeResultFile;
    const state = correcting();
    expect(state.records[id].last).toBe('c1');
    const results = { c1: answer(1), c2: answer(2) };
    expect(lastAnswers({ state, results }).get(id)).toEqual({ verdict: 'change', why: 'answer 1', activities: [{ type: 'heal' }] });
    const done = markReplied(state, 'c2', [{ id, outcome: 'change' }], 't4');
    expect(lastAnswers({ state: done, results }).size).toBe(0);
    expect(done.records[id].first).toBeUndefined();
  });

  it('starts afresh when the text changes', () => {
    const state = markSent(markSecondRead(answered(), wrong, secondReadNote), { id: 'c2', sentAt: 't3' }, [{ key, hash: 'h2' }]);
    expect(state.records[id].secondFix).toBeUndefined();
  });

  it('is kept in the state file', () => {
    const state = markSecondRead(answered(), wrong, secondReadNote);
    expect(parseIntakeState(intakeStateText(state)).state).toEqual(state);
  });
});

describe('entryState', () => {
  const result = (over: Partial<IntakeResultRecord> = {}): IntakeResultRecord => ({
    id, key, verdict: 'change', why: '', errors: [], warnings: [], flags: [], leftOut: [], quotes: [], proposed: {}, ...over,
  });
  const rec = { key, hash: 'h', status: 'proposed' as const, at: 't' };

  it('stops an entry only for a reason', () => {
    expect(entryState({ status: 'proposed', result: result() }, rec).stand).toBe('ready');
    expect(entryState({ status: 'proposed', result: result({ flags: ['warnings'] }) }, { ...rec, second: { verdict: 'small', why: 'x', at: 't' } }).stand).toBe('ready');
    expect(entryState({ status: 'proposed', result: result() }, { ...rec, second: { verdict: 'wrong', why: 'It says +1.', at: 't' } })).toEqual({ stand: 'look', why: 'It says +1.' });
    expect(entryState({ status: 'proposed', result: result({ flags: ['assumed-rule'], leftOut: [{ assumed: true, reason: 'The text gives no save DC.' }] }) }, rec)).toEqual({ stand: 'look', why: 'The text gives no save DC.' });
    expect(entryState({ status: 'invalid', result: result({ verdict: 'invalid' }) }, { ...rec, status: 'invalid' }).stand).toBe('look');
    expect(entryState({ status: 'rejected', result: result() }, { ...rec, status: 'rejected' }).stand).toBe('text-only');
    expect(entryState({ status: 'proposed', result: result() }, { ...rec, redo: 'again' }).stand).toBe('reading');
  });
});

describe('plainParts', () => {
  it("says a document in the creator's words", () => {
    expect(plainParts(doc)).toEqual([
      { label: 'Attunement', value: 'Required' },
      { label: 'Charges', value: '3, all back at dawn' },
      { label: 'Ring the Bell', value: "Action, spends 1 charge, Constitution save, the user's own spell save DC, 3d6 thunder, none on a success, 30-foot cone" },
      { label: 'Attack', value: 'Melee attack' },
      { label: 'Ringing Ears', value: 'Deafened, for 1 round' },
    ]);
    expect(plainParts({ type: 'loot', system: {} })).toEqual([{ label: 'Buttons', value: 'None' }]);
  });

  it('says formulas in words, and whose numbers they take', () => {
    const effect = (changes: object[], more: object = {}) =>
      plainParts({ type: 'equipment', system: {}, effects: [{ name: 'E', system: { changes }, ...more }] })[0].value;
    const ac = (value: string, replacement?: string) => effect([{ key: 'system.attributes.ac.bonus', type: 'add', value, replacement }], { transfer: !replacement });
    expect(ac('2')).toBe('AC +2, always on');
    expect(ac('@prof')).toBe('AC + proficiency bonus, always on');
    expect(ac('-@abilities.cha.mod', 'origin')).toBe("AC - the user's Charisma modifier");
    expect(ac('max(1, min(@prof, 3))')).toBe('AC by formula, always on');
    expect(effect([], { statuses: ['prone'], duration: { expiry: 'sourceStart' } })).toBe("Prone, until the start of the user's next turn");
    const add = (key: string, value: string) => ({ key: `system.${key}`, type: 'add', value });
    expect(effect([add('traits.di.value', 'fire'), add('traits.di.value', 'cold'), add('traits.ci.value', 'charmed'), add('traits.ci.value', 'frightened')])).toBe("Immunity to fire and cold, can't be charmed or frightened");
    expect(effect([add('traits.dr.value', '-fire'), add('traits.ci.value', '-charmed')])).toBe('No resistance to fire, can be charmed');
    expect(effect(['mwak', 'rwak', 'msak', 'rsak'].map((a) => add(`rolls.attack.${a}.bonus`, '-2')))).toBe('Attacks -2');
    expect(effect([add('abilities.dex.save.roll.mode', '1'), add('skills.ste.roll.mode', '1'), { ...add('skills.ste.value', '1'), type: 'upgrade' }])).toBe('Advantage on Dexterity saves and Stealth checks, proficient in Stealth');
    expect(effect([{ key: 'system.attributes.movement.speeds.fly', type: 'upgrade', value: '30' }, { key: 'system.attributes.movement.multiplier', type: 'multiply', value: '0.5' }])).toBe('Fly speed at least 30, speed halved');
    expect(effect([add('traits.size', '1')])).toBe('1 size larger');
    expect(effect([add('traits.size', '-2')])).toBe('2 sizes smaller');
    expect(effect([{ key: 'system.traits.size', type: 'override', value: 'lg' }])).toBe('Size lg');
    expect(effect([{ key: 'system.attributes.ac.calc', type: 'override', value: 'custom' }, { key: 'system.attributes.ac.formulas', type: 'add', value: { formula: '13 + @abilities.dex.mod' } }])).toBe('AC 13 + Dexterity modifier');
    const uses = (max: string) => plainParts({ type: 'equipment', system: { uses: { max, recovery: [{ period: 'lr', type: 'recoverAll' }] } } })[0].value;
    expect(uses('@prof')).toBe('Proficiency bonus, all back on a Long Rest');
    expect(uses('floor(@classes.blood-hunter.levels / 2)')).toBe('Blood hunter level / 2, rounded down, all back on a Long Rest');
    expect(plainParts({ type: 'weapon', system: { activities: { a: { type: 'save', save: { ability: ['dex'], dc: { formula: '8 + @mod + @prof' } } } } } })[0].value).toBe('Dexterity save, DC 8 + ability modifier + proficiency bonus');
  });
});
