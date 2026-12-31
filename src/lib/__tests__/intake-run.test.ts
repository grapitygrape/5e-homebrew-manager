/**
 * lib/intake-run.ts — the Send to Foundry page's steps end to end with
 * fake files: plan writes the calls and marks them sent, a pasted reply is
 * checked into a result and a proposal, Apply writes the accepted proposal
 * into the overlay as the files are on disk now, and the status counts what
 * is open. Made-up records; the synced exporter.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  applyIntakeOverlay,
  buildReview,
  emptyIntakeState,
  emptyOverlay,
  ingestPastedReply,
  type IntakeCallMeta,
  type IntakeFiles,
  type IntakeResultFile,
} from '#lib/engine/intake/index.ts';

vi.mock('#lib/api/index.ts', () => ({
  applyIntakeDecisions: vi.fn(),
  getIntakeFiles: vi.fn(),
  getIntakeReplies: vi.fn(),
  getIntakeRun: vi.fn(),
  getPreviewData: vi.fn(),
  getPreviewSiteFiles: vi.fn(),
  getSchemaMap: vi.fn(),
  readHomebrewFile: vi.fn(),
  saveIntakeCheck: vi.fn(),
  saveIntakePlan: vi.fn(),
}));

const { acceptReady, applyIntakeStaged, askFailedAgain, checkIntakeReplies, fileEntries, intakeStatus, planIntakeRun, readIntakeContext, redoUnseenCastsIn, secondReadRun } =
  await import('../intake-run.ts');
type IntakeIo = import('../intake-run.ts').IntakeIo;

const brew = {
  _meta: { sources: [{ json: 'TestBrew', abbreviation: 'TB', full: 'Test Brew' }] },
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

/** The app data folder, in memory, as intake-service.ts keeps it. */
function fakeIo() {
  const disk = {
    state: emptyIntakeState(),
    overlay: emptyOverlay(),
    calls: [] as IntakeCallMeta[],
    prompts: {} as Record<string, string>,
    replies: {} as Record<string, string>,
    results: {} as Record<string, IntakeResultFile>,
    /** Answers set aside, by call. */
    setAside: [] as string[],
    report: '',
    backups: 0,
  };
  const io: IntakeIo = {
    read: async () => structuredClone(brew),
    files: async (): Promise<IntakeFiles> => ({
      state: structuredClone(disk.state),
      problems: [],
      calls: structuredClone(disk.calls),
      results: structuredClone(disk.results),
      replied: Object.keys(disk.replies),
      overlay: structuredClone(disk.overlay),
      canUndo: disk.backups > 0,
    }),
    state: async () => structuredClone(disk.state),
    replies: async (_f, ids) => Object.fromEntries(ids.map((id) => [id, disk.replies[id] ?? null])),
    savePlan: async (_f, calls, state) => {
      for (const c of calls) {
        disk.prompts[c.meta.id] = c.prompt;
        disk.calls = [...disk.calls.filter((x) => x.id !== c.meta.id), c.meta];
      }
      disk.state = state;
    },
    saveCheck: async (_f, results, state, report) => {
      for (const r of results) disk.results[r.call] = r;
      disk.state = state;
      if (report != null) disk.report = report;
    },
    setAsideReplies: async (_f, ids) => {
      for (const id of ids) {
        delete disk.replies[id];
        delete disk.results[id];
        disk.setAside.push(id);
      }
    },
    apply: async (_f, overlay, state) => {
      disk.backups++;
      disk.overlay = overlay;
      disk.state = state;
      return { backup: `b${disk.backups}` };
    },
  };
  return { disk, io };
}

describe('what the model is shown', () => {
  it('has the table a text shows by name', async () => {
    const { io } = fakeIo();
    const table = { name: 'Lash Colors', source: 'TestBrew', colLabels: ['Mood', 'Color'], rows: [['Angry', 'Crimson']] };
    const spell = { ...brew.spell[0], entries: [...brew.spell[0].entries, { type: 'statblock', tag: 'table', name: 'Lash Colors', source: 'TestBrew' }] };
    const ctx = await readIntakeContext('Test.json', { ...io, read: async () => ({ ...brew, spell: [spell], table: [table] }) });
    expect(JSON.stringify(ctx.record.get('spell|ember lash|testbrew')!.text)).toContain('Crimson');
  });
});

