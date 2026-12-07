/** Shops opens on its first subtab: Lists, or Prices when shops are off. */
import { redirect } from '@sveltejs/kit';
import {
  refreshSiteModules,
  siteModules,
} from '#lib/state/site-modules.svelte.ts';
import type { PageLoad } from './$types';

export const ssr = false;

// Reads the module first: on a fresh load the layout's check may not be back yet.
export const load: PageLoad = async () => {
  await refreshSiteModules();
  redirect(307, siteModules.shops ? '/shops/lists' : '/shops/prices');
};
