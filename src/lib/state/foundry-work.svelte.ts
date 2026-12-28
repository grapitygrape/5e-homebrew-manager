/**
 * lib/state/foundry-work.svelte.ts: what the Foundry tab's parts
 * (foundry-tab.svelte.ts, entry-update.svelte.ts) share about work with a
 * world.
 *
 * - `Writes`: how far a send, update or undo of an entry is, and what the last
 *   one came to. Kept by page, so a tab made later shows it. It goes once it
 *   has been seen and its card is left or opened again, or when the entry has
 *   another version.
 * - `WorldQueue`: a world is asked one thing at a time, as a slow one can take
 *   minutes. What comes meanwhile waits, and then only what is still wanted is
 *   asked.
 */
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import type { ExportOutcome, ExportProgress } from '#lib/foundry-export.ts';
import type { SendPage } from '#lib/state/send-page.svelte.ts';
import { worldKey } from '#lib/state/world-pick.svelte.ts';

export const BUSY =
  "Send to Foundry is working on this book. Try again when it's done.";
/** How long the cursor rests in an entry before the world is asked about it. */
export const REST_MS = 500;

/** An entry in a world. */
export const targetOf = (row: SendRow, world: BridgeClientInfo): string =>
  `${row.id}\n${worldKey(world)}`;

/** What a write from the tab came to. */
export interface Written {
  did: 'send' | 'update' | 'undo';
  /** `targetOf` it. */
  target: string;
  /** `versionOf` as it went. */
  version: string;
  /** A card has shown it. */
  seen: boolean;
  /** Of a send or an update. */
  outcome: ExportOutcome | null;
  /** Why it stopped; '' when it didn't. */
  error: string;
  /** How many of the file's versions an update was to write. */
  picked?: number;
  /** What an undo left as it was, by name. */
  kept?: string[];
  /** The time of the update an undo was of. */
  undid?: string;
}

export class Writes {
  progress = $state.raw<ExportProgress | null>(null);
  last = $state.raw<Written | null>(null);
  /** How many writes of an entry to a world have ended, well or not, by `targetOf`. */
  ended = $state.raw<Record<string, number>>({});

  end(target: string, last: Written | null): void {
    this.last = last;
    this.ended = { ...this.ended, [target]: (this.ended[target] ?? 0) + 1 };
  }

  /** `last`, when it's of this entry as it is now, in this world. */
  lastOf(
    page: SendPage,
    row: SendRow | undefined,
    world: BridgeClientInfo | undefined,
  ): Written | null {
    const { last } = this;
    return last &&
      row &&
      world &&
      last.target === targetOf(row, world) &&
      last.version === page.versionOf(row)
      ? last
      : null;
  }
}

const writes = new WeakMap<SendPage, Writes>();
export function writesOf(page: SendPage): Writes {
  let own = writes.get(page);
  if (!own) writes.set(page, (own = new Writes()));
  return own;
}

export class WorldQueue {
  /** The question each world is on, by its connection. `done` never rejects. */
  #on = $state.raw<Record<string, { id: string; done: Promise<void> }>>({});
  /** The questions that wait for that. */
  #waiting = $state.raw<ReadonlySet<string>>(new Set());

  /** The world is being asked this, or will be once it has answered. */
  isAsked(clientId: string, id: string): boolean {
    return this.#on[clientId]?.id === id || this.#waiting.has(id);
  }

  /**
   * `ask` the question `id`, once the world has answered what it's on, if it's
   * still `wanted` then. Being on that very one already is enough, unless
   * `again`: then it's asked once more. `ask` doesn't reject.
   */
  take(
    clientId: string,
    id: string,
    ask: () => Promise<void>,
    wanted: () => boolean,
    again = false,
  ): Promise<void> {
    const now = this.#on[clientId];
    if (now?.id === id && !again) return now.done;
    if (now) {
      this.#waiting = new Set([...this.#waiting, id]);
      return now.done.then(() => {
        this.#waiting = new Set([...this.#waiting].filter((w) => w !== id));
        return wanted() ? this.take(clientId, id, ask, wanted) : undefined;
      });
    }
    const done = ask().finally(() => {
      const { [clientId]: _, ...rest } = this.#on;
      this.#on = rest;
    });
    this.#on = { ...this.#on, [clientId]: { id, done } };
    return done;
  }
}
