/** GET /api/preview-data - the site tables entity previews read (item
 * properties, types and masteries from data/items-base.json). */
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getPreviewData } from '#lib/services/preview-service.ts';

export const GET: RequestHandler = async () => {
  try {
    return json(await getPreviewData());
  } catch (e) {
    throw error(500, (e as Error).message);
  }
};
