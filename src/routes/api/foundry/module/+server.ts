/**
 * POST /api/foundry/module — "Export as module": a book's module.json in the
 * Foundry install a world runs in (services/foundry-module-export.ts).
 *
 * Body: { origin?: string, find: { book: string, id?: string } } — the
 *       book's module from an earlier export (its id is then locked), and
 *       with `id`, whether `<Data>/modules/<id>` holds something else.
 * Body: { origin?: string, module: ModuleJson } — write its module.json.
 *       Only `<Data>/modules/<id>/module.json`, never over a module the
 *       manager didn't make for the same book.
 *
 * `origin` is the connected world's (BridgeClientInfo.origin): it picks the
 * saved install with that URL, else the only saved one.
 */
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
  lookupBookModule,
  writeBookModule,
} from '#lib/services/foundry-module-export.ts';
import type { ModuleJson } from '#lib/engine/foundry/module-json.ts';

export const POST: RequestHandler = async ({ request }) => {
  const body = (await request.json().catch(() => ({}))) as {
    origin?: string;
    find?: { id?: unknown; book?: unknown };
    module?: ModuleJson;
  };
  try {
    if (body.find)
      return json(
        await lookupBookModule(
          body.origin,
          String(body.find.book ?? ''),
          body.find.id == null ? undefined : String(body.find.id),
        ),
      );
    if (body.module) return json(await writeBookModule(body.origin, body.module));
  } catch (e) {
    throw error(400, (e as Error).message);
  }
  throw error(400, 'Send { find } or { module }.');
};
