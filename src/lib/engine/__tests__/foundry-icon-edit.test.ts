/**
 * Tests for the Foundry icon picker's edit: which image slots an object has,
 * and how setting one changes the editor text without touching the rest.
 */
import { describe, it, expect } from 'vitest';
import { iconChange, iconSlots } from '../foundry/icon-edit.ts';

type Change = { from: number; to: number; insert: string };
const apply = (text: string, c: Change): string =>
  text.slice(0, c.from) + c.insert + text.slice(c.to);

describe('iconSlots', () => {
  it('always offers the object image', () => {
    expect(iconSlots({ name: 'Sword' })).toEqual([
      { target: { kind: 'object' }, label: 'Image', value: '' },
    ]);
  });

  it('adds one slot per existing activity, labelled by name, else type', () => {
    const slots = iconSlots({
      foundryImg: 'icons/a.webp',
      foundryActivities: [{ type: 'attack', name: 'Slash' }, { type: 'save' }],
    });
    expect(slots.map((s) => s.label)).toEqual(['Image', 'Slash', 'save']);
    expect(slots[0].value).toBe('icons/a.webp');
    expect(slots[2].target).toEqual({ kind: 'activity', index: 1 });
  });
});

const ITEM = `{
  "item": [
    {
      "name": "Sword",
      "source": "Me"
    }
  ]
}`;
const itemFrom = (text: string) => text.indexOf('{\n      "name"');

describe('iconChange', () => {
  it('adds foundryImg after the last property, at its indent', () => {
    const path = 'icons/weapons/swords/x.webp';
    const c = iconChange(ITEM, itemFrom(ITEM), { kind: 'object' }, path)!;
    const out = apply(ITEM, c);
    expect(out).toBe(
      ITEM.replace(
        '"source": "Me"',
        `"source": "Me",\n      "foundryImg": "${path}"`,
      ),
    );
    expect(JSON.parse(out).item[0].foundryImg).toBe(path);
  });

  it('replaces an existing foundryImg in place', () => {
    const text = ITEM.replace(
      '"source": "Me"',
      '"source": "Me",\n      "foundryImg": "icons/old.webp"',
    );
    const out = apply(
      text,
      iconChange(text, itemFrom(text), { kind: 'object' }, 'icons/new.webp')!,
    );
    expect(out).not.toContain('icons/old.webp');
    expect(out.match(/foundryImg/g)).toHaveLength(1);
    expect(JSON.parse(out).item[0].foundryImg).toBe('icons/new.webp');
  });

  it('keeps a one-line activity on one line', () => {
    const text = ITEM.replace(
      '"source": "Me"',
      '"source": "Me",\n      "foundryActivities": [{ "type": "attack" }]',
    );
    const c = iconChange(
      text,
      itemFrom(text),
      { kind: 'activity', index: 0 },
      'icons/skills/x.webp',
    )!;
    expect(apply(text, c)).toContain(
      '"foundryActivities": [{ "type": "attack", "img": "icons/skills/x.webp" }]',
    );
  });

  it('fills an empty one-line object', () => {
    const text = '{ "item": [{}] }';
    const out = apply(
      text,
      iconChange(text, text.indexOf('{}'), { kind: 'object' }, 'icons/a.webp')!,
    );
    expect(out).toBe('{ "item": [{ "foundryImg": "icons/a.webp" }] }');
  });

  it('returns null for a missing activity or a non-object offset', () => {
    const text = ITEM.replace(
      '"source": "Me"',
      '"source": "Me",\n      "foundryActivities": [{ "type": "attack" }]',
    );
    expect(
      iconChange(text, itemFrom(text), { kind: 'activity', index: 3 }, 'x'),
    ).toBeNull();
    expect(
      iconChange(text, text.indexOf('"Sword"'), { kind: 'object' }, 'x'),
    ).toBeNull();
  });
});
