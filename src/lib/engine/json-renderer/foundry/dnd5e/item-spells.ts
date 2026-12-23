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
import type { Entity } from '../entity.ts';
import {
  textPays,
  type ItemSpell,
  type ItemSpellsReading,
} from '../read/item-spells.ts';
import { costsOutside } from '../read/item-text.ts';
import { waitsFor } from '../read/item.ts';
import { activity, type ActivityData } from './activities.ts';
import { linkSpell } from './feature-spells.ts';
import {
  spending,
  spendingOwn,
  spendsOwnUses,
  unreadNotes,
  usesOf as usesFor,
} from './item-text.ts';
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
        : [{ period: use.back ?? RECOVERY[use.period], type: 'recoverAll' }],
  };
}

export interface ItemSpellActivities {
  activities: ActivityData[];
  /** The item's own uses, when its spells share them and it has no charges. */
  uses?: Uses;
  notes: string[];
  /** The spell each casts, by the activity's id. */
  of: Map<string, ItemSpell>;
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
        u.back === limited[0].back &&
        (!u.each || limited.length === 1),
    );
  const out: ItemSpellActivities = { activities, notes, of: new Map() };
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
    // "0 charges" is free.
    const takes =
      u.kind === 'charges'
        ? u.cost
        : u.kind === 'uses'
          ? pooled || (charges && u.whole)
            ? 1
            : charges && u.cost
          : 0;
    if (takes)
      targets.push({
        type: 'itemUses',
        value: String(takes),
        target: '',
        ...(s.upcast && { scaling: { mode: 'amount', formula: '' } }),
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
      scaling: s.upcast
        ? {
            allowed: true,
            max: s.upcast.max ? `min(@item.uses.value,${s.upcast.max})` : '',
          }
        : { allowed: false, max: '' },
      spellSlot: true,
    };
    activities.push(a);
    out.of.set(a._id, s);
  }
  return out;
}

/** What an item's activities and uses are when its spells are settled. */
interface Counted {
  activities: Record<string, ActivityData>;
  uses?: Uses;
}

/** The note on a use of the caster's no recovery period brings back. */
const waitNote = (spell: string, waits: string): string =>
  `${waitsFor(`casting ${spell}`, waits)}, which dnd5e can't time: its use doesn't come back by itself`;

const isFree = (a: ActivityData | undefined): boolean =>
  !!a &&
  !(a.uses as { max?: string } | undefined)?.max &&
  !(a.consumption as { targets?: unknown[] } | undefined)?.targets?.length;

/**
 * The spells left free though their text limits them. One the item's own
 * count is for spends it (it has as many, and nothing else spends them);
 * else each counts its own. Several that share a limit the item doesn't count,
 * and those whose limit wasn't understood, are noted with the sentence, so
 * none is free without a word. `stated`: the item's count is one its text
 * gives, not its record's; it goes when it was only its spells'.
 */
