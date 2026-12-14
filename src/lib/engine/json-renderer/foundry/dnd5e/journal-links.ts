// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/journal-links.ts — links between the documents an
 * export writes, in journal pages and roll tables.
 *
 * INTENT
 *   A book's text links to its own chapters and headings (`{@book}`,
 *   `{@adventure}`, `{@area}`), to the file's tables, rules and decks,
 *   and to spells and gear. In Foundry those are `@UUID[…]{text}` links.
 *   This finds each tag's target and swaps it in around the renderer:
 *   the tag becomes a placeholder before the text is printed, and the
 *   link replaces the placeholder after, so the renderer stays the one
 *   place that prints text.
 *
 * WHAT LINKS WHERE
 *   - `{@book}`, `{@adventure}`, `{@area}` to the file's own books: the
 *     page, and the heading's anchor when the target is a heading
 *     (journal-layout.ts).
 *   - `{@table}`, `{@deck}`, `{@variantrule}`, `{@condition}`,
 *     `{@disease}`, `{@status}` to the file's own records, in the export's
 *     compendia (`ctx.packs`, else `world.unlinked`, noted). Conditions
 *     the file doesn't define stay dnd5e's `&Reference`.
 *   - `{@spell}` and `{@item}` to the world's compendia
 *     (`world.compendium`), when they have it. Anything else stays text.
 *
 * REUSE NOTES
 *   - Pure. Ids come from here (`tableId`, `rulePageId`, …), so a writer
 *     and a link to its documents agree.
 */
import { renderEntry } from '../../api/index.ts';
import { resolveBooks, type BookFile } from '../../adventurebook/resolve.ts';
import { LINK_TAGS, splitLinkTag } from '../../core/tag-registry.ts';
import { untag } from '../read/text.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import {
  landingOf,
  planBook,
  type BookPlan,
  type Landing,
} from './journal-layout.ts';
import { findGear, findInCompendium } from './links.ts';
import type { FoundryExportContext } from './types.ts';

type Obj = Record<string, unknown>;

const lower = (s: unknown) => String(s ?? '').toLowerCase();

/** A roll table's id, from its source and name. */
export const tableId = (source: string, name: string): string =>
  stableId(`table:${lower(source)}:${lower(name)}`);

/** A deck's roll table id. */
export const deckId = (source: string, name: string): string =>
  stableId(`deck:${lower(source)}:${lower(name)}`);

/** The rule journals: one entry for each kind, a page for each record. */
export const RULE_KINDS = [
  'condition',
  'disease',
  'status',
  'variantrule',
] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

/** The brew key the rules compendium is keyed by in `ctx.packs`. */
export const RULES_PACK_KEY = 'variantrule';

export const rulesEntryId = (kind: RuleKind): string =>
  stableId(`rules:${kind}`);

export const rulePageId = (
  kind: RuleKind,
  source: string,
  name: string,
): string => stableId(`${kind}:${lower(source)}:${lower(name)}`);

/** A journal page's UUID. */
export const pageUuid = (pack: string | undefined, at: Landing): string =>
  `${compendiumUuid(pack, at.entryId, 'JournalEntry')}.JournalEntryPage.${at.pageId}${at.anchor ? `#${at.anchor}` : ''}`;

/** The file's books and adventures, planned once. */
const PLANS = new WeakMap<object, BookPlan[]>();
export function filePlans(brew: Obj): BookPlan[] {
  let plans = PLANS.get(brew);
  if (!plans) {
    plans = resolveBooks([brew as BookFile]).map(planBook);
    PLANS.set(brew, plans);
  }
  return plans;
}

export interface FileLinks {
  /** A tag's `@UUID` target and display text, or null for plain text. */
  resolve(tag: string, inner: string): { uuid: string; text: string } | null;
  /** Compendia a link pointed at `world.unlinked` for, by brew key. */
  unlinked: Set<string>;
}

