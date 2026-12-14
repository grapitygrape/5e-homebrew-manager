/** POST /api/preview-site-files - the site data files a preview needs.
 *
 * Body: { paths: string[] } — paths relative to the site's data folder, as
 * json-renderer/api siteDataPaths names them (the files a brew file's
 * embedded records live in, the creature templates).
 *   → { [path]: file JSON | null }
 */
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getPreviewSiteFiles } from '#lib/services/preview-service.ts';

export const POST: RequestHandler = async ({ request }) => {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    throw error(400, 'Body must be JSON');
  }
  const paths = Array.isArray(body.paths)
    ? body.paths.filter((p): p is string => typeof p === 'string')
    : null;
  if (!paths) throw error(400, 'Expected { paths: string[] }');
  try {
    return json(await getPreviewSiteFiles(paths));
  } catch (e) {
    throw error(500, (e as Error).message);
  }
};
