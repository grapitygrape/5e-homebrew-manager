/**
 * convert/report.ts — what a conversion did and what needs a person.
 *
 * Sections list what each stage changed or found; `needs` are the things to
 * check by hand before the brew is used (the Python toolkit's report.md "needs
 * attention" list).
 */
/**
 * A need that names one record, so a person can find it: `issue` to look at,
 * `info` to know (the converter didn't read it, so something else made it).
 */
export interface RecordNote {
  prop: 'monster' | 'spell' | 'item' | 'background';
  name: string;
  text: string;
  tone: 'issue' | 'info';
  page?: number;
}

export class Report {
  readonly sections = new Map<string, string[]>();
  readonly needs: string[] = [];
  /** The records the needs are about, one note each. */
  readonly records: RecordNote[] = [];
  /** Needs that `records` say record by record (a count, or one record's note). */
  readonly covered = new Set<string>();

  section(title: string, lines: string[]): void {
    if (lines.length)
      this.sections.set(title, [...(this.sections.get(title) ?? []), ...lines]);
  }

  need(what: string): void {
    this.needs.push(what);
  }

  /** A need, and the records it is about. */
  needFor(what: string, records: RecordNote[]): void {
    this.need(what);
    this.records.push(...records);
    if (records.length) this.covered.add(what);
  }
}
