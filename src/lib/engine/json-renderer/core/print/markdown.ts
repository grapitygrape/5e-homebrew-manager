// Generated copy, edits will be replaced.
/**
 * src/core/print/markdown.ts — blocks and inline nodes as Markdown.
 *
 * Two flavours. Obsidian: wiki-links by default, pipe tables, headings.
 * Discord: the subset Discord renders — no tables and no headings, so tables
 * become row lines and titles become bold lead-ins. Characters from the data
 * that Markdown would read as formatting are escaped.
 */
import {
  imageUrl,
  inlineText,
  AREA_TAG,
  PAGE_TAG,
  refHref,
  type Block,
  type ImageBlock,
  type Inline,
  type RefNode,
  type RenderOptions,
} from '../doc.ts';
import { embedToBlock } from '../embed.ts';
import { groupLine, rowLine, tableGroupLabels } from './text.ts';

export interface MarkdownOptions extends RenderOptions {
  flavor: 'obsidian' | 'discord';
  /** Obsidian defaults to 'wiki', Discord to 'url'. 'url' with no `href`
   * prints the name. */
  links?: 'wiki' | 'url' | 'none';
  /** The note a wiki-link points at. Default: the ref's name. */
  noteName?: (ref: RefNode) => string;
  /** Obsidian only: YAML frontmatter for whole-note exports. */
  frontmatter?: boolean;
}

const linkMode = (o: MarkdownOptions) =>
  o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');

/** A URL safe inside `[text](url)`: a ")" would end the link early, and
 * site hashes hold them ("…(alternate)_llspell"). 5etools decodes its hash
 * parts, so the encoded form lands on the same entry. */
const URL_ESCAPES: Record<string, string> = {
  '(': '%28',
  ')': '%29',
  '<': '%3C',
  '>': '%3E',
  ' ': '%20',
};
export const mdUrl = (url: string): string =>
  url.replace(/[()<> ]/g, (c) => URL_ESCAPES[c] ?? c);

/** Data text, with anything Markdown would format escaped. */
export function escapeMd(s: string, o: MarkdownOptions): string {
  const out = s.replace(/[\\*_~`|]/g, '\\$&');
  // Obsidian also reads [[links]], ==highlights== and raw HTML.
  return o.flavor === 'obsidian'
    ? out.replace(/[[\]<]/g, '\\$&').replace(/==/g, '\\=\\=')
    : out;
}

/** A paragraph starting "# ", "> ", "- " or "1. " would turn into a
 * heading, quote or list; escape its first character. */
const escapeLineStart = (s: string) =>
  s.replace(/^(#{1,6}\s|>|[-+]\s|\d+[.)]\s)/, '\\$1');

const wrap = (mark: string, inner: string) =>
  inner.trim() ? `${mark}${inner}${mark}` : inner;

export function mdInline(nodes: Inline[], o: MarkdownOptions): string {
  return nodes.map((n) => inlineNode(n, o)).join('');
}

function inlineNode(n: Inline, o: MarkdownOptions): string {
  const inner = 'children' in n ? mdInline(n.children, o) : '';
  switch (n.kind) {
    case 'text':
      return escapeMd(n.text, o);
    // A hard line break: Obsidian keeps a lone newline; Discord shows it.
    case 'break':
      return '\n';
    case 'strong':
      return wrap('**', inner);
    case 'em':
    case 'note':
      return wrap('*', inner);
    case 'strike':
      return wrap('~~', inner);
    case 'underline':
      // Discord has underline; Obsidian's Markdown doesn't.
      return o.flavor === 'discord' ? wrap('__', inner) : inner;
    case 'mark':
      return o.flavor === 'obsidian' ? wrap('==', inner) : inner;
    case 'code':
      return `\`${inlineText(n.children).replace(/`/g, "'")}\``;
    case 'ref':
      return ref(n, inner, o);
    case 'link':
      return `[${inner}](${mdUrl(n.href)})`;
    case 'cite':
      return escapeMd(inlineText([n]), o);
    default:
      // kbd, sup, sub, dice, tip, color: the words only.
      return inner;
  }
}

/** A subclass link ({@class Rogue|PHB|…|Thief|PHB}) is about the
 * subclass, so its note is the subclass's; anything else, its name. */
const defaultNote = (n: RefNode) => (n.tag === 'class' && n.parts[3]) || n.name;

