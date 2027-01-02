/**
 * lib/build-run.ts — "Build New Source" end to end with fake files: start,
 * sort, convert, check, land and the hand-off to the Foundry pass. The fake
 * files answer by what a request says (its headings), never by the order the
 * calls were written. Made-up book text; the real converter for stat blocks
 * and spells.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { emptyIntakeState, emptyOverlay, type IntakeCallMeta, type IntakeResultFile, type IntakeState } from '#lib/engine/intake/index.ts';
import type { BuildSource } from '#lib/engine/build/index.ts';
import type { Obj } from '#lib/util.ts';

const held = vi.hoisted(() => ({ checkIntake: null as null | ((file: string, opts: { call?: string; again?: boolean }) => Promise<unknown>) }));
const intakeRun = vi.hoisted(() => ({
  checkIntakeReplies: vi.fn(async (file: string, opts: { call?: string; again?: boolean }) =>
    held.checkIntake ? held.checkIntake(file, opts) : { checked: 0, change: 0, keep: 0, invalid: 0, schema: false },
  ),
  planIntakeRun: vi.fn(async (_file: string, _opts?: unknown) => ({ calls: 0, written: 0, reused: 0, gated: 0, fixes: 0, retired: 0, callTokens: 32000 })),
  askFailedAgain: vi.fn(async () => 0),
  applyIntakeStaged: vi.fn(async () => ({ accepted: 0, rejected: 0, redo: 0, skipped: [], backup: null })),
  acceptReady: vi.fn(async () => 0),
  secondReadRun: vi.fn(async (_file: string, _steps: { ask: (prompt: string) => Promise<string> }) => ({ read: 0, again: 0, wrong: 0, errors: [] as string[] })),
  previewApplyToFile: vi.fn(async () => ({ plan: { changed: false, marked: 0 }, expected: '', schema: false })),
  applyToFile: vi.fn(async () => ({ written: 0, marked: 0, backup: null, path: null })),
}));
vi.mock('../intake-run.ts', () => ({ ...intakeRun, apiIntakeIo: {} }));
vi.mock('#lib/api/index.ts', () => ({
  createHomebrewFile: vi.fn(),
  listHomebrewFiles: vi.fn(),
  getGuide: vi.fn(),
  getPreviewSiteFiles: vi.fn(),
  getBuildSource: vi.fn(),
  saveBuildSource: vi.fn(),
  saveBuildResult: vi.fn(),
  getBuildResults: vi.fn(),
}));

const { startBuild, advanceBuild, checkBuild, checkBuildReplies, saveAgain, acceptLoss, addRecordNotes, leaveOut, renameRun, packPdf, unpackPdf } = await import('../build-run.ts');
type BuildIo = import('../build-run.ts').BuildIo;
type BuildResult = import('../build-run.ts').BuildResult;
type BuildSourceFiles = import('../build-run.ts').BuildSourceFiles;

const SOURCE: BuildSource = {
  json: 'TestBook',
  abbreviation: 'TB',
  full: 'Test Book',
  author: 'Tester',
  rules: '2014',
  file: 'Tester; Test Book.json',
};

const ITEMS = ['# Ember Rods', '', 'Rods of the deep.', '', '## Ember Rod', '', 'A rod.', '', '## Cinder Staff', '', 'A staff.'].join('\n');

const SPELLS = [
  '# Embers of the Deep',
  '',
  'Spells and rules.',
  '',
  '## Ashen Veil',
  '',
  '*3rd-level blighted evocation (ritual)*',
  '',
  '**Casting Time:** 1 action',
  '',
  '**Range:** 60 feet',
  '',
  '**Components:** V, S',
  '',
  '**Duration:** Concentration, up to 1 minute',
  '',
  'A sphere of ash fills a point you choose.',
  '',
  '## Spark',
  '',
  '*evocation cantrip*',
  '',
  '**Casting Time:** 1 action',
  '',
  '**Range:** Self (15-foot cone)',
  '',
  '**Components:** V',
  '',
  '**Duration:** Instantaneous',
  '',
  'Make a ranged spell attack.',
  '',
  '## Frost Nail',
  '',
  '*1st-level evocation*',
  '',
  '**Casting Time:** 1 action',
  '',
  '**Range:** 30 feet',
  '',
  '**Components:** V, S',
  '',
  '**Duration:** Instantaneous',
  '',
  'A nail of frost strikes a creature you can see.',
  '',
  '## Rules of the Deep',
  '',
  'Text to keep as it is.',
].join('\n');

const HULK = [
  '# Bestiary',
  '',
  'Beasts.',
  '',
  '## Mire Hulk',
  '',
  '*Large aberration, chaotic evil*',
  '',
  '**Armour Class** 15 (natural armour)',
  '',
  '**Hit Points** 95 (10d10 + 40)',
  '',
  '**Speed** 30 ft., climb 20 ft.',
  '',
  '| STR | DEX | CON | INT | WIS | CHA |',
  '|---|---|---|---|---|---|',
  '| 20 (+5) | 10 (+0) | 18 (+4) | 3 (-4) | 10 (+0) | 5 (-3) |',
  '',
  '**Senses** darkvision 60 ft., passive Perception 10',
  '',
  '**Languages** —',
  '',
  '**Challenge** 5 (1,800 XP)',
  '',
  '**Slam.** *Melee Weapon Attack:* +8 to hit, reach 5 ft., one target. *Hit:* 14 (2d8 + 5) bludgeoning damage.',
  '',
  '## Field Notes',
  '',
  'Notes on the hulk.',
].join('\n');

/**
 * The app data folder and the homebrew folder, in memory. `noBook` keeps the
 * source without the converter's book text, as a run started before it was
 * kept: every book section is a request, which a test can answer.
 */
function fakeIo(opts: { existing?: string[]; missingGuide?: string; noBook?: boolean } = {}) {
  const disk = {
    state: emptyIntakeState(),
    calls: [] as IntakeCallMeta[],
    prompts: {} as Record<string, string>,
    replies: {} as Record<string, string>,
    source: undefined as BuildSourceFiles | undefined,
    results: {} as Record<string, BuildResult>,
    created: {} as Record<string, string>,
    existing: opts.existing ?? [],
    saves: 0,
    guidesRead: [] as string[],
    overlay: emptyOverlay(),
    /** Intake results by call id (the Foundry pass's checked replies). */
    intakeResults: {} as Record<string, IntakeResultFile>,
    /** Folders set aside before a run started (what they held). */
    setAside: [] as { state: IntakeState; overlay: ReturnType<typeof emptyOverlay> }[],
    /** Throws from the next write that matches. */
    failNext: {} as { saveSource?: Error; savePlan?: (state: IntakeState) => Error | undefined },
  };
  const io: BuildIo = {
    read: async () => ({}),
    files: async () => ({
      state: structuredClone(disk.state),
      problems: [],
      calls: structuredClone(disk.calls),
      results: structuredClone(disk.intakeResults),
      replied: Object.keys(disk.replies),
      overlay: structuredClone(disk.overlay),
      canUndo: false,
    }),
    state: async () => structuredClone(disk.state),
    replies: async (_f, ids) => Object.fromEntries(ids.map((id) => [id, disk.replies[id] ?? null])),
    savePlan: async (_f, calls, state) => {
      const boom = disk.failNext.savePlan?.(state);
      if (boom) {
        disk.failNext.savePlan = undefined;
        throw boom;
      }
      disk.saves++;
      for (const c of calls) {
        disk.prompts[c.meta.id] = c.prompt;
        disk.calls = [...disk.calls.filter((x) => x.id !== c.meta.id), c.meta];
      }
      disk.state = structuredClone(state);
    },
    saveCheck: async () => undefined,
    apply: async () => ({ backup: 'b' }),
    // A schema that dislikes names starting "Broken".
    validator: async () => (doc) =>
      Object.values(doc).flat().some((r) => String((r as Obj)?.name).startsWith('Broken')) ? ['name: not allowed'] : [],
    list: async () => [...disk.existing, ...Object.keys(disk.created)],
    saveSource: async (_f, s) => {
      if (disk.failNext.saveSource) {
        const boom = disk.failNext.saveSource;
        disk.failNext.saveSource = undefined;
        throw boom;
      }
      // as the app keeps it: the words by page, not the function
      disk.source = structuredClone({ ...s, ...(s.pdf ? { pdf: packPdf(s.pdf) as unknown as BuildSourceFiles['pdf'] } : {}) });
      if (opts.noBook && disk.source.converted) {
        delete disk.source.converted.book;
        delete disk.source.converted.contents;
      }
    },
    loadSource: async () => {
      const s = structuredClone(disk.source!);
      return s.pdf ? { ...s, pdf: unpackPdf(s.pdf as unknown as ReturnType<typeof packPdf>) } : s;
    },
    saveBuildResult: async (_f, call, r) => {
      disk.results[call] = structuredClone(r);
    },
    buildResults: async () => structuredClone(disk.results),
    create: async (file, text) => {
      if (file in disk.created || disk.existing.includes(file)) throw new Error(`${file} exists`);
      disk.created[file] = text;
    },
    readText: async (file) => {
      if (!(file in disk.created)) throw new Error('not found');
      return disk.created[file];
    },
    guide: async (name) => {
      if (name === opts.missingGuide) throw new Error(`no guide ${name}`);
      disk.guidesRead.push(name);
      return `GUIDE ${name}`;
    },
    refs: async () => ({ creatures: [], spells: [], items: [], conditions: [] }),
    setAside: async () => {
      disk.setAside.push({ state: disk.state, overlay: disk.overlay });
      disk.state = emptyIntakeState();
      disk.overlay = emptyOverlay();
      return 'aside';
    },
  };
  return { disk, io };
}

type Disk = ReturnType<typeof fakeIo>['disk'];

const fence = (v: unknown): string => `\`\`\`json\n${JSON.stringify(v)}\n\`\`\`\n`;

/** Answer every unanswered request from what it says; `typeOf` sorts a heading, `itemsOf` converts a section. */
function answer(
  disk: Disk,
  how: {
    typeOf?: (heading: string) => string;
    itemsOf?: (heading: string, redo: boolean) => string[];
  },
): void {
  for (const call of disk.calls) {
    if (call.id in disk.replies) continue;
    const prompt = disk.prompts[call.id];
    if (call.kind === 'build-sort') {
      const rows = [...prompt.matchAll(/^(s\d{3}) \| level \d+(?:, page \d+)? \| (.+?)(?: \[a (?:statblock|spell) was found in it\])?$/gm)];
      disk.replies[call.id] = fence({ sections: Object.fromEntries(rows.map((m) => [m[1], how.typeOf!(m[2])])) });
    } else if (call.kind === 'build-convert') {
      const heads = [...prompt.matchAll(/^=== SECTION (s\d{3}): (.*) ===$/gm)].map((m) => m[2]);
      const redo = prompt.includes('Fix this from the last attempt');
      disk.replies[call.id] = fence({
        item: heads.flatMap((h) => how.itemsOf!(h, redo)).map((name) => ({ name, rarity: 'rare' })),
      });
    }
  }
}

/** Answer the record requests of a type with these records, and check them. */
async function write(disk: Disk, io: BuildIo, type: string, records: Record<string, Obj[]>): Promise<void> {
  for (const call of kinds(disk, 'build-convert'))
    if (!(call.id in disk.replies) && disk.state.build!.calls[call.id].type === type) disk.replies[call.id] = fence(records);
  await checkBuildReplies(SOURCE.file, io);
}

/** A run of one section, sorted as book text: with `noBook` one convert request waits. */
async function startOne(disk: Disk, io: BuildIo, markdown = 'Rod of Embers. A wand that glows.'): Promise<void> {
  await startBuild({ markdown, source: SOURCE }, io);
  answer(disk, { typeOf: () => 'book' });
  await checkBuildReplies(SOURCE.file, io);
}

