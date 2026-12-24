/**
 * book-results.ts — what a test book's conversion is judged on, and how a
 * run compares with the results last accepted (convert:check --all,
 * roadmap SAFE-4).
 */

/** One book's results. More is better, except where it says fewer. */
export interface BookResults {
  /** Percent of the words kept, to one decimal: markdown → brew, and PDF
   * text → brew (null when the book has no PDF text). */
  kept: { markdown: number; pdf: number | null };
  /** Records by brew key. */
  records: Record<string, number>;
  /** Magic items found in the book, for the model to write. Unset in results from when the converter wrote them itself. */
  items?: number;
  /** Schema issues; fewer is better. Null when no schema folder was given. */
  schema: number | null;
  /** What the creator is asked to do; fewer is better. */
  needs: number;
  /** Foundry documents written, and records the export failed on (fewer is better). */
  foundry: { documents: number; failed: number };
  /** The Foundry documents' gaps that go to the model; fewer is better. */
  gaps: number;
}

export interface ResultChange {
  what: string;
  was: number;
  now: number;
  worse: boolean;
}

/** The magic item records code wrote in these results: the model writes them now (Build New Source). */
export const codeItems = (r: BookResults): number =>
  (r.records.item ?? 0) + (r.records.magicvariant ?? 0);

/**
 * What changed between the accepted results and this run's, worse first. Magic
 * items count as found, whoever writes them. Accepted results that hold item
 * records from code also hold their Foundry documents and gaps, so those two
 * aren't compared with them.
 */
export function compareResults(
  was: BookResults,
  now: BookResults,
): ResultChange[] {
  const out: ResultChange[] = [];
  const add = (
    what: string,
    a: number | null | undefined,
    b: number | null | undefined,
    fewerIsBetter = false,
  ) => {
    // A measure one side doesn't have (no PDF text, no schema) isn't compared.
    if (a == null || b == null || a === b) return;
    out.push({ what, was: a, now: b, worse: fewerIsBetter ? b > a : b < a });
  };
  add('kept (markdown)', was.kept.markdown, now.kept.markdown);
  add('kept (PDF text)', was.kept.pdf, now.kept.pdf);
  add('magic items found', was.items ?? codeItems(was), now.items);
  for (const k of new Set([
    ...Object.keys(was.records),
    ...Object.keys(now.records),
  ]))
    if (now.items === undefined || (k !== 'item' && k !== 'magicvariant'))
      add(`${k} records`, was.records[k] ?? 0, now.records[k] ?? 0);
  add('schema issues', was.schema, now.schema, true);
  add('needs', was.needs, now.needs, true);
  const itemsLeft = now.items !== undefined && codeItems(was) > 0;
  if (!itemsLeft)
    add('Foundry documents', was.foundry.documents, now.foundry.documents);
  add('Foundry failures', was.foundry.failed, now.foundry.failed, true);
  if (!itemsLeft) add('model gaps', was.gaps, now.gaps, true);
  return out.sort((a, b) => Number(b.worse) - Number(a.worse));
}

/** One book's results for one exporter type (convert:check --all --type). */
export interface TypeResults {
  records: number;
  schema: number | null;
  /** Record notes of the type ("what the creator is asked to do", by record). */
  needs: string[];
  /** Needs the report ties to no record, so to no type. */
  untied: string[];
  documents: number;
  failed: number;
  gaps: number;
}

/**
 * The part of a conversion that is about one type: `key` is the exporter's
 * ('item'), `brewKeys` the brew arrays it takes. A schema issue belongs to
 * the array its pointer is under; a need to the record its note names.
 */
export function typeResults(
  { key, brewKeys }: { key: string; brewKeys: string[] },
  run: {
    brew: Record<string, unknown>;
    schema: { pointer: string }[] | null;
    needs: string[];
    records: { prop: string; name: string; text: string }[];
    covered: Set<string>;
    packs: { key: string; documents: { gaps?: { kind: string }[] }[] }[];
    failed: { key: string }[];
  },
  modelKinds: ReadonlySet<string>,
): TypeResults {
  const docs = run.packs
    .filter((p) => p.key === key)
    .flatMap((p) => p.documents);
  return {
    records: brewKeys.reduce(
      (n, k) => n + ((run.brew[k] as unknown[] | undefined)?.length ?? 0),
      0,
    ),
    schema:
      run.schema &&
      run.schema.filter((i) => brewKeys.includes(i.pointer.split('/')[1]))
        .length,
    needs: run.records
      .filter((r) => brewKeys.includes(r.prop))
      .map((r) => `${r.name}: ${r.text}`),
    untied: run.needs.filter((n) => !run.covered.has(n)),
    documents: docs.length,
    failed: run.failed.filter((f) => brewKeys.includes(f.key)).length,
    gaps: docs
      .flatMap((d) => d.gaps ?? [])
      .filter((g) => modelKinds.has(g.kind)).length,
  };
}
