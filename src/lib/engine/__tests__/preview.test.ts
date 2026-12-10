/** Tests for engine/preview.ts — which entities get 5etools-rebuild's outputs. */
import { describe, it, expect } from 'vitest';
import { richPreview } from '../preview.ts';

const zap = {
  name: 'Zap',
  source: 'HB',
  level: 0,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 60 } },
  components: { v: true, s: true },
  duration: [{ type: 'instant' }],
  entries: ['A {@b crackling} bolt.'],
};

describe('richPreview', () => {
  it('renders a spell every way', () => {
    const p = richPreview('spell', zap);
    expect(p?.html).toContain('data-name="Zap"');
    expect(p?.markdown).toContain('**crackling**');
    expect(p?.text).not.toContain('<');
    expect(p?.embed.title).toBe('Zap');
    expect(p?.embed.color).toBe(0xd64a3c);
    expect(p?.embedLength).toBeGreaterThan(0);
  });

  it('links the card to site paths and shared text to the public site', () => {
    const bolt = { ...zap, entries: ['As {@spell Shield|XPHB}.'] };
    expect(richPreview('spell', bolt)?.html).toContain(
      'href="spells.html#shield_xphb"',
    );
    expect(richPreview('spell', bolt)?.discord).not.toContain('](');
    const shared = richPreview('spell', bolt, {
      siteBase: 'https://x.test/5e',
    });
    expect(shared?.discord).toContain(
      '(https://x.test/5e/spells.html#shield_xphb)',
    );
    expect(shared?.embed.url).toBe('https://x.test/5e/spells.html#zap_hb');
  });

  it('follows the chosen style', () => {
    expect(richPreview('spell', zap, { style: 'one' })?.html).toContain(
      'Evocation Cantrip',
    );
    expect(richPreview('spell', zap, { style: 'classic' })?.html).toContain(
      'Evocation cantrip',
    );
  });

  it('leaves other types and unreadable entities to the old sheet', () => {
    expect(richPreview('feat', { name: 'Keen Mind', source: 'HB' })).toBeNull();
    expect(richPreview('spell', { name: 'No source' })).toBeNull();
    expect(richPreview('spell', null)).toBeNull();
  });
});
