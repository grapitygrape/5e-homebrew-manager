/**
 * lib/pictures.js — the pure half of copying an export's pictures into
 * Foundry's data folder (scripts/pictures.js does the fetching and saving).
 *
 * The addresses come from homebrew files anyone may have written, so what is
 * accepted is narrow: web addresses only, one folder only, plain file names,
 * and files whose first bytes are those of a picture. SVG is left out, since
 * it can carry script.
 *
 * A command has to answer inside the manager's 15 seconds. `copyBatch` stops
 * starting pictures before then and answers with the ones it didn't finish as
 * `left`, for the manager to ask for again.
 *
 * No `game`, `ui` or `document` here: the manager's tests import it.
 */

/** Where the copies go. The exporter names the same folder. */
export const PICTURE_FOLDER = 'assets/item-imports';

/** The largest picture taken, in bytes. */
export const MAX_PICTURE_BYTES = 15 * 1024 * 1024;

/** Said of a picture over `MAX_PICTURE_BYTES`. */
export const TOO_LARGE = `is larger than ${MAX_PICTURE_BYTES / 1024 / 1024} MB`;

export const COPY_LIMITS = {
  /** Pictures fetched at once. */
  parallel: 4,
  /** No picture is started after this long. */
  startForMs: 6000,
  /** The answer goes back after this long, whatever is still running. */
  answerAfterMs: 11000,
  /** Pictures Foundry fails to save before the rest aren't tried. */
  saveFailures: 3,
};

const PLAIN_PATH =
  /^assets\/item-imports\/[a-z0-9][a-z0-9-]{0,99}\.(?:apng|avif|bmp|gif|jpe?g|png|webp)$/;

/**
 * What's wrong with a picture the manager asked for, or '' when nothing is.
 * @param {{ url?: unknown, path?: unknown }} picture
 */
export function pictureProblem({ url, path } = {}) {
  if (typeof path !== 'string' || !PLAIN_PATH.test(path))
    return `isn't a picture file in ${PICTURE_FOLDER}`;
  let address;
  try {
    address = new URL(String(url));
  } catch {
    return 'has no web address';
  }
  if (!['http:', 'https:'].includes(address.protocol))
    return 'has no web address';
  return '';
}

/**
 * The address to fetch. GitHub's own pages (`/raw/`, `/blob/`) don't let
 * another site read them, but the host they lead to does.
 * @param {string} url
 */
export function fetchAddress(url) {
  const { protocol, hostname, pathname } = new URL(url);
  const file = /^\/([^/]+)\/([^/]+)\/(?:raw|blob)\/(.+)$/.exec(pathname);
  if (protocol !== 'https:' || hostname !== 'github.com' || !file) return url;
  return `https://raw.githubusercontent.com/${file[1]}/${file[2]}/${file[3]}`;
}

/**
 * The kind of picture some bytes are, from how they start; undefined when
 * they aren't one (an error page, an SVG).
 * @param {Uint8Array} bytes
 */
export function pictureKind(bytes) {
  const text = String.fromCharCode(...bytes.subarray(0, 40));
  if (text.startsWith('\x89PNG\r\n\x1a\n')) return 'png';
  if (text.startsWith('\xff\xd8\xff')) return 'jpeg';
  if (/^GIF8[79]a/.test(text)) return 'gif';
  if (/^RIFF[^]{4}WEBP/.test(text)) return 'webp';
  if (/^[^]{4}ftyp/.test(text) && /avi[fs]/.test(text.slice(8))) return 'avif';
  // "BM", then the file's size, then four zeros.
  if (/^BM[^]{4}\0{4}/.test(text)) return 'bmp';
  return undefined;
}

/** The files in a folder listing, as `copyBatch` compares them. Foundry lists
 * them encoded, and Windows sees two names that differ in case as one. */
export function fileSet(files) {
  return new Set(
    (files ?? []).map((f) => {
      try {
        return decodeURIComponent(f).toLowerCase();
      } catch {
        return String(f).toLowerCase();
      }
    }),
  );
}

