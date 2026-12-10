import { describe, it, expect } from 'vitest';
import { srdTag } from '../foundry/srd.ts';

// As 5etools marks them: `srd` / `srd52` is true, or the SRD's name when it differs.
const SPELLS = [
  { name: "Bigby's Hand", source: 'PHB', srd: 'Arcane Hand' },
  { name: "Bigby's Hand", source: 'XPHB', srd52: 'Arcane Hand' },
  { name: 'Minor Illusion', source: 'PHB', srd: true },
  { name: 'Minor Illusion', source: 'XPHB', srd52: true },
  { name: 'Toll the Dead', source: 'XGE' },
];

describe('srdTag', () => {
  it("finds dnd5e's SRD spell in the book of its rules year, under 5etools' name", () => {
    expect(srdTag({ name: 'Arcane Hand', kind: 'spell', rules: '2014' }, SPELLS)).toBe("@spell[Bigby's Hand|PHB]");
    expect(srdTag({ name: 'Minor Illusion', kind: 'spell', rules: '2024' }, SPELLS)).toBe('@spell[Minor Illusion|XPHB]');
  });

  it('gives nothing for a name 5etools has not marked, or no rules year', () => {
    expect(srdTag({ name: 'Toll the Dead', kind: 'spell', rules: '2014' }, SPELLS)).toBeNull();
    expect(srdTag({ name: 'Minor Illusion', kind: 'spell', rules: '' }, SPELLS)).toBeNull();
  });
});
