/**
 * state/radioactive.svelte.ts - the name shown for the Foundry importer module.
 *
 * INTENT
 *   The app calls it Neptunium. When the defaults gist has a `radioactive`
 *   value, every message a person reads uses that name instead, here and in
 *   the bridge's messages inside Foundry (sent as a `name` command). Code
 *   names (routes, module ids, settings keys) stay "neptunium". The last name
 *   the gist gave is kept in localStorage, so it holds while offline.
 */
import { fetchDefaults, parseRadioactive } from '#lib/services/setup-defaults.ts';

export const DEFAULT_RADIOACTIVE = 'Neptunium';
export const RADIOACTIVE_STORAGE_KEY = 'hbm-radioactive';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const defaultStore = (): Store | null =>
  typeof window === 'undefined' ? null : window.localStorage;

let store: Store | null = defaultStore();
const state = $state({ name: store?.getItem(RADIOACTIVE_STORAGE_KEY) || DEFAULT_RADIOACTIVE });

/** The importer's display name. Reactive. */
export const radioactiveName = (): string => state.name;

/** `text` with "Neptunium" shown as the gist's name. */
export function radioactive(text: string): string {
  return state.name === DEFAULT_RADIOACTIVE
    ? text
    : text.replaceAll(DEFAULT_RADIOACTIVE, state.name);
}

/** Read the name from the gist. A gist without one goes back to Neptunium; a failed fetch keeps the last name. */
export async function loadRadioactiveName(
  fetchJson: () => Promise<unknown> = fetchDefaults,
): Promise<void> {
  let raw: unknown;
  try {
    raw = await fetchJson();
  } catch {
    return;
  }
  const name = parseRadioactive(raw);
  state.name = name ?? DEFAULT_RADIOACTIVE;
  try {
    if (name) store?.setItem(RADIOACTIVE_STORAGE_KEY, name);
    else store?.removeItem(RADIOACTIVE_STORAGE_KEY);
  } catch {
    // Storage full or blocked: the name still holds for this session.
  }
}

/** Tests: swap the storage and start from what it holds. */
export function _resetRadioactive(next: Store | null): void {
  store = next;
  state.name = store?.getItem(RADIOACTIVE_STORAGE_KEY) || DEFAULT_RADIOACTIVE;
}
