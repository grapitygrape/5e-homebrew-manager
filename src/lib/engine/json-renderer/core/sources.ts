// Generated copy, edits will be replaced.
/**
 * src/core/sources.ts — facts about a source: its edition, the abbreviation
 * the site prints, its full name, and whether it's one of upstream's
 * non-standard sources.
 *
 * The facts about official sources come from the host's own 5etools site at
 * run time, through `setSourceFacts`; this repo keeps no list of them. The
 * parity scripts set them from the site they load (scripts/lib/upstream.ts);
 * `npm run gen:sources` writes them to src/core/sources.local.json
 * (gitignored) for a host that bundles them. Until a host sets them, every
 * source is treated as homebrew: it prints as its id, and its edition is its
 * file's _meta.edition, absent meaning classic, as upstream's BrewUtil does.
 *
 * Upstream draws the edition line at the 2024 core rules (XPHB): a source
 * released before it is "classic".
 */

export type Edition = 'classic' | 'one';

/** Upstream's facts about its official sources. */
export interface SourceFacts {
  /** Source → release date ("2014-08-19"): Parser.SOURCE_JSON_TO_DATE. */
  dates: Record<string, string>;
  /** Sources SourceUtil.isNonstandardSource flags, which the spell page
   * lists after the rest. */
  nonstandard: string[];
  /** Source → what the site prints for it (Parser.sourceJsonToAbv), where
   * that isn't the id itself. */
  abbreviations: Record<string, string>;
  /** Source → its full name (Parser.sourceJsonToFull), where that isn't the
   * id itself. */
  full: Record<string, string>;
}

let dates = new Map<string, string>();
let editionLine: string | undefined;
let nonstandard = new Set<string>();
let abbreviations: Record<string, string> = {};
let fullNames: Record<string, string> = {};

/** Sets the facts every renderer reads; call once, before rendering. */
export function setSourceFacts(facts: SourceFacts) {
  dates = new Map(
    Object.entries(facts.dates).map(([k, v]) => [k.toLowerCase(), v]),
  );
  editionLine = dates.get('xphb');
  nonstandard = new Set(facts.nonstandard);
  abbreviations = facts.abbreviations;
  fullNames = facts.full;
}

/** A source's release date ("2014-08-19"), as Parser.sourceJsonToDate gives
 * it for official sources; undefined for others (homebrew). */
export const sourceDate = (source: string): string | undefined =>
  dates.get(source.toLowerCase());

/** What the site prints for a source ("PHB'14" for PHB); the id itself for
 * most sources, and for homebrew. */
export const sourceAbv = (source: string) => abbreviations[source] ?? source;

/** Homebrew sources' full names, from the files' `_meta.sources`. */
const brewFullNames = new Map<string, string>();

/** Learns the full names a homebrew file gives its sources (`_meta.sources`,
 * each `{ json, full }`), so its records' source lines can print them. An
 * official source keeps the site's name. */
export function addBrewSources(sources: unknown) {
  if (!Array.isArray(sources)) return;
  for (const s of sources as { json?: unknown; full?: unknown }[]) {
    if (typeof s?.json === 'string' && typeof s.full === 'string' && s.full)
      brewFullNames.set(s.json, s.full);
  }
}

/** A source's full name, as Parser.sourceJsonToFull gives it, or as its
 * homebrew file's `_meta.sources` names it; the id itself otherwise. */
export const sourceFull = (source: string) =>
  fullNames[source] ?? brewFullNames.get(source) ?? source;

export function isClassicSource(source: string, brewEdition?: Edition) {
  const date = dates.get(source.toLowerCase());
  if (date && editionLine) return date < editionLine;
  return (brewEdition ?? 'classic') === 'classic';
}

/** Unearthed Arcana and the like, by upstream's prefixes: SourceUtil
 * counts these as prerelease even when it doesn't know them. */
export const isPrereleaseSource = (source: string | undefined) =>
  !!source && (source.startsWith('UA') || source.startsWith('XUA'));

/** SourceUtil.isNonstandardSource, for official sources and prerelease ones.
 * A homebrew source is standard. */
export const isNonstandardSource = (source: string | undefined) =>
  !!source && (nonstandard.has(source) || isPrereleaseSource(source));

/** A source the site has pages for: one it dates (every official book and
 * the prerelease ones it ships). Homebrew sources and unknown ones aren't. */
export const isSiteSource = (source: string | undefined) =>
  !!source && dates.has(source.toLowerCase());

/** The line a record's page ends with: "Player's Handbook (2024), p. 274".
 * Upstream prints "XPHB, page 274"; we name the book in full, as a citation
 * reads (RENDERER-PROGRESS.md, "Source lines"). */
export const sourceLine = (source: string, page?: number) =>
  `${sourceFull(source)}${page ? `, p. ${page}` : ''}`;
