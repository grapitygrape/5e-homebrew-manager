/**
 * state/unreleased.svelte.ts — which of the newer features show: Send to
 * Foundry, Build New Source, Browse Foundry and the Foundry half of the Schema
 * Reference. A release build offers no way in to one that isn't in `RELEASED`
 * (no nav entry, menu item, dashboard section or setting), and its address
 * goes home. Its code and API routes are still built. A dev build shows all.
 *
 * A dev build can hide them too (Settings → Developer), to see the app as a
 * release build draws it. That choice is this browser's alone, kept in
 * localStorage; a release build never reads it.
 *
 * Read from Svelte and route files only: plain Node (scripts/) has no
 * `import.meta.env`.
 */
import { redirect } from '@sveltejs/kit';

export type Feature = 'send' | 'build' | 'browse' | 'schema';

/** The ones every build shows. Add one here to release it. */
export const RELEASED: ReadonlySet<Feature> = new Set<Feature>(['schema']);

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
  readonly #released: ReadonlySet<Feature>;
  #store: Store | null;
  #hidden = $state(false);

  constructor(dev: boolean = import.meta.env.DEV, store: Store | null = defaultStore(), released = RELEASED) {
    this.dev = dev;
    this.#released = released;
    this.#store = store;
    this.#hidden = this.dev && readHidden(store);
  }

  /** Hidden by choice in a dev build. */
  get hidden(): boolean {
    return this.#hidden;
  }

  /** Whether the unreleased ones show. */
  get on(): boolean {
    return this.dev && !this.#hidden;
  }

  /** Whether this one shows. */
  shows(feature: Feature): boolean {
    return this.on || this.#released.has(feature);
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

/** The load of a feature's page: when it doesn't show, its address goes home. */
export function featurePage(feature: Feature, show = unreleased.shows(feature)): void {
  if (!show) redirect(307, '/');
}
