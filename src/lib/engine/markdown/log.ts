// Generated copy of 5e-markdown src/log.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * log.ts — what a repair did, for the caller's report.
 *
 * Every repair returns its new text and a count; `RepairLog` collects the
 * counts under a description, so the Notetaker can show "Converted 31 dingbat
 * bullets" and the manager's conversion report can list the same lines.
 */

export interface RepairEntry {
  /** The step's id ("glyph-bullets"), stable for code that wants one count. */
  step: string;
  /** What it did, for people. */
  what: string;
  count: number;
  /** A few examples, when the step keeps them. */
  details?: string[];
}

export class RepairLog {
  readonly entries: RepairEntry[] = [];

  add(step: string, what: string, count: number, details?: string[]): void {
    if (count)
      this.entries.push({
        step,
        what,
        count,
        ...(details?.length && { details }),
      });
  }

  /** The count a step logged (0 if it changed nothing). */
  count(step: string): number {
    return this.entries
      .filter((e) => e.step === step)
      .reduce((n, e) => n + e.count, 0);
  }
}
