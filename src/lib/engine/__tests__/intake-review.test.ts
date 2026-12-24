/** Tests for engine/intake/review.ts and steps.ts — the Prepare for Foundry
 * page's logic: plan and check as the page runs them, proposals by family,
 * the run's counts, the spot check before "accept all", staged decisions,
 * quotes marked in the text, before/after lines; on made-up records. */
import { describe, it, expect } from 'vitest';
import {
  ACCEPT_ALL_HELD,
  acceptAll,
  allowedDecisions,
  applyStaged,
  brewStatus,
  buildReview,
  callFileText,
  checkStep,
  emptyIntakeState,
  emptyOverlay,
  FLAG_TEXT,
  intakeGaps,
  lineChanges,
  markQuotes,
  markReplied,
  pastePrompt,
  planStep,
  prepareIntake,
  promptFromCallFile,
  recordParagraphs,
  reportText,
  reviewFamilyOf,
  runSummary,
  spotCheck,
  staleRecords,
  textCheck,
  withCreatorNotes,
  type ExportLike,
  type IntakeCallMeta,
  type IntakeResultFile,
  type IntakeResultRecord,
  type IntakeState,
  type ReviewFamily,
  type ReviewItem,
} from '../intake/index.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import { brewRules, brewSource, exportForFoundry } from '../json-renderer/foundry/index.ts';

const refs = intakeReference();
const exporter = (b: Record<string, unknown>) =>
  exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {} }, { folders: false }) as unknown as ExportLike;

const brew = {
  _meta: { sources: [{ json: 'TestBrew', abbreviation: 'TB', full: 'Test Brew' }] },
  class: [
    {
      name: 'Tinker',
      source: 'TestBrew',
      hd: { number: 1, faces: 8 },
      proficiency: ['int', 'con'],
      classFeatures: ['Spark Jolt|Tinker|TestBrew|1'],
    },
  ],
  classFeature: [
    {
      name: 'Spark Jolt',
      source: 'TestBrew',
      className: 'Tinker',
      classSource: 'TestBrew',
      level: 1,
      entries: [
        'As a Bonus Action, you touch a creature and deal {@damage 1d6} lightning damage to it. You can use this feature twice, and regain all uses when you finish a Long Rest.',
      ],
    },
  ],
  spell: [
    {
      name: 'Ember Lash',
      source: 'TestBrew',
      level: 1,
      school: 'V',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'feet', amount: 30 } },
      components: { v: true, s: true },
      duration: [{ type: 'instant' }],
      entries: [
        'A whip of fire lashes one creature you can see within range. The target must make a Dexterity saving throw. It takes {@damage 2d6} fire damage on a failed save, or half as much on a successful one.',
      ],
    },
  ],
};

const NOW = '2026-12-15T10:00:00.000Z';

// ---- made-up checked records ------------------------------------------------------

const rec = (name: string, extra: Partial<IntakeResultRecord> = {}): IntakeResultRecord => ({
  id: `spell|${name.toLowerCase()}|testbrew`,
  key: { prop: 'spell', name, source: 'TestBrew' },
  verdict: 'change',
  why: `${name} needs a save.`,
  errors: [],
  warnings: [],
  flags: [],
  leftOut: [],
  quotes: [],
  proposed: {},
  side: { array: 'foundrySpell', entry: { name, source: 'TestBrew', activities: [{ type: 'save' }], _merge: { activities: true } } },
  before: ['activity save'],
  after: ['activity save', 'effect "Burning"'],
  ...extra,
});

