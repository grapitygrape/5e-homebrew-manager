/**
 * lib/state/parser-llm.ts - the Homebrew Builder's round trip through an AI
 * model: merge the model's reply (to Fix issues or the wizard's prompt) into
 * the editor text. The prompts come from prompt-client.ts.
 *
 * Returns the note the header shows. ParserController applies the result to
 * the editor and its own state.
 */
import {
  describeMerge,
  mergeIntoBrew,
  parseModelReply,
  stillUndeclared,
  undeclaredSourceWarning,
  type MergeChange,
  type MergedEntity,
} from '#lib/engine/audit/index.ts';

/** Outcome of the last header action (save, deploy, prompt, merge). */
export interface ParserNote {
  ok: boolean;
  text: string;
  warnings?: string[];
}

export interface MergedReply {
  /** Edits to the editor text, in its offsets. */
  changes: MergeChange[];
  note: ParserNote;
  /** The first entry added or replaced, to show once merged. */
  first: MergedEntity | null;
  /** Every entry added or replaced, for the conversion's draft. */
  records: MergedEntity[];
  /** Entries whose source _meta didn't declare; recheckNote drops them once it does. */
  undeclared: MergedEntity[];
}

/**
 * Work out how a model's `reply` merges into the editor `text`. Throws when
 * the reply holds no entries, with a message saying how to fix it.
 */
export function mergeReply(text: string, reply: string): MergedReply {
  const result = mergeIntoBrew(text, parseModelReply(reply));
  return {
    changes: result.changes,
    note: { ok: true, text: describeMerge(result), warnings: result.warnings },
    first: result.added[0] ?? result.replaced[0] ?? null,
    records: [...result.added, ...result.replaced],
    undeclared: result.undeclared,
  };
}

/**
 * A merge's note against the file as it is now: its "_meta doesn't declare"
 * warnings kept only for entries that still have that problem. The same
 * note back when nothing changed, so the header doesn't redraw for nothing.
 */
export function recheckNote(
  note: ParserNote,
  undeclared: MergedEntity[],
  doc: unknown,
): ParserNote {
  const stale = new Set(undeclared.map(undeclaredSourceWarning));
  const still = new Set(
    stillUndeclared(doc, undeclared).map(undeclaredSourceWarning),
  );
  const warnings = (note.warnings ?? []).filter(
    (w) => !stale.has(w) || still.has(w),
  );
  if (warnings.length === (note.warnings ?? []).length) return note;
  return { ...note, warnings: warnings.length ? warnings : undefined };
}
