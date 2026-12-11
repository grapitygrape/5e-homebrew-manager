/**
 * /api/homebrew/files/[file]/drafts — the prose drafts kept for a brew in
 * the homebrew repo's `_drafts` folder (services/drafts-service.ts).
 *
 *   GET            → { drafts }       newest first
 *   POST { records, prose } → { file }
 *   PUT  { renames }        → { rewritten }
 */
import { json } from '@sveltejs/kit';
import { apiHandler, badRequest, parseJsonObject } from '#lib/server/http.ts';
import {
  listDrafts,
  renameDraftRecords,
  writeDraft,
} from '#lib/services/drafts-service.ts';
import type { DraftRecord, DraftRename } from '#lib/engine/drafts.ts';
import { errorText } from '#lib/util.ts';

export const GET = apiHandler(async ({ params }) =>
  json({ drafts: await listDrafts(params.file ?? '') }),
);

export const POST = apiHandler(async ({ params, request }) => {
  const body = await parseJsonObject(request);
  if (!Array.isArray(body.records) || typeof body.prose !== 'string')
    throw badRequest('Expected { records, prose }.');
  try {
    const file = await writeDraft(
      params.file ?? '',
      body.records as DraftRecord[],
      body.prose,
    );
    return json({ file });
  } catch (e) {
    throw badRequest(errorText(e));
  }
});

export const PUT = apiHandler(async ({ params, request }) => {
  const body = await parseJsonObject(request);
  if (!Array.isArray(body.renames)) throw badRequest('Expected { renames }.');
  try {
    const rewritten = await renameDraftRecords(
      params.file ?? '',
      body.renames as DraftRename[],
    );
    return json({ rewritten });
  } catch (e) {
    throw badRequest(errorText(e));
  }
});
