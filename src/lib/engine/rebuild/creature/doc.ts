// Generated copy of 5etools-rebuild src/creature/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature/doc.ts — a CreatureView read into nodes, ready for any printer.
 *
 * The view keeps 5etools' own tagged strings; this parses them once per
 * render, so every output (HTML, Markdown, text, Discord) prints the same
 * words. `creatureToBlocks` lays the whole stat block out in core's node
 * kinds, for printers (and embeds) that have no markup of their own for it.
 */
import { text, type Block, type Inline } from '../core/doc.ts';
import { recordIndex, type EmbedResolver } from '../core/embed.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { Entry } from '../core/types.ts';
import type { SectionKey } from './entries.ts';
import type { CreatureData, CreatureStyle } from './format.ts';
import { toCreatureView, type CreatureView } from './view.ts';

export interface CreatureDocLine {
  key: string;
  label: string;
  value: Inline[];
}

export interface CreatureDocAbility {
  abv: string;
  score: Inline[];
  mod?: Inline[];
  save?: Inline[];
}

export interface CreatureDocSection {
  key: SectionKey;
  /** Empty for the classic page's traits (a rule, no heading). */
  title: Inline[];
  note: Inline[];
  intro: Block[];
  body: Block[];
}

export interface CreatureDoc extends RecordDoc {
  style: CreatureStyle;
  facts: CreatureView['facts'];
  sizeTypeAlignment: Inline[];
  head: CreatureDocLine[];
  abilities: CreatureDocAbility[];
  abilitiesSpecial: Inline[][];
  stats: CreatureDocLine[];
  sections: CreatureDocSection[];
  variants: Block[];
  footer: Block[];
  extras: CreatureDocLine[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);
const lines = (list: CreatureView['head']): CreatureDocLine[] =>
  list.map((l) => ({ key: l.key, label: l.label, value: parse(l.text) }));

/** A section's entries at its depth; spellcasting always at 2, as upstream. */
const sectionBody = (entries: Entry[], depth: number) =>
  entries.flatMap((e) =>
    parseEntries(
      e,
      typeof e === 'object' && !Array.isArray(e) && e.type === 'spellcasting'
        ? 2
        : depth,
    ),
  );

export function toCreatureDoc(view: CreatureView): CreatureDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'creature',
  );
  const sections = view.sections.map((s) => ({
    key: s.key,
    title: parse(s.title),
    note: parse(s.note ?? ''),
    intro: parseEntries(s.intro, 1),
    body: sectionBody(s.entries, s.depth),
  }));
  const variants = parseEntries(view.variants, 0);
  const footer = parseEntries(view.footer, 1);
  const doc: CreatureDoc = {
    ...record,
    style: view.style,
    facts: view.facts,
    sizeTypeAlignment: parse(view.sizeTypeAlignment),
    head: lines(view.head),
    abilities: view.abilities.map((a) => ({
      abv: a.abv,
      score: parse(a.score),
      ...(a.mod != null ? { mod: parse(a.mod) } : {}),
      ...(a.save != null ? { save: parse(a.save) } : {}),
    })),
    abilitiesSpecial: view.abilitiesSpecial.map(parse),
    stats: lines(view.stats),
    sections,
    variants,
    footer,
    extras: lines(view.extras),
    sourceNotes: view.sourceNotes.map(parse),
    body: [],
  };
  doc.body = sectionsToBlocks(doc);
  return doc;
}

/** "**Label** value" as a paragraph. */
export const lineBlock = (l: CreatureDocLine): Block => ({
  kind: 'paragraph',
  children: [
    { kind: 'strong', children: [text(l.label)] },
    text(' '),
    ...l.value,
  ],
});

/** The ability scores as a table: one column per ability, a row each for
 * the score, and in "one" the modifier and save. */
export function abilityTable(doc: CreatureDoc): Block[] {
  if (!doc.abilities.length) return [];
  const cell = (nodes: Inline[]): Block[] => [
    { kind: 'paragraph', children: nodes },
  ];
  const columns = doc.abilities.map((a) => ({
    label: [text(a.abv)],
    align: 'center' as const,
  }));
  if (doc.style === 'classic')
    return [
      {
        kind: 'table',
        columns,
        rows: [doc.abilities.map((a) => cell(a.score))],
      },
    ];
  // "One" shows each score with its modifier and save: a row each, labelled.
  const row = (
    label: string,
    pick: (a: CreatureDocAbility) => Inline[] | undefined,
  ) => [
    cell([{ kind: 'strong', children: [text(label)] }]),
    ...doc.abilities.map((a) => cell(pick(a) ?? [])),
  ];
  return [
    {
      kind: 'table',
      columns: [{ label: [] }, ...columns],
      rows: [
        row('Score', (a) => a.score),
        row('Mod', (a) => a.mod),
        row('Save', (a) => a.save),
      ],
    },
  ];
}

