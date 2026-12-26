/**
 * Build New Source - shown once released (state/unreleased.svelte.ts). Client-only, so
 * every read goes through lib/api.
 */
import type { PageLoad } from './$types';
import { featurePage } from '#lib/state/unreleased.svelte.ts';

export const ssr = false;

export const load: PageLoad = () => featurePage('build');
