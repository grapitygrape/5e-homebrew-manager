/** Tests for worldLabel — how Send to Foundry names a connected world. */
import { describe, it, expect } from 'vitest';
import { worldLabel } from '#lib/engine/foundry/world-label.ts';
import type { FoundryInstall } from '#lib/data/config.ts';

const installs: FoundryInstall[] = [
  { urls: ['http://localhost:30000', 'https://play.example.com'], dataPath: '' },
  { urls: ['http://localhost:30001'], dataPath: '' },
];

describe('worldLabel', () => {
  it('labels a world with its install', () => {
    // The world connects from the install's second URL; the label still names the first.
    const label = worldLabel({ world: 'Ashveil', origin: 'https://play.example.com' }, installs);
    expect(label).toBe('Ashveil — localhost:30000');
  });

  it('two installs on one host are told apart by port', () => {
    const a = worldLabel({ world: 'Ashveil', origin: 'http://localhost:30000' }, installs);
    const b = worldLabel({ world: 'Ashveil', origin: 'http://localhost:30001' }, installs);
    expect(a).toBe('Ashveil — localhost:30000');
    expect(b).toBe('Ashveil — localhost:30001');
    expect(a).not.toBe(b);
  });

  it('an unknown origin falls back to its host', () => {
    expect(worldLabel({ world: 'Ashveil', origin: 'http://10.0.0.5:30000' }, installs)).toBe(
      'Ashveil — 10.0.0.5:30000',
    );
    // A malformed origin never throws; the raw string is shown.
    expect(worldLabel({ world: 'Ashveil', origin: 'not a url' }, installs)).toBe('Ashveil — not a url');
  });
});
