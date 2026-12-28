/**
 * lib/state/world-pick.svelte.ts - which connected world Send to Foundry
 * sends to.
 *
 * A lone world is picked by itself only while it's the only one seen, so a
 * world that reloads never leaves the send pointing at another one. A chosen
 * world that goes away stays chosen: a reload gives it a new client id, so
 * it's known again by its world id and address.
 */
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';

/** A world, whichever connection it has now. */
export const worldKey = (c: Pick<BridgeClientInfo, 'worldId' | 'origin'>): string => `${c.worldId}|${c.origin}`;

export class WorldPick {
  #chosen = $state.raw<BridgeClientInfo | null>(null);
  /** How many times one was chosen: what was asked about a world before another was isn't asked of it still. */
  picks = $state(0);
  #seen = new Set<string>();

  /** The world a send goes to, of those connected now. */
  world(clients: BridgeClientInfo[]): BridgeClientInfo | undefined {
    for (const c of clients) this.#seen.add(worldKey(c));
    const chosen = this.#chosen;
    if (!chosen) return clients.length === 1 && this.#seen.size === 1 ? clients[0] : undefined;
    return (
      clients.find((c) => c.clientId === chosen.clientId) ?? clients.find((c) => worldKey(c) === worldKey(chosen))
    );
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
