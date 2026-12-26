/**
 * Send to Foundry - one homebrew file into a Foundry world (`?file=`). Shown
 * once released (state/unreleased.svelte.ts). Client-only, so every read goes through
 * lib/api.
 */
import type { PageLoad } from './$types';
import { featurePage } from '#lib/state/unreleased.svelte.ts';

export const ssr = false;

export const load: PageLoad = () => featurePage('send');
