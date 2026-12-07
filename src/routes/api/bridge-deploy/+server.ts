/**
 * GET  /api/bridge-deploy — for each saved Foundry install, where the bridge
 *      module would deploy and whether the installed copy matches the repo.
 * POST /api/bridge-deploy { dataPath } — copy it into that install's
 *      Data/modules, overwriting. Only a saved data folder is accepted.
 * POST /api/bridge-deploy { sync: true } — every install whose copy is missing
 *      or out of date; what a Settings save runs. Answers one entry per folder
 *      it tried, so `[]` means nothing needed copying.
 * POST /api/bridge-deploy { all: true } — redeploy to every saved data folder
 *      (skipping linked installs), overwriting even up-to-date copies.
 */
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
  bridgeDeployStatuses,
  deployBridge,
  redeployBridge,
  syncBridge,
} from '#lib/services/bridge-deploy.ts';

export const GET: RequestHandler = async () =>
  json(await bridgeDeployStatuses());

export const POST: RequestHandler = async ({ request }) => {
  const body = (await request.json().catch(() => ({}))) as {
    sync?: boolean;
    all?: boolean;
    dataPath?: unknown;
  };
  try {
    return json(
      body.all
        ? await redeployBridge()
        : body.sync
          ? await syncBridge()
          : await deployBridge(String(body.dataPath ?? '')),
    );
  } catch (e) {
    throw error(400, (e as Error).message);
  }
};
