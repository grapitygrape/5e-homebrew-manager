/**
 * Build New Source - dev only for now. Outside a dev build the route sends
 * you home, so the URL is hidden as well as the nav link. Client-only, so
 * every read goes through lib/api.
 */
import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const ssr = false;

export const load: PageLoad = () => {
  if (!import.meta.env.DEV) redirect(307, '/');
};
