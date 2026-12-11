/**
 * lib/state/parser-llm.ts - the Homebrew Builder's round trip through an AI
 * model: copy a prompt (fix what the checks found, or convert pasted text),
 * then merge the model's reply into the editor text.
 *
 * Each step returns the note the header shows. ParserController applies the
 * result to the editor and its own state.
 */
import {
  describeFixPrompt,
  describeMerge,
  mergeIntoBrew,
  parseModelReply,
  type MergeChange,
  type MergedEntity,
} from '#lib/engine/audit/index.ts';
import { errorText } from '#lib/util.ts';
import { copyConvertPrompt, copyFixPrompt } from '#lib/prompt-client.ts';

/** Outcome of the last header action (save, deploy, prompt, merge). */
export interface ParserNote {
  ok: boolean;
  text: string;
  warnings?: string[];
}

/** What's open in the editor, as the prompts describe it. */
export interface PromptContext {
  file: string;
  /** The last document that parsed. */
  doc: Record<string, unknown> | null;
  /** The editor text, unsaved changes included. */
  raw: string;
  /** The file is in the homebrew folder, so the prompt can give its path. */
  inHomebrew: boolean;
}

/** Copy a prompt asking a model to fix the open document. Never throws. */
export async function copyFixPromptNote(
  ctx: PromptContext & { doc: Record<string, unknown> },
): Promise<ParserNote> {
  try {
    const p = await copyFixPrompt(ctx);
    return { ok: true, text: describeFixPrompt(p) };
  } catch (e) {
    return { ok: false, text: `Couldn't copy a fix prompt: ${errorText(e)}` };
  }
}

/**
 * Copy a prompt asking a model to convert `source` into entries for the open
 * document. Throws for the wizard to show beside the pasted text.
 */
export async function copyConvertPromptNote(
  source: string,
  ctx: Omit<PromptContext, 'raw'>,
): Promise<ParserNote> {
  const result = await copyConvertPrompt({ source, ...ctx });
  return {
    ok: true,
    text: `Copied a convert prompt (${result.statusLabel}). Paste the reply into "Merge in JSON".`,
    warnings: result.warnings.length ? result.warnings : undefined,
  };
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
