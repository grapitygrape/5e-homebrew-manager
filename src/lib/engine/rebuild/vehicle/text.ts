// Generated copy of 5etools-rebuild src/vehicle/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/vehicle/text.ts — a vehicle as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { parseInline } from '../core/tags.ts';
import { creatureToText } from '../creature/text.ts';
import { objectToText } from '../object/text.ts';
import { toVehicleDoc } from './doc.ts';
import { vehicleToHtml } from './html.ts';
import type { VehicleView } from './view.ts';

export function vehicleToText(view: VehicleView): string {
  if (view.kind === 'creature') return creatureToText(view.creature);
  if (view.kind === 'object') return objectToText(view.object);
  // Ability scores as one line ("STR 24 (+7) · DEX 4 (-3) · …"): a
  // table without its labels reads badly as text. Nothing comes between
  // them and the body when a vehicle has them (no summary table).
  const doc = toVehicleDoc({ ...view, abilities: [] });
  const abilities = view.abilities
    .map((a) => `${a.abv.toUpperCase()} ${inlineText(parseInline(a.value))}`)
    .join(' · ');
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [
    [doc.name, inlineText(doc.subtitle)].filter(Boolean).join('\n'),
    [
      ...doc.lines.map(
        (l) => `${l.label}${l.colon ? ':' : ''} ${inlineText(l.value)}`,
      ),
      doc.note ? inlineText(doc.note.value) : '',
    ]
      .filter(Boolean)
      .join('\n'),
    abilities,
    textBlocks(doc.body),
    foot.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function vehicleToClipboard(
  view: VehicleView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: vehicleToHtml(view, opts), text: vehicleToText(view) };
}
