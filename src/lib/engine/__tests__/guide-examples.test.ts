/**
 * Tests for engine/audit/guide-examples.ts against a two-type schema folder
 * shaped like the brew schemas.
 */
import { describe, it, expect } from 'vitest';
import { createGuideExampleChecker } from '../audit/guide-examples.ts';
import type { SchemaMap } from '../audit/schema.ts';

const entity = (extra: Record<string, unknown>, required: string[]) => ({
  type: 'object',
  properties: {
    name: { type: 'string' },
    source: { type: 'string' },
    ...extra,
  },
  required: ['name', 'source', ...required],
  additionalProperties: false,
});

const schemas: SchemaMap = {
  'homebrew.json': {
    type: 'object',
    properties: {
      _meta: {
        type: 'object',
        properties: {
          sources: {
            type: 'array',
            items: {
              type: 'object',
              properties: { json: { type: 'string', minLength: 6 } },
            },
          },
        },
      },
      spell: { $ref: 'spells.json#/properties/spell' },
      spellFluff: { $ref: 'spells.json#/properties/spellFluff' },
    },
    required: ['_meta'],
    additionalProperties: false,
  },
  'entry.json': { $id: 'entry.json', type: 'string' },
  'spells.json': {
    $id: 'spells.json',
    properties: {
      spell: {
        type: 'array',
        items: entity({ level: { type: 'integer' } }, ['level']),
      },
      spellFluff: {
        type: 'array',
        items: entity({ entries: { type: 'array' } }, []),
      },
    },
  },
};

const guide = `
# Spells \`spell\`

\`\`\`json
{ "_meta": { "sources": [...] }, "spell": [ ... ] }
\`\`\`

A property snippet is not an example:

\`\`\`json
{ "level": 3 }
\`\`\`

### Example 1

\`\`\`json
{ "name": "Spark Bolt", "source": "MyBrew", "level": 0 }
\`\`\`

### Example 2

The school was a number before the schema changed.

\`\`\`json
{ "name": "Gilded Ward", "source": "MyBrew", "level": 2, "school": 4 }
\`\`\`

### Fluff

Goes in \`spellFluff\`.

\`\`\`json
{ "name": "Spark Bolt", "source": "MyBrew", "entries": ["Lore."] }
\`\`\`
`;

describe('createGuideExampleChecker', () => {
  it('reports the complete example the schema rejects, and leaves fragments alone', () => {
    const result = createGuideExampleChecker(schemas)(guide, 'spell');
    expect(result.examples.map((e) => [e.name, e.valid])).toEqual([
      ['spell "Spark Bolt"', true],
      ['spell "Gilded Ward"', false],
      ['spellFluff "Spark Bolt"', true],
    ]);
    expect(result.problems).toEqual([
      {
        line: 25,
        message: 'spell "Gilded Ward" /school: Unknown property "school".',
      },
    ]);
  });

  it("reports an example whose source homebrew can't use, once, and not a source it copies from", () => {
    const check = createGuideExampleChecker(schemas);
    const block = (json: string) => `### Example\n\n\`\`\`json\n${json}\n\`\`\`\n`;
    const official = check(block('{ "name": "Fireball", "source": "PHB", "level": 3 }'), 'spell');
    expect(official.problems).toEqual([
      { line: 4, message: `spell "Fireball": homebrew can't use the source "PHB" (see meta.md)` },
    ]);
    expect(official.examples[0].valid).toBe(false);
    const excerpt = check(block('{ "spell": [{ "name": "Fireball", "source": "PHB", "level": 3 }] }'), 'spell');
    expect(excerpt.problems).toHaveLength(1);
    expect(check(block('{ "name": "Fire Bloom", "source": "MyBrew", "level": 3 }'), 'spell').problems).toEqual([]);
  });
});
