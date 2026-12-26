/**
 * services/intake-service.ts — the files a build adds to a brew's intake
 * folder (source/, results/ for build calls) and the paste-back of a build
 * reply, which is not shaped like an intake reply.
 */
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { setFs } from '#lib/fs/index.ts';
import { nodeFsAdapter } from '#lib/server/node-fs.ts';
import { configProvider, setConfigProvider, type ConfigProvider } from '#lib/services/config.ts';
import { emptyIntakeState, emptyOverlay, withAccepted } from '#lib/engine/intake/index.ts';
import type { BuildStage, BuildState } from '#lib/engine/build/index.ts';
import {
  intakeDir,
  keepPastedReply,
  listBuildRuns,
  saveIntakeState,
  loadIntakeOverlay,
  saveDecision,
  setAsideIntakeFolder,
  readBuildResults,
  readBuildSource,
  readReply,
  writeBuildSource,
  writeCall,
  writeResult,
  type IntakeCallFile,
} from '../intake-service.ts';

const root = mkdtempSync(join(tmpdir(), 'hbm-build-'));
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

const meta = (id: string, kind: string): IntakeCallFile => ({
  id,
  kind,
  label: kind,
  families: [],
  records: [],
  tokens: 1,
  dnd5e: '',
  template: 't',
  createdAt: '2026-12-16T00:00:00Z',
});

const REPLY = 'Here it is:\n```json\n{"item": [{"name": "Ember Rod"}]}\n```';

