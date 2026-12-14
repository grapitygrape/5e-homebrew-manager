// Generated copy, edits will be replaced.
/**
 * src/core/print/foundry.ts — blocks as a Foundry VTT (dnd5e) description.
 *
 * Written the way dnd5e's own compendia write descriptions: plain elements,
 * no classes; a titled entry as a bold lead-in ("<strong>Using a
 * Higher-Level Spell Slot.</strong> …"); conditions as dnd5e's
 * `&Reference[…]` enricher (stored as `&amp;Reference`, as theirs are), so they show their rules on hover; spells in
 * italics; dice and every other reference as plain text (an exported
 * document's activities roll the dice). The Foundry export
 * (src/foundry/dnd5e/) writes every description through this.
 */
import type { Block, Inline, RefNode } from '../doc.ts';

// Foundry stores descriptions as HTML: escape what HTML needs, no more.
const escape = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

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
  note: 'em',
} as const;

/** Inline nodes as description HTML. */
export function foundryInline(nodes: Inline[]): string {
  return nodes.map(inlineNode).join('');
}

const plainText = (nodes: Inline[]): string =>
  nodes
    .map((n) =>
      n.kind === 'text' ? n.text : 'children' in n ? plainText(n.children) : '',
    )
    .join('');

function ref(n: RefNode): string {
  const inner = foundryInline(n.children);
  switch (n.tag) {
    case 'condition':
    case 'status': {
      // dnd5e's rule references go by the condition's name, lower case.
      const name = n.name.toLowerCase();
      const ref = `&amp;Reference[${escape(name)} apply=false]`;
      return plainText(n.children).toLowerCase() === name
        ? ref
        : `${ref}{${inner}}`;
    }
    case 'spell':
      return `<em>${inner}</em>`;
    default:
      return inner;
  }
}

function inlineNode(n: Inline): string {
  switch (n.kind) {
    case 'text':
      return escape(n.text);
    case 'break':
      return '<br>';
    case 'ref':
      return ref(n);
    case 'dice':
    case 'link':
    case 'tip':
    case 'color':
      return foundryInline(n.children);
    case 'cite':
      return '';
    default: {
      const tag = STYLE_TAGS[n.kind];
      return `<${tag}>${foundryInline(n.children)}</${tag}>`;
    }
  }
}

/** A title as a bold lead-in, ending in one period. */
const lead = (title: Inline[]) => {
  const html = foundryInline(title).replace(/\.$/, '');
  return `<strong>${html}.</strong> `;
};

/** Blocks as description HTML. A titled section or list item leads its
 * first paragraph in bold. */
export function foundryBlocks(blocks: Block[], first = ''): string {
  return blocks.map((b, i) => block(b, i === 0 ? first : '')).join('');
}

/** A cell or list item: a lone paragraph without its <p>. */
const cell = (blocks: Block[]): string =>
  blocks.length === 1 && blocks[0].kind === 'paragraph'
    ? foundryInline(unbold(blocks[0].children))
    : foundryBlocks(blocks);

/** A roll table's roll ("1", "2-6") in plain type, as dnd5e's tables have
 * it; the site prints it bold. */
const unbold = (nodes: Inline[]): Inline[] => {
  const [only] = nodes;
  return nodes.length === 1 &&
    only.kind === 'strong' &&
    /^\d+(?:-\d+)?$/.test(plainText(only.children))
    ? only.children
    : nodes;
};

function block(b: Block, first: string): string {
  const before = (html: string) => (first ? `<p>${first}</p>${html}` : html);
  switch (b.kind) {
    case 'paragraph':
      return `<p>${first}${foundryInline(b.children)}</p>`;
    case 'section': {
      const title = b.title?.length ? lead(b.title) : '';
      const inner = foundryBlocks(b.children, first + title);
      return b.variant === 'inset' ||
        b.variant === 'readaloud' ||
        b.variant === 'homebrew'
        ? `<aside>${inner}</aside>`
        : inner || (first + title ? `<p>${first}${title}</p>` : '');
    }
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      const items = b.items
        .map((it) => {
          const head = it.name?.length ? lead(it.name) : '';
          if (
            !head &&
            it.children.length === 1 &&
            it.children[0].kind === 'paragraph'
          )
            return `<li><p>${foundryInline(it.children[0].children)}</p></li>`;
          return `<li>${foundryBlocks(it.children, head)}</li>`;
        })
        .join('');
      return before(`<${tag}>${items}</${tag}>`);
    }
    case 'table': {
      const caption = b.caption?.length
        ? `<caption>${foundryInline(b.caption)}</caption>`
        : '';
      const labels = b.columns.some((c) => c.label.length)
        ? `<thead><tr>${b.columns.map((c) => `<th>${foundryInline(c.label)}</th>`).join('')}</tr></thead>`
        : '';
      const rows = b.rows
        .map((r) => `<tr>${r.map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`)
        .join('');
      return before(`<table>${caption}${labels}<tbody>${rows}</tbody></table>`);
    }
    case 'quote':
      return before(`<blockquote>${foundryBlocks(b.children)}</blockquote>`);
    case 'rule':
      return before('<hr>');
    case 'image':
    case 'gallery':
    case 'embed':
      // Pictures and embedded records have their own documents in Foundry.
      return first ? `<p>${first}</p>` : '';
  }
}
