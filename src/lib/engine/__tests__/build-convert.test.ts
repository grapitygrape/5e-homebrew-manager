/**
 * Tests for engine/build convert requests and their check: sections batched
 * by type to the call size, the pages and redo notes in the prompt, and a
 * brew-shaped reply checked record by record.
 */
import { describe, it, expect } from 'vitest';
import { BREW_PROP, GUIDES_FOR, checkConvertReply, convertCalls, headingOwners, missingSections, recordKey, CONVERT_KIND, CONVERT_TEMPLATE } from '../build/index.ts';
import { parseJsonReply } from '../intake/reply.ts';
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
  it('asks book text for "bookData", the list the run reads it from', () => {
    const { sections, markdown } = book(1);
    const [call] = convertCalls({ sections, types: { s000: 'book' }, markdown, source, guides: small, callTokens: 100000 });
    expect(call.prompt).toContain('Put the records under "bookData"');
    expect(call.prompt).not.toContain('Put the records under "book";');
  });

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

  it("splits subclasses between records, not inside one; one too big alone is cut by section", () => {
    const { sections, markdown } = book(7);
    const types: Record<string, SectionType> = Object.fromEntries(sections.map((s) => [s.id, 'subclass']));
    const guides = { 'subclass-conversion.md': 'Subclass guide.' };
    const sized = (n: number): number =>
      convertCalls({ sections: sections.slice(0, n), types, markdown, source, guides, callTokens: 100000 })[0].meta.tokens;
    // Room for four sections: two subclasses of three each go one to a call, not four and two.
    const callTokens = sized(4) + 5;
    const calls = convertCalls({ sections: sections.slice(0, 6), types, markdown, source, guides, callTokens, starts: ['s000', 's003'] });
    expect(calls.map((c) => c.sections)).toEqual([['s000', 's001', 's002'], ['s003', 's004', 's005']]);
    // A subclass of five sections can't fit: cut by section, and the next one starts its own call.
    const big = convertCalls({ sections, types, markdown, source, guides, callTokens, starts: ['s000', 's005'] });
    expect(big.map((c) => c.sections)).toEqual([['s000', 's001', 's002', 's003'], ['s004'], ['s005', 's006']]);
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

  it("labels the PDF's pages with their printed numbers", () => {
    const { sections, markdown } = book(1);
    sections[0].page = 3;
    const [call] = convertCalls({
      sections,
      types: { s000: 'spell' },
      markdown,
      pdfPages: { 3: 'TEXT-THREE' },
      pageOffset: -2,
      source,
      guides: small,
      callTokens: 100000,
    });
    expect(call.prompt).toContain('--- page 1 ---\nTEXT-THREE');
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

describe('convertCalls sizing and wording', () => {
  it('keeps a call with PDF pages within the call size', () => {
    const { sections, markdown } = book(3);
    sections.forEach((s, n) => (s.page = n + 1));
    const types: Record<string, SectionType> = { s000: 'spell', s001: 'spell', s002: 'spell' };
    const pdfPages = { 1: 'one '.repeat(60), 2: 'two '.repeat(60), 3: 'three '.repeat(60) };
    const base = { sections, types, markdown, pdfPages, source, guides: small };
    const two = convertCalls({ ...base, types: { s000: 'spell', s001: 'spell' }, callTokens: 100000 })[0].meta.tokens;
    const callTokens = two - 5;
    const calls = convertCalls({ ...base, callTokens });
    expect(calls.length).toBeGreaterThan(1);
    for (const c of calls) expect(c.meta.tokens).toBeLessThanOrEqual(callTokens);
    expect(calls.flatMap((c) => c.sections)).toEqual(['s000', 's001', 's002']);
  });

  it('a quote in the source name does not break the example', () => {
    const { sections, markdown } = book(1);
    const odd = { ...source, full: 'The "Lost" Vale', author: 'Mira "M" Test' };
    const [call] = convertCalls({ sections, types: { s000: 'spell' }, markdown, source: odd, guides: small, callTokens: 100000 });
    const example = call.prompt.split('\n').find((l) => l.startsWith('{"_meta"'))!;
    const parsed = JSON.parse(example.replace(', "spell": [ ... ]}', '}')) as Obj;
    expect(((parsed._meta as Obj).sources as Obj[])[0].full).toBe('The "Lost" Vale');
  });

  it('still reads right when the guide text is missing', () => {
    const { sections, markdown } = book(1);
    const [call] = convertCalls({ sections, types: { s000: 'spell' }, markdown, source, guides: {}, callTokens: 100000 });
    expect(call.prompt).not.toMatch(/follow the guide/i);
    expect(call.prompt).not.toContain('=== GUIDE');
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

describe('parseJsonReply', () => {
  it('reads an unfenced reply with prose and a trailing comma', () => {
    expect(parseJsonReply('Here: {"item": [{"name": "A"},],}')).toEqual({ value: { item: [{ name: 'A' }] } });
    expect(parseJsonReply('no json').error).toBeDefined();
  });
});

describe('checkConvertReply', () => {
  const call = { sections: ['s000'], type: 'item' as SectionType };
  const ring = { name: 'Ring of Ash', source: 'WRONG', entries: ['Warm.'] };
  const bad = { name: 'Bad Ring', entries: ['Cold.'] };
  const fenced = (o: unknown): string => '```json\n' + JSON.stringify(o) + '\n```';

  it("puts a magic variant's source in inherits, where its schema has it", () => {
    const lunar = { name: 'Lunar Weapon', source: 'WRONG', requires: [{ weapon: true }], inherits: { source: 'WRONG', rarity: 'uncommon' } };
    const out = checkConvertReply(fenced({ magicvariant: [lunar] }), call, { taken: new Set(), source });
    expect(out.records.magicvariant[0]).not.toHaveProperty('source');
    expect(out.records.magicvariant[0].inherits).toEqual({ source: 'LostVale', rarity: 'uncommon' });
  });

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

  it("leaves out a record another section heads, read off the PDF page they share; keeps one no heading names", () => {
    const texts = {
      s363: "##### **29 BOTTLED SLIME**\nThis slime can form in place of a potion.\n##### **34 WITCH'S LAMENT**\nA rain cloud weeps for you.",
      s364: '##### **35 SPIRIT APPENDAGE**\nYou grow a spirit limb.\n\nA potion whose heading the page lost.',
    };
    const own = { sections: ['s364'], type: 'item' as SectionType, text: { s364: texts.s364 } };
    const reply = fenced({
      item: [
        { name: 'Spirit Appendage', entries: ['You grow a spirit limb.'] },
        { name: 'Bottled Slime', entries: ['This slime can form in place of a potion.'] },
        { name: 'Witch’s Lament', entries: ['A rain cloud weeps for you.'] },
        { name: 'Moss Tonic', entries: ['A potion whose heading the page lost.'] },
      ],
    });
    const out = checkConvertReply(reply, own, { taken: new Set(['item:bottled slime']), source, owners: headingOwners(texts) });
    expect(out.records.item.map((r) => r.name)).toEqual(['Spirit Appendage', 'Moss Tonic']);
    expect(out.failed).toEqual([]);
    // A name the request's own text has stays, though another section heads it.
    const bold = { ...own, text: { s364: `${texts.s364}\n**Bottled Slime.** A copy for the table.` } };
    const kept = checkConvertReply(reply, bold, { taken: new Set(), source, owners: headingOwners(texts) });
    expect(kept.records.item.map((r) => r.name)).toContain('Bottled Slime');
  });

  it("takes a subclass another request made as its next part, not a repeat", () => {
    const part = { name: 'Path of Ash', shortName: 'Ash', className: 'Barbarian', classSource: 'PHB', subclassFeatures: ['Cinder Step|Barbarian|PHB|Ash|LostVale|6'] };
    const out = checkConvertReply(fenced({ subclass: [part] }), { sections: ['s000'], type: 'subclass' }, {
      taken: new Set([recordKey('subclass', part)]),
      source,
    });
    expect(out.records.subclass).toHaveLength(1);
    expect(out.failed).toEqual([]);
  });

  it('prose around the fenced reply is fine', () => {
    const text = `Here you go:\n\n${fenced({ _meta: {}, item: [ring] })}\n\nHope that helps.`;
    const out = checkConvertReply(text, call, { taken: new Set(), source });
    expect(out.records.item).toHaveLength(1);
    expect(out.failed).toEqual([]);
  });

  it('keeps repeated class features that differ by level', () => {
    const asi = (level: number): Obj => ({ name: 'Ability Score Improvement', className: 'Warden', classSource: 'LostVale', level });
    const feature = { sections: ['s000'], type: 'class' as SectionType };
    const out = checkConvertReply(fenced({ classFeature: [asi(4), asi(8)] }), feature, { taken: new Set(), source });
    expect(out.records.classFeature.map((r) => r.level)).toEqual([4, 8]);
    expect(out.failed).toEqual([]);
    // The same level twice is still a repeat, and the key is what the run keeps.
    const again = checkConvertReply(fenced({ classFeature: [asi(4)] }), feature, {
      taken: new Set([recordKey('classFeature', asi(4))]),
      source,
    });
    expect(again.failed[0].reason).toMatch(/already converted/);
    expect(recordKey('item', { name: 'Ring' })).toBe('item:ring');
    expect(recordKey('subclassFeature', { name: 'Rage', className: 'Warden', subclassShortName: 'Ash', level: 3 })).toBe(
      'subclassfeature:rage|warden|ash|3',
    );
  });

  it('puts a record failure on the section whose text names it', () => {
    const out = checkConvertReply(
      fenced({ item: [ring, bad] }),
      { sections: ['s001', 's002'], type: 'item', text: { s001: 'The Ring of Ash is warm.', s002: 'A cursed BAD RING lurks.' } },
      { taken: new Set(), source, validate: (doc) => ((doc.item as Obj[])[0].name === 'Bad Ring' ? ['no rarity'] : []) },
    );
    expect(out.failed).toEqual([{ section: 's002', name: 'Bad Ring', reason: 'no rarity' }]);
    const lost = checkConvertReply(fenced({ item: [bad] }), { sections: ['s001', 's002'], type: 'item', text: { s001: 'x', s002: 'y' } }, {
      taken: new Set(), source, validate: () => ['no rarity'],
    });
    expect(lost.failed[0].section).toBe('s001');
  });

  it('fails every section of the call when the reply is not JSON', () => {
    const out = checkConvertReply('sorry, no', { sections: ['s001', 's002'], type: 'item' }, { taken: new Set(), source });
    expect(out.records).toEqual({});
    expect(out.failed.map((f) => f.section)).toEqual(['s001', 's002']);
  });
});

describe('missingSections', () => {
  /** Sections as [heading, level, text], and what a reply gave for them. */
  const missing = (
    type: SectionType,
    parts: [string, number, string][],
    records: Record<string, Obj[]>,
    over: { ids?: string[]; kept?: Record<string, Obj[]> } = {},
  ): string[] => {
    const outline = parts.map(([heading, level], n) => section(n, { heading, level }));
    const texts = Object.fromEntries(parts.map(([heading, level, text], n) => [outline[n].id, `${'#'.repeat(level)} ${heading}\n\n${text}`]));
    return missingSections({ ids: over.ids ?? outline.map((s) => s.id), type, outline, texts, records, kept: over.kept ?? {} }).map((m) => m.section);
  };
  const ASH: [string, number, string] = ['Ash Walker', 2, 'You ignore difficult terrain made of ash and sand.'];
  const SALT: [string, number, string] = ['Salt Tongue', 2, 'You learn two languages of your choice, and the Ash Walker answers when you call.'];

  it('names the section no record came back for, also when its text mentions a record', () => {
    expect(missing('feat', [ASH, SALT], { feat: [{ name: 'Ash Walker', entries: ['x'] }] })).toEqual(['s001']);
    expect(missing('feat', [ASH, SALT], { feat: [{ name: 'Ash Walker' }, { name: 'SALT TONGUE' }] })).toEqual([]);
  });

  it('leaves out a heading with nothing under it, and one over sections that have their records', () => {
    expect(missing('feat', [['Feats', 1, ''], ASH], { feat: [{ name: 'Ash Walker' }] })).toEqual([]);
    expect(missing('feat', [['Feats', 1, 'New feats for a harsh land, one for each road.'], ASH], { feat: [{ name: 'Ash Walker' }] })).toEqual([]);
    // Its sections went into a request of their own: they are counted there.
    expect(missing('feat', [['Feats', 1, 'New feats for a harsh land, one for each road.'], ASH], {}, { ids: ['s000'] })).toEqual([]);
  });

  it('leaves out a section whose words are in a record, or whose record goes by another name', () => {
    const traits: [string, number, string] = ['Reed Folk Traits', 3, 'You can hold your breath for an hour, and you swim as fast as you walk.'];
    const folk = { name: 'Reed Folk', entries: ['They live in the fen.', 'You can hold your breath for an hour, and you swim as fast as you walk.'] };
    expect(missing('race', [['Reed Folk', 2, 'They live in the fen.'], traits], { race: [folk] })).toEqual([]);
    // A subrace left out isn't in its species' record.
    const high: [string, number, string] = ['High Reed Folk', 3, 'Your legs are long, so mud and shallow water never slow you down.'];
    expect(missing('race', [['Reed Folk', 2, 'They live in the fen.'], traits, high], { race: [folk] })).toEqual(['s002']);
    // Named in the text only, and named by the model.
    expect(missing('item', [['Wands', 2, 'A Crooked Shelf holds them all.']], { item: [{ name: 'Crooked Shelf' }] })).toEqual([]);
    expect(missing('item', [['Rods of the Deep', 2, 'A rod that glows when struck.']], { item: [{ name: 'Ember Rod' }] })).toEqual([]);
  });

  it("counts a record of this type from an earlier request, and not another kind's of the same name", () => {
    expect(missing('feat', [ASH], {}, { kept: { feat: [{ name: 'Ash Walker' }] } })).toEqual([]);
    expect(missing('feat', [ASH], {}, { kept: { monster: [{ name: 'Ash Walker' }] } })).toEqual(['s000']);
  });

  it('asks no record of book text', () => {
    expect(missing('book', [ASH], {})).toEqual([]);
  });
});
