// Generated copy, edits will be replaced.
/**
 * src/language/coverage.ts — every property a language can have, and what
 * we do with it: shown (the LanguageView field that carries it) or hidden
 * (and why).
 *
 * scripts/language-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or the site's data has one
 * that's in neither. Upstream's page (Renderer.language.getRenderedString)
 * shows the name, the type, the Typical Speakers, Origin and Script lines,
 * the entries with any dialects, and the source.
 */
import type { LanguageView } from './view.ts';

export type PropCoverage = { shown: keyof LanguageView } | { hidden: string };

const FLUFF =
  "fluff (upstream's Info tab): src/fluff finds it, printed beneath the record when asked";
const FOUNDRY = 'Foundry export data';

export const LANGUAGE_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  type: { shown: 'type' },
  typicalSpeakers: { shown: 'attributes' },
  origin: { shown: 'attributes' },
  script: { shown: 'attributes' },
  entries: { shown: 'entries' },
  dialects: { shown: 'entries' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },
  additionalSources: { shown: 'sourceNotes' },
  reprintedAs: { shown: 'sourceNotes' },
  srd: { shown: 'sourceNotes' },
  srd52: { shown: 'sourceNotes' },
  basicRules: { shown: 'sourceNotes' },
  basicRules2024: { shown: 'sourceNotes' },

  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  legacy: { hidden: "a filter on upstream's list; its page doesn't show it" },
  fonts: {
    hidden: "fonts for the page's script sample (its Fonts tab); not built yet",
  },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { hidden: FLUFF },
  foundryImg: { hidden: FOUNDRY },
  foundryAdvice: { hidden: FOUNDRY },
};
