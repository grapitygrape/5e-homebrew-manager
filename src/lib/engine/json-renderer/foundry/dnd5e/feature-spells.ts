// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/feature-spells.ts — a feature's spells as dnd5e cast
 * activities.
 *
 * INTENT
 *   As dnd5e's 2024 compendium writes an invocation that casts Mage Armor
 *   at will, or a feat that casts a spell once per Long Rest: one cast
 *   activity per spell, linked to the spell in the world's compendia
 *   (decision 38). A spell cast so many times a day or per rest uses the
 *   activity's own uses, unless the feature's text gives the feature uses
 *   of its own ("once … until you finish a Long Rest"), which it then
 *   spends. One that comes at a character level shows from that level.
 *
 * REUSE NOTES
 *   - Pure. A spell no compendium has can't be cast from a link: it's
 *     noted, as a copy has nowhere to go on a feature.
 */
import type {
  AdditionalSpellsReading,
  FeatureSpell,
} from '../read/additional-spells.ts';
import { activity, type ActivityData } from './activities.ts';
import { advId, itemGrant, type AdvancementData } from './advancement.ts';
import { findInCompendium } from './links.ts';
import type { FoundryExportContext } from './types.ts';

const usesOf = (use: FeatureSpell['use']) =>
  use.kind === 'daily' || use.kind === 'rest'
    ? {
        max: use.count === 'pb' ? '@prof' : String(use.count),
        spent: 0,
        recovery: [
          { period: use.kind === 'daily' ? 'lr' : 'sr', type: 'recoverAll' },
        ],
      }
    : null;

/**
 * @param first        the number of activities the document already has
 * @param ownUses      whether the feature has uses its casts spend
 * @param slot         whether each cast also takes a spell slot ("once
 *                     using a warlock spell slot")
 */
export function featureSpellActivities(
  ownerId: string,
  reading: AdditionalSpellsReading,
  ctx: FoundryExportContext,
  first = 0,
  ownUses = false,
  slot = false,
): { activities: ActivityData[]; notes: string[] } {
  const notes = [...reading.notes];
  const activities: ActivityData[] = [];
  for (const s of reading.spells) {
    const linked = findInCompendium(ctx, 'spell', s.name);
    if (!linked) {
      notes.push(
        `${s.name} isn't in the world's compendia, so it isn't cast from here`,
      );
      continue;
    }
    const a = activity('cast', first + activities.length, {
      ownerId,
      activation: { type: 'action', value: null },
    });
    delete a.effects;
    a.spell = {
      uuid: linked.uuid,
      level: linked.level ?? null,
      properties: [],
      spellbook: true,
      ability: '',
      challenge: { override: false },
    };
    const uses = usesOf(s.use);
    const targets: Record<string, unknown>[] = [];
    if (uses && ownUses)
      targets.push({ type: 'itemUses', value: '1', target: '', scaling: {} });
    else if (uses) {
      a.uses = uses;
      targets.push({ type: 'activityUses', value: '1', scaling: {} });
    }
    a.consumption = {
      targets,
      scaling: { allowed: false, max: '' },
      // Known or prepared spells can also be cast with a slot.
      spellSlot: s.slots || !uses || slot,
    };
    if (s.level > 0) a.visibility = { level: { min: s.level, max: null } };
    activities.push(a);
  }
  return { activities, notes };
}

/**
 * A species' or lineage's spells as dnd5e grants them: one ItemGrant per
 * character level (and kind of use), the spells always prepared, with the
 * uses a day or per rest the site gives, in the ability the site names or
 * lets the player choose. dnd5e's 2024 lineages are written this way.
 */
export function featureSpellGrants(
  ownerId: string,
  reading: AdditionalSpellsReading,
  ctx: FoundryExportContext,
  name: string,
): { advancement: AdvancementData[]; notes: string[] } {
  const notes = [...reading.notes];
  const groups = new Map<
    string,
    { level: number; use: FeatureSpell['use']; uuids: string[] }
  >();
  for (const s of reading.spells) {
    const linked = findInCompendium(ctx, 'spell', s.name);
    if (!linked) {
      notes.push(
        `${s.name} isn't in the world's compendia, so it isn't granted`,
      );
      continue;
    }
    const k = `${s.level}:${JSON.stringify(s.use)}`;
    const g = groups.get(k) ?? { level: s.level, use: s.use, uuids: [] };
    g.uuids.push(linked.uuid);
    groups.set(k, g);
  }
  const advancement = [...groups.values()].map((g, i) => {
    const uses = usesOf(g.use);
    const grant = itemGrant(
      ownerId,
      g.level,
      g.uuids.map((uuid) => ({ uuid })),
      name,
    );
    return {
      ...grant,
      _id: advId(ownerId, `grant:spell:${i}`, g.level),
      configuration: {
        ...(grant.configuration as object),
        spell: {
          ability: reading.ability,
          uses: {
            max: uses?.max ?? '',
            per: uses ? uses.recovery[0].period : '',
            requireSlot: false,
          },
          prepared: 2,
          method: 'spell',
        },
      },
    };
  });
  return { advancement, notes };
}
