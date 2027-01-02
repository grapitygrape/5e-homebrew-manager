/** Tests for local-copy-service: official and homebrew entries found for Foundry documents. */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CatalogRow } from '#lib/engine/foundry/types.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';
import { setConfigProvider } from '../config.ts';
import { resetDataSource } from '../datasource.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { findLocalCopies, resolveLocalCopy } from '../local-copy-service.ts';

let root = '';
const write = async (rel: string, data: unknown) => {
  const file = path.join(root, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data));
};
const feat = (name: string, source: string, rest: object = {}) => ({
  name,
  source,
  entries: ['Text.'],
  ...rest,
});

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-local-copy-'));
  await write('data/feats.json', {
    feat: [feat('Lucky Star', 'PHB'), feat('Iron Will', 'XPHB')],
  });
  await write('data/optionalfeatures.json', { optionalfeature: [] });
  await write('data/class/index.json', {});
  await write('data/books.json', {
    book: [{ name: 'The First Handbook', source: 'PHB' }],
  });
  await write('homebrew/Me; Brew.json', {
    _meta: {
      sources: [{ json: 'MyBrew', abbreviation: 'MB', full: 'My Brew' }],
    },
    feat: [
      feat('Lucky Star', 'MyBrew'),
      {
        name: 'Steel Will',
        source: 'MyBrew',
        _copy: { name: 'Iron Will', source: 'XPHB' },
      },
    ],
  });
  await write('hbm-config.json', {
    data: { path: path.join(root, 'data') },
    homebrew: { path: path.join(root, 'homebrew') },
  });
  const provider = createFileConfigProvider(path.join(root, 'hbm-config.json'));
  await provider.refresh();
  setConfigProvider(provider);
  resetDataSource();
});
afterEach(async () => {
  setConfigProvider(nodeConfigProvider);
  resetDataSource();
  await rm(root, { recursive: true, force: true });
});

const row = (
  name: string,
  book?: string,
): { row: CatalogRow; packageId: string } => ({
  row: {
    uuid: `${name}|${book}`,
    name,
    doc: 'Item',
    type: 'feat',
    source: 'x',
    book,
  },
  packageId: 'mod',
});

it('finds the entry of the same book, official or homebrew, and nothing for another', async () => {
  const asked = [
    row('Lucky Star', 'The First Handbook'),
    row('Lucky Star', 'My Brew'),
    row('Lucky Star', 'Elsewhere'),
    row('Lucky Star'),
    row('No Such Feat'),
  ];
  const found = await findLocalCopies(asked);
  expect(asked.map(({ row: r }) => found[r.uuid].map((c) => c.source))).toEqual(
    [['PHB'], ['MyBrew'], [], ['MyBrew', 'PHB'], []],
  );
});

it("carries out an entry's _copy before it's compared", async () => {
  const asked = row('Steel Will', 'MB');
  const [copy] = (await findLocalCopies([asked]))[asked.row.uuid];
  const { entity } = await resolveLocalCopy(copy);
  expect(entity).toMatchObject({
    name: 'Steel Will',
    source: 'MyBrew',
    entries: ['Text.'],
  });
});