/** A run's files with one batch call of these records, replied and checked. */
function filesWith(records: IntakeResultRecord[], statuses: Record<string, IntakeState['records'][string]['status']> = {}) {
  const call: IntakeCallMeta = {
    id: 'spell-abc',
    kind: 'spell',
    label: `spell batch: ${records.map((r) => r.key.name).join(', ')}`,
    families: records.map((r) => `spell:${r.id}`),
    records: records.map((r) => ({ id: r.id, key: r.key, hash: `h-${r.id}`, reasons: ['gap'], gaps: [] })),
    tokens: 100,
    dnd5e: '6.1.2',
    template: 't1',
    createdAt: NOW,
  };
  const state: IntakeState = {
    version: 1,
    records: Object.fromEntries(
      records.map((r) => [
        r.id,
        {
          key: r.key,
          hash: `h-${r.id}`,
          status: statuses[r.id] ?? (r.verdict === 'change' ? 'proposed' : r.verdict === 'keep' ? 'kept' : 'invalid'),
          call: call.id,
          at: NOW,
        },
      ]),
    ),
    calls: { [call.id]: { id: call.id, records: records.map((r) => r.id), sentAt: NOW, repliedAt: NOW } },
  };
  const result: IntakeResultFile = { call: call.id, checkedAt: NOW, errors: [], records };
  return { state, calls: [call], results: { [call.id]: result }, replied: [call.id], overlay: emptyOverlay(), problems: [], canUndo: false };
}

// ---- plan and check, as the page runs them ------------------------------------------

describe('what code built from the text', () => {
  const quote = 'You have darkvision.';
  const reading = (answer: 'right' | 'corrected' | 'unchecked') => ({ what: 'effect' as const, effect: 'e'.repeat(16), quote, answer });
  const right = rec('Right', { verdict: 'keep', readings: [reading('right')] });
  const fixed = rec('Fixed', { flags: ['corrects-reading'], readings: [reading('corrected'), reading('right')] });
  const partly = rec('Partly', { flags: ['unchecked-reading'], readings: [reading('unchecked')] });
  const items = [...buildReview(filesWith([rec('Plain'), right, fixed, partly])).items.values()];

  it('says whether it was checked, corrected or passed over', () => {
    expect(items.map((i) => textCheck(i))).toEqual([undefined, 'right', 'corrected', 'unchecked']);
    const report = reportText('Test.json', [{ call: filesWith([right]).calls[0], result: { call: 'c', checkedAt: NOW, errors: [], records: [right, fixed] } }], NOW);
    expect(report).toContain('checked: all 1 right');
    expect(report).toContain(`effect corrected ("${quote}")`);
  });

  it('is highlighted when corrected and shown first, but not held from accept all', () => {
    expect(FLAG_TEXT['corrects-reading'].label).toBeTruthy();
    expect(spotCheck(items, 2)).toEqual([fixed.id, partly.id]);
    expect(ACCEPT_ALL_HELD).not.toContain('corrects-reading');
  });

  it('is counted apart from gaps while nobody has checked it', () => {
    const ring = { ...brew, item: [{ name: 'Wool Ring', source: 'TestBrew', type: 'RG', rarity: 'rare', entries: ['While wearing this ring, you have darkvision out to a range of 60 feet.'] }] };
    const ctx = prepareIntake(ring, { exporter, refs });
    const plan = planStep(ctx, emptyIntakeState(), { now: NOW, gapsOnly: true });
    expect(plan.reasons['from-text']).toBe(1);
    const { gaps } = brewStatus(ctx, plan.state);
    expect(gaps).toMatchObject({ gated: plan.gated, open: plan.gated - 1, toCheck: 1 });
  });
});

