// Generated copy of 5etools-rebuild src/race/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/race/markdown.ts — a race (species) as Markdown, for Obsidian or
 * Discord. Laid out like the races page: name, attributes, traits, NPC
 * note, height and weight, then the source.
 */
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { toRaceDoc, type RaceDoc } from './doc.ts';
import type { RaceView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function raceToMarkdown(view: RaceView, o: MarkdownOptions): string {
  const doc = toRaceDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);

  // The note is the race, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  return [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    title,
    mdBlocks(doc.attributes, o, level + 1),
    mdBlocks(doc.body, o, level + 1),
    mdBlocks(doc.npcNote, o, level + 1),
    mdBlocks(doc.heightWeight, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${mdInline([{ kind: 'text', text: doc.sourceLine }], o)}*`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: RaceDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.isBaseRace ? 'baseRace: true' : '',
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
