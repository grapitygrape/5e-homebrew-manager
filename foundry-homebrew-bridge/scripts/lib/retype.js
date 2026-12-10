/**
 * lib/retype.js — bookkeeping for swapping an item whose replacement is
 * another type. Foundry can't change a pending item's type, so the original
 * lands first and is replaced after (intercept.js, RETYPING).
 *
 * An importer may still be working on what it just made: Plutonium patches
 * items after creating them, and a list send sets their price. So while the
 * bridge imports, it holds landed swaps, runs each when its importer asks for
 * the item (`settle`), and runs any left when the hold ends.
 *
 * Pure: the swap itself is a `run` function the caller hands over. A run must
 * not throw; it reports its own failure and returns the item that stands.
 */

/** @template T */
export function createRetypes() {
  /** @type {Map<string, T>} */
  const pending = new Map();
  /** @type {Map<string, () => Promise<any>>} */
  const held = new Map();
  let holds = 0;

  return {
    /** Remember a swap for after its item lands; the token goes on the item. */
    mark(/** @type {T} */ swap) {
      const token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      pending.set(token, swap);
      return token;
    },

    /** The swap a token marks, once; null for an unknown token (another client's). */
    take(/** @type {string | undefined} */ token) {
      if (!token || !pending.has(token)) return null;
      const swap = pending.get(token);
      pending.delete(token);
      return swap ?? null;
    },

    /** A marked item landed: run its swap now, or hold it while the bridge imports. */
    landed(/** @type {string} */ uuid, /** @type {() => Promise<any>} */ run) {
      if (holds) held.set(uuid, run);
      else void run();
    },

    /** What stands for an imported document: its replacement once a held swap runs, else itself. */
    async settle(doc) {
      const run = doc ? held.get(doc.uuid) : undefined;
      if (!run) return doc;
      held.delete(doc.uuid);
      return (await run()) ?? doc;
    },

    /** Run `fn` holding swaps; any it didn't settle run when the last hold ends. */
    async hold(/** @type {() => Promise<any>} */ fn) {
      holds += 1;
      try {
        return await fn();
      } finally {
        holds -= 1;
        if (!holds) {
          const left = [...held.values()];
          held.clear();
          for (const run of left) await run();
        }
      }
    },
  };
}
