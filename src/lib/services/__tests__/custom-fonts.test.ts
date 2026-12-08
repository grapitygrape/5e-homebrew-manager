import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  fetchFonts,
  isWoff2,
  parseMegaLink,
} from '../../../../deploy-modules/custom-fonts/fetch-fonts.mjs';
import { REPO_DEFAULTS_URL } from '../setup-defaults.ts';

const GIST = 'https://gist.example/raw/config.json';

/** A minimal whole WOFF2: signature, flavor, then the total length. */
function woff2(tag: string): Buffer {
  const buf = Buffer.alloc(32);
  buf.write('wOF2', 0, 'latin1');
  buf.writeUInt32BE(buf.length, 8);
  buf.write(tag, 16, 'latin1');
  return buf;
}

const b64url = (b: Buffer) =>
  b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** A file as MEGA stores it: a link with its key, encrypted attributes and bytes. */
function megaFile(id: string, name: string, bytes: Buffer) {
  const raw = crypto.randomBytes(32);
  const { key, iv } = parseMegaLink(`https://mega.nz/file/${id}#${b64url(raw)}`)!;
  const attrText = Buffer.from(`MEGA${JSON.stringify({ n: name })}`);
  const attr = Buffer.concat([attrText, Buffer.alloc(16 - (attrText.length % 16))]);
  const cbc = crypto.createCipheriv('aes-128-cbc', key, Buffer.alloc(16));
  cbc.setAutoPadding(false);
  const ctr = crypto.createCipheriv('aes-128-ctr', key, iv);
  return {
    link: `https://mega.nz/file/${id}#${b64url(raw)}`,
    at: b64url(Buffer.concat([cbc.update(attr), cbc.final()])),
    data: Buffer.concat([ctr.update(bytes), ctr.final()]),
  };
}

/** A fetch keyed by URL (and, for MEGA's API, by the file id asked for). */
function fakeFetch(routes: Record<string, unknown>, calls: string[] = []) {
  const fake = async (url: string, init?: { body?: string }) => {
    const key = init?.body ? `${url} ${JSON.parse(init.body)[0].p}` : url;
    calls.push(key);
    if (!(key in routes)) throw new Error('HTTP 404');
    const body = routes[key];
    return {
      json: async () => body,
      arrayBuffer: async () => body as Buffer,
    };
  };
  // Only json() and arrayBuffer() are read.
  return fake as unknown as typeof fetch;
}

let fontsDir: string;
beforeEach(async () => {
  fontsDir = path.join(await mkdtemp(path.join(tmpdir(), 'hbm-fonts-')), 'fonts');
});
afterEach(async () => {
  await rm(path.dirname(fontsDir), { recursive: true, force: true });
});

describe('fetchFonts', () => {
  it('downloads Sovereignty from MEGA, named by the file and not the gist key', async () => {
    const bold = megaFile('boldId', 'sovereignty-bold.woff2', woff2('bold'));
    const black = megaFile('blackId', 'sovereignty-black.woff2', woff2('black'));
    const fetchImpl = fakeFetch({
      // The keys are swapped, as they once were in the real gist.
      [GIST]: { fonts: { bold: black.link, black: bold.link } },
      'https://g.api.mega.co.nz/cs boldId': [{ g: 'https://dl/bold', at: bold.at }],
      'https://g.api.mega.co.nz/cs blackId': [{ g: 'https://dl/black', at: black.at }],
      'https://dl/bold': bold.data,
      'https://dl/black': black.data,
      'http://foundry/fonts/modesto-condensed/modesto-condensed.woff2': woff2('m'),
      'http://foundry/fonts/modesto-condensed/modesto-condensed-bold.woff2': woff2('mb'),
    });

    const result = await fetchFonts({ fontsDir, gistUrl: GIST, foundryUrls: ['http://foundry/'], fetchImpl });

    expect(result.complete).toBe(true);
    expect(readFileSync(path.join(fontsDir, 'sovereignty-bold.woff2'))).toEqual(woff2('bold'));
    expect(readFileSync(path.join(fontsDir, 'sovereignty-black.woff2'))).toEqual(woff2('black'));
    expect(readFileSync(path.join(fontsDir, 'modesto-condensed-bold.woff2'))).toEqual(woff2('mb'));
  });

  it('never replaces a font already there, and skips the network when nothing is missing', async () => {
    mkdirSync(fontsDir, { recursive: true });
    for (const name of [
      'sovereignty-bold.woff2',
      'sovereignty-black.woff2',
      'modesto-condensed.woff2',
      'modesto-condensed-bold.woff2',
    ])
      writeFileSync(path.join(fontsDir, name), 'mine');
    const calls: string[] = [];

    const result = await fetchFonts({
      fontsDir,
      gistUrl: GIST,
      foundryUrls: ['http://foundry'],
      fetchImpl: fakeFetch({}, calls),
    });

    expect(result.complete).toBe(true);
    expect(calls).toEqual([]);
    expect(readFileSync(path.join(fontsDir, 'sovereignty-bold.woff2'), 'utf8')).toBe('mine');
  });

  it('keeps what it fetched and reports the rest when a source is down', async () => {
    const fetchImpl = fakeFetch({
      'http://up/fonts/modesto-condensed/modesto-condensed.woff2': woff2('m'),
      'http://up/fonts/modesto-condensed/modesto-condensed-bold.woff2': Buffer.from('<html>login</html>'),
    });

    const result = await fetchFonts({ fontsDir, gistUrl: GIST, foundryUrls: ['http://down', 'http://up'], fetchImpl });

    expect(result.complete).toBe(false);
    expect(existsSync(path.join(fontsDir, 'modesto-condensed.woff2'))).toBe(true);
    expect(existsSync(path.join(fontsDir, 'modesto-condensed-bold.woff2'))).toBe(false);
    expect(result.lines.join('\n')).toMatch(/defaults gist/);
    expect(result.lines.join('\n')).toMatch(/modesto-condensed-bold\.woff2: no Foundry install answered/);
  });

  it('refuses a MEGA file whose name is not a known font', async () => {
    const other = megaFile('x', '../evil.woff2', woff2('x'));
    const fetchImpl = fakeFetch({
      [GIST]: { fonts: { bold: other.link } },
      'https://g.api.mega.co.nz/cs x': [{ g: 'https://dl/x', at: other.at }],
      'https://dl/x': other.data,
    });

    const result = await fetchFonts({ fontsDir, gistUrl: GIST, foundryUrls: [], fetchImpl });

    expect(result.lines.join('\n')).toMatch(/Skipped a MEGA file named "\.\.\/evil\.woff2"/);
    expect(existsSync(path.join(path.dirname(fontsDir), 'evil.woff2'))).toBe(false);
  });
});

describe('isWoff2', () => {
  it('needs the signature and the length its header records', () => {
    expect(isWoff2(woff2('a'))).toBe(true);
    expect(isWoff2(woff2('a').subarray(0, 20))).toBe(false);
    expect(isWoff2(Buffer.from('wOFF'.padEnd(32, '\0')))).toBe(false);
  });
});

it('the module fetches from the same gist setup reads', () => {
  const module = JSON.parse(
    readFileSync(new URL('../../../../deploy-modules/custom-fonts/module.json', import.meta.url), 'utf8'),
  );
  expect(module.entries[0].args).toEqual([REPO_DEFAULTS_URL]);
});
