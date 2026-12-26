/**
 * Tests for engine/build outline and sort: one outline section per heading,
 * the sort requests split to the call size, and the reply checked against
 * the sections asked about.
 */
import { describe, it, expect } from 'vitest';
import { outlineOf, type OutlineSection } from '../build/outline.ts';
import { estimateTokens } from '../intake/prompt.ts';
import { checkSortReply, sortCalls, sortPromptTokens } from '../build/sort.ts';
import type { BuildSource } from '../build/types.ts';

const source: BuildSource = {
  json: 'LostVale',
  abbreviation: 'LV',
  full: 'The Lost Vale',
  author: 'Mira Test',
  rules: '2014',
  file: 'Mira Test; The Lost Vale.json',
};

const section = (n: number, over: Partial<OutlineSection> = {}): OutlineSection => ({
  id: `s${String(n).padStart(3, '0')}`,
  heading: `Heading ${n}`,
  level: 2,
  lead: `Lead of ${n}.`,
  start: n * 3,
  end: n * 3 + 3,
  tokens: 60,
  ...over,
});

describe('outlineOf', () => {
  it('has every heading with its lead', () => {
    const md = [
      'Some words before any heading.',
      '',
      '# The Lost Vale',
      '',
      'First line.',
      '',
      'Second line.',
      'Third line, left out.',
      '## Fire Bolt',
      '*Evocation cantrip*',
      'A bolt of fire streaks out.',
      '```',
      '# not a heading, in a fence',
      '```',
      '##### too deep, stays in Fire Bolt',
      '### Ember Ring',
      '#### Notes',
      'Last words.',
    ].join('\n');
    const out = outlineOf(md, undefined, 'The Lost Vale');
    expect(out.map((s) => [s.id, s.heading, s.level])).toEqual([
      ['s000', 'The Lost Vale', 1],
      ['s001', 'The Lost Vale', 1],
      ['s002', 'Fire Bolt', 2],
      ['s003', 'Ember Ring', 3],
      ['s004', 'Notes', 4],
    ]);
    expect(out[0].lead).toBe('Some words before any heading.');
    expect(out[1].lead).toBe('First line.\nSecond line.');
    expect(out[2].lead).toBe('*Evocation cantrip*\nA bolt of fire streaks out.');
    // Ranges tile the text, end exclusive.
    expect(out[0].start).toBe(0);
    expect(out[1].start).toBe(2);
    expect(out[1].end).toBe(out[2].start);
    expect(out[4].end).toBe(md.split('\n').length);
    // Characters over four, of the section's own lines.
    const lines = md.split('\n');
    expect(out[1].tokens).toBe(Math.ceil(lines.slice(out[1].start, out[1].end).join('\n').length / 4));
  });

  it('takes the page from the markers and marks found statblocks and spells', () => {
    const md = [
      '<span id="page-0-0"></span>',
      '# Book',
      'Intro.',
      '<span id="page-4-0"></span>',
      '## Wolf',
      'Medium beast.',
      '## Spark',
      '1st-level spell.',
    ].join('\n');
    const out = outlineOf(md, { creatureLines: [5], spellLines: [7] });
    const by = Object.fromEntries(out.map((s) => [s.heading, s]));
    expect(by.Book.page).toBe(1);
    expect(by.Wolf.page).toBe(5);
    expect(by.Wolf.found).toBe('creature');
    expect(by.Spark.found).toBe('spell');
    expect(by.Book.found).toBeUndefined();
  });

  it("leaves a record's own lines an export made headings in the section above", () => {
    const md = [
      '# Feats',
      '',
      '## Mental Adaptability',
      '',
      '### *Prerequisite: Inventor*',
      '',
      'You think outside the box.',
      '',
      '## Dispel Construct',
      '',
      '*3rd-level abjuration*',
      '',
      '## **Classes:** Inventor',
      '',
      '**Casting Time:** 1 action',
    ].join('\n');
    expect(outlineOf(md).map((s) => s.heading)).toEqual(['Feats', 'Mental Adaptability', 'Dispel Construct']);
  });

  it('is one section for plain text', () => {
    const out = outlineOf('Just a paragraph.\n\nAnd another one.', undefined, 'My Paste');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 's000', heading: 'My Paste', lead: 'Just a paragraph.\nAnd another one.' });
  });
});

