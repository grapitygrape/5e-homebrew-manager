/** Tests for engine/audit/file-rules.ts — warnings about the file, not an entity. */
import { describe, it, expect } from 'vitest';
import {
  fileWarnings,
  FILE_RULES,
  type FileRule,
} from '../audit/file-rules.ts';

const colorNight = FILE_RULES.filter((r) => r.id === 'source.colorNight');

describe('fileWarnings — rule runner', () => {
  it('stamps each warning with its rule id, rules in order', () => {
    const rules: FileRule[] = [
      { id: 'a', check: () => [{ pointer: '/x', html: 'x' }] },
      { id: 'b', check: () => [] },
      {
        id: 'c',
        check: () => [
          { pointer: '/y', html: 'y' },
          { pointer: '/z', html: 'z' },
        ],
      },
    ];
    expect(fileWarnings({}, rules).map((w) => `${w.rule}${w.pointer}`)).toEqual(
      ['a/x', 'c/y', 'c/z'],
    );
  });

  it('runs every registered rule by default', () => {
    const warnings = fileWarnings({ _meta: { sources: [{ json: 'MeBrew' }] } });
    expect(warnings.map((w) => w.rule)).toContain('source.colorNight');
  });
});

describe('source.colorNight', () => {
  it('warns when a source has a day color but no colorNight', () => {
    const warnings = fileWarnings(
      { _meta: { sources: [{ json: 'MeBrew', color: '#aa3300' }] } },
      colorNight,
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0].rule).toBe('source.colorNight');
    expect(warnings[0].pointer).toBe('/_meta/sources/0');
    expect(warnings[0].html).toContain('<code>MeBrew</code>');
    expect(warnings[0].html).toContain('day <code>color</code>');
  });

  it('says the default colour is used when there is no color either', () => {
    const [w] = fileWarnings(
      { _meta: { sources: [{ json: 'MeBrew' }] } },
      colorNight,
    );
    expect(w.html).toContain('default colour');
  });

  it('labels a source without a json id by its index', () => {
    const warnings = fileWarnings(
      { _meta: { sources: [{}, { color: '#fff' }] } },
      colorNight,
    );
    expect(warnings.map((w) => w.pointer)).toEqual([
      '/_meta/sources/0',
      '/_meta/sources/1',
    ]);
    expect(warnings[0].html).toContain('<code>_meta.sources[0]</code>');
    expect(warnings[1].html).toContain('<code>_meta.sources[1]</code>');
  });

  it('escapes the source id', () => {
    const [w] = fileWarnings(
      { _meta: { sources: [{ json: '<b>' }] } },
      colorNight,
    );
    expect(w.html).toContain('<code>&lt;b&gt;</code>');
  });

  it('warns on a blank colorNight, not on a set one', () => {
    const warnings = fileWarnings(
      {
        _meta: {
          sources: [
            { json: 'A', color: '#111111', colorNight: '#eeeeee' },
            { json: 'B', color: '#111111', colorNight: '  ' },
          ],
        },
      },
      colorNight,
    );
    expect(warnings.map((w) => w.pointer)).toEqual(['/_meta/sources/1']);
  });

  it('skips non-object sources, invalid types and files without _meta', () => {
    expect(
      fileWarnings(
        { _meta: { sources: ['MeBrew', { colorNight: 7 }] } },
        colorNight,
      ),
    ).toEqual([]);
    expect(fileWarnings({ item: [] }, colorNight)).toEqual([]);
  });
});
