/**
 * Subraces, and species and backgrounds written as copies, through the whole
 * intake: what is asked, and where each accepted answer lands in the export.
 * Made-up records, through the real exporter.
 */
import { describe, expect, it } from 'vitest';
import {
  applyIntakeOverlay,
  emptyIntakeState,
  emptyOverlay,
  overlayRecord,
  planFileWrite,
  planIntake,
  gateForPlan,
  planStep,
  prepareIntake,
  checkStep,
  markReplied,
  secondReadPrompt,
  unreadDocuments,
  withAccepted,
  withCreatorNotes,
  type ExportLike,
  type IntakeContext,
  type IntakeOverlay,
  type IntakeState,
} from '../intake/index.ts';
import { resolveFile } from '../json-renderer/api/index.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import { brewRules, brewSource, exportForFoundry } from '../json-renderer/foundry/index.ts';
import type { Obj } from '../../util.ts';

const refs = intakeReference();
const S = 'FenBook';
const trait = (name: string, text: string, more: Obj = {}): Obj => ({ type: 'entries', name, entries: [text], ...more });

const BREATH = 'As an action, you breathe damp air, dealing {@damage 1d6} cold damage to one creature.';
const GRIP = 'As a bonus action, you root yourself to the ground.';
const STING = 'As a bonus action, you sting one creature, dealing {@damage 1d4} poison damage.';
const MUD = 'As a bonus action, you sink into the mud and roll {@dice 1d8}.';
const ELDER_BREATH = 'As an action, you breathe damp air, dealing {@damage 3d6} cold damage to one creature.';
const SELLER = 'As an action, you call a crowd and roll {@dice 1d10} for how many come.';

const file = (): Obj => ({
  _meta: { sources: [{ json: S, abbreviation: 'FB', full: 'Fen Book' }] },
  race: [
    { name: 'Mossling', source: S, size: ['M'], speed: 30, entries: [trait('Damp Breath', BREATH), trait('Root Grip', GRIP)] },
    {
      name: 'Mossling Elder',
      source: S,
      _copy: { name: 'Mossling', source: S, _mod: { entries: { mode: 'replaceArr', replace: 'Damp Breath', items: trait('Damp Breath', ELDER_BREATH) } } },
    },
  ],
  subrace: [
    { name: 'Fen', source: S, raceName: 'Mossling', raceSource: S, entries: ['Your walking speed is 40 feet.', trait('Bog Sting', STING)] },
    { name: 'Peat', source: S, raceName: 'Mossling', raceSource: S, entries: [trait('Root Grip', MUD, { data: { overwrite: 'Root Grip' } })] },
  ],
  background: [
    { name: 'Reed Cutter', source: S, entries: [trait('Feature: Sharp Sickle', 'As an action, you cut reeds.')] },
    {
      name: 'Reed Seller',
      source: S,
      _copy: { name: 'Reed Cutter', source: S, _mod: { entries: { mode: 'replaceArr', replace: 'Feature: Sharp Sickle', items: trait('Feature: Loud Voice', SELLER) } } },
    },
  ],
});

const exporter = (b: Obj) =>
  exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {}, world: { everySpell: true } }, { folders: false }) as unknown as ExportLike;
const prepare = (brew: Obj): IntakeContext => {
  const lib = resolveFile(brew);
  return prepareIntake(brew, { resolved: (p) => lib.records(p), exporter, refs });
};
const calls = (ctx: IntakeContext, state: IntakeState = emptyIntakeState()) => planIntake(ctx, state, gateForPlan(ctx, state));
const asked = (ctx: IntakeContext, state?: IntakeState): string[] => calls(ctx, state).flatMap((c) => c.records.map((r) => r.id)).sort();

const traitOf = (name: string, race: string) => `racefeature|${name}|fenbook|${race}|fenbook`.toLowerCase();
const featureOf = (name: string, bg: string) => `backgroundfeature|${name}|fenbook|${bg}|fenbook`.toLowerCase();

