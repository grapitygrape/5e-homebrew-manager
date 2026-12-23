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
 *   - Damage on a critical hit, for an amount spent or counted, or for a
 *     time after an action.
 *   - A weapon whose extra damage grows for a reason the same sentence
 *     doesn't give, or that states two different ones: which one holds isn't
 *     in the words. "Increases to 2d6 if the target is undead" does give it.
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
  /** In place of what always applies, not on top of it: "or 3d8 thunder
   * damage if the target is made of stone". */
  instead?: true;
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
const END = String.raw`(?=[.;]|$|,? or (?:an? )?(?:(?:extra|additional) )?\d*d\d+\b[^.]* (?:if|when|against) |, and\b| and\b(?! (?:an? )?(?:extra|additional))|, as\b|, in addition\b)`;

const KINDS = String.raw`(?:an? |any |all |other )?(?:creatures? of the )?(?:${KIND})s?(?: type)?(?:(?:,| or| and|, or|, and) (?:an? |any )?(?:${KIND})s?)*(?: creatures?)?`;
/** What a bow or a sling sends off. */
const SHOT = 'arrow|bolt|bullet|dart|shot';
/** What its hit is called in the plural: "attacks made with this bow",
 * "arrows fired from it". */
const ATTACKS = String.raw`(?:attacks (?:(?:you )?made )?(?:with|using)|(?:${SHOT})s (?:you )?(?:fired?|shot|shoot|loosed?) (?:from|with))`;
/** What a weapon that isn't sold as one may be wielded as. */
const AS_A = String.raw`(?:an? )(?:(?:\+\d|magic|martial|simple|melee) ){0,3}[\w-]+(?: [\w-]+)?`;

