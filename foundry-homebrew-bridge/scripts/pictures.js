/**
 * pictures.js — copy an export's pictures into Foundry's data folder
 * (`pictureCopy`), so its items can use them as icons.
 *
 * It runs in the GM's browser: each picture is fetched from its web address
 * and saved with Foundry's own upload, into `assets/item-imports` and nowhere
 * else. A site that doesn't let other sites read its files can't be copied
 * from. A file already in the folder is never written again: Foundry's upload
 * replaces media without asking, so the folder is listed first.
 *
 * What is accepted, and the pacing, are in lib/pictures.js, pure and tested.
 */

import {
  BusySiteError,
  copyBatch,
  fileSet,
  MAX_PICTURE_BYTES,
  PICTURE_FOLDER,
  SaveError,
  TOO_LARGE,
} from './lib/pictures.js';

const FETCH_TIMEOUT_MS = 20_000;
const SAVE_TIMEOUT_MS = 30_000;

const picker = () => foundry.applications.apps.FilePicker.implementation;

/** Copies in progress, by path, kept between commands (lib `copyBatch`). */
const running = new Map();

/** The files in the picture folder, which is made if it's missing. */
async function listFolder() {
  const browse = () => picker().browse('data', PICTURE_FOLDER);
  try {
    return fileSet((await browse()).files);
  } catch {
    // Not there yet.
  }
  const parts = PICTURE_FOLDER.split('/');
  for (let i = 1; i <= parts.length; i++) {
    try {
      await picker().createDirectory('data', parts.slice(0, i).join('/'));
    } catch {
      // Already there; if it isn't, the listing below says why.
    }
  }
  return fileSet((await browse()).files);
}

/** Read a response, giving up once it passes the size limit. */
async function readLimited(response) {
  if (Number(response.headers.get('content-length')) > MAX_PICTURE_BYTES)
    throw new Error(TOO_LARGE);
  const chunks = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_PICTURE_BYTES) {
      await reader.cancel();
      throw new Error(TOO_LARGE);
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** @param {string} url */
async function fetchPicture(url) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), FETCH_TIMEOUT_MS);
  try {
    let response;
    try {
      response = await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: stop.signal,
      });
    } catch (err) {
      if (stop.signal.aborted) throw err;
      // The browser doesn't say which of the two it was.
      throw new Error("its site can't be reached, or doesn't allow copying");
    }
    if (response.status === 429)
      throw new BusySiteError('its site asked for fewer requests; try later');
    if (!response.ok) throw new Error(`its site answered ${response.status}`);
    return await readLimited(response);
  } catch (err) {
    if (stop.signal.aborted) throw new Error('its site took too long');
    throw err;
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}

/** Save a picture with Foundry's upload, which answers without a path when it fails. */
async function savePicture(path, bytes) {
  const name = path.slice(PICTURE_FOLDER.length + 1);
  let timer;
  const saved = await Promise.race([
    picker().upload(
      'data',
      PICTURE_FOLDER,
      new File([bytes], name),
      {},
      { notify: false },
    ),
    new Promise((resolve) => (timer = setTimeout(resolve, SAVE_TIMEOUT_MS))),
  ]).finally(() => clearTimeout(timer));
  if (!saved?.path) throw new SaveError("Foundry couldn't save it");
  if (!fileSet([saved.path]).has(path))
    throw new SaveError('Foundry saved it somewhere else');
}

/**
 * Copy pictures to their paths. Answers which paths were copied, which were
 * there already (`present`), which failed and why, and which there was no
 * time for (`left`), to be asked for again.
 * @param {{ pictures: { url: string, path: string }[] }} command
 */
export async function copyPictures({ pictures }) {
  const started = Date.now();
  if (!game.user?.can('FILES_UPLOAD') || !game.user?.can('FILES_BROWSE'))
    throw new Error(game.i18n.localize('HM-BRIDGE.err-pictures-permission'));
  return copyBatch(pictures, {
    existing: await listFolder(),
    fetch: fetchPicture,
    save: savePicture,
    running,
    started,
  });
}
