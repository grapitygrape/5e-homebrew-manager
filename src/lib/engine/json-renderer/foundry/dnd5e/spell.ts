// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/spell.ts — a site spell as a dnd5e spell item.
 *
 * INTENT
 *   `readSpell` says what the spell does; this maps it to dnd5e's spell data:
 *   casting time, range, area and targets, duration, components and materials,
 *   school, and one activity per thing the spell does (an attack, a save, a
 *   heal, a damage roll, or a utility use), with conditions as effects the
 *   save or attack applies. A save after an attack rolls its own sentence's
 *   damage; healing may be Temporary Hit Points, a flat amount or a formula.
 *   Measured against the official 2014 and 2024 compendia.
 *
 * REUSE NOTES
 *   - Pure. The world's own spell properties (a setting's own subschool, say)
 *     come in through `ctx.world`; a property the world doesn't know is left
 *     out rather than failing the whole document.
 */
import type { Entity } from '../entity.ts';
import { readSpell, type SpellReading } from '../read/spell.ts';
import {
  attackActivity,
  conditionEffect,
  damageActivity,
  damagePart,
  healActivity,
  saveActivity,
  utilityActivity,
  type ActivityBase,
  type DamagePart,
  type ActivityData,
  type EffectData,
} from './activities.ts';
import { renderEntry } from '../../api/index.ts';
import { stableId } from './ids.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

/** The reader's note for higher-level text no field carries. */
const HIGHER_NOTE =
  'its higher-level text changes something other than its dice';

/** dnd5e has no Emanation area: a radius around the caster is the same template. */
const AREA: Record<string, string> = { emanation: 'radius' };

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function properties(
  r: SpellReading,
  raw: Entity,
  known: string[] | undefined,
): string[] {
  const out: string[] = [];
  if (r.components.vocal) out.push('vocal');
  if (r.components.somatic) out.push('somatic');
  if (r.components.material) out.push('material');
  if (r.duration.concentration) out.push('concentration');
  if (r.components.ritual) out.push('ritual');
  // Setting-specific subschools are spell properties in worlds that define them.
  for (const sub of Array.isArray(raw.subschools) ? raw.subschools : []) {
    const key = String(sub);
    if (known?.includes(key)) out.push(key);
  }
  return out;
}

/**
 * A heal activity's roll: Temporary Hit Points as their own type, a flat amount as a bonus with no dice, a formula
 * as a custom roll. dnd5e writes no dice and no scaling dice as null, which `DamagePart` doesn't spell out.
 */
function healPart(roll: NonNullable<SpellReading['healing']>): DamagePart {
  const part: Record<string, unknown> = { ...damagePart(roll) };
  if (roll.temp) part.types = ['temphp'];
  if (!roll.die) Object.assign(part, { number: null, denomination: null });
  if (roll.formula) part.custom = { enabled: true, formula: roll.formula };
  if (roll.scaling?.formula)
    part.scaling = {
      mode: roll.scaling.mode,
      number: null,
      formula: roll.scaling.formula,
    };
  return part as unknown as DamagePart;
}

/** A damage roll as a part; a flat amount ("200 Poison damage") as a bonus
 * with no dice, as dnd5e writes one. */
function damagePartOf(roll: SpellReading['damage'][number]): DamagePart {
  const part = damagePart(roll);
  return roll.die
    ? part
    : ({ ...part, number: null, denomination: null } as unknown as DamagePart);
}

function activities(
  r: SpellReading,
  id: string,
  effects: EffectData[],
  rules: string,
): ActivityData[] {
  const base: ActivityBase = {
    ownerId: id,
    activation: r.activation,
    spell: {
      scaling:
        r.level > 0 &&
        [...r.damage, ...(r.healing ? [r.healing] : [])].some((x) => x.scaling),
    },
  };
  const parts = r.damage.map(damagePartOf);
  const effectIds = effects.map((e) => e._id);
  const out: ActivityData[] = [];
  if (r.attack && r.weapon) {
    // A spell that makes a weapon: a weapon attack, at its range, with no
    // weapon's damage to add.
    const a = attackActivity(out.length, base, r.attack, 'weapon', parts);
    const range = r.weapon.range;
    out.push({
      ...a,
      attack: { ...(a.attack as object), ability: r.weapon.ability },
      damage: { ...(a.damage as object), includeBase: false },
      ...(range && {
        range: {
          override: true,
          units: 'ft',
          value: String(range.value),
        },
      }),
    });
  } else if (r.attack)
    out.push(attackActivity(out.length, base, r.attack, 'spell', parts));
  // With an attack, the save rolls what its own sentence does ("Hit or miss, … must succeed on a Dexterity saving
  // throw or take 2d6 Cold damage"). With nothing to roll, a save does nothing on a success: "none" (the 2024
  // compendium writes "half" there, which reads as half damage; 2026-12-14).
  const saveParts = r.attack ? r.saveDamage.map(damagePartOf) : parts;
  if (r.saves.length)
    out.push(
      saveActivity(
        out.length,
        base,
        r.firstSave.length ? r.firstSave : r.saves,
        saveParts.length ? r.onSave : 'none',
        saveParts,
        effectIds,
      ),
    );
  if (r.healing) out.push(healActivity(out.length, base, healPart(r.healing)));
  if (!out.length && parts.length)
    out.push(damageActivity(out.length, base, parts));
  if (!out.length) out.push(utilityActivity(out.length, base, effectIds));
  // A condition on a hit (no save): the attack applies it.
  if (r.attack && !r.saves.length && effectIds.length)
    out[0].effects = effectIds.map((_id) => ({ _id }));
  // Damage a later turn brings, as dnd5e's own walls and lingering spells write it: an activity of its own after
  // the casting ones, used when that turn comes, on the one creature it reaches, without spending a slot.
  for (const o of r.ongoing) {
    const special = o.activation === 'special';
    const when: ActivityBase = {
      ...base,
      activation: {
        type: o.activation,
        value: null,
        condition: special ? o.trigger : '',
      },
    };
    const oparts = o.rolls.map(damagePartOf);
    const a = o.attack
      ? attackActivity(out.length, when, o.attack, 'spell', oparts)
      : o.save.length
        ? saveActivity(out.length, when, o.save, o.onSave, oparts, [])
        : damageActivity(out.length, when, oparts);
    a.name = special ? 'Ongoing Damage' : LATER_NAME[o.activation];
    a.activation = { ...(a.activation as object), override: true };
    a.consumption = {
      targets: [],
      scaling: { allowed: false, max: '' },
      spellSlot: false,
    };
    a.duration = { ...(a.duration as object), override: true };
    if (special) {
      a.range = { override: true, units: 'any', special: '' };
      a.target = {
        prompt: true,
        override: true,
        template: { contiguous: false, units: 'ft', type: '' },
        affects: { choice: false, count: '1', type: 'creature' },
      };
    }
    out.push(a);
  }
  return out;
}

