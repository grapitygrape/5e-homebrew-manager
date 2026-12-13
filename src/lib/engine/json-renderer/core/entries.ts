// Generated copy, edits will be replaced.
/**
 * src/core/entries.ts — 5etools "entries" read into blocks (core/doc.ts).
 *
 * INTENT
 *   Walk the nested `entries` structure (strings, lists, tables, quotes, etc.)
 *   and return blocks, leaving inline `{@tag}`s to tags.ts. Pure and total:
 *   unknown node types fall back to their `entries`, never throw. First
 *   ported from the manager's renderEntry(); every layout rule is upstream's.
 *
 * REUSE NOTES
 *   - The single place that understands 5etools' entry node grammar. Extend the
 *     switch to support a new node type; every output gets it for free.
 *   - `depth` follows upstream: from depth 2, a named entry's title runs into
 *     its first paragraph ("Name. Text…") instead of being a heading.
 */
import {
  inlineText,
  PAGE_TAG,
  text,
  type Block,
  type CiteNode,
  type ImageBlock,
  type Inline,
  type ListItem,
  type MediaHref,
  type SectionBlock,
  type TableColumn,
  type TableGroup,
} from './doc.ts';
import { embedFromEntry } from './embed.ts';
import type { Entry, EntryObject } from './types.ts';
import { sourceAbv } from './sources.ts';
import { parseInline } from './tags.ts';
import { prerequisiteText, type Prerequisite } from './prerequisite.ts';

/** What reading entries depends on besides the entries themselves. */
export interface EntryContext {
  /** The page's style, for wording that differs by style (a
   * prerequisite's "5th level" or "Level 5+"). Default "one", upstream's
   * default style. */
  style?: 'classic' | 'one';
  /** Leave out the source and page a heading cites, as upstream's
   * renderer does with setPartPageExpandCollapseDisabled (a deck's card
   * text). Insets still cite theirs. */
  noHeadingCite?: boolean;
  /** Give sections, tables and pictures their entry's `id` as `anchor`
   * (book outputs, decision 30). */
  anchors?: boolean;
}

export function parseEntries(
  entry: Entry | null | undefined,
  depth = 0,
  ctx: EntryContext = {},
): Block[] {
  const blocks = parseEntry(entry, depth, ctx);
  // An entry's `id` marks its block, when asked for (book outputs).
  const id = (entry as { id?: unknown } | null)?.id;
  if (ctx.anchors && typeof id === 'string' && id && blocks.length === 1) {
    const [b] = blocks;
    if (
      (b.kind === 'section' || b.kind === 'table' || b.kind === 'image') &&
      !b.anchor
    )
      b.anchor = id;
  }
  return blocks;
}