describe('intake run, through fake files', () => {
  it('plans, checks a pasted reply, applies an accept, and counts what is left', async () => {
    const { disk, io } = fakeIo();
    const ctx = await readIntakeContext('Test.json', io);

    const plan = await planIntakeRun('Test.json', { ctx, io });
    expect(plan.calls).toBeGreaterThan(0);
    expect(plan.written).toBe(plan.calls);
    const call = disk.calls.find((c) => c.kind === 'spell')!;
    expect(disk.prompts[call.id]).toContain('Ember Lash');
    expect(disk.state.records['spell|ember lash|testbrew'].status).toBe('sent');

    // Nothing to check before a reply comes back.
    expect((await checkIntakeReplies('Test.json', { ctx, io })).checked).toBe(0);

    const pasted = ingestPastedReply(
      `Here it is:\n\`\`\`json\n${JSON.stringify({
        records: [
          {
            key: { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' },
            verdict: 'change',
            why: 'The lash leaves the target burning.',
            effects: [{ quote: 'A whip of fire lashes one creature', foundryId: 'lashed', name: 'Lashed', statuses: ['burning'], duration: { value: 1, units: 'rounds' } }],
          },
        ],
      })}\n\`\`\``,
    );
    disk.replies[call.id] = pasted.text!;
    const progress: [number, number][] = [];
    const checked = await checkIntakeReplies('Test.json', { ctx, io, onProgress: (d, t) => progress.push([d, t]) });
    expect(checked).toMatchObject({ checked: 1, change: 1, invalid: 0, schema: false });
    expect(progress.at(-1)).toEqual([1, 1]);
    expect(disk.results[call.id].records[0].after?.join('\n')).toContain('effect "Lashed"');
    expect(disk.state.records['spell|ember lash|testbrew'].status).toBe('proposed');
    expect(disk.report).toContain('Ember Lash');

    const applied = await applyIntakeStaged('Test.json', { 'spell|ember lash|testbrew': { decision: 'accept' } }, io);
    expect(applied).toMatchObject({ accepted: 1, rejected: 0, redo: 0, backup: 'b1' });
    expect(disk.overlay.records['spell|ember lash|testbrew'].side?.array).toBe('foundrySpell');
    expect(disk.state.records['spell|ember lash|testbrew'].status).toBe('accepted');

    // Nothing staged that still fits: nothing written.
    const again = await applyIntakeStaged('Test.json', { 'spell|ember lash|testbrew': { decision: 'accept' } }, io);
    expect(again.backup).toBe(null);
    expect(disk.backups).toBe(1);

    const status = await intakeStatus('Test.json', { ctx, io });
    expect(status.records).toBe(ctx.record.size);
    expect(status.gaps.stale).toBe(0);
  });

  it('asks again for a call whose answer failed its check, setting the old answer aside', async () => {
    const { disk, io } = fakeIo();
    const ctx = await readIntakeContext('Test.json', io);
    await planIntakeRun('Test.json', { ctx, io });
    const call = disk.calls.find((c) => c.kind === 'spell')!;
    disk.replies[call.id] = JSON.stringify({
      records: [
        {
          key: { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' },
          verdict: 'change',
          why: 'A rider.',
          activities: [{ quote: 'Words the spell never says.', type: 'utility', activation: { type: 'action' } }],
        },
      ],
    });
    expect((await checkIntakeReplies('Test.json', { ctx, io })).invalid).toBe(1);
    // As a run checked before failed answers carried their problems left it: asked again with nothing new.
    const { problems: _p, retried: _r, ...was } = disk.state.records['spell|ember lash|testbrew'];
    disk.state.records['spell|ember lash|testbrew'] = was;

    // A later plan (after a change elsewhere, say) asks it again: same records, same id.
    await planIntakeRun('Test.json', { ctx, io });
    expect(disk.state.records['spell|ember lash|testbrew']).toMatchObject({ status: 'sent', call: call.id });
    expect(disk.setAside).toEqual([call.id]);
    // It waits for an answer, rather than reading as answered and never checked.
    expect(buildReview(await io.files('Test.json')).waiting.map((c) => c.id)).toEqual([call.id]);
  });

  it('asks a failed record again with what failed, even one only "check everything" picked, and only once', async () => {
    const { disk, io } = fakeIo();
    const ctx = await readIntakeContext('Test.json', io);
    const id = 'spell|ember lash|testbrew';
    const bad = JSON.stringify({
      records: [
        {
          key: { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' },
          verdict: 'change',
          why: 'A rider.',
          activities: [{ quote: 'Words the spell never says.', type: 'utility', activation: { type: 'action' } }],
        },
      ],
    });
    await planIntakeRun('Test.json', { ctx, io });
    const first = disk.calls.find((c) => c.kind === 'spell')!;
    disk.replies[first.id] = bad;
    await checkIntakeReplies('Test.json', { ctx, io });

    expect(await askFailedAgain('Test.json', { ctx, io })).toBe(1);
    const again = disk.state.records[id].call!;
    expect(again).not.toBe(first.id);
    expect(disk.state.records[id].status).toBe('sent');
    expect(disk.prompts[again]).toContain('your last answer for this record failed the checks');

    // A second failure is the creator's to redo or reject.
    disk.replies[again] = bad;
    await checkIntakeReplies('Test.json', { ctx, io });
    expect(await askFailedAgain('Test.json', { ctx, io })).toBe(0);
    expect(disk.state.records[id]).toMatchObject({ status: 'invalid', retried: true });
  });
});

describe('the second read, through fake files', () => {
  const lash = 'spell|ember lash|testbrew';
  const answer = (why: string) =>
    ingestPastedReply(
      `\`\`\`json\n${JSON.stringify({
        records: [
          {
            key: { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' },
            verdict: 'change',
            why,
            effects: [{ quote: 'A whip of fire lashes one creature', foundryId: 'lashed', name: 'Lashed', statuses: ['burning'], duration: { value: 1, units: 'rounds' } }],
          },
        ],
      })}\n\`\`\``,
    ).text!;
  const says = (verdict: string, why = '') => async () => `\`\`\`json\n{"1":{"verdict":"${verdict}","why":"${why}"}}\n\`\`\``;

  async function answered() {
    const { disk, io } = fakeIo();
    const ctx = await readIntakeContext('Test.json', io);
    await planIntakeRun('Test.json', { ctx, io });
    disk.replies[disk.calls.find((c) => c.kind === 'spell')!.id] = answer('It burns.');
    await checkIntakeReplies('Test.json', { ctx, io });
    return { disk, io, ctx };
  }

  it('accepts what it finds nothing wrong with', async () => {
    const { disk, io, ctx } = await answered();
    expect(await acceptReady('Test.json', { onlyRead: true, io })).toBe(0);
    let prompt = '';
    const out = await secondReadRun('Test.json', { ask: async (p) => ((prompt = p), says('small', 'Pick the target.')()) }, { ctx, io });
    expect(prompt).toContain('A whip of fire lashes one creature');
    expect(prompt).toContain('burning');
    expect(out).toMatchObject({ read: 1, again: 0, wrong: 0, errors: [] });
    expect(await acceptReady('Test.json', { io })).toBe(1);
    expect(disk.state.records[lash].status).toBe('accepted');
    // Read once per answer.
    expect((await secondReadRun('Test.json', { ask: says('wrong', 'No.') }, { ctx, io })).read).toBe(0);
  });

  it('asks again once what it calls wrong, then leaves it to the creator', async () => {
    const { disk, io, ctx } = await answered();
    const first = await secondReadRun('Test.json', { ask: says('wrong', 'It rolls 1d6.') }, { ctx, io });
    expect(first).toMatchObject({ again: 1, wrong: 0 });
    // Nothing is accepted while it waits to be asked again.
    expect(await acceptReady('Test.json', { io })).toBe(0);
    const plan = await planIntakeRun('Test.json', { ctx, io });
    expect(plan.calls).toBe(1);
    const again = disk.calls.find((c) => !disk.replies[c.id])!;
    expect(disk.prompts[again.id]).toContain('It rolls 1d6.');
    disk.replies[again.id] = answer('It burns, still.');
    await checkIntakeReplies('Test.json', { ctx, io });
    const second = await secondReadRun('Test.json', { ask: says('wrong', 'It rolls 1d6.') }, { ctx, io });
    expect(second).toMatchObject({ again: 0, wrong: 1 });
    expect(await acceptReady('Test.json', { io })).toBe(0);
    expect(disk.state.records[lash].status).toBe('proposed');
  });

  it("keeps the answers when the reader can't be asked, to read next time", async () => {
    const { disk, io, ctx } = await answered();
    const out = await secondReadRun('Test.json', { ask: async () => { throw new Error('Not signed in.'); } }, { ctx, io });
    expect(out.errors).toEqual(['Not signed in.']);
    expect(disk.state.records[lash].second).toBeUndefined();
  });

  it('asks only about the kinds left on, and says which entries are new or changed', async () => {
    const { disk, io, ctx } = await answered();
    expect(fileEntries(ctx, disk.state)).toEqual([{ id: lash, name: 'Ember Lash', kind: 'spell', is: 'same' }]);
    expect(fileEntries(ctx, emptyIntakeState())[0].is).toBe('new');
    const other = fakeIo();
    expect((await planIntakeRun('Test.json', { ctx, io: other.io, kinds: new Set(['item']) })).calls).toBe(0);
  });
});

describe('answers from before the reading showed casts', () => {
  const wand = {
    ...brew,
    item: [
      { name: 'Gust Wand', source: 'TestBrew', type: 'WD', rarity: 'rare', charges: 3, attachedSpells: { charges: { 1: ['gust'] } }, entries: ['You can expend a charge to cast {@spell gust}.'] },
      { name: 'Dull Wand', source: 'TestBrew', type: 'WD', rarity: 'rare', entries: ['As an action, you can wave it.'] },
    ],
  };

  it('are asked again once, only for what casts a spell', async () => {
    const { disk, io } = fakeIo();
    const wands: IntakeIo = { ...io, read: async () => structuredClone(wand) };
    await planIntakeRun('f', { io: wands });
    // The reading shows the cast, linked by its tag.
    expect(Object.values(disk.prompts).join()).toContain('"uuid":"@spell[gust]"');
    const id = 'item|gust wand|testbrew';
    const answered = () => {
      for (const r of Object.values(disk.state.records)) Object.assign(r, { status: 'accepted', secondFix: true, second: { verdict: 'wrong', why: 'x', at: '' } });
    };
    answered();
    expect(await redoUnseenCastsIn('f', { io: wands })).toBe(false);
    for (const c of disk.calls) c.template = 'intake-17';
    expect(await redoUnseenCastsIn('f', { io: wands })).toBe(true);
    expect(Object.entries(disk.state.records).filter(([, r]) => r.redo !== undefined).map(([k]) => k)).toEqual([id]);
    expect(disk.state.records[id].redo).toContain('gust');
    // It gets a second read of its own, with its one retry.
    expect(disk.state.records[id].second).toBeUndefined();
    expect(disk.state.records[id].secondFix).toBeUndefined();
    // Asked now with the prompt of today, so not again.
    await planIntakeRun('f', { io: wands });
    answered();
    expect(await redoUnseenCastsIn('f', { io: wands })).toBe(false);
  });
});

describe("a race's and its subrace's answers that can't stand together", () => {
  const S = 'TestBrew';
  // A trait of its own to go along with: the race has no document without its subraces.
  const told = (name: string, text: string) => ({ name, source: S, entries: [text, { type: 'entries', name: `${name} Step`, entries: ['As an action, you hop.'] }] });
  const book = {
    _meta: brew._meta,
    race: [
      { ...told('Mossling', 'You have proficiency in the Nature or the Survival skill.'), size: ['M'], speed: 30 },
      { ...told('Mothkin', 'You flutter.'), size: ['S'], speed: 30 },
    ],
    subrace: [
      { ...told('Fen', 'You have proficiency in the Stealth skill.'), raceName: 'Mossling', raceSource: S },
      { ...told('Peat', 'You like mud.'), raceName: 'Mossling', raceSource: S },
    ],
  };
  const RACE = 'race|mossling|testbrew';
  const FEN = 'subrace|fen|testbrew|mossling|testbrew';
  const skills: Record<string, object> = {
    // The merge takes no list of choices beside another list.
    [RACE]: { field: 'skillProficiencies', value: [{ nature: true }, { survival: true }], quote: 'proficiency in the Nature or the Survival skill' },
    [FEN]: { field: 'skillProficiencies', value: [{ stealth: true }], quote: 'proficiency in the Stealth skill' },
  };
  const setUp = async () => {
    const { disk, io } = fakeIo();
    const files = { ...io, read: async () => structuredClone(book) };
    const ctx = await readIntakeContext('Test.json', files);
    await planIntakeRun('Test.json', { ctx, io: files });
    const callOf = (id: string) => disk.calls.find((c) => c.records.some((r) => r.id === id))!;
    const answer = (id: string) => {
      const call = callOf(id);
      disk.replies[call.id] = JSON.stringify({
        records: call.records.map((r) => (r.id === id ? { key: r.key, verdict: 'change', why: 'Its skills.', native: [skills[id]] } : { key: r.key, verdict: 'keep', why: 'x' })),
      });
    };
    const species = () => {
      const { packs, failed } = ctx.exporter(applyIntakeOverlay(book, disk.overlay).brew);
      return { written: packs.flatMap((p) => p.documents).filter((d) => d.data.type === 'race').map((d) => d.name).sort(), failed };
    };
    return { disk, io: files, ctx, callOf, answer, species };
  };
  const ALL = { written: ['Fen Mossling', 'Mothkin', 'Peat Mossling'], failed: [] };

  it('refuses the later one of two that come back together, and accepts the first', async () => {
    const { disk, io, ctx, callOf, answer, species } = await setUp();
    answer(RACE);
    answer(FEN);
    // The race's is checked first, as it was asked first.
    disk.calls.sort((a, b) => Number(b.id === callOf(RACE).id) - Number(a.id === callOf(RACE).id));
    await checkIntakeReplies('Test.json', { ctx, io });
    expect([disk.state.records[RACE].status, disk.state.records[FEN].status]).toEqual(['proposed', 'invalid']);
    const why = disk.state.records[FEN].problems!;
    expect(why).toMatch(/Mossling \(Fen\).*put together with its race, Mossling/);
    // What the file doesn't show: the other answer's fields.
    expect(why).toContain('"survival":true');
    expect(why).not.toContain('Peat');
    await acceptReady('Test.json', { io });
    expect(Object.keys(disk.overlay.records)).toEqual([RACE]);
    expect(species()).toEqual(ALL);
    // Asked again, with why.
    await askFailedAgain('Test.json', { ctx, io });
    expect(disk.prompts[disk.state.records[FEN].call!]).toContain('put together with its race');
  });

  it("refuses the race's when the subrace's waits for a decision since an earlier check", async () => {
    const { disk, io, ctx, callOf, answer, species } = await setUp();
    answer(FEN);
    await checkIntakeReplies('Test.json', { ctx, io });
    expect(disk.state.records[FEN].status).toBe('proposed');
    answer(RACE);
    await checkIntakeReplies('Test.json', { ctx, io, call: callOf(RACE).id });
    expect(disk.state.records[RACE].status).toBe('invalid');
    expect(disk.state.records[RACE].problems).toContain('Mossling (Fen)');
    await acceptReady('Test.json', { io });
    expect(species()).toEqual(ALL);
  });

  it('refuses the same one when all replies are checked again', async () => {
    const { disk, io, ctx, callOf, answer } = await setUp();
    answer(RACE);
    answer(FEN);
    disk.calls.sort((a, b) => Number(b.id === callOf(RACE).id) - Number(a.id === callOf(RACE).id));
    await checkIntakeReplies('Test.json', { ctx, io });
    await checkIntakeReplies('Test.json', { ctx, io, again: true });
    const verdict = (id: string) => disk.results[callOf(id).id].records.find((r) => r.id === id)!.verdict;
    expect([verdict(RACE), verdict(FEN)]).toEqual(['change', 'invalid']);
  });
});
