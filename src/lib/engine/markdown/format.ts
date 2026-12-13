// Generated copy of 5e-markdown src/format.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * format.ts — the markdown format both apps agree on.
 *
 * The Notetaker writes a book as markdown for notes; the homebrew manager reads
 * the same file (or makes its own from the PDF) to convert it. Either way the
 * file follows these rules, so the converter never needs to know which app
 * made it:
 *
 * - Headings are ATX (`#` … `######`). A chapter is `#`, its sections `##`,
 *   locations and sub-sections `###`. Bookmark headings use the same levels.
 * - Page breaks keep marker's span, `<span id="page-N-M"></span>` (N is the
 *   0-based PDF page), at the start of the first block on the page. Use
 *   `pageMarker()` to write one and `pagesFromMarkers()` to read them.
 * - Stat block fields and spell labels are bold with the colon inside where
 *   the book has one: `**Armor Class** 15`, `**Casting Time:** 1 action`.
 * - Lists are `- ` items, one per line. Tables are pipe tables with a
 *   separator row.
 * - Images keep marker's names (`_page_N_Picture_M.jpeg`).
 *
 * Next to `Book.md` an app may write `Book.md.json`, the sidecar: what the
 * markdown can't hold. A converter reads it when present and falls back to the
 * PDF (or asks for it) when not.
 */
import type { RepairEntry } from './log.ts';
import type { Bookmark } from './pdf/types.ts';

export const SIDECAR_VERSION = 1;

export interface Sidecar {
  version: typeof SIDECAR_VERSION;
  /** The app and version that wrote the markdown: "dmm-notetaker 0.3.0". */
  writer: string;
  /** The PDF the markdown came from: its file name, page count and size, so a converter can check it has the same file. */
  pdf?: { fileName: string; pageCount: number; bytes?: number };
  /** The PDF's bookmarks (pages 1-based). */
  bookmarks?: Bookmark[];
  /** Printed page = PDF page + pageOffset, when the writer knows it. */
  pageOffset?: number;
  /** What the repairs changed, for the conversion report. */
  repairs?: RepairEntry[];
}

/** The sidecar's path for a markdown file. */
export const sidecarPath = (mdPath: string): string => `${mdPath}.json`;

/** Parse a sidecar, or null when it isn't one this version understands. */
export function parseSidecar(text: string): Sidecar | null {
  try {
    const s = JSON.parse(text) as Partial<Sidecar>;
    return s && s.version === SIDECAR_VERSION && typeof s.writer === 'string'
      ? (s as Sidecar)
      : null;
  } catch {
    return null;
  }
}

export function makeSidecar(
  writer: string,
  parts: Omit<Sidecar, 'version' | 'writer'> = {},
): Sidecar {
  return { version: SIDECAR_VERSION, writer, ...parts };
}
