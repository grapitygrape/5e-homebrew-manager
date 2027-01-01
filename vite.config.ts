// vite.config.ts — Vite 8 + SvelteKit, with Vitest wired in.
//
// `defineConfig` comes from vitest/config so the `test` block is typed. The
// engine's *.test.ts files import from 'vitest' and use explicit `.ts` relative
// imports — Vite resolves both. `npm test` runs them; CI can gate on coverage.
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import nodeAdapter from '@sveltejs/adapter-node';
import staticAdapter from '@sveltejs/adapter-static';
import type { Plugin } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import { hashGuidesFiles } from './src/lib/engine/audit/published-guides.ts';
import { foundryIcons } from './scripts/lib/foundry-icons.ts';
import { sharedSources } from './scripts/lib/shared-sources.ts';

const root = fileURLToPath(new URL('.', import.meta.url));

/** Compute the bundled guides hash at build/dev time (matches Rust `hash_guides_dir`). */
function computeBundledGuidesHash(guidesDir: string): string {
  if (!existsSync(guidesDir)) return '';
  const files: { path: string; content: string }[] = [];
  const walk = (dir: string, prefix: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) walk(abs, rel);
      else if (entry.isFile()) {
        files.push({ path: rel, content: readFileSync(abs, 'utf8') });
      }
    }
  };
  walk(guidesDir, '');
  return files.length ? hashGuidesFiles(files) : '';
}

const appVersion: string = (() => {
  try {
    const pkg = JSON.parse(
      readFileSync(resolve(root, 'package.json'), 'utf8'),
    ) as {
      version?: string;
    };
    return pkg.version ?? '';
  } catch {
    return '';
  }
})();

const bundledGuidesHash = computeBundledGuidesHash(resolve(root, 'guides'));

// Bring-your-own-data folders that must NOT be watched. If they live inside the
// project (e.g. ./guides) Vite's HMR watcher tries to watch every file; a large,
// network-mounted, or locked file throws EBUSY and crashes the dev server on
// Windows. Data is read on demand by the server, never watched.
//
// These are ROOT-ANCHORED absolute paths, not `**/name/**` globs. An unanchored
// glob matches any path segment anywhere — `**/guides/**` silently un-watched
// `src/routes/guides/`, so edits to that route (including its <style> block)
// never triggered HMR. Anchoring is the whole point; don't revert to `**/`.
const UNWATCHED = [
  '.cache',
  'guides',
  'homebrew',
  'lists',
  'data-sources',
  'hbm-config.json',
  // Cargo's crates and output. A .pdb the linker holds open throws the same EBUSY.
  'crates',
  'target',
  'src-tauri',
].map((p) => resolve(root, p).replace(/\\/g, '/'));

/** True for the data folders above and anything inside them. Windows-safe: both
 *  sides are normalised to forward slashes before comparing. */
const isUnwatched = (file: string): boolean => {
  const f = file.replace(/\\/g, '/');
  return UNWATCHED.some((u) => f === u || f.startsWith(`${u}/`));
};

// Opt-in polling escape hatch: `HBM_POLL=1 npm run dev`. Native filesystem
// events are the fast path and the default, but they can be swallowed on
// Windows by antivirus/indexing, by editors that save atomically (write-temp
// then rename), or on any network/virtualised mount. Polling always works; it
// just costs CPU. If HBM_POLL=1 fixes your HMR, the cause was event delivery.
const poll = process.env.HBM_POLL === '1';

// SvelteKit config (SvelteKit 3 takes it here; svelte.config.js is no longer read).
//
// Two builds, picked per run:
//   - Web (`npm run build`): adapter-node. The server routes stay so the
//     manager can be reached from other machines on the LAN, and the Foundry
//     bridge runs in SvelteKit.
//   - Desktop (`npm run tauri:build`): adapter-static as a single-page app.
//     Pages load through lib/api, which calls Tauri commands, so no server is
//     needed. Nothing is prerendered, and SvelteKit renders the fallback page
//     with SSR off. Tauri serves index.html for any path it can't find, so
//     deep links work.
//
// The Tauri CLI sets TAURI_ENV_PLATFORM for its beforeBuildCommand. To try the
// desktop build without Tauri, set it yourself before `npm run build`.
const desktop = Boolean(process.env.TAURI_ENV_PLATFORM);

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __BUNDLED_GUIDES_HASH__: JSON.stringify(bundledGuidesHash),
  },
  plugins: [
    // The mimic-ui, renderer and 5e-markdown copies, re-synced from their repos
    // on dev start and build, and while dev runs.
    sharedSources(),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: desktop
        ? staticAdapter({ fallback: 'index.html' })
        : nodeAdapter(),
    }),
    watchDiagnostics(),
    // Dev only: Foundry's core icons for the Parser's icon picker.
    foundryIcons(),
    jsonRendererCard(),
  ],
  server: {
    watch: {
      ignored: [isUnwatched],
      ...(poll ? { usePolling: true, interval: 300 } : {}),
    },
  },
  dev: {
    // Source maps make the browser point at app.css / the real <style> block
    // instead of an injected blob, so you can confirm a hot update actually
    // landed rather than guessing from the rendered result.
    sourcemap: { js: true, css: true },
  },
  test: {
    // Env first: config modules read HBM_* when they load.
    // Services read through lib/fs; tests use the real disk via Node.
    setupFiles: [
      'src/lib/server/__tests__/setup-env.ts',
      'src/lib/server/__tests__/setup-fs.ts',
    ],
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['src/**/*.{test,spec}.{js,ts}', 'scripts/**/*.test.ts'],
          exclude: [...configDefaults.exclude, 'src/**/*.client.svelte.test.ts'],
          // The engine is pure (no DOM); a node environment keeps these tests fast.
          environment: 'node',
        },
      },
      {
        // What runes do once their view is gone: only Svelte's client build has effects.
        extends: true,
        test: {
          name: 'client',
          include: ['src/**/*.client.svelte.test.ts'],
          environment: './src/lib/__tests__/client-env.ts',
        },
      },
    ],
  },
});

