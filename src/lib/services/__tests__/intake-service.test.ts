/** Tests for services/intake-service.ts — the intake files in app data. */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setFs } from '#lib/fs/index.ts';
import { nodeFsAdapter } from '#lib/server/node-fs.ts';
import { configProvider, setConfigProvider, type ConfigProvider } from '#lib/services/config.ts';
import type { BuildState } from '#lib/engine/build/index.ts';
import type { SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import {
  emptyIntakeState,
  emptyOverlay,
  textHash,
  withAccepted,
  type OverlayRecord,
} from '#lib/engine/intake/index.ts';
import {
  intakeDir,
  intakeFolderName,
  intakeOverlayFor,
  keepPrepared,
  loadIntakeFiles,
  loadIntakeSettings,
  loadIntakeOverlay,
  loadIntakeState,
  loadSendLog,
  recordSent,
  saveIntakeState,
  saveCopyOfficial,
  saveTicked,
  setIntakeCallTokens,
  readCallPrompt,
  readReplies,
  readReply,
  saveDecision,
  saveIntakeSettings,
  undoLastDecision,
  writeIntakeCheck,
  writeIntakePlan,
  writeIntakeToFile,
  writeReply,
  changeSavedEdits,
  getEntryUndo,
  getLostDocs,
  getSavedEdits,
  getSentCopies,
  saveEntryUndo,
  saveSentCopies,
  type IntakeCallFile,
} from '../intake-service.ts';

const root = mkdtempSync(join(tmpdir(), 'hbm-intake-'));
let previous: ConfigProvider | null = null;

beforeAll(() => {
  setFs(nodeFsAdapter);
  try {
    previous = configProvider();
  } catch {
    previous = null;
  }
  setConfigProvider({ root: () => root } as unknown as ConfigProvider);
});
afterAll(() => {
  if (previous) setConfigProvider(previous);
});

const AT = '2026-12-14T00:00:00Z';
const rec: OverlayRecord = {
  id: 'spell|ember lash|testbrew',
  key: { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' },
  hash: 'h',
  call: 'spell-0000',
  dnd5e: '6.1.2',
  acceptedAt: '2026-12-14T00:00:00Z',
  why: 'x',
  side: { array: 'foundrySpell', entry: { name: 'Ember Lash', source: 'TestBrew', activities: [] } },
};

describe('intake-service', () => {
  it('keeps a brew\'s files under content/intake/<brew name>', () => {
    expect(intakeFolderName('Test Brew; Book.json')).toBe('Test Brew; Book');
    expect(normalize(intakeDir('Test Brew; Book.json'))).toBe(join(root, 'content', 'intake', 'Test Brew; Book'));
    expect(() => intakeFolderName('..')).toThrow();
  });

  it('writes replies whole and reads them back', async () => {
    await writeReply('B.json', 'spell-0000', 'reply');
    expect(await readReply('B.json', 'spell-0000')).toBe('reply');
    expect(readdirSync(join(intakeDir('B.json'), 'replies')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    let refused = false;
    try {
      await writeReply('B.json', '../x', 'r');
    } catch {
      refused = true;
    }
    expect(refused).toBe(true);
  });

  it('gives an export the accepted results, and refuses a damaged file', async () => {
    expect(await intakeOverlayFor('Damaged.json')).toBeNull();
    await saveDecision('Damaged.json', withAccepted(emptyOverlay(), [rec]), emptyIntakeState());
    expect(Object.keys((await intakeOverlayFor('Damaged.json'))!.records)).toEqual([rec.id]);
    const file = join(intakeDir('Damaged.json'), 'overlay.json');
    const whole = readFileSync(file, 'utf8');
    for (const text of [whole.slice(0, 40), whole.replace('"prop"', '"porp"')]) {
      writeFileSync(file, text);
      await expect(intakeOverlayFor('Damaged.json')).rejects.toThrow(/overlay\.json/);
    }
  });

  it('backs up before each decision and undoes the last one', async () => {
    expect(await intakeOverlayFor('B.json')).toBeNull();
    await saveDecision('B.json', withAccepted(emptyOverlay(), [rec]), emptyIntakeState(), new Date('2026-12-14T01:00:00Z'));
    expect(Object.keys((await intakeOverlayFor('B.json'))!.records)).toEqual([rec.id]);
    await saveDecision('B.json', emptyOverlay(), emptyIntakeState(), new Date('2026-12-14T02:00:00Z'));
    expect(await intakeOverlayFor('B.json')).toBeNull();
    const { restored } = await undoLastDecision('B.json');
    expect(restored).toBe('2026-12-14T02-00-00-000Z');
    expect(Object.keys((await loadIntakeOverlay('B.json')).overlay.records)).toEqual([rec.id]);
    expect(readFileSync(join(intakeDir('B.json'), 'overlay.json'), 'utf8')).toContain('"Ember Lash"');
  });

  it('keeps an entry prepared whose text the app changed, and only one that was', async () => {
    const other = { ...rec, id: 'spell|wax|testbrew', key: { ...rec.key, name: 'Wax' } };
    const old = { ...other, id: 'spell|soot|testbrew', key: { ...rec.key, name: 'Soot' }, hash: 'older' };
    const run = (r: OverlayRecord) => ({ id: r.id, key: r.key, hash: r.hash, status: 'accepted' as const, at: AT });
    const all = [rec, other, old];
    const state = { ...emptyIntakeState(), records: Object.fromEntries(all.map((r) => [r.id, run(r)])) };
    await saveDecision('Moved.json', withAccepted(emptyOverlay(), all), state);
    const backups = readdirSync(join(intakeDir('Moved.json'), 'backups'));

    for (const id of [rec.id, old.id]) await keepPrepared('Moved.json', { id, before: 'h', after: 'new', texts: {} });
    const now = { overlay: (await loadIntakeOverlay('Moved.json')).overlay, state: (await loadIntakeState('Moved.json')).state };
    for (const { records } of [now.overlay, now.state])
      expect(all.map((r) => records[r.id].hash)).toEqual(['new', 'h', 'older']);
    // "Undo last apply" is still about the decision.
    expect(readdirSync(join(intakeDir('Moved.json'), 'backups'))).toEqual(backups);
  });

  it("reads back what the review page needs: a plan's calls, replies, checked results, whether undo can run", async () => {
    const meta: IntakeCallFile = {
      id: 'spell-1111',
      kind: 'spell',
      label: 'spell batch: Ember Lash',
      families: ['spell:spell|ember lash|testbrew'],
      records: [{ id: rec.id, key: rec.key, hash: 'h', reasons: ['gap'], gaps: [] }],
      tokens: 10,
      dnd5e: '6.1.2',
      template: 't',
      createdAt: '2026-12-15T00:00:00Z',
    };
    const state = {
      ...emptyIntakeState(),
      records: { [rec.id]: { key: rec.key, hash: 'h', status: 'sent' as const, call: meta.id, at: 'now' } },
    };
    await writeIntakePlan('C.json', [{ meta, prompt: 'RULES\nAnswer.' }], state);
    const prompt = await readCallPrompt('C.json', meta.id);
    expect(prompt).toContain('RULES\nAnswer.');
    expect(prompt).toContain(`${intakeDir('C.json')}/replies/spell-1111.json`);
    let files = await loadIntakeFiles('C.json');
    expect(files.calls.map((c) => c.id)).toEqual([meta.id]);
    expect(files.replied).toEqual([]);
    expect(files.canUndo).toBe(false);
    expect(files.dir).toBe(intakeDir('C.json'));
    await writeReply('C.json', meta.id, 'reply');
    expect(await readReplies('C.json', [meta.id, 'spell-none'])).toEqual({ [meta.id]: 'reply', 'spell-none': null });
    await writeIntakeCheck(
      'C.json',
      [{ call: meta.id, checkedAt: 'now', errors: [], records: [] }],
      { ...state, calls: { [meta.id]: { id: meta.id, records: [rec.id], sentAt: 'now', repliedAt: 'now' } } },
      '# report',
    );
    files = await loadIntakeFiles('C.json');
    expect(files.replied).toEqual([meta.id]);
    expect(Object.keys(files.results)).toEqual([meta.id]);
    expect(files.state.calls[meta.id].repliedAt).toBe('now');
    expect(readFileSync(join(intakeDir('C.json'), 'report.md'), 'utf8')).toBe('# report');
    await saveDecision('C.json', emptyOverlay(), files.state);
    expect((await loadIntakeFiles('C.json')).canUndo).toBe(true);
  });

  it('undoes a write into the file: the file too, unless it was edited since', async () => {
    const brew = join(root, 'D.json');
    writeFileSync(brew, '{"before":true}\n');
    await saveDecision('D.json', withAccepted(emptyOverlay(), [rec]), emptyIntakeState(), new Date('2026-12-15T01:00:00Z'));
    const write = { expected: '{"before":true}\n', text: '{"after":true}\n', overlay: emptyOverlay(), state: emptyIntakeState() };
    await writeIntakeToFile('D.json', brew, write, new Date('2026-12-15T02:00:00Z'));
    expect(readFileSync(brew, 'utf8')).toBe('{"after":true}\n');
    // Unchanged since the write: put back, with the intake files.
    const undone = await undoLastDecision('D.json');
    expect([undone.restored, undone.file?.restored, readFileSync(brew, 'utf8')]).toEqual(['2026-12-15T02-00-00-000Z', true, '{"before":true}\n']);
    expect(Object.keys((await loadIntakeOverlay('D.json')).overlay.records)).toEqual([rec.id]);

    // Edited since the write: left alone, and undo says where the copy is.
    await writeIntakeToFile('D.json', brew, write, new Date('2026-12-15T03:00:00Z'));
    writeFileSync(brew, '{"after":true,"edited":true}\n');
    const kept = await undoLastDecision('D.json');
    expect([kept.file?.restored, kept.file?.edited, readFileSync(brew, 'utf8')]).toEqual([false, true, '{"after":true,"edited":true}\n']);
    expect(readFileSync(kept.file!.backup, 'utf8')).toBe('{"before":true}\n');
    // The next undo goes one further back: the decision before.
    expect((await undoLastDecision('D.json')).restored).toBe('2026-12-15T01-00-00-000Z');
  });

  it('undo after a build is done keeps the build where it is, and restores the rest', async () => {
    const brew = join(root, 'E.json');
    const build = (over: Partial<BuildState>): BuildState => ({
      stage: 'foundry',
      source: { json: 'E', abbreviation: 'E', full: 'E', author: 'A', rules: '2014', file: 'E.json' },
      inputHash: 'h',
      types: {},
      calls: {},
      failed: [],
      landedAt: 't0',
      ...over,
    });
    writeFileSync(brew, '{"before":true}\n');
    // The run's own accept, then its write into the file, then the save.
    await saveDecision('E.json', withAccepted(emptyOverlay(), [rec]), { ...emptyIntakeState(), build: build({}) }, new Date('2026-12-16T01:00:00Z'));
    const write = { expected: '{"before":true}\n', text: '{"after":true}\n', overlay: emptyOverlay(), state: { ...emptyIntakeState(), build: build({ stage: 'save' }) } };
    await writeIntakeToFile('E.json', brew, write, new Date('2026-12-16T02:00:00Z'));
    const done = build({ stage: 'done', appliedAt: 't2', savedAt: 't3' });
    await saveIntakeState('E.json', { ...emptyIntakeState(), build: done });

    const undone = await undoLastDecision('E.json');
    expect(undone.file?.restored).toBe(true);
    expect(readFileSync(brew, 'utf8')).toBe('{"before":true}\n');
    expect(Object.keys((await loadIntakeOverlay('E.json')).overlay.records)).toEqual([rec.id]);
    expect((await loadIntakeState('E.json')).state.build).toEqual(done);

    // And an undo of a plain accept keeps it too.
    await undoLastDecision('E.json');
    expect((await loadIntakeState('E.json')).state.build).toEqual(done);
  });
});

describe('the app\'s intake settings', () => {
  it('keep the agent when the call size changes, and the call size when the agent does', async () => {
    await saveIntakeSettings({ agent: { id: 'custom', command: 'my-agent --acp' } });
    await saveIntakeSettings({ callTokens: 40000 });
    expect(await loadIntakeSettings()).toEqual({ callTokens: 40000, agent: { id: 'custom', command: 'my-agent --acp' } });
    await saveIntakeSettings({ agent: { id: 'gemini' } });
    await saveIntakeSettings({ callTokens: null });
    expect(await loadIntakeSettings()).toEqual({ agent: { id: 'gemini' } });
    // The Rust side reads the same file.
    expect(JSON.parse(readFileSync(join(root, 'content', 'intake', 'settings.json'), 'utf8')).agent).toEqual({ id: 'gemini' });
  });
});

describe('the log of what was sent', () => {
  const sent = { world: 'a', name: 'Ashveil', at: '2026-12-27T10:00:00Z', packs: { spell: 'world.spells' }, rows: { 'spell:x': { at: '2026-12-27T10:00:00Z', hash: 'h', docs: ['Compendium.world.spells.Item.aaaaaaaaaaaaaaaa'] } } };

  it('keeps both of two saves made together', async () => {
    await Promise.all([saveTicked('Log.json', { all: false, ticked: ['spell:x'] }), recordSent('Log.json', sent), saveTicked('Log.json', { all: true, ticked: [] })]);
    const log = await loadSendLog('Log.json');
    expect(log.all).toBe(true);
    expect(Object.keys(log.worlds.a.rows)).toEqual(['spell:x']);
  });

  it('keeps the choice to copy official features through a send and a tick, until it is taken back', async () => {
    await saveCopyOfficial('Copies.json', true);
    await recordSent('Copies.json', sent);
    await saveTicked('Copies.json', { all: true, ticked: [] });
    expect((await loadSendLog('Copies.json')).copyOfficial).toBe(true);
    await saveCopyOfficial('Copies.json', false);
    expect(await loadSendLog('Copies.json')).not.toHaveProperty('copyOfficial');
  });

  it('a line can be taken out again', async () => {
    await recordSent('Unsent.json', sent);
    await recordSent('Unsent.json', { ...sent, packs: {}, rows: { 'spell:x': null } });
    expect((await loadSendLog('Unsent.json')).worlds.a).toMatchObject({ packs: sent.packs, rows: {} });
  });

  it('is not undone with a decision', async () => {
    await saveIntakeState('Undo log.json', emptyIntakeState());
    await saveDecision('Undo log.json', withAccepted(emptyOverlay(), [rec]), emptyIntakeState());
    await recordSent('Undo log.json', sent);
    expect((await undoLastDecision('Undo log.json')).restored).toBeTruthy();
    expect(Object.keys((await loadSendLog('Undo log.json')).worlds.a.rows)).toEqual(['spell:x']);
  });
});

describe('what undoes an update', () => {
  const undo = { row: 'spell:x', at: '2026-12-27T10:00:00Z', packs: {}, before: { 'spell|one': { _id: 'one', name: 'Spark' }, 'spell|two': null }, wrote: {}, after: {}, copies: { 'spell|one': null }, line: null, sentAt: '', lost: {} };
  const save = (file: string, update: object, row = 'spell:x', world = 'a') => saveEntryUndo(file, { world, row, ...update });
  const get = (file: string, row = 'spell:x', world = 'a') => getEntryUndo(file, world, row);

  it('is kept per world and entry, added to as the update goes on, and dropped once done', async () => {
    await save('Undone.json', { undo });
    await save('Undone.json', { undo: { ...undo, at: 'other' } }, 'spell:y');
    const wrote = { 'spell|one': 'w', 'spell|two': 'w' };
    await Promise.all([save('Undone.json', { packs: { spell: 'world.spells' }, wrote }), save('Undone.json', { after: { 'spell|one': 'h' } })]);
    await save('Undone.json', { skipped: ['spell|two'] });
    const { 'spell|one': one } = undo.before;
    expect(await get('Undone.json')).toEqual({ ...undo, packs: { spell: 'world.spells' }, before: { 'spell|one': one }, wrote: { 'spell|one': 'w' }, after: { 'spell|one': 'h' } });
    expect((await get('Undone.json', 'spell:y'))!.at).toBe('other');
    expect(await get('Undone.json', 'spell:x', 'b')).toBeNull();
    await save('Undone.json', { undo: null });
    expect(await get('Undone.json')).toBeNull();
    // Nothing to add to: an undo made of a part would put back only that part.
    await expect(save('Undone.json', { packs: { spell: 'world.spells' } })).rejects.toThrow('is gone');
    expect(await get('Undone.json')).toBeNull();
  });

  it('tells which documents the last update of each entry in a world may have lost', async () => {
    const doc = { _id: 'one', name: 'Spark' };
    const lost = { ...undo, packs: { spell: 'world.spells' }, wrote: { 'spell|one': 'w', 'spell|two': 'w' } };
    expect(await getLostDocs('Lost.json', 'a')).toEqual({ lost: {}, unread: {} });
    await save('Lost.json', { undo: lost });
    await save('Lost.json', { undo: { ...lost, row: 'spell:y', after: { 'spell|one': 'h' } } }, 'spell:y');
    await save('Lost.json', { undo: { ...undo, row: 'spell:z', was: { ...lost, row: 'spell:z' } } }, 'spell:z');
    const one = { 'spell|one': { pack: 'world.spells', doc, copy: null, at: undo.at, since: undo.at } };
    expect(await getLostDocs('Lost.json', 'a')).toEqual({ lost: { 'spell:x': one, 'spell:z': one }, unread: {} });
    expect(await getLostDocs('Lost.json', 'b')).toEqual({ lost: {}, unread: {} });
  });

  it('a new one keeps the last until it has written', async () => {
    const was = { ...undo, at: 'before', wrote: { 'spell|one': 'w' } };
    await save('Replaced.json', { undo: { ...undo, was } });
    await save('Replaced.json', { wrote: { 'spell|two': 'w' } });
    expect((await get('Replaced.json'))!.was).toEqual(was);
    await save('Replaced.json', { after: { 'spell|two': 'h' } });
    expect((await get('Replaced.json'))!.was).toBeUndefined();
  });

  /** The disk with one file that can't be opened; `why`: as the web app's server or the desktop app says it. */
  const locked = (file: string, why: Error) =>
    setFs({
      ...nodeFsAdapter,
      readText: async (f) => {
        if (normalize(f) === normalize(file)) throw why;
        return nodeFsAdapter.readText(f);
      },
    });
  const fileOf = (book: string, row = 'spell:x') => join(intakeDir(book), 'foundry-sent', textHash('a'), 'undo', `${textHash(row)}.json`);
  it.each<[string, (file: string) => void]>([
    ['locked, in the web app', (f) => locked(f, Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }))],
    ['locked, in the desktop app', (f) => locked(f, new Error(`Could not read ${f}: The process cannot access the file. (os error 32)`))],
    ['cut off', (f) => writeFileSync(f, '{ "at": ')],
    ['empty', (f) => writeFileSync(f, '')],
    ['not whole', (f) => writeFileSync(f, '{ "at": "x", "packs": {} }')],
  ])("one that can't be read (%s) isn't none, and is never written over", async (how, spoil) => {
    const { GET, POST } = await import('../../../routes/api/homebrew/files/[file]/intake/+server.ts');
    const book = `Unread ${how}.json`;
    await save(book, { undo });
    await save(book, { undo: { ...undo, row: 'spell:y', packs: { spell: 'world.spells' }, wrote: { 'spell|one': 'w' } } }, 'spell:y');
    const file = fileOf(book);
    try {
      spoil(file);
      const was = readFileSync(file, 'utf8');
      const said = "last update in Foundry couldn't be read";
      await expect(get(book)).rejects.toThrow(said);
      const saves = [{ undo: { ...undo, at: 'new' } }, { undo: null }, { wrote: { 'spell|one': 'w' } }, { skipped: ['spell|one'] }];
      for (const update of saves) await expect(save(book, update)).rejects.toThrow(said);
      // The others can still be read.
      const { lost, unread } = await getLostDocs(book, 'a');
      expect([Object.keys(lost), Object.keys(unread)]).toEqual([['spell:y'], [textHash('spell:x')]]);
      expect(normalize(unread[textHash('spell:x')])).toBe(normalize(file));

      // The web app is told the same.
      const url = (query: string) => new URL(`http://localhost/intake?${query}`);
      const params = { file: book };
      const got = [
        await GET({ params, url: url('undo=a&row=spell:x') } as never),
        await POST({
          params,
          request: new Request(url(''), { method: 'POST', body: JSON.stringify({ op: 'entry-undo', update: { world: 'a', row: 'spell:x', undo: null } }) }),
        } as never),
      ];
      for (const response of got) {
        expect(response.ok).toBe(false);
        expect((await response.json()).message).toContain(said);
      }
      expect((await (await GET({ params, url: url('lost=a') } as never)).json()).unread).toEqual(unread);
      expect(readFileSync(file, 'utf8')).toBe(was);
    } finally {
      setFs(nodeFsAdapter);
    }
  });

  it('none in the desktop app is no file there, by the number its error ends with', async () => {
    const file = fileOf('No file.json');
    locked(file, new Error(`Could not read ${file}: Het bestand is er niet. (os error 2)`));
    try {
      expect(await get('No file.json')).toBeNull();
      await save('No file.json', { undo });
    } finally {
      setFs(nodeFsAdapter);
    }
    expect(await get('No file.json')).toEqual(undo);
  });
});

describe('the edits saved from Foundry', () => {
  const edit = (range: string, now: string): SavedEdit => ({
    id: `id-${range}`,
    at: 'x',
    doc: 'spell|one',
    part: [],
    worlds: {},
    heading: 'Spark',
    what: 'Range',
    value: now,
    changes: [{ path: `system.range.${range}`, was: undefined, now }],
    marks: [],
  });
  const wired = (e: SavedEdit) => JSON.parse(JSON.stringify(e)) as SavedEdit;

  it('are kept per book, changed in turn, and stay when a decision is undone', async () => {
    const book = 'Edits.json';
    expect(await getSavedEdits(book)).toEqual([]);
    const [value, units] = [edit('value', '60'), edit('units', 'mi')];
    await Promise.all([changeSavedEdits(book, { add: [value] }), changeSavedEdits(book, { add: [units] })]);
    expect(await getSavedEdits(book)).toEqual([value, units].map(wired));
    await saveDecision(book, emptyOverlay(), emptyIntakeState());
    await undoLastDecision(book);
    await changeSavedEdits(book, { remove: [value.id] });
    expect(await getSavedEdits(book)).toEqual([wired(units)]);
    expect(await getSavedEdits('Another.json')).toEqual([]);
  });

  it.each<[string, (file: string) => void]>([
    [
      'locked',
      (f) =>
        setFs({
          ...nodeFsAdapter,
          readText: async (at) => {
            if (normalize(at) === normalize(f)) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
            return nodeFsAdapter.readText(at);
          },
        }),
    ],
    ['cut off', (f) => writeFileSync(f, '{ "version": 1, "edits": [')],
    ['of a newer app', (f) => writeFileSync(f, '{ "version": 2, "edits": [] }')],
  ])("that can't be read (%s) aren't none, and are never written over; the web app is told the same", async (how, spoil) => {
    const { GET, POST } = await import('../../../routes/api/homebrew/files/[file]/intake/+server.ts');
    const book = `Unread edits ${how}.json`;
    await changeSavedEdits(book, { add: [edit('value', '60')] });
    const file = join(intakeDir(book), 'foundry-edits.json');
    try {
      spoil(file);
      const was = readFileSync(file, 'utf8');
      await expect(getSavedEdits(book)).rejects.toThrow('foundry-edits.json');
      await expect(changeSavedEdits(book, { add: [edit('units', 'mi')] })).rejects.toThrow('foundry-edits.json');
      const url = new URL('http://localhost/intake?edits=1');
      const params = { file: book };
      const request = new Request(url, { method: 'POST', body: JSON.stringify({ op: 'edits', remove: ['id-value'] }) });
      for (const response of [await GET({ params, url } as never), await POST({ params, request } as never)]) {
        expect(response.ok).toBe(false);
        expect((await response.json()).message).toContain('foundry-edits.json');
      }
      expect(readFileSync(file, 'utf8')).toBe(was);
    } finally {
      setFs(nodeFsAdapter);
    }
  });

  it('go through the web app too', async () => {
    const { GET, POST } = await import('../../../routes/api/homebrew/files/[file]/intake/+server.ts');
    const url = new URL('http://localhost/intake?edits=1');
    const params = { file: 'Web edits.json' };
    const post = (body: unknown) => POST({ params, request: new Request(url, { method: 'POST', body: JSON.stringify(body) }) } as never);
    const [value, units] = [edit('value', '60'), edit('units', 'mi')];
    expect((await post({ op: 'edits', add: [value, units], remove: [] })).ok).toBe(true);
    expect((await post({ op: 'edits', remove: [value.id] })).ok).toBe(true);
    expect((await post({ op: 'edits', add: [{ id: 'x' }] })).ok).toBe(false);
    expect(await (await GET({ params, url } as never)).json()).toEqual({ edits: [wired(units)] });
    // An update that saved `units` and took out `value` is taken back.
    const undo = { at: 'y', saved: { [units.id]: '' }, was: [{ edit: value, left: null, by: [units.id] }], order: [value.id] };
    expect((await post({ op: 'edits', undo: { ...undo, was: [{}] } })).ok).toBe(false);
    expect((await post({ op: 'edits', undo: { ...undo, stay: 'x' } })).ok).toBe(false);
    // Answered with what was there just before.
    expect(await (await post({ op: 'edits', undo: { ...undo, stay: [] } })).json()).toMatchObject({ before: [wired(units)] });
    expect(await getSavedEdits(params.file)).toEqual([wired(value)]);
  });
});

describe('a world whose bridge says its own id', () => {
  afterEach(() => setFs(nodeFsAdapter));
  const at = '2026-12-27T10:00:00Z';
  const HERE = 'greyhollow|http://localhost:30000';
  const KEY = 'greyhollow|aB3dE6gH9jK2mN5p';
  const now = { key: KEY, was: HERE };
  const undo = { row: 'spell:x', at, packs: {}, before: {}, wrote: {}, after: {}, copies: {}, line: null, sentAt: '', lost: {} };
  /** A send and an update of a book, as they were kept in a world. */
  async function keep(book: string, world: string, name = 'Spark') {
    await recordSent(book, { world, name: 'Greyhollow', at, packs: { spell: 'world.spells' }, rows: { 'spell:x': { at, hash: name, docs: [] } } });
    await saveSentCopies(book, { world, pack: 'world.spells', docs: { one: { at, sent: { _id: 'one', name } } } });
    await saveEntryUndo(book, { world, row: 'spell:x', undo: { ...undo, sentAt: name } });
  }
  /** What's kept of it: by the log, the copies and the undo. */
  const kept = async (book: string, world: string) => [
    (await loadSendLog(book)).worlds[world]?.rows['spell:x'].hash,
    (await getSentCopies(book, world, 'world.spells')).one?.sent.name,
    (await getEntryUndo(book, world, 'spell:x'))?.sentAt,
  ];
  const all = (name: string) => [name, name, name];
  const none = [undefined, undefined, undefined];

  it('keeps what was sent to its address before, and has it at any other from then on', async () => {
    const book = 'Same address.json';
    await keep(book, HERE);
    const other = { key: KEY, was: 'greyhollow|https://table.example' };
    // Another address first: there's no telling whose it was.
    expect((await loadSendLog(book, other)).worlds[KEY]).toBeUndefined();
    expect(Object.keys((await loadSendLog(book, now)).worlds)).toEqual([KEY]);
    expect((await loadSendLog(book, other)).worlds[KEY].name).toBe('Greyhollow');
    expect(await kept(book, KEY)).toEqual(all('Spark'));
    expect(await kept(book, HERE)).toEqual(none);
  });

  it("leaves another address's alone, and keeps its own of two from the same time", async () => {
    const book = 'Two installs.json';
    const there = 'greyhollow|http://localhost:30001';
    await keep(book, there, 'Other');
    await keep(book, HERE, 'Address');
    await keep(book, KEY, 'Own');
    await loadSendLog(book, now);
    expect(await kept(book, KEY)).toEqual(all('Own'));
    expect(await kept(book, HERE)).toEqual(none);
    expect(await kept(book, there)).toEqual(all('Other'));
  });

  // ---- a world used at two addresses before ----

  const THERE = 'greyhollow|https://table.example';
  const JAN = '2026-01-10T10:00:00Z';
  const DEC = '2026-12-10T10:00:00Z';
  const lostDoc = { _id: 'gone', name: 'Only copy' };
  const send = async (book: string, world: string, when: string, ids: string[]) => {
    await recordSent(book, { world, name: when, at: when, packs: { spell: 'world.spells' }, rows: Object.fromEntries(ids.map((id) => [`spell:${id}`, { at: when, hash: when, docs: [] }])) });
    await saveSentCopies(book, { world, pack: 'world.spells', docs: Object.fromEntries(ids.map((id) => [id, { at: when, sent: { _id: id, name: when } }])) });
  };
  /** x went at one address in January, where its update lost a document; x and y at the other in December. */
  async function twoAddresses(book: string) {
    await send(book, HERE, JAN, ['x']);
    await saveEntryUndo(book, { world: HERE, row: 'spell:x', undo: { ...undo, at: JAN, packs: { spell: 'world.spells' }, before: { 'spell|gone': lostDoc }, wrote: { 'spell|gone': 'h' } } });
    await send(book, THERE, DEC, ['x', 'y']);
    await saveEntryUndo(book, { world: THERE, row: 'spell:x', undo: { ...undo, at: DEC, packs: { spell: 'world.spells' }, before: { 'spell|x': { _id: 'x', name: JAN } }, wrote: { 'spell|x': 'h' }, after: { 'spell|x': 'h' } } });
  }
  const visit = async (book: string, addresses: string[]) => {
    for (const was of addresses) await loadSendLog(book, { key: KEY, was });
  };
  /** The world has the newest of each, and nothing is left under the addresses. */
  async function expectMerged(book: string) {
    const { worlds } = await loadSendLog(book);
    expect(Object.keys(worlds)).toEqual([KEY]);
    expect(worlds[KEY]).toMatchObject({ at: DEC, name: DEC, rows: { 'spell:x': { hash: DEC }, 'spell:y': { hash: DEC } } });
    const copies = await getSentCopies(book, KEY, 'world.spells');
    expect([copies.x?.sent.name, copies.y?.sent.name]).toEqual([DEC, DEC]);
    expect((await getEntryUndo(book, KEY, 'spell:x'))?.at).toBe(DEC);
    expect((await getLostDocs(book, KEY)).lost['spell:x']?.['spell|gone']?.doc).toEqual(lostDoc);
    expect(readdirSync(join(intakeDir(book), 'foundry-sent'))).toContain(textHash(KEY));
    for (const was of [HERE, THERE]) expect(readdirSync(join(intakeDir(book), 'foundry-sent'))).not.toContain(textHash(was));
  }

  it.each([
    ['the older', [HERE, THERE]],
    ['the newer', [THERE, HERE]],
  ])('merges what two addresses had, %s first', async (which, addresses) => {
    const book = `Two addresses, ${which}.json`;
    await twoAddresses(book);
    await visit(book, addresses);
    await expectMerged(book);
  });

  it('has the edits saved from Foundry follow it too: of two addresses, the ids from the later send', async () => {
    const book = 'Saved edits.json';
    const from = (since: string) => ({ since, ids: [`id of ${since}`] });
    const edit = (id: string, worlds: SavedEdit['worlds']): SavedEdit => ({
      id, at: DEC, doc: 'spell|x', part: [{ kind: 'activities', id: 'a', type: 'save', name: '' }], worlds, heading: 'Spark', what: 'Range', value: null,
      changes: [{ path: `range.${id}`, was: '30', now: '60' }], marks: [[], []],
    });
    const other = { 'elsewhere|http://localhost:30000': from(JAN) };
    await changeSavedEdits(book, { add: [edit('one', { [HERE]: from(JAN), ...other }), edit('two', { [HERE]: from(JAN), [THERE]: from(DEC) })] });
    await visit(book, [THERE, HERE]);
    expect((await getSavedEdits(book)).map((e) => e.worlds)).toEqual([{ ...other, [KEY]: from(JAN) }, { [KEY]: from(DEC) }]);
  });

  it("moves the copies and undo with the log when the world's folder is there without a log line", async () => {
    const book = 'No line.json';
    await keep(book, HERE);
    // An update that saved its undo, and then failed.
    await saveEntryUndo(book, { world: KEY, row: 'spell:y', undo: { ...undo, row: 'spell:y' } });
    await loadSendLog(book, now);
    expect(await kept(book, KEY)).toEqual(all('Spark'));
    expect(await getEntryUndo(book, KEY, 'spell:y')).not.toBeNull();
    expect(await kept(book, HERE)).toEqual(none);
  });

  it('stopped at any step, the next try finishes it', async () => {
    let steps = 0;
    for (let stop = 1; stop <= steps + 1; stop++) {
      const book = `Stopped ${stop}.json`;
      await twoAddresses(book);
      let step = 0;
      const maybe = async (go: () => Promise<void>) => {
        if (++step === stop) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
        await go();
      };
      setFs({ ...nodeFsAdapter, writeText: (f, t) => maybe(() => nodeFsAdapter.writeText(f, t)), rename: (a, b) => maybe(() => nodeFsAdapter.rename(a, b)) });
      const said = await visit(book, [HERE, THERE]).then(() => '', (e: Error) => e.message);
      setFs(nodeFsAdapter);
      if (said) expect(said).toMatch(/couldn't be moved.*EBUSY/);
      steps = Math.max(steps, step);
      await visit(book, [HERE, THERE]);
      await expectMerged(book);
    }
    // Both logs, both files of the second address, and its folder.
    expect(steps).toBeGreaterThan(8);
  });

  describe('while an update runs', () => {
    const FEB = '2026-02-10T10:00:00Z';
    const packs = { spell: 'world.spells' };
    const edited = { _id: 'x', name: "The GM's" };
    const save = (book: string, world: string, more: object) => saveEntryUndo(book, { world, row: 'spell:x', ...more });
    /** The address's last update, which lost a document. */
    const february = (book: string) => save(book, HERE, { undo: { ...undo, at: FEB, packs, before: { 'spell|gone': lostDoc }, wrote: { 'spell|gone': 'h' } } });
    /** As `updateEntry` saves it first, before it writes anything. */
    const december = (was?: object) => ({ undo: { ...undo, at: DEC, packs: {}, before: { 'spell|x': edited }, ...(was && { was }) } });
    const lostNow = async (book: string) => Object.keys((await getLostDocs(book, KEY)).lost['spell:x'] ?? {});

    it("the address's older undo never takes its place", async () => {
      const book = 'Merge in an update.json';
      await save(book, KEY, december());
      await february(book);
      await loadSendLog(book, now);
      // Nothing is written yet: the one before it is the last.
      expect((await getEntryUndo(book, KEY, 'spell:x'))?.was?.at).toBe(FEB);
      expect(await lostNow(book)).toEqual(['spell|gone']);
      await save(book, KEY, { packs, wrote: { 'spell|x': 'h' } });
      expect(await getEntryUndo(book, KEY, 'spell:x')).toMatchObject({ at: DEC, before: { 'spell|x': edited } });
      expect((await lostNow(book)).sort()).toEqual(['spell|gone', 'spell|x']);
    });

    it("nor once it has begun to write, when Foundry then takes none of it", async () => {
      const book = 'Merge in a write.json';
      await save(book, KEY, december());
      await save(book, KEY, { packs, wrote: { 'spell|x': 'h' } });
      await february(book);
      await loadSendLog(book, now);
      expect((await getEntryUndo(book, KEY, 'spell:x'))?.at).toBe(DEC);
      await save(book, KEY, { skipped: ['spell|x'] });
      expect((await getEntryUndo(book, KEY, 'spell:x'))?.was?.at).toBe(FEB);
      expect(await lostNow(book)).toEqual(['spell|gone']);
    });

    it("a new undo has what was merged in since the update read the last one, and not what it read and left out", async () => {
      const book = 'Merge before the save.json';
      const read = { ...undo, at: JAN, packs, before: { 'spell|found': { _id: 'found' } }, wrote: { 'spell|found': 'h' } };
      await save(book, KEY, { undo: read });
      await february(book);
      await loadSendLog(book, now);
      await save(book, KEY, december(read));
      expect((await getEntryUndo(book, KEY, 'spell:x'))?.was?.at).toBe(FEB);
      await save(book, KEY, { packs, wrote: { 'spell|y': 'h' } });
      await save(book, KEY, { after: { 'spell|y': 'h' } });
      expect(await lostNow(book)).toEqual(['spell|gone']);
    });

    it('a save made while the folder moves is kept, and so is what moves', async () => {
      const book = 'Side by side.json';
      await keep(book, HERE);
      await february(book);
      const slow = async () => new Promise<void>((go) => setTimeout(go, 20));
      // Each finds no folder under the id yet, and writes only after the other could have.
      setFs({
        ...nodeFsAdapter,
        writeText: async (f, t) => (await slow(), nodeFsAdapter.writeText(f, t)),
        exists: async (f) => {
          const there = await nodeFsAdapter.exists(f);
          await slow();
          return there;
        },
      });
      await Promise.all([
        loadSendLog(book, now),
        saveSentCopies(book, { world: KEY, pack: 'world.spells', docs: { two: { at: DEC, sent: { _id: 'two' } } } }),
        save(book, KEY, december()),
      ]);
      expect(Object.keys(await getSentCopies(book, KEY, 'world.spells')).sort()).toEqual(['one', 'two']);
      expect((await getEntryUndo(book, KEY, 'spell:x'))?.at).toBe(DEC);
      expect(await lostNow(book)).toEqual(['spell|gone']);
    });
  });

  it.each([
    ["the address's", THERE, KEY],
    ["the world's own", KEY, THERE],
  ])("names only the damaged file, %s, and what to do about it", async (_, bad, good) => {
    const book = `Damaged ${textHash(bad)}.json`;
    await twoAddresses(book);
    await visit(book, [HERE]);
    const undoOf = (world: string) => join(intakeDir(book), 'foundry-sent', textHash(world), 'undo', `${textHash('spell:x')}.json`);
    writeFileSync(undoOf(bad), '{ "row": ');
    const said = normalize(await visit(book, [THERE]).then(() => '', (e: Error) => e.message));
    expect(said).toContain(normalize(undoOf(bad)));
    expect(said).not.toContain(textHash(good));
    expect(said).toContain('Mend it, or move it out of that folder, then try again');
    renameSync(undoOf(bad), join(root, `${textHash(bad)}.json`));
    await visit(book, [THERE]);
    expect(await getEntryUndo(book, KEY, 'spell:x')).not.toBeNull();
  });

  it("doesn't take a damaged file for none: nothing goes from the address", async () => {
    const book = 'Damaged merge.json';
    await twoAddresses(book);
    await visit(book, [HERE]);
    const file = join(intakeDir(book), 'foundry-sent', textHash(KEY), 'undo', `${textHash('spell:x')}.json`);
    const text = readFileSync(file, 'utf8');
    writeFileSync(file, '{ "row": ');
    await expect(visit(book, [THERE])).rejects.toThrow('is damaged');
    expect(Object.keys((await loadSendLog(book)).worlds).sort()).toEqual([KEY, THERE].sort());
    expect(readFileSync(file, 'utf8')).toBe('{ "row": ');
    writeFileSync(file, text);
    await visit(book, [THERE]);
    await expectMerged(book);
  });

  it.each(['foundry-send.json', 'foundry-sent'])("one that can't be moved (%s) is said, and the next time moves it whole", async (part) => {
    const book = `Half ${part}.json`;
    await keep(book, HERE);
    setFs({
      ...nodeFsAdapter,
      rename: async (from, to) => {
        if (to.includes(part)) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
        return nodeFsAdapter.rename(from, to);
      },
    });
    await expect(loadSendLog(book, now)).rejects.toThrow(/foundry-sen[dt].*EBUSY/);
    setFs(nodeFsAdapter);
    await Promise.all([loadSendLog(book, now), loadSendLog(book, now)]);
    expect(await kept(book, KEY)).toEqual(all('Spark'));
    expect(await kept(book, HERE)).toEqual(none);
  });

  it('the web app does the same', async () => {
    const { POST } = await import('../../../routes/api/homebrew/files/[file]/intake/+server.ts');
    const book = 'Web world.json';
    await keep(book, HERE);
    const post = (body: object) =>
      POST({ params: { file: book }, request: new Request('http://localhost/intake', { method: 'POST', body: JSON.stringify(body) }) } as never);
    const { log } = await (await post({ op: 'world-log', world: now })).json();
    expect(Object.keys(log.worlds)).toEqual([KEY]);
    expect(await kept(book, KEY)).toEqual(all('Spark'));
  });
});

describe('the copies of what was sent', () => {
  const copy = (name: string) => ({ at: '2026-12-27T10:00:00Z', sent: { _id: 'aaaaaaaaaaaaaaaa', name } });
  const save = (file: string, world: string, pack: string, docs: Record<string, (ReturnType<typeof copy> & { declined?: true }) | null>, emptied?: boolean) =>
    saveSentCopies(file, { world, pack, docs, ...(emptied && { emptied }) });

  it('keeps copies per world and compendium', async () => {
    // Made together: each save adds to what the one before it left.
    await Promise.all([
      save('Copies.json', 'a', 'world.spells', { one: copy('Spark') }),
      save('Copies.json', 'a', 'world.spells', { two: copy('Gust') }),
      save('Copies.json', 'a', 'world.items', { one: copy('Boots') }),
      save('Copies.json', 'b', 'world.spells', { one: copy('Echo') }),
    ]);
    expect(await getSentCopies('Copies.json', 'a', 'world.spells')).toEqual({ one: copy('Spark'), two: copy('Gust') });
    expect(await getSentCopies('Copies.json', 'a', 'world.items')).toEqual({ one: copy('Boots') });
    expect(await getSentCopies('Copies.json', 'b', 'world.spells')).toEqual({ one: copy('Echo') });
    await save('Copies.json', 'a', 'world.items', { two: { ...copy('Hat'), declined: true } });
    expect((await getSentCopies('Copies.json', 'a', 'world.items')).two).toEqual({ ...copy('Hat'), declined: true });
    await save('Copies.json', 'a', 'world.spells', { one: null });
    expect(await getSentCopies('Copies.json', 'a', 'world.spells')).toEqual({ two: copy('Gust') });
  });

  it("emptied drops that compendium's and no other's", async () => {
    await save('Emptied.json', 'a', 'world.spells', { one: copy('Spark') });
    await save('Emptied.json', 'a', 'world.items', { one: copy('Boots') });
    await save('Emptied.json', 'a', 'world.spells', { two: copy('Gust') }, true);
    expect(await getSentCopies('Emptied.json', 'a', 'world.spells')).toEqual({ two: copy('Gust') });
    expect(await getSentCopies('Emptied.json', 'a', 'world.items')).toEqual({ one: copy('Boots') });
  });

  it('undoLastDecision leaves them as they were', async () => {
    await saveIntakeState('Undo copies.json', emptyIntakeState());
    await saveDecision('Undo copies.json', withAccepted(emptyOverlay(), [rec]), emptyIntakeState());
    await save('Undo copies.json', 'a', 'world.spells', { one: copy('Spark') });
    expect((await undoLastDecision('Undo copies.json')).restored).toBeTruthy();
    expect(await getSentCopies('Undo copies.json', 'a', 'world.spells')).toEqual({ one: copy('Spark') });
  });

  it('a pack name with a slash is refused', async () => {
    for (const pack of ['world/spells', '../x.y', 'world.a/../../b', 'spells']) {
      await expect(save('Slash.json', 'a', pack, { one: copy('Spark') })).rejects.toThrow('Invalid compendium');
      await expect(getSentCopies('Slash.json', 'a', pack)).rejects.toThrow('Invalid compendium');
    }
  });

});

describe("a file that's changed and written back, when it can't be read first", () => {
  afterEach(() => setFs(nodeFsAdapter));
  const at = '2026-12-27T10:00:00Z';
  const line = { at, hash: 'h', docs: [] };
  const sent = (row: string) => ({ world: 'a', name: 'Ashveil', at, packs: {}, rows: { [row]: line } });
  const copies = (id: string) => ({ world: 'a', pack: 'world.spells', docs: { [id]: { at, sent: { _id: id, name: id } } } });
  const overlay = withAccepted(emptyOverlay(), [rec]);
  const state = { ...emptyIntakeState(), callTokens: 7000 };
  const brew = (book: string) => join(root, book);
  const write = (book: string) => writeIntakeToFile(book, brew(book), { expected: '{}', text: '{ "spell": [] }', overlay, state });
  const inBook = (name: string) => (book: string) => join(intakeDir(book), name);
  const log = inBook('foundry-send.json');
  const overlayFile = inBook('overlay.json');
  const stateFile = inBook('state.json');

  /** Every file a book has, but the brew's own copy. */
  const filesOf = (book: string): Record<string, string> => {
    const dir = intakeDir(book);
    const names = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
    return Object.fromEntries([...names, brew(book)].map((f) => [f, readFileSync(f, 'utf8')]));
  };
  async function keep(book: string) {
    writeFileSync(brew(book), '{}');
    await saveDecision(book, overlay, state);
    await recordSent(book, sent('spell:x'));
    await saveSentCopies(book, copies('one'));
  }
  /** `file` can't be read the first time. */
  const failing = (file: string, why: Error) => {
    let first = true;
    setFs({
      ...nodeFsAdapter,
      readText: async (f) => {
        if (first && normalize(f) === normalize(file)) {
          first = false;
          throw why;
        }
        return nodeFsAdapter.readText(f);
      },
    });
  };

  const changes: [string, (book: string) => string, (book: string) => Promise<unknown>][] = [
    ['the log, by a send', log, (b) => recordSent(b, sent('spell:y'))],
    ['the log, by a tick', log, (b) => saveTicked(b, { all: false, ticked: ['spell:y'] })],
    ['the copies', (b) => join(intakeDir(b), 'foundry-sent', textHash('a'), 'world.spells.json'), (b) => saveSentCopies(b, copies('two'))],
    ['the state, by its call size', stateFile, (b) => setIntakeCallTokens(b, 9000)],
    ['the state, by a decision', stateFile, (b) => saveDecision(b, emptyOverlay(), emptyIntakeState())],
    ['the overlay, by a decision', overlayFile, (b) => saveDecision(b, emptyOverlay(), emptyIntakeState())],
    ['the state, by Undo', stateFile, (b) => undoLastDecision(b)],
    ['the state, by a write into the file', stateFile, write],
    ['the overlay, by a write into the file', overlayFile, write],
  ];
  const locked = { web: () => Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }), desktop: () => new Error('Could not read it: The process cannot access the file. (os error 32)') };
  const cases = changes.flatMap(([what, file, change]) => (['web', 'desktop'] as const).map((app) => [`${what} (${app})`, file, change, app] as const));
  it.each(cases)('%s: is said, and nothing is written', async (what, file, change, app) => {
    const book = `Locked ${textHash(what)}.json`;
    await keep(book);
    const before = filesOf(book);
    failing(file(book), locked[app]());
    const said = await change(book).then(() => '', (e: Error) => e.message);
    expect(said).toMatch(/couldn't be read.*(EBUSY|os error 32)/);
    expect(normalize(said)).toContain(normalize(file(book)));
    expect(filesOf(book)).toEqual(before);
    // It can be tried again.
    await change(book);
    expect(filesOf(book)).not.toEqual(before);
  });

  it.each([
    ['foundry-send.json', '{ "version": 1, "wor', (b: string) => recordSent(b, sent('spell:y'))],
    ['foundry-send.json', '{ "version": 9, "worlds": {} }', (b: string) => recordSent(b, sent('spell:y'))],
    [join('foundry-sent', textHash('a'), 'world.spells.json'), '{ "one": ', (b: string) => saveSentCopies(b, copies('two'))],
    ['state.json', '{ "version": 1, "rec', (b: string) => setIntakeCallTokens(b, 9000)],
    ['overlay.json', '{ "version": 9, "records": [] }', (b: string) => loadIntakeFiles(b)],
  ])("a damaged %s isn't an empty one (%s)", async (name, text, change) => {
    const book = `Damaged ${textHash(name + text)}.json`;
    await keep(book);
    writeFileSync(join(intakeDir(book), name), text);
    const before = filesOf(book);
    await expect(change(book)).rejects.toThrow("couldn't be read");
    expect(filesOf(book)).toEqual(before);
  });

  it("starts from nothing when there's no file, also as the desktop app says that", async () => {
    setFs({
      ...nodeFsAdapter,
      readText: (f) =>
        nodeFsAdapter.readText(f).catch(() => {
          throw new Error(`Could not read ${f}: The system cannot find the path specified. (os error 3)`);
        }),
    });
    const book = 'Nothing yet.json';
    await recordSent(book, sent('spell:x'));
    await saveSentCopies(book, copies('one'));
    await setIntakeCallTokens(book, 9000);
    await saveDecision(book, overlay, (await loadIntakeState(book)).state);
    expect(Object.keys((await loadSendLog(book)).worlds)).toEqual(['a']);
    expect(Object.keys(await getSentCopies(book, 'a', 'world.spells'))).toEqual(['one']);
    expect((await loadIntakeState(book)).state.callTokens).toBe(9000);
    expect((await loadIntakeOverlay(book)).exists).toBe(true);
  });
});
