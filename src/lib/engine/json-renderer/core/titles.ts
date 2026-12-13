// Generated copy, edits will be replaced.
/**
 * src/core/titles.ts — which entries have titles a page counts, and how
 * deep they sit (upstream's Renderer.ENTRIES_WITH_ENUMERATED_TITLES and
 * Renderer.utils.TitleRelativeIndexTracker). A book page links a heading by
 * its clean name and how many headings of that name came before it.
 */
import { inlineText } from './doc.ts';
import { parseInline } from './tags.ts';

/** Entry types with a title, in upstream's order: the depth each sets
 * (`depth`), or how much it adds to its parent's (`depthIncrement`), and
 * the field holding the title when it isn't `name` (`propTitle`). */
export const ENTRIES_WITH_TITLES: {
  type: string;
  depth?: number;
  depthIncrement?: number;
  propTitle?: string;
}[] = [
  { type: 'section', depth: -1 },
  { type: 'entries', depthIncrement: 1 },
  { type: 'options' },
  { type: 'inset', depth: 2 },
  { type: 'insetReadaloud', depth: 2 },
  { type: 'variant', depth: 2 },
  { type: 'variantInner', depth: 2 },
  { type: 'actions', depth: 2 },
  { type: 'flowBlock', depth: 2 },
  { type: 'optfeature', depthIncrement: 1 },
  { type: 'patron' },
  { type: 'image', propTitle: 'title' },
  { type: 'item' },
  { type: 'itemSub' },
  { type: 'itemSpell' },
];
const BY_TYPE = new Map(ENTRIES_WITH_TITLES.map((m) => [m.type, m]));

/** The type an entry renders as (Renderer.utils.getRenderableEntryType). */
function renderableType(e: Record<string, unknown>): string {
  if (!e.type) return 'entries';
  if (e.type === 'variantSub') return 'entries';
  if (e.type === 'options' && e.style === 'list-hang-notitle') return 'list';
  return String(e.type);
}

/** The name a page counts for this entry, or null. */
export function titleName(e: Record<string, unknown>): string | null {
  const meta = BY_TYPE.get(renderableType(e));
  if (!meta || meta.propTitle) return null;
  return typeof e.name === 'string' && e.name ? e.name : null;
}

/** A title with its tags stripped, lowercase and trimmed. */
export const cleanTitle = (name: string): string =>
  inlineText(parseInline(name)).toLowerCase().trim();

/** Counts titles by clean name: the first "Resting" is 0, the next 1. */
export class TitleCounter {
  #counts = new Map<string, number>();
  reset(): void {
    this.#counts.clear();
  }
  /** The entry's clean name and index among same-named titles so far, or
   * null when the entry has no counted title. */
  next(e: Record<string, unknown>): { nameClean: string; ix: number } | null {
    const name = titleName(e);
    if (name == null) return null;
    const nameClean = cleanTitle(name);
    const ix = this.#counts.get(nameClean) ?? 0;
    this.#counts.set(nameClean, ix + 1);
    return { nameClean, ix };
  }
}