/**
 * Dev only: the site's JSON renderer tab (src/lib/json-renderer-card) as one
 * classic script at /__hbm/json-renderer-card.js. Debug builds of hm-core
 * fetch it and append it to the site-browser script, so it reaches the Site
 * Browser window and the :5050 preview. Built on first request and again
 * after any watched file changes.
 */
function jsonRendererCard(): Plugin {
  let built: Promise<string> | null = null;
  const buildCard = async () => {
    const { build } = await import('vite');
    const out = await build({
      configFile: false,
      root,
      logLevel: 'warn',
      build: {
        write: false,
        minify: false,
        copyPublicDir: false,
        lib: {
          entry: resolve(root, 'src/lib/json-renderer-card/index.ts'),
          formats: ['iife'],
          name: 'hbmJsonRendererCard',
        },
      },
    });
    for (const result of Array.isArray(out) ? out : [out]) {
      if (!('output' in result)) continue;
      const chunk = result.output.find((o) => o.type === 'chunk');
      if (chunk && chunk.type === 'chunk') return chunk.code;
    }
    throw new Error('The JSON renderer card built no script.');
  };
  return {
    name: 'hbm:json-renderer-card',
    apply: 'serve',
    configureServer(server) {
      for (const event of ['add', 'change', 'unlink'])
        server.watcher.on(event, () => (built = null));
      server.middlewares.use('/__hbm/json-renderer-card.js', (_req, res) => {
        built ??= buildCard();
        built.then(
          (code) => {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.end(code);
          },
          (err: unknown) => {
            built = null;
            res.statusCode = 500;
            res.end(String(err));
          },
        );
      });
    },
  };
}

/**
 * Dev-only instrumentation. Prints every file event the watcher delivers and
 * every HMR payload pushed to the browser, so a failure to refresh can be
 * attributed rather than guessed at:
 *
 *   [watch] change src/app.css   → OS event arrived; watcher is healthy.
 *   [hmr]   update src/app.css   → server sent the update; fault is client-side
 *                                  (dead websocket, service worker, hard cache).
 *   neither line on save         → the OS event never arrived. Retry with
 *                                  HBM_POLL=1; if that fixes it, it was event
 *                                  delivery, not Vite.
 *
 * Set HBM_WATCH_DEBUG=0 to silence. Costs nothing in build/preview — `apply`
 * restricts this plugin to `vite dev`.
 */
function watchDiagnostics() {
  return {
    name: 'hbm:watch-diagnostics',
    apply: 'serve' as const,
    configureServer(server: {
      watcher: { on: (e: string, cb: (f: string) => void) => void };
      ws: {
        send: (p: unknown) => void;
        on: (e: string, cb: () => void) => void;
        clients: Set<unknown>;
      };
      config: { root: string };
    }) {
      if (process.env.HBM_WATCH_DEBUG === '0') return;

      // Normalise slashes BEFORE stripping the root: chokidar hands back
      // backslashes on Windows while config.root uses forward slashes, so
      // stripping first silently no-ops and prints the full absolute path.
      const norm = (f: string) => f.replace(/\\/g, '/');
      const rootDir = norm(server.config.root);
      const rel = (f: string) =>
        norm(f).replace(rootDir, '').replace(/^\//, '');

      for (const event of ['add', 'change', 'unlink'] as const) {
        server.watcher.on(event, (file: string) => {
          console.log(`\x1b[2m[watch]\x1b[0m ${event} ${rel(file)}`);
        });
      }

      // The decisive signal. `clients` is the set of live HMR websockets. If a
      // update goes out with clients=0, the browser never opened the socket and
      // no server-side change will ever reach it — look at the browser, not Vite.
      server.ws.on('connection', () =>
        console.log(
          `\x1b[32m[ws]\x1b[0m    client connected (${server.ws.clients.size})`,
        ),
      );

      const send = server.ws.send.bind(server.ws);
      server.ws.send = (payload: unknown) => {
        const p = payload as { type?: string; updates?: { path: string }[] };
        const n = server.ws.clients.size;
        if (p?.type === 'update') {
          console.log(
            `\x1b[36m[hmr]\x1b[0m   update ${p.updates?.map((u) => rel(u.path)).join(', ')} \x1b[2m→ clients=${n}\x1b[0m`,
          );
        } else if (p?.type === 'full-reload') {
          console.log(
            `\x1b[33m[hmr]\x1b[0m   full-reload \x1b[2m→ clients=${n}\x1b[0m`,
          );
        }
        return send(payload);
      };
    },
  };
}
