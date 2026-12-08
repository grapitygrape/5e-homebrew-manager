/** Tests for engine/audit/new-source.ts — the scaffold behind "New source". */
import { describe, it, expect } from 'vitest';
import {
  brewFileName,
  buildNewSource,
  NEW_SOURCE_ID,
} from '../audit/new-source.ts';
import { mergeIntoBrew, parseModelReply } from '../audit/brew-merge.ts';
import { buildConvertPrompt } from '../audit/convert-prompt.ts';
import { lintMeta } from '../audit/lint-meta.ts';
import type { SiteSources } from '../audit/site-sources.ts';

describe('buildNewSource', () => {
  it('is a JSON object with one declared source and no entry arrays', () => {
    const doc = JSON.parse(buildNewSource(1700000000));
    expect(Object.keys(doc)).toEqual(['_meta']);
    expect(doc._meta.sources).toHaveLength(1);
    expect(doc._meta.sources[0].json).toBe(NEW_SOURCE_ID);
    expect(doc._meta.dateAdded).toBe(1700000000);
  });

  it('fills in every source field the site shows, so the lint is clean', () => {
    const doc = JSON.parse(buildNewSource(1700000000));
    const source = doc._meta.sources[0];
    expect(source).toMatchObject({
      url: expect.any(String),
      dateReleased: '2023-11-14',
      color: expect.stringMatching(/^[a-f0-9]{6}$/),
      colorNight: expect.stringMatching(/^[a-f0-9]{6}$/),
    });
    const site: SiteSources = {
      official: new Set(),
      canonical: new Map(),
      edition: new Map(),
      legacy: new Set(),
      fromSchema: false,
    };
    const issues: string[] = [];
    lintMeta(doc, site, 1700000000, (_sev, rule) => issues.push(rule));
    expect(issues).toEqual([]);
  });

  it('is tab-indented and ends with a newline', () => {
    const text = buildNewSource(1);
    expect(text).toMatch(/^\{\n\t"_meta"/);
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('takes a reply without a warning and keeps its own _meta', () => {
    const reply = parseModelReply(
      JSON.stringify({ spell: [{ name: 'A', source: NEW_SOURCE_ID }] }),
    );
    const r = mergeIntoBrew(buildNewSource(1700000000), reply);
    const doc = JSON.parse(r.text);
    expect(doc.spell).toHaveLength(1);
    expect(doc._meta.sources[0].json).toBe(NEW_SOURCE_ID);
    expect(r.warnings).toEqual([]);
  });

  it('gives the convert prompt one source to use', () => {
    const prompt = buildConvertPrompt({
      source: 'x',
      file: 'Untitled.json',
      doc: JSON.parse(buildNewSource(1)),
      paths: {},
    });
    expect(prompt).toContain(`Source: \`${NEW_SOURCE_ID}\``);
  });
});

describe('brewFileName', () => {
  const doc = (source: Record<string, unknown>) => ({
    _meta: { sources: [source] },
  });

  it('names the scaffold "Your Name; My Brew.json"', () => {
    expect(brewFileName(JSON.parse(buildNewSource(1)))).toBe(
      'Your Name; My Brew.json',
    );
  });

  it('joins several authors and drops characters a file name cannot hold', () => {
    expect(
      brewFileName(doc({ full: 'Tome: Part 1/2?', authors: ['A', 'B'] })),
    ).toBe('A, B; Tome Part 12.json');
  });

  it('leaves the authors off when there are none', () => {
    expect(brewFileName(doc({ full: 'Solo' }))).toBe('Solo.json');
  });

  it('is null without a full name to go on', () => {
    expect(brewFileName(doc({ json: 'X', authors: ['A'] }))).toBeNull();
    expect(brewFileName({})).toBeNull();
    expect(brewFileName(null)).toBeNull();
  });
});
