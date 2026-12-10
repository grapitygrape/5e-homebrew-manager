// Generated copy of 5etools-rebuild src/core/doc.ts. Edit it there and re-sync (SYNCED.json says how).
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
  | CiteNode;

export interface TextNode {
  kind: 'text';
  text: string;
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

/** The "FTD p190" an entry shows when it cites its own source. */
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
  | RuleBlock;

export interface ParagraphBlock {
  kind: 'paragraph';
  children: Inline[];
}

export interface SectionBlock {
  kind: 'section';
  variant: 'entries' | 'inset' | 'readaloud' | 'paper';
  title?: Inline[];
  /** "heading": a title of its own. "inline": runs into the first paragraph. */
  titleStyle: 'heading' | 'inline';
  cite?: CiteNode;
  children: Block[];
}

export interface ListItem {
  name?: Inline[];
  children: Block[];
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

export interface TableBlock {
  kind: 'table';
  caption?: Inline[];
  columns: TableColumn[];
  /** Row → cell → the cell's blocks. */
  rows: Block[][][];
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

/** What every output takes. */
export interface RenderOptions {
  /** Where a reference points, or null for no link. Default: no links. */
  href?: (ref: RefNode) => string | null;
  /** The top heading's level; entry titles go one below. Default 2. */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
}

export const text = (s: string): TextNode => ({ kind: 'text', text: s });

/** The words in some inline nodes, with no formatting. */
export function inlineText(nodes: Inline[]): string {
  return nodes.map(nodeText).join('');
}

function nodeText(n: Inline): string {
  switch (n.kind) {
    case 'text':
      return n.text;
    case 'cite':
      return [n.source, n.page ? `p${n.page}` : ''].filter(Boolean).join(' ');
    default:
      return inlineText(n.children);
  }
}
