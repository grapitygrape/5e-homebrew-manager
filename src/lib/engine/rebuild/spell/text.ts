// Generated copy of 5etools-rebuild src/spell/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/text.ts — a spell as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toSpellDoc } from './doc.ts';
import { spellToHtml } from './html.ts';
import type { SpellView } from './view.ts';

export function spellToText(view: SpellView): string {
  const doc = toSpellDoc(view);
  const head = [
    doc.name,
    inlineText(doc.levelSchool),
    ...doc.meta.map((m) => `${m.label}: ${inlineText(m.value)}`),
  ].filter(Boolean);
  const foot = [
    ...doc.sources.map(
      (l) => `${l.label}: ${l.refs.map(inlineText).join(', ')}`,
    ),
    inlineText(doc.sourcesNote),
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [head.join('\n'), textBlocks(doc.body), foot.join('\n')]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. Use with `new ClipboardItem({ 'text/html': …, 'text/plain': … })`. */
export function spellToClipboard(
  view: SpellView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: spellToHtml(view, opts), text: spellToText(view) };
}