/** The ability scores on one line, for outputs without tables:
 * "STR 10 (+0) · DEX 14 (+2)", or in "one" "Str 18 (+4, save +7)". */
export function abilityLine(doc: CreatureDoc): Inline[] {
  return doc.abilities.flatMap((a, i): Inline[] => [
    ...(i ? [text(' · ')] : []),
    { kind: 'strong', children: [text(a.abv)] },
    text(' '),
    ...a.score,
    ...(a.mod
      ? [text(' ('), ...a.mod, text(', save '), ...(a.save ?? []), text(')')]
      : []),
  ]);
}

export const special = (doc: CreatureDoc): Block[] =>
  doc.abilitiesSpecial.map((children) => ({ kind: 'paragraph', children }));

/** A section's heading (with its note), intro and body; the classic
 * page's untitled traits follow a rule. */
export function sectionBlocks(s: CreatureDocSection): Block[] {
  const content = [...s.intro, ...s.body];
  if (!s.title.length) return [{ kind: 'rule' }, ...content];
  const title = s.note.length
    ? [...s.title, text(' ('), ...s.note, text(')')]
    : s.title;
  return [
    {
      kind: 'section',
      variant: 'entries',
      titleStyle: 'heading',
      title,
      children: content,
    },
  ];
}

/** The text after the header: sections, variants, footer, and the
 * "Summoned By", habitat and treasure lines. */
function sectionsToBlocks(doc: CreatureDoc): Block[] {
  return [
    ...doc.sections.flatMap(sectionBlocks),
    ...doc.variants,
    ...doc.footer,
    ...doc.extras.map(lineBlock),
  ];
}

/** The whole stat block in core's node kinds: the italic line, the header
 * lines, the ability table, the rest of the lines, then the text. For
 * printers with no stat block markup of their own, and for embedding. */
export function creatureToBlocks(
  view: CreatureView,
  { abilities = 'table' }: { abilities?: 'table' | 'line' } = {},
): Block[] {
  return docToBlocks(toCreatureDoc(view), { abilities });
}

/** `creatureToBlocks` from a doc already built. */
export function docToBlocks(
  doc: CreatureDoc,
  { abilities = 'table' }: { abilities?: 'table' | 'line' } = {},
): Block[] {
  const classic = doc.style === 'classic';
  const scores: Block[] =
    abilities === 'table'
      ? abilityTable(doc)
      : doc.abilities.length
        ? [{ kind: 'paragraph', children: abilityLine(doc) }]
        : [];
  return [
    {
      kind: 'paragraph',
      children: [{ kind: 'em', children: doc.sizeTypeAlignment }],
    },
    ...doc.head.map(lineBlock),
    ...(classic ? special(doc) : []),
    ...scores,
    ...(classic ? [] : special(doc)),
    ...doc.stats.map(lineBlock),
    ...doc.body,
  ];
}

/** What `creatureEmbed` finds records in: `resolveCreatures(…)`'s result,
 * or any list of resolved creatures (a homebrew file's, the site's). */
export interface CreatureEmbedSource {
  creatures: Iterable<CreatureData>;
  /** A creature's legendary group, as `ResolvedCreatures.legendaryGroup`. */
  legendaryGroup?(ref: {
    name: string;
    source: string;
  }): Record<string, unknown> | undefined;
}

/**
 * An embed resolver for creatures (`RenderOptions.embed`, or the
 * `creature` entry of `embedResolvers`): the stat block of the creature an
 * embed names, found by name and source in `src`, or carried inline, laid
 * out by `creatureToBlocks` in the page's style. Null when it can't be
 * found, or for an inline creature that still has a `_copy` to resolve.
 */
export function creatureEmbed(
  src: CreatureEmbedSource,
  {
    style,
    abilities = 'table',
  }: { style: CreatureStyle; abilities?: 'table' | 'line' },
): EmbedResolver {
  const index = recordIndex(src.creatures);
  return (node) => {
    if (node.tag !== 'creature') return null;
    const mon = index.find(node);
    if (!mon || mon._copy || typeof mon.name !== 'string') return null;
    const ref = mon.legendaryGroup as
      { name?: string; source?: string } | undefined;
    const legendaryGroup =
      ref?.name && ref.source
        ? src.legendaryGroup?.({ name: ref.name, source: ref.source })
        : undefined;
    try {
      return creatureToBlocks(
        toCreatureView(
          { ...mon, source: mon.source ?? node.source ?? '' },
          { style, legendaryGroup },
        ),
        { abilities },
      );
    } catch {
      // Malformed data (an inline homebrew record): the linked name instead.
      return null;
    }
  };
}
