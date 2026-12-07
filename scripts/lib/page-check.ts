/**
 * scripts/lib/page-check.ts — headless Chrome page checks shared by
 * `scripts/upstream-update.ts` and `scripts/site-apply.ts`.
 */
import fs from 'node:fs';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { touchedPages } from './upstream.ts';
import { CUSTOMIZER_DIR } from './upstream-git.ts';

/** Extract file paths touched by a unified git diff (e.g. `customizer/upstream.patch`). */
export function patchTouchedFiles(patchText: string): string[] {
  const files = new Set<string>();
  for (const line of patchText.split(/\r?\n/)) {
    const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (match) files.add(match[2]);
  }
  return [...files];
}

/** Reserve an ephemeral localhost port for the temporary dev server. */
function pickFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Could not bind an ephemeral port')));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(url: string, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

/**
 * Starts the customizer dev server on a free port and runs
 * `customizer/shell/check.mjs` against the HTML pages affected by `changedFiles`.
 */
export async function runPageCheck(
  site: string,
  changedFiles: string[],
): Promise<boolean> {
  const existingPages = fs
    .readdirSync(site)
    .filter((f) => f.endsWith('.html'))
    .map((f) => f.replace(/\.html$/, ''));
  const pages = touchedPages(changedFiles, existingPages);
  if (!pages.length) {
    console.log('  ✔ no HTML pages to check');
    return true;
  }
  console.log(`  checking ${pages.length} page(s): ${pages.join(', ')}`);

  const port = await pickFreePort();
  const baseUrl = `http://127.0.0.1:${port}/`;
  const server = spawn(process.execPath, ['shell/dev-server.mjs'], {
    cwd: CUSTOMIZER_DIR,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverErr = '';
  server.stderr?.on('data', (chunk) => {
    serverErr += String(chunk);
  });

  try {
    await waitForServer(`${baseUrl}__module-warnings`);
    const res = spawnSync(
      process.execPath,
      [
        'shell/check.mjs',
        `--base=${baseUrl}`,
        `--pages=${pages.join(',')}`,
        '--widths=1920,390',
      ],
      { cwd: CUSTOMIZER_DIR, stdio: 'inherit' },
    );
    return res.status === 0;
  } catch (e) {
    const detail = serverErr.trim() ? `\n${serverErr.trim()}` : '';
    throw new Error(
      `Dev server failed during --check-pages: ${(e as Error).message}${detail}`,
    );
  } finally {
    server.kill();
  }
}
