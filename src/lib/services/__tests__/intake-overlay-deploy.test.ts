/**
 * The intake overlay at deploy: Lists > Prices first, then the overlay's
 * native 5etools fields, never its side data. The Rust Publish step
 * (`crates/hm-core/src/intake_overlay.rs`) runs the same fixture
 * (`engine/__tests__/fixtures/intake-overlay`), so the published site and a
 * per-file deploy can't drift apart.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deployFromHomebrew } from '../homebrew-deploy.ts';
import { setConfigProvider } from '../config.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';
import { parsePriceFile, priceDocument } from '#lib/engine/item-prices.ts';
import { applyIntakeOverlay, parseIntakeOverlay } from '#lib/engine/intake/overlay.ts';

const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../engine/__tests__/fixtures/intake-overlay',
);
const BREW = 'Fixture Folio.json';
const fixture = (name: string) => readFile(path.join(FIXTURES, name), 'utf8');

describe('the intake overlay at deploy (shared fixture)', () => {
  let root = '';
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'hbm-intake-deploy-'));
  });
  afterEach(async () => {
    setConfigProvider(nodeConfigProvider);
    await rm(root, { recursive: true, force: true });
  });

  it('prices, then sets the native fields, as the Rust Publish step does', async () => {
    const expected = JSON.parse(await fixture('expected.json'));
    const doc = JSON.parse(await fixture(BREW)) as Record<string, unknown>;
    const priced = priceDocument(doc, parsePriceFile(JSON.parse(await fixture('prices.json'))));
    const { overlay } = parseIntakeOverlay(await fixture('overlay.json'));
    const { brew, report } = applyIntakeOverlay(doc, overlay, { side: false });
    expect(brew).toEqual(expected.doc);
    expect(priced).toBe(expected.priced);
    expect(report.native).toBe(expected.native);
  });

  it('writes that into the deployed copy, reading the overlay from the data folder', async () => {
    const expected = JSON.parse(await fixture('expected.json'));
    const intake = path.join(root, 'content', 'intake', 'Fixture Folio');
    for (const dir of ['live', 'deployed', intake]) await mkdir(path.resolve(root, dir), { recursive: true });
    const brew = await fixture(BREW);
    await writeFile(path.join(root, 'live', BREW), brew, 'utf8');
    await writeFile(path.join(root, 'content', 'item-prices.json'), await fixture('prices.json'));
    await writeFile(path.join(intake, 'overlay.json'), await fixture('overlay.json'));
    const configPath = path.join(root, 'hbm-config.json');
    await writeFile(
      configPath,
      JSON.stringify({ homebrew: { path: './live' }, app: { homebrewDeployFolders: ['./deployed'] } }),
    );
    const provider = createFileConfigProvider(configPath);
    await provider.refresh();
    setConfigProvider(provider);

    const result = await deployFromHomebrew(BREW);

    expect(result.errors).toEqual([]);
    expect(JSON.parse(await readFile(path.join(root, 'deployed', BREW), 'utf8'))).toEqual(expected.doc);
    expect(await readFile(path.join(root, 'live', BREW), 'utf8')).toBe(brew);
  });
});