describe('sortCalls', () => {
  it('splits past the call size, every section in exactly one call', () => {
    const outline = Array.from({ length: 400 }, (_, i) => section(i));
    const calls = sortCalls(outline, 8000, source);
    expect(calls.length).toBeGreaterThan(1);
    const seen = calls.flatMap((c) => c.sections);
    expect(seen).toHaveLength(400);
    expect(new Set(seen).size).toBe(400);
    for (const c of calls) {
      expect(c.sections.length * 60).toBeLessThanOrEqual(8000);
      expect(c.meta.kind).toBe('build-sort');
      expect(c.meta.records).toEqual([]);
      expect(c.prompt).toContain(c.sections[0]);
    }
    expect(new Set(calls.map((c) => c.meta.id)).size).toBe(calls.length);
  });

  it('splits on top-level headings, keeping a chapter together when it fits', () => {
    const outline = [
      section(0, { level: 1 }),
      section(1),
      section(2),
      section(3, { level: 1 }),
      section(4),
      section(5),
    ];
    const calls = sortCalls(outline, sortPromptTokens(source) + 4 * 60, source);
    expect(calls.map((c) => c.sections)).toEqual([
      ['s000', 's001', 's002'],
      ['s003', 's004', 's005'],
    ]);
  });

  it('keeps every call within the call size with realistic leads', () => {
    const lead = `${'a'.repeat(119)}\n${'b'.repeat(119)}`;
    const outline = Array.from({ length: 300 }, (_, i) => section(i, { lead, page: 100 + i }));
    const calls = sortCalls(outline, 8000, source);
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.flatMap((c) => c.sections)).toHaveLength(300);
    for (const c of calls) {
      expect(estimateTokens(c.prompt)).toBeLessThanOrEqual(8000);
      expect(c.meta.tokens).toBeLessThanOrEqual(8000);
    }
  });

  it('does not count the preamble as a chapter title', () => {
    const outline = [
      section(0, { level: 1, preamble: true }),
      section(1),
      section(2, { level: 3 }),
      section(3),
      section(4, { level: 3 }),
    ];
    const calls = sortCalls(outline, sortPromptTokens(source) + 2 * 60 + 10, source);
    expect(calls.map((c) => c.sections)).toEqual([['s000'], ['s001', 's002'], ['s003', 's004']]);
  });

  it('makes one call when the outline fits, also for a single section', () => {
    const outline = [section(0), section(1)];
    const calls = sortCalls(outline, 8000, source);
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toContain('"sections"');
    expect(calls[0].prompt).toContain('Heading 1');
    expect(sortCalls([section(0)], 8000, source).map((c) => c.sections)).toEqual([['s000']]);
    expect(sortCalls([], 8000, source)).toEqual([]);
  });

  it('gives the same id for the same sections, and another when a heading changes', () => {
    const a = sortCalls([section(0), section(1)], 8000, source)[0].meta.id;
    const b = sortCalls([section(0), section(1)], 8000, source)[0].meta.id;
    const c = sortCalls([section(0), section(1, { heading: 'Other' })], 8000, source)[0].meta.id;
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('checkSortReply', () => {
  const sections = [section(0), section(1), section(2)];
  const fence = (o: unknown) => `Here you go.\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\`\n`;

  it('reads the types from a fenced reply', () => {
    const r = checkSortReply(fence({ sections: { s000: 'book', s001: 'spell', s002: 'skip' } }), sections);
    expect(r.errors).toEqual([]);
    expect(r.types).toEqual({ s000: 'book', s001: 'spell', s002: 'skip' });
  });

  it('names a missing heading', () => {
    const r = checkSortReply(fence({ sections: { s000: 'book', s001: 'spell' } }), sections);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toContain('s002');
    expect(r.errors[0]).toContain('Heading 2');
    expect(r.types).toEqual({ s000: 'book', s001: 'spell' });
  });

  it('rejects an unknown type and an unknown id', () => {
    const r = checkSortReply(
      fence({ sections: { s000: 'book', s001: 'monster', s002: 'item', s009: 'spell' } }),
      sections,
    );
    expect(r.errors.some((e) => e.includes('s001') && e.includes('monster'))).toBe(true);
    expect(r.errors.some((e) => e.includes('s009'))).toBe(true);
    expect(r.types).toEqual({ s000: 'book', s002: 'item' });
  });

  it('reads where a class or subclass starts, ignoring ids that are neither', () => {
    const r = checkSortReply(
      fence({ sections: { s000: 'book', s001: 'subclass', s002: 'subclass' }, starts: ['s001', 's000', 's009', 's001'] }),
      sections,
    );
    expect(r.starts).toEqual(['s001']);
    expect(checkSortReply(fence({ sections: { s000: 'book', s001: 'class', s002: 'class' } }), sections).starts).toEqual([]);
  });

  it('says so when the reply is not the expected JSON', () => {
    expect(checkSortReply('no idea', sections).errors).toHaveLength(1);
    expect(checkSortReply(fence({ records: [] }), sections).errors[0]).toContain('"sections"');
  });
});
