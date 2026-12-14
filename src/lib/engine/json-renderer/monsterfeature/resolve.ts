// Generated copy, edits will be replaced.
/** src/monsterfeature/resolve.ts — a file's CR calculator features, `__prop` set. */
import type { Rec } from '../core/copy.ts';

export interface MonsterFeatureFile {
  monsterfeatures?: Rec[];
}

export const resolveBrewMonsterFeatures = (brew: MonsterFeatureFile): Rec[] =>
  (brew.monsterfeatures ?? []).map((e) => ({
    ...structuredClone(e),
    __prop: 'monsterfeatures',
  }));
