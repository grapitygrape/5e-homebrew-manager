/**
 * lib/state/runtime.svelte.ts - which runtime the app is in and what it can
 * do, asked once per session.
 *
 * The desktop app knows at once. A browser asks the server
 * (/api/capabilities); until it answers, `caps` is null and views draw their
 * web-only state. +layout.svelte starts the probe; a view that has work to
 * do once it knows uses whenKnown().
 */
import {
  getCapabilities,
  isTauri,
  TAURI_CAPABILITIES,
  type RuntimeCapabilities,
} from '#lib/api/index.ts';

class Runtime {
  /** What this runtime can do; null until the server has said. */
  caps = $state<RuntimeCapabilities | null>(null);

  /** Running in the desktop app. */
  get tauri(): boolean {
    return isTauri();
  }

  /** The capabilities, asking if need be. Null when the server can't say. */
  hydrate = async (): Promise<RuntimeCapabilities | null> => {
    if (this.#known()) return this.caps;
    try {
      // getCapabilities() shares one request and retries after a failure.
      return (this.caps = await getCapabilities());
    } catch {
      return null;
    }
  };

  /**
   * Run `fn` with the capabilities: at once when they're known (always, in
   * the desktop app), otherwise when the server answers. Returns a cancel for
   * a view that goes away first. A failed probe runs nothing, as a view
   * without the answer stays in its web-only state.
   */
  whenKnown = (fn: (caps: RuntimeCapabilities) => void): (() => void) => {
    if (this.#known()) {
      fn(this.caps!);
      return () => {};
    }
    let live = true;
    void this.hydrate().then((caps) => {
      if (live && caps) fn(caps);
    });
    return () => {
      live = false;
    };
  };

  #known(): boolean {
    if (!this.caps && isTauri()) this.caps = TAURI_CAPABILITIES;
    return this.caps !== null;
  }
}

export const runtime = new Runtime();
