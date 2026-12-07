/**
 * data/source-groups.ts — the source groups the 5etools blocklist page offers
 * to block or allow in one click: UA and other non-standard material, comedy
 * books, non-Forgotten Realms settings, 2014 and 2024 rules, plus partnered
 * brews.
 *
 * The site defines them in `js/parser.js` (`Parser.SOURCES_COMEDY`,
 * `Parser.SOURCES_NON_FR`, `Parser.SOURCES_NON_STANDARD_WOTC`, the `SRC_*`
 * prefixes and `Parser.SOURCE_JSON_TO_DATE`) and applies them in `js/utils.js`
 * (`SourceUtil.isNonstandardSource`, `SourceUtil.isClassicSource`). This reads
 * the same file as text, so it stays pure, and follows the same tests.
 */
import { readConstants } from './core-sources.ts';

export type SourceGroupId =
  'nonstandard' | 'comedy' | 'partnered' | 'nonFr' | 'classic' | 'modern';

export interface SourceGroupRules {
  /** Lowercased json ids. */
  comedy: Set<string>;
  nonFr: Set<string>;
  nonstandardWotc: Set<string>;
  /** Case-sensitive, as the site matches them. */
  prereleasePrefixes: string[];
  nonstandardPrefixes: string[];
  /** Lowercased json id → `YYYY-MM-DD`. */
  dates: Map<string, string>;
  /** XPHB's release date: anything earlier is 2014 rules. */
  modernFrom: string;
}

/** What classification needs from a source summary. */
export interface GroupableSource {
  source: string;
  isHomebrew: boolean;
  isPartnered: boolean;
  isDependency: boolean;
  /** A brew's declared `_meta.sources[].edition`. */
  edition?: string;
}

const RE_SET =
  /^Parser\.(SOURCES_[A-Z_]+)\s*=\s*new Set\(\[([\s\S]*?)\]\)\s*;/gm;
const RE_SET_MEMBER = /Parser\.(SRC_[A-Za-z0-9_]+)/g;
const RE_DATE =
  /^Parser\.SOURCE_JSON_TO_DATE\[Parser\.(SRC_[A-Za-z0-9_]+)\]\s*=\s*"([^"]*)"\s*;/gm;

/**
 * The group rules from the site's parser.js; null when the file is missing or
 * no longer has the shape this expects, so the caller can say so rather than
 * offer groups that match nothing.
 */
export function parseSourceGroupRules(
  parserJs: string,
): SourceGroupRules | null {
  const constants = readConstants(parserJs);
  const sets = new Map<string, Set<string>>();
  for (const [, name, body] of parserJs.matchAll(RE_SET)) {
    const members = new Set<string>();
    for (const [, ref] of body.matchAll(RE_SET_MEMBER)) {
      const json = constants.get(ref);
      if (json) members.add(json.toLowerCase());
    }
    sets.set(name, members);
  }
  const dates = new Map<string, string>();
  for (const [, ref, date] of parserJs.matchAll(RE_DATE)) {
    const json = constants.get(ref);
    if (json) dates.set(json.toLowerCase(), date);
  }

  const comedy = sets.get('SOURCES_COMEDY');
  const nonFr = sets.get('SOURCES_NON_FR');
  const nonstandardWotc = sets.get('SOURCES_NON_STANDARD_WOTC');
  const modernFrom = dates.get('xphb');
  const ua = constants.get('SRC_UA_PREFIX');
  const uaOne = constants.get('SRC_UA_ONE_PREFIX');
  const ps = constants.get('SRC_PS_PREFIX');
  const mcv = constants.get('SRC_MCVX_PREFIX');
  if (
    !comedy?.size ||
    !nonFr?.size ||
    !nonstandardWotc?.size ||
    !modernFrom ||
    !ua ||
    !uaOne ||
    !ps ||
    !mcv
  )
    return null;

  return {
    comedy,
    nonFr,
    nonstandardWotc,
    prereleasePrefixes: [ua, uaOne],
    nonstandardPrefixes: [ps, mcv],
    dates,
    modernFrom,
  };
}

/** Every group a source belongs to. Only `partnered` works without rules. */
export function sourceGroupsFor(
  s: GroupableSource,
  rules: SourceGroupRules | null,
): SourceGroupId[] {
  const out: SourceGroupId[] = [];
  // Seeding the blocklist treats a partnered book a local brew depends on as
  // the brew's, not as partnered content; so does this.
  if (s.isPartnered && !s.isDependency) out.push('partnered');
  if (!rules) return out;

  const key = s.source.toLowerCase();
  const prerelease = rules.prereleasePrefixes.some((p) =>
    s.source.startsWith(p),
  );
  const nonstandardWotc =
    prerelease ||
    rules.nonstandardPrefixes.some((p) => s.source.startsWith(p)) ||
    rules.nonstandardWotc.has(key);
  // SourceUtil.isNonstandardSource: a brew counts only by the UA prefixes.
  if ((!s.isHomebrew && nonstandardWotc) || prerelease) out.push('nonstandard');
  if (rules.comedy.has(key)) out.push('comedy');
  if (rules.nonFr.has(key)) out.push('nonFr');

  // SourceUtil.isClassicSource: a brew by its declared edition, anything else
  // by release date, where an undated source counts as 2014.
  const classic = s.isHomebrew
    ? s.edition === 'classic'
    : (rules.dates.get(key) ?? '') < rules.modernFrom;
  out.push(classic ? 'classic' : 'modern');
  return out;
}
