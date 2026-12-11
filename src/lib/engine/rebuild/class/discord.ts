// Generated copy of 5etools-rebuild src/class/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class/discord.ts — a class or subclass as a Discord embed: cards for
 * core's `cardToDiscordEmbed` (src/core/print/discord.ts), which keeps them
 * inside Discord's limits.
 *
 * Class card: the hit die and primary ability as the subtitle; saves,
 * armor, weapons and skills as fields; the table as one line per level
 * ("1st (+2) Spellcasting, Pact Magic"). Subclass card: its features.
 */
import { inlineText, text, type Block, type Inline } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { parseInline } from '../core/tags.ts';
import { toClassDoc, toSubclassDoc } from './doc.ts';
import type { ClassView, SubclassView } from './view.ts';

/** A sidebar line's value by its label, from any section. */
function lineValue(view: ClassView, labels: string[]): Inline[] {
  for (const s of view.sidebar)
    for (const l of s.lines)
      if (l.label && labels.includes(l.label) && l.text && l.text !== 'none')
        return parseInline(l.text);
  return [];
}

export function classToDiscordEmbed(
  view: ClassView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toClassDoc(view);
  const primary = lineValue(view, ['Primary Ability:']);
  const subtitle: Inline[] = [
    ...(view.facts.hitDie ? [text(`Hit die ${view.facts.hitDie}`)] : []),
    ...(view.facts.hitDie && primary.length ? [text(' · ')] : []),
    ...primary,
  ];
  const levels: Block[] = view.table.rows.length
    ? [
        {
          kind: 'paragraph',
          children: view.table.rows.flatMap((r, i) => [
            ...(i ? [text('\n')] : []),
            { kind: 'strong' as const, children: [text(r.levelText)] },
            text(` (${r.pb}) `),
            ...(r.features.length
              ? r.features.flatMap((f, j) => [
                  ...(j ? [text(', ')] : []),
                  ...parseInline(f.name),
                ])
              : [text('—')]),
          ]),
        },
      ]
    : [];
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle,
      fields: [
        {
          label: 'Saves',
          value: lineValue(view, [
            'Saving Throws:',
            'Saving Throw Proficiencies:',
          ]),
        },
        {
          label: 'Armor',
          value: lineValue(view, ['Armor:', 'Armor Training:']),
        },
        {
          label: 'Weapons',
          value: lineValue(view, ['Weapons:', 'Weapon Proficiencies:']),
          inline: false,
        },
        {
          label: 'Skills',
          value: lineValue(view, ['Skills:', 'Skill Proficiencies:']),
          inline: false,
        },
      ].filter((f) => inlineText(f.value).trim()),
      body: levels,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full class',
    },
    opts,
  );
}

export function subclassToDiscordEmbed(
  view: SubclassView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toSubclassDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: [text(`${doc.className} subclass`)],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full subclass',
    },
    opts,
  );
}