const kinds = (disk: Disk, kind: string) => disk.calls.filter((c) => c.kind === kind);

/** The Foundry pass asks about one record of the built brew: a call waits on a reply. */
function askFoundry(disk: Disk, id: string, name: string): void {
  const rec = `item|${name.toLowerCase()}|testbook`;
  const key = { prop: 'item', name, source: 'TestBook' };
  disk.calls.push({
    id,
    kind: 'item',
    label: `item batch: ${name}`,
    families: [rec],
    records: [{ id: rec, key, hash: 'h', reasons: [], gaps: [] }],
    tokens: 10,
    dnd5e: '',
    template: 't',
    createdAt: 't0',
  } as IntakeCallMeta);
  disk.state.calls[id] = { id, records: [rec], sentAt: 't0' };
  disk.state.records[rec] = { key, hash: 'h', status: 'sent', call: id, at: 't0' };
}

/** The intake's check, by what each reply says: "BAD: <reason>" fails its records. */
const intakeChecker =
  (disk: Disk) =>
  async (_file: string, opts: { call?: string; again?: boolean }) => {
    let checked = 0;
    let invalid = 0;
    for (const c of disk.calls) {
      if (c.kind.startsWith('build-') || !(c.id in disk.replies)) continue;
      if (opts.call ? c.id !== opts.call : !opts.again && disk.state.calls[c.id]?.repliedAt) continue;
      const bad = /BAD: (.*)/.exec(disk.replies[c.id])?.[1];
      disk.state.calls[c.id] = { ...disk.state.calls[c.id], repliedAt: 't1' };
      disk.intakeResults[c.id] = { call: c.id, checkedAt: 't1', errors: [], records: [] } as unknown as IntakeResultFile;
      for (const r of c.records)
        disk.state.records[r.id] = { ...disk.state.records[r.id], status: bad ? 'invalid' : 'kept', ...(bad ? { reason: bad } : {}) };
      checked++;
      if (bad) invalid++;
    }
    return { checked, change: 0, keep: checked - invalid, invalid, schema: false };
  };