/** Everything asked, `answers` answered with an activity of that name and quote, the rest kept. */
function run(brew: Obj, answers: Record<string, { name: string; quote: string }>): { overlay: IntakeOverlay; state: IntakeState; docs: ReturnType<typeof documents> } {
  const ctx = prepare(brew);
  const plan = planStep(ctx, emptyIntakeState(), { now: 't0' });
  let state = plan.state;
  let overlay = emptyOverlay();
  const left = new Set(Object.keys(answers));
  for (const { meta } of plan.calls) {
    const reply = {
      records: meta.records.map((r) => {
        const a = answers[r.id];
        if (!a) return { key: r.key, verdict: 'keep', why: 'Nothing to add.' };
        left.delete(r.id);
        return { key: r.key, verdict: 'change', why: 'A button.', activities: [{ type: 'utility', name: a.name, quote: a.quote, activation: { type: 'special' } }] };
      }),
    };
    const { result, outcomes } = checkStep(ctx, meta, `\`\`\`json\n${JSON.stringify(reply)}\n\`\`\``, { now: 't1' });
    state = markReplied(state, meta.id, outcomes, 't1');
    const changed = result.records.filter((r) => answers[r.id]);
    expect(changed.flatMap((r) => r.errors)).toEqual([]);
    const hash = (id: string) => ctx.record.get(id)!.hash;
    overlay = withAccepted(overlay, result.records.filter((r) => r.verdict === 'change').map((r) => overlayRecord(r, { hash: hash(r.id), call: meta.id, dnd5e: refs.dnd5e, at: 't2' })));
  }
  expect([...left]).toEqual([]);
  return { overlay, state, docs: documents(applyIntakeOverlay(brew, overlay).brew) };
}

/** The export's species, backgrounds and what each links to, by name. */
function documents(brew: Obj) {
  const all = exporter(brew).packs.flatMap((p) => p.documents);
  const byId = new Map(all.map((d) => [String(d.data._id), d]));
  const buttons = (d: (typeof all)[number]): string[] => Object.values(((d.data.system as Obj).activities ?? {}) as Record<string, Obj>).map((a) => String(a.name ?? ''));
  /** Whose documents have a button of this name: "Species: Trait". */
  const withButton = (name: string): string[] =>
    all
      .filter((d) => d.data.type === 'race' || d.data.type === 'background')
      .flatMap((owner) => {
        const ids = new Set([...JSON.stringify(owner.data).matchAll(/\.Item\.([A-Za-z0-9]{16})/g)].map((m) => m[1]));
        return [...ids].map((id) => byId.get(id)).flatMap((d) => (d && buttons(d).includes(name) ? [`${owner.name}: ${d.name}`] : []));
      })
      .sort();
  return { names: all.map((d) => d.name), count: (name: string) => all.filter((d) => buttons(d).includes(name)).length, withButton };
}

