// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/html.ts — site entries as a Foundry description.
 *
 * INTENT
 *   Foundry descriptions are HTML with dnd5e's own enrichers. Written the way
 *   the official dnd5e compendia write them: plain paragraphs, a named entry as
 *   a bold lead-in ("<strong>Using a Higher-Level Spell Slot.</strong> …"),
 *   conditions as `&Reference[…]` so they show their rules on hover, and dice
 *   as plain text (the activities roll them).
 *
 * REUSE NOTES
 *   - Pure string building; no DOM. Text is escaped before tags are expanded.
 *   - `inline()` is the tag half on its own, for one-line fields.
 */
import { LINK_TAGS, splitLinkTag } from '../../core/tag-registry.ts';
import { tagText } from '../read/text.ts';

const INNER_TAG = /\{@([a-zA-Z][a-zA-Z0-9]*)(?: ([^{}]*))?\}/g;

const escape = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function renderTag(tag: string, inner: string): string {
  const parts = inner.split('|');
  switch (tag) {
    case 'b':
    case 'bold':
      return `<strong>${parts[0]}</strong>`;
    case 'i':
    case 'italic':
      return `<em>${parts[0]}</em>`;
    case 'u':
    case 'underline':
      return `<u>${parts[0]}</u>`;
    case 's':
    case 'strike':
      return `<s>${parts[0]}</s>`;
    case 'condition': {
      const { name, display } = splitLinkTag(LINK_TAGS.condition, inner);
      const ref = `&Reference[${name.toLowerCase()} apply=false]`;
      return display.toLowerCase() === name.toLowerCase()
        ? ref
        : `${ref}{${display}}`;
    }
    case 'spell':
      return `<em>${splitLinkTag(LINK_TAGS.spell, inner).display}</em>`;
    default:
      return tagText(tag, inner);
  }
}

/** One line of site text as description HTML (no wrapping element). */
export function inline(text: string): string {
  let out = escape(text);
  for (let i = 0; i < 10 && out.includes('{@'); i++) {
    const next = out.replace(INNER_TAG, (_m, tag: string, inner?: string) =>
      renderTag(tag, inner ?? ''),
    );
    if (next === out) break;
    out = next;
  }
  return out;
}

type Raw = Record<string, unknown>;

function cell(c: unknown): string {
  if (typeof c === 'string') return inline(c);
  const o = (c ?? {}) as Raw;
  const roll = o.roll as Raw | undefined;
  if (roll)
    return roll.exact != null ? String(roll.exact) : `${roll.min}–${roll.max}`;
  return blocks(o.entries ?? o.entry ?? '').replace(/^<p>|<\/p>$/g, '');
}

/** Entries as HTML blocks. A named entry leads its first paragraph in bold. */
export function blocks(node: unknown, lead = ''): string {
  if (typeof node === 'string') return `<p>${lead}${inline(node)}</p>`;
  if (Array.isArray(node))
    return node.map((n, i) => blocks(n, i === 0 ? lead : '')).join('');
  if (!node || typeof node !== 'object') return '';
  const o = node as Raw;
  const type = String(o.type ?? 'entries');
  const name =
    typeof o.name === 'string' && o.name
      ? `<strong>${inline(o.name.replace(/\.$/, ''))}.</strong> `
      : '';
  switch (type) {
    case 'list': {
      const items = ((o.items as unknown[]) ?? []).map((it) => {
        if (typeof it === 'string') return `<li><p>${inline(it)}</p></li>`;
        const io = it as Raw;
        const head =
          typeof io.name === 'string'
            ? `<strong>${inline(io.name.replace(/\.$/, ''))}.</strong> `
            : '';
        return `<li>${blocks(io.entries ?? io.entry ?? '', head)}</li>`;
      });
      return `${lead ? `<p>${lead}</p>` : ''}<ul>${items.join('')}</ul>`;
    }
    case 'table': {
      const caption =
        typeof o.caption === 'string'
          ? `<caption>${inline(o.caption)}</caption>`
          : '';
      const head = ((o.colLabels as unknown[]) ?? [])
        .map((c) => `<th>${cell(c)}</th>`)
        .join('');
      const rows = ((o.rows as unknown[][]) ?? [])
        .map(
          (r) =>
            `<tr>${(Array.isArray(r) ? r : []).map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`,
        )
        .join('');
      return `${lead ? `<p>${lead}</p>` : ''}<table>${caption}${head ? `<thead><tr>${head}</tr></thead>` : ''}<tbody>${rows}</tbody></table>`;
    }
    case 'quote':
      return `<blockquote>${blocks(o.entries ?? [])}</blockquote>`;
    case 'inset':
    case 'insetReadaloud':
      return `<aside>${blocks(o.entries ?? [], name)}</aside>`;
    case 'item':
      return blocks(o.entries ?? o.entry ?? '', lead + name);
    default:
      return blocks(o.entries ?? o.entry ?? [], lead + name);
  }
}
