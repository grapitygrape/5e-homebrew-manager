/**
 * lib/build-run/advance.ts — moves a build from stage to stage, and holds the
 * last ones: accept what the Foundry pass proposed, write it into the brew,
 * save the Foundry version.
 */
import { nextStage, type BuildStage, type BuildState } from '#lib/engine/build/index.ts';
import { buildReview, stagedFor } from '#lib/engine/intake/index.ts';
import { applyIntakeStaged, applyToFile, planIntakeRun, previewApplyToFile } from '../intake-run.ts';
import { enterConvert } from './enter-convert.ts';
import { apiBuildIo, type BuildIo } from './io.ts';
import { land } from './land.ts';
import { callTokensOf, nowIso, outlineFor, saveBuild } from './run-state.ts';

/**
 * Accept what the Foundry pass proposed (a new source: land everything, edit
 * after), write its homebrew half into the brew, then save the Foundry
 * version. The first two happen once (`appliedAt`), so calling again while
 * the snapshot is missing writes nothing. Returns whether the run is finished.
 */
async function finishSave(file: string, io: BuildIo, build: BuildState, did: string[]): Promise<boolean> {
  if (!build.appliedAt) {
    const files = await io.files(file);
    const staged = stagedFor(buildReview(files), 'accept', { all: true });
    const count = Object.keys(staged).length;
    if (count) {
      await applyIntakeStaged(file, staged, io);
      did.push(`save: accepted ${count} proposal${count === 1 ? '' : 's'}`);
    }
    const preview = await previewApplyToFile(file, { io });
    if (preview.plan.changed || preview.plan.marked) {
      const written = await applyToFile(file, preview, io);
      did.push(`save: wrote ${written.written} change${written.written === 1 ? '' : 's'} into the file`);
    }
    await saveBuild(file, io, { ...(await io.state(file)).build!, appliedAt: nowIso() });
  }
  // Without a way to save, the run waits here rather than claim a saved Foundry version.
  if (!io.saveSnapshot) return false;
  await io.saveSnapshot(file);
  await saveBuild(file, io, { ...(await io.state(file)).build!, savedAt: nowIso() });
  did.push('save: saved the Foundry version');
  return true;
}

/** Back to the Foundry stage: the accept, the write into the file and the save are to do again. A changed file's coverage comes with it. */
export async function reopenFoundry(file: string, io: BuildIo, coverage?: BuildState['coverage'], changed: string[] = []): Promise<void> {
  const build = (await io.state(file)).build!;
  const next: BuildState = {
    ...build,
    stage: 'foundry',
    ...(coverage ? { coverage } : {}),
    // A note from the start of the run on a record changed since may be out of date.
    ...(changed.length ? { changed: [...new Set([...(build.changed ?? []), ...changed])] } : {}),
  };
  delete next.appliedAt;
  delete next.savedAt;
  await saveBuild(file, io, next);
}

/**
 * Move the run along: each stage's entry work runs once, in order, until a
 * stage waits on replies. Safe to call again at any point: a stage done does
 * nothing the second time. A saved run whose intake has requests or replies
 * open again goes back to the Foundry stage.
 */
export async function advanceBuild(
  file: string,
  io: BuildIo = apiBuildIo,
): Promise<{ stage: BuildStage; did: string[] }> {
  const did: string[] = [];
  for (let guard = 0; guard < 12; guard++) {
    const files = await io.files(file);
    const build = files.state.build;
    if (!build) throw new Error(`${file} has no build in progress.`);
    const facts = { intakeWaiting: 0, intakeUnchecked: 0 };
    if (build.landedAt) {
      const review = buildReview(files);
      facts.intakeWaiting = review.waiting.length;
      facts.intakeUnchecked = review.unchecked.length;
    }
    const next = nextStage(build, facts);

    if (next !== build.stage) {
      if (next === 'foundry' && (build.stage === 'save' || build.stage === 'done')) {
        await reopenFoundry(file, io);
        did.push('foundry: the intake has requests open again');
        continue;
      }
      if (next === 'convert') {
        const src = await io.loadSource(file);
        did.push(await enterConvert(file, io, files.state, outlineFor(src, build), callTokensOf(files)));
        continue;
      }
      if (next === 'foundry') {
        const plan = await planIntakeRun(build.source.file, { io });
        did.push(`foundry: ${plan.calls} request${plan.calls === 1 ? '' : 's'} planned`);
      }
      await saveBuild(file, io, { ...(await io.state(file)).build!, stage: next });
      continue;
    }
    if (build.stage === 'land' && !build.landedAt) {
      did.push(await land(file, io, build));
      continue;
    }
    if (build.stage === 'save' && !build.savedAt && (await finishSave(file, io, build, did))) continue;
    return { stage: build.stage, did };
  }
  throw new Error(`The build of ${file} did not settle.`);
}
