// Generated copy of 5etools-rebuild src/core/entries.ts. Edit it there and re-sync (SYNCED.json says how).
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
  text,
  type Block,
  type CiteNode,
  type Inline,
  type ListItem,
  type SectionBlock,
  type TableColumn,
} from './doc.ts';
import type { Entry, EntryObject } from './types.ts';
import { sourceAbv } from './sources.ts';
import { parseInline } from './tags.ts';

export function parseEntries(
  entry: Entry | null | undefined,
  depth = 0,
): Block[] {
  if (entry === null || entry === undefined) return [];
  if (typeof entry === 'string') return [paragraph(parseInline(entry))];
  if (typeof entry === 'number') return [paragraph([text(String(entry))])];
  if (Array.isArray(entry)) return entry.flatMap((e) => parseEntries(e, depth));

  const node = entry as EntryObject;
  const type = node.type || 'entries';

  switch (type) {
    case 'entries':
    case 'section':
    case 'inset':
    case 'insetReadaloud': {
      const variant =
        type === 'inset'
          ? 'inset'
          : type === 'insetReadaloud'
            ? 'readaloud'
            : 'entries';
      const inline = !!node.name && depth >= 2 && variant === 'entries';
      // Inline-titled parts keep depth 2, as upstream's spell page does.
      const childDepth = inline ? 2 : depth + 1;
      const section: SectionBlock = {
        kind: 'section',
        variant,
        titleStyle: inline ? 'inline' : 'heading',
        children: parseEntries(node.entries as Entry[] | undefined, childDepth),
      };
      if (node.name)
        section.title = inline
          ? inlineTitle(node.name)
          : parseInline(node.name);
      const cite = inline ? undefined : citeOf(node);
      if (cite) section.cite = cite;
      return [section];
    }

    case 'paper': {
      const section: SectionBlock = {
        kind: 'section',
        variant: 'paper',
        titleStyle: 'heading',
        children: parseEntries(node.entries as Entry[] | undefined),
      };
      if (node.name) section.title = parseInline(node.name);
      return [section];
    }

    case 'list':
      return [
        {
          kind: 'list',
          ordered: node.style === 'ordered',
          items: (Array.isArray(node.items) ? node.items : []).flatMap(
            listItem,
          ),
        },
      ];

    case 'table':
      return [table(node)];

    case 'quote':
      return [quote(node)];

    case 'hr':
      return [{ kind: 'rule' }];

    case 'abilityDc':
      return [
        paragraph([
          {
            kind: 'strong',
            children: [...parseInline(node.name), text(' Saving Throw:')],
          },
          text(` DC ${node.dc}`),
        ]),
      ];

    case 'abilityAttackMod': {
      const atk = Number(node.atk) || 0;
      return [
        paragraph([
          {
            kind: 'strong',
            children: [...parseInline(node.name), text(' Attack Modifier:')],
          },
          text(` ${atk >= 0 ? '+' : ''}${atk}`),
        ]),
      ];
    }

    case 'inlineBlock': {
      // Strings run together in one paragraph; anything else is its own block.
      const parts = Array.isArray(node.entries) ? node.entries : [];
      if (parts.every((e) => typeof e === 'string'))
        return [
          paragraph(
            parts.flatMap((e, i) => [
              ...(i ? [text(' ')] : []),
              ...parseInline(e),
            ]),
          ),
        ];
      return parts.flatMap((e) => parseEntries(e));
    }

    default:
      return parseEntries(node.entries as Entry[] | undefined);
  }
}

const paragraph = (children: Inline[]): Block => ({
  kind: 'paragraph',
  children,
});

// Upstream adds a period unless the name already ends in one of these.
const TITLE_TERMINATORS = new Set(['.', ',', '!', '?', ';', ':', '"']);

/** "Name." for a title that runs into its text. */
function inlineTitle(name: string): Inline[] {
  const trimmed = name.trim();
  const period = TITLE_TERMINATORS.has(trimmed.at(-1) ?? '') ? '' : '.';
  return [...parseInline(trimmed), ...(period ? [text(period)] : [])];
}

/** The "FTD p190" an entry shows when it cites its own source or page, by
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

function listItem(item: Entry): ListItem[] {
  if (typeof item === 'string')
    return [{ children: [paragraph(parseInline(item))] }];
  if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
  const obj = item as EntryObject & { entry?: Entry };
  const children =
    obj.entry !== undefined
      ? parseEntries(obj.entry)
      : parseEntries(obj.entries as Entry[] | undefined);
  return [
    {
      ...(obj.name ? { name: [...parseInline(obj.name), text('.')] } : {}),
      children,
    },
  ];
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

function table(node: EntryObject): Block {
  const labels = (node.colLabels || node.colHeaders) as unknown[] | undefined;
  const styles = (node.colStyles as string[] | undefined) ?? [];
  const columns: TableColumn[] = (Array.isArray(labels) ? labels : []).map(
    (l, i) => {
      const align = alignOf(styles[i]);
      return { label: parseInline(String(l)), ...(align ? { align } : {}) };
    },
  );
  // Columns with no label still carry their alignment.
  for (let i = columns.length; i < styles.length; i++) {
    const align = alignOf(styles[i]);
    columns.push({ label: [], ...(align ? { align } : {}) });
  }
  const rows = (Array.isArray(node.rows) ? (node.rows as unknown[]) : []).map(
    (row) => (Array.isArray(row) ? row.map(cell) : []),
  );
  return {
    kind: 'table',
    ...(node.caption ? { caption: parseInline(String(node.caption)) } : {}),
    columns,
    rows,
  };
}

function cell(c: unknown): Block[] {
  if (typeof c === 'string') return [paragraph(parseInline(c))];
  if (!c || typeof c !== 'object') return [];
  const obj = c as Record<string, unknown>;
  if (obj.type !== 'cell') return parseEntries(c as Entry);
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
  return obj.entry !== undefined ? parseEntries(obj.entry as Entry) : [];
}

/** As upstream: curly marks around the whole quote, lines in italics. */
function quote(node: EntryObject): Block {
  const lines = Array.isArray(node.entries) ? node.entries : [];
  const marks = !node.skipMarks;
  const children = lines.flatMap((e, i): Block[] => {
    if (typeof e !== 'string') return parseEntries(e);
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
