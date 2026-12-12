// Generated copy of 5etools-rebuild src/vehicle/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/vehicle/markdown.ts — a vehicle as Markdown, for Obsidian or Discord.
 * Laid out like the page: name, subtitle, the lines and note, the tables
 * and sections, then the source. Creature and object vehicles print as
 * creatures and objects.
 */
import { inlineText } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { creatureToMarkdown } from '../creature/markdown.ts';
import { objectToMarkdown } from '../object/markdown.ts';
import { toVehicleDoc, type VehicleDoc } from './doc.ts';
import type { VehicleView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function vehicleToMarkdown(
  view: VehicleView,
  o: MarkdownOptions,
): string {
  if (view.kind === 'creature') return creatureToMarkdown(view.creature, o);
  if (view.kind === 'object') return objectToMarkdown(view.object, o);
  const doc = toVehicleDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);

  // The note is the vehicle, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [title, doc.subtitle.length ? `*${inline(doc.subtitle)}*` : '']
      .filter(Boolean)
      .join('\n'),
    [
      ...doc.lines.map(
        (l) =>
          `**${text(`${l.label}${l.colon ? ':' : ''}`)}** ${inline(l.value)}`,
      ),
      doc.note ? inline(doc.note.value) : '',
    ]
      .filter(Boolean)
      .join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: VehicleDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    `kind: ${q(doc.kind)}`,
    doc.subtitle.length ? `subtitle: ${q(inlineText(doc.subtitle))}` : '',
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
