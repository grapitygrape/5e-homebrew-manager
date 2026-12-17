/**
 * engine/build/stage.ts — where a build stands. Each stage ends when its
 * work is done; the page asks `nextStage` after every change and moves on.
 * Pure.
 */
import { lossToAccept } from '../convert/coverage.ts';
import type { BuildStage, BuildState } from './types.ts';

/** What the brew's intake run still has open (from `buildReview`). */
export interface BuildFacts {
  intakeWaiting: number;
  intakeUnchecked: number;
}

/** The brew lost too much of the input for the run to finish by itself, and the creator hasn't accepted that yet. */
export const lossWaiting = (build: BuildState): boolean =>
  !!build.coverage && !build.lossAcceptedAt && lossToAccept(build.coverage);

const anySent = (build: BuildState, kind: 'build-sort' | 'build-convert'): boolean =>
  Object.values(build.calls).some((c) => c.kind === kind && c.status === 'sent');

/**
 * The stage the build is in now: its own, or the next one if its work is
 * done. A saved run goes back to `foundry` when the intake has a request or
 * a reply open again (a re-ask, Prepare for Foundry's own plan), so what
 * comes back is accepted, written and saved like the rest. A saved run whose
 * brew lost too much waits at `save` until the creator accepts the loss.
 */
export function nextStage(build: BuildState, facts: BuildFacts): BuildStage {
  const intakeOpen = facts.intakeWaiting > 0 || facts.intakeUnchecked > 0;
  switch (build.stage) {
    case 'sort':
      return anySent(build, 'build-sort') ? 'sort' : 'convert';
    case 'convert':
      return anySent(build, 'build-convert') ? 'convert' : 'land';
    case 'land':
      return build.landedAt ? 'foundry' : 'land';
    case 'foundry':
      return intakeOpen ? 'foundry' : 'save';
    case 'save':
      return intakeOpen ? 'foundry' : build.savedAt && !lossWaiting(build) ? 'done' : 'save';
    case 'done':
      return intakeOpen ? 'foundry' : 'done';
  }
}