function parseEntry(
  entry: Entry | null | undefined,
  depth: number,
  ctx: EntryContext,
): Block[] {
  if (entry === null || entry === undefined) return [];
  if (typeof entry === 'string') return [paragraph(parseInline(entry))];
  if (typeof entry === 'number') return [paragraph([text(String(entry))])];
  if (Array.isArray(entry))
    return entry.flatMap((e) => parseEntries(e, depth, ctx));

  const node = entry as EntryObject;
  const type = node.type || 'entries';

  // A wrapper (an item's merged-in type and property text) is its content.
  if (type === 'wrapper')
    return Array.isArray(node.wrappeds)
      ? (node.wrappeds as Entry[]).flatMap((w) => parseEntries(w, depth, ctx))
      : parseEntries(node.wrapped as Entry | undefined, depth, ctx);

  // An `actions` entry (an object's actions) is a named part at depth 2:
  // its name runs into its first paragraph ("Claw. Melee …").
  if (type === 'actions')
    return parseEntries({ ...node, type: 'entries' }, 2, ctx);

  // A recipe's `ingredient` is its `entry` (amounts already filled in by
  // src/core/properties.ts).
  if (type === 'ingredient')
    return parseEntries(node.entry as Entry | undefined, depth, ctx);

  // An `attack` entry is one line: "Melee Weapon Attack: … Hit: …".
  if (type === 'attack') return [paragraph(inlineOf(node) ?? [])];

  // Upstream resets the depth for a section (to -1), so its parts are
  // headings again.
  if (type === 'section') depth = -1;

  switch (type) {
    case 'entries':
    case 'section':
    case 'optfeature':
    case 'patron':
    case 'inset':
    case 'insetReadaloud': {
      const variant =
        type === 'inset'
          ? 'inset'
          : type === 'insetReadaloud'
            ? 'readaloud'
            : 'entries';
      // A class page's "Level 3: Name" rides in `_displayName`.
      const name = displayName(node);
      const inline = !!name && depth >= 2 && variant === 'entries';
      // Upstream prints a run-in title inside its first part, so with an
      // empty part list there's nothing to print.
      if (inline && Array.isArray(node.entries) && !node.entries.length)
        return [];
      // Inline-titled parts keep depth 2, as upstream's spell page does, and
      // so do an inset's, at any depth. A patron's parts stay at its own
      // depth (upstream's incDepth false).
      const childDepth =
        inline || variant !== 'entries'
          ? 2
          : type === 'patron'
            ? depth
            : depth + 1;
      const section: SectionBlock = {
        kind: 'section',
        variant,
        titleStyle: inline ? 'inline' : 'heading',
        children: [
          // Upstream prints a prerequisite under a heading only.
          ...(!inline && variant === 'entries'
            ? prerequisiteLine(node, ctx)
            : []),
          ...parseEntries(node.entries as Entry[] | undefined, childDepth, ctx),
        ],
      };
      if (name) section.title = inline ? inlineTitle(name) : parseInline(name);
      if (type === 'section') section.top = true;
      // An inset always shows its source; other parts only in a heading.
      const cited =
        variant !== 'entries' || (!!name && !inline && !ctx.noHeadingCite);
      const cite = cited ? citeOf(node) : undefined;
      if (cite) section.cite = cite;
      return [section];
    }

    case 'spellcasting': {
      // Upstream prints nothing when the header and spell lists are empty.
      const parts = spellcastingEntries(node);
      if (!(parts[0] as EntryObject).entries?.length) return [];
      return parseEntries({ type: 'entries', entries: parts }, depth, ctx);
    }

    case 'variant':
    case 'variantInner': {
      // An inset headed "Variant: Name" (variantInner: a heading of its
      // own), its parts at depth 2, and its source again at the end.
      const cite = citeOf(node);
      const name = node.name?.trim();
      const title =
        type === 'variant' ? (name ? `Variant: ${name}` : 'Variant') : name;
      const section: SectionBlock = {
        kind: 'section',
        variant: type === 'variant' ? 'inset' : 'entries',
        titleStyle: 'heading',
        children: [
          ...parseEntries(node.entries as Entry[] | undefined, 2, ctx),
          ...(node.source && cite ? [paragraph([cite])] : []),
        ],
      };
      if (title) section.title = parseInline(title);
      if (cite && type === 'variant') section.cite = cite;
      return [section];
    }

    case 'variantSub':
      // Run in, as a part at depth 3.
      return parseEntries({ ...node, type: 'entries' }, 3, ctx);

    case 'paper': {
      const section: SectionBlock = {
        kind: 'section',
        variant: 'paper',
        titleStyle: 'heading',
        children: parseEntries(node.entries as Entry[] | undefined, 0, ctx),
      };
      if (node.name) section.title = parseInline(node.name);
      return [section];
    }

    case 'list': {
      const items = (Array.isArray(node.items) ? node.items : []).flatMap(
        (item) => listItem(item, depth, ctx),
      );
      // A list's own name is its first line, as upstream.
      if (node.name)
        items.unshift({ children: [paragraph(parseInline(node.name))] });
      return [{ kind: 'list', ordered: node.style === 'ordered', items }];
    }

    case 'item':
    case 'itemSub': {
      // Outside a list: the name runs into the text, as in a list item.
      const [item] = listItem(node, depth, ctx);
      const section: SectionBlock = {
        kind: 'section',
        variant: 'entries',
        titleStyle: 'inline',
        children: item?.children ?? [],
      };
      if (item?.name) section.title = item.name;
      return [section];
    }

    case 'itemSpell':
      return listItem(node, depth, ctx).flatMap((i) => i.children);

    case 'options': {
      // Named options first, by name; then the rest, as upstream sorts them.
      const parts = (Array.isArray(node.entries) ? [...node.entries] : []).sort(
        (a, b) => {
          const an = nameOf(a);
          const bn = nameOf(b);
          return an && bn ? an.localeCompare(bn) : an ? -1 : bn ? 1 : 0;
        },
      );
      if (node.style === 'list-hang-notitle')
        return [
          {
            kind: 'list',
            ordered: false,
            items: parts.flatMap((p) => listItem(p, depth, ctx)),
          },
        ];
      return parts.flatMap((p) => parseEntries(p, depth, ctx));
    }

    case 'table':
      return table(node, depth, ctx);

    case 'tableGroup':
      return (
        Array.isArray(node.tables) ? (node.tables as Entry[]) : []
      ).flatMap((t) => parseEntries(t, depth, ctx));

    case 'quote':
      return [quote(node, ctx)];

    case 'hr':
      return [{ kind: 'rule' }];

    case 'image':
      return [image(node)];

    case 'gallery': {
      // Upstream drops each picture's map type inside a gallery.
      const images = (Array.isArray(node.images) ? node.images : [])
        .filter((i): i is EntryObject => !!i && typeof i === 'object')
        .map((i) => image({ ...i, imageType: undefined }));
      const title = node.name ? parseInline(node.name) : undefined;
      return [{ kind: 'gallery', ...(title ? { title } : {}), images }];
    }

    case 'statblock':
    case 'statblockInline':
      return [embedFromEntry(node)];

    // Upstream's "one" wording, which its pages show in either style.
    case 'abilityDc':
      return [
        paragraph([
          {
            kind: 'strong',
            children: [...parseInline(node.name ?? ''), text(' save DC')],
          },
          text(` = 8 + ${abilitiesText(node.attributes)} + Proficiency Bonus`),
        ]),
      ];

    case 'abilityAttackMod':
      return [
        paragraph([
          {
            kind: 'strong',
            children: [
              ...parseInline(node.name ?? ''),
              text(' attack modifier'),
            ],
          },
          text(` = ${abilitiesText(node.attributes)} + Proficiency Bonus`),
        ]),
      ];

    case 'abilityGeneric': {
      const name: Inline[] = node.name
        ? [{ kind: 'strong', children: parseInline(node.name) }, text(' = ')]
        : [];
      const body =
        typeof node.entry === 'string' ? parseInline(node.entry) : [];
      const atts = Array.isArray(node.attributes)
        ? [text(` ${abilitiesText(node.attributes)}`)]
        : [];
      return [paragraph([...name, ...body, ...atts])];
    }

    case 'bonus':
    case 'bonusSpeed':
    case 'link':
    case 'dice':
      return [paragraph(inlineOf(node) ?? [])];

    case 'inline':
    case 'inlineBlock': {
      // Upstream runs the parts straight together, with no space between.
      const parts = Array.isArray(node.entries) ? node.entries : [];
      const inlines = parts.map(inlineOf);
      if (inlines.every((p) => p !== null))
        return [paragraph(inlines.flatMap((p) => p ?? []))];
      return parts.flatMap((e) => parseEntries(e, depth, ctx));
    }

    case 'flowchart':
      // Renderer._renderFlowchart: the blocks one under another.
      return [
        {
          kind: 'section',
          variant: 'flowchart',
          titleStyle: 'heading',
          children: (Array.isArray(node.blocks) ? node.blocks : []).flatMap(
            (b) => parseEntries(b as Entry, depth, ctx),
          ),
        },
      ];

    case 'flowBlock': {
      // Renderer._renderFlowBlock: a heading, then the parts at depth 2.
      const name = displayName(node);
      return [
        {
          kind: 'section',
          variant: 'flowBlock',
          titleStyle: 'heading',
          ...(name ? { title: parseInline(name) } : {}),
          children: parseEntries(node.entries as Entry[] | undefined, 2, ctx),
        },
      ];
    }

    case 'homebrew': {
      // Renderer._renderHomebrew: the new text, or a note that the original
      // was moved or deleted. Upstream's hover of the old text isn't shown.
      const moved = typeof node.movedTo === 'string' ? node.movedTo : '';
      const children = Array.isArray(node.entries)
        ? parseEntries(node.entries as Entry[], depth, ctx)
        : [
            paragraph([
              {
                kind: 'em',
                children: [
                  text(
                    moved
                      ? `This content has been moved to ${moved}.`
                      : 'This content has been deleted.',
                  ),
                ],
              },
            ]),
          ];
      return [
        {
          kind: 'section',
          variant: 'homebrew',
          titleStyle: 'heading',
          children,
        },
      ];
    }

    // `code` (preformatted text) isn't shown: no data uses it
    // (2026-12-12).
    case 'code':
      return [];

    default:
      return parseEntries(node.entries as Entry[] | undefined, 0, ctx);
  }
}

