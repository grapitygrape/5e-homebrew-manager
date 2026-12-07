/**
 * scripts/site-publish.ts — run publish preflight checks, then publish the
 * prepared 5e site to the configured deploy folders and run any enabled
 * post-deploy scripts.
 *
 * USAGE
 *   npm run site:publish                   # preflight check + publish
 *   npm run site:publish -- --dry-run      # preflight check + preview Publish
 *   npm run site:publish -- --skip-checks  # publish without running preflight checks
 */
import { runBackendPipeline, runBackendPreflight } from './lib/backend-run.ts';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);

async function main() {
  if (flag('help') || argv.includes('-h')) {
    console.log(
      [
        'Usage: npm run site:publish -- [flags]',
        '  --dry-run      Preview Publish without copying files or running scripts',
        '  --skip-checks  Skip preflight checks (supported version, customizations, brew JSON)',
      ].join('\n'),
    );
    return;
  }

  const dryRun = flag('dry-run');
  const skipChecks = flag('skip-checks');

  if (!skipChecks) {
    console.log('\n== Running publish preflight checks');
    const check = await runBackendPreflight();
    if (!check.ok) {
      console.error(
        '\n✖ Publish blocked by preflight checks. Fix the issues above (or pass --skip-checks to override).',
      );
      process.exit(1);
    }
  }

  console.log(
    `\n== ${dryRun ? '[dry-run] ' : ''}Publishing prepared site via hm-backend`,
  );
  const res = await runBackendPipeline('publish', { dryRun });
  if (!res.ok) {
    console.error('\n✖ Publish failed.');
    process.exit(1);
  }
  console.log(
    dryRun ? '\n✔ Publish dry run succeeded.' : '\n✔ Site published.',
  );
}

main().catch((err) => {
  console.error(`\n✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
