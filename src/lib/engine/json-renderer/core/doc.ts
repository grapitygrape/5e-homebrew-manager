// Generated copy, edits will be replaced.
/**
 * src/core/doc.ts — content as a small tree of plain nodes.
 *
 * tags.ts and entries.ts read 5etools data into these nodes; the printers in
 * print/ turn them into HTML, Markdown or text. Wording is settled while
 * reading ("DC 15", "Melee Weapon Attack:"), so a printer only ever chooses
 * formatting. Text nodes hold raw text: each printer escapes for its format.
 */

export type Inline =
  | TextNode
  | StyleNode
  | RefNode
  | DiceNode
  | LinkNode
  | TipNode
  | ColorNode
  | CiteNode
  | BreakNode;

export interface TextNode {
  kind: 'text';
  text: string;
}

/** A line break inside a paragraph: a `<br>` written in the data. */
export interface BreakNode {
  kind: 'break';
}

export interface StyleNode {
  kind:
    | 'strong'
    | 'em'
    | 'underline'
    | 'strike'
    | 'code'
    | 'kbd'
    | 'sup'
    | 'sub'
    | 'mark'
    | 'note';
  children: Inline[];
  /** Doubled underline or strike ({@u2}, {@s2}). */
  double?: boolean;
}

/** A reference to other content: {@spell …}, {@class …}, {@condition …}. */
export interface RefNode {
  kind: 'ref';
  /** The tag that made it: "spell", "class", … */
  tag: string;
  name: string;
  /** The tag's source, else the one 5etools assumes for that tag. */
  source?: string;
  /** Every pipe slot as written, for tags with extra coordinates. */
  parts: string[];
  children: Inline[];
}

export interface DiceNode {
  kind: 'dice';
  /** The roll as written ("8d6"); what shows is `children`. */
  roll: string;
  /** From a damage tag ({@damage}, {@scaledamage}), not a plain roll. */
  damage?: boolean;
  children: Inline[];
}

/** An external link; only http(s) URLs become one. */
export interface LinkNode {
  kind: 'link';
  href: string;
  children: Inline[];
}

export interface TipNode {
  kind: 'tip';
  title: string;
  children: Inline[];
}

export interface ColorNode {
  kind: 'color';
  /** A checked hex color, with its "#". */
  color: string;
  children: Inline[];
}

/** The "XPHB p190" an entry shows when it cites its own source. */
export interface CiteNode {
  kind: 'cite';
  /** The abbreviation the site prints. */
  source?: string;
  page?: string;
}

export type Block =
  | ParagraphBlock
  | SectionBlock
  | ListBlock
  | TableBlock
  | QuoteBlock
  | RuleBlock
  | ImageBlock
  | GalleryBlock
  | EmbedBlock;

export interface ParagraphBlock {
  kind: 'paragraph';
  children: Inline[];
}

export interface SectionBlock {
  kind: 'section';
  /** flowchart: flow blocks one under another, linked by arrows; flowBlock:
   * one of them; homebrew: a homebrew notice around its text. */
  variant:
    | 'entries'
    | 'inset'
    | 'readaloud'
    | 'paper'
    | 'flowchart'
    | 'flowBlock'
    | 'homebrew';
  title?: Inline[];
  /** "heading": a title of its own. "inline": runs into the first paragraph. */
  titleStyle: 'heading' | 'inline';
  /** A `section` entry: it heads at the top level wherever it sits, as
   * upstream prints every section (a book's chapters and their parts). */
  top?: boolean;
  /** Where links to it land (decision 30): an HTML `id`, an Obsidian
   * `<a id>`. Set by book outputs (an entry's `id`, else a heading slug). */
  anchor?: string;
  cite?: CiteNode;
  children: Block[];
}

export interface ListItem {
  name?: Inline[];
  children: Block[];
  /** Where links to it land (decision 30), as on headings. */
  anchor?: string;
}

export interface ListBlock {
  kind: 'list';
  ordered: boolean;
  items: ListItem[];
}

export interface TableColumn {
  label: Inline[];
  align?: 'start' | 'center' | 'end';
}

/** A title over some neighbouring columns ("Spell Slots per Spell
 * Level"). */
export interface TableGroup {
  /** Empty for columns with no title over them. */
  label: Inline[];
  /** How many columns it covers, from the left after the previous group. */
  span: number;
}

export interface TableBlock {
  kind: 'table';
  caption?: Inline[];
  /** Titles over groups of columns, a row above the column labels. */
  groups?: TableGroup[];
  /** Rows of titles above `groups`, the top one first: a table's third
   * header row and up (`colLabelRows`). */
  outerGroups?: TableGroup[][];
  columns: TableColumn[];
  /** Row → cell → the cell's blocks. */
  rows: Block[][][];
  /** Notes printed under the rows ("* Only in …"). */
  footnotes?: Block[];
  /** Where links to it land (decision 30): an HTML `id`, an Obsidian
   * `<a id>`. Set by book outputs (an entry's `id`, else a heading slug). */
  anchor?: string;
}

export interface QuoteBlock {
  kind: 'quote';
  children: Block[];
  /** One entry per speaker. */
  by: Inline[][];
  from?: Inline[];
}

export interface RuleBlock {
  kind: 'rule';
}

