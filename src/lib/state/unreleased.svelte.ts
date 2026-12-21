/**
 * state/unreleased.svelte.ts — what only a dev build shows: Build New Source,
 * Browse Foundry, Export to Foundry, Prepare for Foundry and the Foundry half
 * of the Schema Reference. They aren't ready to ship, so a release build
 * offers no way in (no nav entry, menu item, dashboard section or setting)
 * and their addresses go home. Their code and API routes are still built.
 *
 * A dev build can hide them too (Settings → Developer), to see the app as a
 * release build draws it. That choice is this browser's alone, kept in
 * localStorage; a release build never reads it.
 *
 * Read from Svelte and route files only: plain Node (scripts/) has no
 * `import.meta.env`.
 */
import { redirect } from '@sveltejs/kit';

export const HIDE_UNRELEASED_STORAGE_KEY = 'hbm-hide-unreleased';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStore = (): Store | null =>
  typeof window === 'undefined' ? null : window.localStorage;

function readHidden(store: Store | null): boolean {
  try {
    return store?.getItem(HIDE_UNRELEASED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export class Unreleased {
  /** True under `npm run dev`, `dev:web` and `tauri:dev`; false in a release build. */
  readonly dev: boolean;
  #store: Store | null;
  #hidden = $state(false);

  constructor(dev: boolean = import.meta.env.DEV, store: Store | null = defaultStore()) {
    this.dev = dev;
    this.#store = store;
    this.#hidden = dev && readHidden(store);
  }

  /** Hidden by choice in a dev build. */
  get hidden(): boolean {
    return this.#hidden;
  }

  /** Whether the unreleased features show. */
  get on(): boolean {
    return this.dev && !this.#hidden;
  }

  /** Hide them as a release build does, or show them again. */
  hide(hidden: boolean): void {
    this.#hidden = hidden;
    try {
      this.#store?.setItem(HIDE_UNRELEASED_STORAGE_KEY, String(hidden));
    } catch {
      // Blocked storage only costs the choice at the next start.
    }
  }
}

export const unreleased = new Unreleased();

/** An unreleased page's load: when they don't show, its address goes home. */
export function unreleasedPage(show: boolean = unreleased.on): void {
  if (!show) redirect(307, '/');
}
