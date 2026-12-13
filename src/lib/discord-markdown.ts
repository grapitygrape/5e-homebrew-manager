/**
 * discord-markdown.ts — Discord's Markdown subset as HTML, for the embed
 * preview. Not CommonMark: Discord reads `__x__` as underline, has no tables
 * or headings in embeds, and keeps single line breaks.
 *
 * Covers what the JSON renderer's Discord flavor writes: **bold**, *italic*,
 * __underline__, ~~strike~~, `code`, [links](https://…), "- " and "1. "
 * lists, "> " quotes and backslash escapes. Everything is escaped first, so
 * the result is safe to {@html}.
 */
import { escapeHtml } from '#lib/util.ts';

// Escaped characters hide here until the formatting is done.
const HIDE = '\u0000';

function inline(s: string): string {
  const hidden: string[] = [];
  let out = s.replace(/\\([\\*_~`|[\]()>#-])/g, (_, c: string) => {
    hidden.push(c);
    return `${HIDE}${hidden.length - 1}${HIDE}`;
  });
  out = escapeHtml(out);
  const codes: string[] = [];
  out = out.replace(/`([^`]+)`/g, (_, c: string) => {
    codes.push(`<code>${c}</code>`);
    return `${HIDE}c${codes.length - 1}${HIDE}`;
  });
  out = out
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
    )
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<u>$1</u>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/(^|\W)_(.+?)_(?=\W|$)/g, '$1<em>$2</em>');
  return out
    .replace(
      new RegExp(`${HIDE}c(\\d+)${HIDE}`, 'g'),
      (_, i) => codes[+i] ?? '',
    )
    .replace(new RegExp(`${HIDE}(\\d+)${HIDE}`, 'g'), (_, i) =>
      escapeHtml(hidden[+i] ?? ''),
    );
}

/** One paragraph's lines: lists and quotes become their own elements. */
function block(lines: string[]): string {
  const out: string[] = [];
  // Cast, not annotated: flush() resets it, and TS doesn't see that.
  let list = null as { tag: 'ul' | 'ol'; items: string[] } | null;
  const flush = () => {
    if (!list) return;
    out.push(
      `<${list.tag}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`,
    );
    list = null;
  };
  let text: string[] = [];
  const flushText = () => {
    if (text.length) out.push(`<p>${text.join('<br>')}</p>`);
    text = [];
  };
  for (const line of lines) {
    const bullet = line.match(/^\s*[-*•] (.*)$/);
    const numbered = line.match(/^\s*\d+\. (.*)$/);
    const quote = line.match(/^> ?(.*)$/);
    const tag = bullet ? 'ul' : numbered ? 'ol' : null;
    if (tag) {
      flushText();
      if (list?.tag !== tag) {
        flush();
        list = { tag, items: [] };
      }
      list.items.push(inline((bullet ?? numbered)![1] ?? ''));
    } else if (quote) {
      flushText();
      flush();
      out.push(`<blockquote>${inline(quote[1] ?? '')}</blockquote>`);
    } else {
      flush();
      text.push(inline(line));
    }
  }
  flushText();
  flush();
  return out.join('');
}

export function discordMarkdownToHtml(md: string): string {
  return md
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => block(p.split('\n')))
    .join('');
}
