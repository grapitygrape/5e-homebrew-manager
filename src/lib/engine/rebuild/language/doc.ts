// Generated copy of 5etools-rebuild src/language/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/language/doc.ts — a LanguageView read into nodes, ready for any
 * printer.
 */
import type { Block, Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { LanguageStyle, LanguageView } from './view.ts';

export interface LanguageDoc extends RecordDoc {
  style: LanguageStyle;
  versionOf?: { name: string; source: string };
  /** The type line ("Standard language"), in italics; empty when none. */
  type: Inline[];
  /** "Typical Speakers: …", "Origin: …", "Script: …": one line each. */
  attributes: { key: string; label: string; value: Inline[] }[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toLanguageDoc(view: LanguageView): LanguageDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'language',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    type: parse(view.type),
    attributes: view.attributes.map((a) => ({
      key: a.key,
      label: a.label,
      value: parse(a.value),
    })),
    // Depth 1: upstream renders `{entries}`, a nameless entries at depth 0.
    body: parseEntries(view.entries, 1, { style: view.style }),
    sourceNotes: view.sourceNotes.map(parse),
  };
}

/** "Script: Dwarvish" as a paragraph, the label in bold. */
export const attributeBlock = (
  a: LanguageDoc['attributes'][number],
): Block => ({
  kind: 'paragraph',
  children: [
    { kind: 'strong', children: [{ kind: 'text', text: `${a.label}:` }] },
    { kind: 'text', text: ' ' },
    ...a.value,
  ],
});
