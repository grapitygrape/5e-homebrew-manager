// Generated copy of 5etools-rebuild src/action/coverage.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action/coverage.ts — every property an action can have, and what we
 * do with it: shown (the ActionView field that carries it) or hidden (and
 * why).
 *
 * scripts/action-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or the site's data has one
 * that's in neither. Upstream's page (js/render-actions.js) shows the
 * name, the entries, `fromVariant`, `seeAlsoAction` and the source; its
 * list shows the time.
 */
import type { ActionView } from './view.ts';

export type PropCoverage = { shown: keyof ActionView } | { hidden: string };

const FOUNDRY = 'Foundry export data';

export const ACTION_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  time: { shown: 'time' },
  fromVariant: { shown: 'fromVariant' },
  seeAlsoAction: { shown: 'seeAlso' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  foundrySystem: { hidden: FOUNDRY },
  foundryActivities: { hidden: FOUNDRY },
  foundryFlags: { hidden: FOUNDRY },
  foundryEffects: { hidden: FOUNDRY },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
  _foundryMerge: { hidden: FOUNDRY },
};
