/**
 * The Foundry half of the Schema Reference describes every field the
 * exporter writes. These tests export the made-up sample records and fail on
 * any field the reference doesn't describe, so a writer change comes with
 * its reference change.
 */
import { describe, it, expect } from 'vitest';
import {
  FOUNDRY_SCHEMA,
  fieldPaths,
  foundrySchemaExamples,
  foundrySchemaFor,
  undocumentedFields,
} from '../export/foundry/reference.ts';
import { FOUNDRY_TYPES } from '../export/foundry/index.ts';

const examples = foundrySchemaExamples();

describe('the Foundry schema reference', () => {
  it('has an example of every type it describes', () => {
    const without = FOUNDRY_SCHEMA.filter((t) => !examples.get(t.id)?.length);
    expect(without.map((t) => t.id)).toEqual([]);
  });

  it('describes every field an export writes', () => {
    const missing = FOUNDRY_SCHEMA.flatMap((t) =>
      [
        ...new Set(
          (examples.get(t.id) ?? []).flatMap((d) => undocumentedFields(t, d)),
        ),
      ].map((p) => `${t.id}: ${p}`),
    );
    expect(missing).toEqual([]);
  });

  it('only describes types the samples export', () => {
    expect(
      [...examples.keys()].filter(
        (id) => !FOUNDRY_SCHEMA.some((t) => t.id === id),
      ),
    ).toEqual([]);
  });

  it('describes each field once per type', () => {
    const repeats = FOUNDRY_SCHEMA.flatMap((t) => {
      const paths = t.fields.map((f) => f.path);
      return paths
        .filter((p, i) => paths.indexOf(p) !== i)
        .map((p) => `${t.id}: ${p}`);
    });
    expect(repeats).toEqual([]);
  });

  it('has a Foundry type for every homebrew type the exporter writes', () => {
    const keys = FOUNDRY_TYPES.flatMap((t) => [t.key, ...(t.covers ?? [])]);
    expect(keys.filter((k) => !foundrySchemaFor(k))).toEqual([]);
    expect(foundrySchemaFor('subclassFeature')?.id).toBe('classFeature');
    expect(foundrySchemaFor('monster')).toBeUndefined();
  });
});

describe('fieldPaths', () => {
  it('names map keys by their placeholder and array items by []', () => {
    expect(
      fieldPaths(
        {
          a: { b: 1, c: [] },
          scale: { 1: { value: 2 }, 5: { value: 3 } },
          items: [{ uuid: 'x' }],
          tags: ['x'],
          empty: {},
        },
        { scale: '<level>' },
      ),
    ).toEqual([
      'a.b',
      'a.c',
      'scale.<level>.value',
      'items[].uuid',
      'tags',
      'empty',
    ]);
  });
});
