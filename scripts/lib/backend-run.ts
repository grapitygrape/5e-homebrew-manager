/**
 * scripts/lib/backend-run.ts — run Homebrew Manager pipeline actions
 * (`prepare`, `local`, `publish`, `full`) and publish preflight checks
 * from Node CLI scripts.
 *
 * Prefers a running local `hm-backend` daemon (e.g. from `npm run dev:web`)
 * so its live preview server stays up. Otherwise executes a fresh prebuilt
 * `target/{debug,release}/hm-backend` binary directly when Rust sources
 * haven't changed, falling back to `cargo run --quiet -p hm-backend`.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type PipelineAction = 'prepare' | 'local' | 'publish' | 'full';

export interface PipelineLogEntry {
  level: string;
  message: string;
}

export interface PipelineSummary {
  ok: boolean;
  warnings?: string[];
  logs?: PipelineLogEntry[];
  previewUrl?: string | null;
}

export interface BackendRunResult {
  ok: boolean;
  via: 'http' | 'binary' | 'cargo';
  previewUrl: string | null;
}

export interface PreflightReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const ROOT = path.resolve(import.meta.dirname, '../..');
const DEFAULT_BACKEND_URL = 'http://127.0.0.1:5059';

/** Format one PipelineEvent for terminal output. */
export function formatPipelineLog(entry: PipelineLogEntry): {
  isError: boolean;
  line: string;
} {
  switch (entry.level) {
    case 'step':
      return { isError: false, line: `\n${entry.message}` };
    case 'warn':
      return { isError: false, line: `  [warn] ${entry.message}` };
    case 'error':
      return { isError: true, line: `  [error] ${entry.message}` };
    case 'done':
      return { isError: false, line: `\n${entry.message}` };
    default:
      return { isError: false, line: `  ${entry.message}` };
  }
}

/** Newest mtimeMs across a file or directory tree (skipping `target/` and `.git/`). */
function newestMtimeMs(target: string): number {
  let st: fs.Stats;
  try {
    st = fs.statSync(target);
  } catch {
    return 0;
  }
  if (st.isFile()) return st.mtimeMs;
  if (!st.isDirectory()) return 0;

  let max = 0;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(target, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (entry.name === 'target' || entry.name === '.git') continue;
    const child = newestMtimeMs(path.join(target, entry.name));
    if (child > max) max = child;
  }
  return max;
}

/**
 * Returns the newest prebuilt `hm-backend` binary under `target/{debug,release}`
 * if it is at least as new as the workspace Rust sources (`Cargo.toml`,
 * `Cargo.lock`, `crates/hm-core`, `crates/hm-backend`). Otherwise `null`.
 */
export function findFreshBackendBinary(
  root = ROOT,
  platform: NodeJS.Platform = process.platform,
): string | null {
  const exeName = platform === 'win32' ? 'hm-backend.exe' : 'hm-backend';
  const candidates = [
    path.join(root, 'target', 'debug', exeName),
    path.join(root, 'target', 'release', exeName),
  ];

  let bestBin: string | null = null;
  let bestMtime = 0;
  for (const candidate of candidates) {
    try {
      const st = fs.statSync(candidate);
      if (st.isFile() && st.mtimeMs > bestMtime) {
        bestBin = candidate;
        bestMtime = st.mtimeMs;
      }
    } catch {
      // Binary not built yet.
    }
  }
  if (!bestBin) return null;

  const sourceRoots = [
    path.join(root, 'Cargo.toml'),
    path.join(root, 'Cargo.lock'),
    path.join(root, 'crates', 'hm-core'),
    path.join(root, 'crates', 'hm-backend'),
  ];
  const latestSource = Math.max(...sourceRoots.map(newestMtimeMs));
  return bestMtime >= latestSource ? bestBin : null;
}

