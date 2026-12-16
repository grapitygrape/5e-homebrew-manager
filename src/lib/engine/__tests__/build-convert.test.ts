/**
 * Tests for engine/build convert requests and their check: sections batched
 * by type to the call size, the pages and redo notes in the prompt, and a
 * brew-shaped reply checked record by record.
 */
import { describe, it, expect } from 'vitest';
import { BREW_PROP, GUIDES_FOR, checkConvertReply, convertCalls, CONVERT_KIND, CONVERT_TEMPLATE } from '../build/index.ts';
import type { OutlineSection } from '../build/outline.ts';
import type { BuildSource, SectionType } from '../build/types.ts';
import { estimateTokens } from '../intake/prompt.ts';
import type { Obj } from '../../util.ts';

const source: BuildSource = {
  json: 'LostVale',
  abbreviation: 'LV',
  full: 'The Lost Vale',
  author: 'Mira Test',
  rules: '2014',
  file: 'Mira Test; The Lost Vale.json',
};

const LINES_EACH = 4;
const section = (n: number, over: Partial<OutlineSection> = {}): OutlineSection => ({
  id: `s${String(n).padStart(3, '0')}`,
  heading: `Heading ${n}`,
  level: 2,
  lead: `Lead of ${n}.`,
  start: n * LINES_EACH,
  end: n * LINES_EACH + LINES_EACH,
  tokens: 0,
  ...over,
});

/** `count` sections of four lines, about 200 tokens each. */
const book = (count: number): { sections: OutlineSection[]; markdown: string[] } => ({
  sections: Array.from({ length: count }, (_, n) => section(n)),
  markdown: Array.from({ length: count * LINES_EACH }, (_, i) => `Line ${i} ${'word '.repeat(40)}`),
});

const small = { 'spell-conversion.md': 'Spell guide.', 'item-conversion.md': 'Item guide.', 'magicvariant-conversion.md': 'Variant guide.' };

describe('convertCalls', () => {
  it('batches by type within the call size', () => {
    const { sections, markdown } = book(6);
    const types: Record<string, SectionType> = {
      s000: 'spell', s001: 'spell', s002: 'item', s003: 'spell', s004: 'skip', // s005 has no type
    };
    const wide = convertCalls({ sections, types, markdown, source, guides: small, callTokens: 100000 });
    expect(wide.map((c) => [c.type, c.sections])).toEqual([
      ['spell', ['s000', 's001', 's003']],
      ['item', ['s002']],
    ]);

    // Room for two spells, not three: the split keeps document order.
    const two = convertCalls({
      sections, types: { s000: 'spell', s001: 'spell' }, markdown, source, guides: small, callTokens: 100000,
    })[0].meta.tokens;
    const callTokens = two + 5;
    const calls = convertCalls({ sections, types, markdown, source, guides: small, callTokens });
    const spells = calls.filter((c) => c.type === 'spell');
    expect(spells.map((c) => c.sections)).toEqual([['s000', 's001'], ['s003']]);
    for (const c of calls) {
      expect(c.meta.kind).toBe(CONVERT_KIND);
      expect(c.meta.template).toBe(CONVERT_TEMPLATE);
      expect(c.meta.records).toEqual([]);
      expect(c.meta.tokens).toBe(estimateTokens(c.prompt));
    }
    expect(new Set(calls.map((c) => c.meta.id)).size).toBe(calls.length);
    expect(spells.every((c) => c.meta.tokens <= callTokens)).toBe(true);
  });

  it('a guide that fills the call still gets one section per call', () => {
    const { sections, markdown } = book(3);
    const types: Record<string, SectionType> = { s000: 'spell', s001: 'spell', s002: 'spell' };
    const guides = { 'spell-conversion.md': 'Guide text. '.repeat(500) };
    const calls = convertCalls({ sections, types, markdown, source, guides, callTokens: 500 });
    expect(calls.map((c) => c.sections)).toEqual([['s000'], ['s001'], ['s002']]);
    expect(calls[0].prompt).toContain('Guide text.');
  });

  it('puts the spanned PDF pages in once, and counts them', () => {
    const { sections, markdown } = book(3);
    sections[0].page = 1;
    sections[1].page = 2;
    sections[2].page = 4;
    const types: Record<string, SectionType> = { s000: 'spell', s001: 'spell', s002: 'spell' };
    const pdfPages = { 1: 'TEXT-ONE', 2: 'TEXT-TWO', 3: 'TEXT-THREE', 4: 'TEXT-FOUR', 5: 'TEXT-FIVE' };
    const [call] = convertCalls({ sections, types, markdown, pdfPages, source, guides: small, callTokens: 100000 });
    // s000 spans pages 1-2, s001 pages 2-4, s002 page 4 only (no later section).
    for (const t of ['TEXT-ONE', 'TEXT-TWO', 'TEXT-THREE', 'TEXT-FOUR'])
      expect(call.prompt.split(t).length - 1).toBe(1);
    expect(call.prompt).not.toContain('TEXT-FIVE');

    const bare = convertCalls({ sections, types, markdown, source, guides: small, callTokens: 100000 });
    expect(call.meta.tokens).toBeGreaterThan(bare[0].meta.tokens);
  });

  it('tells the model why the last attempt failed', () => {
    const { sections, markdown } = book(2);
    const types: Record<string, SectionType> = { s000: 'spell', s001: 'spell' };
    const [call] = convertCalls({
      sections, types, markdown, source, guides: small, callTokens: 100000,
      redo: { s001: 'level must be a number' },
    });
    expect(call.prompt).toContain('level must be a number');
    expect(call.prompt.split('level must be a number').length - 1).toBe(1);
    const [plain] = convertCalls({ sections, types, markdown, source, guides: small, callTokens: 100000 });
    expect(call.meta.id).not.toBe(plain.meta.id);
  });

  it('asks for a brew object keyed by the type, with the source', () => {
    const { sections, markdown } = book(1);
    const [call] = convertCalls({
      sections, types: { s000: 'creature' }, markdown, source,
      guides: { 'monster-conversion.md': 'Monster guide.' }, callTokens: 100000,
    });
    expect(call.prompt).toContain('"monster"');
    expect(call.prompt).toContain('LostVale');
    expect(call.prompt).toContain('Mira Test');
    expect(call.prompt).toContain('Monster guide.');
  });
});

