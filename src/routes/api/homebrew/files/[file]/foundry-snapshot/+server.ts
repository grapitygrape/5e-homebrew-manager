/**
 * /api/homebrew/files/[file]/foundry-snapshot — a built source's saved
 * Foundry version, kept in the app data folder (services/foundry-snapshot.ts).
 *
 *   POST { files: [{ name, text }] } → { dir }   replace the saved version
 */
import { json } from '@sveltejs/kit';
import { apiHandler, badRequest, parseJsonObject } from '#lib/server/http.ts';
import { writeFoundrySnapshot, type SnapshotFileText } from '#lib/services/foundry-snapshot.ts';
import { errorText, isObj } from '#lib/util.ts';

export const POST = apiHandler(async ({ params, request }) => {
  const body = await parseJsonObject(request);
  const files = body.files;
  if (!Array.isArray(files) || !files.every((f) => isObj(f) && typeof f.name === 'string' && typeof f.text === 'string'))
    throw badRequest('Expected { files: [{ name, text }] }.');
  try {
    return json(await writeFoundrySnapshot(params.file ?? '', files as SnapshotFileText[]));
  } catch (e) {
    throw badRequest(errorText(e));
  }
});
