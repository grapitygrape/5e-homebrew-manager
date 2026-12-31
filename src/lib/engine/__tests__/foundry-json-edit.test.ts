/** engine/foundry/json-edit.ts: a record's fields set in the file's text, and nothing else of it. */
import { describe, expect, it } from 'vitest';
import { planFields, turned, type FieldSet } from '../foundry/json-edit.ts';

const SPARK = { prop: 'spell', name: 'Tallow Spark', source: 'TTR' };
/** Laid out by hand: a list on one line, an escape, a number written long. */
const TEXT = `{
\t"_meta": { "sources": [{ "json": "TTR" }] },
\t"spell": [
\t\t{
\t\t\t"name": "Other Spark",
\t\t\t"source": "TTR",
\t\t\t"level": 2
\t\t},
\t\t{
\t\t\t"name": "Tallow Spark",
\t\t\t"source": "TTR",
\t\t\t"level": 1.0,
\t\t\t"range": { "type": "point", "distance": { "type": "feet", "amount": 120 } },
\t\t\t"duration": [
\t\t\t\t{
\t\t\t\t\t"type": "timed",
\t\t\t\t\t"duration": {
\t\t\t\t\t\t"type": "minute",
\t\t\t\t\t\t"amount": 1
\t\t\t\t\t},
\t\t\t\t\t"concentration": true
\t\t\t\t}
\t\t\t],
\t\t\t"entries": ["Caf\\u00e9 wax."]
\t\t}
\t]
}
`;
const plan = (...sets: FieldSet[]) => planFields(TEXT, SPARK, sets);

describe('setting fields', () => {
  it('changes the value and not a character more', () => {
    const got = plan({ path: 'range.distance.amount', was: 120, now: 60 })!;
    expect(got.text).toBe(TEXT.replace('120', '60'));
    expect(got.edits).toEqual([
      { from: TEXT.indexOf('120'), to: TEXT.indexOf('120') + 3, insert: '60' },
    ]);
  });

  it('adds, removes and puts back a field in the layout around it', () => {
    const instant: FieldSet[] = [
      { path: 'duration.0.type', was: 'timed', now: 'instant' },
      { path: 'duration.0.duration', was: { type: 'minute', amount: 1 } },
      { path: 'duration.0.concentration', was: true },
      { path: 'weight', now: 2 },
    ];
    const got = plan(...instant)!;
    expect(got.text).toContain(
      '\t\t\t\t{\n\t\t\t\t\t"type": "instant"\n\t\t\t\t}\n',
    );
    expect(got.text).toContain(
      '"entries": ["Caf\\u00e9 wax."],\n\t\t\t"weight": 2\n',
    );
    const back = planFields(got.text, SPARK, turned(instant))!;
    expect(JSON.parse(back.text)).toEqual(JSON.parse(TEXT));
    expect(back.text).toContain(
      '\t\t\t\t\t"duration": {\n\t\t\t\t\t\t"type": "minute",\n\t\t\t\t\t\t"amount": 1\n\t\t\t\t\t}\n',
    );
  });

  it("writes a whole value on one line where what it's in is", () => {
    const distance = { type: 'feet', amount: 120 };
    const got = plan({
      path: 'range.distance',
      was: distance,
      now: { type: 'miles', amount: 1 },
    })!;
    expect(got.text).toContain(
      '"range": { "type": "point", "distance": { "type": "miles", "amount": 1 } }',
    );
  });
});

describe('what it leaves alone', () => {
  const range: FieldSet = { path: 'range.distance.amount', was: 120, now: 60 };
  it.each([
    ['a field with another value by now', TEXT.replace('120', '90')],
    ['a record that is gone', TEXT.replace('Tallow Spark', 'Wax Spark')],
    ['two by that name', TEXT.replace('Other Spark', 'tallow spark')],
    ['text that is no JSON', TEXT.replace('"amount": 120', '"amount": 120,,')],
    [
      'a key that is there twice, of which only the last counts',
      TEXT.replace(
        '"level": 1.0,',
        '"range": { "type": "point", "distance": { "type": "feet", "amount": 5 } },\n\t\t\t"level": 1.0,',
      ),
    ],
  ])('%s', (_what, text) => {
    expect(planFields(text, SPARK, [range])).toBeNull();
  });

  it('a key written with an escape, which would be there twice', () => {
    const text = TEXT.replace('"level": 1.0,', String.raw`"l\u0065vel": 1.0,`);
    const level = { path: 'level', was: 1, now: 2 };
    expect(planFields(TEXT, SPARK, [level])).not.toBeNull();
    expect(planFields(text, SPARK, [level])).toBeNull();
  });
});
