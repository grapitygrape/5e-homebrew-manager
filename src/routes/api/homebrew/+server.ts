import { json } from '@sveltejs/kit';
import { apiHandler } from '#lib/server/http.ts';
import { listHomebrewFiles } from '#lib/services/homebrew-index.ts';

export const GET = apiHandler(async () => json(await listHomebrewFiles()));
