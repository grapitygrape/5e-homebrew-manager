// Generated copy of 5etools-rebuild src/core/sources.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/sources.ts — facts about a source: its edition, the abbreviation
 * the site prints, its full name, and whether it's one of upstream's
 * non-standard sources.
 *
 * Upstream draws the edition line at the 2024 PHB (XPHB): a source released
 * before it is "classic". Dates, abbreviations, full names and the non-standard list come from
 * sources.gen.json (npm run gen:sources). A homebrew source upstream doesn't
 * know takes its file's _meta.edition, absent meaning classic, as upstream's
 * BrewUtil does.
 */
import facts from './sources.gen.json' with { type: 'json' };

export type Edition = 'classic' | 'one';

const dates = new Map(
  Object.entries(facts.dates as Record<string, string>).map(([k, v]) => [
    k.toLowerCase(),
    v,
  ]),
);
const XPHB_DATE = dates.get('xphb')!;
const nonstandard = new Set(facts.nonstandard as string[]);
const abbreviations = facts.abbreviations as Record<string, string>;
const fullNames = facts.full as Record<string, string>;

/** A source's release date ("2014-08-19"), as Parser.sourceJsonToDate gives
 * it for official sources; undefined for others (homebrew). */
export const sourceDate = (source: string): string | undefined =>
  dates.get(source.toLowerCase());

/** What the site prints for a source ("PHB'14" for PHB); the id itself for
 * most sources, and for homebrew. */
export const sourceAbv = (source: string) => abbreviations[source] ?? source;

/** A source's full name ("Dungeon Master's Guide (2024)"), as
 * Parser.sourceJsonToFull gives it; the id itself for homebrew. */
export const sourceFull = (source: string) => fullNames[source] ?? source;

export function isClassicSource(source: string, brewEdition?: Edition) {
  const date = dates.get(source.toLowerCase());
  if (date) return date < XPHB_DATE;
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

/** The "XPHB, page 274" line a record's page ends with. */
export const sourceLine = (source: string, page?: number) =>
  `${sourceAbv(source)}${page ? `, page ${page}` : ''}`;
