/**
 * engine/audit/file-rules.ts — warnings about a homebrew file itself rather
 * than one entity (`_meta` and other top-level keys), shown by the Parser.
 *
 * ADDING A RULE
 *   Write a FileRule and add it to FILE_RULES. `check` gets the whole parsed
 *   file and returns one warning per problem, each with a JSON pointer so the
 *   editor can jump to it. parseHomebrewFile runs every rule and counts the
 *   results in totals.warnings; the validate service, fix prompt and Outline
 *   pane pick them up from there with no further wiring.
 *
 *   Errors belong in the submission lint (submission-lint.ts), which mirrors
 *   what the 5etools homebrew repo rejects. These are softer: things the repo
 *   accepts but that look wrong on the site.
 */
import { escapeHtml, isObj, nonBlank, type Obj } from '../../util.ts';

/** A warning about the file itself rather than one entity (e.g. `_meta`). */
export interface FileWarning {
  /** Stable rule id, e.g. "source.colorNight". */
  rule: string;
  /** JSON pointer to what it's about (`/_meta/sources/0`). */
  pointer: string;
  /** Message markup, names in <code>. */
  html: string;
}

export interface FileRule {
  /** Stable id, copied onto every warning it makes. */
  id: string;
  check: (parsed: Obj) => Omit<FileWarning, 'rule'>[];
}

/** Each object in `_meta.sources`, with its index, for per-source rules. */
function eachSource(parsed: Obj): { source: Obj; index: number }[] {
  const meta = parsed._meta;
  if (!isObj(meta) || !Array.isArray(meta.sources)) return [];
  return meta.sources.flatMap((source: unknown, index: number) =>
    isObj(source) ? [{ source, index }] : [],
  );
}

/** How a source reads in a message: its json id, or its place in the array. */
function sourceLabel(source: Obj, index: number): string {
  const id = nonBlank(source.json);
  return id
    ? `Source <code>${escapeHtml(id)}</code>`
    : `<code>_meta.sources[${index}]</code>`;
}

/**
 * A source without `colorNight` has no colour of its own in the site's night
 * theme. A `colorNight` that isn't a string is left to the submission lint,
 * which errors on it.
 */
const sourceColorNight: FileRule = {
  id: 'source.colorNight',
  check: (parsed) =>
    eachSource(parsed).flatMap(({ source, index }) => {
      const night = source.colorNight;
      if (night != null && (typeof night !== 'string' || night.trim()))
        return [];
      const fallback = nonBlank(source.color)
        ? 'so night mode shows its day <code>color</code>'
        : 'and no <code>color</code> either, so it shows in the default colour';
      return [
        {
          pointer: `/_meta/sources/${index}`,
          html: `${sourceLabel(source, index)} has no <code>colorNight</code>, ${fallback}.`,
        },
      ];
    }),
};

/** Every file-level rule, run in this order. */
export const FILE_RULES: readonly FileRule[] = [sourceColorNight];

/** Run `rules` (default: all of FILE_RULES) over a parsed file. */
export function fileWarnings(
  parsed: Obj,
  rules: readonly FileRule[] = FILE_RULES,
): FileWarning[] {
  return rules.flatMap((rule) =>
    rule.check(parsed).map((w) => ({ rule: rule.id, ...w })),
  );
}
