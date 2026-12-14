// Generated copy, edits will be replaced.
/**
 * src/citation/coverage.ts — every property a citation can have, and what
 * we do with it. The hover shows the name and the entries.
 */
import type { CitationView } from './view.ts';

export type PropCoverage = { shown: keyof CitationView } | { hidden: string };

export const CITATION_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
};
