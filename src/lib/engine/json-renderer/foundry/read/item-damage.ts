// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-damage.ts — damage a weapon deals beyond its own dice.
 *
 * INTENT
 *   "When you hit with an attack using this magic weapon, the target takes an
 *   extra 1d6 Fire damage": the record keeps the weapon's dice, and this only
 *   in its text. Where every hit deals it, it belongs in the attack. Where
 *   only some do ("to Dragons", "while the sword is ablaze"), rolling it each
 *   time is wrong, so it comes with the words for when it applies, for an
 *   attack of its own (2026-12-22, decisions 98 and 99).
 *
 * WHAT IT LEAVES ALONE (the manager's intake asks a model)
 *   - Damage on a critical hit, on one hit a turn, for an amount spent or
 *     counted, or for a time after an action.
 *   - A weapon whose extra damage grows ("increases to 2d6"), or that states
 *     two different ones: which one holds isn't in the words.
 *   - Any weapon but this one: "your unarmed strikes deal an extra …".
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item, a weapon, ammunition or what makes one
 *     magic; output is data.
 */
import type { Entity } from '../entity.ts';
import { DAMAGE_TYPES, parseDice, type Roll } from './dice.ts';
import {
  activationIn,
  EACH_TURN,
  isOtherForm,
  itemPassages,
  KIND,
} from './item-text.ts';
import { sentences, untag } from './text.ts';

export interface ExtraDamage {
  roll: Roll;
  /** When it applies, as a name's bracket says it: "Dragons", "While
   * Ablaze". Missing when it always does. */
  when?: string;
  quote: string;
}

const DICE = String.raw`(?:\d*d\d+(?:\s*[+-]\s*\d+)?|\d+ \(\d*d\d+[^)]*\))`;
const TYPES = DAMAGE_TYPES.join('|');
/** "an extra 1d6 fire damage", "an additional 2d6 damage of the weapon's
 * type"; group 1 the dice, 2 the type or types. */
const EXTRA = String.raw`(?:an? )?(?:extra|additional) \(?(${DICE})\)?((?: (?:${TYPES})(?:,? (?:or )?(?:${TYPES}))*)?) damage(?: of the (?:weapon['’]s|same) type)?`;

const IT = String.raw`(?:it|(?:this|the)(?: (?!(?:target|creature|attack)\b)[\w'’-]+){1,4}?)`;
const WHOM = String.raw`(?:the target|that (?:target|creature)|the creature|it|they)`;
const HIT_WITH = String.raw`with (?:(?:an?|your) (?:(?:melee|ranged|thrown) )?(?:weapon )?attack(?: rolls?)? (?:made )?(?:using|with) )?${IT}`;
const DEALS = String.raw`(?:also )?(?:deals?|takes?|suffers?|inflicts?)`;
/** After it, words that say no more than that it was a hit. */
const ON_HIT = String.raw`(?: (?:on (?:a )?hit|to (?:any|each|the|that) (?:target|creature)s?(?: (?:it|you) hits?| hit (?:by|with) (?:it|${IT}))?(?: with it)?|to (?:targets|creatures) (?:it|you) hits?|to it|when it hits|from the (?:attack|hit)))?`;
/** A second amount in the same breath. */
const MORE = new RegExp(
  String.raw`^(?:,? and|, plus) (?:an? )?(?:(?:extra|additional) )?(${DICE})((?: (?:${TYPES}))) damage`,
  'gi',
);
const END = String.raw`(?=[.;]|$|, and\b| and\b(?! (?:an? )?(?:extra|additional))|, as\b|, in addition\b)`;

const KINDS = String.raw`(?:an? |any |all |other )?(?:creatures? of the )?(?:${KIND})s?(?: type)?(?:(?:,| or| and|, or|, and) (?:an? |any )?(?:${KIND})s?)*`;

const ALWAYS = [
  // "When you hit (a creature) with an attack using this weapon, …"
  String.raw`^(?:in addition, |additionally, )?when(?:ever)? you hit (?:(?:a|any) (?:creature|target) )?${HIT_WITH},? (?:${WHOM}|you|${IT}|the attack) (?:can )?${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "On a hit, the target takes …"
  String.raw`^on a hit,? (?:with ${IT},? )?(?:${WHOM}|you|${IT}) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "… magic weapon, which deals …", ", and it deals …"
  String.raw`^you (?:gain|have) an? \+\d bonus to (?:the )?attack (?:rolls )?and damage rolls (?:you make |made )?(?:with|using) ${IT}(?:,? (?:and |which )|, )(?:it |${IT} )?${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "It deals an extra … on a hit."
  String.raw`^(?:in addition, |additionally, )?${IT} ${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "A target hit with this weapon takes …"
  String.raw`^(?:(?:a|any|each) (?:creature|target)|creatures|targets) (?:you )?hit (?:by|with) ${IT} (?:also )?(?:takes?|suffers?) ${EXTRA}${ON_HIT}${END}`,
].map((s) => new RegExp(s, 'i'));

const AGAINST = [
  // "When you hit a Dragon with this weapon, the Dragon takes …"
  String.raw`^(?:in addition, |additionally, |also, )?when(?:ever)? you hit (${KINDS}) ${HIT_WITH},? (?:${WHOM}|you|${IT}|the (?:${KIND})|the attack) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "It deals an extra … to Undead."
  String.raw`(?:^|\band |\bwhich )(?:it |${IT} )?${DEALS} ${EXTRA} (?:to|against) (${KINDS})(?: (?:it|you) hits?| hit (?:by|with) it)?${END}`,
  // "Any Humanoid you hit with the weapon takes …"
  String.raw`^(${KINDS}) (?:you )?hit (?:by|with) ${IT} (?:also )?(?:takes?|suffers?) ${EXTRA}${ON_HIT}${END}`,
  // "If the target is a Fiend, …"
  String.raw`^(?:when(?:ever)? you hit ${HIT_WITH},? )?if the (?:target|creature) is (${KINDS}),? (?:${WHOM}|you|${IT}|the attack) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
].map((s) => new RegExp(s, 'i'));

/** "While the sword is ablaze, it deals …". */
const WHILE = new RegExp(
  String.raw`^while ${IT} (?:is|are) ([\w' -]{3,30}?), (?:${IT}|${WHOM}) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
  'i',
);

/** A sentence that sets up a certain attack or time. */
const GIVEN = /^(?:when|whenever|if|while|once|as an?)\b|\byou can\b/i;

/** One way of striking among others: "To perform a rising strike, …". */
const SPECIAL =
  /\b(?:to perform|performs?|special|you (?:can|may|must|choose)|instead of|this (?:attack|strike|shot|technique|maneuver)|as part of)\b/i;

/** A section that is one state of several: what it says holds there. */
const STATE =
  /\b(?:transform\w*|untransformed|form|state|mode|awakened|exalted|button \d+)\b/i;

const roll = (dice: string, types: string): Roll | undefined => {
  const plain = /\((\d*d\d+[^)]*)\)/.exec(dice)?.[1] ?? dice;
  const d = parseDice(plain.replace(/^d/, '1d'));
  if (!d) return undefined;
  return {
    ...d,
    kind: 'damage',
    types: DAMAGE_TYPES.filter((t) => types.toLowerCase().includes(t)),
  };
};

/** "a Fiend or an Undead" → "Fiends and Undead". */
function kinds(said: string): string {
  const many: Record<string, string> = {
    monstrosity: 'Monstrosities',
    monstrosities: 'Monstrosities',
    undead: 'Undead',
    fey: 'Fey',
  };
  const names = [...said.toLowerCase().matchAll(new RegExp(KIND, 'g'))].map(
    ([k]) => many[k] ?? `${k[0].toUpperCase()}${k.slice(1)}s`,
  );
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : (names[0] ?? '');
}

const title = (s: string): string =>
  s.replace(/(?<![\w'’])[a-z]/g, (c) => c.toUpperCase());

/** What a weapon may be called: "the blade", "this bow". */
const WEAPON =
  /^(?:it|weapon|ammunition|arrow|bolt|bullet|needle|blade|sword|\w*sword|axe|\w*axe|hammer|\w*hammer|mace|\w*club|flail|spear|lance|staff|rod|wand|bow|\w*bow|sling|gun|\w*gun|dagger|knife|sickle|scythe|scimitar|rapier|whip|trident|\w*staff|pick|maul|halberd|glaive|pike|javelin|dart|net|morningstar)s?$/i;

/** Whether a name in the text is the weapon's own: a weapon's word or one of
 * its name's, not "the target" or "the skeleton". */
function isWeapon(said: string, rec: Entity): boolean {
  const last = said.toLowerCase().split(/\s+/).pop() ?? '';
  return (
    WEAPON.test(last) ||
    `${String(rec.name)} ${String(rec.baseItem ?? '')}`
      .toLowerCase()
      .split(/[^\w'’]+/)
      .includes(last)
  );
}

/** A thrown weapon's damage on only one of its two kinds of attack, or a
 * melee weapon's when thrown. */
function onlyBy(s: string, rec: Entity): string | undefined {
  const how = /\bwith an? (melee|ranged|thrown) /i.exec(s)?.[1].toLowerCase();
  if (!how) return undefined;
  const melee = /^M(?:\||$)/.test(String(rec.type ?? ''));
  const thrown = (Array.isArray(rec.property) ? rec.property : []).some((p) =>
    /^T(?:\||$)/.test(String(p)),
  );
  if (!melee) return undefined;
  return how !== 'melee' ? 'Thrown' : thrown ? 'Melee' : undefined;
}

/**
 * The extra damage a weapon's text gives, in reading order: always, or when
 * its `when` says. None when two always apply and differ, or one grows.
 */
export function readExtraDamage(rec: Entity): ExtraDamage[] {
  const out: ExtraDamage[] = [];
  const passages = itemPassages(rec.entries);
  const whole = passages.map((p) => untag(p.text)).join(' ');
  if (
    /\b(?:extra|additional)\b[^.]*\bdamage\b[^.]*\b(?:increases?|doubles?|becomes?)\b|\bincreas\w+ the (?:extra|additional)\b/i.test(
      whole,
    )
  )
    return out;
  for (const p of passages) {
    if (STATE.test(p.name) || STATE.test(untag(p.intro))) continue;
    // One of the things an action does.
    if (activationIn(p.intro)) continue;
    const all = sentences(p.text);
    for (const [i, tagged] of all.entries()) {
      const s = untag(tagged);
      if (EACH_TURN.test(s)) continue;
      const named =
        /\b(?:using|with|by) (?:the|this) ((?:[\w'’-]+ ){0,3}?[\w'’-]+?)(?:,| (?:also )?(?:takes?|deals?|suffers?)\b|$)/i.exec(
          s,
        )?.[1];
      if (named && isOtherForm(named, rec)) continue;
      const lit = WHILE.exec(s);
      if (lit) {
        const r = roll(lit[2], lit[3].trim());
        const when = `While ${title(lit[1])}`;
        if (r) out.push({ roll: r, when, quote: s });
        continue;
      }
      // For a time, after an action: what comes before says how long.
      const before = all.slice(0, i).join(' ');
      if (
        activationIn(before) ||
        /\bfor (?:the next )?\d+ (?:minute|hour|round)/i.test(untag(before))
      )
        continue;
      const add = (dice: string, types: string, when?: string) => {
        const r = roll(dice, types.trim());
        if (r) out.push({ roll: r, ...(when && { when }), quote: s });
      };
      // "On a hit" of the attack the sentence before speaks of.
      if (/^(?:on a hit|it)\b/i.test(s) && GIVEN.test(untag(all[i - 1] ?? '')))
        continue;
      // … or of a special strike the whole passage tells of.
      if (/^on a hit\b/i.test(s) && SPECIAL.test(untag(before))) continue;
      // Only for as many hits as its fuel lasts.
      if (
        /\b(?:\d+|\w+) (?:attacks|hits|strikes) before\b/i.test(untag(p.text))
      )
        continue;
      const on = ALWAYS.map((rx) => rx.exec(s)).find(Boolean);
      if (on) {
        const who =
          /^(?:in addition, |additionally, )?((?:this|the)(?: [\w'’-]+){1,4}?) (?:also )?(?:deal|inflict|take|suffer)/i.exec(
            s,
          )?.[1];
        if (who && !isWeapon(who, rec)) continue;
        const when = onlyBy(s, rec);
        add(on[1], on[2], when);
        // "… 1d6 fire damage and 1d6 slashing damage".
        for (const m of s.slice(on.index + on[0].length).matchAll(MORE))
          add(m[1], m[2], when);
        continue;
      }
      const to = AGAINST.map((rx, n) => [rx.exec(s), n] as const).find(
        ([m]) => m,
      );
      if (to?.[0]) {
        const [, a, b, c] = to[0];
        if (to[1] === 1) add(a, b, kinds(c));
        else add(b, c, kinds(a));
        continue;
      }
    }
  }
  // Two that always apply add up only when one sentence gives them.
  if (new Set(out.filter((e) => !e.when).map((e) => e.quote)).size > 1)
    return [];
  return out.filter(
    (e, i) =>
      out.findIndex(
        (o) =>
          o.when === e.when &&
          JSON.stringify(o.roll) === JSON.stringify(e.roll),
      ) === i,
  );
}