const LATER_NAME: Record<string, string> = {
  action: 'Action Damage',
  bonus: 'Bonus Action Damage',
  reaction: 'Reaction Damage',
};

/** A spell's document id (a journal's `{@spell}` link finds it). */
export const spellId = (source: string, name: string): string =>
  stableId(`spell:${source}:${name}`);

export function spellToFoundry(
  spell: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const r = readSpell(spell);
  const id = spellId(r.source, r.name);
  const notes = [...r.notes];
  const statuses = ctx.world?.statuses;
  const effects = r.conditions
    .filter((c) => {
      const ok = !statuses || statuses.includes(c);
      if (!ok) notes.push(`the world has no "${c}" condition`);
      return ok;
    })
    .map((c) => conditionEffect(id, c, ctx.world?.statusIcons?.[c]));

  const higher = r.higher.length ? renderEntry(r.higher, 'foundry') : '';
  // dnd5e's 2024 spells write an area a higher slot makes larger as a formula on the level; its 2014 spells keep the
  // printed size, so a 2014 spell's larger area stays in its text, for the model.
  const sizeFormula = ctx.rules === '2024' ? r.area?.sizeFormula : undefined;
  if (r.higherBySizeOnly && !sizeFormula) notes.push(HIGHER_NOTE);
  const template = r.area
    ? {
        type: AREA[r.area.shape] ?? r.area.shape,
        size: sizeFormula ?? String(r.area.size),
        ...(r.area.width != null && { width: String(r.area.width) }),
        ...(r.area.height != null && { height: String(r.area.height) }),
        units: 'ft',
        count: '',
        contiguous: false,
        stationary: false,
      }
    : {
        type: '',
        units: 'ft',
        count: '',
        contiguous: false,
        stationary: false,
      };

  const data = {
    _id: id,
    name: r.name,
    type: 'spell',
    ...(ctx.img?.spell?.(r) && { img: ctx.img.spell(r) }),
    system: {
      description: {
        value: renderEntry(r.entries, 'foundry') + higher,
        chat: '',
      },
      source: {
        book: ctx.source.abbreviation || ctx.source.json,
        page: r.page != null ? String(r.page) : '',
        custom: '',
        rules: ctx.rules,
        revision: 1,
        license: '',
      },
      activation: r.activation,
      duration: {
        value:
          r.duration.formula ??
          (r.duration.value != null ? String(r.duration.value) : ''),
        units: r.duration.units,
      },
      target: {
        affects: {
          type: r.target.type ?? '',
          count: r.target.count,
          choice: false,
          special: '',
        },
        template,
      },
      range: {
        value: r.range.value != null ? String(r.range.value) : '',
        units: r.range.units,
        special: r.range.special,
      },
      uses: { max: '', recovery: [], spent: 0 },
      level: r.level,
      school: r.school ?? '',
      properties: properties(r, spell, ctx.world?.spellProperties),
      materials: {
        value: r.materials.text,
        consumed: r.materials.consumed,
        cost: r.materials.costGp,
        supply: 0,
      },
      activities: Object.fromEntries(
        activities(r, id, effects, ctx.rules).map((a) => [a._id, a]),
      ),
      identifier: slug(r.name),
      method: 'spell',
      prepared: 0,
    },
    effects,
    flags: {
      [FLAG_SCOPE]: { source: r.source, name: r.name, exporter: 'spell@1' },
    },
  };
  return { name: r.name, data, notes };
}

/** Where an exported document says what it came from. The bridge's id: always installed where exports land. */
export const FLAG_SCOPE = 'foundry-homebrew-bridge';
