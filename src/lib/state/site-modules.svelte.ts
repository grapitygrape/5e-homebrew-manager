/**
 * state/site-modules.svelte.ts - the deploy module switches other views react to.
 *
 * Add shops: with it off the site has no shop pages, so the manager drops the
 * Lists tab and names its nav link for what's left, price overrides.
 * Reskin the site: the pages that feed site changes warn while it's off.
 * The layout loads them at startup; Customize Site sets them on each switch.
 */
import { listDeployModules } from '#lib/api/index.ts';

const WATCHED = { shops: 'shops', reskin: 'reskin' } as const;
type Watched = keyof typeof WATCHED;

/** null until the module list first loads, so nothing warns on a guess. */
export const siteModules = $state<Record<Watched, boolean | null>>({
  shops: null,
  reskin: null,
});

/** Record a switch change; modules no view watches are ignored. */
export function setSiteModule(moduleId: string, enabled: boolean): void {
  for (const key of Object.keys(WATCHED) as Watched[]) {
    if (WATCHED[key] === moduleId) siteModules[key] = enabled;
  }
}

/** Re-read; a list that can't load leaves the last known values. */
export async function refreshSiteModules(): Promise<void> {
  const modules = await listDeployModules().catch(() => null);
  for (const m of modules ?? []) setSiteModule(m.id, m.enabled);
}

/** The sidebar label for the /shops section. */
export const shopsNavLabel = (enabled: boolean | null): string =>
  enabled ? 'Shops and Prices' : 'Price Overrides';
