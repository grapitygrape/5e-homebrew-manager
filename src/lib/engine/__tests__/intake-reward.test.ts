/**
 * Rewards and cult boons in the intake: they are asked about, what an answer
 * gives reaches the feature, a charm's uses may stay spent, and they have a
 * group of their own on the Send to Foundry page. On made-up rewards.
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
import { leftOutOf } from '../foundry/left-out.ts';
import { sendRows } from '../foundry/send-rows.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import { brewRules, brewSource, exportForFoundry } from '../json-renderer/foundry/index.ts';
import type { Obj } from '../../util.ts';

const S = 'TestBrew';
const refs = intakeReference();
const exporter = (brew: Obj) => exportForFoundry(brew, { source: brewSource(brew), rules: brewRules(brew) }) as never;
const book = (more: Obj): Obj => ({ _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Brew' }] }, ...more });

const KNOT: Obj = {
  name: 'Charm of the Knot', source: S, type: 'Charm',
  entries: ['As an action you tie a knot in the air and regain 2d8 hit points. Once used three times, the charm vanishes from you.'],
};
const NAP: Obj = {
  name: 'Charm of Naps', source: S, type: 'Charm',
  entries: ['As an action you regain 2d8 hit points. You can do this three times, and regain all uses when you finish a long rest.'],
};
const LANTERN: Obj = { name: 'Lantern Bearer', source: S, type: 'Lamplit', entries: ["The cultist's Wisdom score increases by 2."] };

const asking = (brew: Obj) => {
  const ctx = prepareIntake(brew, { exporter, refs });
  const [call] = planIntake(ctx, emptyIntakeState(), gateForPlan(ctx, emptyIntakeState()));
  const reply = (answer: Obj) => {
    const records = call.records.map((r) => ({ key: r.key, verdict: 'change', why: 'x', ...answer }));
    return checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records })}\n\`\`\``).records[0];
  };
  return { ctx, call, reply };
};
const THRICE: Obj = {
  system: { uses: { max: '3', recovery: [] } },
  activities: [
    {
      foundryId: 'knot', type: 'heal', activation: { type: 'action' }, range: { units: 'self' },
      consumption: { targets: [{ type: 'itemUses', value: '1' }] },
      healing: { number: 2, denomination: 8, types: ['healing'] },
    },
  ],
};

describe('rewards in the intake', () => {
  it('asks about a reward and a cult boon with their own guide', () => {
    const { ctx, call } = asking(book({ reward: [KNOT], boon: [LANTERN] }));
    expect(call.records.map((r) => r.key.prop)).toEqual(['reward', 'boon']);
    expect(promptForCall(ctx, call).text).toContain('KIND: rewards and boons');
  });

  it('takes uses that never come back for a charm that vanishes, and warns where a rest should bring them back', () => {
    const warned = (r: Obj) => asking(book({ reward: [r] })).reply(THRICE).warnings.some((w) => w.includes('no recovery'));
    expect(warned(KNOT)).toBe(false);
    expect(warned(NAP)).toBe(true);
  });

  it("puts a cult boon's answer on its feature, though a file has no list for it", () => {
    const brew = book({ boon: [LANTERN] });
    const { ctx, call } = asking(brew);
    const effects = [{ quote: "The cultist's Wisdom score increases by 2.", foundryId: 'lantern', name: 'Lantern Bearer', transfer: true, changes: [{ key: 'system.abilities.wis.value', mode: 'add', value: '2' }] }];
    // As the schema answers: it knows no "foundryBoon".
    const validate = (b: Obj) => (b.foundryBoon ? ['foundryBoon: must NOT have additional properties'] : []);
    const [record] = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: call.records[0].key, verdict: 'change', why: 'x', effects }] })}\n\`\`\``, { validate } as never).records;
    expect(record.errors).toEqual([]);
    const done = applyIntakeOverlay(brew, withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: '' })])).brew;
    const { packs } = exporter(done) as { packs: { key: string; documents: { data: { effects: Obj[] } }[] }[] };
    expect(JSON.stringify(packs.find((p) => p.key === 'boon')!.documents[0].data.effects)).toContain('system.abilities.wis.value');
  });

  it('has them under a heading of their own, and no longer among what is left out', () => {
    const brew = book({ reward: [KNOT], boon: [LANTERN] });
    const rows = sendRows(brew, asking(brew).ctx.families, (exporter(brew) as { packs: never[] }).packs);
    expect(rows.map((r) => [r.group, r.name])).toEqual([['reward', 'Charm of the Knot'], ['reward', 'Lantern Bearer']]);
    expect(leftOutOf(brew)).toEqual([]);
  });
});
