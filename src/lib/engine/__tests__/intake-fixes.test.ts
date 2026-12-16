/** Tests for engine/intake/fixes.ts and apply-file.ts — deterministic fixes
 * (a table's "Roll (d100)" header) through the review path, the overlay
 * applying native edits through arrays and only while they still fit, and
 * "apply to file": the creator's JSON with the accepted native edits
 * written, its formatting and key order kept, schema-checked, the overlay
 * marked; on made-up records. */
import { describe, it, expect } from 'vitest';
import {
  applyIntakeOverlay,
  applyStaged,
  appliedHash,
  buildReview,
  emptyIntakeState,
  emptyOverlay,
  fileStyle,
  fileUndo,
  latestUndo,
  writtenHash,
  fixStep,
  inferredRollDice,
  rowRange,
  rowsDice,
  getPath,
  lineDiff,
  planFileWrite,
  recordHash,
  recordKeyId,
  rollHeaderDice,
  rollHeaderFixes,
  rollableHeader,
  setPath,
  withAccepted,
  type IntakeOverlay,
  type OverlayRecord,
} from '../intake/index.ts';

type Obj = Record<string, unknown>;

const table = (header: unknown, caption = 'Wild Gusts') => ({
  type: 'table',
  caption,
  colLabels: [header, 'Effect'],
  rows: [
    ['1-50', 'A breeze.'],
    ['51-100', 'A gale.'],
  ],
});

const brewOf = (): Obj => ({
  _meta: { sources: [{ json: 'TestBrew' }] },
  item: [
    {
      name: 'Bottled Weather',
      source: 'TestBrew',
      type: 'G',
      entries: ['Uncork it and roll.', table('Roll ({@dice d100})')],
    },
  ],
  table: [{ name: 'Tavern Rumors', source: 'TestBrew', colLabels: ['d20 Roll', 'Rumor'], rows: [['1', 'x']] }],
  race: [{ name: 'Puddlefolk', source: 'TestBrew', size: ['S'], entries: ['Small and damp.'] }],
  adventureData: [{ id: 'TestBrew', source: 'TestBrew', data: [{ type: 'section', entries: [table('Roll (d20)', 'Odd Weather')] }] }],
});

