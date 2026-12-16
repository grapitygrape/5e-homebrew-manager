// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/deck.ts — a file's decks of cards as roll tables.
 *
 * INTENT
 *   dnd5e's own deck of cards is a roll table with a result per card
 *   ("Mysterious Deck: 13 Cards" in `tables24`), each card an item it
 *   links to. A homebrew card is mostly text, so here each card is a text
 *   result: its name and its text, a card the deck holds several of
 *   covering as many rolls. The formula is one die with a face per card.
 *   Foundry's own Cards documents would draw like a real deck, but the
 *   bridge doesn't write them and dnd5e doesn't use them.
 *
 * WHAT IT LEAVES OUT
 *   Card art (`face`, `back`) is a picture on the site; noted.
 *
 * REUSE NOTES
 *   - Pure. Ids from the deck's source and name (`deckId`), so a
 *     `{@deck}` link finds it.
 */
import { resolveFile } from '../../api/index.ts';
import type { Entity } from '../entity.ts';
import type { ExportFiles } from './index.ts';
import { stableId } from './ids.ts';
import {
  deckId,
  fileLinks,
  linkedHtml,
  unlinkedNotes,
  type FileLinks,
} from './journal-links.ts';
import { FLAG_SCOPE } from './spell.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

const DECK_IMG = 'icons/sundries/gaming/playing-cards-black.webp';
const CARD_IMG = 'icons/svg/d20-black.svg';

/** One resolved deck (its `cards` filled in, one per copy) as a RollTable. */
export function deckDocument(deck: Entity, links: FileLinks): ExportedDocument {
  links.unlinked.clear();
  const name = String(deck.name ?? '');
  const source = String(deck.source ?? '');
  const id = deckId(source, name);
  const notes: string[] = [];
  // Copies of a card sit together: one result covering a roll for each.
  const cards: { card: Entity; count: number }[] = [];
  for (const card of (Array.isArray(deck.cards)
    ? deck.cards
    : []) as Entity[]) {
    const last = cards.at(-1);
    if (last && last.card.name === card.name && last.card.set === card.set)
      last.count++;
    else cards.push({ card, count: 1 });
  }
  if (!cards.length) throw new Error('has no cards this file defines');
  let roll = 0;
  const results = cards.map(({ card, count }, i) => {
    const range = [roll + 1, roll + count];
    roll += count;
    return {
      _id: stableId(`${id}:card:${i}`),
      type: 'text',
      name: String(card.name ?? ''),
      img: CARD_IMG,
      description: linkedHtml(card.entries ?? [], links),
      range,
      weight: count,
      drawn: false,
      flags: {},
    };
  });
  if (deck.back || cards.some(({ card }) => card.face))
    notes.push("card art isn't carried over");
  notes.push(...unlinkedNotes(links));
  return {
    name,
    data: {
      _id: id,
      name,
      img: DECK_IMG,
      description: linkedHtml(deck.entries ?? [], links),
      formula: `1d${roll}`,
      replacement: true,
      displayRoll: true,
      results,
      flags: {
        [FLAG_SCOPE]: {
          source,
          name,
          exporter: 'deck@1',
          ...(deck.page != null && { page: String(deck.page) }),
        },
      },
    },
    notes,
  };
}

export function decksToFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: ExportFiles,
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  const links = fileLinks(brew, ctx, files);
  const documents: ExportedDocument[] = [];
  const failed: FoundryExport['failed'] = [];
  for (const deck of resolveFile(brew, files).records('deck') as Entity[]) {
    try {
      if (deck._copy)
        throw new Error(
          `copies ${String(deck._copy.name)}, which isn't in this file or the files loaded with it`,
        );
      documents.push(deckDocument(deck, links));
    } catch (err) {
      failed.push({
        key: 'deck',
        name: String(deck.name ?? '?'),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { documents, failed };
}
