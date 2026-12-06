import { json } from '@sveltejs/kit';
import { apiHandler } from '#lib/server/http.ts';
import { repoFolderOf } from '#lib/services/homebrew-library.ts';

/** `{ folder }`: the homebrew-repo folder this brew came from, or null. */
export const GET = apiHandler(async ({ params }) =>
  json({ folder: await repoFolderOf(params.file ?? '') }),
);