describe('build run, through fake files', () => {
  afterEach(() => {
    vi.useRealTimers();
    held.checkIntake = null;
  });

  it('start refuses an existing file name', async () => {
    const { disk, io } = fakeIo({ existing: [SOURCE.file] });
    await expect(startBuild({ markdown: ITEMS, source: SOURCE }, io)).rejects.toThrow(/already exists/);
    expect(disk.source).toBeUndefined();
    expect(disk.calls).toEqual([]);
    expect(disk.state.build).toBeUndefined();
  });

  it('start refuses a file whose folder already holds a run, and leaves that run alone', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    const before = structuredClone(disk.state);
    const asides = disk.setAside.length;
    await expect(startBuild({ markdown: 'Other text.', source: SOURCE }, io)).rejects.toThrow(
      /A run for Tester; Test Book\.json already exists\. Open it from the list/,
    );
    expect(disk.state).toEqual(before);
    expect(disk.setAside).toHaveLength(asides);
  });

  it('a new run does not take on what a deleted brew of the same name left in its folder', async () => {
    const { disk, io } = fakeIo();
    // Send to Foundry ran on an old brew of this name: an accepted overlay and a record.
    const rec = { key: { prop: 'item', name: 'Old Rod', source: 'Old' }, hash: 'h', status: 'accepted', at: 't' } as const;
    disk.state = { ...emptyIntakeState(), records: { 'item|old rod|old': rec } };
    disk.overlay = { ...emptyOverlay(), records: { 'item|old rod|old': { id: 'item|old rod|old' } as never } };
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    expect(disk.overlay.records).toEqual({});
    expect(disk.state.records).toEqual({});
    // Moved aside, not lost.
    expect(Object.keys(disk.setAside[0].overlay.records)).toEqual(['item|old rod|old']);
  });

  it('a run with no site data says the SRD stood in for it', async () => {
    const { disk, io } = fakeIo(); // its site names are empty
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    expect(disk.state.build?.converterNotes?.[0]).toMatch(/^No site data is set up: links, base items and base creatures come from the bundled SRD/);
  });

  it('one pasted section is asked what it is, and converted as that', async () => {
    const { disk, io } = fakeIo();
    const feat = '# Ash Walker\n\nYou ignore difficult terrain made of ash.';
    expect(await startBuild({ markdown: feat, source: SOURCE }, io)).toEqual({ file: SOURCE.file, stage: 'sort' });
    answer(disk, { typeOf: () => 'feat' });
    await checkBuildReplies(SOURCE.file, io);
    const [ask] = kinds(disk, 'build-convert');
    expect(disk.state.build?.calls[ask.id]).toMatchObject({ type: 'feat', status: 'sent', attempts: 1 });
    expect(disk.prompts[ask.id]).toContain('GUIDE feat-conversion.md');
    disk.replies[ask.id] = fence({ feat: [{ name: 'Ash Walker', entries: ['You ignore difficult terrain made of ash.'] }] });
    await checkBuildReplies(SOURCE.file, io);
    expect((JSON.parse(disk.created[SOURCE.file]) as { feat: Obj[] }).feat.map((f) => f.name)).toEqual(['Ash Walker']);
  });

  it("a run from before the notes named their records gets them once, and its text notes lose the ones now on records", async () => {
    const { disk, io } = fakeIo();
    const markdown = ['# Noggins', '', 'The mill grinds bones.', '', '## Giant Noggin', '', '*Large fiend (demon), lawful evil*', '', '**Hit Points** 69 (8d10 + 24)'].join('\n');
    await startBuild({ markdown, source: SOURCE }, io);
    const unread = "the converter couldn't read it (its 'Hit Points' line is in no creature)";
    expect(disk.state.build?.recordNotes).toEqual([{ prop: 'monster', name: 'Giant Noggin', text: unread, tone: 'info', page: 1 }]);
    expect(disk.state.build?.converterNotes ?? []).not.toContainEqual(expect.stringMatching(/not read/));

    // As an older run kept it: every note as text, none on a record.
    const { recordNotes: _, ...old } = disk.state.build!;
    disk.state.build = { ...old, landedAt: 't', converterNotes: ['1 creature not read: the line on page 1 is in no creature'] };
    expect(await addRecordNotes(SOURCE.file, io)).toBe(true);
    expect(disk.state.build?.recordNotes?.map((n) => n.name)).toEqual(['Giant Noggin']);
    expect(disk.state.build?.converterNotes ?? []).not.toContainEqual(expect.stringMatching(/not read/));
    expect(await addRecordNotes(SOURCE.file, io)).toBe(false);
  });

  it('book text the converter holds lands once it is sorted, and a stat block alone is asked at once', async () => {
    const { disk, io } = fakeIo();
    await startOne(disk, io, 'Rod of Embers. A wand that glows when struck.');
    expect(kinds(disk, 'build-convert')).toEqual([]);
    expect(disk.created[SOURCE.file]).toContain('A wand that glows when struck.');

    const block = fakeIo();
    await startBuild({ markdown: HULK.slice(HULK.indexOf('## Mire Hulk'), HULK.indexOf('## Field Notes')), source: SOURCE }, block.io);
    expect(block.disk.calls.map((x) => x.kind)).toEqual(['build-convert']);
    await write(block.disk, block.io, 'creature', { monster: [{ name: 'Mire Hulk', cr: '5' }] });
    expect((JSON.parse(block.disk.created[SOURCE.file]) as { monster: Obj[] }).monster).toEqual([{ name: 'Mire Hulk', cr: '5', source: 'TestBook' }]);
  });

  it('a guide that will not read stops the run', async () => {
    const { disk, io } = fakeIo({ missingGuide: 'bookdata-conversion.md', noBook: true });
    await expect(startOne(disk, io)).rejects.toThrow(/no guide/);
  });

  it('spells are written by a request, which names those the converter found', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: SPELLS, source: SOURCE }, io);
    expect(kinds(disk, 'build-sort')).toHaveLength(1);
    answer(disk, { typeOf: (h) => (['Ashen Veil', 'Spark', 'Frost Nail'].includes(h) ? 'spell' : 'book') });
    await checkBuildReplies(SOURCE.file, io);

    expect(disk.source?.converted?.spell.map((s) => s.name)).toEqual(['Ashen Veil', 'Spark', 'Frost Nail']);
    // The book text around the spells is the converter's: only the spells are asked.
    const asks = kinds(disk, 'build-convert');
    expect(asks).toHaveLength(1);
    expect(disk.prompts[asks[0].id]).toContain('Found here: the spell Ashen Veil. Use those names');
    expect(disk.state.build?.handled).toHaveLength(2);
    await write(disk, io, 'spell', { spell: ['Ashen Veil', 'Spark', 'Frost Nail'].map((name) => ({ name, level: 9 })) });
    const brew = JSON.parse(disk.created[SOURCE.file]) as { spell: Obj[] };
    expect(brew.spell.map((s) => [s.name, s.level])).toEqual([['Ashen Veil', 9], ['Spark', 9], ['Frost Nail', 9]]);
    expect(disk.state.build?.failed).toEqual([]);
  });

  it("a spell no answer brings back is asked again, and then lands as the converter read it, with a note", async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: SPELLS, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (['Ashen Veil', 'Spark', 'Frost Nail'].includes(h) ? 'spell' : 'book') });
    await checkBuildReplies(SOURCE.file, io);
    await write(disk, io, 'spell', { spell: [{ name: 'Ashen Veil', level: 9 }, { name: 'Frost Nail', level: 9 }] });
    const again = kinds(disk, 'build-convert').find((x) => !(x.id in disk.replies))!;
    expect(disk.prompts[again.id]).toContain('=== SECTION s002: Spark ===');
    expect(disk.prompts[again.id]).not.toContain('Frost Nail ===');
    await write(disk, io, 'spell', { spell: [] });

    const brew = JSON.parse(disk.created[SOURCE.file]) as { spell: Obj[] };
    expect(brew.spell.map((s) => s.name).sort()).toEqual(['Ashen Veil', 'Frost Nail', 'Spark']);
    expect(brew.spell.find((s) => s.name === 'Spark')?.level).not.toBe(9);
    expect(disk.state.build?.failed.map((f) => f.section)).toContain('s002');
    expect(disk.state.build?.recordNotes).toContainEqual(expect.objectContaining({ prop: 'spell', name: 'Spark', text: expect.stringContaining("the converter's reading") }));
  });

  it("lists a spell's class the book defines, with the book as its source, and leaves out one it doesn't", async () => {
    const { disk, io } = fakeIo();
    const book = `${SPELLS.replace('**Casting Time:** 1 action', '**Classes:** Bard, Occultist, Inventor\n\n**Casting Time:** 1 action')}\n\n# Occultist\n\nA keeper of secrets.`;
    await startBuild({ markdown: book, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (['Ashen Veil', 'Spark', 'Frost Nail'].includes(h) ? 'spell' : h === 'Occultist' ? 'class' : 'book') });
    await checkBuildReplies(SOURCE.file, io);
    await write(disk, io, 'class', { class: [{ name: 'Occultist', hd: { number: 1, faces: 8 }, proficiency: ['int'], classFeatures: [] }] });
    // The answer names a class the book never defines.
    const classes = { fromClassList: [{ name: 'Bard', source: 'PHB' }, { name: 'Inventor', source: 'TestBook' }] };
    await write(disk, io, 'spell', { spell: [{ name: 'Ashen Veil', classes }, { name: 'Spark' }, { name: 'Frost Nail' }] });

    const brew = JSON.parse(disk.created[SOURCE.file]) as { spell: Obj[] };
    expect(brew.spell.find((s) => s.name === 'Ashen Veil')?.classes).toEqual({
      fromClassList: [
        { name: 'Bard', source: 'PHB' },
        { name: 'Occultist', source: 'TestBook' },
      ],
    });
  });

  it('each run of spells is asked', async () => {
    const { disk, io } = fakeIo();
    // A chapter heading between the spells (a summon's stat block, say) ends the drafted spells section.
    const split = SPELLS.replace('# Embers of the Deep', '# Spells').replace('## Frost Nail', '# Summons\n\nA spirit answers.\n\n## Frost Nail');
    await startBuild({ markdown: split, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (['Ashen Veil', 'Spark', 'Frost Nail'].includes(h) ? 'spell' : 'book') });
    await checkBuildReplies(SOURCE.file, io);

    expect(Object.values(disk.source!.converted!.asked!).flat().map((a) => a.name).sort()).toEqual(['Ashen Veil', 'Frost Nail', 'Spark']);
    await write(disk, io, 'spell', { spell: [{ name: 'Ashen Veil' }, { name: 'Spark' }, { name: 'Frost Nail' }] });
    const brew = JSON.parse(disk.created[SOURCE.file]) as { spell: Obj[] };
    expect(brew.spell.map((s) => s.name).sort()).toEqual(['Ashen Veil', 'Frost Nail', 'Spark']);
  });

  it("a record's own section after it, with no record line, is asked with it", async () => {
    const { disk, io } = fakeIo();
    // "Feature: Ash Sight" is the end of the background above it, under its own heading.
    const book = [
      '# Backgrounds', '', '## Ash Walker', '', 'You crossed the burning plains.', '',
      '**Skill Proficiencies:** Survival, Stealth', '', '**Equipment:** A cloak of ash', '',
      '## Feature: Ash Sight', '', 'You can see through smoke.',
    ].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (h === 'Backgrounds' ? 'book' : 'background') });
    await checkBuildReplies(SOURCE.file, io);
    const [ask, ...more] = kinds(disk, 'build-convert');
    expect(more).toEqual([]);
    expect(disk.state.build!.calls[ask.id].sections).toEqual(['s001', 's002']);
    await write(disk, io, 'background', { background: [{ name: 'Ash Walker' }] });
    // The feature's section needs no record of its own.
    expect(disk.state.build?.failed).toEqual([]);
    expect(kinds(disk, 'build-convert')).toHaveLength(1);
  });

  it('a section grouping spells is asked with the names of those in it', async () => {
    const { disk, io } = fakeIo();
    // "## Ash Spells" holds the spells under headings the outline doesn't split at.
    const grouped = SPELLS.replace(/^## /gm, '##### ').replace('Spells and rules.', 'Spells and rules.\n\n## Ash Spells');
    await startBuild({ markdown: grouped, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (h === 'Ash Spells' ? 'spell' : 'book') });
    await checkBuildReplies(SOURCE.file, io);

    const [ask] = kinds(disk, 'build-convert');
    expect(disk.prompts[ask.id]).toContain('Found here: the spell Ashen Veil, the spell Spark, the spell Frost Nail.');
    // One of them left out is asked again, though its section came back.
    await write(disk, io, 'spell', { spell: [{ name: 'Ashen Veil' }, { name: 'Frost Nail' }] });
    expect(disk.prompts[kinds(disk, 'build-convert')[1].id]).toContain('Spark: the answer has no spell of this name');
    await write(disk, io, 'spell', { spell: [{ name: 'Spark' }] });
    const brew = JSON.parse(disk.created[SOURCE.file]) as { spell: Obj[] };
    expect(brew.spell.map((s) => s.name)).toEqual(['Ashen Veil', 'Frost Nail', 'Spark']);
    expect(disk.state.build?.failed).toEqual([]);
  });

  it("a stat block's actions under a heading of their own go with it, whatever the sort made of them", async () => {
    const { disk, io } = fakeIo();
    const split = HULK.replace(/(## Mire Hulk[\s\S]*?)(\n## Field Notes)/, '$1\n#### **Resistances** Acid\n\n**Senses** passive Perception 9\n\n### Reactions\n\n**Sink.** The hulk halves the damage of a hit.\n$2');
    await startBuild({ markdown: split, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (h === 'Mire Hulk' ? 'creature' : 'book') });
    await checkBuildReplies(SOURCE.file, io);
    const [ask, ...more] = kinds(disk, 'build-convert');
    expect(more).toEqual([]);
    expect(disk.prompts[ask.id]).toContain('The hulk halves the damage');
    await write(disk, io, 'creature', { monster: [{ name: 'Mire Hulk' }] });
    expect(disk.state.build?.failed).toEqual([]);
  });

  it('a stat block named at the end of a prose line is asked by its name', async () => {
    const { disk, io } = fakeIo();
    // The PDF ran the name into the paragraph above: the converter splits it off, the outline's finder doesn't.
    const glued = HULK.replace('## Mire Hulk\n\n', '## Mire Hulks\n\nThey wallow where the river dies. Mire Hulk\n');
    await startBuild({ markdown: glued, source: SOURCE }, io);
    expect(disk.source?.converted?.monster.map((m) => m.name)).toEqual(['Mire Hulk']);
    answer(disk, { typeOf: (h) => (h === 'Mire Hulks' ? 'creature' : 'book') });
    await checkBuildReplies(SOURCE.file, io);
    expect(disk.prompts[kinds(disk, 'build-convert')[0].id]).toContain('Found here: the creature Mire Hulk.');
  });

  it('a stat block is shown to the sort and asked; its story text stays when the answer has none', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: HULK, source: SOURCE }, io);
    expect(disk.source?.converted?.monster.map((m) => m.name)).toEqual(['Mire Hulk']);
    const sort = kinds(disk, 'build-sort')[0];
    expect(disk.prompts[sort.id]).toMatch(/Mire Hulk \[a statblock was found in it\]/);
    expect(disk.prompts[sort.id]).not.toMatch(/Field Notes \[a statblock/);

    answer(disk, { typeOf: (h) => (h === 'Mire Hulk' ? 'creature' : 'book') });
    await checkBuildReplies(SOURCE.file, io);
    // The book text around it is the converter's: only the stat block is asked.
    expect(kinds(disk, 'build-convert')).toHaveLength(1);
    expect(disk.state.build?.handled).toHaveLength(2);
    const converted = disk.source!.converted!;
    converted.monsterFluff = [{ name: 'Mire Hulk', source: 'TestBook', entries: ['It wades.'] }];
    await write(disk, io, 'creature', { monster: [{ name: 'Mire Hulk' }] });
    const brew = JSON.parse(disk.created[SOURCE.file]) as { monster: Obj[]; monsterFluff: Obj[] };
    expect(brew.monster).toEqual([{ name: 'Mire Hulk', source: 'TestBook', hasFluff: true }]);
    expect(brew.monsterFluff.map((f) => f.name)).toEqual(['Mire Hulk']);
  });

  it('a creature built from another\'s statistics is the converter\'s, copying its base', async () => {
    const { disk, io } = fakeIo();
    const book = [
      '# The Ember Coast',
      '',
      'Black sand runs for miles under a sky the colour of old iron.',
      '',
      '### Captain Vale',
      '',
      'Captain Vale uses the game statistics of a veteran, with the following changes. She has 52 hit points.',
    ].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    expect(disk.source?.converted?.monster).toEqual([
      expect.objectContaining({ name: 'Captain Vale', _copy: expect.objectContaining({ name: 'Veteran' }) }),
    ]);
    // Its section is the book's text; the creature in it is asked apart.
    answer(disk, { typeOf: () => 'book' });
    await checkBuildReplies(SOURCE.file, io);
    const [ask, ...more] = kinds(disk, 'build-convert');
    expect(more).toEqual([]);
    expect(disk.state.build!.calls[ask.id]).toMatchObject({ type: 'creature', sections: ['s001'] });
    // Asked again, it still says so.
    await write(disk, io, 'creature', { monster: [{ name: 'Someone Else' }] });
    expect(disk.prompts[kinds(disk, 'build-convert')[1].id]).toContain('Found here: the creature Captain Vale. Use those names, which the book links them by. Convert only these');
    await write(disk, io, 'creature', { monster: [{ name: 'Captain Vale', _copy: { name: 'Veteran', source: 'MM' }, hp: { average: 52 } }] });
    const brew = JSON.parse(disk.created[SOURCE.file]) as { monster: Obj[]; bookData: Obj[] };
    expect(brew.monster.find((m) => m.name === 'Captain Vale')?.hp).toEqual({ average: 52 });
    expect(JSON.stringify(brew.bookData)).toContain('Black sand runs');
  });

  it('a section with a stat block the converter could not read is asked, naming the one it found', async () => {
    const { disk, io } = fakeIo();
    // Two stat blocks in one section; the second has no Armor Class line, so the converter skips it.
    const wight = ['**Bog Wight**', '', '*Medium undead, neutral evil*', '', '**Hit Points** 22 (5d8)', '', '**Speed** 30 ft.', '', '**Challenge** 1 (200 XP)'];
    const mire = HULK.replace('## Mire Hulk', '## The Mire\n\nThe mire swallows boots and the boys inside them.\n\n**Mire Hulk**').replace('## Field Notes', [...wight, '', '## Field Notes'].join('\n'));
    await startBuild({ markdown: mire, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (h === 'The Mire' ? 'creature' : 'book') });
    await checkBuildReplies(SOURCE.file, io);

    const [ask] = kinds(disk, 'build-convert');
    expect(disk.state.build!.calls[ask.id]).toMatchObject({ type: 'creature', sections: ['s001'] });
    expect(disk.prompts[ask.id]).toContain('Found here: the creature Mire Hulk.');
    disk.replies[ask.id] = fence({ monster: [{ name: 'Mire Hulk' }, { name: 'Bog Wight' }] });
    await checkBuildReplies(SOURCE.file, io);

    expect(disk.state.build?.failed).toEqual([]);
    const brew = JSON.parse(disk.created[SOURCE.file]) as { monster: Obj[]; bookData: Obj[] };
    expect(brew.monster.map((m) => m.name)).toEqual(['Mire Hulk', 'Bog Wight']);
    // The section's other text is the book text's.
    expect(JSON.stringify(brew.bookData)).toContain('The mire swallows boots');
  });

  it('keeps where the sort says each subclass starts, for splitting its requests', async () => {
    const { disk, io } = fakeIo();
    const markdown = [
      '# Subclasses', '', 'Paths for the warden.', '',
      '## Path of Thorns', '', 'Wardens who grow armor of bark.', '', '### Barkskin', '', 'At 3rd level your skin hardens.', '',
      '## Path of Ash', '', 'Wardens who walk through fire.', '', '### Cinder Step', '', 'At 3rd level you step through flame.',
    ].join('\n');
    await startBuild({ markdown, source: SOURCE }, io);
    const [sort] = kinds(disk, 'build-sort');
    const ids = [...disk.prompts[sort.id].matchAll(/^(s\d{3}) \|/gm)].map((m) => m[1]);
    disk.replies[sort.id] = fence({
      sections: Object.fromEntries(ids.map((id, i) => [id, i ? 'subclass' : 'book'])),
      starts: [ids[1], ids[3]],
    });
    await checkBuildReplies(SOURCE.file, io);
    expect(disk.state.build?.starts).toEqual([ids[1], ids[3]]);
  });

  it("a paste with no page spans takes its sections' pages from the PDF's text", async () => {
    const { disk, io } = fakeIo();
    const markdown = [
      '# Feats', '', 'Talents a hero can learn over a long career.', '',
      '## Iron Will', '', 'Your mind has been tempered by long years of hardship.', '',
      '## Quick Step', '', 'You move faster than anyone expects in a crowded room.',
    ].join('\n');
    const pdfText = [
      'Feats\nTalents a hero can learn over a long career.',
      'Iron Will\nYour mind has been tempered by long years of hardship.',
      'Quick Step\nYou move faster than anyone expects in a crowded room.',
    ].join('\f');
    await startBuild({ markdown, source: SOURCE, pdf: { pdfText, name: 'Feats.pdf', hash: 'h' } }, io);

    const sort = disk.prompts[kinds(disk, 'build-sort')[0].id];
    expect(sort).toContain('| level 2, page 2 | Iron Will');
    expect(sort).toContain('| level 2, page 3 | Quick Step');
    answer(disk, { typeOf: (h) => (h === 'Feats' ? 'book' : 'feat') });
    await checkBuildReplies(SOURCE.file, io);
    // The request carries the PDF's own pages of its sections.
    const ask = disk.prompts[kinds(disk, 'build-convert').find((c) => disk.prompts[c.id].includes('Quick Step'))!.id];
    expect(ask).toContain('--- page 3 ---');
  });

  it('a PDF gives the headings their levels once, for the sort, the book text and the kept input', async () => {
    const { disk, io } = fakeIo();
    // The export wrote every heading as "#"; the print says what holds what, five levels deep.
    const sizes: [string, number][] = [['The Mill', 30], ['Upper Floor', 24], ['Grain Bins', 20], ['North Bin', 16], ['False Bottom', 12], ['The Weir', 30], ['Sluice', 24]];
    const body = (t: string) => `Here is what the party finds at the place called ${t}.`;
    const markdown = sizes.map(([t]) => `# ${t}\n\n${body(t)}`).join('\n\n');
    const words = sizes.flatMap(([t, size]) => t.split(' ').map((text, i) => ({ text, x0: i * 40, x1: i * 40 + 30, y0: 0, y1: size, size, font: 'Serif-Bold' })));
    const pdf = { pdfText: sizes.map(([t]) => `${t}\n${body(t)}`).join('\n'), pageWords: (p: number) => (p === 1 ? words : undefined), name: 'Mill.pdf', hash: 'h' };
    await startBuild({ markdown, source: SOURCE, pdf }, io);

    const sort = disk.prompts[kinds(disk, 'build-sort')[0].id];
    expect([...sort.matchAll(/^s\d{3} \| level (\d)(?:, page \d+)? \| (.+)$/gm)].map((m) => [m[2], Number(m[1])])).toEqual([
      ['The Mill', 1], ['Upper Floor', 2], ['Grain Bins', 3], ['North Bin', 4], ['False Bottom', 5], ['The Weir', 1], ['Sluice', 2],
    ]);
    expect(disk.source!.markdown).toContain('\n## Upper Floor\n');
    expect(disk.source!.converted!.book!.filter((s) => (s.entries as unknown[]).length).map((s) => s.name)).toEqual(['The Mill', 'The Weir']);
    // A later step cuts the same sections out of the kept text.
    answer(disk, { typeOf: (h) => (h === 'False Bottom' ? 'item' : 'book') });
    await checkBuildReplies(SOURCE.file, io);
    const ask = disk.prompts[kinds(disk, 'build-convert')[0].id];
    expect(ask).toContain('=== SECTION s004: False Bottom ===');
  });

  it('a creature section names the spell the converter read in it', async () => {
    const { disk, io } = fakeIo();
    // A summon spell and its creature, sorted as one creature section: the spell is asked apart.
    const summon = SPELLS.replace('## Rules of the Deep', [
      '## Summon Ember Spirit', '', '*3rd-level conjuration*', '', '**Casting Time:** 1 action', '', '**Range:** 90 feet', '',
      '**Components:** V, S', '', '**Duration:** Concentration, up to 1 hour', '', 'You call forth an ember spirit.', '',
      '**Ember Spirit**', '', '*Medium elemental, unaligned*', '', '**Hit Points** 30 + 10 for each spell level above 3rd', '',
      '**Speed** 30 ft.', '', '## Rules of the Deep',
    ].join('\n'));
    await startBuild({ markdown: summon, source: SOURCE }, io);
    answer(disk, {
      typeOf: (h) => (h === 'Summon Ember Spirit' ? 'creature' : ['Ashen Veil', 'Spark', 'Frost Nail'].includes(h) ? 'spell' : 'book'),
    });
    await checkBuildReplies(SOURCE.file, io);

    expect(disk.source?.converted?.spell.map((s) => s.name)).toContain('Summon Ember Spirit');
    const ask = kinds(disk, 'build-convert').find((x) => disk.state.build!.calls[x.id].type === 'creature')!;
    expect(disk.prompts[ask.id]).toContain('Asked apart, leave out: the spell Summon Ember Spirit');
    const apart = kinds(disk, 'build-convert').find((x) => disk.prompts[x.id].includes('Found here: the spell Summon Ember Spirit.'))!;
    expect(disk.state.build!.calls[apart.id].type).toBe('spell');
    expect(disk.prompts[apart.id]).toContain('Convert only these; the rest of the section is asked apart.');
    // Each answer is held to its own kind.
    await write(disk, io, 'creature', { monster: [{ name: 'Ember Spirit' }] });
    await write(disk, io, 'spell', { spell: ['Ashen Veil', 'Spark', 'Frost Nail', 'Summon Ember Spirit'].map((name) => ({ name })) });
    expect(disk.state.build?.failed).toEqual([]);
    expect(kinds(disk, 'build-convert').every((x) => x.id in disk.replies)).toBe(true);
  });

  it('a background and the magic items the converter finds are asked, and so is a creature that fails the schema', async () => {
    const { disk, io } = fakeIo();
    const book = [
      '# Treasures', '', 'Things found in the deep.', '',
      '## Ember Rod', '', '*Wand, rare (requires attunement)*', '', 'This rod glows with a dull red light when its bearer is angry.', '',
      '## Cinder Staff', '', '*Staff, uncommon*', '', 'A staff of packed ash that never crumbles.', '',
      '# Backgrounds', '', 'Who you were before.', '',
      '## Ash Walker', '', 'You crossed the burning plains and lived.', '',
      '**Skill Proficiencies:** Survival, Stealth', '', '**Languages:** One of your choice', '', '**Equipment:** A cloak of ash and a pouch containing 10 gp', '',
      // The fake schema refuses names starting "Broken".
      HULK.replace('Mire Hulk', 'Broken Hulk'),
    ].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    const typeOf: Record<string, string> = { 'Ember Rod': 'item', 'Cinder Staff': 'item', 'Ash Walker': 'background', 'Broken Hulk': 'creature' };
    answer(disk, { typeOf: (h) => typeOf[h] ?? 'book' });
    await checkBuildReplies(SOURCE.file, io);

    const [items, ask, background, ...more] = kinds(disk, 'build-convert').sort((a, b) => (disk.state.build!.calls[b.id].type! > disk.state.build!.calls[a.id].type! ? 1 : -1));
    expect(more).toEqual([]);
    expect(disk.state.build!.calls[background.id].type).toBe('background');
    disk.replies[background.id] = fence({ background: [{ name: 'Ash Walker' }] });
    expect(disk.state.build!.calls[items.id].type).toBe('item');
    disk.replies[items.id] = fence({ item: [{ name: 'Ember Rod' }, { name: 'Cinder Staff' }] });
    expect(disk.state.build!.calls[ask.id].type).toBe('creature');
    expect(disk.prompts[ask.id]).toContain(`The converter's monster "Broken Hulk" failed the schema check (name: not allowed): convert it.`);
    disk.replies[ask.id] = fence({ monster: [{ name: 'Mended Hulk' }] });
    await checkBuildReplies(SOURCE.file, io);

    const brew = JSON.parse(disk.created[SOURCE.file]) as Record<string, Obj[]>;
    expect(brew.item.map((i) => i.name)).toEqual(['Ember Rod', 'Cinder Staff']);
    expect(brew.background.map((b) => b.name)).toEqual(['Ash Walker']);
    expect(brew.monster.map((m) => m.name)).toEqual(['Mended Hulk']);
  });

  it('lands an item and a magic variant the model wrote, one inside a book section, one asked again', async () => {
    const { disk, io } = fakeIo();
    const book = [
      '# Treasures', '', 'What the fen hides, and the *mire brand* above all.', '',
      '## Mire Brand', '', '*Weapon (longsword), rare (requires attunement)*', '', 'You gain a +1 bonus to attack and damage rolls made with this magic weapon.', '',
      '## Making the Brand', '', 'It takes a week and a dragon tooth.', '',
      '# The Old Mill', '', 'The miller hides his coat under the floor and tells nobody about it.', '',
      '##### Reed Coat', '', '*Armor (light or medium), uncommon*', '', 'You can breathe through reeds.', '',
      '##### Mill Rat', '', 'A rat lives here too, and eats the flour at night.',
    ].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    const converted = disk.source!.converted!;
    expect(converted.itemPassages).toEqual([{ name: 'Mire Brand', page: 1 }, { name: 'Reed Coat', page: 1 }]);
    expect(converted.item).toBeUndefined();
    answer(disk, { typeOf: (h) => (['Mire Brand', 'Making the Brand'].includes(h) ? 'item' : 'book') });
    await checkBuildReplies(SOURCE.file, io);

    // The items only: the book text without them is the converter's.
    const asks = kinds(disk, 'build-convert');
    expect(asks.map((c) => disk.state.build!.calls[c.id].type)).toEqual(['item', 'item']);
    const brand = asks.find((c) => disk.prompts[c.id].includes('SECTION s001: Mire Brand'))!;
    const coat = asks.find((c) => c.id !== brand.id)!;
    expect(disk.prompts[brand.id]).toContain('It takes a week and a dragon tooth.');
    expect(disk.prompts[brand.id]).toContain('longsword|phb; M; martial; 1d8; 1d10; S; V');
    expect(disk.prompts[coat.id]).toContain('Reed Coat (page 1). Convert only these');

    // The first answer for the sword fails its check; the second passes.
    disk.replies[brand.id] = fence({ item: [{ name: 'Broken Brand' }] });
    disk.replies[coat.id] = fence({
      magicvariant: [{ name: 'Reed Coat', type: 'GV|DMG', requires: [{ type: 'LA' }, { type: 'MA' }], inherits: { namePrefix: 'Reed Coat ', rarity: 'uncommon', entries: ['You can breathe through reeds.'] } }],
    });
    await checkBuildReplies(SOURCE.file, io);
    const again = kinds(disk, 'build-convert').find((c) => disk.state.build!.calls[c.id].attempts === 2)!;
    expect(disk.state.build!.calls[again.id].sections).toEqual(['s001', 's002']);
    expect(disk.prompts[again.id]).toContain('Fix this from the last attempt: Broken Brand: name: not allowed');
    expect(disk.prompts[again.id]).toContain('Mire Brand (page 1)');
    expect(disk.prompts[again.id]).toContain('=== ITEM FACTS');
    const sword = { name: 'Mire Brand', rarity: 'rare', reqAttune: true, baseItem: 'longsword|phb', type: 'M', bonusWeapon: '+1', entries: ['You gain a +1 bonus to attack and damage rolls made with this magic weapon.', 'It takes a week and a dragon tooth.'] };
    disk.replies[again.id] = fence({ item: [sword] });
    await checkBuildReplies(SOURCE.file, io);

    const brew = JSON.parse(disk.created[SOURCE.file]) as Record<string, Obj[]>;
    expect(brew.item).toEqual([{ ...sword, source: 'TestBook' }]);
    expect(brew.magicvariant).toMatchObject([{ name: 'Reed Coat', inherits: { source: 'TestBook', rarity: 'uncommon' } }]);
    const text = JSON.stringify(brew.bookData);
    expect(text).toContain('"tag":"item","name":"Mire Brand","source":"TestBook"');
    expect(text).toContain('"tag":"item","name":"Reed Coat","source":"TestBook"');
    expect(text).toContain('{@item mire brand|TestBook}');
    expect(text).toContain('A rat lives here too');
    // Only the record whose first name failed is told: the retry left that name out.
    expect(disk.state.build!.failed.map((f) => f.name)).toEqual(['Broken Brand']);
  });

  it('says so when a magic item the book shows has no record of its name', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: '# Treasures\n\nThings.\n\n## Fen Key\n\n*Wondrous item, rare*\n\nIt opens any lock.', source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (h === 'Fen Key' ? 'item' : 'book') });
    await checkBuildReplies(SOURCE.file, io);
    answer(disk, { itemsOf: () => ['Key of the Fen'] });
    await checkBuildReplies(SOURCE.file, io);
    expect(disk.state.build!.landedAt).toBeTruthy();
    expect(disk.state.build!.failed).toEqual([{ section: 's001', name: 'Fen Key', reason: expect.stringContaining('no record made has it') }]);
  });

  it('checking the last sort reply writes the convert calls', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    expect(disk.state.build?.stage).toBe('sort');
    expect(kinds(disk, 'build-convert')).toEqual([]);

    answer(disk, { typeOf: (h) => (h === 'Ember Rods' ? 'book' : 'item') });
    expect(await checkBuildReplies(SOURCE.file, io)).toMatchObject({ checked: 1, failed: 0 });

    expect(disk.state.build?.stage).toBe('convert');
    const byType = Object.fromEntries(
      kinds(disk, 'build-convert').map((c) => [disk.state.build!.calls[c.id].type, disk.state.build!.calls[c.id].sections.length]),
    );
    // The chapter's own text is the converter's book text: only the items are asked.
    expect(byType).toEqual({ item: 2 });
    expect(disk.guidesRead).toEqual(['item-conversion.md', 'magicvariant-conversion.md']);
  });

  it('a sort reply that leaves a section out is asked again for that section', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    const [sort] = kinds(disk, 'build-sort');
    disk.replies[sort.id] = fence({ sections: { s000: 'book', s001: 'item' } });
    expect(await checkBuildReplies(SOURCE.file, io)).toMatchObject({ checked: 1, failed: 1 });

    // What came back is kept; the one left out is asked alone, with the reason.
    expect(disk.state.build?.types).toEqual({ s000: 'book', s001: 'item' });
    expect(disk.state.build?.stage).toBe('sort');
    const again = Object.values(disk.state.build!.calls).filter((c) => c.status === 'sent');
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ kind: 'build-sort', sections: ['s002'], attempts: 2 });
    expect(again[0].id).not.toBe(sort.id);
    expect(disk.prompts[again[0].id]).toContain('no type in the reply');

    answer(disk, { typeOf: () => 'item' });
    await checkBuildReplies(SOURCE.file, io);
    expect(disk.state.build?.types.s002).toBe('item');
    expect(disk.state.build?.stage).toBe('convert');
  });

  it('resumes at the stored stage', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    await startOne(disk, io);
    answer(disk, { itemsOf: (h) => [h] }); // a reply is waiting, unchecked
    const saves = disk.saves;
    const calls = structuredClone(disk.calls);
    const state = structuredClone(disk.state);

    expect(await advanceBuild(SOURCE.file, io)).toEqual({ stage: 'convert', did: [] });
    expect(await advanceBuild(SOURCE.file, io)).toEqual({ stage: 'convert', did: [] });
    expect(disk.saves).toBe(saves);
    expect(disk.calls).toEqual(calls);
    expect(disk.state).toEqual(state);
    expect(disk.created).toEqual({});
  });

  it('lands one copy of a duplicate name', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    // Two requests came back with the same item before either was checked together
    // (a pre-check dedupe can miss this); landing keeps the first in document order.
    const base = { kind: 'build-convert', type: 'item', status: 'checked', attempts: 1 } as const;
    disk.state.build = {
      ...disk.state.build!,
      stage: 'convert',
      types: { s000: 'book', s001: 'item', s002: 'item' },
      calls: {
        'build-convert-b': { ...base, id: 'build-convert-b', sections: ['s002'] },
        'build-convert-a': { ...base, id: 'build-convert-a', sections: ['s001'] },
      },
    };
    disk.results['build-convert-a'] = { records: { item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'rare' }] }, failed: [] };
    disk.results['build-convert-b'] = {
      records: { item: [{ name: 'ember rod', source: 'TestBook', rarity: 'uncommon' }, { name: 'Cinder Staff', source: 'TestBook' }] },
      failed: [],
    };

    await advanceBuild(SOURCE.file, io);

    const brew = JSON.parse(disk.created[SOURCE.file]) as { item: Obj[] };
    expect(brew.item.map((i) => i.name)).toEqual(['Ember Rod', 'Cinder Staff']);
    expect(brew.item[0].rarity).toBe('rare');
    expect(disk.state.build?.failed).toEqual([
      { section: 's002', name: 'ember rod', reason: 'duplicate of an earlier record' },
    ]);
    expect(disk.state.build?.landedAt).toBeTruthy();
  });

  it("lands names copied from headings set in capitals as the converter writes them, and the mentions of them", async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    const base = { kind: 'build-convert', status: 'checked', attempts: 1 } as const;
    disk.state.build = {
      ...disk.state.build!,
      stage: 'convert',
      types: { s000: 'book', s001: 'item', s002: 'table' },
      calls: {
        'build-convert-a': { ...base, type: 'item', id: 'build-convert-a', sections: ['s001'] },
        'build-convert-b': { ...base, type: 'table', id: 'build-convert-b', sections: ['s002'] },
      },
    };
    disk.results['build-convert-a'] = {
      records: {
        item: [
          { name: '2 BAFFLED CANDLE', source: 'TestBook', rarity: 'uncommon' },
          { name: '11 CRT TV & CHICKEN TIMER', source: 'TestBook', rarity: 'common' },
        ],
      },
      failed: [],
    };
    disk.results['build-convert-b'] = {
      records: { table: [{ name: 'Curios', source: 'TestBook', colLabels: ['d2', 'Item'], rows: [['1', '{@item 2 BAFFLED CANDLE|TestBook}']] }] },
      failed: [],
    };

    await advanceBuild(SOURCE.file, io);

    const brew = JSON.parse(disk.created[SOURCE.file]) as { item: Obj[]; table: { rows: string[][] }[] };
    expect(brew.item.map((i) => i.name)).toEqual(['Baffled Candle', 'CRT TV & Chicken Timer']);
    expect(brew.table[0].rows[0][1]).toBe('{@item Baffled Candle|TestBook}');
  });

  it('credits the converters Settings names', async () => {
    const { disk, io } = fakeIo();
    io.convertedBy = async () => ['Ana Reyes'];
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    const base = { kind: 'build-convert', type: 'item', status: 'checked', attempts: 1 } as const;
    disk.state.build = {
      ...disk.state.build!,
      stage: 'convert',
      types: { s000: 'book', s001: 'item', s002: 'item' },
      calls: { 'build-convert-a': { ...base, id: 'build-convert-a', sections: ['s001'] } },
    };
    disk.results['build-convert-a'] = { records: { item: [{ name: 'Ember Rod', source: 'TestBook' }] }, failed: [] };

    await advanceBuild(SOURCE.file, io);

    const brew = JSON.parse(disk.created[SOURCE.file]) as { _meta: { sources: Obj[] } };
    expect(brew._meta.sources[0].convertedBy).toEqual(['Ana Reyes']);
  });

  it('lands the names the answers give their own type codes, the first name of each', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    const base = { kind: 'build-convert', type: 'optionalfeature', status: 'sent', attempts: 1 } as const;
    disk.state.build = {
      ...disk.state.build!,
      stage: 'convert',
      types: { s000: 'skip', s001: 'optionalfeature', s002: 'optionalfeature' },
      calls: {
        'build-convert-a': { ...base, id: 'build-convert-a', sections: ['s001'] },
        'build-convert-b': { ...base, id: 'build-convert-b', sections: ['s002'] },
      },
    };
    const option = (name: string, type: string): Obj => ({ name, featureType: [type], entries: ['A gift.'] });
    disk.replies['build-convert-a'] = fence({
      _meta: { sources: [{ json: 'Wrong' }], optionalFeatureTypes: { TG: 'Tide Gift' } },
      optionalfeature: [option('Ember Rod', 'TG')],
    });
    disk.replies['build-convert-b'] = fence({
      _meta: { edition: 'wrong', optionalFeatureTypes: { TG: 'Gift of Tides', DL: 'Deep Lore' }, featCategories: 'none' },
      optionalfeature: [option('Cinder Staff', 'DL')],
    });

    await checkBuildReplies(SOURCE.file, io);

    const { _meta } = JSON.parse(disk.created[SOURCE.file]) as { _meta: Obj };
    expect(_meta.optionalFeatureTypes).toEqual({ TG: 'Tide Gift', DL: 'Deep Lore' });
    expect(_meta).not.toHaveProperty('featCategories');
    expect((_meta.sources as Obj[]).map((x) => x.json)).toEqual([SOURCE.json]);
    expect(_meta.edition).not.toBe('wrong');
  });

  it('joins a subclass a size limit split across two requests', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    // Each request came back with its part of one subclass.
    const base = { kind: 'build-convert', type: 'subclass', status: 'checked', attempts: 1 } as const;
    disk.state.build = {
      ...disk.state.build!,
      stage: 'convert',
      types: { s000: 'book', s001: 'subclass', s002: 'subclass' },
      calls: {
        'build-convert-a': { ...base, id: 'build-convert-a', sections: ['s001'] },
        'build-convert-b': { ...base, id: 'build-convert-b', sections: ['s002'] },
      },
    };
    const part = (feature: string) => ({
      subclass: [{ name: 'Path of Ash', shortName: 'Ash', className: 'Barbarian', classSource: 'PHB', subclassFeatures: [`${feature}|Barbarian|PHB|Ash|TestBook|3`] }],
    });
    disk.results['build-convert-a'] = { records: part('Ember Rage'), failed: [] };
    disk.results['build-convert-b'] = { records: part('Cinder Step'), failed: [] };

    await advanceBuild(SOURCE.file, io);

    const brew = JSON.parse(disk.created[SOURCE.file]) as { subclass: Obj[] };
    expect(brew.subclass).toHaveLength(1);
    expect(brew.subclass[0].subclassFeatures).toEqual(['Ember Rage|Barbarian|PHB|Ash|TestBook|3', 'Cinder Step|Barbarian|PHB|Ash|TestBook|3']);
    expect(disk.state.build?.failed).toEqual([]);
  });

  it('a name another request already converted is kept once, and not listed as a failure', async () => {
    const { disk, io } = fakeIo();
    // A call size of 1 token: every section is its own request.
    await startBuild({ markdown: ITEMS, source: SOURCE, callTokens: 1 }, io);
    answer(disk, { typeOf: () => 'item' });
    await checkBuildReplies(SOURCE.file, io);
    const itemsOf = (h: string) => ['Ember Rod', ...(h === 'Cinder Staff' ? [h] : [])];
    answer(disk, { itemsOf });
    await checkBuildReplies(SOURCE.file, io); // the first copy is kept; the others are asked again
    answer(disk, { itemsOf });
    await checkBuildReplies(SOURCE.file, io); // the asked-again copies are dropped quietly

    const brew = JSON.parse(disk.created[SOURCE.file]) as { item: Obj[] };
    expect(brew.item.map((i) => i.name)).toEqual(['Ember Rod', 'Cinder Staff']);
    expect(disk.state.build?.failed).toEqual([]);
  });

  it('lands the good records when a call failed twice', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    await startOne(disk, io);
    answer(disk, { itemsOf: () => ['Ember Rod', 'Broken'] });
    const first = await checkBuildReplies(SOURCE.file, io);
    expect(first).toMatchObject({ checked: 1, failed: 1 });

    // Asked again for the section that failed, with the reason; the first answer's good record is kept.
    const sent = Object.values(disk.state.build!.calls).filter((c) => c.status === 'sent');
    expect(sent).toHaveLength(1);
    expect(sent[0].attempts).toBe(2);
    expect(disk.prompts[sent[0].id]).toContain('name: not allowed');
    expect(disk.created).toEqual({});

    // The second answer repeats the good record (dropped, it is kept already) and the bad one again.
    answer(disk, { itemsOf: () => ['Ember Rod', 'Broken'] });
    const second = await checkBuildReplies(SOURCE.file, io);
    expect(second).toMatchObject({ checked: 1, failed: 1 });

    const brew = JSON.parse(disk.created[SOURCE.file]) as { _meta: { sources: Obj[] }; item: Obj[] };
    expect(brew.item.map((i) => i.name)).toEqual(['Ember Rod']);
    expect(brew._meta.sources).toEqual([expect.objectContaining({ json: 'TestBook', full: 'Test Book' })]);
    expect(brew._meta.sources[0]).not.toHaveProperty('convertedBy');
    expect(disk.state.build?.failed).toEqual([
      { section: 's000', name: 'Broken', reason: expect.stringContaining('name: not allowed') },
    ]);
    expect(disk.state.build?.landedAt).toBeTruthy();
    expect(disk.state.build?.stage).not.toBe('convert');
  });

  it('lists a failed record under the section it came from, not the request\'s first', async () => {
    const { disk, io } = fakeIo();
    const book = ['# Wands', '', 'A shelf of wands.', '', '## Ember Wand', '', 'It glows.', '', '## Broken Wand', '', 'Its tip is cracked.'].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    answer(disk, { typeOf: () => 'item' });
    await checkBuildReplies(SOURCE.file, io);
    answer(disk, { itemsOf: (h) => [h === 'Wands' ? 'Shelf' : h] });
    await checkBuildReplies(SOURCE.file, io);
    answer(disk, { itemsOf: (h) => [h === 'Wands' ? 'Shelf' : h] });
    await checkBuildReplies(SOURCE.file, io);

    expect(disk.state.build?.failed.map((f) => [f.section, f.name])).toEqual([['s002', 'Broken Wand']]);
    const brew = JSON.parse(disk.created[SOURCE.file]) as { item: Obj[] };
    expect(brew.item.map((i) => i.name)).toEqual(['Shelf', 'Ember Wand']);
  });

  it('a record another section heads, read off the PDF page they share, is left to that section and asks nothing again', async () => {
    const { disk, io } = fakeIo();
    const book = ['# Wands', '', 'A shelf of wands.', '', '## Ember Wand', '', 'It glows.', '', '## Frost Wand', '', 'It chills.'].join('\n');
    await startBuild({ markdown: book, source: SOURCE, callTokens: 1 }, io);
    answer(disk, { typeOf: () => 'item' });
    await checkBuildReplies(SOURCE.file, io);
    // The Frost Wand's request also converts the Ember Wand, printed at the top of its page.
    answer(disk, { itemsOf: (h) => (h === 'Wands' ? ['Shelf'] : h === 'Frost Wand' ? ['Ember Wand', 'Frost Wand'] : [h]) });
    await checkBuildReplies(SOURCE.file, io);

    expect(Object.values(disk.state.build!.calls).filter((c) => c.status === 'sent')).toEqual([]);
    expect(disk.state.build?.failed).toEqual([]);
    const brew = JSON.parse(disk.created[SOURCE.file]) as { item: Obj[] };
    expect(brew.item.map((i) => i.name)).toEqual(['Shelf', 'Ember Wand', 'Frost Wand']);
  });

  it("asks a failed record's own section again, and lists it when the retry doesn't bring it back", async () => {
    const { disk, io } = fakeIo();
    // The Humans' text names the Broken Folk, whose record fails the schema.
    const book = ['# Folk', '', 'Who lives here.', '', '## Humans', '', 'Humans trade with the Broken Folk.', '', '## Broken Folk', '', 'They live under the waves.'].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    answer(disk, { typeOf: () => 'item' });
    await checkBuildReplies(SOURCE.file, io);
    answer(disk, { itemsOf: (h) => (h === 'Folk' ? [] : [h]) });
    await checkBuildReplies(SOURCE.file, io);
    const retry = Object.values(disk.state.build!.calls).find((c) => c.status === 'sent')!;
    expect(retry.sections).toEqual(['s002']);

    answer(disk, { itemsOf: () => ['Folk Charm'] });
    await checkBuildReplies(SOURCE.file, io);
    expect(disk.state.build?.failed).toEqual([
      { section: 's002', name: 'Broken Folk', reason: expect.stringMatching(/^asked again, but the answer left it out/) },
    ]);
  });

  const FEATS = [
    '# Feats', '', 'New feats for a harsh land.', '',
    '## Ash Walker', '', 'You ignore difficult terrain made of ash, and you have advantage on saves against extreme heat.', '',
    '## Salt Tongue', '', 'You learn two languages, and you gain proficiency in Deception while you speak either one.', '',
    '## Tide Caller', '', 'You can cast fog cloud once without a spell slot, and you do so again after a long rest.',
  ].join('\n');
  const feat = (name: string) => ({ name, entries: [`About the ${name}.`] });

  it('a section the answer leaves out is asked again once, alone, and then listed', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: FEATS, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (h === 'Feats' ? 'book' : 'feat') });
    await checkBuildReplies(SOURCE.file, io);
    const [ask] = kinds(disk, 'build-convert');
    disk.replies[ask.id] = fence({ feat: [feat('Ash Walker'), feat('Tide Caller')] });
    expect(await checkBuildReplies(SOURCE.file, io)).toMatchObject({ checked: 1, failed: 1 });

    const again = Object.values(disk.state.build!.calls).find((c) => c.status === 'sent')!;
    expect(again).toMatchObject({ sections: ['s002'], attempts: 2 });
    expect(disk.prompts[again.id]).toContain('Fix this from the last attempt: the answer has no record of this section');

    // Left out again: the rest lands, and the summary says what isn't there.
    disk.replies[again.id] = fence({ feat: [feat('Ash Walker')] });
    await checkBuildReplies(SOURCE.file, io);
    expect((JSON.parse(disk.created[SOURCE.file]) as { feat: Obj[] }).feat.map((f) => f.name)).toEqual(['Ash Walker', 'Tide Caller']);
    expect(disk.state.build!.failed).toEqual([{ section: 's002', reason: 'the answer has no record of this section' }]);
  });

  it('two tables of one name both land: the second is asked for a name of its own', async () => {
    const { disk, io } = fakeIo();
    const table = (who: string) => ['## Random Encounters', '', '| d4 | Encounter |', '|---|---|', `| 1 | A pack of hungry ${who} wolves on the road |`, `| 2 | Three tired ${who} bandits asking for bread |`];
    const book = ['# The Coast', '', 'Sand and wind.', '', ...table('coastal'), '', '# The Hills', '', 'Grey thorn.', '', ...table('highland')].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (h === 'Random Encounters' ? 'table' : 'book') });
    await checkBuildReplies(SOURCE.file, io);
    const record = (name: string, who: string) => ({
      name, colLabels: ['d4', 'Encounter'], rows: [['1', `A pack of hungry ${who} wolves on the road`], ['2', `Three tired ${who} bandits asking for bread`]],
    });
    const [ask] = kinds(disk, 'build-convert');
    disk.replies[ask.id] = fence({ table: [record('Random Encounters', 'coastal'), record('Random Encounters', 'highland')] });
    await checkBuildReplies(SOURCE.file, io);

    // Only the hills' table is asked again: the coast's has its record.
    const again = Object.values(disk.state.build!.calls).filter((c) => c.status === 'sent');
    expect(again.map((c) => c.sections)).toEqual([['s003']]);
    expect(disk.prompts[again[0].id]).toContain('needs a name of its own');
    disk.replies[again[0].id] = fence({ table: [record('Random Encounters in the Hills', 'highland')] });
    await checkBuildReplies(SOURCE.file, io);
    const { table: landed } = JSON.parse(disk.created[SOURCE.file]) as { table: Obj[] };
    expect(landed.map((t) => t.name)).toEqual(['Random Encounters', 'Random Encounters in the Hills']);
    expect(disk.state.build!.failed).toEqual([]);
  });

  it('two text chapters land as one book and one bookData, with no request for them', async () => {
    const { disk, io } = fakeIo();
    const book = [
      '# The Ember Coast',
      '',
      'Black sand runs for miles under a sky the colour of old iron.',
      '',
      '# The Ash Hills',
      '',
      'Grey slopes climb toward a ridge where nothing grows but thorn.',
    ].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    answer(disk, { typeOf: () => 'book' });
    await checkBuildReplies(SOURCE.file, io);

    expect(kinds(disk, 'build-convert')).toEqual([]);
    const brew = JSON.parse(disk.created[SOURCE.file]) as { book: Obj[]; bookData: { data: Obj[] }[] };
    const chapters = ['The Ember Coast', 'The Ash Hills'];
    expect(brew.book).toHaveLength(1);
    expect(brew.book[0]).toMatchObject({ id: 'TestBook', source: 'TestBook', name: 'Test Book' });
    expect((brew.book[0].contents as Obj[]).map((c) => c.name)).toEqual(chapters);
    expect(brew.bookData).toHaveLength(1);
    expect(brew.bookData[0].data.map((s) => s.name)).toEqual(chapters);
    expect(JSON.stringify(brew.bookData[0].data)).toMatch(/Black sand runs.*Grey slopes climb/);
  });

  it("a section the converter held only in part is asked, and the reply replaces the converter's copy", async () => {
    const { disk, io } = fakeIo();
    const book = [
      '# The Ember Coast',
      '',
      'Black sand runs for miles under a sky the colour of old iron.',
      '',
      '## Wrecks',
      '',
      'Three hulls lie on their sides above the tide line, their ribs bleached white by the salt wind.',
    ].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    // The converter kept only a scrap of the subsection, as with a roll table it misread.
    const wrecks = (disk.source!.converted!.book![0].entries as Obj[]).find((e) => e.name === 'Wrecks')!;
    wrecks.entries = ['Three hulls.'];
    answer(disk, { typeOf: () => 'book' });
    await checkBuildReplies(SOURCE.file, io);

    const [call] = kinds(disk, 'build-convert');
    expect(disk.prompts[call.id]).toMatch(/=== SECTION s\d{3}: Wrecks ===/);
    disk.replies[call.id] = fence({
      bookData: [
        {
          id: 'TestBook',
          source: 'TestBook',
          data: [{ type: 'entries', name: 'Wrecks', entries: ['Three hulls lie on their sides above the tide line, their ribs bleached white by the salt wind.'] }],
        },
      ],
    });
    await checkBuildReplies(SOURCE.file, io);

    const text = JSON.stringify((JSON.parse(disk.created[SOURCE.file]) as { bookData: unknown }).bookData);
    expect(text.match(/"name":"Wrecks"/g)).toHaveLength(1);
    expect(text).not.toContain('Three hulls.');
    expect(text).toContain('Black sand runs');
  });

  it("a chapter's title page asked by itself takes nothing from the text under the same heading, and stands in its own chapter", async () => {
    const { disk, io } = fakeIo();
    const says = (what: string) => `${what} runs along the causeway for a day and a night, and those who keep to it reach the ferry with dry boots.`;
    // Each part opens on a page of its own: its title and a line, then the title again over the text.
    const part = (title: string, line: string, ...text: string[]) => [`## ${title}`, '', `##### ${line}`, '', `## ${title}`, '', ...text.flatMap((t) => [t, ''])];
    const book = [
      '# Marsh Guide', '', says('The old road'), '',
      ...part('The Marsh', 'Customs of the reed folk', says('The eel path'), '### Hidden Paths', says('The oak track')),
      '# The Hills', '', says('The goat trail'), '',
      ...part('The Tower', 'Lore of the bell keepers', says('The bell stair')),
    ].join('\n');
    await startBuild({ markdown: book, source: SOURCE }, io);
    answer(disk, { typeOf: () => 'book' });
    await checkBuildReplies(SOURCE.file, io);
    // Only the two title pages: the converter has the rest.
    const [call, ...more] = kinds(disk, 'build-convert');
    expect(more).toEqual([]);
    expect(disk.state.build!.calls[call.id].sections).toHaveLength(2);
    const page = (name: string, line: string) => ({ type: 'entries', name, entries: [{ type: 'entries', name: line, entries: [] }] });
    disk.replies[call.id] = fence({
      bookData: [{ id: 'TestBook', source: 'TestBook', data: [page('The Marsh', 'Customs of the reed folk'), page('The Tower', 'Lore of the bell keepers')] }],
    });
    await checkBuildReplies(SOURCE.file, io);

    const [{ data }] = (JSON.parse(disk.created[SOURCE.file]) as { bookData: { data: Obj[] }[] }).bookData;
    const text = JSON.stringify(data);
    for (const t of ['The eel path', 'Hidden Paths', 'The oak track', 'The bell stair']) expect(text).toContain(t);
    expect(data.map((s) => s.name)).toEqual(['Marsh Guide', 'The Marsh', 'The Hills', 'The Tower']);
  });

  it('book text from several requests joins the one bookData, in document order', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    const book = ['# Coast', '', 'Black sand for miles.', '', '# Hills', '', 'Grey slopes and thorn.', '', '# Ridge', '', 'Nothing grows.'].join('\n');
    // A call size of 1 token: every section is its own request.
    await startBuild({ markdown: book, source: SOURCE, callTokens: 1 }, io);
    answer(disk, { typeOf: () => 'book' });
    await checkBuildReplies(SOURCE.file, io);
    // Each reply has the book's head and its text, under the book's one id.
    for (const call of kinds(disk, 'build-convert').reverse()) {
      const heading = /^=== SECTION s\d{3}: (.*) ===$/m.exec(disk.prompts[call.id])![1];
      disk.replies[call.id] = fence({
        book: [{ name: 'Test Book', id: 'TestBook', source: 'TestBook', contents: [{ name: heading }] }],
        bookData: [{ id: 'TestBook', source: 'TestBook', data: [{ type: 'section', name: heading, entries: [`About the ${heading}.`] }] }],
      });
    }
    await checkBuildReplies(SOURCE.file, io);

    expect(disk.state.build?.failed).toEqual([]);
    const brew = JSON.parse(disk.created[SOURCE.file]) as { book: Obj[]; bookData: { data: Obj[] }[] };
    expect(brew.book).toHaveLength(1);
    expect((brew.book[0].contents as Obj[]).map((c) => c.name)).toEqual(['Coast', 'Hills', 'Ridge']);
    expect(brew.bookData).toHaveLength(1);
    expect(brew.bookData[0].data.map((s) => s.name)).toEqual(['Coast', 'Hills', 'Ridge']);
  });

  it('a failed save of the checked converter records loses nothing: the next advance covers them', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: SPELLS, source: SOURCE }, io);
    answer(disk, { typeOf: (h) => (['Ashen Veil', 'Spark', 'Frost Nail'].includes(h) ? 'spell' : 'book') });
    disk.failNext.saveSource = new Error('disk full');
    await expect(checkBuildReplies(SOURCE.file, io)).rejects.toThrow('disk full');
    expect(disk.source?.converted?.rejected).toBeUndefined();
    expect(disk.state.build?.handled).toBeUndefined();

    await advanceBuild(SOURCE.file, io);
    const asked = kinds(disk, 'build-convert').flatMap((c) => disk.state.build!.calls[c.id].sections);
    const covered = new Set([...asked, ...(disk.state.build?.handled ?? [])]);
    for (const id of ['s001', 's002', 's003']) expect(covered.has(id)).toBe(true);
    expect(disk.source?.converted?.spell).toHaveLength(3);
  });

  it('a stop between writing the brew and saving the state is finished by the next advance', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
    const { disk, io } = fakeIo({ noBook: true });
    await startOne(disk, io);
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    disk.failNext.savePlan = (state) => (state.build?.landedAt ? new Error('stopped') : undefined);
    await expect(checkBuildReplies(SOURCE.file, io)).rejects.toThrow('stopped');
    expect(Object.keys(disk.created)).toEqual([SOURCE.file]);
    expect(disk.state.build?.landedAt).toBeUndefined();

    // Later, the time has moved on; the brew must still be taken as the same one.
    vi.setSystemTime(new Date('2026-12-16T10:05:00Z'));
    const out = await advanceBuild(SOURCE.file, io);
    expect(disk.state.build?.landedAt).toBeTruthy();
    expect(out.stage).not.toBe('land');
    expect(Object.keys(disk.created)).toEqual([SOURCE.file]);
  });

  it('the save stage writes into the file once, however often it is advanced', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    intakeRun.applyToFile.mockClear();
    intakeRun.previewApplyToFile.mockResolvedValue({ plan: { changed: true, marked: 0 }, expected: '', schema: false } as never);
    try {
      await startOne(disk, io);
      answer(disk, { itemsOf: () => ['Ember Rod'] });
      await checkBuildReplies(SOURCE.file, io);
      expect(disk.state.build?.stage).toBe('save');
      await advanceBuild(SOURCE.file, io);
      await advanceBuild(SOURCE.file, io);
      expect(intakeRun.applyToFile).toHaveBeenCalledTimes(1);
      expect(disk.state.build?.appliedAt).toBeTruthy();
    } finally {
      intakeRun.previewApplyToFile.mockResolvedValue({ plan: { changed: false, marked: 0 }, expected: '', schema: false } as never);
    }
  });

  it('an asked-again request that comes back empty is no failure when its records were kept', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE, callTokens: 1 }, io);
    answer(disk, { typeOf: () => 'item' });
    await checkBuildReplies(SOURCE.file, io);
    answer(disk, { itemsOf: (h) => ['Ember Rod', ...(h === 'Cinder Staff' ? [h] : [])] });
    await checkBuildReplies(SOURCE.file, io);
    answer(disk, { itemsOf: () => [] }); // the asked-again requests say nothing new
    await checkBuildReplies(SOURCE.file, io);

    expect(disk.state.build?.failed).toEqual([]);
    expect((JSON.parse(disk.created[SOURCE.file]) as { item: Obj[] }).item).toHaveLength(2);
  });

  it('sorts requests by section number, not by text', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE }, io);
    answer(disk, { typeOf: () => 'item' });
    await checkBuildReplies(SOURCE.file, io);
    // Two checked requests whose ids sort the wrong way as text.
    const base = { kind: 'build-convert', type: 'item', status: 'checked', attempts: 1 } as const;
    disk.state.build = {
      ...disk.state.build!,
      calls: {
        a: { ...base, id: 'a', sections: ['s1000'] },
        b: { ...base, id: 'b', sections: ['s999'] },
      },
    };
    disk.results.a = { records: { item: [{ name: 'Late', source: 'TestBook' }] }, failed: [] };
    disk.results.b = { records: { item: [{ name: 'Early', source: 'TestBook' }] }, failed: [] };
    await advanceBuild(SOURCE.file, io);
    expect((JSON.parse(disk.created[SOURCE.file]) as { item: Obj[] }).item.map((i) => i.name)).toEqual(['Early', 'Late']);
  });

  it('the Foundry stage plans the intake on the landed file', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    intakeRun.planIntakeRun.mockClear();
    await startOne(disk, io);
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    await checkBuildReplies(SOURCE.file, io);

    expect(Object.keys(disk.created)).toEqual([SOURCE.file]);
    expect(intakeRun.planIntakeRun).toHaveBeenCalledTimes(1);
    expect(intakeRun.planIntakeRun).toHaveBeenCalledWith(SOURCE.file, expect.objectContaining({ io }));
    // Nothing waits on a model, and this io has no way to save the Foundry version, so it waits at "save".
    expect(disk.state.build?.stage).toBe('save');
  });

  it('the save stage saves the Foundry version once, however often it is advanced', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    const saveSnapshot = vi.fn(async () => undefined);
    io.saveSnapshot = saveSnapshot;
    await startOne(disk, io);
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    await checkBuildReplies(SOURCE.file, io);
    expect(disk.state.build?.stage).toBe('done');
    expect(disk.state.build?.savedAt).toBeTruthy();

    const again = await advanceBuild(SOURCE.file, io);
    expect(again.stage).toBe('done');
    expect(saveSnapshot).toHaveBeenCalledTimes(1);
    expect(saveSnapshot).toHaveBeenCalledWith(SOURCE.file);

    // A run stopped before it recorded "done": saved, but still at the save step.
    disk.state.build = { ...disk.state.build!, stage: 'save' };
    await advanceBuild(SOURCE.file, io);
    expect(saveSnapshot).toHaveBeenCalledTimes(1);
    expect(disk.state.build?.stage).toBe('done');
  });

  it('a brew that lost most of a long text waits at save until the loss is accepted', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    io.saveSnapshot = async () => undefined;
    // Lore the reply leaves out: far more than the record it gives back.
    const lore = Array.from({ length: 30 }, (_, i) => `Chronicle ${i} tells how the embers of the deep were carried north by pilgrims.`);
    await startOne(disk, io, ['# Rod of Embers', '', 'A wand that glows.', '', ...lore].join('\n'));
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    await checkBuildReplies(SOURCE.file, io);

    expect(disk.state.build?.savedAt).toBeTruthy();
    expect(disk.state.build?.stage).toBe('save');
    expect(disk.state.build?.coverage?.markdown.passages[0]).toMatchObject({ first: expect.stringMatching(/^Rod of Embers A wand/) });

    await acceptLoss(SOURCE.file, io);
    expect(disk.state.build?.stage).toBe('done');
  });

  it('save again writes the Foundry version again, after the run is done', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    const saveSnapshot = vi.fn(async () => undefined);
    io.saveSnapshot = saveSnapshot;
    await expect(saveAgain(SOURCE.file, io)).rejects.toThrow(/no build/);
    await startOne(disk, io);
    await expect(saveAgain(SOURCE.file, io)).rejects.toThrow(/not at its save step/);
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    await checkBuildReplies(SOURCE.file, io);

    await saveAgain(SOURCE.file, io);
    expect(saveSnapshot).toHaveBeenCalledTimes(2);
    expect(disk.state.build?.stage).toBe('done');
  });

  it('save again keeps what the run recorded while the snapshot was being written', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    await startOne(disk, io);
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    io.saveSnapshot = async () => undefined;
    await checkBuildReplies(SOURCE.file, io);
    io.saveSnapshot = async () => {
      disk.state.build = { ...disk.state.build!, failed: [{ section: 's001', reason: 'recorded meanwhile' }] };
    };
    await saveAgain(SOURCE.file, io);
    expect(disk.state.build?.failed.map((f) => f.reason)).toEqual(['recorded meanwhile']);
    expect(disk.state.build?.savedAt).toBeTruthy();
  });

  it('a Foundry request made after the run is done sends it back to that stage, and its check saves again', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    const saveSnapshot = vi.fn(async () => undefined);
    io.saveSnapshot = saveSnapshot;
    held.checkIntake = intakeChecker(disk);
    await startOne(disk, io);
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    await checkBuild(SOURCE.file, {}, io);
    expect(disk.state.build?.stage).toBe('done');
    expect(saveSnapshot).toHaveBeenCalledTimes(1);

    // Send to Foundry asks about a record of the built brew again.
    askFoundry(disk, 'item-2', 'Ember Rod');
    await advanceBuild(SOURCE.file, io);
    expect(disk.state.build?.stage).toBe('foundry');
    expect(disk.state.build?.appliedAt).toBeUndefined();
    expect(disk.state.build?.savedAt).toBeUndefined();

    disk.replies['item-2'] = fence({ records: [] });
    await checkBuild(SOURCE.file, {}, io);
    expect(disk.state.calls['item-2'].repliedAt).toBe('t1');
    expect(disk.state.build?.stage).toBe('done');
    expect(saveSnapshot).toHaveBeenCalledTimes(2);
  });

  it('with an agent, the save stage reads the documents again first, and what is wrong goes back to the Foundry stage', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    io.saveSnapshot = async () => undefined;
    const prompts: string[] = [];
    let stopReason = 'end_turn';
    io.askAgent = async (prompt) => {
      prompts.push(prompt);
      return { text: 'read', stopReason };
    };
    held.checkIntake = intakeChecker(disk);
    await startOne(disk, io);
    disk.state.build = { ...disk.state.build!, agentRun: 'on' };
    answer(disk, { itemsOf: () => ['Ember Rod'] });

    intakeRun.acceptReady.mockClear();
    intakeRun.secondReadRun.mockImplementationOnce(async (_file: string, steps: { ask: (p: string) => Promise<string> }) => {
      await steps.ask('compare');
      askFoundry(disk, 'item-2', 'Ember Rod');
      return { read: 1, again: 1, wrong: 0, errors: [] };
    });
    intakeRun.askFailedAgain.mockResolvedValueOnce(1);
    await checkBuild(SOURCE.file, {}, io);
    expect(prompts).toEqual(['compare']);
    expect(disk.state.build?.stage).toBe('foundry');
    expect(intakeRun.acceptReady).not.toHaveBeenCalled();

    // The new answer comes in; this time the agent stops short, which doesn't hold the book up.
    disk.replies['item-2'] = fence({ records: [] });
    stopReason = 'refusal';
    intakeRun.secondReadRun.mockImplementationOnce(async (_file: string, steps: { ask: (p: string) => Promise<string> }) => {
      const error = await steps.ask('compare').then(() => '', (e: Error) => e.message);
      return { read: 0, again: 0, wrong: 0, errors: [error] };
    });
    await checkBuild(SOURCE.file, {}, io);
    expect(disk.state.build?.stage).toBe('done');
    // Only what the second read passed is accepted; the rest waits on the Send to Foundry page.
    expect(intakeRun.acceptReady).toHaveBeenCalledWith(SOURCE.file, { io, onlyRead: true });
  });

  it('Stop reaches the second read: nothing is accepted until it is through', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    io.saveSnapshot = async () => undefined;
    let stop = true;
    io.stopped = () => stop;
    io.askAgent = async () => ({ text: 'read', stopReason: 'end_turn' });
    await startOne(disk, io);
    disk.state.build = { ...disk.state.build!, agentRun: 'on' };
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    intakeRun.acceptReady.mockClear();
    // As the real one: no request starts once it is stopped.
    let reads = 0;
    intakeRun.secondReadRun.mockImplementation(async (_file: string, steps: { ask: (p: string) => Promise<string>; stopped?: () => boolean }) => {
      if (steps.stopped?.()) return { read: 0, again: 0, wrong: 0, errors: [] };
      await steps.ask('compare');
      return { read: ++reads, again: 0, wrong: 0, errors: [] };
    });
    await checkBuild(SOURCE.file, {}, io);
    expect([reads, disk.state.build?.stage, disk.state.build?.appliedAt]).toEqual([0, 'save', undefined]);
    expect(intakeRun.acceptReady).not.toHaveBeenCalled();

    stop = false;
    await checkBuild(SOURCE.file, {}, io);
    expect([reads, disk.state.build?.stage]).toEqual([1, 'done']);
    intakeRun.secondReadRun.mockImplementation(async () => ({ read: 0, again: 0, wrong: 0, errors: [] as string[] }));
  });

  it('a request the creator leaves out no longer holds the book: the rest lands, and its sections are listed', async () => {
    const { disk, io } = fakeIo();
    await startBuild({ markdown: ITEMS, source: SOURCE, callTokens: 1 }, io);
    answer(disk, { typeOf: (h) => (h === 'Ember Rods' ? 'book' : 'item') });
    await checkBuildReplies(SOURCE.file, io);
    const calls = kinds(disk, 'build-convert');
    const [rod, staff] = ['s001', 's002'].map((id) => calls.find((c) => disk.state.build!.calls[c.id].sections.includes(id))!);
    disk.replies[rod.id] = fence({ item: [{ name: 'Ember Rod' }] });
    await checkBuild(SOURCE.file, {}, io);
    expect(disk.created).toEqual({});

    await leaveOut(SOURCE.file, staff.id, io);
    expect((JSON.parse(disk.created[SOURCE.file]) as { item: Obj[] }).item.map((i) => i.name)).toEqual(['Ember Rod']);
    expect(disk.state.build!.failed).toEqual([{ section: 's002', reason: 'you left it out' }]);
    await expect(leaveOut(SOURCE.file, staff.id, io)).rejects.toThrow(/isn’t waiting/);
  });

  it("a Foundry request the creator leaves out no longer holds the book, and an answer it was to correct comes back", async () => {
    const { disk, io } = fakeIo({ noBook: true });
    io.saveSnapshot = async () => undefined;
    held.checkIntake = intakeChecker(disk);
    await startOne(disk, io);
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    await checkBuild(SOURCE.file, {}, io);
    askFoundry(disk, 'item-2', 'Ember Rod');
    askFoundry(disk, 'item-3', 'Cinder Staff');
    const [rod, staff] = ['item|ember rod|testbook', 'item|cinder staff|testbook'];
    const second = { verdict: 'wrong' as const, why: 'It rolls 1d6.', at: 't0' };
    disk.state.records[staff] = { ...disk.state.records[staff], redo: 'It rolls 1d6.', first: { call: 'item-1', status: 'proposed', second } };
    await advanceBuild(SOURCE.file, io);
    expect(disk.state.build?.stage).toBe('foundry');

    await leaveOut(SOURCE.file, 'item-2', io);
    // Without an answer, so Send to Foundry offers it again.
    expect(disk.state.records[rod]).toMatchObject({ status: 'queued', hash: '' });
    expect(disk.state.build?.stage).toBe('foundry');

    expect((await leaveOut(SOURCE.file, 'item-3', io)).stage).toBe('done');
    expect(disk.state.records[staff]).toMatchObject({ status: 'proposed', call: 'item-1', second });
    expect(disk.state.records[staff]).not.toHaveProperty('redo');
    await expect(leaveOut(SOURCE.file, 'item-3', io)).rejects.toThrow(/isn’t waiting/);
  });

  it('refuses a source id another homebrew file or an official book has', async () => {
    const { disk, io } = fakeIo();
    io.sourceIds = async () => new Map([['testbook', 'Ana Reyes; Test Book.json']]);
    await expect(startBuild({ markdown: ITEMS, source: SOURCE }, io)).rejects.toThrow(/Ana Reyes; Test Book\.json already uses the short id TestBook.*Try TestBook2\./);
    expect(disk.source).toBeUndefined();
  });

  describe('a run on a file name the homebrew folder refuses', () => {
    /** The app data folder with a folder per run, as intake-service.ts names them. */
    function folders() {
      const at = new Map<string, ReturnType<typeof fakeIo>>();
      const of = (file: string) => {
        const name = file.trim().replace(/\.json$/i, '');
        if (!at.has(name)) at.set(name, fakeIo());
        return at.get(name)!;
      };
      const io = Object.fromEntries(
        Object.keys(fakeIo().io).map((k) => [k, (file: string, ...rest: unknown[]) => (of(file ?? '').io as unknown as Record<string, (...a: unknown[]) => unknown>)[k](file, ...rest)]),
      ) as unknown as BuildIo;
      const own = io.create;
      io.create = async (file, text) => {
        // The save's own rule (homebrew-deploy.ts).
        if (file.includes('..') || !file.endsWith('.json')) throw new Error('Invalid filename');
        await own(file, text);
      };
      io.list = async () => [];
      io.refs = async () => ({ creatures: [], spells: [], items: [], conditions: [] });
      io.validator = async () => () => [];
      io.setAside = async (file) => (at.delete(file.replace(/\.json$/i, '')) ? 'aside' : null);
      io.prompt = async (file, call) => of(file).disk.prompts[call] ?? null;
      io.keepReply = async (file, call, text) => {
        of(file).disk.replies[call] = text;
      };
      return { io, of, at };
    }

    /** As a run from before the name was checked left it: every answer checked, stuck at its last step. */
    async function stuck(file: string) {
      const f = folders();
      await startBuild({ markdown: ITEMS, source: SOURCE }, f.io);
      const { disk } = f.of(SOURCE.file);
      disk.state.build!.source = { ...SOURCE, file };
      f.at.set(file.replace(/\.json$/i, ''), f.of(SOURCE.file));
      if (file.replace(/\.json$/i, '') !== SOURCE.file.replace(/\.json$/i, '')) f.at.delete(SOURCE.file.replace(/\.json$/i, ''));
      answer(disk, { typeOf: (h) => (h === 'Ember Rods' ? 'book' : 'item') });
      await checkBuildReplies(file, f.io);
      answer(disk, { itemsOf: (h) => [h] });
      return f;
    }

    it.each([
      ['Tester; The Beginning... Again.json', /two dots in a row/],
      ['Tester; Test Book', /has to end in \.json/],
    ])('%s: says what is wrong, takes another name, and lands with every answer kept', async (bad, why) => {
      const f = await stuck(bad);
      await expect(checkBuild(bad, {}, f.io)).rejects.toThrow(why);
      expect((await f.io.state(bad)).build?.stage).toBe('land');
      await expect(renameRun(bad, 'Still.. Bad.json', f.io)).rejects.toThrow(/two dots/);

      expect(await renameRun(bad, ' Tester; Test Book.json ', f.io)).toBe(SOURCE.file);
      await checkBuild(SOURCE.file, {}, f.io);
      const { disk } = f.of(SOURCE.file);
      expect(disk.state.build).toMatchObject({ source: { file: SOURCE.file }, landedAt: expect.any(String) });
      expect((JSON.parse(disk.created[SOURCE.file]) as { item: Obj[] }).item.map((i) => i.name)).toEqual(['Ember Rod', 'Cinder Staff']);
      // One run, under the new name.
      expect([...f.at.keys()].filter((k) => f.at.get(k)!.disk.state.build)).toEqual(['Tester; Test Book']);
    });

    it('a run still waiting keeps its requests, and an answer not checked yet', async () => {
      const f = folders();
      await startBuild({ markdown: ITEMS, source: SOURCE }, f.io);
      const [sort] = f.of(SOURCE.file).disk.calls;
      f.of(SOURCE.file).disk.replies[sort.id] = 'the answer';
      await renameRun(SOURCE.file, 'Tester; Other.json', f.io);
      const { disk } = f.of('Tester; Other.json');
      expect(disk.calls.map((c) => c.id)).toEqual([sort.id]);
      expect(disk.prompts[sort.id]).toContain('Ember Rod');
      expect(disk.replies[sort.id]).toBe('the answer');
      expect(disk.source?.markdown).toBe(ITEMS);
    });
  });

  it('a Foundry reply that came in after the run was done is checked by the next check', async () => {
    const { disk, io } = fakeIo({ noBook: true });
    const saveSnapshot = vi.fn(async () => undefined);
    io.saveSnapshot = saveSnapshot;
    held.checkIntake = intakeChecker(disk);
    await startOne(disk, io);
    answer(disk, { itemsOf: () => ['Ember Rod'] });
    await checkBuild(SOURCE.file, {}, io);
    // Asked and answered while nobody checked.
    askFoundry(disk, 'item-2', 'Ember Rod');
    disk.replies['item-2'] = fence({ records: [] });

    const out = await checkBuild(SOURCE.file, {}, io);
    expect(out.intake).toMatchObject({ checked: 1 });
    expect(out.stage).toBe('done');
    expect(saveSnapshot).toHaveBeenCalledTimes(2);
  });
});
