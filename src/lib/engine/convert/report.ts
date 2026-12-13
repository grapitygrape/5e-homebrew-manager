/**
 * convert/report.ts — what a conversion did and what needs a person.
 *
 * Sections list what each stage changed or found; `needs` are the things to
 * check by hand before the brew is used (the Python toolkit's report.md "needs
 * attention" list).
 */
export class Report {
  readonly sections = new Map<string, string[]>();
  readonly needs: string[] = [];

  section(title: string, lines: string[]): void {
    if (lines.length)
      this.sections.set(title, [...(this.sections.get(title) ?? []), ...lines]);
  }

  need(what: string): void {
    this.needs.push(what);
  }
}