describe('roll headers', () => {
  it('reads what 5etools reads as dice, and fixes the wrapped forms', () => {
    for (const ok of ['d100', '1d20', '{@dice d100}', '{@dice 2d6}', 'd20 + Level', '{@dice d8|d8}'])
      expect([ok, rollableHeader(ok), rollHeaderDice(ok)]).toEqual([ok, true, null]);
    expect(rollHeaderDice('Roll (d100)')).toBe('d100');
    expect(rollHeaderDice('Roll ({@dice d100})')).toBe('d100');
    expect(rollHeaderDice('Roll (D20)')).toBe('d20');
    expect(rollHeaderDice('d6 Roll')).toBe('d6');
    expect(rollHeaderDice('Roll: 2d4')).toBe('2d4');
    expect(rollHeaderDice('d100 (roll)')).toBe('d100');
    // No dice named, or not a roll header at all: left alone.
    for (const no of ['Roll', 'Effect', '', 'Roll (see below)', 42]) expect(rollHeaderDice(no)).toBe(null);
  });

  it('finds them in table records and in tables inside entries, with paths', () => {
    const fixes = rollHeaderFixes(brewOf());
    expect(fixes.map((f) => [f.key.prop, f.key.name, f.key.fix])).toEqual([
      ['item', 'Bottled Weather', 'roll-header'],
      ['table', 'Tavern Rumors', 'roll-header'],
      ['adventureData', 'TestBrew', 'roll-header'],
    ]);
    expect(fixes[2].native[0].field).toBe('data.0.entries.0.colLabels.0');
    expect(fixes[0].native).toEqual([
      { field: 'entries.1.colLabels.0', value: 'd100', from: 'Roll ({@dice d100})', quote: 'Roll ({@dice d100})' },
    ]);
    expect(fixes[1].native[0]).toMatchObject({ field: 'colLabels.0', value: 'd20', from: 'd20 Roll' });
    // Its own record id, beside the model's for the same item.
    expect(fixes[0].id).not.toBe(recordKeyId({ prop: 'item', name: 'Bottled Weather', source: 'TestBrew' }));
  });

  it('rides the review path: one answered call, reviewed and accepted into the overlay', () => {
    const brew = brewOf();
    const [step, ...more] = fixStep(brew, emptyIntakeState(), { now: '2026-12-15T00:00:00Z' });
    expect(more).toEqual([]);
    expect(step.meta.kind).toBe('fix');
    expect(step.result.records.every((r) => r.verdict === 'change')).toBe(true);
    const files = { state: step.state, calls: [step.meta], results: { [step.meta.id]: step.result }, replied: [step.meta.id] };
    const review = buildReview(files);
    expect(review.families.map((f) => [f.label, f.counts.review])).toEqual([['Table roll headers', 3]]);
    const staged = Object.fromEntries([...review.items.keys()].map((id) => [id, { decision: 'accept' as const }]));
    const applied = applyStaged(step.state, emptyOverlay(), review.items, staged, '2026-12-15T01:00:00Z');
    expect(applied.accepted).toBe(3);
    // The copy for export and deploy has the plain dice.
    const out = applyIntakeOverlay(brew, applied.overlay, { side: false }).brew as { item: Obj[]; table: Obj[] };
    expect(getPath(out.item[0], 'entries.1.colLabels.0')).toBe('d100');
    expect(out.table[0].colLabels).toEqual(['d20', 'Rumor']);
    expect(getPath((out as unknown as { adventureData: Obj[] }).adventureData[0], 'data.0.entries.0.colLabels.0')).toBe('d20');
    expect(Array.isArray(out.item[0].entries)).toBe(true);
    // Planned again: settled, nothing new to send.
    expect(fixStep(brew, applied.state, { now: '2026-12-15T02:00:00Z' })).toEqual([]);
  });
});

describe('roll headers with no dice: worked out from the rows', () => {
  const rows82 = [['1', 'a'], ['2-40', 'b'], ['41–81', 'c'], [82, 'd']];

  it('reads a row cell as the range it covers', () => {
    expect([rowRange('7'), rowRange('01-10'), rowRange('91–00'), rowRange(5), rowRange({ type: 'cell', roll: { min: 2, max: 4 } })]).toEqual([
      [7, 7], [1, 10], [91, 100], [5, 5], [2, 4],
    ]);
    expect([rowRange('one'), rowRange('5+'), rowRange(1.5)]).toEqual([null, null, null]);
  });

  it('gives dN only when the rows cover 1 to N in order, with no gap or overlap', () => {
    expect(rowsDice(rows82)).toBe('d82');
    expect(rowsDice([{ type: 'row', row: ['1-3', 'x'] }, ['4', 'y']])).toBe('d4');
    expect(rowsDice([['1', 'a'], ['3', 'b']])).toBe(null); // a gap
    expect(rowsDice([['1-3', 'a'], ['3-4', 'b']])).toBe(null); // an overlap
    expect(rowsDice([['2', 'a'], ['3', 'b']])).toBe(null); // not from 1
    expect(rowsDice([['1', 'a']])).toBe(null);
    expect(inferredRollDice('Roll', rows82)).toBe('d82');
    expect(inferredRollDice('Dice Roll:', rows82)).toBe('d82');
    // A header that names dice, or isn't a roll header, isn't this fix's.
    expect([inferredRollDice('Roll (d100)', rows82), inferredRollDice('Effect', rows82), inferredRollDice('d82', rows82)]).toEqual([null, null, null]);
  });

  it('is its own family, saying the dice were worked out', () => {
    const brew = {
      table: [
        { name: 'Odd Smells', source: 'TestBrew', colLabels: ['Roll', 'Smell'], rows: rows82 },
        { name: 'Gappy', source: 'TestBrew', colLabels: ['Roll', 'Thing'], rows: [['1', 'a'], ['3', 'b']] },
        { name: 'Tavern Rumors', source: 'TestBrew', colLabels: ['Roll (d4)', 'Rumor'], rows: [['1-4', 'x']] },
      ],
    };
    const steps = fixStep(brew, emptyIntakeState(), { now: 't0' });
    expect(steps.map((s) => [s.meta.label, s.meta.records.map((r) => r.key.name)])).toEqual([
      ['Table roll headers', ['Tavern Rumors']],
      ['Table roll headers (dice worked out from the rows)', ['Odd Smells']],
    ]);
    expect(steps[1].result.records[0].native).toEqual([{ field: 'colLabels.0', value: 'd82', from: 'Roll', quote: 'Roll' }]);
    // The last step's state has both.
    expect(Object.values(steps[1].state.records).filter((r) => r.status === 'proposed')).toHaveLength(2);
    const review = buildReview({
      state: steps[1].state,
      calls: steps.map((s) => s.meta),
      results: Object.fromEntries(steps.map((s) => [s.meta.id, s.result])),
      replied: steps.map((s) => s.meta.id),
    });
    expect(review.families.map((f) => f.label)).toEqual(['Table roll headers', 'Table roll headers (dice worked out from the rows)']);
  });
});