describe('plan and check steps', () => {
  const ctx = prepareIntake(brew, { exporter, refs });

  it('plans calls with prompts, marks their records sent, and reuses ids on a second plan', () => {
    const first = planStep(ctx, emptyIntakeState(), { now: NOW });
    expect(first.calls.length).toBeGreaterThan(0);
    expect(first.written).toBe(first.calls.length);
    const spell = first.calls.find((c) => c.meta.kind === 'spell')!;
    expect(spell.prompt).toContain('"name":"Ember Lash"');
    expect(spell.meta.dnd5e).toBe(refs.dnd5e);
    expect(first.state.records['spell|ember lash|testbrew'].status).toBe('sent');
    const again = planStep(ctx, emptyIntakeState(), {
      now: '2026-12-16T00:00:00.000Z',
      existing: new Map(first.calls.map((c) => [c.meta.id, c.meta.createdAt])),
    });
    expect(again.reused).toBe(first.calls.length);
    expect(again.calls[0].meta.createdAt).toBe(NOW);
  });

  it('asks about every record unless only the gaps are asked for', () => {
    const cup = { name: 'Plain Cup', source: 'TestBrew', type: 'G', rarity: 'none', entries: ['A cup of plain tin.'] };
    const c = prepareIntake({ ...brew, item: [cup] }, { exporter, refs });
    const asked = (gapsOnly?: boolean) => planStep(c, emptyIntakeState(), { now: NOW, gapsOnly }).calls.flatMap((x) => x.meta.records.map((r) => r.key.name));
    expect(asked()).toContain('Plain Cup');
    expect(asked(true)).not.toContain('Plain Cup');
  });

  it('checks a reply into a results file with before/after lines, and the state records it', () => {
    const plan = planStep(ctx, emptyIntakeState(), { now: NOW });
    const call = plan.calls.find((c) => c.meta.kind === 'spell')!.meta;
    const key = { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' };
    const reply = `\`\`\`json\n${JSON.stringify({
      records: [
        {
          key,
          verdict: 'change',
          why: 'The lash leaves the target burning.',
          effects: [{ quote: 'A whip of fire lashes one creature', foundryId: 'lashed', name: 'Lashed', statuses: ['burning'], duration: { value: 1, units: 'rounds' } }],
        },
      ],
    })}\n\`\`\``;
    const { result, outcomes } = checkStep(ctx, call, reply, { now: NOW });
    expect(result.call).toBe(call.id);
    expect(result.records[0].verdict).toBe('change');
    expect(result.records[0].after?.join('\n')).toContain('effect "Lashed"');
    expect(outcomes).toEqual([{ id: 'spell|ember lash|testbrew', outcome: 'change' }]);
    const state = markReplied(plan.state, call.id, outcomes, NOW);
    expect(state.records['spell|ember lash|testbrew'].status).toBe('proposed');
    const report = reportText('Test.json', [{ call, result }], NOW);
    expect(report).toContain('### Ember Lash (spell): change');
    expect(report).toContain('effect "Lashed"');
  });

  it('counts what the gate picks, what is open and what went stale', () => {
    const plan = planStep(ctx, emptyIntakeState(), { now: NOW, gapsOnly: true });
    const { records, gaps } = brewStatus(ctx, plan.state);
    expect(records).toBe(ctx.record.size);
    expect(gaps.gated).toBe(plan.gated);
    // Sent and not answered: still open.
    expect(gaps.open).toBe(gaps.gated);
    expect(gaps.stale).toBe(0);
    // A spell accepted for text that has changed since.
    const key = { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' };
    const accepted: IntakeState = {
      ...plan.state,
      records: { ...plan.state.records, 'spell|ember lash|testbrew': { key, hash: 'older', status: 'accepted', at: NOW } },
    };
    expect(brewStatus(ctx, accepted).gaps.stale).toBe(1);
  });

  it("asks again with the creator's note, a class's note on each of its features", () => {
    const state = withCreatorNotes(
      ctx,
      emptyIntakeState(),
      [
        { prop: 'class', name: 'Tinker', note: 'Spark Jolt takes a Reaction.' },
        { prop: 'spell', name: 'Ember Lash', note: '  ' },
      ],
      NOW,
    );
    const plan = planStep(ctx, state, { now: NOW });
    const noted = (name: string) =>
      plan.calls.some((c) =>
        c.prompt.split('RECORD ').some((r) => r.includes(`"name":"${name}"`) && r.includes("the creator's note for this record: Spark Jolt takes a Reaction.")),
      );
    expect(noted('Spark Jolt')).toBe(true);
    // An empty note asks nothing.
    expect(plan.calls.some((c) => c.prompt.includes("creator's note") && c.prompt.includes('"name":"Ember Lash"'))).toBe(false);
    // Kept until the reply comes, so a lost call is asked again with it.
    const feature = Object.values(plan.state.records).find((r) => r.key.name === 'Spark Jolt')!;
    expect(feature).toMatchObject({ status: 'sent', redo: 'Spark Jolt takes a Reaction.' });
  });
});

// ---- the review --------------------------------------------------------------------

describe('review', () => {
  it('puts a batch under its kind and a family call under its family', () => {
    expect(reviewFamilyOf({ kind: 'spell', label: 'spell batch: A, B', families: ['spell:a'] })).toEqual({ id: 'kind:spell', label: 'Spells' });
    expect(reviewFamilyOf({ kind: 'feature', label: 'Tinker (class), part 2', families: ['class:tinker|testbrew'] })).toEqual({
      id: 'class:tinker|testbrew',
      label: 'Tinker (class)',
    });
  });

  it('groups checked records by family with counts, keeps included, and lists calls waiting for a reply', () => {
    const files = filesWith([rec('Alpha'), rec('Beta', { verdict: 'keep', side: undefined }), rec('Gamma', { verdict: 'invalid', errors: ['quote not in the text'] })]);
    const waitingCall: IntakeCallMeta = { ...files.calls[0], id: 'spell-wait', records: [{ id: 'spell|delta|testbrew', key: { prop: 'spell', name: 'Delta', source: 'TestBrew' }, hash: 'h', reasons: ['gap'], gaps: [] }] };
    files.calls.push(waitingCall);
    files.state.records['spell|delta|testbrew'] = { key: waitingCall.records[0].key, hash: 'h', status: 'sent', call: 'spell-wait', at: NOW };
    const review = buildReview(files);
    expect(review.families).toHaveLength(1);
    expect(review.families[0].counts).toEqual({ review: 1, invalid: 1, accepted: 0, rejected: 0, kept: 1 });
    expect(review.waiting.map((c) => c.id)).toEqual(['spell-wait']);
    expect(review.items.get('spell|alpha|testbrew')?.dnd5e).toBe('6.1.2');
  });

  it("shows a record that took a copy of another's answer under its own family", () => {
    const files = filesWith([rec('Alpha'), rec('Beta')]);
    const [alpha, beta] = files.calls[0].records;
    files.calls[0] = {
      ...files.calls[0],
      label: 'Alpha Hound (creature)',
      families: ['creature:alpha hound|testbrew'],
      records: [{ ...alpha, twins: [{ ...beta, family: 'creature:beta hound|testbrew', label: 'Beta Hound (creature)' }] }],
    };
    const review = buildReview(files);
    expect(review.families.map((f) => [f.label, f.items.map((i) => i.key.name)])).toEqual([
      ['Alpha Hound (creature)', ['Alpha']],
      ['Beta Hound (creature)', ['Beta']],
    ]);
  });

  it('lists a replied call the checks have not read as unchecked', () => {
    const files = filesWith([rec('Alpha')]);
    files.state.calls['spell-abc'].repliedAt = undefined;
    expect(buildReview(files).unchecked.map((c) => c.id)).toEqual(['spell-abc']);
  });

  it('sums the run', () => {
    const files = filesWith([rec('Alpha'), rec('Beta'), rec('Gamma', { verdict: 'keep', side: undefined })], {
      'spell|beta|testbrew': 'accepted',
    });
    const s = runSummary(files);
    expect(s).toMatchObject({ gated: 3, calls: 1, replied: 1, checked: 1, review: 1, accepted: 1, kept: 1, rejected: 0 });
    expect(s.stale).toBeUndefined();
    expect(runSummary(files, { records: 40, gated: 5, stale: 1 })).toMatchObject({ records: 40, gated: 5, stale: 1 });
  });
});

// ---- spot check and accept all ------------------------------------------------------

describe('accept all', () => {
  const busy = rec('Busy', { proposed: { activities: [{}, {}], effects: [{}] } });
  const flagged = rec('Flagged', { flags: ['removes-side-data'], sideData: 'remove', proposed: { activities: [{}, {}, {}, {}] } });
  const assumed = rec('Assumed', { flags: ['assumed-rule'], leftOut: [{ quote: 'x', reason: 'y', assumed: true }] });
  const plain = [1, 2, 3].map((n) => rec(`Plain ${n}`));
  const files = filesWith([plain[0], busy, flagged, assumed, plain[1], plain[2]]);
  const review = buildReview(files);
  const family: ReviewFamily = review.families[0];

  it('samples the busiest unheld proposals first, never a held one', () => {
    const sample = spotCheck(family.items);
    expect(sample).toHaveLength(3);
    expect(sample[0]).toBe(busy.id);
    expect(sample).toContain(assumed.id);
    expect(sample).not.toContain(flagged.id);
    expect(ACCEPT_ALL_HELD).toEqual(['removes-side-data']);
  });

  it('opens only after the spot check, and leaves out held and decided proposals', () => {
    const closed = acceptAll(family, {});
    expect(closed.ready).toBe(false);
    expect(closed.checked).toBe(0);
    expect(closed.held).toEqual([flagged.id]);
    const staged = Object.fromEntries(closed.sample.map((id, i) => [id, i === 1 ? { decision: 'reject' as const } : { decision: 'accept' as const }]));
    const open = acceptAll(family, staged);
    expect(open.ready).toBe(true);
    expect(open.ids).not.toContain(flagged.id);
    for (const id of closed.sample) expect(open.ids).not.toContain(id);
    expect(open.ids).toHaveLength(2);
  });

  it('lets a held proposal be accepted on its own', () => {
    expect(allowedDecisions(review.items.get(flagged.id)!)).toContain('accept');
  });
});

// ---- applying staged decisions -------------------------------------------------------

describe('applying staged decisions', () => {
  const files = filesWith([rec('Alpha'), rec('Beta'), rec('Gamma', { verdict: 'invalid', errors: ['bad'] }), rec('Delta')]);
  const review = buildReview(files);

  it('accepts into the overlay, rejects with a reason, asks again with a note, and skips what no longer fits', () => {
    const res = applyStaged(
      files.state,
      files.overlay,
      review.items,
      {
        'spell|alpha|testbrew': { decision: 'accept' },
        'spell|beta|testbrew': { decision: 'reject', note: 'Wrong save.' },
        'spell|gamma|testbrew': { decision: 'accept' },
        'spell|delta|testbrew': { decision: 'redo', note: 'Use a Constitution save.' },
        'spell|nowhere|testbrew': { decision: 'accept' },
      },
      NOW,
    );
    expect(res).toMatchObject({ accepted: 1, rejected: 1, redo: 1 });
    expect(res.skipped.sort()).toEqual(['spell|gamma|testbrew', 'spell|nowhere|testbrew']);
    const o = res.overlay.records['spell|alpha|testbrew'];
    expect(o).toMatchObject({ call: 'spell-abc', dnd5e: '6.1.2', hash: 'h-spell|alpha|testbrew', acceptedAt: NOW });
    expect(o.side?.array).toBe('foundrySpell');
    expect(res.state.records['spell|alpha|testbrew']).toMatchObject({ status: 'accepted' });
    expect(res.state.records['spell|alpha|testbrew'].applied).toBeDefined();
    expect(res.state.records['spell|beta|testbrew']).toMatchObject({ status: 'rejected', reason: 'Wrong save.' });
    expect(res.state.records['spell|delta|testbrew']).toMatchObject({ status: 'proposed', redo: 'Use a Constitution save.' });
    // The inputs are untouched.
    expect(files.state.records['spell|alpha|testbrew'].status).toBe('proposed');
    expect(Object.keys(files.overlay.records)).toEqual([]);
  });

  it('rejects an invalid reply, and accepts nothing twice', () => {
    const res = applyStaged(files.state, files.overlay, review.items, { 'spell|gamma|testbrew': { decision: 'reject' } }, NOW);
    expect(res.state.records['spell|gamma|testbrew'].status).toBe('rejected');
    const once = applyStaged(files.state, files.overlay, review.items, { 'spell|alpha|testbrew': { decision: 'accept' } }, NOW);
    const after = buildReview({ ...files, state: once.state });
    const twice = applyStaged(once.state, once.overlay, after.items, { 'spell|alpha|testbrew': { decision: 'accept' } }, NOW);
    expect(twice.accepted).toBe(0);
    expect(twice.skipped).toEqual(['spell|alpha|testbrew']);
  });
});

// ---- stale and gaps ------------------------------------------------------------------

describe('stale results and gaps', () => {
  const files = filesWith([rec('Alpha'), rec('Beta')], { 'spell|alpha|testbrew': 'accepted', 'spell|beta|testbrew': 'accepted' });
  it('calls an accepted record stale when its record changed since', () => {
    const hashes = new Map([
      ['spell|alpha|testbrew', 'h-spell|alpha|testbrew'],
      ['spell|beta|testbrew', 'edited'],
    ]);
    expect(staleRecords(files.state, hashes)).toEqual(['spell|beta|testbrew']);
    const gaps = intakeGaps(
      files.state,
      [
        { key: { prop: 'spell', name: 'Alpha', source: 'TestBrew' }, hash: 'h-spell|alpha|testbrew' },
        { key: { prop: 'spell', name: 'Beta', source: 'TestBrew' }, hash: 'edited' },
        { key: { prop: 'spell', name: 'New', source: 'TestBrew' }, hash: 'n' },
      ],
      hashes,
    );
    expect(gaps).toEqual({ gated: 3, open: 2, review: 0, stale: 1 });
  });
});

// ---- the record's text --------------------------------------------------------------

describe('quotes in the text', () => {
  const text = {
    name: 'Ember Lash',
    entries: [
      'The target must make a {@dc 13} Dexterity saving throw. It takes {@damage 2d6} fire damage on a failed save.',
      { type: 'entries', name: 'At Higher Levels', entries: ['The damage increases by {@scaledamage 2d6|1-9|1d6} for each slot level above 1st.'] },
      { type: 'table', colLabels: ['d4', 'Effect'], rows: [['1', 'Sparks'], ['2-4', 'Smoke']] },
    ],
  };

  it('reads the text as paragraphs, with names as headings, tags shown and table rows on one line', () => {
    const paras = recordParagraphs(text);
    expect(paras.map((p) => p.text)).toEqual([
      'The target must make a DC 13 Dexterity saving throw. It takes 2d6 fire damage on a failed save.',
      'At Higher Levels',
      'The damage increases by 1d6 for each slot level above 1st.',
      '1 | Sparks',
      '2-4 | Smoke',
    ]);
    expect(paras[1].heading).toBe(true);
  });

  it('marks a quote the way the checks find it: case, punctuation and "DC" ignored, an ellipsis skipping words', () => {
    const paras = recordParagraphs(text);
    const { paras: marked, missing } = markQuotes(paras, [
      'must make a DC 13 dexterity saving throw',
      'It takes 2d6 … on a failed save.',
      'This is not in the text.',
    ]);
    expect(missing).toEqual([2]);
    const first = marked[0].parts;
    expect(first.filter((p) => p.quote === 0).map((p) => p.text)).toEqual(['must make a DC 13 Dexterity saving throw']);
    expect(first.filter((p) => p.quote === 1).map((p) => p.text)).toEqual(['It takes 2d6', 'on a failed save']);
    // Nothing is lost.
    expect(first.map((p) => p.text).join('')).toBe(paras[0].text);
  });

  it('marks a quote that runs across two paragraphs', () => {
    const { paras: marked, missing } = markQuotes([{ text: 'One two.' }, { text: 'Three four.' }], ['two. Three']);
    expect(missing).toEqual([]);
    expect(marked[0].parts.at(-1)).toEqual({ text: 'two.', quote: 0 });
    expect(marked[1].parts[0]).toEqual({ text: 'Three', quote: 0 });
  });
});

describe('before and after', () => {
  it('marks lines one side has and the other does not, counting repeats', () => {
    const { before, after } = lineChanges(['a', 'b', 'b'], ['b', 'c', 'a']);
    expect(before).toEqual([
      { text: 'a', changed: false },
      { text: 'b', changed: false },
      { text: 'b', changed: true },
    ]);
    expect(after.map((l) => l.changed)).toEqual([false, true, false]);
    expect(lineChanges(undefined, ['x']).after).toEqual([{ text: 'x', changed: true }]);
  });
});

describe('copy-paste', () => {
  it("gets the prompt back from an agent's call file, for pasting", () => {
    const call = { id: 'spell-abc', label: 'spell batch: Ember Lash', records: [{ id: 'x' }] };
    const file = callFileText(call, 'RULES\nDo the thing.', '/data/content/intake/Test/replies/spell-abc.json');
    const prompt = promptFromCallFile(file.replace(/\n/g, '\r\n'));
    expect(prompt).toBe('RULES\nDo the thing.');
    expect(pastePrompt(call, prompt)).toContain('(Call spell-abc: spell batch: Ember Lash.');
  });
});

void ({} as ReviewItem);
