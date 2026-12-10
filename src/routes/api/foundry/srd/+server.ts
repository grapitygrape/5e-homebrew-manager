/**
 * POST /api/foundry/srd { refs } — 5etools tags for dnd5e's own spells and
 * creatures, by uuid, from this server's 5etools data. `refs` is what the
 * bridge's `dehydrate` sends as `srd`.
 */
import { json } from '@sveltejs/kit';
import { apiHandler, parseJsonObject } from '#lib/server/http.ts';
import { isObj } from '#lib/util.ts';
import { srdTags } from '#lib/services/srd-service.ts';
import type { SrdRef } from '#lib/engine/foundry/srd.ts';

export const POST = apiHandler(async ({ request }) => {
  const body = await parseJsonObject(request, 'an object with "refs"');
  const refs = isObj(body.refs) ? (body.refs as Record<string, SrdRef>) : {};
  return json(await srdTags(refs));
});
