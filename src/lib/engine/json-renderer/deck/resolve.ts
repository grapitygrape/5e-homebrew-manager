// Generated copy, edits will be replaced.
/**
 * src/deck/resolve.ts — raw deck data into the records the decks page and
 * its links work from, as upstream's loader leaves them
 * (DataTypeLoaderCustomDeck, data/decks.json): every `card` record, and
 * every `deck` with `_copy` applied and its `cards` list swapped for the
 * cards it names, one copy per `count` (src/core/page-records.ts for the
 * rest).
 *
 * A deck's card is named "Name|Set|Source" (set "none" and the tag's
 * default source when left out), as a string or `{uid, count,
 * replacement}`; a replacement card is marked `_isReplacement`. A card
 * that isn't found is left out, as upstream. A card from the deck's own
 * source takes the deck's `otherSources`.
 *
 * Homebrew: a `_copy` and a deck's cards are found in the file, its
 * dependencies, then the site.
 */
import type { Audit } from '../core/audit.ts';
import { deepCopy, type Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';
import { LINK_TAGS } from '../core/tag-registry.ts';

export const DECK_PROPS = ['deck', 'card'] as const;
export type DeckProp = (typeof DECK_PROPS)[number];

export type ResolvedCard = PageRecord & {
  __prop: 'card';
  set: string;
  _isReplacement?: true;
};
export type ResolvedDeck = PageRecord & {
  __prop: 'deck';
  cards: ResolvedCard[];
};

/** data/decks.json, or any file with `deck` or `card` arrays. */
export interface DeckFile {
  deck?: Rec[];
  card?: Rec[];
  _meta?: Rec;
}

export interface DeckResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewDeckOptions extends DeckResolveOptions {
  /** The site's file (data/decks.json), for `_copy` bases and cards. */
  site?: DeckFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: DeckFile[];
}

/** "name|set|source", lower case: a card's identity
 * (DataUtil.deck.getUidCard). */
export const cardKey = (name: unknown, set: unknown, source: unknown) =>
  [name, set, source].map((s) => String(s ?? '').toLowerCase()).join('|');

/** A deck's card reference as name, set and source
 * (DataUtil.deck.unpackUidCard). */
export function unpackCardUid(uid: string): {
  name: string;
  set: string;
  source: string;
} {
  const [name = '', set, source] = uid.split('|').map((s) => s.trim());
  return {
    name,
    set: set || 'none',
    source: source || LINK_TAGS.card?.defaultSource || '',
  };
}

/** The deck with its `cards` swapped for copies of the cards they name
 * (DataTypeLoaderCustomDeck._pGetDereferencedCardData). */
function withCards(
  deck: PageRecord,
  cards: Map<string, ResolvedCard>,
): ResolvedDeck {
  const refs = (Array.isArray(deck.cards) ? deck.cards : []) as (
    string | { uid: string; count?: number; replacement?: boolean }
  )[];
  const out = refs.flatMap((ref) => {
    // A deck from the site's lists already holds its cards.
    if (typeof ref !== 'string' && typeof ref.uid !== 'string')
      return [deepCopy(ref) as unknown as ResolvedCard];
    const uid = typeof ref === 'string' ? ref : ref.uid;
    const count = typeof ref === 'string' ? 1 : (ref.count ?? 1);
    const u = unpackCardUid(uid);
    const card = cards.get(cardKey(u.name, u.set, u.source));
    if (!card) return [];
    const one: ResolvedCard = deepCopy(card) as ResolvedCard;
    if (deck.otherSources && deck.source === one.source)
      one.otherSources = deepCopy(deck.otherSources);
    if (typeof ref !== 'string' && ref.replacement) one._isReplacement = true;
    return Array.from({ length: count }, () => deepCopy(one) as ResolvedCard);
  });
  return { ...deck, cards: out } as ResolvedDeck;
}

const cardMap = (lists: ResolvedCard[][]) => {
  const out = new Map<string, ResolvedCard>();
  for (const list of lists)
    for (const c of list) {
      const k = cardKey(c.name, c.set, c.source);
      if (!out.has(k)) out.set(k, c);
    }
  return out;
};

/** A file's cards: `_copy` applied, no versions (a card is known by its
 * set too, so two may share a name and source). */
function cardsOf(
  file: DeckFile,
  opts: DeckResolveOptions & { others?: DeckFile[] },
  onMissing: 'throw' | 'keep',
): ResolvedCard[] {
  return resolvePageRecords(file.card ?? [], 'card', {
    ...(opts.others ? { fallback: filesFinder('card', opts.others) } : {}),
    onMissing,
    audit: opts.audit,
    noVersions: true,
  }) as ResolvedCard[];
}

/** The site's cards, in file order: what decks hold and `{@card}` hovers
 * show. */
export function resolveCards(
  data: DeckFile,
  opts: DeckResolveOptions = {},
): ResolvedCard[] {
  return cardsOf(data, opts, 'throw');
}

/** One homebrew file's cards. */
export function resolveBrewCards(
  brew: DeckFile,
  opts: BrewDeckOptions = {},
): ResolvedCard[] {
  const others = [...(opts.dependencies ?? []), opts.site ?? {}];
  return cardsOf(brew, { ...opts, others }, 'keep');
}

/** The site's decks, in upstream's order, their cards filled in. A
 * `_copy` whose base is missing throws, as upstream's site load does. */
export function resolveDecks(
  data: DeckFile,
  opts: DeckResolveOptions = {},
): ResolvedDeck[] {
  const byKey = cardMap([resolveCards(data, opts)]);
  return resolvePageRecords(data.deck ?? [], 'deck', {
    onMissing: 'throw',
    audit: opts.audit,
  }).map((d) => withCards(d, byKey));
}

/** One homebrew file's decks, their cards found in the file, its
 * dependencies, then the site. */
export function resolveBrewDecks(
  brew: DeckFile,
  opts: BrewDeckOptions = {},
): ResolvedDeck[] {
  const others = [...(opts.dependencies ?? []), opts.site ?? {}];
  const byKey = cardMap([
    resolveBrewCards(brew, opts),
    ...others.map((f) => cardsOf(f, {}, 'keep')),
  ]);
  return resolvePageRecords(brew.deck ?? [], 'deck', {
    fallback: filesFinder('deck', others),
    onMissing: 'keep',
    audit: opts.audit,
  }).map((d) => withCards(d, byKey));
}
