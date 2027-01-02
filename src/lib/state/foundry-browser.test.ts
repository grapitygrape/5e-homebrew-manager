/**
 * Browse Foundry's state and tree (state/foundry-browser.svelte.ts,
 * CatalogTree.svelte) on a made-up world: reading it once, opening, filtering
 * and ticking at any level.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { actionTags, hasAction } from '#lib/__tests__/actions.ts';
import CatalogTree from '#lib/components/foundry-browser/CatalogTree.svelte';
import type { CatalogRow, CatalogSource } from '#lib/engine/foundry/types.ts';

const api = vi.hoisted(() => ({
  packs: vi.fn(),
  rows: vi.fn(),
  status: { clients: [] as object[] },
}));
vi.mock('#lib/api/index.ts', async (original) => ({
  ...(await original<object>()),
  getFoundryCatalogPacks: api.packs,
  getFoundryCatalogRows: api.rows,
}));
vi.mock('#lib/state/foundry.svelte.ts', () => ({
  foundry: { status: api.status },
}));

const { FoundryBrowser } = await import('./foundry-browser.svelte.ts');
const { SiteCheck } = await import('./site-check.svelte.ts');

const pack = (
  collection: string,
  label: string,
  count: number,
): CatalogSource => ({
  collection,
  label,
  documentName: 'Item',
  packageId: 'mod',
  packageTitle: 'Mod',
  packageType: 'module',
  count,
  path: ['Books'],
});
const row = (source: string, name: string, path?: string[]): CatalogRow => ({
  uuid: `${source}.${name}`,
  name,
  doc: 'Item',
  type: 'spell',
  source,
  path,
});
const ROWS: Record<string, CatalogRow[]> = {
  'mod.spells': [
    row('mod.spells', 'Alarm', ['1st Level']),
    row('mod.spells', 'Bless', ['1st Level']),
    row('mod.spells', 'Wish'),
  ],
  'mod.gear': [row('mod.gear', 'Lamp')],
};
const world = (worldId: string) => ({
  clientId: worldId,
  world: worldId,
  worldId,
  origin: 'http://x',
  features: ['catalog'],
});

beforeEach(() => {
  vi.clearAllMocks();
  api.status.clients = [world('one')];
  api.packs.mockResolvedValue([
    pack('mod.spells', 'Spells', 3),
    pack('mod.gear', 'Gear', 1),
  ]);
  api.rows.mockImplementation(async (_: string, source: string) => ({
    rows: ROWS[source],
    total: ROWS[source].length,
  }));
});

const read = async () => {
  const browser = new FoundryBrowser();
  await browser.load();
  return browser;
};
const labels = (browser: InstanceType<typeof FoundryBrowser>) =>
  browser.lines.map((l) =>
    l.kind === 'node' ? l.node.label : l.kind === 'row' ? l.row.name : '+',
  );
const node = (browser: InstanceType<typeof FoundryBrowser>, label: string) => {
  const line = browser.lines.find(
    (l) => l.kind === 'node' && l.node.label === label,
  );
  if (line?.kind !== 'node') throw new Error(`${label} isn't drawn`);
  return line.node;
};

describe('FoundryBrowser', () => {
  it('reads a world by itself once, also when the read fails', async () => {
    api.packs.mockRejectedValue(new Error('no answer'));
    const browser = new FoundryBrowser();
    browser.loadOnce();
    await vi.waitFor(() => expect(browser.loading).toBe(false));
    browser.loadOnce();
    expect(api.packs).toHaveBeenCalledTimes(1);
    expect(browser.error).toBe('no answer');
  });

  it("drops one world's list and ticks when another is picked", async () => {
    const browser = await read();
    browser.tick(browser.rows, true);
    api.status.clients = [world('one'), world('two')];
    const other = new FoundryBrowser();
    Object.assign(other, { clientId: 'one' });
    await other.load();
    other.tick(other.rows, true);
    other.clientId = 'two';
    api.packs.mockRejectedValue(new Error('no answer'));
    await other.load();
    expect([other.rows.length, other.picked.size]).toEqual([0, 0]);
  });

  it('keeps what was opened by hand when a filter comes and goes', async () => {
    const browser = await read();
    expect(labels(browser)).toEqual(['Books']);
    browser.toggle(node(browser, 'Books').key, true);
    browser.toggle(node(browser, 'Gear').key, true);
    browser.filter.pack = 'mod.spells';
    expect(labels(browser)).toEqual([
      'Books',
      'Spells',
      '1st Level',
      'Alarm',
      'Bless',
      'Wish',
    ]);
    browser.toggle(node(browser, '1st Level').key, false);
    expect(labels(browser)).toEqual(['Books', 'Spells', '1st Level', 'Wish']);
    browser.reset();
    expect(labels(browser)).toEqual(['Books', 'Gear', 'Lamp', 'Spells']);
  });

  it('ticks only what a filter shows, and keeps ticks it hides', async () => {
    const browser = await read();
    browser.filter.query = 'alarm';
    browser.tick(node(browser, 'Books').all, true);
    browser.filter.query = 'lamp';
    browser.tick(node(browser, 'Books').all, true);
    expect(browser.pickedRows.map((r) => r.name).sort()).toEqual([
      'Alarm',
      'Lamp',
    ]);
  });
});

describe('CatalogTree', () => {
  it('has a box on every level and one way to open a document', async () => {
    const browser = await read();
    browser.filter.pack = 'mod.spells';
    browser.tick([ROWS['mod.spells'][0]], true);
    const { body } = render(CatalogTree, {
      props: { browser, checks: [new SiteCheck()] },
    });
    expect(actionTags(body, 'tick-node').length).toBe(3);
    expect(actionTags(body, 'tick-row').length).toBe(3);
    expect(actionTags(body, 'open-in-foundry').length).toBe(3);
    expect(
      actionTags(body, 'tick-row').filter((t) => /\schecked/.test(t)).length,
    ).toBe(1);
    expect(hasAction(body, 'show-more')).toBe(false);
  });
});