/** Where an image lives: a path under the site's image folder, or a URL. */
export type MediaHref =
  { type: 'internal'; path: string } | { type: 'external'; url: string };

/** A picture (an `image` entry): the file, and the title and art credit
 * upstream prints under it. */
export interface ImageBlock {
  kind: 'image';
  href: MediaHref;
  /** A smaller copy, when the data names one. */
  thumbnail?: MediaHref;
  title?: Inline[];
  credit?: Inline[];
  /** Words for screen readers: the data's `altText`, else the title. */
  alt?: string;
  /** In pixels, when the data gives them. */
  width?: number;
  height?: number;
  /** "map", "mapPlayer", …: upstream's `imageType`. */
  imageType?: string;
  /** Upstream's `style` ("deity-symbol", …), for CSS. */
  style?: string;
  /** Where links to it land (decision 30): an HTML `id`, an Obsidian
   * `<a id>`. Set by book outputs (an entry's `id`, else a heading slug). */
  anchor?: string;
}

/** Pictures side by side (a `gallery` entry), with an optional title. */
export interface GalleryBlock {
  kind: 'gallery';
  title?: Inline[];
  images: ImageBlock[];
}

/**
 * Another record shown in place: a `statblock` entry (by reference) or a
 * `statblockInline` one (the record itself, in `data`). The printers ask
 * `RenderOptions.embed` for its blocks; with none, they print "See Name."
 * linked through `href`.
 */
export interface EmbedBlock {
  kind: 'embed';
  /** The reference tag of the record's page: "creature", "item", "object". */
  tag: string;
  /** The data array it lives in ("monster", "item"), when it differs from
   * the tag's first. */
  prop?: string;
  name: string;
  /** The record's source, else the one 5etools assumes for the tag. */
  source?: string;
  /** The title to show, when it isn't the name. */
  displayName?: string;
  /** Upstream shows it folded until opened. */
  collapsed?: boolean;
  /** An inline record (`statblockInline`'s `statblockData`). */
  data?: Record<string, unknown>;
  /** What else names the record, as the entry gives it: a subclass's
   * `shortName`, `className` and `classSource`; a card's `set`. */
  keys?: Record<string, string>;
  /** The entry's `data.renderCompact` (a fluff embed's
   * `isSkipRootName`). */
  compact?: { isSkipRootName?: boolean };
  /** The record as a reference, for links. */
  ref: RefNode;
  /** Where links to it land (decision 30), as on headings. */
  anchor?: string;
}

/** What every output takes. */
export interface RenderOptions {
  /** Where a reference points, or null for no link. Default: no links. */
  href?: (ref: RefNode) => string | null;
  /** The top heading's level; entry titles go one below. Default 2. */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  /** The URL of an image stored under the site's image folder ("img/…"),
   * or null to leave the picture out. External image URLs are used as
   * they are. Default: none, so only external images show. */
  imageHref?: (path: string) => string | null;
  /** The blocks of an embedded record (a stat block in a class feature),
   * or null when it can't be found. Default: none, so embeds print as a
   * linked "See Name.". */
  embed?: (node: EmbedBlock) => Block[] | null;
  /** Links into the site's own pages (`link` entries pointing at a site
   * page). "site" (default) links them through `href` like any reference;
   * "text" prints their words only, for content shown away from the site. */
  internalLinks?: 'site' | 'text';
  /** The heading level a `section` entry takes wherever it sits (its parts
   * go one below). Default: the level printing starts at. */
  sectionLevel?: number;
}

/** A reference's URL under `opts`, or null for none. */
export function refHref(ref: RefNode, opts: RenderOptions): string | null {
  if (ref.tag === PAGE_TAG && opts.internalLinks === 'text') return null;
  return opts.href?.(ref) ?? null;
}

/** The reference tag of an `{@area text|id}`: a place in the same book,
 * linked only through `href` (book outputs give `#anchor`). */
export const AREA_TAG = 'area';

/** The reference tag of an internal `link` entry: `parts` holds the page
 * ("statgen.html") and its encoded hash ("pointbuy"), if any. */
export const PAGE_TAG = 'page';

/** An image's URL under `opts`: an http(s) URL as it is, a site path
 * through `imageHref`; else null. */
export function imageUrl(
  href: MediaHref | undefined,
  opts: RenderOptions,
): string | null {
  if (!href) return null;
  if (href.type === 'external')
    return /^https?:\/\//.test(href.url) ? href.url : null;
  return href.path ? (opts.imageHref?.(href.path) ?? null) : null;
}

export const text = (s: string): TextNode => ({ kind: 'text', text: s });

/** A line of its own; in italics with `italic`. For content types laying
 * out header lines as blocks (an embed's compact view). */
export const lineBlock = (children: Inline[], italic = false): Block => ({
  kind: 'paragraph',
  children: italic ? [{ kind: 'em', children }] : children,
});

/** The words in some inline nodes, with no formatting. */
export function inlineText(nodes: Inline[]): string {
  return nodes.map(nodeText).join('');
}

function nodeText(n: Inline): string {
  switch (n.kind) {
    case 'text':
      return n.text;
    case 'break':
      return '\n';
    case 'cite':
      return [n.source, n.page ? `p${n.page}` : ''].filter(Boolean).join(' ');
    default:
      return inlineText(n.children);
  }
}