describe('BREW_PROP', () => {
  it('names a brew prop for every type that has guides', () => {
    expect(Object.keys(BREW_PROP).sort()).toEqual(Object.keys(GUIDES_FOR).sort());
    expect(BREW_PROP.creature).toBe('monster');
    expect(BREW_PROP.race).toBe('race');
    expect(BREW_PROP.spell).toBe('spell');
  });
});

describe('checkConvertReply', () => {
  const call = { sections: ['s000'], type: 'item' as SectionType };
  const ring = { name: 'Ring of Ash', source: 'WRONG', entries: ['Warm.'] };
  const bad = { name: 'Bad Ring', entries: ['Cold.'] };
  const fenced = (o: unknown): string => '```json\n' + JSON.stringify(o) + '\n```';

  it('keeps the valid records of a partly bad reply', () => {
    const seen: Obj[] = [];
    const out = checkConvertReply(fenced({ item: [ring, bad] }), call, {
      taken: new Set(),
      source,
      validate: (doc) => {
        seen.push(doc);
        const rec = (doc.item as Obj[])[0];
        return rec.name === 'Bad Ring' ? ['rarity is missing'] : [];
      },
    });
    expect(out.records.item.map((r) => r.name)).toEqual(['Ring of Ash']);
    expect(out.records.item[0].source).toBe('LostVale');
    expect(out.failed).toEqual([{ section: 's000', name: 'Bad Ring', reason: 'rarity is missing' }]);
    // Each record is checked alone, in a one-source brew.
    expect(seen).toHaveLength(2);
    expect((seen[0].item as Obj[])).toHaveLength(1);
    expect(((seen[0]._meta as Obj).sources as Obj[])[0].json).toBe('LostVale');
  });

  it('a converter name is not converted twice', () => {
    const out = checkConvertReply(fenced({ item: [ring, { ...ring }] }), call, {
      taken: new Set(['item:Heavy Ring']),
      source,
    });
    expect(out.records.item).toHaveLength(1);
    expect(out.failed).toHaveLength(1);
    expect(out.failed[0].reason).toMatch(/already converted/);

    const again = checkConvertReply(fenced({ item: [ring] }), call, {
      taken: new Set(['item:Ring of Ash']),
      source,
    });
    expect(again.records.item ?? []).toEqual([]);
    expect(again.failed[0]).toMatchObject({ name: 'Ring of Ash', reason: expect.stringMatching(/already converted/) });
  });

  it('prose around the fenced reply is fine', () => {
    const text = `Here you go:\n\n${fenced({ _meta: {}, item: [ring] })}\n\nHope that helps.`;
    const out = checkConvertReply(text, call, { taken: new Set(), source });
    expect(out.records.item).toHaveLength(1);
    expect(out.failed).toEqual([]);
  });

  it('fails every section of the call when the reply is not JSON', () => {
    const out = checkConvertReply('sorry, no', { sections: ['s001', 's002'], type: 'item' }, { taken: new Set(), source });
    expect(out.records).toEqual({});
    expect(out.failed.map((f) => f.section)).toEqual(['s001', 's002']);
  });
});
