/**
 * engine/format/ — small display helpers the manager's own UI and exports
 * share, whichever renderer drew the card.
 *
 * Where a helper lives:
 *   - It follows the site's own wording (school names, money on a card):
 *     the renderer has it. Re-export it here; don't copy it. A renderer
 *     folder is a synced copy, so a change goes to its source.
 *   - It's the manager's own (list tables, shop totals): a file here.
 *   - Only one renderer needs it: inside that renderer.
 * Import from this barrel, not from a renderer's internals, so swapping or
 * adding a renderer touches only this file.
 */
export { formatValue } from './money.ts';
export { ITEM_TYPE_LABELS, itemTypeLabel } from './item-type.ts';
export { schoolName } from '../json-renderer/spell/format.ts';
