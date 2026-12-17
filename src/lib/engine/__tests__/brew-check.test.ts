/**
 * engine/audit/brew-check.ts: a built brew's schema issues, grouped by the
 * record they are in, against a small schema folder shaped like
 * 5etools-utils' brew schemas. The creatures are SRD names.
 */
import { describe, it, expect } from 'vitest';
import { checkBuiltBrew } from '../audit/brew-check.ts';
import { createSchemaValidator } from '../audit/schema-validate.ts';
import type { SchemaMap } from '../audit/schema.ts';

const schemas: SchemaMap = {
  'homebrew.json': {
    type: 'object',
    properties: {
      _meta: {
        type: 'object',
        properties: { sources: { type: 'array' } },
        required: ['sources'],
      },
      monster: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            source: { type: 'string' },
            cr: { type: 'string' },
          },
          required: ['name', 'source'],
          additionalProperties: false,
        },
      },
    },
    required: ['_meta'],
    additionalProperties: false,
  },
  'entry.json': { $id: 'entry.json', type: 'string' },
};
const validator = createSchemaValidator(schemas);
const meta = { sources: [{ json: 'TST' }] };

describe('checkBuiltBrew', () => {
  it('passes a valid brew', () => {
    const r = checkBuiltBrew(
      { _meta: meta, monster: [{ name: 'Ogre', source: 'TST', cr: '2' }] },
      validator,
    );
    expect(r).toEqual({
      ok: true,
      issues: [],
      records: [],
      file: [],
      lines: [],
    });
  });

  it('names the records that fail, and keeps file-level issues apart', () => {
    const r = checkBuiltBrew(
      {
        _meta: {},
        monster: [
          { name: 'Ogre', source: 'TST', cr: '2' },
          { name: 'Ghoul', source: 'TST', cr: 1 },
          { source: 'TST', hp: 7 },
        ],
        spells: [],
      },
      validator,
    );
    expect(r.ok).toBe(false);
    expect(
      r.records.map((x) => [x.prop, x.index, x.name, x.issues.length]),
    ).toEqual([
      ['monster', 1, 'Ghoul', 1],
      ['monster', 2, undefined, 2],
    ]);
    expect(r.file.map((i) => i.pointer).sort()).toEqual(['/_meta', '/spells']);
    expect(r.lines).toHaveLength(r.issues.length);
    expect(r.lines.find((l) => l.startsWith('monster 1'))).toMatch(
      /^monster 1 \(Ghoul\): \/monster\/1\/cr: /,
    );
  });
});
