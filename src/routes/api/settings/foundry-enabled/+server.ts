/**
 * GET /api/settings/foundry-enabled — { enabled }: is Foundry integration on.
 * PUT /api/settings/foundry-enabled { enabled } — turn it on or off; answers
 * the saved value. The Dashboard's switch, without a whole Settings save.
 */
import { json } from '@sveltejs/kit';
import { apiHandler, badRequest, parseJsonObject } from '#lib/server/http.ts';
import {
  foundryEnabled,
  setFoundryEnabled,
} from '#lib/services/settings-service.ts';

export const GET = apiHandler(async () => json({ enabled: foundryEnabled() }));

export const PUT = apiHandler(async ({ request }) => {
  const body = await parseJsonObject(request, '{ enabled: boolean }');
  if (typeof body.enabled !== 'boolean')
    throw badRequest('"enabled" must be true or false.');
  return json({ enabled: await setFoundryEnabled(body.enabled) });
});
