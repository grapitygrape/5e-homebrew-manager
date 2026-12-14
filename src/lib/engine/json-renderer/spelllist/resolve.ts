// Generated copy, edits will be replaced.
/** src/spelllist/resolve.ts — a homebrew file's spell lists, `__prop` set (no `_copy`). */
import type { Rec } from '../core/copy.ts';

export interface SpellListFile {
  spellList?: Rec[];
}

export const resolveBrewSpellLists = (brew: SpellListFile): Rec[] =>
  (brew.spellList ?? []).map((e) => ({
    ...structuredClone(e),
    __prop: 'spellList',
  }));
