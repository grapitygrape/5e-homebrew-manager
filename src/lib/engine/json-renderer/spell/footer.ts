// Generated copy, edits will be replaced.
/**
 * src/spell/footer.ts — a spell's source notes: core's (src/core/footer.ts),
 * with reprints that name no tag linking to spells.
 */
import { sourceNotes as notes, type FooterProps } from '../core/footer.ts';

export type { AltSource } from '../core/footer.ts';
export type SpellFooterProps = FooterProps;

export const sourceNotes = (spell: SpellFooterProps): string[] =>
  notes(spell, { tag: 'spell' });
