/** The Schema Reference's Foundry tab. */
import type { PageLoad } from './$types';
import { featurePage } from '#lib/state/unreleased.svelte.ts';

export const load: PageLoad = () => featurePage('schema');
