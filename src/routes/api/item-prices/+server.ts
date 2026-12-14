/**
 * GET /api/item-prices - `content/item-prices.json`, normalised.
 * PUT /api/item-prices - overwrite it. Body: `{ rows, rarity? }` (rarity
 * pricing; left as it was when missing). The previous file is rotated to
 * `.bak` first.
 */
import { json } from '@sveltejs/kit';
import { apiHandler, badRequest, parseJsonObject } from '#lib/server/http.ts';
import {
  loadItemPrices,
  saveItemPrices,
} from '#lib/services/item-prices-service.ts';
import type { ItemPrice, RarityPricing } from '#lib/engine/item-prices.ts';

export const GET = apiHandler(async () => json(await loadItemPrices()));

export const PUT = apiHandler(async ({ request }) => {
  const body = await parseJsonObject(request);
  if (!Array.isArray(body.rows)) throw badRequest('Expected a "rows" array.');
  const rarity =
    body.rarity && typeof body.rarity === 'object'
      ? (body.rarity as RarityPricing)
      : undefined;
  return json(await saveItemPrices(body.rows as ItemPrice[], rarity));
});
