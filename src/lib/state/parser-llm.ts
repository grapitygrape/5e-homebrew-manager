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
  };
}
