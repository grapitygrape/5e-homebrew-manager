// Generated copy, edits will be replaced.
/**
 * src/core/print/foundry.ts — blocks as a Foundry VTT (dnd5e) description.
 *
 * Written the way dnd5e's own compendia write descriptions: plain elements,
 * no classes; a titled entry as a bold lead-in ("<strong>Using a
 * Higher-Level Spell Slot.</strong> …"); conditions as dnd5e's
 * `&Reference[…]` enricher (stored as `&amp;Reference`, as theirs are), so they show their rules on hover, and a weapon
 * mastery the same way (`&Reference[weaponMastery=slow]`); spells in italics; dice as dnd5e's roll enrichers, so
 * they roll from the text too (`[[/damage 2d6 type=force]] damage`, `[[/r 1d4]]`; 2026-12-14); every other
 * reference as plain text. The Foundry export
 * (src/foundry/dnd5e/) writes every description through this.
 */
import type { Block, DiceNode, Inline, RefNode } from '../doc.ts';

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

const DAMAGE_TYPE =
  /^ (acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder) damage\b/i;

/** Inline nodes as description HTML. */
export function foundryInline(nodes: Inline[]): string {
  let out = '';
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.kind !== 'dice') {
      out += inlineNode(n);
      continue;
    }
    // "{@damage 2d6} Force damage": the type goes in the enricher, which
    // shows it, so the word isn't written twice.
    const next = nodes[i + 1];
    const type =
      n.damage && next?.kind === 'text' ? DAMAGE_TYPE.exec(next.text) : null;
    out += dice(n, type?.[1].toLowerCase());
    if (type && next.kind === 'text') {
      out += escape(next.text.slice(type[0].length - ' damage'.length));
      i++;
    }
  }
  return out;
}

/** A roll as dnd5e's enricher; its own label when the text shows more than the roll. */
function dice(n: DiceNode, type?: string): string {
  const roll = n.roll.trim();
  const shown = plainText(n.children).trim();
  // A bare die ("d4", a table's roll column) names the die; it isn't a roll.
  if (/^d\d+$/i.test(roll)) return foundryInline(n.children);
  const label = shown && shown !== roll ? `{${foundryInline(n.children)}}` : '';
  return n.damage
    ? `[[/damage ${escape(roll)}${type ? ` type=${type}` : ''}]]${label}`
    : `[[/r ${escape(roll)}]]${label}`;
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
    case 'itemMastery':
      return `&amp;Reference[weaponMastery=${escape(n.name.toLowerCase())}]`;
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
      return dice(n);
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

/** A title as a bold lead-in, ending in one period, or in the mark it ends
 * with already ("Cost:"), as the site has it. */
const lead = (title: Inline[]) => {
  const html = foundryInline(title);
  const ended = /(?:[.,!?;:"]|&quot;)$/.test(html.replace(/<[^>]*>/g, ''));
  return `<strong>${html}${ended ? '' : '.'}</strong> `;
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
      // Titles over groups of columns, a row each (wider groups first).
      const titles = [...(b.outerGroups ?? []), ...(b.groups ? [b.groups] : [])]
        .filter((row) => row.some((g) => g.label.length))
        .map(
          (row) =>
            `<tr>${row.map((g) => `<th${g.span > 1 ? ` colspan="${g.span}"` : ''}>${foundryInline(g.label)}</th>`).join('')}</tr>`,
        )
        .join('');
      const names = b.columns.some((c) => c.label.length)
        ? `<tr>${b.columns.map((c) => `<th>${foundryInline(c.label)}</th>`).join('')}</tr>`
        : '';
      const labels = titles || names ? `<thead>${titles}${names}</thead>` : '';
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
