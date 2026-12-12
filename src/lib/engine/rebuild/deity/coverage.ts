// Generated copy of 5etools-rebuild src/deity/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/deity/coverage.ts — every property a deity can have, and what we do
 * with it: shown (the DeityView field that carries it) or hidden (and why).
 *
 * scripts/deity-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or the site's data has one
 * that's in neither. Upstream's page (js/render-deities.js) shows the name
 * and title, the attribute lines, the symbol, the entries, the source and
 * older printings.
 */
import type { DeityView } from './view.ts';

export type PropCoverage = { shown: keyof DeityView } | { hidden: string };

const FOUNDRY = 'Foundry export data';

export const DEITY_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  title: { shown: 'title' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  pantheon: { shown: 'attributes' },
  alignment: { shown: 'attributes' },
  category: { shown: 'attributes' },
  domains: { shown: 'attributes' },
  province: { shown: 'attributes' },
  symbol: { shown: 'attributes' },
  dogma: { shown: 'attributes' },
  favoredWeapons: { shown: 'attributes' },
  plane: { shown: 'attributes' },
  worshipers: { shown: 'attributes' },
  altNames: { shown: 'attributes' },
  customProperties: { shown: 'attributes' },
  symbolImg: { shown: 'symbolImg' },
  entries: { shown: 'entries' },
  customExtensionOf: { shown: 'entries' },
  reprintAlias: { shown: 'previousVersions' },
  additionalSources: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  alias: { hidden: "search data; upstream's page doesn't show it" },
  piety: { hidden: "a filter on upstream's list (has piety rules); its page doesn't show it" },
  legacy: { hidden: "upstream's page doesn't show it" },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
};
