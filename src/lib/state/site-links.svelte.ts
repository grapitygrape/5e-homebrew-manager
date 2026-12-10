/**
 * state/site-links.svelte.ts - where previews point their references.
 *
 * The card's links open on the local preview site (openSiteBrowser), which
 * has the homebrew loaded. Copied Markdown and Discord text leave this
 * machine, so they link to the public site (Settings → Tools URL) or, when
 * none is set, to nothing.
 */
import { getSettings } from '#lib/api/index.ts';

const links = $state({ publicBase: '' });
let loading: Promise<void> | null = null;

/** Read the public site's address once per session. */
export function loadSiteLinks(): Promise<void> {
  loading ??= getSettings()
    .then((s) => {
      links.publicBase = s.app.toolsUrl?.trim() ?? '';
    })
    .catch(() => {
      // No settings (offline, a test): copies go out without links.
    });
  return loading;
}

/** Reactive. */
export const siteLinks = {
  get publicBase(): string {
    return links.publicBase;
  },
};
