/**
 * Bastion facilities in the intake: asked about with a guide of their own, the
 * numbers of an answer reach the Bastion tab, and what dnd5e couldn't use is
 * refused. And the Send to Foundry page's rows for them and for what becomes
 * a journal. On made-up records.
 */
import { describe, expect, it } from 'vitest';
import {
  checkCall,
  emptyIntakeState,
  emptyOverlay,
  gateForPlan,
  overlayRecord,
  planIntake,
  prepareIntake,
  promptForCall,
  withAccepted,
} from '../intake/index.ts';
import { applyIntakeOverlay } from '../intake/overlay.ts';
import { plainParts } from '../intake/plain.ts';
import { leftOutOf } from '../foundry/left-out.ts';
import { rowAt, sendRows } from '../foundry/send-rows.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import { brewRules, brewSource, exportForFoundry } from '../json-renderer/foundry/index.ts';
import type { Obj } from '../../util.ts';

const S = 'TestBrew';
const refs = intakeReference();
const exporter = (brew: Obj) => exportForFoundry(brew, { source: brewSource(brew), rules: brewRules(brew) }) as never;

const PEN: Obj = {
  name: 'Eel Pen',
  source: S,
  facilityType: 'special',
  level: 9,
  space: ['roomy'],
  hirelings: [{ exact: 2 }],
  orders: ['trade'],
  entries: ['The pen keeps up to a dozen eels, and eight Bastion Defenders sleep above it. A sale brings 20 percent more than you paid.'],
};
const DEITY: Obj = { name: 'Mother Mire', source: S, pantheon: 'Fen', entries: ['She waits.'] };
const brew: Obj = { _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Brew' }] }, facility: [PEN], deity: [DEITY] };
const ctx = prepareIntake(brew, { exporter, refs });
const [call, ...others] = planIntake(ctx, emptyIntakeState(), gateForPlan(ctx, emptyIntakeState()));

/** An answer that changes the pen's numbers, as checked. */
const checked = (system: Obj) => {
  const answer = { key: call.records[0].key, verdict: 'change', why: 'x', system };
  // As the schema answers: it knows no "foundryFacility".
  const validate = (b: Obj) => (b.foundryFacility ? ['foundryFacility: must NOT have additional properties'] : []);
  return checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [answer] })}\n\`\`\``, { validate } as never).records[0];
};

describe('bastion facilities in the intake', () => {
  it('asks about one with its own guide, and about no journal', () => {
    expect(call.records.map((r) => r.key.prop)).toEqual(['facility']);
    expect(others).toEqual([]);
    expect(promptForCall(ctx, call).text).toContain('KIND: bastion facilities');
  });

  it("puts an answer's numbers where the Bastion tab reads them", () => {
    const record = checked({ defenders: 8, creatures: 12, profit: 20 });
    expect(record.errors).toEqual([]);
    const overlay = withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: '' })]);
    const { packs } = exporter(applyIntakeOverlay(brew, overlay).brew) as { packs: { key: string; documents: { data: Obj }[] }[] };
    const { data } = packs.find((p) => p.key === 'facility')!.documents[0];
    expect(data.system).toMatchObject({ order: 'trade', hirelings: { max: 2 }, defenders: { max: 8 }, trade: { creatures: { max: 12 }, profit: 20 } });
    expect(plainParts(data)).toContainEqual({ label: 'Defenders', value: 'Room for 8' });
  });

  it('refuses an order dnd5e lacks, a number the text lacks, and a field it has none for', () => {
    expect(checked({ order: 'smoulder' }).errors.join()).toContain('order');
    expect(checked({ defenders: 6 }).errors.join()).toContain("6 isn't in the record's text");
    expect(checked({ cost: 6 }).errors.join()).toContain('no "cost"');
  });
});

describe('facilities and journals on the Send to Foundry page', () => {
  const rows = sendRows(brew, ctx.families, (exporter(brew) as { packs: never[] }).packs);

  it('lists a facility by name and the deities as one journal', () => {
    expect(rows.map((r) => [r.group, r.name])).toEqual([
      ['facility', 'Eel Pen'],
      ['rule', 'Deities'],
    ]);
    expect(leftOutOf(brew)).toEqual([]);
  });

  it("finds a deity's journal from the deity in the file", () => {
    expect(rowAt(rows, 'deity', DEITY)?.name).toBe('Deities');
  });
});