describe('build files in the intake folder', () => {
  it('keeps a pasted build-convert reply, and still wants records in an intake one', async () => {
    await writeCall('B.json', meta('build-convert-1', 'build-convert'), 'prompt');
    await writeCall('B.json', meta('spell-1', 'spell'), 'prompt');

    const kept = await keepPastedReply('B.json', 'build-convert-1', REPLY);
    expect(kept.path).toContain('build-convert-1');
    expect(JSON.parse((await readReply('B.json', 'build-convert-1'))!.replace(/```(json)?/g, ''))).toEqual({
      item: [{ name: 'Ember Rod' }],
    });

    await expect(keepPastedReply('B.json', 'spell-1', REPLY)).rejects.toThrow(/records/);
    expect(await readReply('B.json', 'spell-1')).toBeNull();
    await expect(keepPastedReply('B.json', 'build-convert-1', 'no json here')).rejects.toThrow();
  });

  it('round-trips the source, and reads back only the build results asked for', async () => {
    expect(await readBuildSource('S.json')).toEqual({ markdown: '' });
    await writeBuildSource('S.json', {
      markdown: '# Book\n',
      pdf: { pdfText: 'one\fTwo', pageWords: { 1: [{ text: 'one', x0: 0, y0: 0, x1: 1, y1: 1 }] }, bookmarks: [] },
      converted: { monster: [{ name: 'Hulk' }], spell: [] },
    });
    expect(await readBuildSource('S.json')).toEqual({
      markdown: '# Book\n',
      pdf: { pdfText: 'one\fTwo', pageWords: { 1: [{ text: 'one', x0: 0, y0: 0, x1: 1, y1: 1 }] }, bookmarks: [] },
      converted: { monster: [{ name: 'Hulk' }], spell: [] },
    });

    await writeResult('S.json', 'build-convert-1', { records: { item: [{ name: 'A' }] }, failed: [] });
    await writeResult('S.json', 'spell-1', { call: 'spell-1', checkedAt: 'x', errors: [], records: [] });
    expect(Object.keys(await readBuildResults('S.json', ['build-convert-1', 'build-convert-2']))).toEqual(['build-convert-1']);
  });

  it('sets a leftover folder aside whole, so a new run starts clean', async () => {
    expect(await setAsideIntakeFolder('Gone.json')).toBeNull();
    const rec = { id: 'item|old rod|old', key: { prop: 'item', name: 'Old Rod', source: 'Old' }, hash: 'h', call: 'c', dnd5e: '', acceptedAt: 't', why: 'x' };
    await saveDecision('Gone.json', withAccepted(emptyOverlay(), [rec as never]), emptyIntakeState());
    const moved = await setAsideIntakeFolder('Gone.json', new Date('2026-12-16T01:00:00Z'));
    expect(moved).toBeTruthy();
    expect(existsSync(intakeDir('Gone.json'))).toBe(false);
    expect((await loadIntakeOverlay('Gone.json')).exists).toBe(false);
    expect(readFileSync(join(moved!, 'overlay.json'), 'utf8')).toContain('Old Rod');
  });

  it('the web app sets that folder aside through its route, as Start asks it to', async () => {
    const { POST } = await import('../../../routes/api/homebrew/files/[file]/intake/+server.ts');
    const { setAsideIntake } = await import('#lib/api/index.ts');
    const file = 'Gone Too.json';
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) =>
      POST({ params: { file: decodeURIComponent(url.split('/')[4]) }, request: new Request(`http://localhost${url}`, init) } as never),
    );
    try {
      expect(await setAsideIntake(file)).toBeNull();
      await writeResult(file, 'spell-1', { records: {}, failed: [] });
      expect(await setAsideIntake(file)).toContain('(set aside');
      expect(existsSync(intakeDir(file))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('lists the runs: unfinished ones first with their stage, then done ones', async () => {
    const run = (file: string, full: string, stage: BuildStage): BuildState => ({
      stage,
      source: { json: 'X', abbreviation: 'X', full, author: 'A', rules: '2014', file },
      inputHash: 'h',
      types: {},
      calls: {},
      failed: [],
    });
    await saveIntakeState('A; Done Book.json', { ...emptyIntakeState(), build: run('A; Done Book.json', 'Done Book', 'done') });
    await saveIntakeState('A; Zeta.json', { ...emptyIntakeState(), build: run('A; Zeta.json', 'Zeta', 'convert') });
    await saveIntakeState('A; Alpha.json', { ...emptyIntakeState(), build: run('A; Alpha.json', 'Alpha', 'foundry') });
    // Send to Foundry on a brew that wasn't built: no build, not listed.
    await saveIntakeState('Plain.json', emptyIntakeState());

    expect(await listBuildRuns()).toEqual([
      { file: 'A; Alpha.json', stage: 'foundry', full: 'Alpha' },
      { file: 'A; Zeta.json', stage: 'convert', full: 'Zeta' },
      { file: 'A; Done Book.json', stage: 'done', full: 'Done Book' },
    ]);
  });

  it('lists when a run wrote its file, saved and sent it, and whether it waits on a loss', async () => {
    // 60% of a long book: under the line where the creator has to accept the loss.
    const lost = { percent: 60, words: 1000, lost: 400, passages: [{ words: 400, page: 2, lastPage: 3, first: 'Lost words' }] };
    const build: BuildState = {
      stage: 'save',
      source: { json: 'S', abbreviation: 'S', full: 'Sent Book', author: 'A', rules: '2014', file: 'A; Sent Book.json' },
      inputHash: 'h',
      types: {},
      calls: {},
      failed: [],
      landedAt: '2026-12-18T00:48:00Z',
      savedAt: '2026-12-18T00:55:00Z',
      sentToFoundry: { at: '2026-12-18T01:00:00Z', world: 'Greyhollow' },
      coverage: { markdown: lost },
    };
    await saveIntakeState('A; Sent Book.json', { ...emptyIntakeState(), build });
    expect((await listBuildRuns()).find((b) => b.file === 'A; Sent Book.json')).toEqual({
      file: 'A; Sent Book.json',
      stage: 'save',
      full: 'Sent Book',
      landedAt: '2026-12-18T00:48:00Z',
      savedAt: '2026-12-18T00:55:00Z',
      sentToFoundry: { at: '2026-12-18T01:00:00Z', world: 'Greyhollow' },
      lossWaiting: true,
    });
  });
});
