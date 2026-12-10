// Generated copy of 5etools-rebuild src/core/print/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/print/text.ts — blocks as plain text, for the clipboard.
 *
 * Paragraphs are separated by a blank line and never hard-wrapped, since
 * whatever it's pasted into will wrap them. Lists get "•" or "1.", and tables
 * become one line per row, which reads in any font.
 */
import { inlineText, type Block } from '../doc.ts';

const ENDS_IN_PUNCTUATION = /[.,!?;:"”]$/;

/** One table row as a line: "1–2. Red · …". `bold` marks the first cell. */
export function rowLine(
  cells: string[],
  bold: (s: string) => string = (s) => s,
): string {
  const [first = '', ...rest] = cells.map((c) => c.trim());
  if (!first) return rest.filter(Boolean).join(' · ');
  const lead = bold(ENDS_IN_PUNCTUATION.test(first) ? first : `${first}.`);
  const tail = rest.filter(Boolean).join(' · ');
  return tail ? `${lead} ${tail}` : lead;
}

export function textBlocks(blocks: Block[]): string {
  return blocks
    .map(block)
    .filter((s) => s !== '')
    .join('\n\n');
}

/** A block's text on one line, for list items and table cells. */
const oneLine = (blocks: Block[]) =>
  textBlocks(blocks).replace(/\s*\n+\s*/g, ' ');

/** "Name. First paragraph…", then the rest. */
function leadIn(lead: string, blocks: Block[]): string {
  const [first, ...rest] = blocks;
  if (first?.kind === 'paragraph')
    return [`${lead} ${inlineText(first.children)}`, textBlocks(rest)]
      .filter(Boolean)
      .join('\n\n');
  return [lead, textBlocks(blocks)].filter(Boolean).join('\n\n');
}

function block(b: Block): string {
  switch (b.kind) {
    case 'paragraph':
      return inlineText(b.children);

    case 'section': {
      if (b.titleStyle === 'inline' && b.title)
        return leadIn(inlineText(b.title), b.children);
      const title = [
        b.title ? inlineText(b.title) : '',
        b.cite ? inlineText([b.cite]) : '',
      ]
        .filter(Boolean)
        .join(' ');
      return [title, textBlocks(b.children)].filter(Boolean).join('\n');
    }

    case 'list':
      return b.items
        .map((item, i) => {
          const mark = b.ordered ? `${i + 1}.` : '•';
          const body = item.name
            ? leadIn(inlineText(item.name), item.children).replace(/\n+/g, ' ')
            : oneLine(item.children);
          return `${mark} ${body}`;
        })
        .join('\n');

    case 'table':
      return [
        b.caption ? inlineText(b.caption) : '',
        ...b.rows.map((row) => rowLine(row.map(oneLine))),
      ]
        .filter(Boolean)
        .join('\n');

    case 'quote': {
      const credit = [
        b.by.map(inlineText).join(', '),
        b.from ? inlineText(b.from) : '',
      ]
        .filter(Boolean)
        .join(', ');
      return [textBlocks(b.children), credit ? `— ${credit}` : '']
        .filter(Boolean)
        .join('\n');
    }

    case 'rule':
      return '---';
  }
}