/** Links for a file's own records, its books and the world's compendia. */
export function fileLinks(brew: Obj, ctx: FoundryExportContext): FileLinks {
  const unlinked = new Set<string>();
  const pack = (key: string) => {
    const p = ctx.packs?.[key];
    if (!p) unlinked.add(key);
    return p;
  };
  const has = (prop: string, name: string, source: string) =>
    ctx.hasRecord?.(prop, name, source) ?? false;
  return {
    unlinked,
    resolve(tag, inner) {
      const parts = inner.split('|').map((p) => p.trim());
      if (tag === 'book' || tag === 'adventure') {
        const plan = filePlans(brew).find(
          (b) => b.prop === tag && lower(b.id) === lower(parts[1]),
        );
        if (!plan) return null;
        const chapter = parts[2] ? Number(parts[2]) : undefined;
        const at = landingOf(
          plan,
          Number.isInteger(chapter) ? chapter : undefined,
          parts[3],
          parts[4] ? Number(parts[4]) || 0 : 0,
        );
        return at
          ? { uuid: pageUuid(pack(tag), at), text: untag(parts[0]) }
          : null;
      }
      if (tag === 'area') {
        for (const plan of filePlans(brew)) {
          const at = plan.areas.get(parts[1] ?? '');
          if (!at) continue;
          const flags = parts[2] ?? '';
          const text = flags.includes('x')
            ? untag(parts[0])
            : `${flags.includes('u') ? 'A' : 'a'}rea ${untag(parts[0])}`;
          return { uuid: pageUuid(pack(plan.prop), at), text };
        }
        return null;
      }
      const def = LINK_TAGS[tag];
      if (!def) return null;
      const { name, source, display, effectiveDefault } = splitLinkTag(
        def,
        inner,
      );
      const src = source ?? effectiveDefault ?? '';
      const text = untag(display);
      switch (tag) {
        case 'table':
          return has('table', name, src)
            ? {
                uuid: compendiumUuid(
                  pack('table'),
                  tableId(src, name),
                  'RollTable',
                ),
                text,
              }
            : null;
        case 'deck':
          return has('deck', name, src)
            ? {
                uuid: compendiumUuid(
                  pack('deck'),
                  deckId(src, name),
                  'RollTable',
                ),
                text,
              }
            : null;
        case 'variantrule':
        case 'condition':
        case 'disease':
        case 'status': {
          if (!has(tag, name, src)) return null;
          const at = {
            entryId: rulesEntryId(tag),
            pageId: rulePageId(tag, src, name),
          };
          return { uuid: pageUuid(pack(RULES_PACK_KEY), at), text };
        }
        case 'spell': {
          const hit = findInCompendium(ctx, 'spell', name);
          return hit ? { uuid: hit.uuid, text } : null;
        }
        case 'item': {
          const hit = findGear(ctx, name);
          return hit ? { uuid: hit.uuid, text } : null;
        }
        default:
          return null;
      }
    },
  };
}

// A tag, with at most one level of tags inside it.
const TAG = /\{@(\w+) ((?:[^{}]|\{[^{}]*\})*)\}/g;
// Placeholders: private-use characters the renderer prints as they are.
const TOKEN = /(\d+)/g;

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Entries printed as Foundry HTML, with every tag `links` resolves as an
 * `@UUID` link. */
export function linkedHtml(entries: unknown, links: FileLinks): string {
  const out: string[] = [];
  const swap = (s: string): string =>
    s.replace(TAG, (m, tag: string, inner: string) => {
      const hit = links.resolve(tag, inner);
      // A tag it doesn't link may hold one it does ({@b see {@book …}}).
      if (!hit) return inner.includes('{@') ? `{@${tag} ${swap(inner)}}` : m;
      out.push(`@UUID[${hit.uuid}]{${escape(hit.text)}}`);
      return `${out.length - 1}`;
    });
  const walk = (n: unknown): unknown =>
    typeof n === 'string'
      ? swap(n)
      : Array.isArray(n)
        ? n.map(walk)
        : n && typeof n === 'object'
          ? Object.fromEntries(
              Object.entries(n).map(([k, v]) => [
                k,
                k === 'type' || k === 'id' || k === 'source' ? v : walk(v),
              ]),
            )
          : n;
  const html = renderEntry(walk(entries), 'foundry');
  return html.replace(TOKEN, (_m, i: string) => out[Number(i)] ?? '');
}

/** Notes for links that point at `world.unlinked`. */
export const unlinkedNotes = (links: FileLinks): string[] =>
  [...links.unlinked].map(
    (key) =>
      `links to the export's ${key} compendium point at ${UNLINKED_PACK}: the export wasn't told its id`,
  );
