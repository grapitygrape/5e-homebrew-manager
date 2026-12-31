/**
 * The bridge module's rules for copying an export's pictures into Foundry
 * (foundry-homebrew-bridge/scripts/lib/pictures.js): what is accepted, what is
 * left alone, one failure not stopping the rest, and answering in time.
 */
import { describe, it, expect } from 'vitest';
import {
  BusySiteError,
  copyBatch,
  fetchAddress,
  fileSet,
  MAX_PICTURE_BYTES,
  PICTURE_FOLDER,
  pictureKind,
  pictureProblem,
  SaveError,
} from '../../../../foundry-homebrew-bridge/scripts/lib/pictures.js';
import { BRIDGE_FEATURES } from '../foundry/types.ts';
import { IMPORT_FOLDER } from '../json-renderer/foundry/index.ts';
import { picturePath } from '../json-renderer/foundry/dnd5e/picture-marks.ts';
import { readFileSync } from 'node:fs';

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const PNG = bytes('\x89PNG\r\n\x1a\n and the rest');
const url = 'https://art.example.com/ring.png';
const path = (name: string) => `${PICTURE_FOLDER}/${name}.png`;
const picture = (name: string) => ({
  url: `https://art.example.com/${name}.png`,
  path: path(name),
});

/** Copies into a pretend folder, noting what was fetched and saved. */
function fakeIo(fetchPicture?: (url: string) => Promise<Uint8Array>) {
  const fetched: string[] = [];
  const saved: string[] = [];
  return {
    fetched,
    saved,
    existing: new Set<string>(),
    fetch: async (address: string) => {
      fetched.push(address);
      return fetchPicture ? fetchPicture(address) : PNG;
    },
    save: async (to: string) => {
      saved.push(to);
    },
  };
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

describe('what the bridge takes', () => {
  it('takes the paths the exporter makes', () => {
    expect(IMPORT_FOLDER).toBe(PICTURE_FOLDER);
    for (const address of [
      url,
      'https://art.example.com/A%20Moss%20Ring%20(big).JPG',
      `https://art.example.com/${'long'.repeat(60)}.webp`,
      'https://art.example.com/%E2%9C%A8.gif',
    ])
      expect(pictureProblem({ url: address, path: picturePath(address) })).toBe(
        '',
      );
  });

  it.each([
    'assets/item-imports/../../worlds/ring.png',
    'assets/item-imports/more/ring.png',
    'assets/item-imports/%2e%2e%2fring.png',
    'assets/item-imports/..\\ring.png',
    'assets/other/ring.png',
    '/assets/item-imports/ring.png',
    'assets/item-imports/ring.svg',
    'assets/item-imports/ring.js',
    'assets/item-imports/ring.png.html',
    'assets/item-imports/ring.png\n',
    'assets/item-imports/.png',
    'assets/item-imports/',
    '',
  ])('refuses the path %s', (bad) => {
    expect(pictureProblem({ url, path: bad })).toMatch(/isn't a picture file/);
  });

  it.each([
    'file:///C:/ring.png',
    'data:image/png;base64,AAAA',
    'javascript:alert(1)',
    'ftp://art.example.com/ring.png',
    'ring.png',
    '',
  ])('refuses the address %s', (bad) => {
    expect(pictureProblem({ url: bad, path: path('ring') })).toMatch(
      /no web address/,
    );
  });

  it('refuses an entry with nothing in it', () => {
    expect(pictureProblem({})).not.toBe('');
    expect(pictureProblem()).not.toBe('');
  });

  it('knows a picture by its first bytes, not its name', () => {
    expect(pictureKind(PNG)).toBe('png');
    expect(pictureKind(bytes('\xff\xd8\xff\xe0 jpeg'))).toBe('jpeg');
    expect(pictureKind(bytes('GIF89a...'))).toBe('gif');
    expect(pictureKind(bytes('RIFF\n\0\0\0WEBPVP8 '))).toBe('webp');
    expect(pictureKind(bytes('\0\0\0 ftypavif\0\0\0\0'))).toBe('avif');
    expect(pictureKind(bytes('BM\x46\0\0\0\0\0\0\0'))).toBe('bmp');
    expect(pictureKind(bytes('<!doctype html><p>Not found'))).toBeUndefined();
    expect(pictureKind(bytes('<svg xmlns="x"></svg>'))).toBeUndefined();
    expect(pictureKind(bytes(''))).toBeUndefined();
  });

  it("goes past GitHub's own pages to the file", () => {
    const raw =
      'https://raw.githubusercontent.com/someone/book/main/img/a%20b.png';
    expect(
      fetchAddress('https://github.com/someone/book/raw/main/img/a%20b.png'),
    ).toBe(raw);
    expect(
      fetchAddress(
        'https://github.com/someone/book/blob/main/img/a%20b.png?raw=true',
      ),
    ).toBe(raw);
    expect(fetchAddress(url)).toBe(url);
  });
});

describe('copyBatch', () => {
  it('copies what is missing and leaves alone what is there', async () => {
    const io = fakeIo();
    // As Foundry lists them: encoded, in any case.
    io.existing = fileSet([`${PICTURE_FOLDER}/Moss%2Dring.PNG`]);
    const out = await copyBatch(
      [picture('moss-ring'), picture('fern-cloak'), picture('fern-cloak')],
      io,
    );
    expect(out).toEqual({
      copied: [path('fern-cloak')],
      present: [path('moss-ring')],
      failed: [],
      left: [],
    });
    expect(io.fetched).toEqual(['https://art.example.com/fern-cloak.png']);
    expect(io.saved).toEqual([path('fern-cloak')]);
  });

  it('goes on past the ones that fail, and saves none of them', async () => {
    const big = new Uint8Array(MAX_PICTURE_BYTES + 1);
    big.set(PNG);
    const io = fakeIo(async (address) => {
      if (address.includes('gone')) throw new Error('its site answered 404');
      if (address.includes('page')) return bytes('<html>Sign in</html>');
      if (address.includes('empty')) return bytes('');
      if (address.includes('huge')) return big;
      return PNG;
    });
    const out = await copyBatch(
      [
        picture('gone'),
        picture('page'),
        picture('empty'),
        picture('huge'),
        { url, path: 'assets/other/ring.png' },
        null as never,
        picture('good'),
      ],
      io,
    );
    expect(out.copied).toEqual([path('good')]);
    expect(io.saved).toEqual([path('good')]);
    const why = Object.fromEntries(
      out.failed.map((f: { name: string; error: string }) => [f.name, f.error]),
    );
    expect(why[path('gone')]).toBe('its site answered 404');
    expect(why[path('page')]).toBe("isn't a picture");
    expect(why[path('empty')]).toBe('is empty');
    expect(why[path('huge')]).toBe('is larger than 15 MB');
    expect(why['assets/other/ring.png']).toMatch(/isn't a picture file/);
    expect(out.left).toEqual([]);
  });

  it('fetches only a few at once', async () => {
    let now = 0;
    let most = 0;
    const io = fakeIo(async () => {
      most = Math.max(most, ++now);
      await sleep(2);
      now--;
      return PNG;
    });
    const many = Array.from({ length: 20 }, (_, i) => picture(`p-${i}`));
    const out = await copyBatch(many, io, { parallel: 3 });
    expect(out.copied).toHaveLength(20);
    expect(most).toBe(3);
  });

  it('answers in time with what is left, and picks it up on the next call', async () => {
    const running = new Map<string, Promise<void>>();
    let release = () => {};
    const slow = new Promise<void>((done) => (release = done));
    const io = fakeIo(async (address) => {
      if (address.includes('slow')) await slow;
      return PNG;
    });
    const asked = [picture('slow'), picture('quick'), picture('later')];
    const first = await copyBatch(
      asked,
      { ...io, running },
      { parallel: 1, answerAfterMs: 20 },
    );
    expect(first).toEqual({
      copied: [],
      present: [],
      failed: [],
      left: asked.map((p) => p.path),
    });
    const next = copyBatch(asked, { ...io, running }, { parallel: 2 });
    release();
    expect((await next).copied.sort()).toEqual(asked.map((p) => p.path).sort());
    // The slow one was waited for, not fetched again.
    expect(io.fetched.filter((u) => u.includes('slow'))).toHaveLength(1);
    expect(running.size).toBe(0);
  });

  it('starts nothing once its time is up', async () => {
    const io = fakeIo();
    const out = await copyBatch([picture('a')], {
      ...io,
      started: Date.now() - 7000,
    });
    expect(out.left).toEqual([path('a')]);
    expect(io.fetched).toEqual([]);
  });

  it('leaves a site alone once it asks for fewer requests', async () => {
    const io = fakeIo(async (address) => {
      if (address.includes('art.')) throw new BusySiteError('try later');
      return PNG;
    });
    const other = {
      url: 'https://pictures.example.org/d.png',
      path: path('d'),
    };
    const out = await copyBatch(
      [picture('a'), picture('b'), picture('c'), other],
      io,
      { parallel: 1 },
    );
    expect(out.failed.map((f: { error: string }) => f.error)).toEqual([
      'try later',
      'try later',
      'try later',
    ]);
    expect(out.copied).toEqual([path('d')]);
    expect(io.fetched).toHaveLength(2);
  });

  it("stops trying when Foundry can't save any", async () => {
    const io = fakeIo();
    let tries = 0;
    const out = await copyBatch(
      Array.from({ length: 9 }, (_, i) => picture(`p-${i}`)),
      {
        ...io,
        save: async () => {
          tries++;
          throw new SaveError("Foundry couldn't save it");
        },
      },
      { parallel: 1 },
    );
    expect(tries).toBe(3);
    expect(out.failed).toHaveLength(9);
  });
});

describe('the bridge', () => {
  it('advertises pictureCopy from 1.17.0', () => {
    const module = (file: string) =>
      readFileSync(
        new URL(`../../../../foundry-homebrew-bridge/${file}`, import.meta.url),
        'utf8',
      );
    const features = /const FEATURES = \[(.*)\]/.exec(
      module('scripts/bridge.js'),
    );
    expect(features?.[1]).toContain(`'${BRIDGE_FEATURES.pictureCopy}'`);
    const [major, minor] = JSON.parse(module('module.json')).version.split('.');
    expect(Number(major) * 1000 + Number(minor)).toBeGreaterThanOrEqual(1017);
  });
});
