/** Tests for scripts/lib/source-facts.ts: a script knows official sources by
 * their dates, so their records are read by their own rules. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { brewRules } from '../../src/lib/engine/json-renderer/foundry/dnd5e/index.ts';
import { loadSourceFacts } from './source-facts.ts';

describe('source facts in a script', () => {
  it("dates official sources from the synced file, and says when there is none", () => {
    const dir = mkdtempSync(join(tmpdir(), 'facts-'));
    const file = pathToFileURL(join(dir, 'sources.json'));
    const brew = { _meta: { sources: [{ json: 'NewBook' }] } };
    try {
      expect(loadSourceFacts(file)).toBe(false);
      expect(brewRules(brew)).toBe('2014');
      writeFileSync(file, JSON.stringify({ dates: { XPHB: '2024-09-17', NewBook: '2024-11-12' }, nonstandard: [], abbreviations: {}, full: {} }));
      expect(loadSourceFacts(file)).toBe(true);
      expect(brewRules(brew)).toBe('2024');
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
