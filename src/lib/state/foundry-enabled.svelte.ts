/**
 * state/foundry-enabled.svelte.ts — is Foundry integration on (Settings →
 * Foundry, or the Dashboard's Get started switch). Every Foundry view, nav
 * entry and poll reads `foundryEnabled.on`.
 *
 * The saved value is in hbm-config.json; the last one seen is kept in
 * localStorage too, so a restart doesn't flash Foundry UI before the config
 * answers. +layout.svelte loads it once; Settings, Setup and the Dashboard set it.
 */
import { getFoundryEnabled, saveFoundryEnabled } from '#lib/api/index.ts';
import { errorText } from '#lib/util.ts';

export const FOUNDRY_ENABLED_STORAGE_KEY = 'hbm-foundry-enabled';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStore = (): Store | null =>
  typeof window === 'undefined' ? null : window.localStorage;

function readCached(store: Store | null): boolean {
  try {
    return store?.getItem(FOUNDRY_ENABLED_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export class FoundryEnabled {
  #store: Store | null;
  #on = $state(true);

  constructor(store: Store | null = defaultStore()) {
    this.#store = store;
    this.#on = readCached(store);
  }

  get on(): boolean {
    return this.#on;
  }

  /** Take the value the config holds, e.g. after a Settings save. */
  set(on: boolean): void {
    this.#on = on;
    try {
      this.#store?.setItem(FOUNDRY_ENABLED_STORAGE_KEY, String(on));
    } catch {
      // Blocked storage only costs the flash-free start.
    }
  }

  /** Read the saved value. A failed read keeps the last one. */
  load = async (): Promise<void> => {
    try {
      this.set(await getFoundryEnabled());
    } catch {
      // Keep the cached value.
    }
  };

  /** Save a change, then show what was saved. */
  save = async (on: boolean): Promise<void> => {
    this.set(await saveFoundryEnabled(on));
  };

  /** A switch is saving its change. */
  saving = $state(false);
  /** Why the last switch change didn't save. */
  error = $state('');

  /** For the switches that save as they're clicked (Setup, Get started). */
  change = async (on: boolean): Promise<void> => {
    this.saving = true;
    this.error = '';
    try {
      await this.save(on);
    } catch (e) {
      this.error = errorText(e);
    } finally {
      this.saving = false;
    }
  };
}

export const foundryEnabled = new FoundryEnabled();