function ref(n: RefNode, inner: string, o: MarkdownOptions): string {
  // A site page isn't a note: a URL link, whatever the mode.
  if (n.tag === PAGE_TAG || n.tag === AREA_TAG) {
    const href = linkMode(o) === 'none' ? null : refHref(n, o);
    return href ? `[${inner}](${mdUrl(href)})` : inner;
  }
  switch (linkMode(o)) {
    case 'wiki': {
      // A wiki-link's target and alias can't hold "|", "[" or "]".
      const clean = (s: string) => s.replace(/[|[\]]/g, '');
      const target = clean(o.noteName?.(n) ?? defaultNote(n));
      const shown = clean(inlineText(n.children));
      return shown === target ? `[[${target}]]` : `[[${target}|${shown}]]`;
    }
    case 'url': {
      const href = refHref(n, o);
      return href ? `[${inner}](${mdUrl(href)})` : inner;
    }
    default:
      return inner;
  }
}

/** Blocks, separated by blank lines; headings start at `level`. */
/** Obsidian's link target for a block with an anchor (decision 30): an
 * `<a id>` on the line before. Discord has none. */
const anchorLine = (b: Block, o: MarkdownOptions) =>
  o.flavor === 'obsidian' && 'anchor' in b && b.anchor
    ? `<a id="${b.anchor.replace(/["<>&]/g, '')}"></a>\n`
    : '';

export function mdBlocks(
  blocks: Block[],
  o: MarkdownOptions,
  level: number,
): string {
  // Sections head at the level printing started at (decision 31).
  const oo = o.sectionLevel == null ? { ...o, sectionLevel: level } : o;
  return blocks
    .map((b) => {
      const out = block(b, oo, level);
      return out ? anchorLine(b, oo) + out : out;
    })
    .filter((s) => s !== '')
    .join('\n\n');
}

/** Blocks on one line, for table cells and row lines. */
function oneLine(blocks: Block[], o: MarkdownOptions): string {
  return blocks
    .map((b) =>
      b.kind === 'paragraph'
        ? mdInline(b.children, o)
        : b.kind === 'list'
          ? b.items.map((i) => `• ${itemText(i, o, 0)}`).join(' ')
          : mdBlocks([b], o, 6),
    )
    .join(' ')
    .replace(/\s*\n+\s*/g, ' ');
}

function itemText(
  item: { name?: Inline[]; children: Block[] },
  o: MarkdownOptions,
  level: number,
): string {
  const lead = item.name ? `**${mdInline(item.name, o)}**` : '';
  return leadIn(lead, item.children, o, level);
}

