/**
 * scripts/site-apply.ts — prep site customizations and apply them to the local
 * 5e checkout in one step.
 *
 * Default (safe, reproducible path):
 *   1. If `5e-testing` exists, verifies it has no uncommitted tracked edits and
 *      runs `save-patch` only when `customizer/upstream.patch` or `upstream.json`
 *      is out of sync with `5e-testing`.
 *   2. Exports `customizer/patch-deploy/` from `upstream.patch` + `customizer/shell/`.
 *   3. Runs the `local` pipeline (`hm-backend`) to restore patched targets,
 *      apply all enabled `deploy-modules/`, and rebuild `sw.js` in `5e/`.
 *
 * USAGE
 *   npm run site:apply                   # sync patch if needed, export, apply to 5e/
 *   npm run site:apply -- --worktree     # fast WIP preview (includes uncommitted 5e-testing edits)
 *   npm run site:apply -- --prepare      # full Prepare (sync 5e + homebrew + modules + sw.js)
 *   npm run site:apply -- --check        # also run customizer CSS lint + unit tests
 *   npm run site:apply -- --check-pages  # also run headless Chrome checks on patched pages
 *   npm run site:apply -- --dry-run      # export, then dry-run apply
 *   npm run site:apply -- --export-only  # save-patch + export only; skip 5e/ apply
 *   npm run site:apply -- --no-save-patch
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runBackendPipeline } from './lib/backend-run.ts';
import { ROOT } from './lib/config.ts';
import { inspectCustomizerSync } from './lib/customizer-sync.ts';
import { patchTouchedFiles, runPageCheck } from './lib/page-check.ts';
import { CUSTOMIZER_DIR, customizerSite } from './lib/upstream-git.ts';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);

const step = (title: string) => console.log(`\n== ${title}`);

function stop(message: string, code = 1): never {
  console.error(`\n✖ ${message}`);
  process.exit(code);
}

function run(cmd: string, args: string[], cwd: string): boolean {
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32' && cmd === 'npm',
  });
  return res.status === 0;
}

async function main() {
  if (flag('help') || argv.includes('-h')) {
    console.log(
      [
        'Usage: npm run site:apply -- [flags]',
        '  --worktree       Export uncommitted 5e-testing edits (skips save-patch)',
        '  --prepare        Run full Prepare instead of local customization apply',
        '  --check          Also run customizer CSS lint and unit tests',
        '  --check-pages    Also run headless Chrome checks on patched pages',
        '  --dry-run        Run the pipeline step as a dry run',
        '  --export-only    Only update patch/export; skip applying to 5e/',
        '  --no-save-patch  Skip running save-patch before export',
      ].join('\n'),
    );
    return;
  }

  const worktree = flag('worktree');
  const fullPrepare = flag('prepare');
  const runChecks = flag('check');
  const checkPages = flag('check-pages');
  const dryRun = flag('dry-run');
  const exportOnly = flag('export-only');
  const skipSavePatch = flag('no-save-patch');

  const site = customizerSite();
  const hasSite = Boolean(site) && fs.existsSync(path.join(site, '.git'));

  if ((worktree || checkPages) && !hasSite) {
    stop(
      `${worktree ? '--worktree' : '--check-pages'} requires a customizer site checkout at ${site}.`,
      2,
    );
  }

  if (worktree) {
    step('Exporting Reskin package from 5e-testing worktree (WIP)');
    console.log(
      '  note: customizer/upstream.patch was not updated; commit in 5e-testing and rerun without --worktree before releasing.',
    );
    if (
      !run(process.execPath, ['shell/export.mjs', '--worktree'], CUSTOMIZER_DIR)
    ) {
      stop('export --worktree failed.');
    }
  } else {
    if (hasSite && !skipSavePatch) {
      step('Checking 5e-testing against upstream.patch');
      const sync = inspectCustomizerSync(ROOT, site);
      if (sync.status === 'dirty') {
        stop(
          `5e-testing has uncommitted changes:\n${sync.dirty.map((l) => `  ${l}`).join('\n')}\nCommit them in ${site}, or rerun with --worktree for a WIP preview.`,
        );
      } else if (sync.status === 'synced') {
        console.log(
          `  ✔ upstream.patch is already up to date with 5e-testing (${sync.baseDescribe})`,
        );
      } else if (
        sync.status === 'base-mismatch' ||
        sync.status === 'patch-mismatch'
      ) {
        if (!run('npm', ['run', 'save-patch'], CUSTOMIZER_DIR)) {
          stop('save-patch failed.');
        }
      }
    }

    step('Exporting Reskin package from upstream.patch');
    if (
      !run(
        process.execPath,
        ['shell/export.mjs', '--from-patch'],
        CUSTOMIZER_DIR,
      )
    ) {
      stop('export --from-patch failed.');
    }
  }

  if (runChecks) {
    step('Running customizer CSS lint and tests');
    if (!run('npm', ['run', 'verify:customizer'], ROOT)) {
      stop('Customizer checks failed.');
    }
  }

  if (checkPages) {
    step('Checking patched pages in headless Chrome');
    const patchFile = path.join(CUSTOMIZER_DIR, 'upstream.patch');
    const patchText = fs.existsSync(patchFile)
      ? fs.readFileSync(patchFile, 'utf8')
      : '';
    const ok = await runPageCheck(site, patchTouchedFiles(patchText));
    if (!ok) stop('One or more page checks failed.');
  }

  if (exportOnly) {
    console.log('\n✔ Reskin package exported (--export-only).');
    return;
  }

  const action = fullPrepare ? 'prepare' : 'local';
  step(
    `${dryRun ? '[dry-run] ' : ''}${fullPrepare ? 'Preparing local 5e site' : 'Applying customizations to local 5e site'}`,
  );
  const res = await runBackendPipeline(action, { dryRun });
  if (!res.ok) {
    stop(`Pipeline (${action}) failed.`);
  }

  if (dryRun) {
    console.log('\n✔ Dry run succeeded.');
    return;
  }

  const preview = res.previewUrl ?? 'http://localhost:5050';
  console.log(
    `\n✔ Customizations applied to 5e/. Preview at ${preview} (start the app if the server isn't running).`,
  );
}

main().catch((err) => stop(err instanceof Error ? err.message : String(err)));
