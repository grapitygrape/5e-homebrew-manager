// Generated copy, edits will be replaced.
/**
 * src/deck/coverage.ts — every property a deck or card can have, and what
 * we do with it: shown (the view field that carries it) or hidden (and
 * why).
 *
 * scripts/deck-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property these lists don't, or the site's data has one
 * that's in neither. Upstream's page (js/render-decks.js) shows the deck's
 * name, entries, its cards (face and text) and the source.
 */
import type { CardView, DeckView } from './view.ts';

export type PropCoverage<V> = { shown: keyof V } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;
const COMMON = {
  otherSources: SOURCES,
  referenceSources: SOURCES,
  reprintedAs: SOURCES,
  srd: SOURCES,
  srd52: SOURCES,
  basicRules: SOURCES,
  basicRules2024: SOURCES,
  alias: { hidden: "search names; upstream's page doesn't show them" },
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
} as const;

export const DECK_PROPS_COVERAGE: Record<string, PropCoverage<DeckView>> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  cards: { shown: 'cards' },
  ...COMMON,
  back: {
    hidden:
      "the cards' back art: upstream's card viewer shows it, and its art credit; the page doesn't",
  },
  spreads: { hidden: "tarot spreads, for upstream's draw tool; not shown" },
  hasCardArt: { hidden: "a filter on upstream's list; not shown" },
};

export const CARD_PROPS_COVERAGE: Record<string, PropCoverage<CardView>> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  set: { shown: 'set' },
  face: { shown: 'face' },
  entries: { shown: 'entries' },
  suit: { shown: 'entries' },
  value: { shown: 'entries' },
  valueName: { shown: 'entries' },
  back: { shown: 'entries' },
  ...COMMON,
};
