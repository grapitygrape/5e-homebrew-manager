/**
 * The Foundry fields reference guide. Its examples are what a reader copies,
 * so each one has to be a whole entry the real brew schemas accept, and none
 * may carry an install-specific reference.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  loadSchemaDir,
  localSource,
  ROOT,
} from '../../../../scripts/lib/config.ts';
import { createSchemaValidator } from '../audit/schema-validate.ts';

const guide = fs.readFileSync(
  path.join(ROOT, 'guides', 'foundry-fields-reference.md'),
  'utf8',
);

/** The ```json blocks of the guide, parsed. */
const examples: Record<string, unknown>[] = [
  ...guide.matchAll(/```json\r?\n([\s\S]*?)```/g),
].map((m) => JSON.parse(m[1]));

/** The brew array an entry belongs in, told apart by a key only it has. */
const propOf = (entry: Record<string, unknown>) =>
  'school' in entry ? 'spell' : 'rarity' in entry ? 'item' : undefined;

const meta = {
  sources: [
    {
      json: 'MyHomebrew',
      abbreviation: 'MHB',
      full: 'My Homebrew',
      version: '1.0.0',
    },
  ],
  dateAdded: 1768435200,
  dateLastModified: 1768435200,
  edition: 'classic',
};

describe('the Foundry fields reference examples', () => {
  it('has at least three examples, each a spell or an item', () => {
    expect(examples.length).toBeGreaterThanOrEqual(3);
    for (const e of examples) expect(propOf(e), String(e.name)).toBeDefined();
  });

  it('uses no UUIDs', () => {
    for (const e of examples) {
      const text = JSON.stringify(e);
      for (const uuid of ['Compendium.', 'Actor.', 'Item.'])
        expect(text, `${e.name}: ${uuid}`).not.toContain(uuid);
    }
  });

  it('links every effect and rider by a foundryId that exists', () => {
    for (const e of examples) {
      const activities = (e.foundryActivities ?? []) as Record<string, any>[];
      const effects = (e.foundryEffects ?? []) as Record<string, any>[];
      const activityIds = new Set(activities.map((a) => a.foundryId));
      const effectIds = new Set(effects.map((f) => f.foundryId));
      for (const a of activities) {
        for (const link of (a.effects ?? []) as Record<string, any>[]) {
          expect(effectIds, `${e.name}: effect ${link.foundryId}`).toContain(
            link.foundryId,
          );
          for (const r of link.riders?.activity ?? [])
            expect(activityIds).toContain(r.foundryId);
          for (const r of link.riders?.effect ?? [])
            expect(effectIds).toContain(r.foundryId);
        }
        if (a.type === 'forward')
          expect(activityIds).toContain(a.activity.foundryId);
      }
    }
  });
});

// Skipped, like `npm run audit -- --if-configured`, with no local schemas.
const schemaDir = localSource('schema');

describe.skipIf(!('dir' in schemaDir))('the examples against the schemas', () => {
  const { schemas } = loadSchemaDir('dir' in schemaDir ? schemaDir.dir : '');
  const validator = createSchemaValidator(schemas);

  it('every example validates', () => {
    for (const e of examples) {
      const doc = { _meta: meta, [propOf(e) as string]: [e] };
      const issues = validator.validate(doc, 'brew');
      expect(
        issues.map((i) => `${i.pointer}: ${i.message}`),
        String(e.name),
      ).toEqual([]);
    }
  });
});