describe('the overlay and native edits', () => {
  it('sets a path through arrays without replacing them', () => {
    const rec: Obj = { entries: ['a', { colLabels: ['x', 'y'] }] };
    setPath(rec, 'entries.1.colLabels.0', 'd6');
    expect(rec).toEqual({ entries: ['a', { colLabels: ['d6', 'y'] }] });
  });

  it("skips an edit whose header moved, and one written into the file", () => {
    const brew = brewOf();
    const [fix] = rollHeaderFixes(brew);
    const rec: OverlayRecord = { id: fix.id, key: fix.key, hash: fix.hash, call: 'c', dnd5e: '', acceptedAt: 't', why: '', native: fix.native };
    const moved = structuredClone(brew) as { item: Obj[] };
    (moved.item[0].entries as unknown[]).unshift('A new first paragraph.');
    const out = applyIntakeOverlay(moved, withAccepted(emptyOverlay(), [rec]), { side: false });
    expect(out.report.native).toBe(0);
    expect(JSON.stringify(out.brew)).not.toContain('"d100"');
    const written = withAccepted(emptyOverlay(), [{ ...rec, native: [{ ...fix.native[0], written: 't' }] }]);
    expect(applyIntakeOverlay(brew, written, { side: false }).report.native).toBe(0);
    // Marking written isn't a new decision.
    expect(appliedHash({ ...rec, native: [{ ...fix.native[0], written: 't' }] })).toBe(appliedHash(rec));
  });
});

/** An overlay with the fixes accepted and a native field for the species. */
function acceptedOverlay(brew: Obj): { overlay: IntakeOverlay; state: ReturnType<typeof emptyIntakeState> } {
  const [step] = fixStep(brew, emptyIntakeState(), { now: 't0' });
  let overlay = emptyOverlay();
  let state = emptyIntakeState();
  if (step) {
    const review = buildReview({ state: step.state, calls: [step.meta], results: { [step.meta.id]: step.result }, replied: [step.meta.id] });
    const staged = Object.fromEntries([...review.items.keys()].map((id) => [id, { decision: 'accept' as const }]));
    ({ overlay, state } = applyStaged(step.state, emptyOverlay(), review.items, staged, 't1'));
  }
  const key = { prop: 'race', name: 'Puddlefolk', source: 'TestBrew' };
  const race = (brew.race as Obj[])[0];
  const id = recordKeyId(key);
  const native: OverlayRecord = {
    id,
    key,
    hash: recordHash(race),
    call: 'species-x',
    dnd5e: '5.2.0',
    acceptedAt: 't1',
    why: 'Swims.',
    native: [{ field: 'resist', value: ['cold'], quote: 'resistance to cold damage' }],
  };
  return {
    overlay: withAccepted(overlay, [native]),
    state: { ...state, records: { ...state.records, [id]: { key, hash: recordHash(race), status: 'accepted', at: 't1' } } },
  };
}

