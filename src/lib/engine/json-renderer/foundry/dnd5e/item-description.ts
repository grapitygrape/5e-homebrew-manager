// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-description.ts — an item's text as its description,
 * its curse kept for the GM.
 *
 * INTENT
 *   Foundry shows a `secret` section only to the GM (and the item's owner
 *   when the GM reveals it), and dnd5e's 2024 books put a cursed item's
 *   "Curse." paragraph in one (2026-12-24): a player who reads their
 *   new axe shouldn't learn from it that it is cursed.
 *
 * REUSE NOTES
 *   - Pure. Only an entry of the item's own that is headed Curse, or a
 *     paragraph that opens with the word, is one; a power called "Curse of
 *     Light" isn't.
 *   - `gaps.ts` and the readers read the text whole, secret or not.
 */
import { renderEntry } from '../../api/index.ts';
import { untag } from '../read/text.ts';
import { stableId } from './ids.ts';

const HEADED = /^cursed?(?:$|[.:])/i;

const isCurse = (e: unknown): boolean =>
  typeof e === 'string'
    ? /^cursed?[.:]\s/i.test(untag(e).trim())
    : HEADED.test(String((e as { name?: unknown } | null)?.name ?? '').trim());

/** An item's entries as HTML, each curse in a secret section. */
export function itemDescription(ownerId: string, entries: unknown[]): string {
  let html = renderEntry(entries as never, 'foundry');
  entries.filter(isCurse).forEach((e, i) => {
    const own = renderEntry([e] as never, 'foundry');
    const id = stableId(`${ownerId}:secret:curse${i || ''}`);
    if (own)
      html = html.replace(
        own,
        () => `<section class="secret" id="secret-${id}">${own}</section>`,
      );
  });
  return html;
}