describe('what is asked about a subrace and a copy', () => {
  it("asks about a subrace's own traits in its own family, and shows its race's to read", () => {
    const ctx = prepare(file());
    const fen = ctx.families.find((f) => f.label === 'Fen Mossling (species)' || f.meta.raceName === 'Mossling (Fen)')!;
    expect(fen.records.map((r) => r.id)).toEqual(['subrace|fen|fenbook|mossling|fenbook', traitOf('Bog Sting', 'Mossling (Fen)')]);
    for (const r of fen.records) expect(ctx.reading.byRecord.get(r.id), r.id).toBeDefined();
    expect(JSON.stringify(fen.base)).toContain('Damp Breath');
    const plan = planStep(ctx, emptyIntakeState(), { now: 't0' });
    const prompt = plan.calls.find((c) => c.meta.records.some((r) => r.id === traitOf('Bog Sting', 'Mossling (Fen)')))!.prompt;
    expect(prompt).toContain('you breathe damp air');
  });

  it('asks about the trait a subrace has in place of its race\'s, and shows it only that one', () => {
    const ctx = prepare(file());
    const peat = ctx.families.find((f) => f.meta.raceName === 'Mossling (Peat)')!;
    expect(asked(ctx)).toContain(traitOf('Root Grip', 'Mossling (Peat)'));
    expect(JSON.stringify(peat.records[1].text)).toContain('sink into the mud');
    expect(JSON.stringify(peat.base)).not.toContain('root yourself');
    expect(JSON.stringify(peat.base)).toContain('Damp Breath');
  });

  it("asks about what a copy changes, with its text, and once about what it takes over", () => {
    const ctx = prepare(file());
    const ids = asked(ctx);
    expect(ids).toContain(traitOf('Damp Breath', 'Mossling Elder'));
    expect(JSON.stringify(ctx.record.get(traitOf('Damp Breath', 'Mossling Elder'))!.text)).toContain('3d6');
    expect(ids).toContain(traitOf('Root Grip', 'Mossling'));
    expect(ids).not.toContain(traitOf('Root Grip', 'Mossling Elder'));
    expect(ids).toContain(featureOf('Loud Voice', 'Reed Seller'));
    expect(JSON.stringify(ctx.record.get('background|reed seller|fenbook')!.text)).toContain('call a crowd');
  });

  it('asks nothing of a background that only takes over another one of the file', () => {
    const brew = file();
    (brew.background as Obj[])[1] = { name: 'Reed Seller', source: S, _copy: { name: 'Reed Cutter', source: S } };
    const ids = asked(prepare(brew));
    expect(ids.filter((id) => id.includes('reed seller'))).toEqual([]);
    expect(ids).toContain(featureOf('Sharp Sickle', 'Reed Cutter'));
  });

  it("asks about a subrace whose race the file doesn't have, and not about that race's traits", () => {
    const brew = file();
    const site = { race: [(brew.race as Obj[])[0]] };
    brew.race = [];
    delete brew.background;
    const lib = resolveFile(brew, { siteFiles: [site] });
    const ctx = prepareIntake(brew, {
      resolved: (p) => lib.records(p),
      exporter: (b) => exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {}, world: { everySpell: true } }, { folders: false, siteFiles: [site] }) as unknown as ExportLike,
      refs,
    });
    expect(asked(ctx).filter((id) => id.startsWith('racefeature'))).toEqual([traitOf('Bog Sting', 'Mossling (Fen)'), traitOf('Root Grip', 'Mossling (Peat)')]);
  });

  it('asks once about a trait two subraces have, and of a copied subrace only about what it changes', () => {
    const brew = file();
    const subs = brew.subrace as Obj[];
    subs.push({ name: 'Bog', source: S, raceName: 'Mossling', raceSource: S, entries: [trait('Bog Sting', STING)] });
    subs.push({
      name: 'Silt',
      source: S,
      _copy: { name: 'Fen', source: S, raceName: 'Mossling', raceSource: S, _mod: { entries: { mode: 'appendArr', items: trait('Silt Cloud', MUD) } } },
      raceName: 'Mossling',
      raceSource: S,
    });
    const { docs } = run(brew, { [traitOf('Bog Sting', 'Mossling (Fen)')]: { name: 'Sting', quote: 'As a bonus action, you sting one creature' } });
    const ids = asked(prepare(brew));
    expect(ids.filter((id) => id.startsWith('racefeature|bog sting'))).toEqual([traitOf('Bog Sting', 'Mossling (Fen)')]);
    expect(ids).toContain(traitOf('Silt Cloud', 'Mossling (Silt)'));
    expect(docs.withButton('Sting')).toEqual(['Bog Mossling: Bog Sting', 'Fen Mossling: Bog Sting', 'Silt Mossling: Bog Sting']);
  });

  it("gives a copy from another source, whose trait is its own document, its original's answer", () => {
    const brew = file();
    ((brew._meta as Obj).sources as Obj[]).push({ json: 'MireBook', abbreviation: 'MB', full: 'Mire Book' });
    (brew.race as Obj[]).push({ name: 'Mossling', source: 'MireBook', _copy: { name: 'Mossling', source: S } });
    const { docs } = run(brew, { [traitOf('Root Grip', 'Mossling')]: { name: 'Dig In', quote: 'As a bonus action, you root yourself' } });
    expect(asked(prepare(brew))).not.toContain('racefeature|root grip|mirebook|mossling|mirebook');
    expect(docs.withButton('Dig In')).toContain('Mossling: Root Grip');
  });

  it('asks again about just the edited subrace, and about the copy when what it copies is edited', () => {
    const before = run(file(), {}).state;
    const changed = (edit: (b: Obj) => void) => {
      const brew = file();
      edit(brew);
      return asked(prepare(brew), before);
    };
    expect(changed(() => {})).toEqual([]);
    const sting = changed((b) => ((b.subrace as Obj[])[0].entries = ['Your walking speed is 40 feet.', trait('Bog Sting', STING.replace('1d4', '1d12'))]));
    expect(sting).toContain(traitOf('Bog Sting', 'Mossling (Fen)'));
    expect(sting.filter((id) => !/fen\|fenbook\|mossling|mossling \(fen\)/.test(id))).toEqual([]);
    const grip = changed((b) => ((b.race as Obj[])[0].entries = [trait('Damp Breath', BREATH), trait('Root Grip', `${GRIP} You can't be moved.`)]));
    expect(grip).toContain(traitOf('Root Grip', 'Mossling'));
    // Its own version is what this one is asked about.
    expect(grip).not.toContain(traitOf('Root Grip', 'Mossling (Peat)'));
    const cutter = changed((b) => ((b.background as Obj[])[0].entries = ['You cut reeds for a living.', trait('Feature: Sharp Sickle', 'As an action, you cut reeds.')]));
    expect(cutter).toEqual(expect.arrayContaining(['background|reed cutter|fenbook', 'background|reed seller|fenbook']));
  });

  it("puts a creator's note about a subrace on it and its trait, and one about a shared trait where it's asked about", () => {
    const ctx = prepare(file());
    const noted = (prop: string, name: string) => Object.keys(withCreatorNotes(ctx, emptyIntakeState(), [{ prop, name, note: 'Sting harder.' }], 't').records).sort();
    expect(noted('subrace', 'Fen')).toEqual([traitOf('Bog Sting', 'Mossling (Fen)'), 'subrace|fen|fenbook|mossling|fenbook'].sort());
    expect(noted('race', 'Mossling Elder')).toContain(traitOf('Root Grip', 'Mossling'));
    expect(noted('race', 'Mossling Elder')).not.toContain(traitOf('Root Grip', 'Mossling Elder'));
  });
});

