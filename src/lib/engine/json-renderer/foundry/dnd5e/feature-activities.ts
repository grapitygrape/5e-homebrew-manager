// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/feature-activities.ts — what a character feature does,
 * as dnd5e activities, uses and a lasting effect.
 *
 * INTENT
 *   A feat, species trait, optional feature or background feature that
 *   `readFeatureText` finds rolling a save, dealing damage, healing, or
 *   simply being used ("As a Bonus Action", "once per Long Rest") gets one
 *   activity that does it, using up the item's uses when it has some, the
 *   way dnd5e's 2024 compendium writes its own. What it changes while you
 *   have it ("Darkvision with a range of 120 feet", "+2 to ranged attack
 *   rolls") is one effect that transfers to the character, in Foundry 14's
 *   shape (decision 42).
 *
 * REUSE NOTES
 *   - Pure. A writer merges what the record's own fields say (a feat's
 *     `senses`, `resist`) into the reading's `changes` first.
 */
import type { Roll } from '../read/dice.ts';
import type {
  FeatureChange,
  FeatureTemplate,
  FeatureTextReading,
} from '../read/feature-text.ts';
import {
  damageActivity,
  damagePart,
  healActivity,
  saveActivity,
  utilityActivity,
  type ActivityBase,
  type ActivityData,
  type EffectData,
} from './activities.ts';
import { stableId } from './ids.ts';
import { itemEffect, type EffectChange } from './item-effects.ts';

const SENSES = ['darkvision', 'blindsight', 'tremorsense', 'truesight'];

/** dnd5e's size keys. */
const SIZES: Record<string, string> = {
  tiny: 'tiny',
  small: 'sm',
  medium: 'med',
  large: 'lg',
  huge: 'huge',
};

/** One reading's lasting changes as dnd5e's effect changes. */
export function featureChanges(changes: FeatureChange[]): EffectChange[] {
  const out: EffectChange[] = [];
  for (const c of changes)
    switch (c.kind) {
      case 'sense':
        if (SENSES.includes(c.sense))
          out.push({
            key: `system.attributes.senses.ranges.${c.sense}`,
            value: String(c.range),
            type: 'upgrade',
          });
        break;
      case 'resist':
        for (const t of c.types)
          out.push({ key: 'system.traits.dr.value', value: t, type: 'add' });
        break;
      case 'hpPerLevel':
        out.push({
          key: 'system.attributes.hp.bonuses.level',
          value: String(c.amount),
          type: 'add',
        });
        break;
      case 'attackBonus':
        out.push({
          key: `system.rolls.attack.${c.weapons === 'ranged' ? 'rwak' : 'mwak'}.bonus`,
          value: `+${c.amount}`,
          type: 'add',
        });
        break;
      case 'acBonus':
        out.push({
          key: 'system.attributes.ac.bonus',
          value: `+${c.amount}`,
          type: 'add',
        });
        break;
      case 'saveAdvantage':
        for (const a of c.abilities)
          out.push({
            key: `system.abilities.${a}.save.roll.mode`,
            value: '1',
            type: 'add',
          });
        break;
      case 'concentrationAdvantage':
        out.push({
          key: 'system.attributes.concentration.roll.mode',
          value: '1',
          type: 'add',
        });
        break;
      case 'size':
        out.push({
          key: 'system.traits.size',
          value: SIZES[c.size] ?? c.size,
          type: 'override',
        });
        break;
      case 'speedBonus':
        out.push({
          key: 'system.attributes.movement.bonus',
          value: String(c.feet),
          type: 'add',
        });
        break;
      case 'checkAdvantage':
        for (const a of c.abilities)
          out.push({
            key: `system.abilities.${a}.check.roll.mode`,
            value: '1',
            type: 'add',
          });
        break;
      case 'speed':
        out.push({
          key: `system.attributes.movement.speeds.${c.mode}`,
          value: String(c.feet),
          type: 'upgrade',
        });
        break;
      case 'flag':
        out.push({
          key: `flags.dnd5e.${c.flag}`,
          value: c.value ?? 'true',
          type: 'add',
        });
        break;
      case 'speedEqual':
        out.push({
          key: `system.attributes.movement.speeds.${c.mode}`,
          value: '@attributes.movement.speed',
          type: 'upgrade',
        });
        break;
    }
  return out;
}

