/**
 * scripts/lib/source-facts.ts — hands the renderer its facts about official
 * sources in a script, as src/lib/engine/renderer-facts.ts does in the app
 * (that one is read by Vite). Their release dates say which rules, 2014 or
 * 2024, a record of an official source is exported by.
 */
import { existsSync, readFileSync } from 'node:fs';
import { setSourceFacts, type SourceFacts } from '../../src/lib/engine/json-renderer/core/sources.ts';

const FACTS = new URL('../../src/lib/engine/json-renderer/core/sources.local.json', import.meta.url);

/** Reads the synced facts file; false when there is none (every source is then taken for homebrew). */
export function loadSourceFacts(file: URL = FACTS): boolean {
  if (!existsSync(file)) return false;
  setSourceFacts(JSON.parse(readFileSync(file, 'utf8')) as SourceFacts);
  return true;
}
