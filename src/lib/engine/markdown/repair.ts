// Generated copy of 5e-markdown src/repair.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * repair.ts — the repairs run together, in the order they need.
 *
 * Two profiles:
 * - "notes" (the notes app): fixes that make the book read right and keep
 *   its wording: bullets, map numbers, side-by-side tables, labels marker
 *   bolded wrongly, drop caps.
 * - "convert" (the homebrew manager): everything in "notes", plus the layout
 *   fixes a parser needs (entries on their own lines, American label
 *   spellings, split roll tables joined).
 *
 * `repairWithPdf` adds the fixes that need the PDF: cut-off table cells and
 * headings from bookmarks.
 *
 * Either profile restores heading levels (`relevelHeadings`) when the caller
 * passes the evidence for them in `headingLevels`: the PDF's words (and
 * bookmarks), or marker's `_meta.json` levels. The manager's converter does;
 * without it the output is as before.
 */
import { RepairLog } from './log.ts';
import {
  dotBullets,
  detectGlyphBullets,
  glyphBullets,
  joinSplitListItems,
} from './repairs/bullets.ts';
import {
  americanLabels,
  dropCaps,
  footnoteMarks,
  joinCutItalics,
  joinSplitDashes,
  joinSplitItalics,
  spellLabelLines,
  splitBoldLabels,
  statblockFieldHeadings,
} from './repairs/labels.ts';
import { stripMapNumbers } from './repairs/maps.ts';
import { headingTails } from './repairs/tails.ts';
import { statblockLayout } from './repairs/statblocks.ts';
import {
  collapseStaggeredTables,
  joinBreakHyphens,
  joinSplitRollTables,
  recoverTruncatedCells,
} from './repairs/tables.ts';
import { relevelHeadings, type HeadingLevelInput } from './repairs/levels.ts';
import { anchorBookmarks, insertMissingHeadings } from './headings.ts';
import { pagesFromMarkers } from './pages.ts';
import type { Bookmark } from './pdf/types.ts';

export type RepairProfile = 'notes' | 'convert';

export interface RepairOptions {
  profile?: RepairProfile;
  /** Dingbat letters used as bullets; detected from the text when not given. */
  glyphs?: string[];
  /**
   * Restore heading levels from the PDF's words and bookmarks, or marker's
   * `_meta.json` levels (`relevelHeadings`); left out, levels stay as written.
   */
  headingLevels?: HeadingLevelInput;
  log?: RepairLog;
}

export function repairMarkdown(
  md: string,
  opts: RepairOptions = {},
): { markdown: string; log: RepairLog } {
  const log = opts.log ?? new RepairLog();
  const convert = opts.profile === 'convert';
  let t = md.replace(/\r\n/g, '\n');
  for (const g of opts.glyphs ?? detectGlyphBullets(t))
    t = glyphBullets(t, g, log);
  t = dotBullets(t, log);
  t = joinSplitListItems(t, log);
  t = stripMapNumbers(t, log);
  t = joinBreakHyphens(t, log);
  t = headingTails(t, log);
  t = collapseStaggeredTables(t, log);
  t = statblockFieldHeadings(t, log);
  t = splitBoldLabels(t, log);
  t = dropCaps(t, log);
  t = joinSplitItalics(t, log);
  t = joinCutItalics(t, log);
  t = footnoteMarks(t, log);
  t = joinSplitDashes(t, log);
  if (convert) {
    t = americanLabels(t, log);
    t = spellLabelLines(t, log);
    t = statblockLayout(t, log);
    t = joinSplitRollTables(t, log);
  }
  if (opts.headingLevels) t = relevelHeadings(t, opts.headingLevels, log);
  return { markdown: t, log };
}

export interface PdfRepairInput {
  /** Text of each page (index 0 is page 1). */
  pageTexts: string[];
  bookmarks: Bookmark[];
  /** Heading level for a bookmark level (see insertMissingHeadings). */
  level?: (bookmarkLevel: number) => number;
  log?: RepairLog;
}

/** Fixes that need the PDF: truncated table cells, then headings from bookmarks. */
export function repairWithPdf(
  md: string,
  pdf: PdfRepairInput,
): { markdown: string; log: RepairLog } {
  const log = pdf.log ?? new RepairLog();
  let t = recoverTruncatedCells(md, pdf.pageTexts.join('\n'), log);
  const lines = t.split('\n');
  const { pages, markers } = pagesFromMarkers(lines);
  const anchored = anchorBookmarks(
    lines,
    pdf.bookmarks,
    markers ? pages : undefined,
  );
  const out = insertMissingHeadings(lines, anchored, {
    pages: markers ? pages : undefined,
    pageTexts: pdf.pageTexts,
    level: pdf.level,
    log,
  });
  t = out.lines.join('\n');
  return { markdown: t, log };
}
