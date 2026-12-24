// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-bonuses.ts — what an item does for whoever carries
 * it: bonuses to AC, saves and spells, ability scores it sets or raises,
 * damage and conditions it protects against, speeds it grants.
 *
 * INTENT
 *   5etools keeps these as fields (`bonusAc`, `ability`, `resist`,
 *   `modifySpeed`…) beside the text that describes them. This reads the
 *   fields into one shape, so a writer (dnd5e's active effects, say) maps
 *   each to its own keys. What only the text gives (senses, advantage), or
 *   limits ("against ranged attacks"), is a model's to read.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data.
 *   - Armor's and a weapon's own bonus (`bonusAc` on armor or a shield,
 *     `bonusWeapon`) is the item's magic bonus, read by `read/item.ts`, not
 *     a bonus to its wearer; this leaves them out.
 *   - A damage type in both `resist` and `immune` is only a resistance: a
 *     lasting immunity would make the resistance pointless, so it comes for
 *     a time or at a later stage ("a Magic action to give yourself
 *     Immunity … for 10 minutes").
 *   - A choice ("resistance to one damage type of your choice") isn't a
 *     fixed bonus: it goes to `notes`.
 */
import type { Entity } from '../entity.ts';
export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type SpeedMode = 'walk' | 'burrow' | 'climb' | 'fly' | 'swim';

export interface ItemBonuses {
  /**
   * The bonuses apply when the item is used up (a potion drunk), not while
   * it's carried.
   */
  used: boolean;
  /** Added to Armor Class (not armor's or a shield's own bonus). */
  ac?: number;
  save?: number;
  check?: number;
  /** Added to the saves that keep concentration. */
  concentration?: number;
  /** Added to the proficiency bonus itself. */
  proficiency?: number;
  spellAttack?: number;
  spellDc?: number;
  /** A score the item sets, unless the wearer's is already higher. */
  abilitySet: Partial<Record<Ability, number>>;
  /** A score the item adds to. */
  abilityAdd: Partial<Record<Ability, number>>;
  resist: string[];
  immune: string[];
  vulnerable: string[];
  conditionImmune: string[];
  /** Speeds it grants: a number of feet, or the same as another speed. */
  speedSet: Partial<Record<SpeedMode, number>>;
  speedEqual: Partial<Record<SpeedMode, SpeedMode>>;
  /** Added to each speed named ('*' for every speed). */
  speedAdd: Partial<Record<SpeedMode | '*', number>>;
  speedMultiply: Partial<Record<SpeedMode | '*', number>>;
  notes: string[];
}

const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** "+1", "-2", 3 → a number; anything else → undefined. */
function bonus(v: unknown): number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && /^[+-]?\d+$/.test(v.trim())) return Number(v);
  return undefined;
}

/** A damage or condition list: its plain names, and a note for each choice. */
function names(v: unknown, what: string, notes: string[]): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    if (typeof x === 'string') out.push(x.toLowerCase());
    else if (x && typeof x === 'object' && 'choose' in x)
      notes.push(`${what}: a choice, which needs the user to pick`);
    else notes.push(`${what}: an entry that isn't a plain name`);
  }
  return out;
}

const ARMOR = /^(LA|MA|HA|S)(\||$)/;

export function readItemBonuses(rec: Entity): ItemBonuses {
  const notes: string[] = [];
  const armor = ARMOR.test(String(rec.type ?? ''));
  const out: ItemBonuses = {
    used:
      /^P(\||$)/.test(String(rec.type ?? '')) ||
      (Array.isArray(rec.miscTags) && rec.miscTags.includes('CNS')),
    ...(!armor && bonus(rec.bonusAc) != null && { ac: bonus(rec.bonusAc) }),
    ...(bonus(rec.bonusSavingThrow) != null && {
      save: bonus(rec.bonusSavingThrow),
    }),
    ...(bonus(rec.bonusAbilityCheck) != null && {
      check: bonus(rec.bonusAbilityCheck),
    }),
    ...(bonus(rec.bonusSpellAttack) != null && {
      spellAttack: bonus(rec.bonusSpellAttack),
    }),
    ...(bonus(rec.bonusSpellSaveDc) != null && {
      spellDc: bonus(rec.bonusSpellSaveDc),
    }),
    ...(bonus(rec.bonusSavingThrowConcentration) != null && {
      concentration: bonus(rec.bonusSavingThrowConcentration),
    }),
    ...(bonus(rec.bonusProficiencyBonus) != null && {
      proficiency: bonus(rec.bonusProficiencyBonus),
    }),
    abilitySet: {},
    abilityAdd: {},
    resist: names(rec.resist, 'resistance', notes),
    immune: names(rec.immune, 'immunity', notes),
    vulnerable: names(rec.vulnerable, 'vulnerability', notes),
    conditionImmune: names(rec.conditionImmune, 'condition immunity', notes),
    speedSet: {},
    speedEqual: {},
    speedAdd: {},
    speedMultiply: {},
    notes,
  };
  out.immune = out.immune.filter((t) => !out.resist.includes(t));
  if (rec.bonusSpellDamage != null)
    notes.push("a bonus to spell damage isn't exported yet");

  const ab = rec.ability as Record<string, unknown> | undefined;
  if (ab && typeof ab === 'object') {
    const stat = (ab.static ?? {}) as Record<string, unknown>;
    for (const a of ABILITIES) {
      if (typeof stat[a] === 'number') out.abilitySet[a] = stat[a] as number;
      if (typeof ab[a] === 'number') out.abilityAdd[a] = ab[a] as number;
    }
    if (ab.choose)
      notes.push('ability scores: a choice, which needs the user to pick');
  }

  const sp = rec.modifySpeed as
    Record<string, Record<string, unknown>> | undefined;
  if (sp && typeof sp === 'object') {
    for (const [mode, v] of Object.entries(sp.static ?? {}))
      if (typeof v === 'number') out.speedSet[mode as SpeedMode] = v;
    for (const [mode, v] of Object.entries(sp.equal ?? {}))
      if (typeof v === 'string')
        out.speedEqual[mode as SpeedMode] = v as SpeedMode;
    for (const [mode, v] of Object.entries(sp.bonus ?? {}))
      if (typeof v === 'number') out.speedAdd[mode as SpeedMode] = v;
    for (const [mode, v] of Object.entries(sp.multiply ?? {}))
      if (typeof v === 'number') out.speedMultiply[mode as SpeedMode] = v;
  }
  return out;
}
