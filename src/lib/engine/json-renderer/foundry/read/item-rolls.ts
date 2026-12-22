// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-rolls.ts — the attacks an item that isn't a weapon
 * helps with: bracers for a bow, wraps for fists, a ring for any melee
 * weapon.
 *
 * INTENT
 *   A record's `bonusWeapon`, `bonusWeaponAttack` and `bonusWeaponDamage` say
 *   how much; on a weapon that is the weapon's own bonus (`read/item.ts`).
 *   On anything else only the text says which rolls it's for: "a +2 bonus to
 *   damage rolls made with longbows and shortbows". This reads that.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data.
 *   - Only the rules' set phrases for whose attacks they are. A bonus for
 *     something else ("made with it", of a rod that is also a mace) is noted
 *     and left out.
 */
import type { Entity } from '../entity.ts';
import { settled, statements, type BonusLimit } from './bonus-limit.ts';

/** Which attacks a bonus is for. */
export type RollsFor =
  /** Unarmed strikes, and natural weapons where it says so. */
  | { of: 'unarmed'; natural: boolean }
  /** Any attack, or only melee or ranged ones, or only with a weapon. */
  | { of: 'attacks'; range?: 'melee' | 'ranged'; weapon: boolean }
  /** Those made with some weapons: melee or ranged ones, or by name. */
  | {
      of: 'weapons';
      kind?: 'melee' | 'ranged';
      names?: string[];
      range?: 'melee' | 'ranged';
    };

export interface ItemRolls {
  bonus: number;
  attack: boolean;
  damage: boolean;
  for: RollsFor;
  limit: BonusLimit | null;
}

const number = (v: unknown): number =>
  /^[+-]?\d+$/.test(String(v ?? '').trim()) ? Number(v) : 0;

const RANGE = '(melee|ranged)';
/** "…of your unarmed strikes", "…made with unarmed strikes and natural
 * weapons". */
const UNARMED =
  /^ (?:of|with|for|(?:you )?ma[dk]e with) (?:(?:the|any|all|your|of) )*unarmed strikes?(?: and (natural weapons))?/i;
/** "…for melee weapon attacks", "…on ranged attacks made with such weapons". */
const ATTACKS = new RegExp(
  `^ (?:of|with|for|on|made with) (?:(?:any|all|your) )*${RANGE} (weapon )?attacks?(?: (?:you )?ma[dk]e with ([^.;,]+))?`,
  'i',
);
/** "…made with ranged weapons". */
const KIND = new RegExp(
  `^ (?:(?:you )?ma[dk]e )?with (?:(?:any|all|your) )*${RANGE} weapons?\\b`,
  'i',
);
/** "…made with longbows and shortbows", not "with this dagger". */
const NAMED =
  /^ (?:(?:you )?ma[dk]e )?with (?:(?:any|all|an?) )*(?!it\b|its\b|them\b|the\b|th[ei]s\w*\b|your\b)([^.;,]+)/i;
/** "You gain a +1 bonus to weapon attack and damage rolls": no more said. */
const NO_MORE =
  /^(?:$|[.,;]| (?:and AC|for|while|when|if|until|as long as|against)\b)/i;
const YOU = /\byou(?:['’]\w+)? (?:also )?(?:gain|have|get|receive)\b[^.]*$/i;
/** What "such weapons" are, earlier in the sentence. */
const SUCH =
  /\bproficien\w+ with (?:the )?([\w ,'’-]+?),? (?:and|which) (?:you|gain)/i;

/** "Longbows and shortbows" → longbow, shortbow. */
const list = (words: string): string[] =>
  words
    .toLowerCase()
    .replace(/\b(?:the|an?|weapons?)\b/g, ' ')
    .split(/,|\band\b|\bor\b/)
    .map((w) => w.trim().replace(/s$/, ''))
    .filter(Boolean);

/** Whose attacks a stated bonus is for, from the words around it. */
function rollsFor(
  kind: string,
  before: string,
  after: string,
): RollsFor | null {
  const unarmed = UNARMED.exec(after);
  if (unarmed) return { of: 'unarmed', natural: !!unarmed[1] };
  const names = (words: string) =>
    /^such weapons?\b/i.test(words)
      ? list(SUCH.exec(before)?.[1] ?? '')
      : list(words);
  const range = (v?: string) => v?.toLowerCase() as 'melee' | 'ranged';
  const attacks = ATTACKS.exec(after);
  if (attacks) {
    if (!attacks[3])
      return {
        of: 'attacks',
        range: range(attacks[1]),
        weapon: !!attacks[2],
      };
    const with_ = names(attacks[3]);
    return with_.length
      ? { of: 'weapons', names: with_, range: range(attacks[1]) }
      : null;
  }
  const some = KIND.exec(after);
  if (some) return { of: 'weapons', kind: range(some[1]) };
  const named = NAMED.exec(after);
  if (named) {
    const with_ = names(named[1]);
    return with_.length ? { of: 'weapons', names: with_ } : null;
  }
  if (!NO_MORE.test(after) || !YOU.test(before)) return null;
  const own = new RegExp(`${RANGE}`, 'i').exec(kind)?.[1];
  return {
    of: 'attacks',
    ...(own && { range: range(own) }),
    weapon: /\bweapon\b/i.test(kind),
  };
}

/** The attacks an item helps with, or null when its text doesn't say which. */
export function readItemRolls(rec: Entity, notes: string[]): ItemRolls | null {
  const both = number(rec.bonusWeapon);
  const attack = both || number(rec.bonusWeaponAttack);
  const damage = both || number(rec.bonusWeaponDamage);
  const bonus = attack || damage;
  if (!bonus) return null;
  const what =
    attack && damage
      ? 'attack(?: rolls?)?,? and (?:the )?damage rolls?'
      : attack
        ? 'attack rolls?'
        : 'damage rolls?';
  const found = settled(
    statements(
      rec,
      new RegExp(
        `\\+${Math.abs(bonus)} bonus (?:to|on) (?:(?:the|your|all) )*((?:(?:melee|ranged|weapon) )*)${what}`,
        'i',
      ),
    ).flatMap((s) => {
      const { match, text } = s;
      const rolls = rollsFor(
        match[1],
        text.slice(0, match.index),
        text.slice(match.index + match[0].length),
      );
      return rolls ? [{ ...s, for: rolls }] : [];
    }),
  );
  if (!found) {
    notes.push(
      `its ${bonus > 0 ? '+' : ''}${bonus} to attacks is left out: the text doesn't say which of its bearer's attacks it's for`,
    );
    return null;
  }
  return {
    bonus,
    attack: !!attack,
    damage: !!damage,
    for: found.for,
    limit: found.limit,
  };
}
