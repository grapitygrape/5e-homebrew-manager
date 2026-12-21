/** The Schema Reference's Foundry tab. Dev only for now (state/unreleased.svelte.ts). */
import type { PageLoad } from './$types';
import { unreleasedPage } from '#lib/state/unreleased.svelte.ts';

export const load: PageLoad = () => unreleasedPage();
