/**
 * lib/api/foundry.ts: what bridge 1.20.0 added is never asked of an older
 * bridge, which would leave part of it undone without a word.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const foundry = vi.hoisted(() => ({
  features: [] as string[],
  command: vi.fn(),
}));
vi.mock('./desktop-shell', () => ({
  foundryAsk: vi.fn(),
  foundryCommand: foundry.command,
  getFoundryBridgeStatus: async () => ({
    connected: true,
    clients: [{ clientId: 'c', features: foundry.features }],
    allowedOrigins: [],
    refused: [],
  }),
}));
vi.mock('./transport', () => ({
  rpc: (desktop: () => unknown) => desktop(),
  fetchOk: vi.fn(),
  postJson: vi.fn(),
}));

const { findFoundryCopies, readFoundryPack, writeFoundryPack } =
  await import('./foundry.ts');

beforeEach(() => {
  foundry.features = ['packWrite'];
  foundry.command.mockReset().mockResolvedValue({ ok: true, written: 1 });
});

describe('a bridge older than 1.20.0', () => {
  it.each([
    [
      'find copies',
      () => findFoundryCopies('c', [{ name: 'Spark', documentName: 'Item' }]),
    ],
    ['read a compendium', () => readFoundryPack('c', 'world.spells', ['a'])],
    [
      'remove documents',
      () => writeFoundryPack('c', 'world.spells', [], undefined, ['a']),
    ],
  ])("isn't asked to %s", async (_what, ask) => {
    await expect(ask()).rejects.toThrow('older than 1.20.0');
    expect(foundry.command).not.toHaveBeenCalled();
  });
});

it("what was found comes with the compendia that couldn't be opened", async () => {
  foundry.features = ['findCopies'];
  const find = () =>
    findFoundryCopies('c', [{ name: 'Spark', documentName: 'Item' }]);
  foundry.command.mockResolvedValue({ ok: true, copies: [], unread: ['Gear'] });
  expect(await find()).toEqual({ copies: [], unread: ['Gear'] });
  foundry.command.mockResolvedValue({ ok: true });
  expect(await find()).toEqual({ copies: [], unread: [] });
});

it('a newer one removes, and an older one is still written to', async () => {
  expect(
    await writeFoundryPack('c', 'world.spells', [{ _id: 'a' }], undefined, []),
  ).toMatchObject({ written: 1 });
  expect(foundry.command).toHaveBeenCalledWith('c', {
    action: 'packWrite',
    pack: 'world.spells',
    documents: [{ _id: 'a' }],
  });
  foundry.features = ['packWrite', 'packRead'];
  const notRemoved = [{ id: 'b', name: 'Gust', error: 'in use' }];
  foundry.command.mockResolvedValue({ ok: true, removed: 1, notRemoved });
  expect(
    await writeFoundryPack('c', 'world.spells', [], undefined, ['a']),
  ).toMatchObject({ removed: 1, notRemoved, failed: [] });
  expect(foundry.command).toHaveBeenCalledWith(
    'c',
    expect.objectContaining({ remove: ['a'] }),
  );
});
