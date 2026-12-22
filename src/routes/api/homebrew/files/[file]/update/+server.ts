/**
 * /api/homebrew/files/[file]/update - "Update from repo" for one brew
 * (services/brew-update-service.ts).
 *
 *   POST { action: 'save', expected, text }        → { ok }
 *   POST { action: 'undo', expected }              → { ok }
 *   POST { action: 'replace', folder, repoFile }   → { done, errors }
 *
 * `expected` is the text the caller last saw; a file that differs is left alone.
 */
import { json } from '@sveltejs/kit';
import { apiHandler, badRequest, parseJsonObject } from '#lib/server/http.ts';
import {
  replaceWithRepoCopy,
  saveBrewUpdate,
  undoBrewUpdate,
} from '#lib/services/brew-update-service.ts';
import { errorText } from '#lib/util.ts';

export const POST = apiHandler(async ({ params, request }) => {
  const file = params.file ?? '';
  const { action, expected, text, folder, repoFile } =
    await parseJsonObject(request);
  try {
    if (action === 'replace') {
      const result = await replaceWithRepoCopy(
        file,
        String(folder ?? ''),
        String(repoFile ?? ''),
      );
      return json(result, { status: result.done.length ? 200 : 502 });
    }
    if (typeof expected !== 'string') throw new Error('Expected { expected }.');
    if (action === 'undo') await undoBrewUpdate(file, expected);
    else if (action === 'save' && typeof text === 'string')
      await saveBrewUpdate(file, expected, text);
    else throw new Error('Expected action "save", "undo" or "replace".');
    return json({ ok: true });
  } catch (e) {
    throw badRequest(errorText(e));
  }
});
