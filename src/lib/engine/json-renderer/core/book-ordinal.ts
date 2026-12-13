// Generated copy, edits will be replaced.
/**
 * src/core/book-ordinal.ts — a book chapter's number as the site writes it
 * (Parser.bookOrdinalToAbv, plain text): "Ch. 2: ", "Part 1 — ", or with
 * `preNoSuff` " Ch. 2" to follow a book's name.
 */

/** A chapter's number in a book's contents: `{ type: 'chapter', identifier: 2 }`. */
export interface BookOrdinal {
  type: string;
  identifier?: string | number;
}

const PARTS: Record<string, string> = {
  part: 'Part',
  chapter: 'Ch.',
  episode: 'Ep.',
  appendix: 'App.',
  section: 'Sec.',
  level: 'Level',
};

export function bookOrdinalAbv(
  o: BookOrdinal | undefined,
  { preNoSuff = false }: { preNoSuff?: boolean } = {},
): string {
  if (!o) return '';
  // Upstream throws on a type it doesn't know; we print the type.
  const pt = PARTS[o.type] ?? o.type;
  const id = o.identifier != null ? ` ${o.identifier}` : '';
  if (preNoSuff) return ` ${pt}${id}`;
  return `${pt}${id}${o.type === 'part' ? ' — ' : ': '}`;
}
