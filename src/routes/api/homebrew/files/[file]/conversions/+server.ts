/**
 * /api/homebrew/files/[file]/conversions — the Builder conversion wizard's
 * run log for a brew, kept in the app data folder
 * (services/conversion-runs-service.ts).
 *
 *   GET          → { runs }   newest first
 *   PUT { run }  → { ok }     write a run, over its earlier copy
 */
import { json } from '@sveltejs/kit';
import { apiHandler, badRequest, parseJsonObject } from '#lib/server/http.ts';
import {
  listConversionRuns,
  saveConversionRun,
} from '#lib/services/conversion-runs-service.ts';
import { readConversionRun } from '#lib/engine/conversion-runs.ts';
import { errorText } from '#lib/util.ts';

export const GET = apiHandler(async ({ params }) =>
  json({ runs: await listConversionRuns(params.file ?? '') }),
);

export const PUT = apiHandler(async ({ params, request }) => {
  const body = await parseJsonObject(request);
  const run = readConversionRun(body.run);
  if (!run) throw badRequest('Expected { run }.');
  try {
    await saveConversionRun(params.file ?? '', run);
    return json({ ok: true });
  } catch (e) {
    throw badRequest(errorText(e));
  }
});
