// Generated copy, edits will be replaced.
/**
 * src/conditiondisease/discord.ts — a condition, disease or status as a
 * Discord embed: its card for core's `cardToDiscordEmbed`
 * (src/core/print/discord.ts).
 *
 * As the page: the type as subtitle, no fields, the text, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toConditionDiseaseDoc } from './doc.ts';
import type { ConditionDiseaseView } from './view.ts';

const MORE = {
  condition: 'Full condition',
  disease: 'Full disease',
  status: 'Full status',
} as const;

export function conditionDiseaseToDiscordEmbed(
  view: ConditionDiseaseView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toConditionDiseaseDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.type,
      fields: [],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: MORE[doc.prop],
    },
    opts,
  );
}
