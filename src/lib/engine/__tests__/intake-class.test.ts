/**
 * What a class gives as it grows, from the prompt to the exported class: a
 * feature that comes again, a list given whole, options nothing offers, and a
 * save proficiency the text doesn't give. On a made-up class.
 */
import { describe, expect, it } from 'vitest';
import {
  applyIntakeOverlay,
  checkCall,
  emptyIntakeState,
  emptyOverlay,
  gateAll,
  overlayRecord,
  planIntake,
  prepareIntake,
  promptForCall,
  withAccepted,
} from '../intake/index.ts';
import { planFileWrite } from '../intake/apply-file.ts';
import { fixesWaiting } from '../intake/overlay.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import { brewRules, brewSource, exportForFoundry } from '../json-renderer/foundry/index.ts';
import type { Obj } from '../../util.ts';

const S = 'TestBrew';
const refs = intakeReference();
const exported = (b: Obj) =>
  exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: { class: 'world.tb-classes' } });
const exporter = (b: Obj) => exported(b) as never;

const feature = (name: string, level: number, entries: unknown[]): Obj => ({ name, source: S, className: 'Ogre', classSource: S, level, entries });
const ref = (name: string) => ({ type: 'refOptionalfeature', optionalfeature: `${name}|${S}` });
const option = (name: string, type: string): Obj => ({ name, source: S, featureType: [type], entries: [`${name} hurts.`] });
const book = (): Obj => ({
  _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Brew' }] },
  class: [
    {
      name: 'Ogre', source: S, hd: { number: 1, faces: 12 },
      classFeatures: [['Big Blows', 1], ['Roars', 2], ['Stone Head', 3], ['Ogre Strength', 5], ['Ogre Strength', 9], ['Ogre Strength', 13]].map(([n, l]) => `${n}|Ogre|${S}|${l}`),
    },
  ],
  classFeature: [
    feature('Big Blows', 1, ['Each time you hit, choose one of the following blows.', { type: 'options', count: 1, entries: [ref('Crush'), ref('Fling')] }]),
    feature('Roars', 2, ['You learn two {@filter roars|optionalfeatures|feature type=OG:R} of your choice.']),
    feature('Stone Head', 3, ['While you rage, you have proficiency in Wisdom saving throws.']),
    ...[5, 9, 13].map((l) => feature('Ogre Strength', l, ['Your current and maximum Strength scores increase by 2.'])),
  ],
  optionalfeature: [option('Crush', 'OG:B'), option('Fling', 'OG:B'), option('Low Roar', 'OG:R'), option('High Roar', 'OG:R')],
});

/** The class's call, and what the checks and the export make of an answer to one of its features. */
const asked = () => {
  const file = book();
  const p = prepareIntake(file, { exporter, refs });
  const call = planIntake(p, emptyIntakeState(), gateAll(p, { all: new Set(p.families.map((f) => f.id)) })).find((c) => c.records.some((r) => r.key.prop === 'class'))!;
  const prompt = promptForCall(p, call).text;
  const answer = (name: string, reply: Obj) => {
    const { key, id } = call.records.find((r) => r.key.name === name)!;
    const done = checkCall(p, call, JSON.stringify({ records: [{ key, verdict: 'change', why: 'x', ...reply }] }));
    const record = done.records.find((r) => r.id === id)!;
    const overlay = withAccepted(emptyOverlay(), [overlayRecord(record, { hash: '', call: '', dnd5e: '', at: 't1' })]);
    const after = applyIntakeOverlay(file, overlay).brew;
    const docs = exported(after).packs.flatMap((x) => x.documents);
    const advancements = (of: string) => Object.values((docs.find((d) => d.name === of)!.data.system as Obj).advancement as Record<string, Obj>);
    return { errors: record.errors, dry: done.dry.get(id)?.errors, overlay, advancements, docs };
  };
  return { file, prompt, answer };
};