describe('apply to file', () => {
  const text = `${JSON.stringify(brewOf(), null, '\t')}\n`;

  it('writes the native edits, keeping indent, key order and the rest of the file', () => {
    const { overlay, state } = acceptedOverlay(brewOf());
    const plan = planFileWrite(text, overlay, state, { at: 't2' });
    expect(plan.changed).toBe(true);
    expect(plan.reformatted).toBe(false);
    expect(plan.records.map((r) => [r.key.name, r.edits.map((e) => `${e.field}: ${JSON.stringify(e.before)} → ${JSON.stringify(e.after)}`)])).toEqual([
      ['TestBrew', ['data.0.entries.0.colLabels.0: "Roll (d20)" → "d20"']],
      ['Bottled Weather', ['entries.1.colLabels.0: "Roll ({@dice d100})" → "d100"']],
      ['Puddlefolk', ['resist: undefined → ["cold"]']],
      ['Tavern Rumors', ['colLabels.0: "d20 Roll" → "d20"']],
    ]);
    const after = JSON.parse(plan.text) as { race: Obj[]; item: Obj[] };
    expect(Object.keys(after.race[0])).toEqual(['name', 'source', 'size', 'entries', 'resist']);
    expect(Object.keys(after.item[0])).toEqual(['name', 'source', 'type', 'entries']);
    expect(plan.text.split('\n')[1].startsWith('\t"_meta"')).toBe(true);
    expect(plan.text.endsWith('}\n')).toBe(true);
    expect(plan.diff).toContain('- \t\t\t\t"Roll ({@dice d100})",');
    expect(plan.diff).toContain('+ \t\t\t\t"d100",');
    expect(plan.diff[0]).toBe('@@ TestBrew (adventureData)');
    // Every edit is marked written, so export and deploy stop applying it.
    expect(Object.values(plan.overlay.records).every((r) => r.native!.every((n) => n.written === 't2'))).toBe(true);
    expect(applyIntakeOverlay(after, plan.overlay, { side: false }).report.native).toBe(0);
    // The run doesn't see its own write as an edit.
    const race = recordKeyId({ prop: 'race', name: 'Puddlefolk', source: 'TestBrew' });
    expect(plan.state.records[race].hash).toBe(recordHash(after.race[0]));
    // Applied twice: nothing more to write.
    const again = planFileWrite(plan.text, plan.overlay, plan.state, { at: 't3' });
    expect([again.changed, again.marked]).toEqual([false, 0]);
  });

  it('leaves out a record the schema would reject, and only marks what the file has already', () => {
    const { overlay, state } = acceptedOverlay(brewOf());
    const validate = (doc: Obj) =>
      Array.isArray(doc.race) && (doc.race as Obj[]).some((r) => r.resist) ? ['/race/0/resist: not allowed here'] : [];
    const plan = planFileWrite(text, overlay, state, { at: 't2', validate });
    expect(plan.records.map((r) => r.key.name)).toEqual(['TestBrew', 'Bottled Weather', 'Tavern Rumors']);
    expect(plan.skipped).toEqual([
      { id: recordKeyId({ prop: 'race', name: 'Puddlefolk', source: 'TestBrew' }), reason: 'the brew schema would reject it: /race/0/resist: not allowed here' },
    ]);
    expect(JSON.parse(plan.text).race[0].resist).toBe(undefined);
    // The field typed in by hand already: marked, not written.
    const by = brewOf() as { race: Obj[] };
    by.race[0].resist = ['cold'];
    const hand = planFileWrite(`${JSON.stringify(by, null, 2)}\n`, overlay, state, { at: 't2', ids: [recordKeyId({ prop: 'race', name: 'Puddlefolk', source: 'TestBrew' })] });
    expect([hand.changed, hand.already.length, hand.marked]).toEqual([false, 1, 1]);
  });

  it("keeps the file's own indent and line endings", () => {
    expect(fileStyle('{\r\n  "a": 1\r\n}\r\n')).toEqual({ indent: 2, eol: '\r\n', final: true, ascii: false });
    expect(fileStyle('{"a":1}')).toEqual({ indent: undefined, eol: '\n', final: false, ascii: false });
    // 5etools' own files write non-ASCII as \u escapes: kept so.
    const escaped = '{\n\t"_meta": {},\n\t"race": [\n\t\t{\n\t\t\t"name": "Puddlefolk",\n\t\t\t"source": "TestBrew",\n\t\t\t"entries": [\n\t\t\t\t"Damp\\u2014always."\n\t\t\t]\n\t\t}\n\t]\n}\n';
    const { overlay: o2, state: s2 } = acceptedOverlay(JSON.parse(escaped) as Obj);
    const out = planFileWrite(escaped, o2, s2, { at: 't2' });
    expect([out.changed, out.reformatted, out.text.includes('"Damp\\u2014always."')]).toEqual([true, false, true]);
    // A file mixing escapes and raw characters: only the changed lines change.
    const mixed = escaped.replace('"_meta": {},', '"_meta": {\n\t\t"note": "caf\u00e9"\n\t},');
    const m = planFileWrite(mixed, o2, s2, { at: 't2' });
    expect(m.text).toBe(mixed.replace('\t\t\t]\n\t\t}', '\t\t\t],\n\t\t\t"resist": [\n\t\t\t\t"cold"\n\t\t\t]\n\t\t}'));
    const crlf = `${JSON.stringify(brewOf(), null, 4).replace(/\n/g, '\r\n')}\r\n`;
    const { overlay, state } = acceptedOverlay(brewOf());
    const plan = planFileWrite(crlf, overlay, state, { at: 't2' });
    expect(plan.text.includes('\r\n    "_meta"')).toBe(true);
    expect(plan.text.replace(/\r\n/g, '').includes('\n')).toBe(false);
    expect(lineDiff('a\nb\nc', 'a\nB\nc')).toEqual(['  a', '- b', '+ B', '  c']);
  });
});

