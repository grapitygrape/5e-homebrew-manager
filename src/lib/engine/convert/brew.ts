/**
 * convert/brew.ts — the finished homebrew file: the `_meta` block with the
 * book's source, the book's or adventure's index record (its `contents`) and
 * its text record (`bookData`/`adventureData`), then every entity type the
 * converter read, in the toolkit's order.
 *
 * A port of convert_book.py's "assemble" stage. The tagging and empty-entry
 * pruning that stage ends with already ran in `convertBook`, over every array
 * here. Pure: the caller passes the clock (`now`, `today`), so the same inputs
 * give the same file.
 */
import type { BookSection, ContentsEntry } from './chapters.ts';

/** The schema a brew names (the toolkit's choice: upstream's fast brew schema). */
export const BREW_SCHEMA =
  'https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew-fast/homebrew.json';

/** The toolkit's default converter credit (bookconfig.py `book.convertedBy`). */
export const DEFAULT_CONVERTED_BY = ['homebrew toolkit'];

/** The book config's `book` settings the file is built from (bookconfig.py's names and defaults). */
export interface BrewBookInfo {
  title: string;
  /** Site source id, letters and digits. */
  source: string;
  abbreviation: string;
  /** Full source name on the site; default: the title. */
  full?: string | null;
  authors?: string[];
  url?: string | null;
  /** Source colour, hex without "#". */
  color?: string | null;
  /** Default "book". */
  type?: 'adventure' | 'book';
  /** YYYY-MM-DD; default: the date of the conversion. */
  published?: string | null;
  /** Adventures only; default: the first author, else the title. */
  storyline?: string | null;
  level?: { start: number; end: number } | null;
  /** Default "classic". */
  edition?: 'classic' | 'one';
  /** Default "1.0.0". */
  version?: string;
  /** Default DEFAULT_CONVERTED_BY. */
  convertedBy?: string[];
}

/** What the converter read (a ConvertResult has these fields). */
export interface BrewParts {
  monster?: unknown[];
  monsterFluff?: unknown[];
  spell?: unknown[];
  item?: unknown[];
  magicvariant?: unknown[];
  background?: unknown[];
  backgroundFluff?: unknown[];
  book: BookSection[];
  contents: ContentsEntry[];
}

export interface BrewClock {
  /** Seconds since 1970, for `dateAdded` and `dateLastModified`. */
  now: number;
  /** YYYY-MM-DD, for `published` when the config has none. */
  today: string;
}

export interface AssembledBrew {
  brew: Record<string, unknown>;
  /** What the creator must fix before the file passes the schema. */
  needs: string[];
  /** Defaults used that the creator may want to set. */
  notes: string[];
}

/** The entity arrays, in the order the toolkit writes them. */
const ENTITY_KEYS = [
  'monster',
  'monsterFluff',
  'spell',
  'item',
  'magicvariant',
  'background',
  'backgroundFluff',
] as const;

export function assembleBrew(
  parts: BrewParts,
  info: BrewBookInfo,
  clock: BrewClock,
): AssembledBrew {
  const needs: string[] = [];
  const notes: string[] = [];
  const authors = info.authors ?? [];
  const src: Record<string, unknown> = {
    json: info.source,
    abbreviation: info.abbreviation,
    full: info.full || info.title,
    version: info.version ?? '1.0.0',
    authors,
    convertedBy: info.convertedBy ?? DEFAULT_CONVERTED_BY,
  };
  if (info.url) src.url = info.url;
  if (info.color) src.color = info.color;
  const brew: Record<string, unknown> = {
    $schema: BREW_SCHEMA,
    _meta: {
      sources: [src],
      dateAdded: clock.now,
      dateLastModified: clock.now,
      edition: info.edition ?? 'classic',
      status: 'wip',
    },
  };
  const head: Record<string, unknown> = {
    name: info.title,
    id: info.source,
    source: info.source,
    group: 'homebrew',
  };
  // The schema needs a date for books and adventures.
  head.published = info.published || clock.today;
  if (!info.published)
    notes.push(`book.published not set: ${clock.today} (today) used`);
  if (authors.length) head.author = authors.join(', ');
  const data = [{ id: info.source, source: info.source, data: parts.book }];
  if (info.type === 'adventure') {
    // Required; the publisher by default.
    head.storyline =
      info.storyline || (authors.length ? authors : [info.title])[0];
    if (info.level) head.level = info.level;
    else
      needs.push(
        'book.level is not set: an adventure needs its character levels ({"start": 1, "end": 5}) to pass the schema',
      );
    head.contents = parts.contents;
    brew.adventure = [head];
    brew.adventureData = data;
  } else {
    head.contents = parts.contents;
    brew.book = [head];
    brew.bookData = data;
  }
  for (const k of ENTITY_KEYS) {
    const v = parts[k];
    if (v?.length) brew[k] = v;
  }
  return { brew, needs, notes };
}
