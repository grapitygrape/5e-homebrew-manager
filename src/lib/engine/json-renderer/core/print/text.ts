// Generated copy, edits will be replaced.
/**
 * src/core/print/text.ts — blocks as plain text, for the clipboard.
 *
 * Paragraphs are separated by a blank line and never hard-wrapped, since
 * whatever it's pasted into will wrap them. Lists get "•" or "1.", and tables
 * become one line per row, which reads in any font.
 */
import {
  inlineText,
  type Block,
  type ImageBlock,
  type Inline,
  type RenderOptions,
  type TableBlock,
} from '../doc.ts';
import { embedToBlock } from '../embed.ts';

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

/** A table's titled column groups, each with the labels of the columns
 * it covers: "Spell Slots per Spell Level" over "1st", "2nd", …. */
export function tableGroupLabels(
  b: TableBlock,
): { label: Inline[]; columns: Inline[][] }[] {
  // Wider groups (a third header row and up) first, each over the columns
  // it spans.
  return [...(b.outerGroups ?? []), b.groups ?? []].flatMap((row) => {
    let at = 0;
    return row.flatMap((g) => {
      const columns = b.columns.slice(at, at + g.span).map((c) => c.label);
      at += g.span;
      return g.label.length ? [{ label: g.label, columns }] : [];
    });
  });
}

/** "Spell Slots per Spell Level: 1st, 2nd, 3rd": a group as one line, for
 * outputs without a header row. */
export const groupLine = (
  g: { label: Inline[]; columns: Inline[][] },
  print: (n: Inline[]) => string,
) => `${print(g.label)}: ${g.columns.map(print).filter(Boolean).join(', ')}`;

/** Only `embed` matters to text: there are no links or pictures. */
export type TextOptions = Pick<RenderOptions, 'embed'>;

export function textBlocks(blocks: Block[], opts: TextOptions = {}): string {
  return blocks
    .map((b) => block(b, opts))
    .filter((s) => s !== '')
    .join('\n\n');
}

/** A block's text on one line, for list items and table cells. */
const oneLine = (blocks: Block[], opts: TextOptions) =>
  textBlocks(blocks, opts).replace(/\s*\n+\s*/g, ' ');

/** "Name. First paragraph…", then the rest. */
function leadIn(lead: string, blocks: Block[], opts: TextOptions): string {
  const [first, ...rest] = blocks;
  if (first?.kind === 'paragraph')
    return [`${lead} ${inlineText(first.children)}`, textBlocks(rest, opts)]
      .filter(Boolean)
      .join('\n\n');
  return [lead, textBlocks(blocks, opts)].filter(Boolean).join('\n\n');
}

/** "Title (Credit)": an image's words. */
export function imageText(b: ImageBlock): string {
  const title = b.title ? inlineText(b.title) : '';
  const credit = b.credit ? inlineText(b.credit) : '';
  return title && credit ? `${title} (${credit})` : title || credit;
}

function block(b: Block, opts: TextOptions): string {
  switch (b.kind) {
    case 'paragraph':
      return inlineText(b.children);

    case 'section': {
      // A flowchart's blocks, an arrow line between each two.
      if (b.variant === 'flowchart')
        return b.children.map((c) => textBlocks([c], opts)).join('\n↓\n');
      if (b.titleStyle === 'inline' && b.title)
        return leadIn(inlineText(b.title), b.children, opts);
      const title = [
        b.title ? inlineText(b.title) : '',
        b.cite ? inlineText([b.cite]) : '',
      ]
        .filter(Boolean)
        .join(' ');
      return [title, textBlocks(b.children, opts)].filter(Boolean).join('\n');
    }

    case 'list':
      return b.items
        .map((item, i) => {
          const mark = b.ordered ? `${i + 1}.` : '•';
          const body = item.name
            ? leadIn(inlineText(item.name), item.children, opts).replace(
                /\n+/g,
                ' ',
              )
            : oneLine(item.children, opts);
          return `${mark} ${body}`;
        })
        .join('\n');

    case 'table':
      return [
        b.caption ? inlineText(b.caption) : '',
        ...tableGroupLabels(b).map((g) => groupLine(g, inlineText)),
        ...b.rows.map((row) => rowLine(row.map((c) => oneLine(c, opts)))),
        b.footnotes ? textBlocks(b.footnotes, opts) : '',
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
      return [textBlocks(b.children, opts), credit ? `— ${credit}` : '']
        .filter(Boolean)
        .join('\n');
    }

    case 'rule':
      return '---';

    case 'image':
      return imageText(b);

    case 'gallery':
      return [b.title ? inlineText(b.title) : '', ...b.images.map(imageText)]
        .filter(Boolean)
        .join('\n');

    case 'embed':
      return block(embedToBlock(b, opts.embed?.(b)), opts);
  }
}