/** An entry's title: `_displayName` before `name`, as upstream's
 * Renderer.utils.getEntryDisplayName. */
const displayName = (node: EntryObject): string | undefined =>
  (
    ((node as { _displayName?: string })._displayName || node.name) ??
    ''
  ).trim() || undefined;

/** The "Prerequisite: …" line upstream prints under a heading
 * (Renderer._renderEntriesSubtypes_renderPreReqText): an `optfeature`'s
 * own text (deprecated form), else the prerequisite objects in italics. */
function prerequisiteLine(node: EntryObject, ctx: EntryContext): Block[] {
  const pre = (node as { prerequisite?: unknown }).prerequisite;
  if (!pre) return [];
  if (node.type === 'optfeature')
    return [
      paragraph([
        text('Prerequisite: '),
        ...(inlineOf(pre as Entry) ?? parseInline(String(pre))),
      ]),
    ];
  const line = prerequisiteText(pre as Prerequisite[], {
    style: ctx.style ?? 'one',
  });
  return line ? [paragraph([{ kind: 'em', children: parseInline(line) }])] : [];
}

/** Parser.ATK_TYPE_TO_FULL; others print as written. */
const ATTACK_TYPES: Record<string, string> = {
  MW: 'Melee Weapon Attack',
  RW: 'Ranged Weapon Attack',
};

