// Generated copy of 5etools-rebuild src/language/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/language/resolve.ts — raw language data into the records the languages page
 * and its links work from: `_copy` applied, any `_versions` added as records
 * of their own, `__prop` set. As upstream's loader leaves them
 * (DataUtil.language, one file; its loader adds each script's fonts, as
 * `withScriptFonts` does; src/core/page-records.ts).
 *
 * Homebrew: a `_copy` finds its base in the file, its dependencies, then
 * the site; one it can't find stays as written (upstream: the same).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export type ResolvedLanguage = PageRecord;

/** data/languages.json, or any file with a `language` array. */
export interface LanguageFile {
  language?: Rec[];
  /** Scripts and their fonts (the site's file). */
  languageScript?: Rec[];
  _meta?: Rec;
}

/** DataUtil.language.loadJSON: each site language with a script gets the
 * script's fonts as `_fonts` (unless `fonts: false`), for the page's font
 * sample. */
function withScriptFonts(data: LanguageFile): Rec[] {
  const scripts = data.languageScript ?? [];
  return (data.language ?? []).map((lang) => {
    if (!lang.script || lang.fonts === false) return lang;
    const script = scripts.find(
      (s) => s.source === lang.source && s.name === lang.script,
    );
    return script
      ? { ...lang, _fonts: [...(script.fonts as unknown[])] }
      : lang;
  });
}

export interface LanguageResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewLanguageOptions extends LanguageResolveOptions {
  /** The site's file (data/languages.json), for `_copy` bases. */
  site?: LanguageFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: LanguageFile[];
}

/** The site's languages, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveLanguages(
  data: LanguageFile,
  opts: LanguageResolveOptions = {},
): ResolvedLanguage[] {
  return resolvePageRecords(withScriptFonts(data), 'language', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's languages. */
export function resolveBrewLanguages(
  brew: LanguageFile,
  opts: BrewLanguageOptions = {},
): ResolvedLanguage[] {
  return resolvePageRecords(brew.language ?? [], 'language', {
    fallback: filesFinder('language', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
