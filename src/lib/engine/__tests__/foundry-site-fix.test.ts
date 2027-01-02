/**
 * Browse Foundry's "Update Foundry" (engine/foundry/site-fix.ts): a model's
 * answer carried out on a document, what it may not touch, and what Foundry
 * dropped; and the parts of a pasted text (engine/foundry/pasted-text.ts).
 */
import { describe, expect, it } from 'vitest';
import { partsByName } from '#lib/engine/foundry/pasted-text.ts';
import { pastedCopy } from '#lib/engine/foundry/site-check.ts';
import {
  applySiteFix,
  notKept,
  siteFixPrompt,
} from '#lib/engine/foundry/site-fix.ts';
import type { Obj } from '#lib/util.ts';

const ACTIVITY = 'aaaaaaaaaaaaaaaa';
const EFFECT = 'eeeeeeeeeeeeeeee';
const CLAW = 'cccccccccccccccc';
const NEW = 'nnnnnnnnnnnnnnnn';
const doc = (): Obj => ({
  _id: 'dddddddddddddddd',
  name: 'Ember Lash',
  type: 'spell',
  img: 'icons/fire.webp',
  ownership: { default: 0 },
  system: {
    type: { value: 'a' },
    range: { value: '60', units: 'ft', special: '' },
    activities: {
      [ACTIVITY]: { _id: ACTIVITY, type: 'save', effects: [{ _id: EFFECT }] },
    },
  },
  effects: [{ _id: EFFECT, name: 'Burning', type: 'base', changes: [] }],
  items: [{ _id: CLAW, name: 'Claw', type: 'weapon', system: { bonus: 1 } }],
});
const apply = (fix: { set?: Obj; remove?: string[] }) =>
  applySiteFix(doc(), { set: {}, remove: [], left: [], ...fix });

describe('an answer carried out', () => {
  it('changes a field and leaves its neighbours, in the document and what is in it', () => {
    const { doc: out, changes } = apply({
      set: {
        'system.range': { value: '120' },
        [`items.${CLAW}.system.bonus`]: 2,
        'system.type.value': 'b',
        name: 'Ember Lash',
      },
    });
    expect(out).toMatchObject({
      system: {
        range: { value: '120', units: 'ft' },
        type: { value: 'b' },
      },
      items: [{ name: 'Claw', system: { bonus: 2 } }],
    });
    // The name was already that.
    expect(changes.map((c) => c.path)).toEqual([
      'system.range',
      `items.${CLAW}.system.bonus`,
      'system.type.value',
    ]);
  });

  it('adds and takes out activities and effects by id', () => {
    const { doc: out } = apply({
      set: {
        [`system.activities.${NEW}`]: { type: 'attack' },
        [`effects.${NEW}`]: { name: 'Singed' },
      },
      remove: [`effects.${EFFECT}`, `system.activities.${ACTIVITY}`],
    });
    expect(out.effects).toEqual([{ _id: NEW, name: 'Singed' }]);
    expect((out.system as Obj).activities).toEqual({
      [NEW]: { _id: NEW, type: 'attack' },
    });
  });

  it.each([
    [{ set: { _id: 'x' } }],
    [{ set: { type: 'feat' } }],
    [{ set: { [`items.${CLAW}.type`]: 'feat' } }],
    [{ set: { 'ownership.default': 3 } }],
    [{ set: { effects: [] } }],
    [{ set: { 'system.__proto__.x': 1 } }],
    [{ set: { 'system.reach.value': 1 } }],
    [{ set: { 'effects.short': { name: 'x' } } }],
    [{ remove: [`effects.${NEW}`] }],
  ])('refuses %j', (fix) => {
    expect(() => apply(fix)).toThrow();
  });

  it('says which changes Foundry dropped, not which it wrote another way', () => {
    const { doc: out, changes } = apply({
      set: {
        'system.range': { value: '120', reach: 5 },
        [`effects.${NEW}`]: { name: 'Singed', statuses: ['burning'] },
      },
    });
    const stored = structuredClone(out) as ReturnType<typeof doc> & {
      system: { range: Obj };
      effects: Obj[];
    };
    stored.system.range = { value: 120, units: 'ft' };
    stored.effects[1].statuses = [];
    expect(notKept(changes, stored)).toEqual([
      'system.range.reach',
      `effects.${NEW}.statuses`,
    ]);
  });
});

it("gives the model the whole document but its keeper's data", () => {
  const prompt = siteFixPrompt(doc(), pastedCopy('Ember Lash', 'Range 120'), [
    { what: 'Range', foundry: '60', local: '120' },
  ]);
  expect(prompt).toContain('"special":""');
  expect(prompt).not.toContain('"ownership"');
  expect(prompt).not.toContain('icons/fire.webp');
});

it("shows an effect the way the world's Foundry has it", () => {
  const prompt = (foundry: string) =>
    siteFixPrompt(doc(), pastedCopy('Ember Lash', ''), [], '', {
      foundry,
      dnd5e: '6.1.2',
    });
  expect(prompt('14.367')).toContain('"system": {"changes": [{"key"');
  expect(prompt('13.351')).toContain('"mode": 2');
  expect(prompt('13.351')).not.toContain('"system": {"changes"');
});

describe('a pasted text', () => {
  const rows = ['Ember Lash', 'Hex', 'Ward'].map((name) => ({
    uuid: name,
    name,
  }));
  it('gives each document its part, past the contents list', () => {
    const parts = partsByName(
      'Hex\nEmber Lash\nWard\n\nEMBER LASH\r\nFire. Hex is different.\n\n**Hex**\nA curse.',
      rows,
    );
    expect(parts['Ember Lash']).toBe('EMBER LASH\nFire. Hex is different.');
    expect(parts.Hex).toBe('**Hex**\nA curse.');
    expect(parts.Ward).toBeUndefined();
  });
  it('takes it all for a document on its own', () => {
    expect(partsByName('A curse.', [rows[1]])).toEqual({ Hex: 'A curse.' });
    expect(partsByName('  ', [rows[1]])).toEqual({});
  });
});
