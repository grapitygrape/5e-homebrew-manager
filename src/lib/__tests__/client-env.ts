/**
 * A Vitest environment that compiles Svelte for the client, with no DOM: for a
 * test of what the runes of a state class do once the view that made it is
 * gone. The server build the other tests run has no effects to destroy.
 * vite.config.ts runs `*.client.svelte.test.ts` in it.
 */
import type { Environment } from 'vitest/environments';

export default {
  name: 'svelte-client',
  viteEnvironment: 'client',
  setup: () => ({ teardown: () => undefined }),
} satisfies Environment;
