// Generated copy, edits will be replaced.
/**
 * src/adventurebook/coverage.ts — every property a book's or adventure's
 * index entry can have, and what we do with it: shown (the BookDoc field
 * that carries it) or hidden (and why). scripts/adventurebook-coverage.ts
 * checks both lists against the schema and the site's index files.
 * Upstream's book page shows the name, the chapters and their contents;
 * the books and adventures list pages show the rest.
 */
import type { BookDoc } from './doc.ts';

export type PropCoverage = { shown: keyof BookDoc } | { hidden: string };

const LIST =
  "the list page's (cover tiles, groups, filters); the book or adventure page doesn't show it";

const SHARED: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  id: { shown: 'id' },
  source: { shown: 'source' },
  author: { shown: 'byline' },
  published: { shown: 'byline' },
  contents: { shown: 'chapters' },
  alias: { hidden: "other names for search; the page doesn't show them" },
  parentSource: { hidden: LIST },
  group: { hidden: LIST },
  revised: { hidden: LIST },
  cover: { hidden: LIST },
  coverCredit: { hidden: LIST },
};

export const BOOK_COVERAGE: Record<string, PropCoverage> = {
  ...SHARED,
  legacy: { hidden: LIST },
};

export const ADVENTURE_COVERAGE: Record<string, PropCoverage> = {
  ...SHARED,
  level: { hidden: LIST },
  storyline: { hidden: LIST },
  publishedOrder: { hidden: LIST },
  alAveragePlayerLevel: { hidden: LIST },
  alLength: { hidden: LIST },
  alId: { hidden: LIST },
};
