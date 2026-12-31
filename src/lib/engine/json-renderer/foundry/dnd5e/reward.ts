// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/reward.ts — a reward (a blessing, a charm, a boon, a
 * curse, a dark gift) as a dnd5e feat item, to drop on a character.
 *
 * INTENT
 *   dnd5e keeps these as features of the kind "Supernatural Gift", with a
 *   subtype for a blessing, a charm and an epic boon, and a kind of its own
 *   for a piety trait. This reads them the way a feat is read (`readFeat`)
 *   and writes them with the feat writer's `featDocument`: uses, an activity
 *   and a lasting effect from the text, its spells as cast activities.
 *
 * WHAT IT DOES
 *   - A type dnd5e has no word for ("Dark Gift", "Curse") is a supernatural
 *     gift without a subtype, and its text leads with the type, as the site
 *     shows it. So does that of one with a rarity, which a feature has no field for.
 *   - So does a "Boon": dnd5e's only boon is the epic one, and homebrew's
 *     are for any level. The model says which is epic.
 *   - A cult's boon (`boon`, "Demonic Boon") too, led by its ability score
 *     adjustment and signature spells.
 *
 * REUSE NOTES
 *   - Pure.
 */
import type { Entity } from '../entity.ts';
import { rewardTypeLine, type RewardData } from '../../reward/view.ts';
import { toCultBoonView, type CultBoonData } from '../../cultboon/view.ts';
import { readFeat } from '../read/feat.ts';
import { featDocument } from './feat.ts';
import { stableId } from './ids.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

/** The site's reward types as dnd5e's feature kinds, in lower case. */
const TYPES: Readonly<Record<string, { value: string; subtype: string }>> = {
  blessing: { value: 'supernaturalGift', subtype: 'blessing' },
  charm: { value: 'supernaturalGift', subtype: 'charm' },
  'epic boon': { value: 'supernaturalGift', subtype: 'epicBoon' },
  'piety trait': { value: 'pietyTrait', subtype: '' },
};
const OTHER = { value: 'supernaturalGift', subtype: '' };

/** A reward's document id; site refs are case-insensitive, so the key is too. */
export const rewardId = (
  source: string,
  name: string,
  prop: 'reward' | 'boon' = 'reward',
): string => stableId(`${prop}:${source.toLowerCase()}:${name.toLowerCase()}`);

export function rewardToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const known =
    TYPES[
      String(rec.type ?? '')
        .trim()
        .toLowerCase()
    ];
  const line = rewardTypeLine(rec as unknown as RewardData);
  const lead = line && (!known || rec.rarity) ? [`{@i ${line}}`] : [];
  return write(rec, lead, known ?? OTHER, 'reward', ctx);
}

export function cultBoonToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const view = toCultBoonView(
    { ...rec, __prop: 'boon' } as unknown as CultBoonData,
    { style: ctx.rules === '2024' ? 'one' : 'classic' },
  );
  const type = String(rec.type ?? '').trim();
  const lead = [
    ...(type ? [`{@i ${type}}`] : []),
    ...view.parts.slice(0, -1).flatMap((p) => p.entries),
  ];
  return write(rec, lead, OTHER, 'boon', ctx);
}

/** `lead`: lines before the text, which nothing is read from. */
function write(
  rec: Entity,
  lead: unknown[],
  type: { value: string; subtype: string },
  prop: 'reward' | 'boon',
  ctx: FoundryExportContext,
): ExportedDocument {
  const r = readFeat(rec, ctx.rules === '2024' ? 'one' : 'classic');
  return featDocument(
    rec,
    r,
    ctx,
    {
      id: rewardId(r.source, r.name, prop),
      type: { ...type },
      exporter: `${prop}@1`,
      lead,
    },
    [...r.notes],
  );
}