export function settleCasts(
  rec: Entity,
  of: ReadonlyMap<string, ItemSpell>,
  item: {
    activities: Record<string, ActivityData>;
    uses: Uses | undefined;
    stated: boolean;
    /** A consumable is used up, whatever its text says can be done after. */
    consumed: boolean;
    notes: string[];
  },
): Counted & { notes: string[] } {
  const activities = { ...item.activities };
  const notes: string[] = [];
  const free = [...of].filter(([id]) => isFree(activities[id]));
  const limited = free.filter(([, s]) => s.limit && !item.consumed);
  const said = new Map<string, string[]>();
  const tell = (s: ItemSpell, quote: string) =>
    said.set(quote, [...(said.get(quote) ?? []), s.name]);
  for (const [, s] of free) {
    const quote = item.consumed ? (s.limit?.quote ?? s.unsaid) : s.unsaid;
    if (quote) tell(s, quote);
  }

  let uses = item.uses;
  const groups = new Set(limited.map(([, s]) => s.limit!.quote));
  const [first] = limited;
  const back = uses?.recovery?.[0]?.period;
  const its =
    groups.size === 1 &&
    (!first[1].limit!.shared ||
      first[1].limit!.shared.length === limited.length) &&
    (limited.length === 1 || !!first[1].limit!.shared) &&
    uses?.max === String(first[1].limit!.max) &&
    (!back || back === first[1].limit!.period) &&
    !Object.values(activities).some(spendsOwnUses);
  if (its) {
    const { limit } = first[1];
    for (const [id] of limited) activities[id] = spending(activities[id], 1);
    // Its record doesn't say when it comes back, the text does.
    if (!back && limit!.period) uses = usesFor(limit!) as Uses;
    if (limit!.waits && !item.notes.some((n) => n.includes(limit!.waits!)))
      notes.push(waitNote(first[1].name, limit!.waits));
  } else
    for (const [id, s] of limited) {
      const limit = s.limit!;
      if (limit.shared) {
        tell(s, limit.quote);
        continue;
      }
      activities[id] = spendingOwn(activities[id], limit);
      if (limit.waits) notes.push(waitNote(s.name, limit.waits));
    }
  for (const [quote, names] of said)
    notes.push(
      ...unreadNotes([
        { what: `what casting ${names.join(' or ')} takes`, quote },
      ]),
    );
  // A count that was only for what now counts its own.
  if (
    !its &&
    item.stated &&
    limited.some(([id]) => !isFree(activities[id])) &&
    uses?.max &&
    !Object.values(activities).some(spendsOwnUses) &&
    !costsOutside(
      rec,
      [...item.notes, ...notes, ...limited.map(([, s]) => s.limit!.quote)].join(
        ' ',
      ),
    ).length
  )
    uses = { max: '', spent: 0, recovery: [] };
  return { activities, uses, notes };
}

/** The spells a "what casting … takes" note is about. */
const UNSAID = /^left to the model, for what casting (.+?) takes code can't/;

/** Whether such a note is answered: none of its spells is still free, once
 * the file's side data has brought its own casts. */
export function castNoteGone(
  note: string,
  ctx: FoundryExportContext,
  activities: unknown,
): boolean {
  const names = UNSAID.exec(note)?.[1].split(' or ');
  if (!names) return false;
  const all = Object.values((activities ?? {}) as Record<string, ActivityData>);
  return !names.some((name) => {
    const uuid = linkSpell(ctx, { name })?.uuid;
    return all.some(
      (a) =>
        a.type === 'cast' &&
        (!uuid || (a.spell as { uuid?: string } | undefined)?.uuid === uuid) &&
        isFree(a),
    );
  });
}

/**
 * The casts side data gives with no cost at all, where the text has one and
 * so does ours: the site's own takes ours (2026-12-22), a creator's stays
 * as written. Changes `theirs`; returns the notes.
 */
export function sideDataCastCosts(
  theirs: Record<string, unknown>[],
  ours: Record<string, unknown>[],
  ctx: FoundryExportContext,
  rec: Entity,
  item: { site: boolean; counts: boolean },
): string[] {
  const uuidOf = (a: Record<string, unknown>) =>
    (a.spell as { uuid?: string } | undefined)?.uuid;
  return theirs.flatMap((a) => {
    if (a.type !== 'cast' || !uuidOf(a) || !isFree(a as ActivityData))
      return [];
    const mine = ours.find(
      (o) =>
        o.type === 'cast' &&
        uuidOf(o) === uuidOf(a) &&
        !isFree(o as ActivityData) &&
        (item.counts || !spendsOwnUses(o as ActivityData)),
    );
    const name = ctx.world?.compendium?.find((c) => c.uuid === uuidOf(a))?.name;
    if (!mine || !name || !textPays(rec, name)) return [];
    if (!item.site)
      return [
        `side data: its cast of ${name} takes nothing, though the text gives it a cost or a limit; left as its creator wrote it`,
      ];
    const { targets, scaling } = mine.consumption as Record<string, unknown>;
    a.consumption = { ...(a.consumption as object), targets, scaling };
    if (mine.uses) a.uses = mine.uses;
    return [
      `side data: its cast of ${name} takes nothing, though the text gives it a cost or a limit; ours is added`,
    ];
  });
}
