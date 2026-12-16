// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-spells.ts — an item's spells as dnd5e cast activities.
 *
 * INTENT
 *   As dnd5e's own magic items have it: one cast activity per spell the item
 *   casts, linking the spell in the world's compendia (decision 38), with the
 *   charges it costs, the uses it has, the level it casts at and the save DC
 *   or attack bonus the item sets. The caster needs no components to cast
 *   from an item.
 *
 * REUSE NOTES
 *   - Pure. The item writer (`item.ts`) calls `itemSpellActivities` and adds
 *     what it returns: the activities, and `uses` for an item that has no
 *     charges of its own but whose spells share uses ("1/day").
 *   - A cast activity has to name a spell document: the world's compendium
 *     spell, else the file's own spell in the export's Spells compendium
 *     (`linkSpell`, as features do). A spell neither has (or every spell,
 *     when the export copies instead of linking) is left out and listed in
 *     `notes`.
 */
import type { ItemSpell, ItemSpellsReading } from '../read/item-spells.ts';
import { activity, type ActivityData } from './activities.ts';
import { linkSpell } from './feature-spells.ts';
import { linksOn } from './links.ts';
import type { FoundryExportContext } from './types.ts';

/** The components an item's caster does without. */
const WITHOUT = ['vocal', 'somatic', 'material'];

const RECOVERY = { day: 'dawn', rest: 'sr' } as const;

type Uses = { max: string; spent: number; recovery: Record<string, string>[] };

function usesOf(use: Extract<ItemSpell['use'], { kind: 'uses' }>): Uses {
  return {
    max: String(use.uses),
    spent: 0,
    recovery:
      use.period === 'limited'
        ? []
        : [{ period: RECOVERY[use.period], type: 'recoverAll' }],
  };
}

export interface ItemSpellActivities {
  activities: ActivityData[];
  /** The item's own uses, when its spells share them and it has no charges. */
  uses?: Uses;
  notes: string[];
}

/**
 * @param itemId   the item's document id (activity ids derive from it)
 * @param first    the number of activities the item already has
 * @param charges  whether the item has charges of its own (its `uses`)
 */
export function itemSpellActivities(
  itemId: string,
  reading: ItemSpellsReading,
  ctx: FoundryExportContext,
  first = 0,
  charges = false,
): ItemSpellActivities {
  const notes = [...reading.notes];
  const activities: ActivityData[] = [];
  const limited = reading.spells.flatMap((s) =>
    s.use.kind === 'uses' ? [s.use] : [],
  );
  // One pool on the item: no charges, and every limited spell shares it
  // (or there is only one).
  const pooled =
    !charges &&
    limited.length > 0 &&
    limited.every(
      (u) =>
        u.uses === limited[0].uses &&
        u.period === limited[0].period &&
        (!u.each || limited.length === 1),
    );
  const out: ItemSpellActivities = { activities, notes };
  if (pooled) out.uses = usesOf(limited[0]);

  if (!linksOn(ctx)) {
    if (reading.spells.length)
      notes.push(
        "its spells aren't cast from it: copying instead of linking leaves a cast activity no spell to name",
      );
    return out;
  }
  for (const s of reading.spells) {
    // The world's compendia first, else the export's own Spells compendium
    // when the file holds the spell (a homebrew staff's own spells).
    const linked = linkSpell(ctx, s);
    if (!linked) {
      notes.push(`${s.name} isn't in the world's compendia`);
      continue;
    }
    const a = activity('cast', first + activities.length, {
      ownerId: itemId,
      activation: {
        // Drinking a potion is a Bonus Action under the 2024 rules.
        type:
          reading.bonusAction || (reading.potion && ctx.rules === '2024')
            ? 'bonus'
            : 'action',
        value: null,
      },
    });
    delete a.effects;
    const override = s.dc != null || s.attack != null;
    a.spell = {
      uuid: linked.uuid,
      // A cantrip has no level to cast it at.
      level: s.level || linked.level ? String(s.level ?? linked.level) : null,
      properties: WITHOUT,
      spellbook: true,
      ability: '',
      challenge: {
        attack: s.attack ?? null,
        save: s.dc ?? null,
        override,
      },
    };
    const targets: Record<string, unknown>[] = [];
    const u = s.use;
    if (u.kind === 'charges' || (u.kind === 'uses' && pooled))
      targets.push({
        type: 'itemUses',
        value: String(u.kind === 'charges' ? u.cost : 1),
        target: '',
        ...(s.upcast && { scaling: { mode: 'amount', formula: '' } }),
      });
    else if (u.kind === 'uses') {
      a.uses = { ...usesOf(u), max: String(u.uses) };
      targets.push({ type: 'activityUses', value: '1', scaling: {} });
    } else if (u.kind === 'resource')
      notes.push(
        `${s.name}: paid from ${u.resource || 'a resource'}, which dnd5e has no place for`,
      );
    a.consumption = {
      targets,
      scaling: s.upcast
        ? {
            allowed: true,
            max: s.upcast.max ? `min(@item.uses.value,${s.upcast.max})` : '',
          }
        : { allowed: false, max: '' },
      spellSlot: true,
    };
    activities.push(a);
  }
  return out;
}
