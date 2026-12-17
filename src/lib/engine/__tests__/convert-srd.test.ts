/**
 * The bundled SRD data (convert/srd.ts, written by `npm run srd:data`) and
 * the report of links it can't resolve: what a creator with no site data
 * gets (roadmap SETUP-1).
 */
import { describe, expect, it } from 'vitest';
import { convertBook, loadSrd } from '../convert/index.ts';

const CASTER = [
  '## Ash Mage',
  '',
  '*Medium humanoid (human), neutral evil*',
  '',
  '**Armor Class** 12',
  '',
  '**Hit Points** 40 (9d8)',
  '',
  '**Speed** 30 ft.',
  '',
  '| STR | DEX | CON | INT | WIS | CHA |',
  '|---|---|---|---|---|---|',
  '| 9 (-1) | 14 (+2) | 11 (+0) | 17 (+3) | 12 (+1) | 11 (+0) |',
  '',
  '**Senses** passive Perception 11',
  '',
  '**Languages** Common',
  '',
  '**Challenge** 6 (2,300 XP)',
  '',
  '***Spellcasting.*** The mage is a 9th-level spellcaster. Its spellcasting ability is Intelligence (spell save DC 14, +6 to hit with spell attacks). The mage has the following wizard spells prepared:',
  '',
  '- Cantrips (at will): *toll the dead*',
  '- 3rd level (3 slots): *fireball*',
].join('\n');

describe('converting with the bundled SRD data', () => {
  it('links what the SRD holds and reports the link it cannot make', async () => {
    const srd = await loadSrd();
    expect(srd.attribution).toMatch(/Creative Commons Attribution 4\.0/);
    // Only the SRD: the goblin is in it, the beholder isn't.
    const creatures = srd.refs.creatures.map(([n]) => n);
    expect(creatures).toContain('Goblin');
    expect(creatures).not.toContain('Beholder');
    const r = convertBook({
      markdown: CASTER,
      refs: srd.refs,
      source: 'TestBook',
      edition: 'classic',
      sections: {},
    });
    const text = JSON.stringify(r.monster);
    expect(text).toContain('{@spell fireball}');
    expect(text).not.toContain('{@spell toll the dead');
    expect(r.report.sections.get('Links not resolved')).toEqual([
      `spell 'toll the dead' in a stat block's spellcasting`,
    ]);
  });
});
