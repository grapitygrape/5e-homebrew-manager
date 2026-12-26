// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/item-spells.ts — an item's spells as dnd5e cast activities.
 *
 * INTENT
 *   As dnd5e's own magic items have it: one cast activity per spell the item
 *   casts, linking the spell in the world's compendia (decision 38), with the
 *   charges it costs, the uses it has and the level it casts at. The caster
 *   needs no components to cast from an item.
 *
 * REUSE NOTES
 *   - Pure. The item writer (`item.ts`) calls `itemSpellActivities` and adds
 *     what it returns: the activities, and `uses` for an item that has no
 *     charges of its own but whose spells share uses ("1/day").
 *   - A cast activity has to name a spell document: the world's compendium
 *     spell, else the file's own spell in the export's Spells compendium
 *     (`linkSpell`, as features do). A spell neither has gets a plain
 *     button with the same cost (`withoutSpell`) and a line in `notes`; when
 *     the export copies instead of linking, every spell is left out.
 */
import type { ItemSpell, ItemSpellsReading } from '../read/item-spells.ts';
import { activity, type ActivityData } from './activities.ts';
import { linkSpell, withoutSpell } from './feature-spells.ts';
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
    if (!linked) notes.push(`${s.name} isn't in the world's compendia`);
    const a = activity('cast', first + activities.length, {
      ownerId: itemId,
      activation: {
        // Drinking a potion is a Bonus Action under the 2024 rules.
        type: reading.potion && ctx.rules === '2024' ? 'bonus' : 'action',
        value: null,
      },
    });
    delete a.effects;
    a.spell = {
      uuid: linked?.uuid ?? null,
      // A cantrip has no level to cast it at.
      level: s.level || linked?.level ? String(s.level ?? linked?.level) : null,
      properties: WITHOUT,
      spellbook: true,
      ability: s.ability ?? '',
      challenge: { attack: null, save: null, override: false },
    };
    const targets: Record<string, unknown>[] = [];
    const u = s.use;
    // "0 charges" is free.
    const takes =
      u.kind === 'charges'
        ? u.cost
        : u.kind === 'uses'
          ? pooled || (charges && u.whole)
            ? 1
            : 0
          : 0;
    if (takes)
      targets.push({
        type: 'itemUses',
        value: String(takes),
        target: '',
      });
    if (u.kind === 'uses' && !pooled && !(charges && u.whole)) {
      a.uses = { ...usesOf(u), max: String(u.uses) };
      targets.push({ type: 'activityUses', value: '1', scaling: {} });
    } else if (u.kind === 'resource')
      notes.push(
        `${s.name}: paid from ${u.resource || 'a resource'}, which dnd5e has no place for`,
      );
    a.consumption = {
      targets,
      scaling: { allowed: false, max: '' },
      spellSlot: true,
    };
    activities.push(linked ? a : withoutSpell(a, s.name));
  }
  return out;
}
