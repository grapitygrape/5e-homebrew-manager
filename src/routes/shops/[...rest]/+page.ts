/** Shops became Lists; old links and bookmarks still land on the same tab. */
import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
  redirect(307, params.rest === 'prices' ? '/lists/prices' : '/lists');
};
