// Generated copy of 5e-markdown src/repairs/tails.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * repairs/tails.ts — a heading marker started with the end of the paragraph
 * before it.
 *
 * When a paragraph's last words run on into the next column or page, marker
 * can set them at the start of the heading that follows: "in your" then
 * "#### mind. Golem Names", or "as protec-" then "# tors, healers. Stone
 * Warden". The words up to the heading's first sentence end go back on the
 * paragraph (a hyphen the line ends with joins the word), and the heading
 * keeps the rest. Only when the paragraph stops mid-sentence and the words
 * start lower case; a lettered or numbered heading ("i. Intro") is left.
 */
import type { RepairLog } from '../log.ts';

const HEAD =
  /^(#{1,6})[ \t]+(\*\*)?(\p{Ll}[^.!?#]*?[.!?])[ \t]+(?=(?:\*\*)?\p{Lu})(.+)$/u;
/** A paragraph that stops mid-sentence: on a letter, a comma or a line-end hyphen. */
const OPEN_END = /[\p{L},-]$/u;
/** A heading's own numbering: "i.", "iv.", "b." */
const NUMBERING = /^(?:[ivxlcdm]+|\p{Ll})\.$/u;

export function headingTails(md: string, log?: RepairLog): string {
  const L = md.split('\n');
  let n = 0;
  for (let i = 1; i < L.length; i++) {
    const m = HEAD.exec(L[i].trimEnd());
    if (!m) continue;
    const [, hashes, bold, tail, rest] = m;
    if (NUMBERING.test(tail) || tail.split(/\s+/).length > 12) continue;
    let p = i - 1;
    while (p >= 0 && !L[p].trim()) p--;
    if (p < 0) continue;
    const prev = L[p].trimEnd();
    if (/^\s*(?:#|\||!\[|<)/.test(prev) || !OPEN_END.test(prev)) continue;
    L[p] = prev.endsWith('-') ? prev.slice(0, -1) + tail : `${prev} ${tail}`;
    L[i] = `${hashes} ${bold ?? ''}${rest}`;
    n++;
  }
  log?.add(
    'heading-tails',
    "a paragraph's end moved back off the heading after it",
    n,
  );
  return L.join('\n');
}
