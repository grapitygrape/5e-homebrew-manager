// Generated copy, edits will be replaced.
/**
 * src/recipe/doc.ts — a RecipeView read into nodes, ready for any printer.
 */
import { lineBlock, text, type Block, type Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { RecipeStyle, RecipeView } from './view.ts';

export interface RecipeDoc extends RecordDoc {
  style: RecipeStyle;
  versionOf?: { name: string; source: string };
  /** "Total Time: 1 hour", "Makes …", "Serves …": one line each. */
  lines: { key: string; label: string; value: Inline[] }[];
  ingredients: Block[];
  equipment: Block[];
  /** Upstream sets them in italics. */
  cooksNotes: Block[];
  /** `body`: the instructions. */
  sourceNotes: Inline[][];
}

export function toRecipeDoc(view: RecipeView): RecipeDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'recipe',
  );
  const opts = { style: view.style };
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    lines: [
      ...view.times.map((t) => ({
        key: t.label.replace(/ /g, ''),
        label: `${t.label}:`,
        value: parseInline(t.value),
      })),
      ...(view.makes
        ? [{ key: 'Makes', label: 'Makes', value: parseInline(view.makes) }]
        : []),
      ...(view.serves
        ? [{ key: 'Serves', label: 'Serves', value: parseInline(view.serves) }]
        : []),
    ],
    // Depth 1: each part renders as `{entries}` at upstream's depth 0;
    // the instructions at depth 2.
    ingredients: parseEntries(view.ingredients, 1, opts),
    equipment: parseEntries(view.equipment, 1, opts),
    cooksNotes: parseEntries(view.cooksNotes, 1, opts),
    body: parseEntries(view.instructions, 3, opts),
    sourceNotes: view.sourceNotes.map((n) => parseInline(n)),
  };
}

/** "Total Time: 1 hour" as a paragraph, the label in bold. */
export const recipeLineBlock = (l: RecipeDoc['lines'][number]): Block =>
  lineBlock([
    { kind: 'strong', children: [text(l.label)] },
    text(' '),
    ...l.value,
  ]);

/** A titled part ("Equipment", "Cook's Notes"), as a section with a
 * heading; nothing when empty. */
export const recipePart = (title: string, children: Block[]): Block[] =>
  children.length
    ? [
        {
          kind: 'section',
          variant: 'entries',
          title: [text(title)],
          titleStyle: 'heading',
          children,
        },
      ]
    : [];

/** Every part in page order, as blocks: the lines, the ingredients, the
 * equipment, the cook's notes (italic), the instructions. */
export function recipeBlocks(doc: RecipeDoc): Block[] {
  return [
    ...doc.lines.map(recipeLineBlock),
    ...doc.ingredients,
    ...recipePart('Equipment', doc.equipment),
    ...recipePart("Cook's Notes", cooksNotesBlocks(doc)),
    ...doc.body,
  ];
}

/** The cook's notes, which upstream sets in italics as a whole: every
 * paragraph and title in italics. */
export const cooksNotesBlocks = (doc: RecipeDoc): Block[] =>
  italicBlocks(doc.cooksNotes);

/** Every paragraph set in italics, inside sections too. */
const italicBlocks = (blocks: Block[]): Block[] =>
  blocks.map((b) =>
    b.kind === 'paragraph'
      ? lineBlock(b.children, true)
      : b.kind === 'section'
        ? {
            ...b,
            ...(b.title ? { title: [{ kind: 'em', children: b.title }] } : {}),
            children: italicBlocks(b.children),
          }
        : b,
  );