const paragraph = (children: Inline[]): Block => ({
  kind: 'paragraph',
  children,
});

/** An entry that prints inside a line of text, as inline nodes; null for
 * one that needs a block of its own. */
function inlineOf(e: Entry): Inline[] | null {
  if (typeof e === 'string') return parseInline(e);
  if (typeof e === 'number') return [text(String(e))];
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  switch (e.type) {
    case 'bonus':
    case 'bonusSpeed': {
      const v = Number(e.value) || 0;
      const sign = v < 0 ? '' : '+';
      if (e.type === 'bonus') return [text(`${sign}${v}`)];
      return [text(v === 0 ? '—' : `${sign}${v} ft.`)];
    }
    case 'dice': {
      // Renderer.getEntryDiceDisplayText: its display text, a success
      // chance, or the roll ("1d6", "2d4+1").
      const roll =
        typeof e.toRoll === 'string'
          ? e.toRoll
          : diceToString(e.toRoll as LegacyDie[] | undefined);
      const shown =
        typeof e.displayText === 'string'
          ? e.displayText
          : e.successThresh != null
            ? `${e.successThresh} percent`
            : roll;
      return e.rollable === true
        ? [{ kind: 'dice', roll, children: [text(shown)] }]
        : [text(shown)];
    }
    case 'link': {
      // An http(s) link, or a reference to a site page (Renderer's
      // _renderLink_getHref), which `href` places like any other.
      const href = e.href as LinkHref | undefined;
      const words = typeof e.text === 'string' ? e.text : e.entry;
      const children = typeof words === 'string' ? parseInline(words) : [];
      if (href?.type === 'external' && /^https?:\/\//.test(href.url ?? ''))
        return [{ kind: 'link', href: href.url!, children }];
      if (href?.type === 'internal' && href.path)
        return [
          {
            kind: 'ref',
            tag: PAGE_TAG,
            name: inlineText(children),
            parts: [href.path, linkHash(href)],
            children,
          },
        ];
      return children;
    }
    case 'attack': {
      // Renderer._renderAttack: the type in italics, the attack text, then
      // "Hit:" and the hit text, each part run together.
      const run = (list: unknown) =>
        (Array.isArray(list) ? (list as Entry[]) : []).flatMap(
          (x) => inlineOf(x) ?? [],
        );
      const kind = String(e.attackType ?? '').trim();
      return [
        { kind: 'em', children: [text(`${ATTACK_TYPES[kind] ?? kind}:`)] },
        text(' '),
        ...run(e.attackEntries),
        text(' '),
        { kind: 'em', children: [text('Hit:')] },
        text(' '),
        ...run(e.hitEntries),
      ];
    }
    default:
      return null;
  }
}

interface LinkHref {
  type?: string;
  url?: string;
  path?: string;
  hash?: string;
  hashPreEncoded?: boolean;
  subhashes?: {
    key: string;
    value?: string;
    values?: string[];
    preEncoded?: boolean;
  }[];
}

/** upstream's UrlUtil.encodeForHash (String#toUrlified). */
const hashPart = (s: unknown) =>
  encodeURIComponent(String(s).toLowerCase()).toLowerCase();

/** An internal link's hash, encoded as upstream's _renderLink_getHref:
 * "pointbuy", plus ",key:value" for each subhash. */
function linkHash(h: LinkHref): string {
  let out = h.hash == null ? '' : h.hashPreEncoded ? h.hash : hashPart(h.hash);
  for (const sub of h.subhashes ?? []) {
    out += `,${sub.preEncoded ? sub.key : hashPart(sub.key)}:`;
    if (sub.value != null)
      out += sub.preEncoded ? sub.value : hashPart(sub.value);
    else out += (sub.values ?? []).map(hashPart).join('~');
  }
  return out;
}

const mediaHref = (h: unknown): MediaHref | undefined => {
  const o = h as { type?: string; path?: string; url?: string } | undefined;
  if (o?.type === 'internal' && typeof o.path === 'string')
    return { type: 'internal', path: o.path };
  if (o?.type === 'external' && typeof o.url === 'string')
    return { type: 'external', url: o.url };
  return undefined;
};

/** An `image` entry. Upstream prints its title and credit under it,
 * except in comic styling (a speaker's portrait), where it prints none. */
function image(node: EntryObject): ImageBlock {
  const comic = /^comic-speaker-/.test(String(node.style ?? ''));
  const words = (v: unknown) =>
    !comic && typeof v === 'string' && v ? parseInline(v) : undefined;
  const title = words(node.title);
  const credit = words(node.credit);
  const altSource = node.altText || node.title;
  const alt =
    typeof altSource === 'string'
      ? inlineText(parseInline(altSource))
      : undefined;
  const thumbnail = mediaHref(node.hrefThumbnail);
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
  const width = num(node.width);
  const height = num(node.height);
  return {
    kind: 'image',
    href: mediaHref(node.href) ?? { type: 'internal', path: '' },
    ...(thumbnail ? { thumbnail } : {}),
    ...(title ? { title } : {}),
    ...(credit ? { credit } : {}),
    ...(alt ? { alt } : {}),
    ...(width != null ? { width } : {}),
    ...(height != null ? { height } : {}),
    ...(typeof node.imageType === 'string'
      ? { imageType: node.imageType }
      : {}),
    ...(typeof node.style === 'string' ? { style: node.style } : {}),
  };
}

interface LegacyDie {
  number?: number;
  faces: number;
  mod?: number;
  neg?: boolean;
}

/** Renderer.legacyDiceToString: [{number: 1, faces: 6}] → "1d6". */
function diceToString(list: LegacyDie[] | undefined): string {
  let out = '';
  for (const r of list ?? [])
    out += `${r.neg ? '-' : out === '' ? '' : '+'}${r.number || 1}d${r.faces}${r.mod ? (r.mod > 0 ? `+${r.mod}` : r.mod) : ''}`;
  return out;
}

const nameOf = (e: Entry) =>
  e && typeof e === 'object' && !Array.isArray(e) ? e.name : undefined;

const ABILITIES: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** "Wisdom modifier", or "Strength or Dexterity modifier (your choice)", as
 * upstream's Parser.attrChooseToFull. */
function abilitiesText(attributes: unknown): string {
  const list = Array.isArray(attributes) ? attributes.map(String) : [];
  // Anything else, "spellcasting" included, prints as written.
  const full = (a: string) => ABILITIES[a] ?? a;
  if (list.length === 1)
    return `${full(list[0])}${list[0] === 'spellcasting' ? ' ability' : ''} modifier`;
  return `${list.map(full).join(' or ')} modifier (your choice)`;
}

// Upstream adds a period unless the name already ends in one of these.
const TITLE_TERMINATORS = new Set(['.', ',', '!', '?', ';', ':', '"']);

/** "Name." for a title that runs into its text. */
function inlineTitle(name: string): Inline[] {
  const trimmed = name.trim();
  // Upstream looks at the name as written: "Name. " still gets a period.
  const period = TITLE_TERMINATORS.has(name.at(-1) ?? '') ? '' : '.';
  return [...parseInline(trimmed), ...(period ? [text(period)] : [])];
}

/** The "XPHB p190" an entry shows when it cites its own source or page, by
 * the abbreviation the site prints ("PHB'14" for PHB). */
function citeOf(node: EntryObject): CiteNode | undefined {
  const { source, page } = node as { source?: string; page?: unknown };
  const showPage =
    page != null && (typeof page !== 'number' || page > 0) && page !== '';
  if (!source && !showPage) return undefined;
  return {
    kind: 'cite',
    ...(source ? { source: sourceAbv(source) } : {}),
    ...(showPage ? { page: String(page) } : {}),
  };
}

const ITEM_TYPES = new Set(['item', 'itemSub', 'itemSpell']);

function listItem(item: Entry, depth = 0, ctx: EntryContext = {}): ListItem[] {
  if (typeof item === 'string' || typeof item === 'number')
    return [{ children: [paragraph(parseInline(String(item)))] }];
  if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
  const obj = item as EntryObject & { entry?: Entry; nameDot?: boolean };
  // Anything else in a list (another list, a table, plain entries) is a
  // block of its own; an untitled `entries` keeps its parts.
  if (obj.type && !ITEM_TYPES.has(obj.type))
    return [{ children: parseEntries(obj, depth, ctx) }];
  const children =
    obj.entry !== undefined
      ? parseEntries(obj.entry, depth, ctx)
      : parseEntries(obj.entries as Entry[] | undefined, depth, ctx);
  if (!obj.name) return [{ children }];
  // An itemSpell's name is plain and runs straight into its text.
  if (obj.type === 'itemSpell') {
    const [first, ...rest] = children;
    const name = [...parseInline(obj.name), text(' ')];
    return [
      {
        children:
          first?.kind === 'paragraph'
            ? [paragraph([...name, ...first.children]), ...rest]
            : [paragraph(name), ...children],
      },
    ];
  }
  const name =
    obj.nameDot === false ? parseInline(obj.name) : inlineTitle(obj.name);
  return [{ name, children }];
}

interface CellRoll {
  entry?: string;
  exact?: number;
  min?: number;
  max?: number;
  displayMin?: number;
  displayMax?: number;
  pad?: boolean;
}

/** A roll-table cell's number or range: "1", "2-6", or padded "01-04". */
function rollText(roll: CellRoll): string {
  const num = (n: number | undefined) =>
    roll.pad ? String(n).padStart(2, '0') : String(n);
  if (roll.exact != null) return num(roll.exact);
  return `${num(roll.displayMin ?? roll.min)}-${num(roll.displayMax ?? roll.max)}`;
}

/** Upstream's column classes, as an alignment. Widths are dropped. */
function alignOf(style: string | undefined): TableColumn['align'] {
  if (!style) return undefined;
  if (/\btext-center\b/.test(style)) return 'center';
  if (/\btext-right\b/.test(style)) return 'end';
  if (/\btext-left\b/.test(style)) return 'start';
  return undefined;
}

type HeaderCell =
  string | { type: 'cellHeader'; entry?: unknown; width?: number };

const headerWidth = (row: HeaderCell[]) =>
  row.reduce(
    (n, c) =>
      n +
      (typeof c === 'object' && c?.type === 'cellHeader' ? c.width || 1 : 1),
    0,
  );

/** Renderer.table.getHeaderRowMetas: `colLabels` as one row, or
 * `colLabelRows` padded to the widest. */
function headerRows(node: EntryObject): HeaderCell[][] | null {
  const labels = (node.colLabels || node.colHeaders) as
    HeaderCell[] | undefined;
  if (Array.isArray(labels) && labels.length) return [labels];
  const rows = node.colLabelRows as HeaderCell[][] | undefined;
  if (!Array.isArray(rows) || !rows.length) return null;
  const max = Math.max(...rows.map(headerWidth));
  return rows.map((r) => [
    ...r,
    ...Array<HeaderCell>(max - headerWidth(r)).fill(''),
  ]);
}

const headerText = (c: HeaderCell) =>
  typeof c === 'object' && c?.type === 'cellHeader'
    ? String(c.entry ?? '')
    : String(c ?? '');

function table(node: EntryObject, depth: number, ctx: EntryContext): Block[] {
  const header = headerRows(node);
  // The bottom header row labels the columns; the one above it, if any,
  // titles groups of them, and any above that title wider groups.
  const labels = header?.at(-1);
  const above = header && header.length > 1 ? header.at(-2)! : null;
  const groupRow = (row: HeaderCell[]): TableGroup[] =>
    row.map((c) => ({
      label: parseInline(headerText(c)),
      span:
        typeof c === 'object' && c?.type === 'cellHeader' ? c.width || 1 : 1,
    }));
  const outerGroups =
    header && header.length > 2 ? header.slice(0, -2).map(groupRow) : null;
  const styles = (node.colStyles as string[] | undefined) ?? [];
  const columns: TableColumn[] = (labels ?? []).map((l, i) => {
    const align = alignOf(styles[i]);
    return { label: parseInline(headerText(l)), ...(align ? { align } : {}) };
  });
  const groups: TableGroup[] | undefined = above ? groupRow(above) : undefined;
  // Columns with no label still carry their alignment.
  for (let i = columns.length; i < styles.length; i++) {
    const align = alignOf(styles[i]);
    columns.push({ label: [], ...(align ? { align } : {}) });
  }
  const rawRows = (
    Array.isArray(node.rows) ? (node.rows as unknown[]) : []
  ).map((r) => {
    const row =
      r && typeof r === 'object' && !Array.isArray(r)
        ? (r as { row?: unknown }).row
        : r;
    return Array.isArray(row) ? row : [];
  });
  const rollFirst = isRollTable(labels?.map(headerText), rawRows);
  const rows = rawRows.map((row) =>
    // Cells sit one level down, as upstream (capped at 2).
    row.map((c, i) =>
      cell(rollFirst && i === 0 ? rollCell(c) : c, Math.min(depth + 1, 2), ctx),
    ),
  );
  // Footnotes sit one level down, as cells; intro and outro at the
  // table's own depth (upstream's _renderTable).
  const footnotes = Array.isArray(node.footnotes)
    ? (node.footnotes as Entry[]).flatMap((f) =>
        parseEntries(f, Math.min(depth + 1, 2), ctx),
      )
    : [];
  const around = (key: 'intro' | 'outro') =>
    Array.isArray(node[key])
      ? (node[key] as Entry[]).flatMap((e) => parseEntries(e, depth, ctx))
      : [];
  return [
    ...around('intro'),
    {
      kind: 'table',
      ...(node.caption ? { caption: parseInline(String(node.caption)) } : {}),
      ...(outerGroups ? { outerGroups } : {}),
      ...(groups ? { groups } : {}),
      columns,
      rows,
      ...(footnotes.length ? { footnotes } : {}),
    },
    ...around('outro'),
  ];
}

// A dice expression such as "d20", "1d6", "2d4 + 1" or "d100 + Level".
const DICE_LABEL = /^\d*d\d+(\s*[-+×x*/]\s*(\d*d\d+|\d+|[a-z ]+))*$/i;
// The first-column values upstream treats as rolls ("4", "01–04").
const ROLLABLE = /^\d+([-\u2012-\u2014\u2212]\d+)?/;

/** Upstream reads the first column as rolls when its label is a dice
 * expression and every row starts with a number or range
 * (Renderer.table.getAutoConvertedRollMode). */
function isRollTable(labels: unknown[] | undefined, rows: unknown[][]) {
  if (!Array.isArray(labels) || labels.length < 2) return false;
  const first = labels[0];
  if (typeof first !== 'string') return false;
  // RollerUtil.getColRollType: a `{@dice …}` label is read by its
  // expression, each `;` part on its own, a trailing `#$prompt$#` variable
  // dropped.
  const dice = /^{@dice ([^}|]+)([^}]+)?}$/.exec(first.trim());
  const parts = dice
    ? dice[1]
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean)
    : [inlineText(parseInline(first.trim())).trim()];
  if (
    !parts.every((p) =>
      DICE_LABEL.test(p.replace(/^(.*?\d)(\s*[-+/*^×÷]\s*)(#\$.*?\$#)$/, '$1')),
    )
  )
    return false;
  return rows.every(([c]) => {
    if (c && typeof c === 'object' && (c as { roll?: unknown }).roll)
      return true;
    if (typeof c === 'number') return Number.isInteger(c);
    return typeof c === 'string' && ROLLABLE.test(c);
  });
}

/** A first-column value as upstream's Renderer.getRollableRow shows it:
 * "01–04" becomes "01-04"; anything it can't read is left as it is. */
function rollCell(c: unknown): unknown {
  if (typeof c !== 'string' && typeof c !== 'number') return c;
  const m = /^(\d+)(?:[-\u2013-\u2014\u2212](\d+))?$/.exec(String(c).trim());
  if (!m) return c;
  const pad = m[1][0] === '0' || m[2]?.[0] === '0';
  const roll = m[2]
    ? { min: Number(m[1]), max: Number(m[2]), pad }
    : { exact: Number(m[1]), pad };
  return { type: 'cell', roll };
}

function cell(c: unknown, depth: number, ctx: EntryContext): Block[] {
  if (typeof c === 'string') return [paragraph(parseInline(c))];
  if (typeof c === 'number') return [paragraph([text(String(c))])];
  if (!c || typeof c !== 'object') return [];
  const obj = c as Record<string, unknown>;
  if (obj.type !== 'cell') return parseEntries(c as Entry, depth, ctx);
  const roll = obj.roll as CellRoll | undefined;
  if (roll)
    return [
      paragraph([
        {
          kind: 'strong',
          children: parseInline(
            String(obj.entry ?? roll.entry ?? rollText(roll)),
          ),
        },
      ]),
    ];
  return obj.entry !== undefined
    ? parseEntries(obj.entry as Entry, depth, ctx)
    : [];
}

/** As upstream: curly marks around the whole quote, lines in italics. */
function quote(node: EntryObject, ctx: EntryContext): Block {
  const lines = Array.isArray(node.entries) ? node.entries : [];
  const marks = !node.skipMarks;
  const children = lines.flatMap((e, i): Block[] => {
    // A list or other block keeps the marks around it, each on a line of
    // its own (upstream prints them in the line's paragraph either side).
    if (typeof e !== 'string')
      return [
        ...(marks && i === 0 ? [paragraph([text('“')])] : []),
        ...parseEntries(e, 0, ctx),
        ...(marks && i === lines.length - 1 ? [paragraph([text('”')])] : []),
      ];
    const words = parseInline(e);
    return [
      paragraph([
        ...(marks && i === 0 ? [text('“')] : []),
        ...(node.skipItalics
          ? words
          : [{ kind: 'em' as const, children: words }]),
        ...(marks && i === lines.length - 1 ? [text('”')] : []),
      ]),
    ];
  });
  const by = (Array.isArray(node.by) ? node.by : node.by ? [node.by] : []).map(
    (b) => parseInline(String(b)),
  );
  return {
    kind: 'quote',
    children,
    by,
    ...(node.from ? { from: parseInline(String(node.from)) } : {}),
  };
}

// --- spellcasting ---------------------------------------------------------------

// The uses keys upstream reads: "1" to "99", and "1e" to "99e" for "each".
const USES = /^([1-9]\d?)(e?)$/;

/** Upstream's sort of uses keys (SortUtil.ascSortSpellRechargeKeys), most first. */
const byUsesDesc = ([a]: [string, unknown], [b]: [string, unknown]) =>
  parseInt(b, 10) - parseInt(a, 10) || (a === b ? 0 : a < b ? 1 : -1);

type SpellRef = string | { entry?: string; hidden?: boolean };
const spellList = (list: unknown) =>
  (Array.isArray(list) ? (list as SpellRef[]) : [])
    .filter((s) => !(typeof s === 'object' && s.hidden))
    .map((s) => (typeof s === 'object' ? (s.entry ?? s) : s))
    .join(', ');

const PER: [prop: string, text: (n: number) => string, skipPrefix?: true][] = [
  ['recharge', (n) => `{@recharge ${n}|m}`, true],
  ['legendary', (n) => ` legendary action${n === 1 ? '' : 's'}`],
  ['charges', (n) => ` charge${n === 1 ? '' : 's'}`],
  ['rest', () => '/rest'],
  ['restLong', () => '/long rest'],
  ['daily', () => '/day'],
  ['weekly', () => '/week'],
  ['monthly', () => '/month'],
  ['yearly', () => '/year'],
];

const ordinalLevel = (n: number) => {
  if (n === 0) return 'Cantrip';
  const j = n % 10;
  const k = n % 100;
  const sfx =
    j === 1 && k !== 11
      ? 'st'
      : j === 2 && k !== 12
        ? 'nd'
        : j === 3 && k !== 13
          ? 'rd'
          : 'th';
  return `${n}${sfx}`;
};

/** A `spellcasting` entry as the plain entries upstream draws it with
 * (Renderer._renderSpellcasting_getEntries): the named part with its
 * header, a hanging list of uses ("At will:", "3/day each:") and one of
 * levels ("1st level (4 slots):"), then the footer. */
export function spellcastingEntries(node: EntryObject): Entry[] {
  const hidden = new Set((node.hidden as string[] | undefined) ?? []);
  const head: EntryObject = {
    type: 'entries',
    name: node.name,
    entries: Array.isArray(node.headerEntries)
      ? structuredClone(node.headerEntries as Entry[])
      : [],
  };
  const parts = head.entries as Entry[];
  const item = (name: string, entry: string) => ({
    type: 'itemSpell',
    name,
    entry,
  });
  const list = (items: EntryObject[]): EntryObject => ({
    type: 'list',
    style: 'list-hang-notitle',
    items,
  });

  const uses: EntryObject[] = [];
  if (node.constant && !hidden.has('constant'))
    uses.push(item('Constant:', spellList(node.constant)));
  if (node.will && !hidden.has('will'))
    uses.push(item('At will:', spellList(node.will)));
  for (const [prop, text, skipPrefix] of PER) {
    const per = node[prop] as Record<string, unknown> | undefined;
    if (!per || hidden.has(prop)) continue;
    for (const [k, v] of Object.entries(per)
      .filter(([k]) => USES.test(k))
      .sort(byUsesDesc)) {
      const each = k.endsWith('e');
      const n = Number(each ? k.slice(0, -1) : k);
      const name = `${skipPrefix ? '' : each ? n : k}${text(n)}${each ? ' each' : ''}:`;
      uses.push(item(name, spellList(v)));
    }
  }
  if (node.ritual && !hidden.has('ritual'))
    uses.push(item('Rituals:', spellList(node.ritual)));
  const shown = uses.filter((u) => u.entry !== '');
  if (shown.length) parts.push(list(shown));

  const spells = node.spells as
    | Record<string, { spells?: unknown; slots?: number; lower?: number }>
    | undefined;
  if (spells && !hidden.has('spells')) {
    const levels: EntryObject[] = [];
    for (const lvl of Object.keys(spells)
      .map(Number)
      .sort((a, b) => a - b)) {
      const s = spells[lvl];
      if (!s) continue;
      let label = `${ordinalLevel(lvl)}${lvl === 0 ? 's' : ' level'}`;
      const slots = s.slots;
      let atWill = ' (at will)';
      if (slots != null && slots >= 0)
        atWill = slots > 0 ? ` (${slots} slot${slots > 1 ? 's' : ''})` : '';
      if (s.lower && s.lower !== lvl) {
        label = `${ordinalLevel(s.lower)}-${label}`;
        if (slots != null && slots >= 0)
          atWill =
            slots > 0
              ? ` (${slots} ${ordinalLevel(lvl)}-level slot${slots > 1 ? 's' : ''})`
              : '';
      }
      levels.push(item(`${label}${atWill}:`, spellList(s.spells) || '\u2014'));
    }
    parts.push(list(levels));
  }

  const out: Entry[] = [head];
  if (node.footerEntries)
    out.push({ type: 'entries', entries: node.footerEntries as Entry[] });
  return out;
}
