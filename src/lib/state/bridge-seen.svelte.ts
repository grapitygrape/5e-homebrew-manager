/**
 * state/bridge-seen.svelte.ts - the last time each Foundry origin connected
 * through the bridge, kept in localStorage.
 *
 * An install added by manifest has no data folder to check, so a live
 * connection is the only proof the module is in place. Remembering it lets
 * Settings still say the bridge was recognized while Foundry is closed.
 * The foundry store notes every poll's clients here.
 */
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';

export interface SeenWorld {
  world: string;
  moduleVersion: string;
  /** Epoch ms of the last poll that saw it. */
  at: number;
}

export const BRIDGE_SEEN_STORAGE_KEY = 'hbm-bridge-seen';

// The poll runs every 5s; a minute-old "last seen" is close enough.
const REWRITE_AFTER_MS = 60_000;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStore = (): Store | null =>
  typeof window === 'undefined' ? null : window.localStorage;

function read(store: Store | null): Record<string, SeenWorld> {
  try {
    const raw = store?.getItem(BRIDGE_SEEN_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, SeenWorld>)
      : {};
  } catch {
    return {};
  }
}

let store: Store | null = defaultStore();
const seen = $state<{ byOrigin: Record<string, SeenWorld> }>({
  byOrigin: read(store),
});

/** Worlds seen before, by origin (`http://host:port`). Reactive. */
export const bridgeSeen = {
  get byOrigin(): Readonly<Record<string, SeenWorld>> {
    return seen.byOrigin;
  },
};

/** Record the connected clients; writes only when something worth keeping changed. */
export function noteBridgeClients(
  clients: BridgeClientInfo[],
  now = Date.now(),
): void {
  let changed = false;
  const next = { ...seen.byOrigin };
  for (const c of clients) {
    if (!c.origin) continue;
    const prev = next[c.origin];
    if (
      prev &&
      prev.world === c.world &&
      prev.moduleVersion === c.moduleVersion &&
      now - prev.at < REWRITE_AFTER_MS
    )
      continue;
    next[c.origin] = { world: c.world, moduleVersion: c.moduleVersion, at: now };
    changed = true;
  }
  if (!changed) return;
  seen.byOrigin = next;
  try {
    store?.setItem(BRIDGE_SEEN_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Still remembered for this session.
  }
}

/** Swap the storage and reload from it (for tests). */
export function resetBridgeSeen(nextStore: Store | null = defaultStore()): void {
  store = nextStore;
  seen.byOrigin = read(store);
}
