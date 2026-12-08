import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  RADIOACTIVE_STORAGE_KEY,
  _resetRadioactive,
  loadRadioactiveName,
  radioactive,
  radioactiveName,
} from './radioactive.svelte.ts';
import { parseRadioactive } from '#lib/services/setup-defaults.ts';
import {
  DEFAULT_NAME,
  cleanName,
  renameImporter,
} from '../../../foundry-homebrew-bridge/scripts/lib/importer-name.js';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

let store: ReturnType<typeof memoryStore>;
beforeEach(() => {
  store = memoryStore();
  _resetRadioactive(store);
});
afterEach(() => _resetRadioactive(null));

describe('radioactive', () => {
  it("shows the gist's name wherever a message says Neptunium, and remembers it", async () => {
    expect(radioactive("Neptunium's World Content Blocklist")).toBe("Neptunium's World Content Blocklist");

    await loadRadioactiveName(async () => ({ radioactive: 'plutonium' }));

    expect(radioactiveName()).toBe('Plutonium');
    expect(radioactive("Set Neptunium's settings in Neptunium")).toBe("Set Plutonium's settings in Plutonium");
    expect(store.data.get(RADIOACTIVE_STORAGE_KEY)).toBe('Plutonium');
  });

  it('keeps the last name when the gist is out of reach, and drops it when the gist has none', async () => {
    _resetRadioactive(memoryStore({ [RADIOACTIVE_STORAGE_KEY]: 'Plutonium' }));
    await loadRadioactiveName(async () => {
      throw new Error('offline');
    });
    expect(radioactiveName()).toBe('Plutonium');

    await loadRadioactiveName(async () => ({ repos: {} }));
    expect(radioactiveName()).toBe('Neptunium');
  });
});

describe('parseRadioactive', () => {
  it('takes a plain name only', () => {
    expect(parseRadioactive({ radioactive: ' Plutonium ' })).toBe('Plutonium');
    expect(parseRadioactive({ radioactive: '<b>x</b>' })).toBeNull();
    expect(parseRadioactive({ radioactive: 'a'.repeat(41) })).toBeNull();
    expect(parseRadioactive({ radioactive: 3 })).toBeNull();
    expect(parseRadioactive(null)).toBeNull();
  });
});

describe('bridge renameImporter', () => {
  it('rewrites only HM-BRIDGE strings, nested or flat, always from the original', () => {
    const translations: Record<string, unknown> = {
      'HM-BRIDGE': { title: 'Neptunium settings updated', other: 'No importer here' },
      'HM-BRIDGE.flat': 'Neptunium has no importer',
      CORE: { thing: 'Neptunium stays' },
    };
    const originals = new Map();

    expect(renameImporter(translations, originals, 'Plutonium')).toBe(2);
    expect(translations['HM-BRIDGE']).toEqual({ title: 'Plutonium settings updated', other: 'No importer here' });
    expect(translations['HM-BRIDGE.flat']).toBe('Plutonium has no importer');
    expect(translations.CORE).toEqual({ thing: 'Neptunium stays' });

    renameImporter(translations, originals, DEFAULT_NAME);
    expect((translations['HM-BRIDGE'] as Record<string, string>).title).toBe('Neptunium settings updated');
  });

  it('falls back to Neptunium for a name that is not plain', () => {
    expect(cleanName('Plutonium')).toBe('Plutonium');
    expect(cleanName('<img src=x>')).toBe('Neptunium');
  });
});
