/**
 * A run goes on after its page is left: the page made inside a view has to
 * follow the run's files after that view is gone. One that froze there asked
 * the agent the same requests over and over (2026-12-31).
 */
import { describe, expect, it } from 'vitest';
import { emptyIntakeState, emptyOverlay, type IntakeCallMeta, type IntakeFiles } from '#lib/engine/intake/index.ts';
import type { BuildIo } from '#lib/build-run.ts';
import { buildPageFor, newBuildPage, type BuildPage } from '#lib/state/build-page.svelte.ts';

const FILE = 'Tester; Ember Rods.json';

/** A run with one request waiting until `answer` is called. */
function runOnDisk() {
  const files = {
    state: {
      ...emptyIntakeState(),
      build: {
        stage: 'convert',
        source: { json: 'EmberRods', abbreviation: 'ER', full: 'Ember Rods', author: 'Tester', rules: '2014', file: FILE },
        inputHash: 'h',
        types: {},
        calls: { 'convert-1': { id: 'convert-1', kind: 'build-convert', sections: [], status: 'sent', attempts: 1 } },
        failed: [],
        recordNotes: [],
      },
    },
    problems: [],
    calls: [{ id: 'convert-1', kind: 'build-convert', label: 'Rods', families: [], records: [], tokens: 1, promptTokens: 1 } as unknown as IntakeCallMeta],
    results: {},
    replied: [] as string[],
    overlay: emptyOverlay(),
    canUndo: false,
    dataRoot: 'C:\\Data',
  } as unknown as IntakeFiles;
  const io = { list: async () => [], files: async () => structuredClone(files), loadSource: async () => ({ markdown: '# Rods' }), read: async () => ({}) } as unknown as BuildIo;
  return {
    io,
    answer: () => {
      files.replied.push('convert-1');
      files.state.build!.calls['convert-1']!.status = 'checked';
      files.state.build!.stage = 'foundry';
    },
  };
}

const waiting = (page: BuildPage): string[] => page.waiting.map((w) => w.call.id);

describe('a run whose page was left', () => {
  it.each([
    ['opened by its address', (io: BuildIo) => buildPageFor(FILE, io)],
    ['started on the empty page', (io: BuildIo) => newBuildPage(io)],
  ])('%s: what is answered after that no longer waits', async (_how, make) => {
    const disk = runOnDisk();
    let page!: BuildPage;
    const leave = $effect.root(() => {
      page = make(disk.io);
    });
    await page.open(FILE);
    expect(waiting(page)).toEqual(['convert-1']);

    leave();
    disk.answer();
    await page.refresh();
    expect(waiting(page)).toEqual([]);
    expect(page.stage).toBe('foundry');
  });
});
