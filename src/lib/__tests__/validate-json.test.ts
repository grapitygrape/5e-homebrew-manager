/** Tests for shared JSON validator and client-side preview helpers. */
import { describe, it, expect } from 'vitest';
import type { EntitySchema } from '../engine/audit';
import {
  buildValidationResult,
  validationSummaryText,
  sampleValidatorJson,
  renderEntityPreview,
} from '../validate-json.ts';

const featSchema = {
  entityType: 'feat',
  arrayProp: 'feat',
  label: 'Feat',
  source: 'schema',
  properties: [],
  required: ['name'],
} as EntitySchema;

describe('buildValidationResult', () => {
  it('returns empty when input is blank', () => {
    expect(buildValidationResult('', featSchema)).toEqual({ kind: 'empty' });
  });

  it('returns noschema when schema is missing', () => {
    expect(buildValidationResult('{}', null)).toEqual({ kind: 'noschema' });
  });

  it('returns badjson on invalid JSON', () => {
    const r = buildValidationResult('{', featSchema);
    expect(r.kind).toBe('badjson');
  });

  it('validates a single entity object', () => {
    const r = buildValidationResult(
      JSON.stringify({ name: 'Test' }),
      featSchema,
    );
    expect(r.kind).toBe('done');
    if (r.kind === 'done') {
      expect(r.count).toBe(1);
      expect(r.errs).toBe(0);
    }
  });

  it('unwraps the schema array prop', () => {
    const r = buildValidationResult(
      JSON.stringify({ feat: [{ name: 'A' }, { name: 'B' }] }),
      featSchema,
    );
    expect(r.kind).toBe('done');
    if (r.kind === 'done') expect(r.count).toBe(2);
  });
});

describe('validationSummaryText', () => {
  it('reports a clean pass', () => {
    expect(
      validationSummaryText(
        { kind: 'done', count: 1, errs: 0, warns: 0, lines: [], first: {} },
        'Feat',
      ),
    ).toBe('Valid — 1 Feat passed.');
  });
});

describe('sampleValidatorJson', () => {
  it('returns pretty-printed sample JSON', () => {
    const json = sampleValidatorJson(featSchema);
    expect(json.split('\n').length).toBeGreaterThan(1);
    expect(JSON.parse(json)).toBeTypeOf('object');
  });
});

describe('renderEntityPreview', () => {
  it('renders a standard entity to display HTML client-side', () => {
    const html = renderEntityPreview('feat', {
      name: 'Keen Mind',
      source: 'HB',
      entries: ['You always know which way is north.'],
    });
    expect(html).toContain('Keen Mind');
    expect(html).toContain('which way is north');
  });

  it("renders a spell as 5etools-rebuild's card", () => {
    const html = renderEntityPreview('spell', {
      name: 'Zap',
      source: 'HB',
      level: 1,
      school: 'V',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'feet', amount: 60 } },
      components: { v: true },
      duration: [{ type: 'instant' }],
      entries: ['Deal {@damage 1d6} lightning damage.'],
    });
    expect(html).toContain('class="spell spell-card"');
    expect(html).toContain('Level 1 Evocation');
    expect(html).toContain('data-roll="1d6"');
  });

  it("renders a magicvariant as 5etools-rebuild's item card without mutating input", () => {
    const variant = {
      name: 'Frost Weapon',
      entries: ['Deals extra cold damage.'],
      inherits: {
        source: 'HB',
        rarity: 'rare',
      },
    };
    const html = renderEntityPreview('magicvariant', variant);
    expect(html).toContain('class="item item-card"');
    expect(html).toContain('Rare');
    expect(html).toContain('extra cold damage');
    expect('rarity' in variant).toBe(false);
  });

  it('picks the renderer by brew array, not entity type', () => {
    // entityTypeFor files class features under "feat"; they aren't feats.
    const html = renderEntityPreview('classFeature', {
      name: 'Spark',
      source: 'HB',
      className: 'Zapper',
      classSource: 'HB',
      level: 1,
      entries: ['You spark.'],
    });
    expect(html).not.toContain('feat-card');
    expect(html).toContain('You spark.');
  });

  it('normalizes magicvariant inherits for the old sheet', () => {
    const variant = {
      name: 'Frost Weapon',
      entries: ['Deals extra cold damage.'],
      inherits: { source: 'HB', rarity: 'rare' },
    };
    // Not a brew array the rebuild renders, so engine/render's sheet.
    const html = renderEntityPreview('variant', variant, 'item');
    expect(html).toContain('rarity-rare');
    expect(html).toContain('<em>HB</em>');
    expect('rarity' in variant).toBe(false);
  });
});
