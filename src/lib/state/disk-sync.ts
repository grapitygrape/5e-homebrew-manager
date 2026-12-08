/**
 * lib/state/disk-sync.ts — keeping the Parser in step with its file on disk.
 *
 * Brews get edited outside the app too (by hand, or by Claude). The Parser
 * re-reads the open file now and then; these decide what to do with what it
 * finds, and how to apply it without throwing away the cursor.
 */

/** `same`: nothing to do. `reload`: take the disk text. `conflict`: ask first. */
export type DiskCheck = 'same' | 'reload' | 'conflict';

// CodeMirror holds text with \n only, so compare files the same way.
export const toLf = (s: string): string => s.replace(/\r\n?/g, '\n');

export function checkDisk(opts: {
  /** The file as it is on disk now. */
  disk: string;
  /** The editor text as last loaded or saved. */
  saved: string;
  /** The editor text now. */
  current: string;
  dirty: boolean;
  /** A disk version the user chose to keep their edits over, if any. */
  kept: string | null;
}): DiskCheck {
  const disk = toLf(opts.disk);
  if (disk === opts.saved) return 'same';
  if (opts.kept !== null && disk === toLf(opts.kept)) return 'same';
  if (!opts.dirty || disk === opts.current) return 'reload';
  return 'conflict';
}

/**
 * The one change that turns `before` into `after`: the differing middle,
 * so the cursor and scroll outside it stay put.
 */
export function textChange(
  before: string,
  after: string,
): { from: number; to: number; insert: string } | null {
  if (before === after) return null;
  const max = Math.min(before.length, after.length);
  let start = 0;
  while (start < max && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < max - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  return {
    from: start,
    to: before.length - end,
    insert: after.slice(start, after.length - end),
  };
}
