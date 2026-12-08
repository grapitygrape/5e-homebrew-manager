/**
 * engine/audit/new-source.ts — the text of an empty brew, ready to fill in.
 *
 * INTENT
 *   The Parser's "New source" button puts this in the editor. It is a `_meta`
 *   with one source and nothing else, so it parses clean and the convert
 *   prompt sees a single source to give every entry. Merge in JSON then adds the
 *   entry arrays (brew-merge.ts creates a missing one), so none are scaffolded.
 *
 * REUSE NOTES
 *   - Pure. `now` (epoch seconds) is injected, as in mergeIntoBrew.
 *   - Tab-indented like the files in the homebrew repo.
 */

/** Placeholder `json` id of a new source; the user renames it. */
export const NEW_SOURCE_ID = 'MyBrew';

/**
 * Every field the brew schema allows on a source except `partnered` (official
 * D&D Beyond partners only) and the deprecated `targetSchema`. The optional
 * ones are filled in too, so the user edits placeholders instead of looking
 * up field names. The edition goes on `_meta`; sources can't carry one.
 */
export function buildNewSource(now = Math.floor(Date.now() / 1000)): string {
  const file = {
    _meta: {
      sources: [
        {
          json: NEW_SOURCE_ID,
          abbreviation: NEW_SOURCE_ID,
          full: 'My Brew',
          authors: ['Your Name'],
          convertedBy: ['Your Name'],
          version: '1.0.0',
          url: 'https://example.com',
          dateReleased: new Date(now * 1000).toISOString().slice(0, 10),
          // Hex without "#": the source's list colour in day and night themes.
          color: '825494',
          colorNight: '9661ab',
        },
      ],
      edition: 'classic',
      dateAdded: now,
      dateLastModified: now,
    },
  };
  return JSON.stringify(file, null, '\t') + '\n';
}

/**
 * The file name a brew should be saved under, from its first source, per the
 * homebrew repo's naming rule: `Authors; Full Name.json`. Characters Windows
 * won't take in a name are dropped. Null when the source has no full name.
 */
export function brewFileName(doc: unknown): string | null {
  const meta = (doc as { _meta?: { sources?: unknown } } | null)?._meta;
  const first = Array.isArray(meta?.sources) ? meta.sources[0] : null;
  if (!first || typeof first !== 'object') return null;
  const { full, authors } = first as { full?: unknown; authors?: unknown };
  const clean = (s: string) =>
    s
      .replace(/[<>:"/\\|?*;\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const title = typeof full === 'string' ? clean(full) : '';
  if (!title) return null;
  const who = Array.isArray(authors)
    ? clean(authors.filter((a) => typeof a === 'string').join(', '))
    : '';
  return `${who ? `${who}; ` : ''}${title}.json`;
}
