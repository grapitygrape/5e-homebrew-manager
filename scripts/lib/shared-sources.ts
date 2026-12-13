/**
 * scripts/lib/shared-sources.ts — keeps the copies of the shared repos current.
 *
 * Three folders are generated copies of repos checked out next to this one:
 *
 *   src/lib/ui/mimic              ← ../mimic-ui        (design tokens and components)
 *   src/lib/engine/json-renderer  ← ../5etools-rebuild (the JSON renderer)
 *   src/lib/engine/markdown       ← ../5e-markdown     (book markdown, shared with DMM Notetaker)
 *
 * As a Vite plugin it re-syncs each copy from its repo when `vite dev` starts
 * and before `vite build` (so `npm run dev`, `dev:web`, `build`, `tauri:dev`
 * and `tauri:build` all get the current code), and while `vite dev` runs it
 * re-syncs a copy whenever its repo's source changes, so the page reloads with
 * it. A copy syncs only when both its repo and the copy's folder exist: Docker
 * and CI builds, which have no sibling repos, use the committed copy, and a
 * repo this checkout hasn't adopted yet is left out. `HBM_SHARED_SYNC=0` turns
 * it off; Vitest never runs it (verify's *:check scripts still catch a copy
 * edited by hand or left stale).
 *
 * `npm run shared:sync` runs the same sync once.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../..");
const TS = ["--experimental-strip-types", "--no-warnings=ExperimentalWarning"];

interface SharedSource {
  repo: string;
  /** The repo's sync script and the arguments after the copy's folder. */
  script: string;
  args: string[];
  /** The copy, relative to this repo. */
  dest: string;
  /** Folders in the repo whose changes re-sync the copy while `vite dev` runs. */
  watch: string[];
}

export const SHARED_SOURCES: SharedSource[] = [
  {
    repo: "mimic-ui",
    script: "scripts/sync.mjs",
    args: ["--files=tokens,components"],
    dest: "src/lib/ui/mimic",
    watch: ["tokens", "components", "src"],
  },
  {
    repo: "5etools-rebuild",
    script: "scripts/sync.ts",
    args: [],
    dest: "src/lib/engine/json-renderer",
    watch: ["src"],
  },
  {
    repo: "5e-markdown",
    script: "scripts/sync.ts",
    args: [],
    dest: "src/lib/engine/markdown",
    watch: ["src"],
  },
];

const repoDir = (s: SharedSource) => resolve(root, "..", s.repo);
const active = (s: SharedSource) =>
  existsSync(resolve(repoDir(s), s.script)) &&
  existsSync(resolve(root, s.dest));

/** Re-sync one copy from its repo. */
export async function syncSource(s: SharedSource): Promise<void> {
  const script = resolve(repoDir(s), s.script);
  await run(
    process.execPath,
    [...(script.endsWith(".ts") ? TS : []), script, s.dest, ...s.args],
    { cwd: root },
  );
}

/** Re-sync every copy whose repo is checked out; returns what it did, one line each. */
export async function syncAll(): Promise<string[]> {
  const out: string[] = [];
  for (const s of SHARED_SOURCES) {
    if (!active(s)) {
      out.push(`${s.dest}: kept (no ../${s.repo} or no copy here)`);
      continue;
    }
    await syncSource(s);
    out.push(`${s.dest}: synced from ../${s.repo}`);
  }
  return out;
}

interface DevServer {
  watcher: {
    add: (paths: string[]) => void;
    on: (event: string, cb: (file: string) => void) => void;
  };
  config: { logger: { info: (m: string) => void; error: (m: string) => void } };
}

/** The Vite plugin (see the file comment). */
export function sharedSources() {
  const enabled = process.env.HBM_SHARED_SYNC !== "0" && !process.env.VITEST;
  let synced = false;
  return {
    name: "hbm:shared-sources",
    async buildStart() {
      if (!enabled || synced) return;
      synced = true; // once per process: dev's rebuilds don't repeat it
      for (const line of await syncAll()) console.log(`[shared] ${line}`);
    },
    configureServer(server: DevServer) {
      if (!enabled) return;
      const log = server.config.logger;
      for (const s of SHARED_SOURCES.filter(active)) {
        const dirs = s.watch
          .map((d) => resolve(repoDir(s), d))
          .filter(existsSync);
        if (!dirs.length) continue;
        server.watcher.add(dirs);
        const norm = (p: string) => p.replace(/\\/g, "/");
        const inRepo = (f: string) =>
          dirs.some((d) => norm(f).startsWith(`${norm(d)}/`));
        let timer: ReturnType<typeof setTimeout> | undefined;
        const resync = (file: string) => {
          if (!inRepo(file)) return;
          clearTimeout(timer);
          // a save often touches several files: one sync after they settle
          timer = setTimeout(() => {
            syncSource(s).then(
              () => log.info(`[shared] ${s.dest} synced from ../${s.repo}`),
              (e: Error) =>
                log.error(`[shared] ${s.dest}: sync failed: ${e.message}`),
            );
          }, 300);
        };
        for (const ev of ["add", "change", "unlink"])
          server.watcher.on(ev, resync);
      }
    },
  };
}

// `npm run shared:sync`
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  syncAll().then(
    (lines) => console.log(lines.join("\n")),
    (e: Error) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
