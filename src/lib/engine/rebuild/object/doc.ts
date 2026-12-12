// Generated copy of 5etools-rebuild src/object/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object/doc.ts — an ObjectView read into nodes, ready for any
 * printer; and `objectEmbed`, which shows an object inside other records'
 * text.
 */
import type { Block, Inline } from '../core/doc.ts';
import { recordIndex, type EmbedResolver } from '../core/embed.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import {
  toObjectView,
  type ObjectData,
  type ObjectStyle,
  type ObjectView,
} from './view.ts';

export interface ObjectDoc extends RecordDoc {
  style: ObjectStyle;
  versionOf?: { name: string; source: string };
  /** "Large object", set in italics by each printer. */
  size: Inline[];
  /** One line each: "Armor Class: 17". `key` as the view's. */
  attributes: { key: string; label: string; value: Inline[] }[];
  sourceNotes: Inline[][];
}

export function toObjectDoc(view: ObjectView): ObjectDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'object',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    size: parseInline(view.size),
    attributes: view.attributes.map((a) => ({
      key: a.key,
      label: a.label,
      value: parseInline(a.value),
    })),
    // Depth 3: upstream renders `{entries}` at depth 2, so its named parts
    // run in ("Cannon. …"), as on a creature's stat block.
    body: [
      ...parseEntries(view.entries, 3, { style: view.style }),
      ...parseEntries(view.actionEntries, 3, { style: view.style }),
    ],
    sourceNotes: view.sourceNotes.map((n) => parseInline(n)),
  };
}

/** "Armor Class: 17" as a paragraph, the label in bold. */
export const attributeBlock = (a: ObjectDoc['attributes'][number]): Block => ({
  kind: 'paragraph',
  children: [
    { kind: 'strong', children: [{ kind: 'text', text: `${a.label}:` }] },
    { kind: 'text', text: ' ' },
    ...a.value,
  ],
});

/** The stat block as blocks, for an embed: size line, attributes, text. */
export function objectToBlocks(view: ObjectView): Block[] {
  const doc = toObjectDoc(view);
  return [
    { kind: 'paragraph', children: [{ kind: 'em', children: doc.size }] },
    ...doc.attributes.map(attributeBlock),
    ...doc.body,
  ];
}

/**
 * An embed resolver for objects (`RenderOptions.embed`, or the `object`
 * entry of `embedResolvers`): the stat block of the object an embed names,
 * found by name and source in `objects`, or carried inline (a reward's
 * charm). Null when it can't be found, or for an inline object that still
 * has a `_copy` to resolve.
 */
export function objectEmbed(
  objects: Iterable<ObjectData>,
  { style }: { style: ObjectStyle },
): EmbedResolver {
  const index = recordIndex(objects);
  return (node) => {
    if (node.tag !== 'object') return null;
    const o = index.find(node);
    if (!o || o._copy || typeof o.name !== 'string') return null;
    try {
      return objectToBlocks(
        toObjectView({ ...o, source: o.source ?? node.source ?? '' }, { style }),
      );
    } catch {
      // Malformed data (an inline homebrew record): the linked name instead.
      return null;
    }
  };
}