const RECOVERY = { lr: 'lr', sr: 'sr', initiative: 'initiative' } as const;

const custom = (formula: string, types: string[]) => ({
  number: null,
  denomination: null,
  bonus: '',
  types,
  custom: { enabled: true, formula },
  scaling: { number: 1 },
});

export interface FeatureData {
  activities: Record<string, ActivityData>;
  uses: { max: string; spent: number; recovery: Record<string, string>[] };
  effects: EffectData[];
}

/**
 * @param ownerId  the document's id (activity and effect ids derive from it)
 * @param name     the document's name, for its effect
 */
export function featureData(
  ownerId: string,
  name: string,
  r: FeatureTextReading,
): FeatureData {
  const uses = r.uses
    ? {
        max: r.uses.max,
        spent: 0,
        recovery: r.uses.recovery.map((p) => ({
          period: RECOVERY[p],
          type: 'recoverAll',
        })),
      }
    : { max: '', spent: 0, recovery: [] };

  const base: ActivityBase = {
    ownerId,
    activation: {
      type: r.activation?.type ?? (r.activation || r.uses ? '' : 'special'),
      value: r.activation ? 1 : null,
    },
  };
  const parts = (rolls: Roll[]) => rolls.map(damagePart);
  let act: ActivityData | null = null;
  if (r.save) {
    act = saveActivity(
      0,
      base,
      r.save.abilities,
      r.save.onSave,
      parts(r.save.damage),
      [],
    );
    const dc = r.save.dc;
    act.save = {
      ability: r.save.abilities,
      dc:
        dc && 'ability' in dc
          ? { calculation: dc.ability, formula: '' }
          : dc
            ? { calculation: '', formula: String(dc.value) }
            : { calculation: 'spellcasting', formula: '' },
    };
  } else if (r.healing)
    act = healActivity(
      0,
      base,
      r.healing.roll
        ? damagePart(r.healing.roll)
        : (custom(r.healing.formula ?? '', [
            r.healing.temp ? 'temphp' : 'healing',
          ]) as never),
    );
  else if (r.damage.length) act = damageActivity(0, base, parts(r.damage));
  else if (r.activation || r.uses) act = utilityActivity(0, base);

  if (act) {
    const activation = act.activation as Record<string, unknown>;
    if (r.activation?.condition) activation.condition = r.activation.condition;
    if (r.uses)
      (act.consumption as Record<string, unknown>).targets = [
        { type: 'itemUses', value: '1', target: '', scaling: {} },
      ];
    if (r.range != null)
      act.range = { override: false, units: 'ft', value: String(r.range) };
    if (r.template)
      (act.target as Record<string, unknown>).template = templateData(
        r.template,
      );
  }

  const changes = featureChanges(r.changes);
  const effects: EffectData[] = changes.length
    ? [itemEffect(ownerId, name, changes, true)]
    : [];
  // What lasts only while it's used: an effect its activity applies.
  const active = featureChanges(r.active ?? []);
  if (act && active.length) {
    const effect = {
      ...itemEffect(ownerId, name, active, false),
      _id: stableId(`${ownerId}:effect:active`),
    };
    effects.push(effect);
    act.effects = [{ _id: effect._id }];
  }
  // A shape to choose each time ("either a 15-foot Cone or a 30-foot
  // Line"): one activity per shape, named for it, as dnd5e writes them.
  const shapes = act && r.templateChoices?.length ? r.templateChoices : [];
  const activities = shapes.length
    ? shapes.map((t, i) => {
        const a = structuredClone(act!);
        a._id = i ? stableId(`${ownerId}:activity:${i}`) : act!._id;
        a.sort = i * 100000;
        a.name = t.type[0].toUpperCase() + t.type.slice(1);
        (a.target as Record<string, unknown>).template = templateData(t);
        return a;
      })
    : act
      ? [act]
      : [];
  return {
    activities: Object.fromEntries(activities.map((a) => [a._id, a])),
    uses,
    effects,
  };
}

const templateData = (t: FeatureTemplate) => ({
  contiguous: false,
  units: 'ft',
  type: t.type,
  size: String(t.size),
  ...(t.width != null && { width: String(t.width) }),
  ...(t.height != null && { height: String(t.height) }),
});
