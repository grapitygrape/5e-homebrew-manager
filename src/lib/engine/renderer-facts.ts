/**
 * engine/renderer-facts.ts — hands the renderer its facts about official
 * sources (release dates, abbreviations, full names). The renderer's
 * `npm run gen:sources` reads them from your 5etools site, and the renderer
 * sync copies them in beside the copy as `core/sources.local.json`, which is
 * gitignored. Without the file, sources show as their ids.
 */
import {
  setSourceFacts,
  type SourceFacts,
} from './json-renderer/core/sources.ts';

const local = import.meta.glob<SourceFacts>(
  './json-renderer/core/sources.local.json',
  { eager: true, import: 'default' },
);
for (const facts of Object.values(local)) setSourceFacts(facts);