/** Thrown by `save`: Foundry couldn't store the file. */
export class SaveError extends Error {}

/** Thrown by `fetch`: the site asked for fewer requests. */
export class BusySiteError extends Error {}

const wait = (ms) => {
  let timer;
  const done = new Promise((resolve) => (timer = setTimeout(resolve, ms)));
  return { done, stop: () => clearTimeout(timer) };
};

/**
 * Copy pictures, a few at a time. One that fails is reported and the rest go
 * on. `running` holds the copies in progress by path, kept between calls: a
 * picture still being copied when its answer went back is waited for by the
 * next call, not started twice.
 * @param {{ url: string, path: string }[]} pictures
 * @param {{
 *   existing: Set<string>,
 *   fetch: (url: string) => Promise<Uint8Array>,
 *   save: (path: string, bytes: Uint8Array) => Promise<void>,
 *   running?: Map<string, Promise<void>>,
 *   started?: number,
 * }} io `existing` is from `fileSet`; `started` is when the command arrived
 * @param {Partial<typeof COPY_LIMITS>} [limits]
 * @returns {Promise<{ copied: string[], present: string[], failed: { name: string, error: string }[], left: string[] }>}
 *   paths; a failure's `name` is its path
 */
export async function copyBatch(pictures, io, limits = {}) {
  const { parallel, startForMs, answerAfterMs, saveFailures } = {
    ...COPY_LIMITS,
    ...limits,
  };
  const running = io.running ?? new Map();
  const started = io.started ?? Date.now();
  const copied = [];
  const present = [];
  const failed = [];
  /** @type {Map<string, string>} path → address, not settled yet */
  const waiting = new Map();
  const seen = new Set();
  for (const picture of Array.isArray(pictures) ? pictures : []) {
    const name = String(picture?.path ?? '');
    if (seen.has(name)) continue;
    seen.add(name);
    const error = pictureProblem(picture ?? {});
    if (error) failed.push({ name, error });
    else if (!running.has(name) && io.existing.has(name)) present.push(name);
    else waiting.set(name, String(picture.url));
  }

  /** Sites that asked for fewer requests, with what they said. */
  const busy = new Map();
  let notSaved = 0;
  let answered = false;

  const copy = async (path, url) => {
    const address = fetchAddress(url);
    const { host } = new URL(address);
    if (busy.has(host)) throw new Error(busy.get(host));
    if (notSaved >= saveFailures && !copied.length)
      throw new Error("Foundry couldn't save the pictures before it");
    try {
      const bytes = await io.fetch(address);
      if (!bytes.length) throw new Error('is empty');
      if (bytes.length > MAX_PICTURE_BYTES) throw new Error(TOO_LARGE);
      if (!pictureKind(bytes)) throw new Error("isn't a picture");
      await io.save(path, bytes);
    } catch (err) {
      if (err instanceof BusySiteError) busy.set(host, err.message);
      if (err instanceof SaveError) notSaved++;
      throw err;
    }
  };

  const queue = [...waiting];
  const work = async () => {
    while (queue.length && !answered && Date.now() - started < startForMs) {
      const [path, url] = queue.shift();
      let job = running.get(path);
      if (!job) {
        job = copy(path, url).finally(() => running.delete(path));
        running.set(path, job);
      }
      let error = null;
      try {
        await job;
      } catch (err) {
        error = err?.message || String(err);
      }
      if (answered) return;
      waiting.delete(path);
      if (error === null) copied.push(path);
      else failed.push({ name: path, error });
    }
  };

  const deadline = wait(Math.max(0, answerAfterMs - (Date.now() - started)));
  await Promise.race([
    Promise.all(Array.from({ length: parallel }, work)),
    deadline.done,
  ]);
  deadline.stop();
  answered = true;
  return { copied, present, failed, left: [...waiting.keys()] };
}