describe('undoing a write into the file', () => {
  const f = (name: string) => ({ name, isFile: true, isDirectory: false });
  const d = (name: string) => ({ name, isFile: false, isDirectory: true });

  it('undoes the newest backup, a decision or a write', () => {
    expect(latestUndo([f('2026-12-15T01-00-00-000Z-overlay.json'), f('2026-12-15T01-00-00-000Z-state.json'), d('2026-12-15T02-00-00-000Z-to-file')])).toEqual({
      kind: 'to-file',
      stamp: '2026-12-15T02-00-00-000Z',
      name: '2026-12-15T02-00-00-000Z-to-file',
    });
    expect(latestUndo([f('2026-12-15T03-00-00-000Z-overlay.json'), d('2026-12-15T02-00-00-000Z-to-file')])?.kind).toBe('decision');
    // Already undone: not again.
    expect(latestUndo([d('2026-12-15T02-00-00-000Z-to-file.undone'), f('2026-12-15T01-00-00-000Z-overlay.undone')])).toBe(null);
  });

  it('puts the file back only while it is what the write left', () => {
    const written = { hash: writtenHash('{"a":1}\n') };
    expect(fileUndo('{"a":1}\n', written)).toBe('restore');
    expect(fileUndo('{"a":2}\n', written)).toBe('edited');
    expect(fileUndo(null, written)).toBe('missing');
  });
});
