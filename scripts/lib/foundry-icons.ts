/**
 * scripts/lib/foundry-icons.ts — the dev server serves Foundry's core icons
 * (`<app>/resources/app/public/icons`) for the Parser's icon picker.
 *
 * Dev only: the plugin is `apply: 'serve'`, so no build ever carries Foundry's
 * files or a list of them. The settings store each install's data folder, not
 * the app folder; a standard install keeps `App` beside `Data`, so that's where
 * it looks. HBM_FOUNDRY_APP (the folder holding `resources/`) overrides it.
 * The folder is worked out here, never taken from the browser.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import type { Plugin } from 'vite';
import { resolveConfigPath } from '../../src/lib/server/config-path.ts';
import { dirname, join, normalize } from '../../src/lib/fs/path.ts';

/** What `/__foundry-icons/index.json` answers. */
export type FoundryIconIndex =
  | { configured: true; root: string; icons: string[] }
  | { configured: true; root: null; tried: string[] }
  | { configured: false };

type Env = Record<string, string | undefined>;

const ICONS_IN_APP = 'resources/app/public/icons';
const TYPES: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
};
const ext = (p: string): string =>
  p.slice(p.lastIndexOf('.') + 1).toLowerCase();

/** Where the icons folder may be: the override first, then beside each data folder. */
export function iconsRootCandidates(env: Env, dataPaths: string[]): string[] {
  const out: string[] = [];
  if (env.HBM_FOUNDRY_APP) out.push(join(env.HBM_FOUNDRY_APP, ICONS_IN_APP));
  for (const data of dataPaths)
    if (data.trim())
      out.push(join(dirname(normalize(data.trim())), 'App', ICONS_IN_APP));
  return out;
}

export function findIconsRoot(
  candidates: string[],
  isDir: (p: string) => boolean,
): string | null {
  return candidates.find(isDir) ?? null;
}

/** Every image under the folder, as Foundry writes it: `icons/…`. */
export function listIcons(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, rel: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(join(dir, e.name), r);
      else if (e.isFile() && TYPES[ext(e.name)]) out.push(r);
    }
  };
  walk(root, 'icons');
  return out.sort();
}

/** The file for a request path like `icons/weapons/x.webp`, or null outside the folder. */
export function resolveIconFile(root: string, urlPath: string): string | null {
  let rel: string;
  try {
    rel = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (!rel.startsWith('icons/') || rel.includes('\0')) return null;
  const file = normalize(join(dirname(root), rel));
  return file.startsWith(`${root}/`) ? file : null;
}

/** The index for a parsed hbm-config.json. */
export function iconIndex(
  env: Env,
  config: unknown,
  isDir: (p: string) => boolean,
): FoundryIconIndex {
  const app = (
    config as {
      app?: {
        foundryEnabled?: boolean;
        foundryInstalls?: { dataPath?: string }[];
      };
    }
  )?.app;
  if (app?.foundryEnabled === false) return { configured: false };
  const tried = iconsRootCandidates(
    env,
    (app?.foundryInstalls ?? []).map((i) => i.dataPath ?? ''),
  );
  if (!tried.length) return { configured: false };
  const root = findIconsRoot(tried, isDir);
  return root
    ? { configured: true, root, icons: listIcons(root) }
    : { configured: true, root: null, tried };
}

const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

function readConfig(): unknown {
  const path = resolveConfigPath({
    env: process.env,
    cwd: process.cwd(),
    platform: process.platform,
    home: homedir(),
    exists: existsSync,
  });
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return {};
  }
}

export function foundryIcons(): Plugin {
  // A found folder is kept for the server's life; otherwise each request looks
  // again, so fixing the settings doesn't need a restart.
  let found: Extract<FoundryIconIndex, { root: string }> | null = null;
  const index = (): FoundryIconIndex => {
    if (found) return found;
    const ix = iconIndex(process.env, readConfig(), isDir);
    if (ix.configured && ix.root) found = ix;
    return ix;
  };

  return {
    name: 'hbm:foundry-icons',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__foundry-icons', (req, res) => {
        const path = (req.url ?? '').split('?')[0].replace(/^\//, '');
        if (path === 'index.json') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(index()));
          return;
        }
        const ix = index();
        const file =
          ix.configured && ix.root ? resolveIconFile(ix.root, path) : null;
        if (!file || !existsSync(file) || !TYPES[ext(file)]) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', TYPES[ext(file)]);
        res.setHeader('Cache-Control', 'max-age=3600');
        res.end(readFileSync(file));
      });
    },
  };
}
