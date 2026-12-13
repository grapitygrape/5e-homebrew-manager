// Generated copy, edits will be replaced.
/**
 * src/deity/view.ts — a deity as plain display data.
 *
 * Every output builds from a DeityView. Upstream's page
 * (js/render-deities.js) shows the name with its title ("Bane, God of
 * Tyranny"), the attribute lines sorted by label
 * (Renderer.deity.getDeityRenderableEntriesMeta), the symbol image, the
 * entries (after a note when it extends another deity), the source, then
 * each older printing's body under a note naming where it was printed.
 * scripts/deity-parity.ts checks it.
 */
import { alignmentAbvToFull } from '../core/alignment.ts';
import { toTitleCase } from '../core/case.ts';
import {
  isDisplayPage,
  sourceNotes,
  type FooterProps,
} from '../core/footer.ts';
import { ascSortLower } from '../core/sort.ts';
import { sourceAbv } from '../core/sources.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedDeity } from './resolve.ts';

export type DeityStyle = 'classic' | 'one';

/** A deity record: the loose shape both upstream's loaded records and our
 * ResolvedDeity fit. */
export interface DeityData {
  name: string;
  source: string;
  page?: number;
  pantheon?: string;
  title?: string;
  alignment?: string[];
  category?: string | string[];
  domains?: string[];
  altNames?: string[];
  customProperties?: Record<string, string>;
  symbolImg?: Entry;
  /** "Name|Pantheon|Source" of the deity this one adds to. */
  customExtensionOf?: string;
  entries?: Entry[];
  previousVersions?: DeityData[];
  [k: string]: unknown;
}

/** What one printing shows: the attribute lines, the symbol, the text. */
export interface DeityBody {
  /** "{@b Alignment:} Lawful Evil", sorted by label. */
  attributes: string[];
  /** The symbol's `image` entry, styled "deity-symbol" unless it says. */
  symbolImg?: Entry;
  /** The text, after the "custom extension" note when there is one. */
  entries: Entry[];
  /** The text alone, without that note (the compact view's). */
  ownEntries: Entry[];
}

export interface DeityPrinting extends DeityBody {
  source: string;
  page?: number;
  /** "This deity is a reprint. The version below was printed in an older
   * publication (…)." (the first sentence on the first only). */
  note: string;
}

export interface DeityView extends DeityBody {
  name: string;
  /** ", " and the title, title-cased: "God of Tyranny"; "" when none. */
  title: string;
  source: string;
  page?: number;
  pantheon?: string;
  style: DeityStyle;
  /** Older printings, newest first. */
  previousVersions: DeityPrinting[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

export interface DeityViewOptions {
  style: DeityStyle;
  /** Names a source in the older-printing note (Parser.sourceJsonToFull).
   * Default: the id. */
  sourceFull?: (source: string) => string;
}

type Translator = [label: string, show: (v: never) => string];
/** Renderer.deity._BASE_PART_TRANSLATORS, in its order. */
const PARTS: Record<string, Translator> = {
  alignment: [
    'Alignment',
    (v: string[]) => toTitleCase(v.map((a) => alignmentAbvToFull(a)).join(' ')),
  ],
  pantheon: ['Pantheon', String],
  category: [
    'Category',
    (v: string | string[]) => (typeof v === 'string' ? v : v.join(', ')),
  ],
  domains: ['Domains', (v: string[]) => v.join(', ')],
  province: ['Province', String],
  dogma: ['Dogma', String],
  altNames: ['Alternate Names', (v: string[]) => v.join(', ')],
  plane: ['Home Plane', String],
  worshipers: ['Typical Worshipers', String],
  symbol: ['Symbol', String],
  favoredWeapons: ['Favored Weapons', String],
};

/** Renderer.deity.getDeityRenderableEntriesMeta's attribute lines. */
export function deityAttributes(d: DeityData): string[] {
  const lines = [
    ...Object.entries(PARTS)
      .filter(([prop]) => d[prop] != null)
      .map(([prop, [name, show]]) => ({
        name,
        entry: `{@b ${name}:} ${show(d[prop] as never)}`,
      })),
    ...Object.entries(d.customProperties ?? {}).map(([name, val]) => ({
      name,
      entry: `{@b ${name}:} ${val}`,
    })),
  ];
  return lines.sort((a, b) => ascSortLower(a.name, b.name)).map((l) => l.entry);
}

/** RenderDeities._getDeityBody's parts for one printing. */
function deityBody(d: DeityData): DeityBody {
  const ext = d.customExtensionOf
    ? [
        `{@note This deity is a custom extension of {@deity ${d.customExtensionOf}} with additional information from {@i ${sourceAbv(d.source)}}.}`,
      ]
    : [];
  const img = d.symbolImg as Record<string, unknown> | undefined;
  return {
    attributes: deityAttributes(d),
    ...(img
      ? { symbolImg: { ...img, style: img.style || 'deity-symbol' } as Entry }
      : {}),
    entries: d.entries ? [...ext, ...d.entries] : [],
    ownEntries: d.entries ?? [],
  };
}

/** `ent`: one record from `resolveDeities` / `resolveBrewDeities` (or
 * upstream's loaded record). */
export function toDeityView(
  ent: ResolvedDeity | DeityData,
  { style, sourceFull = (s) => s }: DeityViewOptions,
): DeityView {
  const d = ent as DeityData;
  return {
    name: d.name,
    title: d.title ? toTitleCase(d.title) : '',
    source: d.source,
    page: d.page,
    pantheon: d.pantheon,
    style,
    ...deityBody(d),
    previousVersions: (d.previousVersions ?? []).map((p, i) => ({
      source: p.source,
      page: p.page,
      note: `${i === 0 ? 'This deity is a reprint. ' : ''}The version below was printed in an older publication (${sourceFull(p.source)}${isDisplayPage(p.page) ? `, page ${p.page}` : ''}).`,
      ...deityBody(p),
    })),
    sourceNotes: sourceNotes(d as FooterProps, { tag: 'deity' }),
  };
}
