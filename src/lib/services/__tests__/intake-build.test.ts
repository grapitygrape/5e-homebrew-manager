/**
 * services/intake-service.ts — the files a build adds to a brew's intake
 * folder (source/, results/ for build calls) and the paste-back of a build
 * reply, which is not shaped like an intake reply.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setFs } from '#lib/fs/index.ts';
import { nodeFsAdapter } from '#lib/server/node-fs.ts';
import { configProvider, setConfigProvider, type ConfigProvider } from '#lib/services/config.ts';
import {
  keepPastedReply,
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
});
