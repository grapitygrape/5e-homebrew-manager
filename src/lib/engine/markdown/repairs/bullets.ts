// Generated copy of 5e-markdown src/repairs/bullets.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * repairs/bullets.ts — lists marker exports wrongly.
 *
 * Some books set bullets in a dingbat font, and marker exports the glyph's
 * letter: one book prints "h", as `<sup>h</sup>` or a bare
 * " h ". Several bullets often land on one line, so the list has to be split
 * back out. Plain "•" bullets become markdown items, and a long item marker
 * broke across lines is joined again.
 */
import type { RepairLog } from '../log.ts';

const escapeRx = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The dingbat letters a file uses as bullets: a `<sup>x</sup>` that starts a
 * sentence (a capital, digit, quote or emphasis follows) on at least `min`
 * lines, and almost always does. Footnote marks follow a word, so they fail.
 */
export function detectGlyphBullets(md: string, min = 10): string[] {
  const lines = new Map<string, number>();
  const all = new Map<string, number>();
  const lead = new Map<string, number>();
  for (const line of md.split('\n')) {
    const seen = new Set<string>();
    for (const m of line.matchAll(
      /<sup>([a-zA-Z])<\/sup>(\s*["“*[(A-Z0-9])?/g,
    )) {
      all.set(m[1], (all.get(m[1]) ?? 0) + 1);
      if (m[2]) lead.set(m[1], (lead.get(m[1]) ?? 0) + 1);
      seen.add(m[1]);
    }
    for (const g of seen) lines.set(g, (lines.get(g) ?? 0) + 1);
  }
  return [...lines]
    .filter(([g, n]) => n >= min && (lead.get(g) ?? 0) >= 0.8 * all.get(g)!)
    .map(([g]) => g);
}

/** Split lines holding glyph bullets into list items. */
export function glyphBullets(
  md: string,
  glyph: string,
  log?: RepairLog,
): string {
  const sup = `<sup>${glyph}</sup>`;
  // A bare glyph is a bullet at the start of a line or after a sentence end, before a capital, digit, quote or emphasis.
  const bare = new RegExp(
    `(?:(?<=^)|(?<=[.!?"”’)*:;] ))${escapeRx(glyph)} (?=["“*A-Z0-9])`,
    'g',
  );
  const out: string[] = [];
  let n = 0;
  for (const line of md.split('\n')) {
    const isItem = line.startsWith('- ');
    const body = isItem ? line.slice(2) : line;
    const marked = body.split(sup).join('\u0000').replace(bare, '\u0000');
    if (!marked.includes('\u0000')) {
      out.push(line);
      continue;
    }
    const parts = marked.split('\u0000').map((p) => p.trim());
    const head = parts[0];
    const items = parts.slice(1).filter(Boolean);
    n += items.length;
    if (head) {
      out.push((isItem ? '- ' : '') + head);
      out.push('');
    }
    out.push(...items.map((p) => `- ${p}`));
  }
  log?.add(
    'glyph-bullets',
    `dingbat bullets "${glyph}" split into list items`,
    n,
  );
  return out.join('\n');
}

/** "•" bullets as markdown list items. */
export function dotBullets(md: string, log?: RepairLog): string {
  let n = 0;
  let out = md.replace(/^\s*•\s*/gm, () => {
    n++;
    return '- ';
  });
  out = out.replace(/^- \*• /gm, '- *').replace(/^(- \*\*)•\s*/gm, '$1');
  log?.add('dot-bullets', '• bullets made list items', n);
  return out;
}

/**
 * marker breaks a long list item across lines and starts the rest with "- ":
 * "- … (see chapter" / "- 6) keep rooms here". Join them when the first part
 * has no closing punctuation and the next starts in lowercase or with "6)".
 */
export function joinSplitListItems(md: string, log?: RepairLog): string {
  const out: string[] = [];
  let n = 0;
  for (const line of md.split('\n')) {
    const prev = out[out.length - 1];
    if (
      prev !== undefined &&
      line.startsWith('- ') &&
      prev.startsWith('- ') &&
      !/[.!?:"”)]\s*$/.test(prev) &&
      /^- (?:[a-z]|\d+\))/.test(line)
    ) {
      out[out.length - 1] = `${prev.trimEnd()} ${line.slice(2)}`;
      n++;
      continue;
    }
    out.push(line);
  }
  log?.add('split-list-items', 'list items split by a line break rejoined', n);
  return out.join('\n');
}