async function isDaemonUp(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/api/health`, {
      signal: AbortSignal.timeout(800),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function runViaDaemon(
  baseUrl: string,
  action: PipelineAction,
  dryRun: boolean,
): Promise<BackendRunResult> {
  console.log(`  using running hm-backend at ${baseUrl}`);
  const res = await fetch(`${baseUrl}/api/rpc/run_pipeline`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, dryRun }),
  });
  const body = (await res.json().catch(() => null)) as
    | (PipelineSummary & { message?: string })
    | null;

  if (!res.ok || !body) {
    const msg = body?.message ?? `HTTP ${res.status} from ${baseUrl}`;
    console.error(`  [error] ${msg}`);
    return { ok: false, via: 'http', previewUrl: null };
  }

  for (const entry of body.logs ?? []) {
    const { isError, line } = formatPipelineLog(entry);
    if (isError) console.error(line);
    else console.log(line);
  }
  return {
    ok: Boolean(body.ok),
    via: 'http',
    previewUrl: body.previewUrl ?? null,
  };
}

/** Locate vcvars64.bat on Windows when cl.exe isn't already on PATH. */
function findVcvars(env: NodeJS.ProcessEnv): string | null {
  if (process.platform !== 'win32') return null;
  if (spawnSync('where', ['cl'], { stdio: 'ignore', env }).status === 0) {
    return null;
  }
  const vswhere = path.join(
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
    'Microsoft Visual Studio\\Installer\\vswhere.exe',
  );
  if (!fs.existsSync(vswhere)) return null;
  try {
    const found = execFileSync(
      vswhere,
      [
        '-latest',
        '-products',
        '*',
        '-find',
        'VC\\Auxiliary\\Build\\vcvars64.bat',
      ],
      { encoding: 'utf8' },
    )
      .trim()
      .split(/\r?\n/)[0];
    return found || null;
  } catch {
    return null;
  }
}

function runCliArgs(
  cliArgs: string[],
  forceCargo = process.env.HBM_FORCE_CARGO === '1',
): { ok: boolean; via: 'binary' | 'cargo' } {
  if (!forceCargo) {
    const prebuilt = findFreshBackendBinary(ROOT);
    if (prebuilt) {
      const res = spawnSync(prebuilt, cliArgs, {
        cwd: ROOT,
        stdio: 'inherit',
      });
      return { ok: res.status === 0, via: 'binary' };
    }
  }

  const cargoBin = path.join(os.homedir(), '.cargo', 'bin');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${cargoBin}${path.delimiter}${process.env.PATH ?? ''}`,
  };
  const cargoArgs = ['run', '--quiet', '-p', 'hm-backend', '--', ...cliArgs];

  const vcvars = findVcvars(env);
  const res = vcvars
    ? spawnSync(
        'cmd.exe',
        ['/c', `call "${vcvars}" >nul && cargo ${cargoArgs.join(' ')}`],
        // cmd.exe doesn't read Node's \" escaping, so pass the quotes through as-is.
        { cwd: ROOT, stdio: 'inherit', env, windowsVerbatimArguments: true },
      )
    : spawnSync('cargo', cargoArgs, {
        cwd: ROOT,
        stdio: 'inherit',
        env,
        shell: process.platform === 'win32',
      });

  return { ok: res.status === 0, via: 'cargo' };
}

/** Run a pipeline action via the running daemon if available, else via `hm-backend run`. */
export async function runBackendPipeline(
  action: PipelineAction,
  {
    dryRun = false,
    backendUrl = process.env.HBM_BACKEND_URL ?? DEFAULT_BACKEND_URL,
  }: { dryRun?: boolean; backendUrl?: string } = {},
): Promise<BackendRunResult> {
  const baseUrl = backendUrl.replace(/\/+$/, '');
  if (await isDaemonUp(baseUrl)) {
    return runViaDaemon(baseUrl, action, dryRun);
  }
  const args = ['run', action];
  if (dryRun) args.push('--dry-run');
  const { ok, via } = runCliArgs(args);
  return { ok, via, previewUrl: null };
}

/** Run publish preflight checks via the running daemon if available, else via `hm-backend check`. */
export async function runBackendPreflight({
  backendUrl = process.env.HBM_BACKEND_URL ?? DEFAULT_BACKEND_URL,
}: { backendUrl?: string } = {}): Promise<{ ok: boolean }> {
  const baseUrl = backendUrl.replace(/\/+$/, '');
  if (await isDaemonUp(baseUrl)) {
    console.log(`  using running hm-backend at ${baseUrl}`);
    const res = await fetch(`${baseUrl}/api/rpc/preflight_publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const body = (await res.json().catch(() => null)) as
      | (PreflightReport & { message?: string })
      | null;
    if (!res.ok || !body) {
      const msg = body?.message ?? `HTTP ${res.status} from ${baseUrl}`;
      console.error(`  [error] ${msg}`);
      return { ok: false };
    }
    for (const warn of body.warnings ?? []) console.log(`  [warn] ${warn}`);
    for (const err of body.errors ?? []) console.error(`  [error] ${err}`);
    if (body.ok) console.log('  ✔ Publish preflight checks passed.');
    return { ok: Boolean(body.ok) };
  }
  const { ok } = runCliArgs(['check']);
  return { ok };
}
