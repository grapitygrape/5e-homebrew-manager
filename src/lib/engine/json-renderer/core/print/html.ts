// Generated copy, edits will be replaced.
/**
 * src/core/print/html.ts — blocks and inline nodes as HTML.
 *
 * Our own markup, for other sites to style: elements chosen for what each
 * part is, descriptive classes, every value escaped. The class names here
 * are a public contract (docs/superpowers/specs/2026-12-09-rendering-design.md);
 * renaming one breaks someone's CSS.
 */
import {
  imageUrl,
  inlineText,
  refHref,
  type Block,
  type CiteNode,
  type ImageBlock,
  type Inline,
  type RenderOptions,
  type TableGroup,
} from '../doc.ts';
import { embedFallback } from '../embed.ts';

// Every attribute here is double-quoted, so "'" needs no escape.
const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};
export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ESCAPES[c]);

const STYLE_TAGS = {
  strong: 'strong',
  em: 'em',
  underline: 'u',
  strike: 's',
  code: 'code',
  kbd: 'kbd',
  sup: 'sup',
  sub: 'sub',
  mark: 'mark',
} as const;

export function htmlInline(nodes: Inline[], opts: RenderOptions): string {
  return nodes.map((n) => inlineNode(n, opts)).join('');
}

function inlineNode(n: Inline, opts: RenderOptions): string {
  const inner = 'children' in n ? htmlInline(n.children, opts) : '';
  switch (n.kind) {
    case 'text':
      return escapeHtml(n.text);
    case 'break':
      return '<br>';
    case 'note':
      return `<em class="note">${inner}</em>`;
    case 'strong':
    case 'em':
    case 'code':
    case 'kbd':
    case 'sup':
    case 'sub':
    case 'mark':
      return `<${STYLE_TAGS[n.kind]}>${inner}</${STYLE_TAGS[n.kind]}>`;
    case 'underline':
    case 'strike': {
      const tag = STYLE_TAGS[n.kind];
      const cls = n.double ? ` class="${n.kind}-double"` : '';
      return `<${tag}${cls}>${inner}</${tag}>`;
    }
    case 'ref': {
      const cls = `ref ref-${escapeHtml(n.tag)}`;
      const href = refHref(n, opts);
      return href
        ? `<a class="${cls}" href="${escapeHtml(href)}">${inner}</a>`
        : `<span class="${cls}">${inner}</span>`;
    }
    case 'dice':
      return `<span class="dice" data-roll="${escapeHtml(n.roll)}">${inner}</span>`;
    case 'link':
      return `<a href="${escapeHtml(n.href)}" rel="noopener" target="_blank">${inner}</a>`;
    case 'tip':
      return `<span class="tip" title="${escapeHtml(n.title)}">${inner}</span>`;
    case 'color':
      // The one inline style: a color from the data can only travel this way.
      return `<span class="text-color" style="--text-color: ${escapeHtml(n.color)}">${inner}</span>`;
    case 'cite':
      return cite(n);
  }
}

const cite = (n: CiteNode) =>
  `<span class="entry-cite">${escapeHtml(inlineText([n]))}</span>`;

const headingTag = (level: number) => `h${Math.min(6, Math.max(1, level))}`;

/** Blocks, with section titles as headings at `level`. */
export function htmlBlocks(
  blocks: Block[],
  opts: RenderOptions,
  level: number,
): string {
  // Sections head at the level printing started at (decision 31).
  const o = opts.sectionLevel == null ? { ...opts, sectionLevel: level } : opts;
  return blocks.map((b) => block(b, o, level)).join('');
}

/** A lone paragraph's content without its <p>, for list items and cells. */
function compact(blocks: Block[], opts: RenderOptions, level: number) {
  const [only] = blocks;
  return blocks.length === 1 && only.kind === 'paragraph'
    ? htmlInline(only.children, opts)
    : htmlBlocks(blocks, opts, level);
}

