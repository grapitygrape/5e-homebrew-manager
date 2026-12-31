// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/charoption.ts — a character creation option (a
 * supernatural gift, a dark gift, a character secret, a background's
 * replacement feature, a transformation, a story path) as a dnd5e feat item,
 * to drop on a character.
 *
 * INTENT
 *   Read the way a feat is (`readFeat`) and written with the feat writer's
 *   `featDocument`: uses, an activity and a lasting effect from the text,
 *   what it needs as its requirements.
 *
 * WHAT IT DOES
 *   - dnd5e has a kind for a gift and for a background's feature. Any other
 *     is a feature without a kind: a creator's own types ("Transformation",
 *     "Epic Path") say nothing of what they are.
 *   - Its text leads with the type, as dnd5e shows none for these, and with
 *     the site's line on what a replacement feature replaces.
 *   - The features it lists or shows (a transformation's boons and flaws)
 *     are links: which of them a character has is decided in play.
 *
 * REUSE NOTES
 *   - Pure.
 */
import type { Entity } from '../entity.ts';
import { OPTION_TYPE_NOTES } from '../../charoption/view.ts';
import { readFeat } from '../read/feat.ts';
import { featDocument } from './feat.ts';
import { stableId } from './ids.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

/** The site's codes (Parser.CHAR_OPTIONAL_FEATURE_TYPE_TO_FULL), and the
 * dnd5e feature kind where there is one. */
const TYPES: Readonly<Record<string, { name: string; kind?: string }>> = {
  SG: { name: 'Supernatural Gift', kind: 'supernaturalGift' },
  DG: { name: 'Dark Gift', kind: 'supernaturalGift' },
  'RF:B': { name: 'Replacement Feature: Background', kind: 'background' },
  OF: { name: 'Optional Feature' },
  CS: { name: 'Character Secret' },
  PTH: { name: 'Path' },
};

const typesOf = (rec: Entity): string[] =>
  (Array.isArray(rec.optionType) ? rec.optionType : [rec.optionType])
    .filter((t) => typeof t === 'string')
    .map((t: string) => t.trim())
    .filter(Boolean);

/** An option's types in words ("Dark Gift"), a creator's own as written. */
export const charoptionTypeNames = (rec: Entity): string[] =>
  typesOf(rec).map((t) => TYPES[t]?.name ?? t);

/** An option's document id; site refs are case-insensitive, so the key is too. */
export const charoptionId = (source: string, name: string): string =>
  stableId(`charoption:${source.toLowerCase()}:${name.toLowerCase()}`);

export function charoptionToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const r = readFeat(rec, ctx.rules === '2024' ? 'one' : 'classic');
  const types = typesOf(rec);
  const names = charoptionTypeNames(rec);
  return featDocument(
    rec,
    r,
    ctx,
    {
      id: charoptionId(r.source, r.name),
      type: {
        value: types.map((t) => TYPES[t]?.kind).find(Boolean) ?? '',
        subtype: '',
      },
      exporter: 'charoption@1',
      lead: [
        ...(names.length ? [`{@i ${names.join(', ')}}`] : []),
        // A secret's note is about one adventure's own rules.
        ...(types.includes('RF:B') ? [OPTION_TYPE_NOTES['RF:B']] : []),
      ],
    },
    [...r.notes],
  );
}
