/**
 * services/conversion-runs-service.ts — the Builder conversion wizard's run
 * log, one file per run at `<app data>/content/intake/<brew>/conversions/
 * <id>.json`. App data rather than the homebrew repo: a run holds whole
 * prompts and replies, which are this machine's working history, not the
 * brew's. Format: engine/conversion-runs.ts.
 */
import { fs, path } from '#lib/fs/index.ts';
import {
  readConversionRun,
  type ConversionRun,
} from '#lib/engine/conversion-runs.ts';
import { intakeDir, writeAtomic } from './intake-service.ts';

const runsDir = (brewFile: string) =>
  path.join(intakeDir(brewFile), 'conversions');

/** Write a run whole, over any earlier copy of it (a run is saved again when it's merged). */
export async function saveConversionRun(
  brewFile: string,
  run: ConversionRun,
): Promise<void> {
  if (!/^[\w-]+$/.test(run.id)) throw new Error('Invalid conversion run id');
  await writeAtomic(
    path.join(runsDir(brewFile), `${run.id}.json`),
    `${JSON.stringify(run, null, 2)}\n`,
  );
}

/** This brew's runs, newest first; none when it has no folder yet. */
export async function listConversionRuns(
  brewFile: string,
): Promise<ConversionRun[]> {
  const dir = runsDir(brewFile);
  if (!(await fs().exists(dir))) return [];
  const files = (await fs().readDir(dir))
    .filter((e) => e.isFile && /^[\w-]+\.json$/.test(e.name))
    .map((e) => path.join(dir, e.name));
  const texts = await fs().readManyText(files);
  const runs: ConversionRun[] = [];
  for (const text of texts) {
    if (text == null) continue;
    try {
      const run = readConversionRun(JSON.parse(text));
      if (run) runs.push(run);
    } catch {
      // A file cut off mid-write or edited by hand is left out, not fatal.
    }
  }
  return runs.sort((a, b) => b.id.localeCompare(a.id));
}