const ALWAYS = [
  // "When you hit (a creature) with an attack using this weapon, …"
  String.raw`^(?:in addition, |additionally, )?when(?:ever)? you hit (?:(?:a|any) (?:creature|target) )?${HIT_WITH},? (?:${WHOM}|you|${IT}|the attack) (?:can )?${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "On a hit, the target takes …"
  String.raw`^on a hit,? (?:with ${IT},? )?(?:${WHOM}|you|${IT}) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "… magic weapon, which deals …", ", and it deals …"
  String.raw`^you (?:gain|have) an? \+\d bonus to (?:the )?attack (?:rolls )?and damage rolls (?:you make |made )?(?:with|using) ${IT}(?:,? (?:and |which )|, )(?:it |${IT} )?${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "It deals an extra … on a hit."
  String.raw`^(?:in addition, |additionally, )?${IT} ${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "Attacks made with this bow deal …", "arrows fired from it deal …"
  String.raw`^(?:all |any )?${ATTACKS} ${IT} ${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "A target hit by a bolt fired from this weapon takes …"
  String.raw`^(?:a|any|each) (?:creature|target) hit by an? (?:${SHOT}) (?:fired|shot|loosed) (?:from|with) ${IT} (?:also )?(?:takes?|suffers?) ${EXTRA}${ON_HIT}${END}`,
  // "You deal … to any creature you hit with it."
  String.raw`^you (?:also )?deal ${EXTRA} to (?:a|any|each) (?:creature|target) you hit with ${IT}${END}`,
  // "The staff can be wielded as a magic quarterstaff that deals … on a hit."
  String.raw`^(?:you can (?:wield|use) ${IT}|${IT} (?:can be (?:wielded|used)|is considered)) (?:as )?${AS_A}(?:,? (?:that|which)|,? and)(?: grants an? \+\d bonus to attack and damage rolls made with it and)? deals ${EXTRA}${ON_HIT}${END}`,
  // "A target hit with this weapon takes …"
  String.raw`^(?:(?:a|any|each) (?:creature|target)|creatures|targets) (?:you )?hit (?:by|with) ${IT} (?:also )?(?:takes?|suffers?) ${EXTRA}${ON_HIT}${END}`,
].map((s) => new RegExp(s, 'i'));

const AGAINST = [
  // "When you hit a Dragon with this weapon, the Dragon takes …"
  String.raw`^(?:in addition, |additionally, |also, )?when(?:ever)? you (?:hit|deal damage to) (${KINDS}) ${HIT_WITH},? (?:${WHOM}|you|${IT}|the (?:${KIND})|the attack) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
  // "It deals an extra … to Undead."
  String.raw`(?:^|\band |\bwhich )(?:it |${IT} )?${DEALS} ${EXTRA} (?:to|against) (${KINDS})(?: (?:it|you) hits?| hit (?:by|with) it)?${END}`,
  // "Any Humanoid you hit with the weapon takes …"
  String.raw`^(${KINDS}) (?:you )?hit (?:by|with) ${IT} (?:also )?(?:takes?|suffers?) ${EXTRA}${ON_HIT}${END}`,
  // "If the target is a Fiend, …"
  String.raw`^(?:when(?:ever)? you hit ${HIT_WITH},? )?if the (?:target|creature) is (${KINDS}),? (?:${WHOM}|you|${IT}|the attack) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
].map((s) => new RegExp(s, 'i'));

/** What comes before the damage in the same sentence and has no say in it: "You
 * gain a +1 bonus to attack and damage rolls made with this weapon, and any
 * target hit by it takes …". */
const LEAD = new RegExp(
  String.raw`^(?:(?:you (?:gain|have) an? \+\d bonus to (?:the )?attack (?:rolls )?and damage rolls (?:you make |made )?(?:with|using) ${IT}|(?:this|the) [\w'’-]+ has the [\w-]+ property),? and )(?=(?:when|on a hit|a |any |each |creatures|targets|deals))`,
  'i',
);
const afterLead = (s: string): string =>
  s.replace(LEAD, '').replace(/^deals\b/, 'it deals');

/** Hits that aren't of a kind of creature but are still told apart. */
const SOME_HITS: [when: 'first' | 'target' | 'such', rx: RegExp][] = (
  [
    // "The first target you hit with it on each of your turns takes …"
    [
      'first',
      String.raw`^the first (?:target|creature) (?:(?:you )?hit (?:by|with) ${IT}|${IT} hits) (?:on each of your turns|each turn|on a turn) (?:also )?(?:takes?|suffers?) ${EXTRA}${ON_HIT}${END}`,
    ],
    // "The sword deals … to the first target it hits each turn."
    [
      'first',
      String.raw`^${IT} ${DEALS} ${EXTRA} to the first (?:target|creature) (?:(?:you )?hit (?:by|with) it|it hits) (?:on each of your turns|each turn|on a turn)${END}`,
    ],
    // "Once on each of your turns when you hit a creature with it, …"
    [
      'first',
      String.raw`^once (?:per turn|each turn|on each of your turns),? when you hit (?:(?:a|any) (?:creature|target) )?${HIT_WITH},? (?:${WHOM}|you|${IT}|the attack) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
    ],
    // "When you hit a creature that's missing any of its hit points with …"
    [
      'target',
      String.raw`^when(?:ever)? you hit an? (?:creature|target) (?:that|who)(?:['’]s| is)? ([\w' ,-]{4,60}?) ${HIT_WITH},? (?:${WHOM}|you|${IT}|the attack) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
    ],
    // "When you hit a sleeping creature with this weapon, …"
    [
      'such',
      String.raw`^when(?:ever)? you hit an? ((?!(?:second|third|new|another|different|single|same|cursed|marked)\b)[\w-]+(?: or [\w-]+)?(?: [\w-]+)?) (?:creature|target) ${HIT_WITH},? (?:${WHOM}|you|${IT}|the attack) ${DEALS} ${EXTRA}${ON_HIT}${END}`,
    ],
  ] as const
).map(([when, s]) => [when, new RegExp(s, 'i')]);

/** Right after what always applies: "…, or 3d8 thunder damage if the target is
 * made of stone, metal, or glass". */
const OR_ELSE = new RegExp(
  String.raw`^,? or (?:an? )?(?:(?:extra|additional) )?(${DICE})((?: (?:${TYPES}))?)(?: damage)? (?:if|when|against) (?:the (?:target|creature) is )?([\w' ,-]{3,60})\.?$`,
  'i',
);
const THE_EXTRA = String.raw`(?:the|this) (?:extra|additional) (?:(?:${TYPES}) )?damage (?:it deals |dealt by ${IT} )?(?:increases to|becomes|is) (${DICE})(?: (?:${TYPES}))?(?: damage)?`;
/** The same said in a sentence of its own: "The extra damage increases to 2d8
 * if the target is undead". */
const GROWS_FOR = [
  String.raw`^${THE_EXTRA} (?:if the (?:target|creature) is|against) ([\w' ,-]{3,60})\.?$`,
  String.raw`^if the (?:target|creature) is ([\w' ,-]{3,60}), ${THE_EXTRA}\.?$`,
  String.raw`^when(?:ever)? you hit (${KINDS}) with ${IT}, ${THE_EXTRA}\.?$`,
].map((r) => new RegExp(r, 'i'));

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

/** What leads into sections the bearer chooses from: "use one of the weapon's
 * properties listed below", "its properties change based on the vial". */
const ONE_OF =
  /\b(?:one of the (?:[\w'’]+ ){0,3}?(?:following|properties|effects|options)|listed below|based on the)\b/i;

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
  s.replace(/(?<![\w'’])[a-z][\w'’]*/g, (word, at) =>
    at && /^(?:of|or|and|in|the|an?)$/.test(word)
      ? word
      : `${word[0].toUpperCase()}${word.slice(1)}`,
  );

const ALL_KINDS = new RegExp(String.raw`^${KINDS}$`, 'i');
/** What the target has to be, as a name's bracket says it: "Undead", "Prone",
 * "Made of Stone or Glass". Not a second condition in the same words. */
function whenItIs(said: string): string | undefined {
  if (/\b(?:and you|if|when|while|until)\b/i.test(said)) return undefined;
  const plain = said
    // "…, and must make a DC 15 save" is the next thing it says.
    .replace(/,? and (?:it |(?:the|that) \w+ )?(?:must|is|takes|can)\b.*$/i, '')
    .replace(/^(?:an?|either|completely) /i, '')
    .replace(/^has /i, 'with ')
    .replace(/^(?:isn['’]t|aren['’]t|is not) /i, 'not ');
  return ALL_KINDS.test(plain) ? kinds(plain) : title(plain);
}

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
  const grows = sentences(whole).filter((s) =>
    /\b(?:extra|additional)\b[^.]*\bdamage\b[^.]*\b(?:increases?|doubles?|becomes?)\b|\bincreas\w+ the (?:extra|additional)\b/i.test(
      s,
    ),
  );
  if (grows.some((s) => !GROWS_FOR.some((rx) => rx.test(s)))) return out;
  let leadIn = '';
  for (const p of passages) {
    if (STATE.test(p.name) || STATE.test(untag(p.intro))) continue;
    // The last words before the first named section speak for them all.
    if (!p.name) leadIn = sentences(untag(p.text)).at(-1) ?? '';
    else if (ONE_OF.test(leadIn)) continue;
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
      const add = (
        dice: string,
        types: string,
        when?: string,
        instead?: boolean,
      ) => {
        const r = roll(dice, types.trim());
        if (r)
          out.push({
            roll: r,
            ...(when && { when }),
            ...(instead && { instead }),
            quote: s,
          });
      };
      /** In place of the one damage that always applies, or that a thrown
       * weapon's hit deals, and of its type. */
      const addInstead = (
        dice: string,
        said: string,
        types = '',
        by?: string,
      ) => {
        const base = out.filter((e) => e.when === by);
        const when = whenItIs(said.trim());
        if (base.length === 1 && when)
          add(
            dice,
            types.trim() || base[0].roll.types.join(' '),
            by ? `${by}, ${when}` : when,
            true,
          );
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
      const grown = GROWS_FOR.map((rx) => rx.exec(s));
      if (grown.some(Boolean)) {
        const [first, given, hit] = grown;
        if (first) addInstead(first[1], first[2]);
        else if (given ?? hit)
          addInstead((given ?? hit)![2], (given ?? hit)![1]);
        continue;
      }
      const said = afterLead(s);
      const on = ALWAYS.map((rx) => rx.exec(s) ?? rx.exec(said)).find(Boolean);
      if (on) {
        const who =
          /^(?:in addition, |additionally, )?((?:this|the)(?: [\w'’-]+){1,4}?) (?:also )?(?:deal|inflict|take|suffer)/i.exec(
            on.input,
          )?.[1];
        if (who && !isWeapon(who, rec)) continue;
        const when = onlyBy(s, rec);
        add(on[1], on[2], when);
        // "… 1d6 fire damage and 1d6 slashing damage".
        const rest = on.input.slice(on.index + on[0].length);
        for (const m of rest.matchAll(MORE)) add(m[1], m[2], when);
        const other = OR_ELSE.exec(rest);
        if (other) addInstead(other[1], other[3], other[2], when);
        continue;
      }
      const to = AGAINST.map((rx, n) => [rx.exec(said), n] as const).find(
        ([m]) => m,
      );
      if (to?.[0]) {
        // "… and to objects made of wood": more than its kinds say.
        const after = said.slice(to[0].index + to[0][0].length);
        if (
          /^,? (?:and|or) (?:to )?(?:objects?|items?|structures?)\b/i.test(
            after,
          )
        )
          continue;
        const [, a, b, c] = to[0];
        if (to[1] === 1) add(a, b, kinds(c));
        else add(b, c, kinds(a));
        continue;
      }
      for (const [how, rx] of SOME_HITS) {
        const m = rx.exec(said);
        if (!m) continue;
        if (how === 'first') add(m[1], m[2], 'First Hit Each Turn');
        else {
          const when = whenItIs(how === 'such' ? `${m[1]} creature` : m[1]);
          if (when) add(m[2], m[3], when);
        }
        break;
      }
    }
  }
  const same = (a: ExtraDamage, b: ExtraDamage) =>
    a.when === b.when && JSON.stringify(a.roll) === JSON.stringify(b.roll);
  const once = out.filter((e, i) => out.findIndex((o) => same(o, e)) === i);
  // Two for the same hits add up only when one sentence gives them: else they
  // are stages of the weapon, or what its bearer chooses from.
  const differ = (e: ExtraDamage) =>
    once.some((o) => o.when === e.when && o.quote !== e.quote);
  if (once.some((e) => !e.when && differ(e))) return [];
  return once.filter((e) => !differ(e));
}
