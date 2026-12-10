/**
 * lib/facts.js — the facts of a Foundry document that can be set beside the
 * same facts read from a 5etools entry, so the manager can show where the two
 * differ. Only what both sides can state is read; prose is left alone.
 *
 * PURE: takes a `toObject()` and returns plain data, no Foundry globals. The
 * keys are dnd5e's (`evo`, `veryRare`), so the file side converts to them.
 *
 * Shapes are dnd5e 6.1.0's. Activities may be an id-keyed object or an array,
 * and Sets arrive as arrays. A spell keeps its activation, range and duration
 * on the item. A feat has none (its sheet reads the first activity's), so for
 * a feat the first activity's blocks are read.
 */

import { PLACEHOLDER_IMGS, normalizeFormula } from './vocab.js';

/** Inline rolls in a description: `[[/damage 1d8 fire]]`, `[[/r 2d4]]`. */
const INLINE_ROLL = /\[\[\/(?:damage|r|roll)\s+([^\]]+)\]\]/g;

/** Range units that take no number. */
const RANGE_WORDS = new Set(['self', 'touch', 'spec', 'any']);
/** Duration units that take no number. */
const DURATION_WORDS = new Set(['inst', 'perm', 'spec', 'disp', 'dstr']);


/** @param {unknown} value */
const list = (value) => (value ? [...value] : []);

/** @param {unknown} value */
const isSet = (value) => value !== undefined && value !== null && String(value).trim() !== '';

/** @param {string[]} values */
const sortedUnique = (values) => [...new Set(values)].sort();

/**
 * A damage part's formula: the custom one, else `NdM` plus any bonus.
 * @param {any} part dnd5e DamageData
 * @returns {string | undefined}
 */
export function partFormula(part) {
  if (!part) return undefined;
  if (part.custom?.enabled) {
    return isSet(part.custom.formula) ? normalizeFormula(part.custom.formula) : undefined;
  }
  if (!part.number || !part.denomination) return undefined;
  const bonus = isSet(part.bonus) ? `+${part.bonus}` : '';
  return normalizeFormula(`${part.number}d${part.denomination}${bonus}`);
}

/**
 * dnd5e `system.uses` as the `'3/lr'` string a file states. Undefined when
 * there's no maximum. With no recovery period the maximum stands alone.
 * @param {{ max?: unknown, recovery?: { period?: string }[] } | undefined} uses
 * @returns {string | undefined}
 */
export function formatUses(uses) {
  if (!uses || !isSet(uses.max)) return undefined;
  const max = normalizeFormula(String(uses.max));
  const period = list(uses.recovery)[0]?.period;
  return period ? `${max}/${period}` : max;
}

/**
 * `60 ft`, `self`; a unit that takes a number needs one.
 * @param {{ value?: unknown, units?: string } | undefined} block
 * @param {Set<string>} words units that stand alone
 * @returns {string | undefined}
 */
function valueUnits(block, words) {
  const units = block?.units;
  if (!units) return undefined;
  if (words.has(units) || !isSet(block.value)) return units;
  return `${block.value} ${units}`;
}

/**
 * The formula of every inline roll in a description.
 * @param {string} html
 * @returns {string[]} normalized formulas
 */
function inlineFormulas(html) {
  const out = [];
  for (const [, body] of String(html ?? '').matchAll(INLINE_ROLL)) {
    const named = body.match(/formula=(?:"([^"]*)"|(\S+))/);
    const formula = named ? (named[1] ?? named[2]) : body.trim().split(/\s+/)[0];
    if (formula) out.push(normalizeFormula(formula));
  }
  return out;
}

/**
 * @param {any} doc a Foundry document's `toObject()`
 * @returns {import('../../../src/lib/engine/foundry/types.ts').Facts}
 */
export function factsFromFoundry(doc) {
  const system = doc?.system ?? {};
  const type = doc?.type;
  const isSpell = type === 'spell';

  const rawActivities = system.activities;
  const activities = !rawActivities
    ? []
    : (Array.isArray(rawActivities) ? rawActivities : Object.values(rawActivities)).filter(Boolean);

  const damage = [];
  const damageTypes = [];
  const saves = [];
  let anyScaling = false;
  /** @param {any} part */
  const scales = (part) => part?.scaling?.mode === 'whole' || part?.scaling?.mode === 'half';
  for (const activity of activities) {
    for (const part of list(activity.damage?.parts)) {
      const formula = partFormula(part);
      if (formula) damage.push(formula);
      damageTypes.push(...list(part.types));
      if (scales(part)) anyScaling = true;
    }
    // A heal activity keeps its one part in `healing`, not `damage.parts`.
    if (scales(activity.healing)) anyScaling = true;
    saves.push(...list(activity.save?.ability));
  }

  const inActivities = new Set(damage);
  const textDamage = inlineFormulas(system.description?.value).filter((f) => !inActivities.has(f));

  const level = isSpell && typeof system.level === 'number' ? system.level : undefined;
  const base = system.damage?.base;
  const baseFormula = partFormula(base);
  const baseTypes = list(base?.types).join(' ');
  const versatile = partFormula(system.damage?.versatile);

  const img = String(doc?.img ?? '').trim();
  const cast = isSpell ? system : type === 'feat' ? activities[0] : undefined;
  // dnd5e 6.1 keeps rarity as a set, `rarities`; older versions as `rarity`.
  const rarities = list(system.rarities).filter((r) => typeof r === 'string' && r);
  const rarity = rarities.length
    ? rarities.sort().join(', ')
    : typeof system.rarity === 'string' && system.rarity
      ? system.rarity
      : undefined;
  const bonus = isSet(system.magicalBonus) ? Number(system.magicalBonus) : undefined;
  const activationType = cast?.activation?.type;
  const properties = list(system.properties);

  return {
    img: PLACEHOLDER_IMGS.includes(img) ? '' : img,
    level,
    school: isSpell && system.school ? system.school : undefined,
    activation:
      activationType ? `${activationType}:${cast.activation.value ?? 1}` : undefined,
    range: valueUnits(cast?.range, RANGE_WORDS),
    duration: valueUnits(cast?.duration, DURATION_WORDS),
    concentration: isSpell ? properties.includes('concentration') : undefined,
    damage: sortedUnique(damage),
    textDamage: sortedUnique(textDamage),
    damageTypes: sortedUnique(damageTypes),
    saves: sortedUnique(saves),
    scales: isSpell && level >= 1 ? anyScaling : undefined,
    activities: activities.map((a) => a.type).filter(Boolean).sort(),
    properties: sortedUnique(properties),
    unmapped: [],
    rarity,
    attunement: typeof system.attunement === 'string' ? system.attunement === 'required' : undefined,
    magicalBonus: Number.isFinite(bonus) ? bonus : undefined,
    baseDamage: baseFormula ? `${baseFormula}${baseTypes ? ` ${baseTypes}` : ''}` : undefined,
    versatile,
    uses: formatUses(system.uses),
  };
}