describe('a feature the class lists again', () => {
  const again = { system: { prerequisites: { repeatable: true } }, effects: [{ quote: 'Your current and maximum Strength scores increase by 2', foundryId: 'ogrestrength', name: 'Ogre Strength', transfer: true, changes: [{ key: 'system.abilities.str.value', mode: 'add', value: '2' }] }] };

  it('is shown with its later levels, and comes again at each when the answer says so', () => {
    const { prompt, answer } = asked();
    expect(prompt).toContain('listed again at level 9, 13 with the same words, and granted once, at level 5');
    const r = answer('Ogre Strength', again);
    expect([r.errors, r.dry]).toEqual([[], []]);
    const id = r.docs.find((d) => d.name === 'Ogre Strength')!.data._id;
    const levels = r.advancements('Ogre').filter((a) => JSON.stringify(a.configuration).includes(id)).map((a) => a.level);
    expect(levels).toEqual([5, 9, 13]);
  });
});

describe('the options of a class', () => {
  it('names the lists nothing offers, and not the ones a feature holds', () => {
    const line = asked().prompt.split('\n').find((l) => l.startsWith('nothing in the file offers these yet'));
    expect(line).toMatch(/for them: "OG:R"$/);
  });

  it('grants a list whole when the answer counts all of it', () => {
    const { answer } = asked();
    const count = (value: unknown) => answer('Big Blows', { native: [{ field: 'options.count', value, quote: 'Each time you hit, choose one of the following blows' }] });
    const r = count(2);
    expect([r.errors, r.dry]).toEqual([[], []]);
    expect(r.advancements('Ogre').concat(r.advancements('Big Blows')).filter((a) => a.type === 'ItemChoice')).toEqual([]);
    expect(count(3).errors.join()).toContain('a number from 1 to 2');
  });
});

describe('a save proficiency the text only gives at times', () => {
  it('is taken away in Foundry, and never asked of the file', () => {
    const { file, answer } = asked();
    const saves = (docs: ReturnType<typeof answer>) => docs.advancements('Stone Head').filter((a) => a.type === 'Trait');
    const other = answer('Big Blows', { native: [{ field: 'options.count', value: 2, quote: 'choose one of the following blows' }] });
    expect(saves(other)).toHaveLength(1);
    const r = answer('Stone Head', { native: [{ field: 'savingThrowProficiencies', value: [], quote: 'While you rage' }] });
    expect([r.errors, r.dry]).toEqual([[], []]);
    expect(saves(r)).toEqual([]);
    // The file has no way to say it, so nothing waits to be written there.
    expect([fixesWaiting(r.overlay), fixesWaiting(other.overlay)]).toEqual([0, 1]);
    expect(planFileWrite(JSON.stringify(file), r.overlay, emptyIntakeState(), { at: 't2' }).changed).toBe(false);
    expect(applyIntakeOverlay(file, r.overlay, { side: false }).report.native).toBe(0);
  });
});

describe('what only the class itself can hold', () => {
  it('lets an answer give feats by level and weapons of a kind dnd5e has no group for', () => {
    const { answer } = asked();
    const r = answer('Ogre', {
      native: [
        { field: 'featProgression', value: [{ name: 'Feat', category: [], progression: { 1: 3, 2: 5 } }], quote: 'Each time you hit, choose one of the following blows' },
        { field: 'startingProficiencies.weaponProficiencies', value: [{ simple: true, 'glaive|phb': true, 'pike|phb': true }], quote: 'You learn two roars of your choice' },
      ],
    });
    expect([r.errors, r.dry]).toEqual([[], []]);
    const feats = r.advancements('Ogre').find((a) => a.type === 'ItemChoice' && a.name === 'Feat')!.configuration as Obj;
    expect(feats.restriction).toMatchObject({ type: 'feat', subtype: '' });
    expect(feats.choices).toMatchObject({ 1: { count: 3 }, 2: { count: 2 } });
    expect(JSON.stringify(r.advancements('Ogre'))).toContain('["weapon:sim","weapon:mar:glaive","weapon:mar:pike"]');
  });
});
