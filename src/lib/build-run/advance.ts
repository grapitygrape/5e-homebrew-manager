/**
 * lib/build-run/advance.ts — moves a build from stage to stage, and holds the
 * last ones: read the finished documents against the text, accept what the
 * Foundry pass proposed, write it into the brew, save the Foundry version.
 * What still needs the creator waits on the Send to Foundry page.
 */
import { nextStage, type BuildStage, type BuildState } from '#lib/engine/build/index.ts';
import { buildReview } from '#lib/engine/intake/index.ts';
import { acceptReady, applyToFile, askFailedAgain, planIntakeRun, previewApplyToFile, secondReadRun } from '../intake-run.ts';
import { enterConvert } from './enter-convert.ts';
import { apiBuildIo, type BuildIo } from './io.ts';
import { land } from './land.ts';
import { callTokensOf, nowIso, outlineFor, saveBuild } from './run-state.ts';

/** Requests sent to the agent at once for the second read. */
const READ_AT_ONCE = 3;

/**
 * The second read, by the run's own agent: a fresh session compares each
 * finished document with its text. Returns whether something is to be asked
 * again, or `stopped`: the read goes on when the agent does. Without an agent
 * there is none, and one that fails doesn't hold the book up: what it didn't
 * read waits on the Send to Foundry page. A run from a homebrew file also has
 * the answers accepted before it read, if nothing was held against them yet.
 */
async function readAgain(file: string, io: BuildIo, build: BuildState, did: string[]): Promise<boolean | 'stopped'> {
  const { askAgent } = io;
  if (build.agentRun !== 'on' || !askAgent) return false;
  const ask = async (prompt: string): Promise<string> => {
    const answer = await askAgent(prompt);
    if (answer.stopReason !== 'end_turn') throw new Error(`it stopped before it finished (${answer.stopReason})`);
    return answer.text;
  };
  const stopped = () => !!io.stopped?.();
  const accepted = build.fromFile ? new Set(Object.keys((await io.state(file)).records)) : undefined;
  const out = await secondReadRun(file, { ask, atOnce: READ_AT_ONCE, stopped }, { io, ...(accepted && { accepted }) });
  if (out.read) did.push(`save: read ${out.read} again against the book, ${out.again + out.wrong} wrong`);
  if (out.errors.length && !stopped()) did.push(`save: the second read stopped: ${out.errors[0]}`);
  // Only what it sent back: a request the creator left out isn't asked again.
  if (out.again > 0 && (await askFailedAgain(file, { io })) > 0) return true;
  return stopped() && 'stopped';
}

/**
 * Accept what the Foundry pass proposed and nobody has to look at, write its
 * homebrew half into the brew (not into a file the run started from: those
 * fixes wait for the creator), then save the Foundry version. The first two
 * happen once (`appliedAt`), so calling again while the snapshot is missing
 * writes nothing. Returns whether the run is finished, or `again` when the
 * second read has requests waiting. Stopped during that read, nothing is
 * accepted yet: the step starts over from what is left to read.
 */
async function finishSave(file: string, io: BuildIo, build: BuildState, did: string[]): Promise<boolean | 'again'> {
  if (!build.appliedAt) {
    const read = await readAgain(file, io, build, did);
    if (read === 'stopped') return false;
    if (read) return 'again';
    // With an agent, only what the second read passed: the rest waits on the Send to Foundry page.
    const count = await acceptReady(file, { io, onlyRead: build.agentRun === 'on' && !!io.askAgent });
    if (count) did.push(`save: accepted ${count} proposal${count === 1 ? '' : 's'}`);
    const preview = build.fromFile ? null : await previewApplyToFile(file, { io });
    if (preview && (preview.plan.changed || preview.plan.marked)) {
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
