/**
 * engine/build/stage.ts — where a build stands. Each stage ends when its
 * work is done; the page asks `nextStage` after every change and moves on.
 * Pure.
 */
import type { BuildStage, BuildState } from './types.ts';

/** What the Foundry stage's intake run still has open (from `buildReview`). */
export interface BuildFacts {
  intakeWaiting: number;
  intakeUnchecked: number;
}

const anySent = (build: BuildState, kind: 'build-sort' | 'build-convert'): boolean =>
  Object.values(build.calls).some((c) => c.kind === kind && c.status === 'sent');

/** The stage the build is in now: its own, or the next one if its work is done. */
export function nextStage(build: BuildState, facts: BuildFacts): BuildStage {
  switch (build.stage) {
    case 'sort':
      return anySent(build, 'build-sort') ? 'sort' : 'convert';
    case 'convert':
      return anySent(build, 'build-convert') ? 'convert' : 'land';
    case 'land':
      return build.landedAt ? 'foundry' : 'land';
    case 'foundry':
      return facts.intakeWaiting === 0 && facts.intakeUnchecked === 0 ? 'save' : 'foundry';
    case 'save':
      return build.savedAt ? 'done' : 'save';
    default:
      return build.stage;
  }
}
