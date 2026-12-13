// Generated copy, edits will be replaced.
/**
 * src/spell/embed.ts — a spell inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, text, type Block, type Inline } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toSpellDoc } from './doc.ts';
import type { SpellData } from './format.ts';
import { toSpellView, type SpellView } from './view.ts';

type SpellViewOptions = Parameters<typeof toSpellView>[1];

const COMPACT_LINES = new Set(['Classes', 'Optional/Variant Classes']);

const labelled = (label: string, value: Inline[]): Block =>
  lineBlock([
    { kind: 'strong', children: [text(`${label}:`)] },
    text(' '),
    ...value,
  ]);

/** The spell's compact view (upstream's _RenderCompactSpellsImplBase): the
 * level and school, Casting Time and Components, Range and Duration (two
 * columns there), the text, then only the Classes and Optional/Variant
 * Classes lines (the page also lists subclasses, species, feats… and the
 * Wizard spell-list note). */
export function spellToBlocks(view: SpellView): Block[] {
  const doc = toSpellDoc(view);
  const meta = new Map(doc.meta.map((m) => [m.label, m.value]));
  const join = (refs: Inline[][]) =>
    refs.flatMap((r, i) => (i ? [text(', '), ...r] : r));
  return [
    ...(doc.levelSchool.length ? [lineBlock(doc.levelSchool, true)] : []),
    ...['Casting Time', 'Components', 'Range', 'Duration']
      .filter((l) => meta.has(l))
      .map((l) => labelled(l, meta.get(l)!)),
    ...doc.body,
    ...doc.sources
      .filter((s) => COMPACT_LINES.has(s.label))
      .map((s) => labelled(s.label, join(s.refs))),
  ];
}

export const spellEmbed = (
  spells: Iterable<SpellData>,
  opts: SpellViewOptions,
): EmbedResolver =>
  pageEmbed(['spell'], spells, (s) => spellToBlocks(toSpellView(s, opts)));
