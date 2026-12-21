/**
 * Browse Foundry — load. Dev only for now (state/unreleased.svelte.ts). Nothing to
 * load up front: the list comes from a connected world when the page asks for
 * it (state/foundry-browser.svelte.ts).
 */
import type { PageLoad } from './$types';
import { unreleasedPage } from '#lib/state/unreleased.svelte.ts';

export const ssr = false;

export const load: PageLoad = () => unreleasedPage();