/** A bold lead-in that runs into the first paragraph. */
function leadIn(
  lead: string,
  blocks: Block[],
  o: MarkdownOptions,
  level: number,
): string {
  const [first, ...rest] = blocks;
  if (first?.kind === 'paragraph') {
    const para = mdInline(first.children, o);
    return [
      lead ? `${lead} ${para}` : escapeLineStart(para),
      mdBlocks(rest, o, level),
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  return [lead, mdBlocks(blocks, o, level)].filter(Boolean).join('\n\n');
}

const indent = (s: string, pad: string) => s.replace(/\n(?!\n|$)/g, `\n${pad}`);
const quoteLines = (s: string) =>
  s
    .split('\n')
    .map((l) => (l ? `> ${l}` : '>'))
    .join('\n');

/** A pipe table can hold only one paragraph per cell, under a header row. */
const fitsPipeTable = (b: Extract<Block, { kind: 'table' }>) =>
  b.columns.some((c) => c.label.length) &&
  b.rows.every((row) =>
    row.every((c) => c.length <= 1 && (!c[0] || c[0].kind === 'paragraph')),
  );

const ALIGN_ROW = { start: ':--', center: ':-:', end: '--:' } as const;

function block(b: Block, o: MarkdownOptions, level: number): string {
  switch (b.kind) {
    case 'paragraph':
      return escapeLineStart(mdInline(b.children, o));

    case 'section': {
      if (b.top) level = o.sectionLevel ?? level;
      // A flowchart's blocks, an arrow line between each two.
      if (b.variant === 'flowchart')
        return b.children.map((c) => mdBlocks([c], o, level)).join('\n\n↓\n\n');
      if (b.titleStyle === 'inline' && b.title)
        return leadIn(`**${mdInline(b.title, o)}**`, b.children, o, level);
      const cite = b.cite ? ` ${mdInline([b.cite], o)}` : '';
      const title = b.title
        ? o.flavor === 'discord'
          ? `**${mdInline(b.title, o)}**${cite}`
          : `${'#'.repeat(Math.min(6, level))} ${mdInline(b.title, o)}${cite}`
        : cite.trim();
      const content = mdBlocks(b.children, o, level + 1);
      const out = [title, content].filter(Boolean).join('\n\n');
      // Insets, read-aloud text, papers, flow blocks and homebrew notices
      // stand apart as quotes.
      return b.variant === 'entries' ? out : quoteLines(out);
    }

    case 'list':
      return b.items
        .map((item, i) => {
          const mark = b.ordered ? `${i + 1}. ` : '- ';
          const pad = ' '.repeat(mark.length);
          const a =
            o.flavor === 'obsidian' && item.anchor
              ? `<a id="${item.anchor.replace(/["<>&]/g, '')}"></a>`
              : '';
          return mark + a + indent(itemText(item, o, level), pad);
        })
        .join('\n');

    case 'table': {
      const caption = [
        b.caption ? `**${mdInline(b.caption, o)}**` : '',
        // Column groups as lines: neither flavour has a row of spans.
        ...tableGroupLabels(b).map(
          (g) => `*${groupLine(g, (n) => mdInline(n, o))}*`,
        ),
      ]
        .filter(Boolean)
        .join('\n');
      const notes = b.footnotes ? mdBlocks(b.footnotes, o, level) : '';
      if (o.flavor === 'obsidian' && fitsPipeTable(b)) {
        const cols = Math.max(b.columns.length, ...b.rows.map((r) => r.length));
        // A wiki-link alias's "|" would split the cell; Obsidian reads "\|".
        const cell = (s: string) =>
          s.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '[[$1\\|$2]]');
        const line = (cells: string[]) =>
          `| ${Array.from({ length: cols }, (_, i) => cell(cells[i] ?? '')).join(' | ')} |`;
        const head = line(b.columns.map((c) => mdInline(c.label, o)));
        const align = line(
          Array.from({ length: cols }, (_, i) => {
            const a = b.columns[i]?.align;
            return a ? ALIGN_ROW[a] : '---';
          }),
        );
        const rows = b.rows.map((r) => line(r.map((c) => oneLine(c, o))));
        return [caption, [head, align, ...rows].join('\n'), notes]
          .filter(Boolean)
          .join('\n\n');
      }
      const lines = b.rows.map((r) =>
        rowLine(
          r.map((c) => oneLine(c, o)),
          // A roll cell is bold already; don't wrap it twice.
          (s) => `**${s.replace(/^\*\*([^*]+)\*\*/, '$1')}**`,
        ),
      );
      return [[caption, ...lines].filter(Boolean).join('\n'), notes]
        .filter(Boolean)
        .join('\n\n');
    }

    case 'quote': {
      const by = b.by.map((p) => mdInline(p, o)).join(', ');
      const from = b.from ? `*${mdInline(b.from, o)}*` : '';
      const credit = [by, from].filter(Boolean).join(', ');
      return quoteLines(
        [mdBlocks(b.children, o, level), credit ? `— ${credit}` : '']
          .filter(Boolean)
          .join('\n\n'),
      );
    }

    case 'rule':
      return '---';

    case 'image':
      return image(b, o);

    case 'gallery': {
      const title = b.title
        ? o.flavor === 'discord'
          ? `**${mdInline(b.title, o)}**`
          : `${'#'.repeat(Math.min(6, level))} ${mdInline(b.title, o)}`
        : '';
      return [title, ...b.images.map((i) => image(i, o))]
        .filter(Boolean)
        .join('\n\n');
    }

    case 'embed':
      // An embedded record's sections head within it.
      return block(
        embedToBlock(b, o.embed?.(b)),
        { ...o, sectionLevel: level + 1 },
        level,
      );
  }
}

/** "Title (Credit)": an image's caption. Not in italics, which a title's
 * own italics would break. */
function caption(b: ImageBlock, o: MarkdownOptions): string {
  const title = b.title ? mdInline(b.title, o) : '';
  const credit = b.credit ? mdInline(b.credit, o) : '';
  return escapeLineStart(
    title && credit ? `${title} (${credit})` : title || credit,
  );
}

/**
 * Obsidian: the picture (`![alt](url)`), its caption on the next line.
 * Discord can't show a picture inside text, so the caption links to it
 * ("Image" when there's no title).
 */
function image(b: ImageBlock, o: MarkdownOptions): string {
  const url = imageUrl(b.href, o);
  const cap = caption(b, o);
  if (o.flavor === 'discord') {
    if (!url) return cap;
    const title = b.title ? mdInline(b.title, o) : 'Image';
    const credit = b.credit ? ` (${mdInline(b.credit, o)})` : '';
    return `[${title}](${mdUrl(url)})${credit}`;
  }
  const alt = (b.alt ?? '').replace(/[[\]\\]/g, '');
  const img = url ? `![${alt}](${mdUrl(url)})` : '';
  return [img, cap].filter(Boolean).join('\n');
}