/** A bold lead-in that runs into the first paragraph: "<p><b>Name.</b> Text</p>". */
function leadIn(
  lead: string,
  blocks: Block[],
  opts: RenderOptions,
  level: number,
) {
  const [first, ...rest] = blocks;
  if (first?.kind === 'paragraph')
    return `<p>${lead} ${htmlInline(first.children, opts)}</p>${htmlBlocks(rest, opts, level)}`;
  return `<p>${lead}</p>${htmlBlocks(blocks, opts, level)}`;
}

/** ` id="…"` for a block with an anchor (decision 30). */
const idAttr = (b: { anchor?: string }) =>
  b.anchor ? ` id="${escapeHtml(b.anchor)}"` : '';

const SECTION_CLASS = {
  entries: 'entry-section',
  inset: 'entry-section entry-inset',
  readaloud: 'entry-section entry-readaloud',
  paper: 'entry-section entry-paper',
  flowchart: 'entry-flowchart',
  flowBlock: 'entry-section entry-flow-block',
  homebrew: 'entry-section entry-homebrew',
} as const;

function block(b: Block, opts: RenderOptions, level: number): string {
  switch (b.kind) {
    case 'paragraph':
      return `<p>${htmlInline(b.children, opts)}</p>`;

    case 'section': {
      if (b.top) level = opts.sectionLevel ?? level;
      const cls = SECTION_CLASS[b.variant];
      // A flowchart's blocks, an arrow between each two.
      if (b.variant === 'flowchart')
        return `<div class="${cls}"${idAttr(b)}>${b.children
          .map((c) => htmlBlocks([c], opts, level))
          .join(
            '<div class="entry-flow-arrow" aria-hidden="true"></div>',
          )}</div>`;
      if (b.titleStyle === 'inline' && b.title) {
        const lead = `<strong class="entry-title-inline">${htmlInline(b.title, opts)}</strong>`;
        return `<div class="${cls}"${idAttr(b)}>${leadIn(lead, b.children, opts, level)}</div>`;
      }
      const chip = b.cite ? cite(b.cite) : '';
      const h = headingTag(level);
      const title = b.title
        ? `<${h} class="entry-title">${htmlInline(b.title, opts)}${chip ? ` ${chip}` : ''}</${h}>`
        : chip
          ? `<p>${chip}</p>`
          : '';
      const content = htmlBlocks(b.children, opts, level + 1);
      const tag = b.variant === 'entries' ? 'section' : 'aside';
      return `<${tag} class="${cls}"${idAttr(b)}>${title}${content}</${tag}>`;
    }

    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      const items = b.items
        .map((item) => {
          if (!item.name)
            return `<li${idAttr(item)}>${compact(item.children, opts, level)}</li>`;
          const lead = `<strong>${htmlInline(item.name, opts)}</strong>`;
          const [only] = item.children;
          return item.children.length === 1 && only.kind === 'paragraph'
            ? `<li${idAttr(item)}>${lead} ${htmlInline(only.children, opts)}</li>`
            : `<li${idAttr(item)}>${leadIn(lead, item.children, opts, level)}</li>`;
        })
        .join('');
      return `<${tag} class="entry-list">${items}</${tag}>`;
    }

    case 'table': {
      const align = (i: number) => {
        const a = b.columns[i]?.align;
        return a ? ` data-align="${a}"` : '';
      };
      const caption = b.caption
        ? `<caption>${htmlInline(b.caption, opts)}</caption>`
        : '';
      const labelled = b.columns.some((c) => c.label.length);
      // Group titles over their columns, a row each (wider groups first).
      const groupRow = (row: TableGroup[]) =>
        row.some((g) => g.label.length)
          ? `<tr class="entry-table-groups">${row
              .map(
                (g) =>
                  `<th${g.span > 1 ? ` colspan="${g.span}"` : ''}>${htmlInline(g.label, opts)}</th>`,
              )
              .join('')}</tr>`
          : '';
      const groups = [...(b.outerGroups ?? []), b.groups ?? []]
        .map(groupRow)
        .join('');
      const labels = labelled
        ? `<tr>${b.columns
            .map((c, i) => `<th${align(i)}>${htmlInline(c.label, opts)}</th>`)
            .join('')}</tr>`
        : '';
      const head = groups || labels ? `<thead>${groups}${labels}</thead>` : '';
      const body = `<tbody>${b.rows
        .map(
          (row) =>
            `<tr>${row.map((c, i) => `<td${align(i)}>${compact(c, opts, level)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody>`;
      const span = Math.max(
        1,
        b.columns.length,
        ...b.rows.map((r) => r.length),
      );
      const foot = b.footnotes?.length
        ? `<tfoot><tr><td colspan="${span}">${htmlBlocks(b.footnotes, opts, level)}</td></tr></tfoot>`
        : '';
      return `<div class="entry-table-wrap"${idAttr(b)}><table class="entry-table">${caption}${head}${body}${foot}</table></div>`;
    }

    case 'quote': {
      const by = b.by.map((p) => htmlInline(p, opts)).join('<br>');
      const from = b.from ? `<cite>${htmlInline(b.from, opts)}</cite>` : '';
      const credit =
        by || from
          ? `<footer>— ${by ? `<span class="entry-quote-by">${by}</span>` : ''}${by && from ? ', ' : ''}${from}</footer>`
          : '';
      return `<blockquote class="entry-quote">${htmlBlocks(b.children, opts, level)}${credit}</blockquote>`;
    }

    case 'rule':
      return '<hr>';

    case 'image':
      return figure(b, opts);

    case 'gallery': {
      const h = headingTag(level);
      const title = b.title
        ? `<${h} class="entry-gallery-title">${htmlInline(b.title, opts)}</${h}>`
        : '';
      const images = b.images.map((i) => figure(i, opts)).join('');
      return images || title
        ? `<div class="entry-gallery">${title}${images}</div>`
        : '';
    }

    case 'embed': {
      const content = opts.embed?.(b) ?? null;
      if (!content?.length) {
        const see = block(embedFallback(b), opts, level);
        return b.anchor ? `<div${idAttr(b)}>${see}</div>` : see;
      }
      const attrs = [
        `data-tag="${escapeHtml(b.tag)}"`,
        `data-name="${escapeHtml(b.name)}"`,
        ...(b.source ? [`data-source="${escapeHtml(b.source)}"`] : []),
      ].join(' ');
      const name = htmlInline([b.ref], opts);
      // An embedded record's sections head within it, as upstream renders
      // the record on its own.
      const body = htmlBlocks(
        content,
        { ...opts, sectionLevel: level + 1 },
        level + 1,
      );
      const cls = 'entry-section entry-inset entry-embed';
      // A folded embed opens on demand, as upstream's toggle.
      if (b.collapsed)
        return `<details class="${cls}"${idAttr(b)} ${attrs}><summary class="entry-title">${name}</summary>${body}</details>`;
      const h = headingTag(level);
      return `<aside class="${cls}"${idAttr(b)} ${attrs}><${h} class="entry-title">${name}</${h}>${body}</aside>`;
    }
  }
}

/** A picture with its title and credit under it; with no URL for the
 * file, the title and credit alone. Each its own line, as upstream. */
function figure(b: ImageBlock, opts: RenderOptions): string {
  const url = imageUrl(b.href, opts);
  const size = [
    b.width != null ? ` width="${b.width}"` : '',
    b.height != null ? ` height="${b.height}"` : '',
  ].join('');
  const img = url
    ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(b.alt ?? '')}"${size} loading="lazy">`
    : '';
  const caption = [
    b.title
      ? `<div class="entry-image-title">${htmlInline(b.title, opts)}</div>`
      : '',
    b.credit
      ? `<div class="entry-image-credit">${htmlInline(b.credit, opts)}</div>`
      : '',
  ].join('');
  if (!img && !caption) return '';
  const attrs = [
    b.imageType ? ` data-image-type="${escapeHtml(b.imageType)}"` : '',
    b.style ? ` data-style="${escapeHtml(b.style)}"` : '',
  ].join('');
  return `<figure class="entry-image"${idAttr(b)}${attrs}>${img}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
}
