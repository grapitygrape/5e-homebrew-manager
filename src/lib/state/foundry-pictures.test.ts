/**
 * An export's pictures, from the manager's side (lib/foundry-pictures.ts):
 * asked for in batches until none are left, icons only for the ones that
 * arrived, and one plain line for whatever went wrong.
 */
import { describe, it, expect } from 'vitest';
import { bringPictures, type PictureIo } from '../foundry-pictures.ts';
import type { PictureCopy } from '../engine/foundry/types.ts';
import type { ExportedDocument } from '../engine/json-renderer/foundry/index.ts';

const doc = (name: string, file = name, img?: string) =>
  ({
    name,
    data: { _id: name, name, ...(img && { img }) },
    notes: [],
    picture: {
      url: `https://art.example.com/${file}.png`,
      path: `assets/item-imports/${file}.png`,
    },
  }) as unknown as ExportedDocument;

const pathOf = (file: string) => `assets/item-imports/${file}.png`;

/** A bridge that answers with `answer`, or copies everything. */
function bridge(
  answer?: (pictures: PictureCopy[], call: number) => object,
  features = ['packWrite', 'pictureCopy'],
) {
  const calls: PictureCopy[][] = [];
  const io: PictureIo = {
    bridgeFeatures: async () => features,
    copyPictures: async (_client, pictures) => {
      calls.push(pictures);
      return {
        copied: [],
        present: [],
        failed: [],
        left: [],
        ...(answer
          ? answer(pictures, calls.length)
          : { copied: pictures.map((p) => p.path) }),
      };
    },
  };
  return { io, calls };
}

describe('bringPictures', () => {
  it('sets the icon of each document, copying a shared picture once', async () => {
    const { io, calls } = bridge();
    const docs = [doc('Moss Ring', 'ring'), doc('Fern Ring', 'ring')];
    expect(await bringPictures(docs, 'c1', io)).toBe('');
    expect(calls).toEqual([
      [{ url: 'https://art.example.com/ring.png', path: pathOf('ring') }],
    ]);
    expect(docs.map((d) => d.data.img)).toEqual([
      pathOf('ring'),
      pathOf('ring'),
    ]);
  });

  it('counts a picture already in Foundry as there', async () => {
    const { io } = bridge((p) => ({ present: p.map((x) => x.path) }));
    const docs = [doc('ring')];
    expect(await bringPictures(docs, 'c1', io)).toBe('');
    expect(docs[0].data.img).toBe(pathOf('ring'));
  });

  it("asks nothing when there's nothing to copy", async () => {
    const { io, calls } = bridge(undefined, []);
    const plain = { name: 'Rope', data: { _id: 'r' }, notes: [] };
    const own = doc('ring', 'ring', 'icons/ring.webp');
    expect(
      await bringPictures(
        [plain as unknown as ExportedDocument, own],
        'c1',
        io,
      ),
    ).toBe('');
    expect(calls).toEqual([]);
    expect(own.data.img).toBe('icons/ring.webp');
  });

  it('works in batches, asking again for what was left', async () => {
    // Each answer settles at most 60.
    const { io, calls } = bridge((p) => ({
      copied: p.slice(0, 60).map((x) => x.path),
      left: p.slice(60).map((x) => x.path),
    }));
    const docs = Array.from({ length: 130 }, (_, i) => doc(`ring-${i}`));
    const seen: number[] = [];
    expect(
      await bringPictures(docs, 'c1', io, (done, total) => {
        expect(total).toBe(130);
        seen.push(done);
      }),
    ).toBe('');
    expect(calls.map((c) => c.length)).toEqual([100, 70, 10]);
    expect(seen).toEqual([0, 60, 120, 130]);
    expect(docs.every((d) => d.data.img)).toBe(true);
  });

  it('keeps the default icon where the copy failed, and says so in one line', async () => {
    const { io } = bridge((p) => ({
      copied: [p[0].path],
      failed: p
        .slice(1)
        .map((x) => ({ name: x.path, error: 'its site answered 404' })),
    }));
    const docs = [
      'Moss Ring',
      'Fern Cloak',
      'Bark Hat',
      'Reed Boots',
      'Leaf Belt',
    ].map((n, i) => doc(n, `p-${i}`));
    expect(await bringPictures(docs, 'c1', io)).toBe(
      "4 of 5 pictures couldn't be copied into Foundry, so they're left out (an item or creature keeps the default art): Fern Cloak (its site answered 404); Bark Hat (its site answered 404); Reed Boots (its site answered 404); 1 more.",
    );
    expect(docs.map((d) => d.data.img)).toEqual([
      pathOf('p-0'),
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('copies nothing with an older bridge, and says what to do', async () => {
    const { io, calls } = bridge(undefined, ['packWrite', 'packLayout']);
    const docs = [doc('ring')];
    const said = await bringPictures(docs, 'c1', io);
    expect(said).toMatch(/older than 1\.17\.0/);
    expect(calls).toEqual([]);
    expect(docs[0].data.img).toBeUndefined();
  });

  it('keeps what arrived when the bridge then stops answering', async () => {
    const { io } = bridge((p, call) => {
      if (call > 1) throw new Error('Foundry did not answer within 15s.');
      return { copied: [p[0].path], left: [p[1].path] };
    });
    const docs = [doc('ring'), doc('cloak')];
    expect(await bringPictures(docs, 'c1', io)).toMatch(
      /^1 of 2 pictures .*: Foundry did not answer within 15s\.$/,
    );
    expect(docs.map((d) => d.data.img)).toEqual([pathOf('ring'), undefined]);
  });

  it('gives up on a bridge that never settles any', async () => {
    const { io, calls } = bridge((p) => ({ left: p.map((x) => x.path) }));
    expect(await bringPictures([doc('ring')], 'c1', io)).toMatch(
      /stopped copying/,
    );
    expect(calls).toHaveLength(8);
  });

  it('never throws, even when the world cannot be asked', async () => {
    const { io } = bridge();
    io.bridgeFeatures = async () => {
      throw new Error('That Foundry world is no longer connected.');
    };
    expect(await bringPictures([doc('ring')], 'c1', io)).toMatch(
      /no longer connected/,
    );
  });
});