describe('where an accepted answer lands', () => {
  const answer = (id: string, name: string, quote: string) => run(file(), { [id]: { name, quote } }).docs.withButton(name);

  it("puts a race's trait on its race's subraces and copies that keep it, and nowhere else", () => {
    expect(answer(traitOf('Damp Breath', 'Mossling'), 'Puff', 'As an action, you breathe damp air')).toEqual(['Fen Mossling: Damp Breath', 'Peat Mossling: Damp Breath']);
    expect(answer(traitOf('Root Grip', 'Mossling'), 'Dig In', 'As a bonus action, you root yourself')).toEqual(['Fen Mossling: Root Grip', 'Mossling Elder: Root Grip']);
  });

  it("puts a subrace's own trait on that subrace only", () => {
    expect(answer(traitOf('Bog Sting', 'Mossling (Fen)'), 'Sting', 'As a bonus action, you sting one creature')).toEqual(['Fen Mossling: Bog Sting']);
    expect(answer(traitOf('Root Grip', 'Mossling (Peat)'), 'Sink', 'As a bonus action, you sink into the mud')).toEqual(['Peat Mossling: Root Grip']);
  });

  it('puts what a copy changes on the copy only', () => {
    expect(answer(traitOf('Damp Breath', 'Mossling Elder'), 'Big Puff', 'As an action, you breathe damp air')).toEqual(['Mossling Elder: Damp Breath']);
    expect(answer(featureOf('Loud Voice', 'Reed Seller'), 'Shout', 'As an action, you call a crowd')).toEqual(['Reed Seller: Loud Voice']);
  });

  it("writes a subrace's own field on it, in the export and in the file", () => {
    const brew = file();
    const ctx = prepare(brew);
    const id = 'subrace|fen|fenbook|mossling|fenbook';
    const plan = planStep(ctx, emptyIntakeState(), { now: 't0' });
    const { meta } = plan.calls.find((c) => c.meta.records.some((r) => r.id === id))!;
    const reply = { records: meta.records.map((r) => (r.id === id ? { key: r.key, verdict: 'change', why: 'x', native: [{ field: 'speed', value: 40, quote: 'Your walking speed is 40 feet' }] } : { key: r.key, verdict: 'keep', why: 'x' })) };
    const { result } = checkStep(ctx, meta, JSON.stringify(reply), { now: 't1' });
    const got = result.records.find((r) => r.id === id)!;
    expect(got.errors).toEqual([]);
    const overlay = withAccepted(emptyOverlay(), [overlayRecord(got, { hash: ctx.record.get(id)!.hash, call: meta.id, dnd5e: refs.dnd5e, at: 't2' })]);
    const speeds = Object.fromEntries(
      exporter(applyIntakeOverlay(brew, overlay).brew).packs.flatMap((p) => p.documents).filter((d) => d.data.type === 'race').map((d) => [d.name, (((d.data.system as Obj).movement as Obj).speeds as Obj).walk]),
    );
    expect(speeds).toEqual({ 'Fen Mossling': '40', 'Peat Mossling': '30', 'Mossling Elder': '30' });
    const written = JSON.parse(planFileWrite(JSON.stringify(brew, null, 2), overlay, plan.state, { at: 't3' }).text) as { subrace: Obj[]; race: Obj[] };
    expect(written.subrace.map((s) => s.speed)).toEqual([40, undefined]);
    expect(written.race[0].speed).toBe(30);
  });

  it("refuses a field that can't be put together with the race's, and keeps the rest of the reply", () => {
    const brew = file();
    // The merge takes no second list of skills beside one.
    (brew.race as Obj[])[0].skillProficiencies = [{ nature: true }, { survival: true }];
    ((brew.subrace as Obj[])[0].entries as unknown[])[0] = 'You have proficiency in the Stealth skill.';
    const ctx = prepare(brew);
    const id = 'subrace|fen|fenbook|mossling|fenbook';
    const { meta } = planStep(ctx, emptyIntakeState(), { now: 't0' }).calls.find((c) => c.meta.records.some((r) => r.id === id))!;
    const records = meta.records.map((r) =>
      r.id === id
        ? { key: r.key, verdict: 'change', why: 'x', native: [{ field: 'skillProficiencies', value: [{ stealth: true }], quote: 'proficiency in the Stealth skill' }] }
        : { key: r.key, verdict: 'change', why: 'x', activities: [{ type: 'utility', name: 'Sting', quote: 'As a bonus action, you sting one creature', activation: { type: 'bonus' } }] },
    );
    const { result } = checkStep(ctx, meta, JSON.stringify({ records }), { now: 't1' });
    expect(result.records.map((r) => [r.id, r.verdict])).toEqual([[id, 'invalid'], [traitOf('Bog Sting', 'Mossling (Fen)'), 'change']]);
    // Told of the pair at fault, and of no other subrace.
    expect(result.records[0].errors.join()).toMatch(/Mossling \(Fen\).*put together with its race, Mossling/);
    expect(result.records[0].errors.join()).not.toContain('Peat');
  });

  it("gives the second read the race a subrace's trait goes by", () => {
    const brew = file();
    const ctx = prepare(brew);
    const id = traitOf('Bog Sting', 'Mossling (Fen)');
    const plan = planStep(ctx, emptyIntakeState(), { now: 't0' });
    const { meta } = plan.calls.find((c) => c.meta.records.some((r) => r.id === id))!;
    const { result, outcomes } = checkStep(ctx, meta, JSON.stringify({ records: meta.records.map((r) => ({ key: r.key, verdict: 'change', why: 'x', activities: [{ type: 'utility', name: 'Sting', quote: 'As a bonus action, you sting one creature', activation: { type: 'bonus' } }] })) }), { now: 't1' });
    const state = markReplied(plan.state, meta.id, outcomes, 't1');
    const read = unreadDocuments(ctx, { state, calls: [meta], results: { [meta.id]: result }, replied: [meta.id], overlay: emptyOverlay() });
    expect(secondReadPrompt(read.filter((r) => r.id === id))).toContain('you breathe damp air');
  });
});
