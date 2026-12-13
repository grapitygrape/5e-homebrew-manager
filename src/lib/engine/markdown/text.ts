// Generated copy of 5e-markdown src/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * text.ts — small text helpers every part of the package shares.
 */

/** Curly quotes and the replacement character as plain ASCII quotes. */
export function normQuotes(s: string): string {
  return s.replace(/[‘’�]/g, "'").replace(/[“”]/g, '"').replace(/￾/g, '');
}

/** Quotes normalised and whitespace collapsed. */
export const normWs = (s: string): string =>
  normQuotes(s).replace(/\s+/g, ' ').trim();

/** Markdown inline emphasis and code marks removed. */
export const stripInline = (s: string): string => s.replace(/[*_`~]/g, '');

/** A heading line's text: no `#`, emphasis, HTML tags (marker's page spans) or surrounding space. */
export function headingText(line: string): string {
  return stripInline(
    line.replace(/<[^>]+>/g, '').replace(/^\s*#{1,6}\s*/, ''),
  ).trim();
}

/** Two titles compare equal by this key: lowercase letters and digits only. */
export const titleKey = (s: string): string =>
  normQuotes(s.replace(/<[^>]+>|[*#_]/g, ''))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Whether a line is a markdown heading. */
export const isHeading = (line: string): boolean =>
  /^\s*#{1,6}\s+\S/.test(line);

/** A heading's level (1–6), or 0 when the line isn't one. */
export function headingLevel(line: string): number {
  const m = /^\s*(#{1,6})\s+\S/.exec(line);
  return m ? m[1].length : 0;
}

/** Replace every match of `rx` (global) and count the replacements. */
export function replaceCount(
  text: string,
  rx: RegExp,
  replacer: string | ((...args: string[]) => string),
): [string, number] {
  let n = 0;
  const out = text.replace(rx, (...args: unknown[]) => {
    n++;
    if (typeof replacer === 'string') {
      // Expand $1…$9 like String.replace would.
      const groups = args.slice(1, -2) as string[];
      return replacer.replace(
        /\$(\d)/g,
        (_m, d: string) => groups[Number(d) - 1] ?? '',
      );
    }
    return replacer(...(args as string[]));
  });
  return [out, n];
}
