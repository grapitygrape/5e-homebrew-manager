/**
 * lib/state/world-pick.svelte.ts - which connected world Send to Foundry
 * sends to.
 *
 * A lone world is picked by itself only while it's the only one seen, so a
 * world that reloads never leaves the send pointing at another one. A chosen
 * world that goes away stays chosen: a reload gives it a new client id, so
 * it's known again by what it's kept under.
 */
import type { WorldRef } from '#lib/engine/foundry/send-log.ts';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';

type Named = Pick<BridgeClientInfo, 'worldId' | 'worldUid' | 'origin'>;

/** Two installs can each have a world of this id, so an older bridge's is told by its address. */
const addressKey = (c: Named): string => `${c.worldId}|${c.origin}`;

/** A world, whichever connection it has now, and at whichever address once its bridge says its own id (1.20.0). */
export const worldKey = (c: Named): string => (c.worldUid ? `${c.worldId}|${c.worldUid}` : addressKey(c));

/** The world as its records are kept, and what they were under before its bridge said its id. */
export const worldOf = (c: Named & Pick<BridgeClientInfo, 'world'>): WorldRef => ({
  key: worldKey(c),
  name: c.world,
  ...(c.worldUid && { was: addressKey(c) }),
});

/** Also when only one of them says its id: its module was updated between. */
const isSame = (a: Named, b: Named): boolean =>
  worldKey(a) === worldKey(b) || (!a.worldUid !== !b.worldUid && addressKey(a) === addressKey(b));

export class WorldPick {
  #chosen = $state.raw<BridgeClientInfo | null>(null);
  /** How many times one was chosen: what was asked about a world before another was isn't asked of it still. */
  picks = $state(0);
  #seen = new Set<string>();

  /** The world a send goes to, of those connected now. */
  world(clients: BridgeClientInfo[]): BridgeClientInfo | undefined {
    for (const c of clients) {
      this.#seen.delete(addressKey(c));
      this.#seen.add(worldKey(c));
    }
    const chosen = this.#chosen;
    if (!chosen) return clients.length === 1 && this.#seen.size === 1 ? clients[0] : undefined;
    return clients.find((c) => c.clientId === chosen.clientId) ?? clients.find((c) => isSame(c, chosen));
  }

  /** The chosen world, while it isn't connected. */
  gone(clients: BridgeClientInfo[]): BridgeClientInfo | null {
    return this.world(clients) ? null : this.#chosen;
  }

  choose(client: BridgeClientInfo | undefined): void {
    this.#chosen = client ?? null;
    this.picks++;
  }
}
