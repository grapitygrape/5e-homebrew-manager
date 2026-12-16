/**
 * /api/homebrew/builds — the Build New Source runs in the app data
 * (services/intake-service.ts `listBuildRuns`), for the empty Build page.
 *
 *   GET → { builds }   unfinished runs first with their stage, then done ones
 */
import { json } from '@sveltejs/kit';
import { apiHandler } from '#lib/server/http.ts';
import { listBuildRuns } from '#lib/services/intake-service.ts';

export const GET = apiHandler(async () => json({ builds: await listBuildRuns() }));
