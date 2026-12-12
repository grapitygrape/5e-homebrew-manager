// Generated copy of 5etools-rebuild src/language/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/language/view.ts — a language as plain display data.
 *
 * Every output builds from a LanguageView. Upstream's page
 * (js/render-languages.js, Renderer.language.getRenderedString) shows the
 * name, the type line in italics ("Standard language"), the Typical
 * Speakers, Origin and Script lines, the entries (with a sentence naming
 * any dialects, or "No information available." when there's nothing) and
 * the source. scripts/language-parity.ts checks it.
 */
import { toTitleCase } from '../core/case.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { ascSortLower } from '../core/sort.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedLanguage } from './resolve.ts';

export type LanguageStyle = 'classic' | 'one';

/** A language record: the loose shape both upstream's loaded records and
 * our ResolvedLanguage fit. */
export interface LanguageData {
  name: string;
  source: string;
  page?: number;
  type?: string;
  typicalSpeakers?: string[];
  origin?: string;
  script?: string;
  dialects?: string[];
  entries?: Entry[];
  [k: string]: unknown;
}

export interface LanguageView {
  name: string;
  source: string;
  page?: number;
  style: LanguageStyle;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** "Standard language", "Exotic language"; "" when untyped. */
  type: string;
  /** Typical Speakers, Origin, Script, in that order; values may hold
   * tags. */
  attributes: { key: string; label: string; value: string }[];
  entries: Entry[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** Renderer.language.getLanguageRenderableEntriesMeta. */
export function languageEntries(l: LanguageData): Entry[] {
  const out: Entry[] = [...(l.entries ?? [])];
  if (l.dialects)
    out.push(
      `This language is a family which includes the following dialects: ${[...l.dialects].sort(ascSortLower).join(', ')}. Creatures that speak different dialects of the same language can communicate with one another.`,
    );
  const hasMeta = l.typicalSpeakers || l.script || l.origin;
  if (!out.length && !hasMeta) out.push('{@i No information available.}');
  return out;
}

/** `ent`: one record from `resolveLanguages` / `resolveBrewLanguages` (or
 * upstream's loaded record). */
export function toLanguageView(
  ent: ResolvedLanguage | LanguageData,
  { style }: { style: LanguageStyle },
): LanguageView {
  const l = ent as LanguageData;
  const base =
    l._versionBase_isVersion &&
    typeof l._versionBase_name === 'string' &&
    typeof l._versionBase_source === 'string'
      ? { name: l._versionBase_name, source: l._versionBase_source }
      : undefined;
  return {
    name: l.name,
    source: l.source,
    page: l.page,
    style,
    ...(base ? { versionOf: base } : {}),
    type: l.type ? `${toTitleCase(l.type)} language` : '',
    attributes: [
      l.typicalSpeakers && {
        key: 'TypicalSpeakers',
        label: 'Typical Speakers',
        value: l.typicalSpeakers.join(', '),
      },
      l.origin && { key: 'Origin', label: 'Origin', value: l.origin },
      l.script && { key: 'Script', label: 'Script', value: l.script },
    ].filter((a): a is LanguageView['attributes'][number] => !!a),
    entries: languageEntries(l),
    sourceNotes: sourceNotes(l as FooterProps, { tag: 'language' }),
  };
}
