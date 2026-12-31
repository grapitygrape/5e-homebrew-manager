/**
 * Character creation options in the intake: they are asked about with a guide
 * of their own, what an answer gives reaches the feature, and they have a
 * group of their own on the Send to Foundry page. On made-up options.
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

const TOUCHED: Obj = {
  name: 'Marsh-Touched',
  source: S,
  optionType: ['DG'],
  entries: [
    'The marsh has marked you.',
    { type: 'entries', name: 'Mire Hide', entries: ['You have resistance to poison damage.'] },
    { type: 'entries', name: 'Sinking Step', entries: ['As a bonus action, you regain 1d6 hit points.'] },
  ],
};
const brew: Obj = { _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Brew' }] }, charoption: [TOUCHED] };
const ctx = prepareIntake(brew, { exporter, refs });
const [call] = planIntake(ctx, emptyIntakeState(), gateForPlan(ctx, emptyIntakeState()));

describe('character options in the intake', () => {
  it('asks about one with its own guide', () => {
    expect(call.records.map((r) => r.key.prop)).toEqual(['charoption']);
    expect(promptForCall(ctx, call).text).toContain('KIND: character options');
  });

  it("puts an answer on its feature, though a file has no list for it", () => {
    const answer = {
      key: call.records[0].key,
      verdict: 'change',
      why: 'x',
      effects: [
        {
          quote: 'You have resistance to poison damage.',
          foundryId: 'mirehide',
          name: 'Mire Hide',
          transfer: true,
          changes: [{ key: 'system.traits.dr.value', mode: 'add', value: 'poison' }],
        },
      ],
    };
    // As the schema answers: it knows no "foundryCharoption".
    const validate = (b: Obj) => (b.foundryCharoption ? ['foundryCharoption: must NOT have additional properties'] : []);
    const [record] = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [answer] })}\n\`\`\``, { validate } as never).records;
    expect(record.errors).toEqual([]);
    const overlay = withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: '' })]);
    const { packs } = exporter(applyIntakeOverlay(brew, overlay).brew) as {
      packs: { key: string; documents: { data: { effects: Obj[] } }[] }[];
    };
    expect(JSON.stringify(packs.find((p) => p.key === 'charoption')!.documents[0].data.effects)).toContain('system.traits.dr.value');
  });

  it('has them under a heading of their own, and no longer among what is left out', () => {
    const rows = sendRows(brew, ctx.families, (exporter(brew) as { packs: never[] }).packs);
    expect(rows.map((r) => [r.group, r.name])).toEqual([['charoption', 'Marsh-Touched']]);
    expect(leftOutOf(brew)).toEqual([]);
  });
});
