// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/deck.ts — a file's decks of cards as roll tables, and
 * their cards as journal pages.
 *
 * INTENT
 *   dnd5e's own deck of cards is a roll table with a result per card
 *   ("Mysterious Deck: 13 Cards" in `tables24`), each result a document
 *   result linking what the card is. A homebrew card is its art and its
 *   text, so each card is a journal page (its face and its text, as the
 *   site's card shows it) and the deck's results link those pages: one
 *   journal entry per deck, named for it, a page per card in deck order, in
 *   the export's Cards compendium (`ctx.packs.card`). A card the deck
 *   holds several of is one result covering as many rolls (and one page).
 *   The formula is one die with a face per card. Foundry's own Cards
 *   documents would draw like a real deck, but the bridge doesn't write
 *   them and dnd5e doesn't use them.
 *
 * DECKS FROM ELSEWHERE
 *   A `{@card}` in the text the export writes, for a card of a deck the
 *   file doesn't hold (the site's decks, a dependency's), brings that deck
 *   along: its table and its cards' pages go in the export's own Decks and
 *   Cards compendia, so the link lands inside the export
 *   (2026-12-15). Only decks a card tag names; a deck the file holds is
 *   the file's. With Decks not selected (`types`), the decks the selected
 *   text links still come with it, noted (ours).
 *
 * WHAT IT LEAVES OUT
 *   Card backs (`back`): the table keeps dnd5e's cards icon; noted. A
 *   card face on the site (an internal path) needs the caller to host the
 *   site's images (`ctx.img.site`); without it the page is text alone,
 *   noted.
 *
 * REUSE NOTES
 *   - Pure. Ids from the deck's source and name (`deckId`), so a
 *     `{@deck}` link finds it; a card's page id from the deck and the
 *     card, so the table and a `{@card}` link (journal-links.ts) find it
 *     without the journal.
 */
import { resolveFile } from '../../api/index.ts';
import { imageUrl } from '../../core/doc.ts';
import { escapeHtml } from '../../core/print/html.ts';
import { cardEntries } from '../../deck/index.ts';
import { cardKey, unpackCardUid } from '../../deck/resolve.ts';
import type { Entity } from '../entity.ts';
import type { ExportFiles } from './index.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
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

/** The brew key the cards' journal compendium is keyed by in `ctx.packs`. */
export const CARD_PACK_KEY = 'card';

const lower = (s: unknown) => String(s ?? '').toLowerCase();

/** A deck's journal entry: its cards' pages. */
export const deckEntryId = (source: string, name: string): string =>
  stableId(`deck-cards:${lower(source)}:${lower(name)}`);

/** A card's page in its deck's entry. */
export const cardPageId = (deckEntry: string, card: Entity): string =>
  stableId(
    `${deckEntry}:${lower(card.source)}:${lower(card.set)}:${lower(card.name)}`,
  );

/** A deck's cards in order, copies of a card that sit together as one. */
function deckRuns(deck: Entity): { card: Entity; count: number }[] {
  const runs: { card: Entity; count: number }[] = [];
  for (const card of (Array.isArray(deck.cards)
    ? deck.cards
    : []) as Entity[]) {
    const last = runs.at(-1);
    if (last && last.card.name === card.name && last.card.set === card.set)
      last.count++;
    else runs.push({ card, count: 1 });
  }
  return runs;
}

/** A card's face as a URL Foundry can show: a web address as it is, a site
 * path through the caller's `ctx.img.site`; else undefined. */
export function cardArt(
  card: Entity,
  ctx: FoundryExportContext,
): string | undefined {
  const face = card.face as { href?: Parameters<typeof imageUrl>[0] };
  const site = ctx.img?.site;
  return (
    imageUrl(face?.href, {
      imageHref: (path) => site?.(path) ?? null,
    }) ?? undefined
  );
}

/** One resolved deck (its `cards` filled in, one per copy) as a RollTable,
 * each result linking its card's page. */
export function deckDocument(
  deck: Entity,
  links: FileLinks,
  ctx: FoundryExportContext,
): ExportedDocument {
  links.unlinked.clear();
  const name = String(deck.name ?? '');
  const source = String(deck.source ?? '');
  const id = deckId(source, name);
  const entry = deckEntryId(source, name);
  const pack = ctx.packs?.[CARD_PACK_KEY];
  const notes: string[] = [];
  // Copies of a card sit together: one result covering a roll for each.
  const cards = deckRuns(deck);
  if (!cards.length) throw new Error('has no cards this file defines');
  let roll = 0;
  const results = cards.map(({ card, count }, i) => {
    const range = [roll + 1, roll + count];
    roll += count;
    return {
      _id: stableId(`${id}:card:${i}`),
      type: 'document',
      name: String(card.name ?? ''),
      img: cardArt(card, ctx) ?? CARD_IMG,
      documentUuid: `${compendiumUuid(pack, entry, 'JournalEntry')}.JournalEntryPage.${cardPageId(entry, card)}`,
      description: '',
      range,
      weight: count,
      drawn: false,
      flags: {},
    };
  });
  if (!pack)
    notes.push(
      `the cards' journal compendium isn't known, so the cards link to ${UNLINKED_PACK}`,
    );
  if (deck.back || cards.some(({ card }) => card.back))
    notes.push("the card back isn't carried over");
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

/** How many decks come from elsewhere because the exported text links
 * their cards, or that the selected text links with Decks left out: the
 * Decks and Cards writers run for them (`FoundryTypeWriter.linked`). */
export const linkedDecks = (
  brew: Record<string, unknown>,
  files: ExportFiles,
): number =>
  decksToWrite(brew, files).filter((d) => d.from !== 'file' || d.linkedOnly)
    .length;

/** One resolved deck's cards as a journal entry: a text page per card, in
 * deck order, its face (when it has a URL) over its text. */
export function deckJournal(
  deck: Entity,
  links: FileLinks,
  ctx: FoundryExportContext,
): ExportedDocument {
  links.unlinked.clear();
  const name = String(deck.name ?? '');
  const source = String(deck.source ?? '');
  const entry = deckEntryId(source, name);
  const notes: string[] = [];
  const pages: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  let noArt = 0;
  for (const { card } of deckRuns(deck)) {
    const pageId = cardPageId(entry, card);
    // A card the deck lists twice, apart, is one page both results link.
    if (seen.has(pageId)) continue;
    seen.add(pageId);
    const cardName = String(card.name ?? '');
    const art = cardArt(card, ctx);
    if (!art && card.face) noArt++;
    const img = art
      ? `<p><img src="${escapeHtml(art)}" alt="${escapeHtml(cardName)}"></p>`
      : '';
    pages.push({
      _id: pageId,
      name: cardName,
      type: 'text',
      title: { show: true, level: 1 },
      text: {
        format: 1,
        content:
          img +
          linkedHtml(
            cardEntries(card as Parameters<typeof cardEntries>[0]),
            links,
          ),
      },
      sort: (pages.length + 1) * 100000,
      flags: {
        [FLAG_SCOPE]: {
          source: String(card.source ?? ''),
          name: cardName,
          ...(card.page != null && { page: String(card.page) }),
        },
      },
    });
  }
  if (!pages.length) throw new Error('has no cards this file defines');
  if (noArt)
    notes.push(
      `${noArt} card face${noArt > 1 ? 's' : ''} on the site left out (the site's images aren't hosted for this export)`,
    );
  notes.push(...unlinkedNotes(links));
  return {
    name,
    data: {
      _id: entry,
      name,
      pages,
      flags: { [FLAG_SCOPE]: { source, exporter: 'deck-cards@1' } },
    },
    notes,
  };
}

/** A deck to write: the file's own, or one a card tag in the exported
 * text brings from a dependency or the site. */
export interface DeckToWrite {
  deck: Entity;
  from: 'file' | 'dependency' | 'site';
  /** Written only because the selected text links its cards (`types`
   * leaves Decks out). */
  linkedOnly?: boolean;
}

/** Each card the decks hold, at its deck: the deck its set names first,
 * else the first deck holding it. */
export function cardsAt(decks: Entity[]): Map<string, Entity> {
  const at = new Map<string, Entity>();
  for (const named of [true, false])
    for (const deck of decks)
      for (const card of (Array.isArray(deck.cards)
        ? deck.cards
        : []) as Entity[]) {
        if ((lower(card.set) === lower(deck.name)) !== named) continue;
        const k = cardKey(card.name, card.set, card.source);
        if (!at.has(k)) at.set(k, deck);
      }
  return at;
}

const CARD_TAG = /\{@card ([^{}|]*(?:\|[^{}|]*)*)\}/g;

/** The card keys tagged in the file's text: every array but `_meta`, or
 * only `keys` (the selected writers' brew keys). */
function taggedCards(brew: Record<string, unknown>, keys?: string[]) {
  const out = new Set<string>();
  for (const [k, v] of Object.entries(brew)) {
    if (k === '_meta' || !Array.isArray(v) || (keys && !keys.includes(k)))
      continue;
    for (const m of JSON.stringify(v).matchAll(CARD_TAG)) {
      const u = unpackCardUid(m[1]);
      out.add(cardKey(u.name, u.set, u.source));
    }
  }
  return out;
}

const TO_WRITE = new WeakMap<
  object,
  { files: ExportFiles; decks: DeckToWrite[] }
>();

/**
 * The decks the export writes: the file's (when Decks is selected), and
 * the decks of the dependencies and the site whose cards the exported
 * text tags (`{@card}`) and no deck of the file holds. With Decks left
 * out of `files.keys`, only the decks the selected text tags.
 */
export function decksToWrite(
  brew: Record<string, unknown>,
  files: ExportFiles = {},
): DeckToWrite[] {
  const held = TO_WRITE.get(brew);
  if (held && held.files === files) return held.decks;
  const keys = files.keys;
  const withDecks = !keys || keys.includes('deck');
  const own = resolveFile(brew, files).records('deck') as Entity[];
  const tagged = taggedCards(brew, keys);
  const decks: DeckToWrite[] = [];
  const seen = new Set<string>();
  const add = (deck: Entity, from: DeckToWrite['from']) => {
    const id = deckId(String(deck.source ?? ''), String(deck.name ?? ''));
    if (seen.has(id)) return;
    seen.add(id);
    decks.push({ deck, from, ...(!withDecks && { linkedOnly: true }) });
  };
  const ownAt = cardsAt(own.filter((d) => !d._copy));
  if (withDecks) own.forEach((d) => add(d, 'file'));
  else
    for (const k of tagged) {
      const d = ownAt.get(k);
      if (d) add(d, 'file');
    }
  const missing = [...tagged].filter((k) => !ownAt.has(k));
  for (const [from, list] of [
    ['dependency', files.dependencies],
    ['site', files.siteFiles],
  ] as const) {
    if (!missing.length) break;
    for (const other of list ?? []) {
      if (!missing.length) break;
      const theirs = (
        resolveFile(other, {
          dependencies: files.dependencies,
          siteFiles: files.siteFiles,
        }).records('deck') as Entity[]
      ).filter((d) => !d._copy);
      if (!theirs.length) continue;
      const at = cardsAt(theirs);
      for (const k of [...missing]) {
        const d = at.get(k);
        if (!d) continue;
        add(d, from);
        missing.splice(missing.indexOf(k), 1);
      }
    }
  }
  TO_WRITE.set(brew, { files, decks });
  return decks;
}

/** The file's decks, `_copy` applied, each through `write`. */
function eachDeck(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: ExportFiles,
  write: (deck: Entity, links: FileLinks) => ExportedDocument,
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  const links = fileLinks(brew, ctx, files);
  const documents: ExportedDocument[] = [];
  const failed: FoundryExport['failed'] = [];
  for (const { deck, from, linkedOnly } of decksToWrite(brew, files)) {
    try {
      if (deck._copy)
        throw new Error(
          `copies ${String(deck._copy.name)}, which isn't in this file or the files loaded with it`,
        );
      const doc = write(deck, links);
      if (from !== 'file')
        doc.notes.push(
          `from ${from === 'site' ? "the site's data" : 'a dependency'}: the exported text links its cards`,
        );
      if (linkedOnly)
        doc.notes.push(
          'written with the text that links its cards, though Decks was not selected',
        );
      documents.push(doc);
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

export function decksToFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: ExportFiles,
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  return eachDeck(brew, ctx, files, (deck, links) =>
    deckDocument(deck, links, ctx),
  );
}

/** The decks' cards as journal entries; a deck that fails is reported by
 * `decksToFoundry` already. */
export function deckJournalsToFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: ExportFiles,
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  return {
    documents: eachDeck(brew, ctx, files, (deck, links) =>
      deckJournal(deck, links, ctx),
    ).documents,
    failed: [],
  };
}
