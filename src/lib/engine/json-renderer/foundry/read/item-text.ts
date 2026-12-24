// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-text.ts — what an item's text has its bearer do, one
 * property at a time.
 *
 * INTENT
 *   A magic item's record counts its charges, but only its text says what
 *   they buy: "While holding this rod, you can take a Magic action to expend
 *   1 charge … each creature in a 30-foot Cone must make a DC 15 Dexterity
 *   saving throw, taking 6d6 Fire damage on a failed save or half as much
 *   damage on a successful one." The rules word these alike in every book, so
 *   they can be read: a saving throw it forces, an ability check using it
 *   asks for, healing, or only an action to take, with what it costs.
 *
 *   `itemPassages` splits the text into its properties: a heading's section,
 *   an entry of a list, or a paragraph with the ones that go on about it
 *   ("Once used, this property can't …"). `readItemPowers` reads each, so
 *   nothing is put together from two of them.
 *
 * WHAT IT LEAVES ALONE (the manager's intake asks a model)
 *   - A save the bearer makes, one for attuning, or one the text only
 *     reacts to ("when a creature fails a saving throw against your spell").
 *   - A property that forces two different saves, casts a spell, makes an
 *     attack whose bonus and damage aren't both stated, or has a DC it only
 *     describes ("equal to the crafter's Poison DC").
 *   - A property that states any rule the powers read from it don't hold.
 *     `item-tally.ts` lists every one, known wording or not; one left over
 *     leaves the property whole and listed (`unread`), since half of it would
 *     mislead. So does a limit said in a paragraph of its own that can't be
 *     given to what it limits (`settleLimits`).
 *   - Tables: one result of many.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data.
 *   - The save itself (abilities, DC, damage, what a success does) is
 *     `readFeatureText`'s, given only the sentences about the save.
 */
import type { Entity } from '../entity.ts';
import {
  areaOf,
  conditionsIn,
  type Condition,
  type FeatureArea,
} from './creature-feature.ts';
import { DAMAGE_TYPES, parseDice, type Dice, type Roll } from './dice.ts';
import { readFeatureText } from './feature-text.ts';
import { count, ON_OUTCOME, statedLimit, type StatedLimit } from './item.ts';
import type { Ability } from './spell.ts';
import { readPoison } from './item-poison.ts';
import { costsIn, limitsIn, ONE_OF_THEM, tally } from './item-tally.ts';
import { sentences, strings, untag } from './text.ts';

// --- The text's properties ----------------------------------------------------

export interface ItemPassage {
  /** Its heading without a cost in brackets; '' when it has none. */
  name: string;
  /** Its sentences, tags in place. */
  text: string;
  /** What introduced the list or sections it is one of: "While holding the
   * rod, you can use an action to use one of the following properties". */
  intro: string;
  /** Charges its heading gives: "Gust (2 Charges)". */
  cost?: number;
  /** Its limit is a paragraph of its own: "Once this property has been …". */
  apart?: true;
  /** The paragraph it stands under, whose words are of it too: the one a list
   * follows, and in a section, the one before its parts. */
  under?: string;
}

/** A paragraph that goes on about the one before it. */
const GOES_ON =
  /^(?:once\b|on a (?:fail|success)|a (?:creature|target)\b(?! (?:in possession of|holding|wearing|carrying) (?:the|this)\b)|(?:an?|the) (?:affected|unwilling)\b|(?:each|every|any) (?:creature|target)\b|the (?:creature|target|effect|area)s?\b|(?:it|they)\b|for the duration\b|at the end\b|this (?:effect|property|ability|feature|action)\b|the (?:property|effect) \b|(?:if|when) (?:a|the) (?:creature|target)\b|if the sav)/i;

/** One that speaks of the property before it. */
const REFERS =
  /\bthis (?:property|effect|feature|ability)\b[^.]*(?:can['’]t|cannot)[^.]*\bagain (?:until|for)\b|\bsave DC for this\b/i;

const LEADS = /\bfollowing\b|:\s*$/i;
const COST = /\s*\(\s*(?:costs? )?(\d+|one|two|three) charges?\s*\)/i;
/** One that is nothing else: "3 Charges". */
const ONLY_COST = /^\s*(\d+|one|two|three|four|five|six) charges?[.:]?\s*$/i;
/** Blocks beside the item's own text: a table is one result of many. */
const ASIDE = /^(?:table|inset|insetReadaloud|quote|image|statblock\w*)$/;

/** "takes 14 (4d6) fire damage", with no tag around the dice, as if it had
 * one. */
const tagDice = (text: string): string =>
  text.replace(
    /(\{@[^{}]*\})|(?<![\w@|])(\d+d\d+(?:\s*[+-]\s*\d+)?)(?=\)?(?:\s[\w,]+){1,5}?\s+damage\b)/gi,
    (all, tag: string | undefined, dice: string) =>
      tag ? all : `{@damage ${dice}}`,
  );

export function itemPassages(entries: unknown): ItemPassage[] {
  const out: ItemPassage[] = [];
  const walk = (
    nodes: unknown[],
    heading: string,
    intro: string,
    under = '',
    depth = 0,
  ): void => {
    let cur: ItemPassage | undefined;
    /** What a list's entries stand under, while it is read. */
    let above = '';
    /** The last paragraph here, and as one its sections stand under. */
    let before = '';
    let within = '';
    let lead = intro;
    const cost = (COST.exec(heading) ?? ONLY_COST.exec(heading))?.[1];
    const add = (name: string, text: string, from: string) => {
      const p: ItemPassage = {
        name,
        text: tagDice(text),
        intro: from,
        ...(cost && { cost: count(cost)! }),
        ...((above || under) && { under: above || under }),
      };
      out.push(p);
      return p;
    };
    const name = untag(heading)
      .replace(COST, '')
      .replace(/[.:]\s*$/, '')
      .trim();
    for (const n of nodes) {
      if (typeof n === 'string') {
        above = '';
        if (
          cur &&
          !(startsUse(n) && startsUse(cur.text)) &&
          (name || GOES_ON.test(untag(n)))
        ) {
          cur.text += ` ${n}`;
          if (/\bagain (?:until|for)\b/i.test(untag(n))) cur.apart = true;
        } else if (
          REFERS.test(untag(n)) &&
          !startsUse(n) &&
          !forcedSaves(untag(n)).length &&
          !/\{@spell /.test(n)
        ) {
          // "Once this property has been used, …" is of the paragraph right
          // before it: any other is a guess.
          if (cur && startsUse(cur.text)) {
            cur.text += ` ${n}`;
            cur.apart = true;
          } else cur = add(name, n, intro);
        } else cur = add(name, n, intro);
        const leads = LEADS.test(sentences(untag(n)).pop() ?? '');
        if (leads) lead = n;
        before = n;
        within = depth > 0 || leads ? n : '';
        continue;
      }
      if (!n || typeof n !== 'object') continue;
      const e = n as Record<string, unknown>;
      if (ASIDE.test(String(e.type ?? ''))) continue;
      const inside = [e.entries, e.items, e.entry].flat().filter(Boolean);
      const over = within || under;
      if (e.name) walk(inside, String(e.name), lead, over, depth + 1);
      else if (Array.isArray(e.items)) {
        above = before || under;
        // Each entry of a list is a property of its own; only a lone one can
        // take the section's name.
        for (const i of inside)
          if (typeof i === 'string')
            add(inside.length > 1 ? '' : name, i, lead);
          else walk([i], '', lead, above, depth);
        above = '';
      } else walk(inside, heading, lead, over, depth);
      cur = undefined;
    }
  };
  walk(Array.isArray(entries) ? entries : [], '', '');
  return out;
}

// --- What a property does -------------------------------------------------------

export interface ItemActivation {
  type: 'action' | 'bonus' | 'reaction' | 'minute' | 'hour' | 'special';
  /** How many minutes or hours it takes. */
  value?: number;
  /** What sets it off: "When you hit a creature with this weapon". */
  condition?: string;
}

/** How long a condition lasts: a length of time, or up to a turn's start or
 * end, the bearer's or the target's. */
export type Lasting =
  | { value: number; unit: 'round' | 'minute' | 'hour' | 'day' }
  | { until: 'start' | 'end'; of: 'you' | 'target' };

export interface PowerSave {
  abilities: Ability[];
  /** A printed number, the ability it is figured from, the bearer's spell
   * save DC, or none: the text gives none. */
  dc: { value: number } | { ability: Ability } | 'spell' | null;
  damage: Roll[];
  /** 'full': the damage comes whether it succeeds or not. */
  onSave: 'half' | 'none' | 'full';
  /** `when`: only a worse failure brings it ("fails by 5 or more"). */
  conditions: (Condition & { lasts?: Lasting; when?: string })[];
}

export interface PowerCheck {
  ability: Ability;
  /** The skill in brackets, by its name in lower case ("athletics"). */
  skill: string;
  dc: number;
}

export interface ItemPower {
  name: string;
  /** The sentences it was read from, as printed. */
  quote: string;
  activation: ItemActivation;
  save?: PowerSave;
  check?: PowerCheck;
  healing?: Roll;
  /** Extra damage a hit can be made to deal by spending something. */
  damage?: Roll[];
  /** An attack the text states in full. `bonus`: its number to hit;
   * `ability`: the one it goes by; neither for the bearer's own spell
   * attack. */
  attack?: {
    ranged: boolean;
    spell: boolean;
    bonus?: number;
    ability?: Ability;
    damage: Roll[];
  };
  /** The one roll a plain use asks for: "roll a d6". */
  roll?: Dice;
  area?: FeatureArea;
  /** In feet; 'self' for an area around the bearer. */
  range?: number | 'self';
  /** Whom it is for: one creature, or those the bearer picks. */
  affects?: 'one' | 'chosen';
  /** Charges it spends. */
  spends?: number;
  /** It can spend more, up to so many or (0) all there are. */
  upTo?: number;
  /** What someone can do, or suffers, once they have drunk, eaten or used it:
   * it doesn't use the item up again. */
  later?: true;
  /** A save a use of it brings about, which is written beside it and has the
   * cost. */
  follows?: true;
  /** How often it can be used, when the text limits this property. */
  limit?: StatedLimit;
  /** It only starts a spell the record says the item casts ("toss the ring …
   * The portal duplicates the effect of the gate spell"): when that has a
   * cast activity, this is the same button twice. */
  casts?: true;
}

const NAMES: Record<string, Ability> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};
const ABILITY = Object.keys(NAMES).join('|');

/** "As a Bonus Action", "use an action", "take a Magic action", "using your
 * reaction", "spend 10 minutes". */
const ACTIVATION =
  /\b(?:as|with|us(?:e|es|ing)|tak(?:e|es|ing)|spend(?:ing)?)\s+(?:(?:an?|your)\s+(?:(bonus|magic|utilize)\s+)?|the\s+(?=magic|utilize)\w+\s+)(action|reaction)\b|(?:\bspend(?:ing)?\s+(?:at least\s+)?|\bit takes\s+(?=[\w ]+ to (?:activate|wind|start|operate)\b))(\d+|one|ten)\s+(minute|hour)s?\b/gi;
/** Another creature's action: "a creature can use an action to". */
const ANOTHERS =
  /\b(?:creatures?|targets?|it|they|he|she|opponent|attacker|ally|allies|anyone|someone(?: else)?|who|that|humanoid|character)\s+(?:\w+ly\s+)?(?:(?:can|may|must|could|would|also|then|instead|either|has to|have to|takes?)\s+)*$/i;
/** "a creature can discern it … using an action". */
const ANOTHERS_CAN =
  /\b(?:creatures?|anyone|humanoids?|characters?)\b[^,;]*\b(?:can|may)\b(?![^.]*\byou\b)/i;
/** "unless a creature within it grabs the tiller as an action". */
const ANOTHERS_DOES =
  /\b(?:until|unless|if|when|once) (?:an?|any|another|the) (?:\w+ )?(?:creature|target|humanoid)\b(?!s? (?:hits?|attacks?|casts?|enters?|moves?|starts?|ends?|deals?|misses)\b)[^.;,]*$/i;
/** "As an action, a creature can …", "as an action, a dancing creature makes a
 * Wisdom saving throw to regain control": what it does to get free. One that
 * "must make" a save does so because of the bearer's action. */
const ANOTHERS_AFTER =
  /^,?\s*(?:an?|any|each|the|another)\s+(?:[\w-]+\s+){0,4}?(?:creature|target|ally|humanoid)\b(?:[^,.]{0,40}(?<!\b(?:that|who|you)\s)\b(?:can|may)\b|[^,.]{0,40}\bmakes?\b[^.]*?\b(?:to|and) (?:regain|end|free|escape|break|shake|stop|remove)s?\b)/i;
/** "A creature in possession of the hourglass can use an action", "While
 * wearing it, a creature can use an action". */
const ITS_BEARER =
  /^\W*(?:(?:in addition|furthermore|additionally)\b[^,]*, )?(?:an?|the|any) (?:creature|character) (?:in possession of|holding|wearing|carrying|playing|blowing|using|reading) (?:the|this)\b(?!.*\b(?:creature|target|it)\b)|^\W*while (?:holding|wearing|carrying|wielding) (?:it|(?:the|this)(?: [\w'’-]+){1,4}?), (?:an?|any) (?:creature|character|person)\b(?!.*\b(?:creature|target|it)\b)/i;
/** What only the one using an item does: "… and expend 1 charge". */
const PAYS =
  /^[^.;]*?\b(?:expend|spend)(?:s|ing)? (?:\d+|an?|one|two|three) [^.;]*?\bcharges?\b/i;
/** "a creature can use an action and expend 1 charge". */
const ANYONE =
  /^\W*(?:an?|any) (?:creature|character|person|user)\b[^,;.]*\b(?:can|may)\s+(?:\w+ly\s+)?$/i;
/** "unable to take a Reaction". */
const UNABLE =
  /\b(?:unable|not able|inability) to\s+$|\b(?:can['’]?t|cannot|may not|couldn['’]t|not)\s+$/i;
/** "when your companion uses an action": told of someone else. The one with
 * the item, or doing it ("loading it takes an action"), is the bearer. */
const THEY_DO =
  /\b(?:your|the|an?|its|their|this|that|each|any|another)\s+(?![^,;]*\b(?:wearer|wielder|bearer|holder|user|owner|possessor|attuned|\w+ing)\b)[^,;]{1,40}\s$/i;
const DOING = /(?:^|[,;]\s*)\w+ing\b[^,;]*$/i;
/** An attack the item changes, not a use of it: "when you use an action,
 * bonus action, or reaction to attack with a net". */
const TO_ATTACK =
  /^(?:,? (?:an? )?(?:or )?(?:bonus action|action|reaction)\b)*\s+to (?:attack|make an attack)\b/i;
/** An action that only stops, moves on or readies what another started. */
const FOLLOWS_UP =
  /^\W*(?:on (?:each of )?(?:your|a|any) (?:subsequent|later|following|next)\b|until\b|while the [\w'’ -]+? (?:persists?|remains?|lasts?|hovers?|burns?|floats?|exists?|(?:is|are) (?:active|activated|animated|lit|floating|hovering|transformed))\b|for the duration\b|during\b)/i;

type Found = ItemActivation & { index: number; end: number };

/** Words of a recipe. */
const MAKING =
  /\b(?:craft\w*|brew(?:s|ed|ing)?|harvest\w*|to (?:make|create|prepare) (?:the|this|a) (?:potion|poison|oil|item|scroll|elixir)|(?:artisan|alchemist|smith|brewer|jeweler|tinker|herbalism|poisoner)['’]?s?['’]? (?:tools|supplies|kit))\b/i;

/** Whether an action a text names is one to start something with, not one
 * that ends or steers what another did. */
function isStart(plain: string, at: Found): boolean {
  const before = sentences(plain.slice(0, at.index)).pop() ?? '';
  const after = plain.slice(at.end);
  return !(
    ONLY_AFTER.test(after) ||
    // "Immediately after you use your bonus action in this way".
    /^\s+(?:again )?in this way\b/i.test(after) ||
    ENDS_AFTER.test(after) ||
    ENDS_BEFORE.test(before) ||
    FOLLOWS_UP.test(before) ||
    // "… or until its lid is closed again using an action".
    /\buntil (?![^.]*\byou can\b)[^.,;]*$/i.test(before) ||
    // How long it takes to make, not to use.
    (/^(?:minute|hour)$/.test(at.type) &&
      MAKING.test(before + (sentences(after)[0] ?? ''))) ||
    // Not a choice: "While berserk, you must use your action to …".
    /\bmust\s*$/i.test(before)
  );
}
export const startsUse = (text: string): boolean =>
  activations(text).some((at) => isStart(untag(text), at));

/** A sentence that turns to another thing the item does. */
const ANOTHER_THING =
  /[.!?]\s+(?:in addition|additionally|alternatively|also)\b/i;

/** The action a property's cost or limit is for: the first that starts
 * something, or the one the text goes on to before the words that give the
 * cost ("In addition, you can … as an action. Once used, …"). */
function costing(plain: string): Found | undefined {
  const starts = activations(plain).filter((at) => isStart(plain, at));
  const again =
    /\b(?:can['’]t|cannot) [^.]*? again\b|\b(?:expend|spend)\w* [^.]*?\bcharges?\b/i.exec(
      plain,
    );
  if (!again) return starts[0];
  const end =
    again.index + (sentences(plain.slice(again.index))[0] ?? '').length;
  return (
    starts
      .filter(
        (at, i) =>
          at.index < end &&
          (!i || ANOTHER_THING.test(plain.slice(starts[i - 1].end, at.index))),
      )
      .pop() ?? starts[0]
  );
}

/** The actions of the bearer's a text names. */
function activations(text: string): Found[] {
  const plain = untag(text);
  const out: Found[] = [];
  for (const m of plain.matchAll(ACTIVATION)) {
    const before =
      plain
        .slice(0, m.index)
        .split(/[.!?]\s/)
        .pop() ?? '';
    const after = plain.slice(m.index + m[0].length);
    if (
      UNABLE.test(before) ||
      (/^(?:uses|takes|spends)\b/i.test(m[0]) &&
        THEY_DO.test(before) &&
        !DOING.test(before)) ||
      (!ITS_BEARER.test(before) &&
        !(ANYONE.test(before) && PAYS.test(after)) &&
        (ANOTHERS.test(before) ||
          ANOTHERS_CAN.test(before) ||
          (!/\byou(?:r)?\b/i.test(before) && ANOTHERS_DOES.test(before)) ||
          // "The rider can use an action to …".
          /\b(?!(?:you|and|or|but|also|then|instead|either)\b)[\w'’]+\s+(?:can|may|could)\s+(?:\w+ly\s+)?$/i.test(
            before,
          ))) ||
      // "When you use your action to inspire someone, …": something the
      // bearer does anyway.
      (/\byour\b/i.test(m[0]) && /\bwhen(?:ever)? you $/i.test(before)) ||
      /\b(?:until|unless) you\b[^,]*$/i.test(before) ||
      // "the door opens at your word, which you can speak as a bonus action".
      /\bwhich you can \w+\s*$/i.test(before) ||
      TO_ATTACK.test(after) ||
      ANOTHERS_AFTER.test(after)
    )
      continue;
    const at = { index: m.index, end: m.index + m[0].length };
    out.push(
      m[4]
        ? {
            type: m[4].toLowerCase() as 'minute' | 'hour',
            value: count(m[3])!,
            ...at,
          }
        : {
            type: /re/i.test(m[2])
              ? 'reaction'
              : /bonus/i.test(m[1] ?? '')
                ? 'bonus'
                : 'action',
            ...at,
          },
    );
  }
  return out;
}
/** The first of them, or undefined. */
export const activationIn = (text: string): Found | undefined =>
  activations(text)[0];

/** "When you hit a creature with this weapon", "If a creature starts its
 * turn there": what sets a property off. Not "When you do so". */
const TRIGGER =
  /(?:^|[.;,)]\s+|\band\s+)(on a hit|on a \d+(?: or (?:lower|higher|less|more))?|(?:(?:once (?:per turn|on each of your turns|a turn)|the first time),?\s+)?(?:when(?:ever)?|if|each time|immediately after|the first time)\s+(?!you do\b|you use this\b|you activate\b|you speak\b|it does\b|the save\b|used\b|thrown\b|you throw\b|you do so\b)[^.;]{3,200}?),\s(?!(?:[\w'’-]+, )*(?:and|or) )/gi;

const triggers = (plain: string) =>
  [...plain.matchAll(TRIGGER)]
    .map((m) => ({
      index: m.index + m[0].indexOf(m[1]),
      text: m[1].trim(),
    }))
    // "When you use an action to play it" is the action.
    .filter((t) => !activationIn(t.text))
    // "If the number is greater, nothing happens".
    .filter(
      (t) =>
        !/^, nothing happens\b/i.test(plain.slice(t.index + t.text.length)),
    );

// --- A saving throw -----------------------------------------------------------

const SAVE = new RegExp(
  `((?:(?:${ABILITY})(?:,\\s*(?:or\\s+)?|\\s+or\\s+)?)+)\\s+sav(?:ing throws?|es?)\\b`,
  'gi',
);
/** The verb right before it, and what makes that a demand. */
const MAKES =
  /\b(makes?|succeeds?(?: (?:on|at))?|pass|attempt|roll)\s+(?:(?:an?|the|another)\s+)?(?:successful\s+)?(?:DC\s*\d+\s*)?$/i;
const FORCES = /\b(?:forc|requir|compel|caus)\w*\b/i;
const HAS_TO =
  /\b(?:must|has to|have to|(?:forc|requir|compel|caus)\w*)\b|\bmakes?\b[^,]*$/i;
/** A save to get free of what an earlier one did, or one the bearer only
 * decides about. */
const TO_END = /^\s*to (?:regain|end|break|escape|free|shake)\b/i;
const CHOICE_OF = /\bchoose (?:if|whether)\b/i;

const SELF =
  'you|(?:the |its |your )?(?:wearer|wielder|bearer|holder|drinker|owner|user|possessor|attuned \\w+)';
const OTHERS =
  '(?:creature|target|enem|humanoid|attacker|opponent|foe|fiend|undead|dragon|beast|monster|victim|celestial|aberration|elemental|giant|construct|plant|spirit|ghost|devil|demon|angel|vampire|ooze|swarm|figure|guard|rider|bystander|character|person|people|individual|all(?:y|ies)\\b)\\w*|it|they|he|she|anyone|anything|those|others?|each|any|all|every\\w*';
const WHO = new RegExp(`\\b(${SELF}|${OTHERS})\\b`, 'gi');
const IS_SELF = new RegExp(`^(?:${SELF})$`, 'i');
const BEGINS_SELF = new RegExp(
  `^\\s*(?:(?:then|also|when|if|after|once|while|first|otherwise|instead|each time|every time|whenever) )*(?:${SELF})\\b`,
  'i',
);
/** A clause that only says more about the one before it. */
const ASIDE_CLAUSE = new RegExp(
  `^\\s*(?:other than|except|including|excluding|that\\b(?! (?:\\w+ )?(?:${OTHERS})\\b)|which|who|(?:is|are|isn['’]t|aren['’]t|has|have) |can (?:see|hear)\b|within|of your choice|unless|without|besides|not)\\b`,
  'i',
);

/** Whoever has the item, by another name. */
const BEARING =
  /\b(?:in possession of|who (?:carries|wields|wears|holds|owns|possesses|attunes)|(?:creature|character|anyone|person|one) (?:wielding|wearing|carrying|holding) (?:it|this|the))\b[^.,]*$/i;

/** Whether the one a save falls to, in the words before it, is someone other
 * than the item's bearer. */
function anothers(before: string): boolean {
  const sentence = before.split(/[.!?]["”’]?\s+/).pop() ?? '';
  // "Any character in possession of the blade must …": the bearer.
  if (BEARING.test(sentence)) return false;
  // "you can use a bonus action to force that creature to make a …".
  const forced =
    /\b(?:forc|requir|caus|compel)\w*\s+([^,]*?)\s+to\s+(?:\w+\s+)?[^,]*$/i.exec(
      sentence,
    );
  if (forced && /\bto\b/i.test(sentence.slice(forced.index)))
    return !IS_SELF.test(forced[1].trim());
  const said = sentence.replace(
    /\s*\b(?:must|has to|have to|makes?)\b[^,]*$/i,
    '',
  );
  const clauses = said.split(/[,;:]|\s+(?:and|or|then|but)\s+/);
  for (let i = clauses.length - 1; i >= 0; i--) {
    if (ASIDE_CLAUSE.test(clauses[i])) continue;
    const who = [...clauses[i].matchAll(WHO)].map((m) => m[1]);
    if (!who.length) continue;
    // "… and aware of you must": still whoever the words before are about.
    if (i && who.every((w) => IS_SELF.test(w)) && !BEGINS_SELF.test(clauses[i]))
      continue;
    // "each creature within 10 feet of you": who comes first; "you strike the
    // target must": who comes right before.
    const last = new RegExp(`\\b(${SELF}|${OTHERS})\\s*$`, 'i').exec(
      clauses[i],
    );
    // "each creature that can hear you must": not who comes last.
    const pick =
      last &&
      (!IS_SELF.test(last[1]) || !clauses[i].slice(0, last.index).trim())
        ? last[1]
        : who[0];
    if (/^(?:it|they|he|she)$/i.test(pick) && i === 0) {
      // Who it stands for, when the words before name only the bearer.
      const all = [...before.slice(0, -said.length || undefined).matchAll(WHO)]
        .map((m) => m[1])
        .filter((w) => !/^(?:it|they|he|she|any|all|each|those)$/i.test(w));
      const near = all.pop();
      return !(near && IS_SELF.test(near) && !/^you$/i.test(near));
    }
    return !IS_SELF.test(pick);
  }
  return false;
}

/** Saves that aren't the item's to force: to attune or by whoever isn't, to
 * hold concentration, against something else's effect. */
const NOT_ITS_OWN =
  /\battun(?:es?|ing|ement)\b|\b(?:isn['’]t|not|without being|aren['’]t) attuned\b|\bmaintain (?:its |your |their )?concentration\b/i;
const AGAINST =
  /^\s*(?:\(?DC [^)]*\)?\s*)?against (?:(?:an?|any|your|other) (?!spell save)|the (?:spell|effect)\b)/i;

interface FoundSave {
  /** Its place in the text without tags. */
  index: number;
  end: number;
  key: string;
}

/** The saves a property forces on someone else. */
function forcedSaves(plain: string): FoundSave[] {
  return [...plain.matchAll(SAVE)].flatMap((m) => {
    const start =
      Math.max(
        plain.lastIndexOf('. ', m.index),
        plain.lastIndexOf('! ', m.index),
      ) + 1;
    const before = plain.slice(0, m.index);
    const own = plain.slice(start, m.index);
    const end = m.index + m[0].length;
    const after = plain.slice(end);
    const sentence = own + (sentences(after)[0] ?? '');
    if (!MAKES.test(own) || !HAS_TO.test(own)) return [];
    // "At the end of every minute you wear it, make a DC 13 …": the bearer.
    if (/(?:^|,)\s*make (?:an? )?(?:DC \d+ )?$/i.test(own)) return [];
    if (AGAINST.test(after) || TO_END.test(after) || CHOICE_OF.test(own))
      return [];
    if (NOT_ITS_OWN.test(sentence)) return [];
    // "As an action, a dancing creature makes a …": to get out of it.
    const action = /^\W*(?:as|using) an? (?:bonus )?action\b/i.exec(sentence);
    if (action && ANOTHERS_AFTER.test(sentence.slice(action[0].length)))
      return [];
    if (
      !FORCES.test(own) &&
      /\b(?:can|may)\s+(?:(?!must\b|has\b|have\b)\w+\s+)*(?:make|attempt|repeat)\s[^,]*$/i.test(
        own,
      )
    )
      return [];
    if (/\brepeat\b[^,]*$/i.test(own) || !anothers(before)) return [];
    const dc = /DC\s*(\d+)\s*$/i.exec(own)?.[1] ?? '';
    return [{ index: m.index, end, key: `${m[1].trim().toLowerCase()}${dc}` }];
  });
}

/** The DC a save's words give, `undefined` for one that is only described. */
function saveDc(plain: string, at: FoundSave): PowerSave['dc'] | undefined {
  const before = plain.slice(0, at.index);
  const near = /DC\s*(\d+)\s*$/i.exec(before);
  if (near) return { value: Number(near[1]) };
  const after = plain.slice(at.end);
  const [own = ''] = sentences(after);
  const printed =
    /^\s*(?:\(\s*|(?:with|against|at) an? |against )?DC (?:of )?(\d+)\b(?!\s*(?:\+|plus))/i.exec(
      after,
    );
  if (printed) return { value: Number(printed[1]) };
  const eight = new RegExp(
    `\\b8\\s*(?:\\+|plus)[^.()]*?\\b(?:your|the (?:${SELF.replace('you|', '')})['’]s) (${ABILITY})(?: modifier)?`,
    'i',
  ).exec(plain);
  if (eight) {
    // "your Strength or Dexterity modifier (your choice)".
    if (/^\s*or\b/i.test(plain.slice(eight.index + eight[0].length)))
      return undefined;
    return { ability: NAMES[eight[1].toLowerCase()] };
  }
  if (
    // "the creator's alchemy save DC" is someone else's.
    new RegExp(
      `\\b(?:your|the (?:${SELF.replace('you|', '')})['’]s) (?:own )?(?:(?:spell|spellcasting|class|ki|bard|cleric|druid|paladin|ranger|sorcerer|warlock|wizard|artificer|monk) )*save DC\\b`,
      'i',
    ).test(own)
  )
    return /\bki save DC\b/i.test(own) ? { ability: 'wis' } : 'spell';
  if (/\bDCs?\b/.test(own)) return undefined;
  // "The save DC is equal to the result of the check".
  if (/\bDC\b[^.]{0,40}\bequal to (?!\d|your spell)/i.test(plain))
    return undefined;
  if (
    /\bDC\b[^.]*\b(?:based on|depend\w*|determined|var(?:y|ies))\b/i.test(plain)
  )
    return undefined;
  // "The DC is 20 minus half the damage".
  if (/\b(?:the|its) DC (?:is|equals|starts|for)\b(?! \d+\.)/i.test(after))
    return undefined;
  const whole =
    /\bDC\b[^.]{0,30}?\bsav(?:e|ing throw)s? (?:is|are) (\d+)\b|\bsav(?:e|ing throw) DC (?:is |of )?(\d+)\b/i.exec(
      plain,
    );
  return whole ? { value: Number(whole[1] ?? whole[2]) } : null;
}

const FAILS =
  /\bfail(?:s|ed|ure|ing)?\b|\bunsuccessful\b|\bon a (?:success|successful)\b|\bhalf as much\b/i;
/** Damage only some take or at some times: "an extra 1d6 fire damage if it is
 * day". */
const ONLY_IF =
  /\{@d(?:amage|ice) [^}]*\}\)?[^.{]*?\bdamage,? (?:if|when|while|unless)\b/i;
/** Damage by how many there are of something: no one amount to roll. */
const FOR_EACH =
  /\{@d(?:amage|ice) [^}]*\}[^,.]*\b(?:for (?:each|every)|per|times)\b/i;
const HALF =
  /\bhalf (?:as much|(?:of )?(?:the |that |this |any )?(?:\w+ )?damage|(?:that|this|as many)(?: amount)?)\b|\bhalf (?:of (?:it|that) )?(?:on|with|if|for) (?:an? |it |they )?succe\w+|\b(?:damage is halved|halv(?:e|es|ing) (?:the|this|that) (?:\w+ )?damage)\b/i;
const ON_SUCCESS =
  /^\W*(?:(?:on|with) (?:a|an) success|if (?:it|they|the \w+) succeeds?)/i;
const TAG = String.raw`\{@(?:damage|dice) ([^}|]+)[^}]*\}\)?`;
const TYPES = `(?:(?:${DAMAGE_TYPES.join('|')})(?:,? or |, | and )?)+`;
/** "plus your Strength modifier", "+ your proficiency bonus". */
const PLUS = String.raw`(?:\s*(?:\+|plus)\s*(?:your|its|the [\w ]+?['’]s) ([\w ]+?)(?: modifier| bonus)\b)?`;
/** Every amount of damage a text gives: "2d6 fire damage", "2d6 plus your
 * Strength modifier cold damage", "cold damage equal to 1d8 plus …", "1
 * piercing damage", and those that name no type or roll. */
const AMOUNT = new RegExp(
  `${TAG}${PLUS}\\s+(${TYPES})\\s*damage|(${TYPES})\\s*damage equal to ${TAG}${PLUS}` +
    `|(?<![\\w.,(]|\\b(?:DC|of|to) )(\\d+) (${TYPES})\\s*damage|(?<![\\w@ ]{12}\\{@\\w+ )\\b(\\d+d\\d+(?: ?\\+ ?\\d+)?) (${TYPES})\\s*damage|${TAG}[^.{}]{0,30}?\\bdamage\\b|\\{@damage [^}]*\\}` +
    '|\\bdamage equal to\\b|\\bthe same (?:amount of )?(?:\\w+ )?damage\\b',
  'gi',
);
const BONUS: Record<string, string> = {
  'spellcasting ability': '@attributes.spell.mod',
  spellcasting: '@attributes.spell.mod',
  proficiency: '@prof',
};
/** A modifier the text adds, as a formula of the bearer's; undefined for one
 * this doesn't know. */
const bonusOf = (named: string): string | undefined => {
  const n = named.toLowerCase();
  return NAMES[n] ? `@abilities.${NAMES[n]}.mod` : BONUS[n];
};

/** The amounts of damage in a text, in order; null for one with no type, or
 * by something this can't figure. */
function amounts(text: string): (Roll | null)[] {
  return [...text.matchAll(AMOUNT)].map((m) => {
    const said = m[3] ?? m[4] ?? m[8] ?? m[10] ?? '';
    const types = DAMAGE_TYPES.filter((t) =>
      new RegExp(`\\b${t}\\b`, 'i').test(said),
    );
    if (!types.length) return null;
    if (m[7]) return { number: 0, die: 0, bonus: m[7], kind: 'damage', types };
    const dice = parseDice(m[1] ?? m[5] ?? m[9] ?? '');
    const named = m[2] ?? m[6];
    const more = named && bonusOf(named);
    if (!dice || (named && !more)) return null;
    const bonus = [dice.bonus, more].filter(Boolean).join(' + ');
    return { ...dice, bonus, kind: 'damage', types };
  });
}

/** Hit Points a text gives by a roll. */
const HEALS = new RegExp(
  `${TAG}[^.{}]{0,50}?\\bhit points\\b|\\bhit points? equal to ${TAG}`,
  'gi',
);

/** Two amounts, one of which counts: "or 4d6 if it's a Plant". */
const EITHER =
  /\}[^.{]*?\bor\s+(?:an?\s+)?\{@d(?:amage|ice)|\binstead\b|\bdoubled?\b(?=[^.]*damage)|\bdamage\b[^.]*\bdoubled\b/i;
/** The creature types, singular or plural. */
export const KIND =
  'aberration|beast|celestial|construct|dragon|elemental|fey|fiend|giant|humanoid|monstrosit(?:y|ies)|ooze|plant|undead';
/** How long the words after a condition say it lasts. */
function lasting(after: string): Lasting | undefined {
  const m =
    /\bfor (?:up to )?(\d+|one|ten|the next|an?) (round|minute|hour|day)s?\b|\buntil the (start|end) of (your|its|their|his|her|the (?:\w+ )?(?:target|creature)['’]s) next turn\b/i.exec(
      after,
    );
  // "Poisoned for 1d6 hours and … for 1 minute": the first is its own.
  if (!m || /\bfor (?:up to )?\d*d\d/i.test(after.slice(0, m.index)))
    return undefined;
  if (m[1])
    return {
      value: count(m[1]) ?? 1,
      unit: m[2].toLowerCase() as 'round' | 'minute' | 'hour' | 'day',
    };
  return {
    until: m[3].toLowerCase() as 'start' | 'end',
    of: /^your$/i.test(m[4]) ? 'you' : 'target',
  };
}

/** What ends it: "until you have the Incapacitated condition". */
const ENDS = /\b(?:until|unless|while|if)\b(?! the (?:start|end) of)[^.:;]*/i;
const CONDITIONS =
  'blinded|charmed|deafened|frightened|grappled|incapacitated|paraly[sz]ed|petrified|poisoned|restrained|stunned|unconscious';
/** A condition's name as the rules spell it. */
export const spelt = (name: string): string =>
  name.toLowerCase().replace(/^paralysed$/, 'paralyzed');
/** A condition the words before it give the bearer, not the target: "you are
 * considered". */
const YOU_ARE =
  /\byou(?:['’]re| (?:(?:also|then|instead|can) )?(?:are|become|turn|fall|remain|count|have|gain)\b)(?![^;]*(?:,|\band\b)[^;]*\b(?:it|they|he|she|target|creature)\b)[^;.]*$/i;
/** A condition named without its tag. */
const BARE_CONDITION = new RegExp(
  `\\b(?:be|is|are|becomes?|falls?|(?:be |is )?knocked|becoming|has the|have the)\\s+(?:magically\\s+|immediately\\s+)?(${CONDITIONS})\\b`,
  'gi',
);
const ANY_CONDITION = new RegExp(
  `\\b(?:${CONDITIONS}|invisible|prone)\\b`,
  'gi',
);
const PRONE =
  /\b(?:knock(?:s|ed)?|falls?|fallen)\s+(?:\w+\s+)?prone\b|\bha(?:s|ve) the prone condition\b|\b(?:is|be|are) prone\b/i;

/** Damage taken with no amount said. */
const UNSAID = new RegExp(
  `(?<!\\b(?:until|unless|if|when|whenever|each time|time|after|while|or|that) (?:(?:it|they|you|that|the|a|an) )?(?:\\w+ )?)\\btak(?:es?|ing) (?:an? )?(?:(?:extra|additional|the|full|same amount of) )*(?:${TYPES} ?)?damage\\b|\\bhalf (?:as much|the|that|this) (?:${TYPES} ?)?damage\\b`,
  'i',
);
/** A sentence about one kind of creature. */
const ONLY_SOME = new RegExp(
  `^\\W*(?:if (?:the|a) (?:target|creature) is )?(?:an? |any )?(?:${KIND})s?\\b(?! (?:must|makes?)\\b)`,
  'i',
);
/** Another outcome of the save than failing or succeeding. */
const FURTHER =
  /\bby \d+ or more\b|\b(?:successive|subsequent)\b|\b(?:second|third|two|three) (?:times?|saves|saving throws|fail\w*)\b/i;
/** The damage of a success, as a number: "or 15 lightning damage on a
 * successful one". */
const LESS = new RegExp(
  `,? or (?:(?:\\d+ \\()?\\{@d(?:amage|ice) (\\d+d\\d+)[^}]*\\}\\)?|(\\d+)) (?:${TYPES})?\\s*damage (?:on|if|with) [^.]*\\bsucce\\w+`,
  'i',
);

/** "Each failed check deals 1 piercing damage": not the save's. */
const OF_A_CHECK = /\bfailed (?:ability )?check\b|\bcheck fails\b/i;

/** The save a property forces: the sentences from it on that speak of
 * failing or succeeding, their abilities read by `readFeatureText`. `dealt`:
 * a sentence whose damage is a hit's, written with the weapon's own.
 * Undefined when the text gives it more than this can place. */
function readSave(
  text: string,
  plain: string,
  at: FoundSave,
  dealt: (sentence: string) => boolean,
) {
  const dc = saveDc(plain, at);
  if (dc === undefined) return undefined;
  const before = plain.slice(0, at.index);
  const nth = sentences(before).length - (/[.!?]\s*$/.test(before) ? 0 : 1);
  const all = sentences(text);
  const own = all[nth] ?? '';
  // From the save itself on: "takes 2d6 cold damage and must succeed on …".
  const cut = Math.max(
    0,
    own.search(
      /\b(?:must|has to|have to|makes?|(?:forc|requir|caus)\w+)\b(?=[^.:]*\bsav)/i,
    ),
  );
  const said = [own.slice(cut)];
  for (const s of all.slice(nth + 1)) {
    const p = untag(s);
    if (forcedSaves(p).length || /\brepeats?\b/i.test(p)) break;
    if (
      AND_THEN.test(p) ||
      (!/^\W*on a (?:fail|success)/i.test(p) &&
        activations(s).some((a) => isStart(p, a)))
    )
      break;
    // "Each failed check deals 1 piercing damage".
    if (OF_A_CHECK.test(p)) continue;
    if (!FURTHER.test(p) && FAILS.test(p)) said.push(s);
  }
  const words = said.join(' ');
  const less = LESS.exec(words);
  const fail = sentences(words)
    .map((s) => s.replace(LESS, ''))
    .filter((s) => !ON_SUCCESS.test(untag(s)))
    .join(' ');
  if (/\{@d(?:amage|ice)/i.test(fail) && EITHER.test(fail)) return undefined;
  if (
    /\{@d(?:amage|ice)/i.test(own.slice(0, cut)) &&
    EITHER.test(own.slice(0, cut))
  )
    return undefined;
  // "… and on each of your following turns you can use a bonus action to deal".
  if (/\byou can\b[^.]*\{@d(?:amage|ice)/i.test(fail)) return undefined;
  if (FOR_EACH.test(words) || ONLY_IF.test(fail)) return undefined;
  const save = readFeatureText([
    `Each creature ${fail.replace(new RegExp(`(${ABILITY}) saves?\\b`, 'gi'), '$1 saving throw')}`,
  ]).save;
  if (!save) return undefined;
  // "Undead have disadvantage and take 2d8 …": only some take it.
  if (said.slice(1).some((s) => ONLY_SOME.test(untag(s)) && amounts(s).length))
    return undefined;
  // "Any creature within 5 feet of you takes an additional 1d8".
  if (
    said
      .slice(1)
      .some((s) =>
        /^\W*(?:any|an?|each|if)\b[^{]*\b(?:extra|additional) \{@d/i.test(s),
      )
  )
    return undefined;
  const failed = amounts(fail.replace(EXTRA_WORD, ''));
  // What it takes before it saves, it takes either way.
  const first = dealt(untag(own)) ? [] : amounts(own.slice(0, cut));
  // "On a hit, it deals 1d4 …" is the attack's own damage.
  if (
    first.length &&
    /\bdeals\b(?!(?:\s\w+)? (?:extra|additional))/i.test(own.slice(0, cut))
  )
    return undefined;
  if (first.length && (failed.length || /;|\beach other\b/i.test(own)))
    return undefined;
  const damage = [...first, ...failed];
  if (damage.some((d) => !d)) return undefined;
  // Damage without its amount: "damage equal to the weapon's die".
  if (!damage.length && UNSAID.test(untag(words))) return undefined;
  // "On a failed save, you become invisible to it": not the target's.
  if (
    sentences(fail).some((s) =>
      [...untag(s).matchAll(ANY_CONDITION)].some((m) =>
        YOU_ARE.test(untag(s).slice(0, m.index)),
      ),
    )
  )
    return undefined;
  const conditions = sentences(fail).flatMap((s) => {
    const found = conditionsIn(
      s
        .replace(/,? even if [^.]*/gi, '')
        // "If it fails the saving throw, it is charmed".
        .replace(/^\W*(?:if|when) [^,.]*\bfails?\b[^,.]*,/i, '')
        // "… has Disadvantage on saves against the Poisoned condition".
        .replace(
          /\bagainst (?:being |the )?\{@(?:condition|status) [^}]*\}/gi,
          '',
        )
        // "… is Blinded, and it can't be Blinded in this way again".
        .replace(
          /,? and (?:it|they|a creature) can['’]t be [^.]*\bagain\b[^.]*/gi,
          '',
        )
        // "… feels a heavy, Invisible weight": a word for something else.
        .replace(
          /\b(an? [\w-]+, )\{@(?:condition|status) [^}]*\}(?= [a-z]+)/gi,
          '$1',
        )
        // Whom it can befall, not when: "if it is Large or smaller, it's also …".
        .replace(
          /\bif (?:it|the (?:target|creature))(?: is|['’]s) (?:a creature|[\w ]+ or smaller),/gi,
          '',
        )
        .replace(ENDS, ''),
    );
    if (!/\{@(?:condition|status)/i.test(s))
      for (const m of untag(s).replace(ENDS, '').matchAll(BARE_CONDITION))
        found.push({ name: spelt(m[1]), source: '' });
    if (PRONE.test(untag(s)) && !found.some((c) => c.name === 'prone'))
      found.push({ name: 'prone', source: '' });
    return found.map((said) => {
      const c = { ...said, name: spelt(said.name) };
      const lasts =
        c.name === 'prone'
          ? undefined
          : lasting(untag(s.slice(s.toLowerCase().indexOf(said.name))));
      return { ...c, ...(lasts && { lasts }) };
    });
  });
  // "The poisoned creature is paralyzed", "While poisoned in this way, it is
  // blinded": it comes with the first and goes with it.
  for (const s of all
    .slice(nth)
    .flatMap((x) => x.split(/;\s*/).slice(x === own ? 1 : 0))) {
    // "It is incapacitated while poisoned in this way."
    const back =
      /^\W*(?:the|it|a|they)\b[^.,]*? (?:is|are|has the)(?: also)? (\w+)(?: condition)? while (\w+)\b/i.exec(
        untag(s),
      );
    const m = back
      ? [back[0], back[2], undefined, back[1]]
      : /^\W*(?:while (?:it is |they are |the \w+ is |so )?(\w+)(?: in this way)?,? (?:the|a|an|it|they)\b(?: (?:creature|target))?|(?:the|a|an) (\w+) (?:creature|target)) (?:is|are|has the|also has the)(?: also)? (\w+)(?: condition)?\b(?!,? (?:if|while|until|when)\b)/i.exec(
          untag(s),
        );
    const first =
      m && conditions.find((c) => c.name === spelt(m[1] ?? m[2] ?? ''));
    if (
      first &&
      new RegExp(`^(?:${CONDITIONS})$`, 'i').test(m[3] ?? '') &&
      !conditions.some((c) => c.name === spelt(m[3] ?? ''))
    )
      conditions.push({ ...first, name: spelt(m[3]!) });
  }
  let halved =
    HALF.test(words) || (!!less && Number(less[2]) > 0 && !!failed.length);
  if (less?.[1]) {
    // "or 4d6 on a success": the same roll's half, or another roll.
    const some = parseDice(less[1]);
    const [full] = failed;
    if (
      failed.length !== 1 ||
      some?.die !== full?.die ||
      (some?.number ?? 0) * 2 !== full?.number
    )
      return undefined;
    halved = true;
  }
  // "Regardless of whether it succeeds or fails, it takes 1d10".
  const always =
    /\b(?:regardless of|no matter) whether\b[^.]*\bsucceeds?\b[^.]*\{@d/i.test(
      words,
    );
  return {
    index: nth,
    quote: untag([own, ...said.slice(1)].join(' ')).replace(
      /\{#[^}]*\}\s*/g,
      '',
    ),
    save: {
      abilities: save.abilities,
      dc,
      damage: damage as Roll[],
      onSave:
        first.length || always
          ? 'full'
          : failed.length && halved
            ? 'half'
            : 'none',
      conditions: conditions.filter(
        (c, i) => conditions.findIndex((o) => o.name === c.name) === i,
      ),
    } satisfies PowerSave,
  };
}
/** "takes an extra 2d6 fire damage" of a failed save: it is all of it. */
const EXTRA_WORD = /\b(?:an )?(?:extra|additional) (?=\{@)/gi;
/** A sentence that starts on something else. */
const AND_THEN =
  /^\W*(?:in addition|additionally|alternatively|(?:once|when(?:ever)?) you)\b/i;

// --- Whom it reaches ------------------------------------------------------------

/** "60", "1,200". */
const FEET = String.raw`\d{1,3}(?:,\d{3})+|\d+`;
const feetOf = (said: string) => Number(said.replace(/,/g, ''));
/** "each creature within 10 feet of you", "hostile creatures within 15 feet
 * of the staff". */
const AROUND = new RegExp(
  `\\b(?:(?:each|every|any|all) (?:[\\w-]+ ){0,3}?(?:${OTHERS})|(?:[\\w-]+ ){0,3}?(?:${KIND})s|vampires|(?:[\\w-]+ ){0,3}?creatures)\\b[^.]{0,80}?\\bwithin (${FEET}) feet of (you\\b|(?:the|an?) (?:[\\w'’-]+ ){0,3}?[\\w'’-]+|it\\b|that \\w+)`,
  'i',
);
/** "each creature within 20 feet must …", with no word of what. */
const NEARBY =
  /\b(?:(?:each|every|any|all) (?:[\w-]+ ){0,3}?creature|(?:[\w-]+ ){0,3}?creatures)\b[^.]{0,40}?\bwithin (\d+) feet,? (?:must|makes?|has to|have to)\b/i;
/** "a line that is 60 feet long and 5 feet wide". */
const LINE =
  /\b(?:line|geyser|jet|beam) (?:[\w ]+ )?(?:that is |that['’]s )?(?:up to )?(\d+) f(?:ee|oo)t (long|wide)(?: and|,) (?:up to )?(\d+) f(?:ee|oo)t (?:long|wide)\b/i;
/** How far away it can be used: "a point you can see within 60 feet of you",
 * "throw it up to 20 feet"; not how far it pushes. */
const AWAY = new RegExp(
  String.raw`\b(?:point|space|spot|surface|location|creature|target|object|enemy|ground|${KIND})\b(?![^.]{0,60}\bno longer\b)[^.]{0,60}?\bwithin (${FEET}) feet\b(?! of (?!you(?:rself)?\b))|\b(?:an?|one|another) (?:[\w'’-]+ ){1,6}?within (${FEET}) feet of you(?:rself)?\b|\b(?:hurl|throw|toss|lob|launch|fire|shoot)\w*\b[^.]{0,60}?\bup to (${FEET}) feet\b|\b(?:point|space|creature|target)\b[^.]{0,40}?\bup to (${FEET}) feet away\b|(?<!\b(?:normal|long) |\baudible (?:out )?to a )\brange of (${FEET}) feet\b`,
  'i',
);

/** Whom the sentences up to the save's reach: the last to give an area gives
 * it, not one about something before. `many`: the words before the save name
 * more than one creature. */
function reach(
  told: string[],
  many: boolean,
): Pick<ItemPower, 'area' | 'range' | 'affects'> {
  const at = told.findLastIndex(
    (s) => LINE.test(s) || areaOf(s) || AROUND.test(s) || NEARBY.test(s),
  );
  const plain = told.slice(Math.max(0, at)).join(' ');
  const earlier = told.join(' ');
  const out: Pick<ItemPower, 'area' | 'range' | 'affects'> = {};
  const line = LINE.exec(plain);
  const shape: FeatureArea | undefined = line
    ? {
        shape: 'line',
        size: Number(/long/i.test(line[2]) ? line[1] : line[3]),
        width: Number(/long/i.test(line[2]) ? line[3] : line[1]),
      }
    : areaOf(plain);
  const around = AROUND.exec(plain) ?? NEARBY.exec(plain);
  const you = around && /^you$/i.test(around[2] ?? '');
  const away = AWAY.exec(around ? earlier.replace(around[0], '') : earlier);
  if (shape && (!around || plain.indexOf(String(shape.size)) <= around.index))
    out.area = shape;
  else if (around)
    out.area = {
      // Around the bearer it moves with them; around a point it doesn't.
      shape: you ? 'radius' : 'sphere',
      size: feetOf(around[1]),
    };
  const feet = away?.slice(1).find(Boolean);
  if (
    out.area &&
    (/^(?:cone|line|emanation)$/.test(out.area.shape) ||
      (you && out.area.shape === 'radius') ||
      /\b(?:centered on|around|originat\w+ from) (?:you|yourself)\b/i.test(
        plain,
      ))
  )
    out.range = 'self';
  else if (feet) out.range = feetOf(feet);
  if (out.area && /\bcreatures?\b[^.,]{0,12}\bof your choice\b/i.test(plain))
    out.affects = 'chosen';
  else if (
    !out.area &&
    !many &&
    // "up to three creatures".
    !/\b(?:two|three|four|five|six|\d+) (?:\w+ ){0,2}?(?:creatures|targets)\b/i.test(
      earlier,
    ) &&
    /\b(?:an?|one|the|that) (?:\w+ )?(?:creature|target|humanoid)\b/i.test(
      plain,
    )
  )
    out.affects = 'one';
  return out;
}

// --- What it costs ---------------------------------------------------------------

const CHARGES =
  /\b(?:expend(?:s|ed|ing)?|spend(?:s|ing)?|us(?:e|es|ing)|costs?(?: of)?|consum(?:e|es|ing))\s+(?:any\s+)?(?:(?:an?|your) (?:bonus )?(?:action|reaction) and (?:expend |spend )?)?(\d+|an?|one|two|three|four|five|six)\s+(?:(?:more|or more)\s+)?(?:of\s+(?:its|(?:the|this|an?)(?:\s+[\w'’-]+){1,5}?|these|your|their)\s+)?(?:\w+\s+)?charges?\b(?!\s+or\b)|\((\d+|one|two|three) charges?\)/i;
const MORE_CHARGES =
  /\b\d+(?: to | or |\s*[-–]\s*)\d+ (?:of [\w' -]+? )?charges\b|\bfor every charge\b|\ba number of (?:its |the [\w' -]+? )?charges\b|\b(?:or more|up to|any number of|all|as many)\s+(?:\w+\s+){0,2}(?:of (?:its|the[\w' -]+?) )?(?:\w+ )?charges\b|\bfor each (?:additional |extra )?charge\b|\bper charge\b|\bcharges? (?:per|for each|for every)\b|\bcharges? or\b/i;

/** The charges it gets back or can have, not what it spends. */
const STORED =
  /\b(?:regain|recover|hold|ha[sv]e?|store|gain|lose|losing|contain)\w*\b(?:(?!\b(?:expend|spend)(?:ing)?\b)[^.])*?\bcharges?\b/gi;

const chargesOf = (m: RegExpExecArray): number | undefined => {
  const said = m[1] ?? m[2];
  return /^an?$/i.test(said) ? 1 : (count(said) ?? undefined);
};
/** What each entry of a list costs, when the words that lead to it say so:
 * "you can expend 1 charge to use one of the following properties". */
function leadCost(p: ItemPassage): number | undefined {
  const lead = sentences(untag(p.intro)).find((s) => LEADS.test(s));
  const m = lead && CHARGES.exec(lead);
  return m ? chargesOf(m) : undefined;
}

/** How many charges it takes: a number, 'varies', or none. */
function cost(p: ItemPassage, plain: string): number | 'varies' | undefined {
  if (p.cost) return p.cost;
  if (MORE_CHARGES.test(plain.replace(STORED, ''))) return 'varies';
  const m = CHARGES.exec(plain);
  const n = m && chargesOf(m);
  if (n) return n;
  return (
    leadCost(p) ??
    (MORE_CHARGES.test(untag(p.intro)) && /\bcharges?\b/i.test(p.intro)
      ? 'varies'
      : undefined)
  );
}

// --- Using it ---------------------------------------------------------------------

/** What a plain use can't stand for: a spell cast, an attack made, another
 * form or creature. */
const MORE_THAN_USE =
  /\bcast(?:s|ing)?\b|\b(?:make|makes|making) (?:an?|one|two) (?:[\w-]+ ){0,3}attacks?\b|\bas (?:if by|with|per) the\b|\bthe effects? of (?:the|an?) [^.]*\bspell\b/i;
/** An action that ends or steers what is already going on. */
const ONLY_AFTER =
  /^[\s,]*(?:on your turns?,? )?(?:to|you can)?\s*(?:\w+ly\s+)?(?:end|dismiss|move|deactivate|extinguish|douse|cancel|release (?:it|them|the (?:creature|target|object))\b|revert|remove|doff|stop|return|retract|recall|(?:shift|change|turn|switch|transform|go) back|resume|(?:command|direct|control) (?:how|the|it|them)\b(?! command))\b/i;
/** The words around an action that show the same: "It reverts early if you
 * use an action to speak the command word again", "can be dismissed as an
 * action". */
const ENDS_BEFORE =
  /\b(?:reverts?|ends?|disappears?|vanish(?:es)?)\b[^.]*\b(?:if|when)\b[^.]*$|\b(?:dismiss|doff|end|deactivat|extinguish)(?:ed)?\b,?[^,.]*$/i;
const ENDS_AFTER =
  /^[^.]*\b(?:again\b|ending (?:the|its|this))|^ up to \w+ times\b/i;

const CHECK = new RegExp(
  `(?:\\byou (?:can |must |may )?(?:then )?|(?:^|[.,]\\s+)(?=make\\b))(?:make|attempt|succeed on)[^.]{0,20}? DC (\\d+) (${ABILITY})(?: \\(([\\w ]+)\\))? check\\b`,
  'i',
);
const AND_CHECK = new RegExp(
  `${CHECK.source.replace('\\byou', '\\b(?:and|action to)')}|\\bwith a successful DC (\\d+) (${ABILITY})(?: \\(([\\w ]+)\\))? check\\b`,
  'i',
);

/** Who the save falls to only by coming upon it later: "a creature that
 * enters the fog or starts its turn there". */
const LATER =
  /\b(?:enters?|steps? (?:on|in)|starts? (?:its|their) turn|ends? (?:its|their) turn|moves? (?:to|into|through|within)|(?:attempts|tries) to|comes? within|crosses|the first time|at the (?:start|end) of (?:its|their) turns?)\b/i;

/** One hit by what was coated or loaded before: "A creature hit by the
 * poisoned weapon must …". */
const HIT_BY =
  /\b(?:creature|target) hit (?:by|with) (?:an?|the|this|that) (?:\w+ )*?(?:weapon|ammunition)\b/i;

/** The place of the last thing that sets a save off by itself, before it. */
function setOff(
  plain: string,
  at: FoundSave,
): ReturnType<typeof triggers>[0] | undefined {
  const last = Math.max(
    plain.lastIndexOf('. ', at.index),
    plain.lastIndexOf('; ', at.index),
  );
  const start = last < 0 ? 0 : last + 2;
  const own = plain.slice(start, at.index);
  // No further back than the two sentences before the save's.
  const near = triggers(plain)
    .filter(
      (t) =>
        t.index < at.index &&
        sentences(plain.slice(t.index, at.index)).length <= 3,
    )
    // "If you spend the last charge, roll a d20. On a 1, …".
    .map((t, i, all) =>
      i && /^on a \d/i.test(t.text)
        ? {
            ...t,
            text: `${t.text}, ${all[i - 1].text[0].toLowerCase()}${all[i - 1].text.slice(1)}`,
          }
        : t,
    )
    .filter(
      (t, i, some) => !(i && POINTLESS.test(t.text)) || i < some.length - 1,
    )
    // "On a hit, it takes 1d6 …, and if the target is Large or smaller, it
    // must": the hit.
    .filter(
      (t, i, some) =>
        !i || !ABOUT_TARGET.test(t.text) || /^if\b/i.test(some[i - 1].text),
    )
    .pop();
  // "… or until an attack using this weapon hits a creature. That creature
  // must …": the hit, not the action before it.
  const hit =
    /\buntil (an attack\b[^.,;]*? hits\b[^.,;]*)[.;]\s+(?=(?:the|that) (?:creature|target)\b[^.]*$)/i.exec(
      plain.slice(0, at.index),
    );
  if (hit) return { index: hit.index, text: `When ${hit[1]}` };
  const who = own
    .replace(/,? you can (?:\w+ to )?(?:forc|caus|requir|compel)\w* .*$/i, '')
    .replace(/ (?:is|are|becomes?)\b[^,]* and must$/i, '')
    .replace(/\b(?:must|makes?|has to|have to)\b[^,]*$/i, '')
    .trim();
  if (
    (LATER.test(who) || (!near && HIT_BY.test(who))) &&
    !/^you can\b/i.test(who) &&
    !(near && near.index >= start)
  )
    return {
      index: start,
      text:
        /(?:^|[,;:—]\s*(?:and\s+|because\s+)?)((?:an?|any|each|every)\s[^,]*)$/i.exec(
          who,
        )?.[1] ?? who,
    };
  return near;
}

/** Healing by how many, on top of other healing, or turn after turn. */
const NOT_ONCE =
  /\b(?:per|for (?:each|every)|extra|additional|at the (?:start|end) of (?:each|its|their|your))\b/i;

/** A property the text gives more to than this could place, so none of it is
 * written: half a button would mislead. */
export interface Unread {
  /** What it couldn't place: "damage", "a second save". */
  what: string;
  quote: string;
}
interface Passage {
  powers: ItemPower[];
  unread: Unread[];
  /** Sentences only the text needs to tell (`item-tally.ts`). */
  noted?: string[];
}
const CASTS = /\bcast(?:s|ing)?\b[^.]*\{@spell /i;
type Costs = Pick<ItemPower, 'spends' | 'limit'>;

/** An attack the item makes, not one that sets something off. */
const ATTACKS =
  /(?<!\b(?:when|whenever|if|time|once|after|before|while) (?:you|a creature|it) (?:then )?)\bmakes? (?:an?|one|two|three|another) (?:[\w-]+ ){0,3}attacks?\b(?! rolls?\b(?! with an? \+))/i;
/** Whom the save is for, not what sets it off: "if the target is a
 * creature, it must". */
const ABOUT_TARGET =
  /^if (?:the|that|an?|your?) (?:[\w-]+ )?(?:target|creature|attacker)\b(?![^,]*\b(?:hits?|tries|attempts?|attacks?|fails?|enters?|starts?|moves?|ends?|casts?|touch\w*|opens?|eats?|drinks?|smells?)\b)/i;
/** Something the item does right after the action, not a time to wait for:
 * "When the flask shatters, …". */
const AT_ONCE =
  /^(?:when|once|as) (?:it|the|this|that)\b(?! (?:target|creature|attacker|wearer|wielder|bearer|holder)\b)[^,]*\b(?:shatters?|explodes?|lands?|strikes?|reach(?:es)?|impacts?|breaks?|appears?|opens?|bursts?|detonates?|erupts?|hits (?:the ground|a (?:solid )?surface))\b/i;
/** Says nothing by itself. */
const POINTLESS =
  /^(?:when|whenever|if|each time) (?:this happens|(?:its|the) effect (?:occurs|happens)|(?:struck|opened|cast|activated)|it does)\b[^,]*$/i;

const inOneSentence = (plain: string, from: number, to: number): boolean =>
  !/[.!?]["”’]?\s/.test(plain.slice(Math.min(from, to), Math.max(from, to)));

/** A save the text asks for that `forcedSaves` didn't take: the bearer's own,
 * or one someone only may make. */
function otherSaves(plain: string, taken: FoundSave[]): boolean {
  const abilities = new Set(taken.map((t) => t.key.replace(/\d+$/, '')));
  return [...plain.matchAll(SAVE)].some((m) => {
    if (abilities.has(m[1].trim().toLowerCase())) return false;
    const own = sentences(plain.slice(0, m.index)).pop() ?? '';
    const after = plain.slice(m.index + m[0].length);
    if (!MAKES.test(own) || /\brepeat\b[^,]*$/i.test(own)) return false;
    // What another's save sets off: "when a creature makes a Dexterity …".
    if (/\b(?:when|whenever|if|each time)\b[^,]*$/i.test(own)) return false;
    return (
      (HAS_TO.test(own) ||
        /^\s*make\b/i.test(own) ||
        /\bcan (?:\w+ )?(?:make|attempt)\b[^,]*$/i.test(own)) &&
      !AGAINST.test(after)
    );
  });
}

/** How many amounts of damage and healing rolls the sentences from `from`
 * on give, but for a hit's own (`dealt`). */
const rollsFrom = (
  all: string[],
  from: number,
  dealt: (sentence: string) => boolean,
): number =>
  all
    .slice(Math.max(0, from))
    .filter((s) => !dealt(untag(s)) && !OF_A_CHECK.test(s))
    .reduce(
      (n, s, i, all) =>
        // The same save again: "A creature that enters it later must make …".
        i && again(s) && all.slice(0, i).some(again)
          ? // But for what it takes before that save.
            n +
            amounts(s.slice(0, Math.max(0, s.search(/\b(?:must|makes?)\b/i))))
              .length
          : n +
            amounts(s.replace(LESS, '')).length +
            [...s.matchAll(HEALS)].length,
      0,
    );
const again = (s: string): boolean => forcedSaves(untag(s)).length > 0;
/** The number of the sentence a place in the plain text is in. */
const sentenceAt = (plain: string, index: number): number =>
  Math.max(0, sentences(plain.slice(0, index + 1)).length - 1);

/** What can be done again for as long as it lasts. */
const ONGOING =
  /^\W*(?:for the duration|on each of your turns)\b|\ban? (?:bonus )?action on each of your turns\b/i;

/** One property, or nothing of it when its words hold more than was read. */
function readPassage(
  p: ItemPassage,
  rec: Entity,
  dealt: (sentence: string) => boolean,
): Passage {
  const found = readProperty(p, rec, dealt);
  const { powers } = found;
  if (!powers.length) return found;
  const plain = untag(p.text);
  const all = sentences(p.text);
  const starts = activations(p.text).filter(
    (a) =>
      isStart(plain, a) && !CASTS.test(all[sentenceAt(plain, a.index)] ?? ''),
  );
  const at = (words: string) => {
    const i = plain.toLowerCase().indexOf(words.toLowerCase().slice(0, 40));
    return i < 0 ? [] : [i];
  };
  const from = Math.min(
    ...powers.flatMap((o) => at(o.quote)),
    ...powers.flatMap((o) => at(o.activation.condition ?? '§')),
    ...starts.map((a) => a.index),
  );
  // "… or take", with the rest in a paragraph of its own.
  const broken = powers.find(
    (o) => o.save && !/[.!?:…)\]"”’]$/.test(o.quote.trim()),
  );
  if (broken)
    return {
      powers: [],
      unread: [
        { what: 'a sentence that breaks off', quote: broken.quote.trim() },
      ],
    };
  const { left, noted } = tally(
    {
      text: p.text,
      cost: p.cost ?? leadCost(p),
      from: Number.isFinite(from) ? sentenceAt(plain, from) : 0,
      casts: CASTS.test(p.text),
      actions: starts.map((a) => ({
        type: a.type,
        sentence: untag(all[sentenceAt(plain, a.index)] ?? '').trim(),
      })),
      dealt,
    },
    powers,
  );
  if (!left.length) return { ...found, noted };
  return {
    powers: [],
    unread: found.unread.length
      ? found.unread
      : [
          {
            // Of one sentence, the one quoted.
            what: [
              ...new Set(
                left
                  .filter((l) => l.sentence === left[0].sentence)
                  .map((l) => `${l.what} (${l.said})`),
              ),
            ]
              .slice(0, 3)
              .join(', '),
            quote: left[0].sentence,
          },
        ],
  };
}

/** "up to 3 of its charges", "1 or more charges", "any number of charges";
 * the first group the most. */
const SOME_CHARGES =
  /\b(?:up to (\d+|two|three|four|five|six)|(\d+|one|two|three) or more|any number|(?<=\b(?:expend|spend) )all)(?: of)?(?: (?:its|the [\w'’ -]+?|their|these))? (?:\w+ )?charges\b/i;
/** Something it is made to do by paying: "you can expend 1 of its charges to
 * …". */
const PAYING = /\b(?:expend|spend)(?:ing)? [^.]*?\bcharges?\b/i;

/**
 * A property with words this can't place, read without them: the save, the
 * healing or the plain use it has for sure, with the sentences left out as
 * what is unread (2026-12-24: a button for part of it beats none). Its
 * cost and its limit are always the whole property's.
 */
function readInPart(
  p: ItemPassage,
  rec: Entity,
  dealt: (sentence: string) => boolean,
  whole: Passage,
): Passage {
  const { powers, unread } = partOf(p, rec, dealt, whole);
  if (!powers.length || powers.some((o) => o.spends || o.limit))
    return { powers, unread };
  // A button that takes nothing though its text names a price says so.
  const told = unread.map((u) => u.quote).join(' ');
  const owed = [...costsIn(p.text), ...limitsIn(p.text)].filter(
    (s) => !told.includes(s),
  );
  return {
    powers,
    unread: [
      ...unread,
      ...owed.map((quote) => ({ what: 'what it costs', quote })),
    ],
  };
}

function partOf(
  p: ItemPassage,
  rec: Entity,
  dealt: (sentence: string) => boolean,
  whole: Passage,
): Passage {
  const plain = untag(p.text);
  if (/\{@card /.test(p.text)) return whole;
  // The fewest it takes, more to choose as it is used.
  const some = SOME_CHARGES.exec(plain);
  const least = count(some?.[2] ?? '') ?? 1;
  const fewest = least === 1 ? '1 charge' : `${least} charges`;
  const one = some ? { ...p, text: p.text.replace(SOME_CHARGES, fewest) } : p;
  const upTo = some ? (count(some[1] ?? '') ?? 0) : undefined;
  const casts = CASTS.test(p.text) || /\{@spell /.test(p.text);
  // Done on each of the bearer's turns: a limit is of what started it.
  const eachTurn = /\bon each of your (?:\w+ )?turns\b/i.test(plain);
  const price = some ? least : cost(one, untag(one.text));
  // Nor one the text puts in words that were already found not to fit.
  const unsure = whole.unread.some((u) => /^how often/.test(u.what));
  const limit = casts || eachTurn || unsure ? null : ownLimit(p, rec);
  const lines = sentences(one.text);
  const own = lines.map((s) => untag(s).trim());
  const paying = own.findIndex((s) => PAYING.test(s) && !/\bcast/i.test(s));
  const costs: Costs = {
    ...(typeof price === 'number' &&
      (!casts || paying >= 0) && { spends: price }),
    ...(limit && { limit }),
  };
  const asSaid = <T extends { quote: string }>(o: T): T =>
    some ? { ...o, quote: o.quote.replace(fewest, some[0]) } : o;
  const paid = (o: ItemPower): ItemPower => {
    const full = o.spends || o.limit ? o : { ...o, ...costs };
    return asSaid({
      ...full,
      ...(upTo != null && full.spends && { upTo }),
    });
  };
  // The action it takes, or what it is paid for: a plain use.
  const use = costing(untag(one.text));
  const at = use ? sentenceAt(untag(one.text), use.index) : paying;
  const said = own[at];
  const plainUse =
    said &&
    !/\bcast(?:s|ing)?\b/i.test(said) &&
    // Getting its charges back has a button of its own.
    !/\bregain (?:all|\d+|\w+)\b[^.]*\bcharges?\b/i.test(said) &&
    (use || (paying >= 0 && costs.spends))
      ? {
          name: p.name,
          quote: said,
          activation: use
            ? { type: use.type, ...(use.value && { value: use.value }) }
            : {
                type: 'special' as const,
                ...(triggers(said).length && {
                  condition: triggers(said).pop()!.text,
                }),
              },
        }
      : undefined;
  const missing = (out: string[]): Unread[] => {
    const rest = out.filter(
      (s) => !whole.unread.some((u) => s.includes(u.quote.trim())),
    );
    return [
      ...whole.unread,
      ...(rest.length
        ? [asSaid({ what: 'the rest of it', quote: rest.join(' ') })]
        : []),
    ];
  };
  /** What was read, paid by what takes the action. */
  const built = (powers: ItemPower[], unread: Unread[]): Passage => {
    const [first, ...more] = powers;
    const starts =
      !use || !plainUse || first.activation.type === use.type || !!first.spends;
    return {
      powers: starts
        ? [paid(first), ...more.map(asSaid)]
        : [
            paid(plainUse),
            ...powers.map((o) =>
              asSaid({
                ...o,
                name: o.name && `${o.name}: ${o.save ? 'Save' : 'Effect'}`,
                follows: true as const,
              }),
            ),
          ],
      unread,
    };
  };
  // Without what can't be placed, one sentence at a time.
  const kept = [...lines];
  const out: string[] = [];
  let found = some ? readPassage(one, rec, dealt) : whole;
  for (let i = 0; i < 6 && !found.powers.length && found.unread.length; i++) {
    const quote = found.unread[0].quote.trim();
    const k = kept.findIndex((s) => {
      const words = untag(s).trim();
      return words.includes(quote) || quote.includes(words);
    });
    if (k < 0) break;
    out.push(untag(kept.splice(k, 1)[0]).trim());
    if (!kept.length) break;
    found = readPassage({ ...one, text: kept.join(' ') }, rec, dealt);
  }
  if (found.powers.length)
    return built(found.powers, [...missing(out), ...found.unread]);
  // A save alone, with what failing it does.
  const nth = own.findIndex((s) => forcedSaves(s).length);
  if (nth >= 0) {
    let to = nth + 1;
    while (/^\W*on a (?:fail|success)/i.test(own[to] ?? '')) to++;
    for (const end of new Set([to, nth + 1])) {
      const save = readPassage(
        { ...one, text: lines.slice(nth, end).join(' ') },
        rec,
        dealt,
      );
      if (save.powers.some((o) => o.save))
        return built(
          save.powers,
          missing(own.filter((_, i) => i !== at && (i < nth || i >= end))),
        );
    }
  }
  if (!plainUse) return whole;
  return {
    powers: [paid(plainUse)],
    unread: whole.unread.length
      ? whole.unread
      : [{ what: 'what using it does', quote: asSaid(plainUse).quote }],
  };
}

function readProperty(
  p: ItemPassage,
  rec: Entity,
  dealt: (sentence: string) => boolean,
): Passage {
  const none: Passage = { powers: [], unread: [] };
  const plain = untag(p.text);
  if (/\{@card /.test(p.text)) return none;
  const saves = forcedSaves(plain);
  const starts = activations(p.text).filter((a) => isStart(plain, a));
  const casts = /\bcast(?:s|ing)?\b[^.]*\{@spell /i.test(p.text);
  /** Nothing of it, when there is something to do. */
  const leave = (what: string, quote: string): Passage => ({
    powers: [],
    unread: [{ what, quote: quote.trim() }],
  });
  const sentenceOf = (index: number) =>
    sentences(plain)[sentenceAt(plain, index)] ?? plain;
  // Two different saves: which goes with what is the model's to say.
  if (new Set(saves.map((s) => s.key)).size > 1)
    return leave('more than one save', sentenceOf(saves[1].index));
  const stated = cost(p, plain);
  if (stated === 'varies')
    return saves.length || (starts.length && !casts)
      ? leave(
          'a cost in charges that varies',
          sentences(plain).find((s) =>
            MORE_CHARGES.test(s.replace(STORED, '')),
          ) ?? untag(p.intro),
        )
      : none;
  // A spell's own cost and limit are its cast activity's.
  const forSpell = (index: number) =>
    /\bcast(?:s|ing)?\b[^.]*\{@spell /i.test(
      sentences(p.text)[sentenceAt(plain, index)] ?? '',
    );
  const paidAt =
    [...plain.matchAll(new RegExp(CHARGES.source, 'gi'))].find(
      (m) => !forSpell(m.index),
    )?.index ?? -1;
  const spellsOnly = paidAt < 0 && CHARGES.test(plain);
  const price = paidAt > 0 ? cost(p, plain.slice(paidAt)) : stated;
  // What can be done each turn while it lasts costs nothing more.
  const costsOf = (index: number): Costs => {
    const own = sentenceOf(index).trim();
    // Nor is a step back, or something done with what was turned on.
    if (
      ONGOING.test(own) ||
      (/\b(?:in|during) this (?:way|form|state|time)\b(?![^.]*\bagain\b)/i.test(
        own,
      ) &&
        starts.some((a) => a.index < index))
    )
      return {};
    const limit = apartDeed(p) ? null : ownLimit(p, rec);
    return {
      ...(price && price !== 'varies' && !spellsOnly && { spends: price }),
      ...(limit && !casts && { limit }),
    };
  };
  const act = (from: Found | undefined): ItemActivation => ({
    type: from?.type ?? 'special',
    ...(from?.value && { value: from.value }),
  });
  const all = sentences(p.text);
  const [at] = saves;
  if (!at) {
    const paid = readPaidDamage(p, plain, costsOf(0));
    if (paid)
      return rollsFrom(all, 0, dealt) > paid.damage!.length
        ? leave('more damage', rolled(all) ?? paid.quote)
        : { powers: [paid], unread: [] };
    const struck = readAttack(p, plain, costsOf, act, dealt);
    if (struck) return struck;
    const use = costing(plain);
    if (!use) return none;
    return readUse(p, plain, use, act(use), costsOf(use.index), dealt);
  }

  // What sets it off: an action, or something that happens.
  const setsOff = setOff(plain, at);
  const about = setsOff && ABOUT_TARGET.test(setsOff.text);
  const lone = !!setsOff && /^if\b/i.test(setsOff.text);
  const sooner = (a: Found) => a.index < at.index;
  const own = (
    starts.some(sooner)
      ? starts.filter(sooner)
      : activations(p.text).filter(sooner)
  ).filter(
    (a) =>
      !/[.!?]\s+alternatively,? (?:if|when(?:ever)?)\b/i.test(
        plain.slice(a.end, at.index),
      ),
  );
  // "For the duration, you can use a bonus action on each of your turns to …":
  // the action before it, which paid for that, is a use of its own.
  const latest = activations(p.text).filter(sooner).pop();
  const opening =
    latest && ONGOING.test(sentenceOf(latest.index).trim())
      ? starts.find((a) => a.index < latest.index)
      : undefined;
  const before = opening
    ? latest
    : own.length
      ? // The last, unless it goes on from the one before.
        (own
          .filter(
            (a, i) =>
              !i || ANOTHER_THING.test(plain.slice(own[i - 1].end, a.index)),
          )
          .pop() ?? own[0])
      : undefined;
  const costs = costsOf((before ?? at).index);
  let near = about ? undefined : setsOff;
  if (near && before && near.index > before.index && AT_ONCE.test(near.text))
    near = undefined;
  // With an action, an "if" is a condition on the save and not another time.
  if (
    near &&
    lone &&
    before &&
    before.index < near.index &&
    !LATER.test(near.text) &&
    inOneSentence(plain, near.index, at.index)
  )
    near = undefined;
  // "If something is in the space, … An unwilling target must …".
  if (
    near &&
    lone &&
    !inOneSentence(plain, near.index, at.index) &&
    /^(?:an?|any) /i.test(sentenceOf(at.index).trim())
  )
    near = undefined;
  const together =
    !!near && !!before && inOneSentence(plain, near.index, before.index);
  const apart = !!near && !together && (!before || near.index > before.index);
  const said = before ?? (near ? undefined : activationIn(p.intro));
  const from = apart
    ? sentenceAt(plain, near!.index)
    : Math.min(
        before ? sentenceAt(plain, before.index) : Infinity,
        near ? sentenceAt(plain, near.index) : Infinity,
        sentenceAt(plain, at.index),
      );

  // How far back what it does may start: "On a hit, …" is of the attack the
  // sentence before makes, a hit after an action of that action, and a save
  // nothing sets off of all that is said before it.
  let since = from;
  if (!before && !near) since = 0;
  else if (near && /^on a hit\b/i.test(near.text))
    since = Math.max(0, from - 1);
  else if (near && before && /\bhits?\b/i.test(near.text))
    since = Math.min(from, sentenceAt(plain, before.index));

  // Not once, when it is used, but time and again.
  if (
    /^[^.;,]*?\bat the (?:start|end) of (?:each|every)\b/i.test(
      plain.slice(at.end),
    )
  )
    return leave('a save that comes round again', sentenceOf(at.index));
  if (otherSaves(plain, saves))
    return leave(
      'another save',
      sentences(plain).find((s) => otherSaves(s, saves)) ??
        sentenceOf(at.index),
    );
  // "You can make a DC 15 Constitution check to blow it."
  if (CHECK.test(plain.slice(0, at.index)))
    return leave(
      'a check before the save',
      sentenceOf(CHECK.exec(plain)?.index ?? at.index),
    );
  const found = readSave(p.text, plain, at, dealt);
  if (!found) return leave('more than its save', sentenceOf(at.index));
  // An "if" that no action goes before is about what is said before it.
  if (
    rollsFrom(all, lone && !before ? 0 : since, dealt) >
    found.save.damage.length
  )
    return leave(
      'more damage than its save deals',
      // The one beyond its own, when it is in another sentence.
      rolled(
        all.filter(
          (s, i) =>
            i >= (lone && !before ? 0 : since) &&
            !dealt(untag(s)) &&
            !found.quote.includes(untag(s).trim()),
        ),
      ) ?? found.quote,
    );
  // "The damage increases to 2d12 if it's between dusk and dawn".
  const grows = all
    .slice(since)
    .find((s) => /\bdamage\b[^.]*\bincreas\w* to \{@d/i.test(s));
  if (grows) return leave('more damage than its save deals', untag(grows));
  const strikes = sentences(plain)
    .slice(since)
    .find((s) => ATTACKS.test(s));
  if (strikes) return leave('an attack', strikes);

  // An "if" in the save's own sentence is a condition on it, whatever the
  // action; one of an earlier sentence is another matter.
  const why =
    apart || together
      ? near
      : setsOff && inOneSentence(plain, setsOff.index, at.index)
        ? setsOff
        : undefined;
  const condition =
    why && !POINTLESS.test(why.text) && !(about && before)
      ? why.text
      : undefined;
  // "… must make a save whenever it attacks you".
  const each =
    /^[^.,;]{0,12}?((?:whenever|each time|the first time) [^.;]+?)(?:,? or\b|[.;,]| \(|$)/i.exec(
      plain.slice(at.end).trimStart(),
    )?.[1];
  const save: ItemPower = {
    name: p.name,
    quote: found.quote,
    activation: {
      ...(apart ? { type: 'special' as const } : act(said)),
      ...((condition ?? each) && { condition: condition ?? each }),
    },
    save: found.save,
    ...reach(
      sentences(plain)
        .slice(apart ? Math.max(0, from - 1) : 0, found.index + 1)
        // Not how far its light goes.
        .filter(
          (s, i, some) =>
            i === some.length - 1 || !/\b(?:bright|dim) light\b/i.test(s),
        ),
      /\b(?:each|every|all)\b|\bcreatures\b|\bany (?:\w+ )?creature (?:in|within)\b/i.test(
        (sentences(plain.slice(0, at.index)).pop() ?? '').replace(
          /\bof (?:each|all|its)\b/gi,
          '',
        ),
      ),
    ),
  };
  // What failing by more adds is a second outcome, which dnd5e's save has no
  // place for.
  const by = all.find(
    (s, i) => i > found.index && /\bby \d+ or more\b/i.test(untag(s)),
  );
  const more: Unread[] = by
    ? [{ what: 'failing by more', quote: untag(by) }]
    : [];
  // Coming upon it later isn't what spends the charge, nor is an accident
  // with it a use of it.
  const later =
    apart &&
    (LATER.test(near!.text) ||
      HIT_BY.test(near!.text) ||
      /^on a \d/i.test(near!.text)) &&
    !/\bcharges?\b/i.test(found.quote);
  // An action first, the save later: the action is what costs, unless the
  // charge is spent once the save is due.
  const using: Passage = opening
    ? readUse(
        p,
        sentences(plain).slice(0, sentenceAt(plain, latest!.index)).join(' '),
        opening,
        act(opening),
        costsOf(opening.index),
        dealt,
      )
    : apart && before && !casts
      ? readUse(
          p,
          plain.slice(0, near!.index),
          before,
          act(before),
          paidAt >= near!.index ? {} : costs,
          dealt,
        )
      : { powers: [], unread: [] };
  if (using.unread.length) return using;
  const first = using.powers;
  if (first.length) {
    if (p.name) save.name = `${p.name}: Save`;
    save.follows = true;
    return {
      powers: [
        ...first,
        near && paidAt >= near.index && costs.spends
          ? { ...save, ...costs }
          : save,
      ],
      unread: more,
    };
  }
  if (later && (costs.spends || costs.limit))
    return leave(
      'a cost',
      sentences(plain).find(
        (s) => CHARGES.test(s) || /\bagain\b|\bonce per\b/i.test(s),
      ) ?? sentenceOf(at.index),
    );
  return {
    powers: [
      {
        ...save,
        ...(!later && costs),
        // The spell it comes with has the cost.
        ...(casts && { follows: true as const }),
      },
    ],
    unread: more,
  };
}

/** Without a limit on turning the item on, when this property is another:
 * "Once the shield has been activated, it can't be activated again". */
function ownWords(text: string): string {
  const all = sentences(text);
  const rest = all
    .filter((s) => !/\bcan['’]t be activated again\b/i.test(untag(s)))
    .join(' ');
  return /\bactivat/i.test(untag(rest)) ? text : rest;
}

/** Whether the paragraph a property's limit has to itself is about something
 * the property doesn't do: "Once the fan reduces damage in this way, …". */
function apartDeed(p: ItemPassage): boolean {
  if (!p.apart) return false;
  const all = sentences(untag(p.text));
  const said = all.find((s) => /\bagain (?:until|for)\b/i.test(s));
  return (
    !!said &&
    /\b(?:reduces?|halves|absorbs?|regains?|prevents?|blocks?)\b/i.test(
      said.split(/\b(?:can['’]t|cannot|may not)\b/)[0],
    ) &&
    !sameDeed(said, all.filter((s) => s !== said).join(' '))
  );
}

/** The limit a property's own words set; how many charges the item has isn't
 * one. */
function ownLimit(p: ItemPassage, rec: Entity): StatedLimit | null {
  const text = p.name ? ownWords(p.text) : p.text;
  const told = sentences(text).filter(
    (s) =>
      !/\b(?:has|have|holds?|contains?|regains?)\b[^.]*\bcharges?\b/i.test(
        untag(s),
      ) || /\bagain\b/i.test(untag(s)),
  );
  return told.length
    ? statedLimit({ ...rec, entries: [told.join(' ')] })
    : null;
}

/** "When you hit a creature with this weapon, you can expend 1 charge to deal
 * an extra 2d6 Fire damage": damage of its own, since an attack would spend
 * the charge on a miss too. */
const PAID_DAMAGE =
  /\bhit\b[^.]*\byou can (?:choose to )?expend (?:\d+|an?|one) [^.]*?\bcharges? (?:to|and) (?:deal|inflict|cause|have|make)\b([^.]*?\{@d(?:amage|ice) [^}]*\}[^.]*?\bdamage\b)([^.]*)/i;
function readPaidDamage(
  p: ItemPassage,
  plain: string,
  costs: Costs,
): ItemPower | undefined {
  if (!costs.spends || /\{@spell /.test(p.text)) return undefined;
  for (const s of sentences(p.text)) {
    const m = PAID_DAMAGE.exec(s);
    const when = m && triggers(untag(s))[0];
    if (!m || !when || activationIn(s) || /\bfor each|\binstead\b/i.test(s))
      continue;
    const damage = amounts(m[1]);
    if (damage.length && damage.every((d) => d))
      return {
        name: p.name,
        quote: untag(s),
        activation: { type: 'special', condition: when.text },
        damage: damage as Roll[],
        ...costs,
      };
  }
  return undefined;
}

const BACK =
  /\b(?:regains?|recovers?|recharges?|replenish\w*|restores?)\b[^.]*\b(?:charges?|uses?|dawn|dusk|rest)\b/i;
/** The one roll some sentences ask for, not one to beat on a d20. */
function loneRoll(told: string[]): Dice | undefined {
  const said = [
    ...told
      // The charges that come back aren't what using it rolls.
      .filter((s) => !BACK.test(untag(s)))
      .join(' ')
      .matchAll(
        new RegExp(
          `(?<![\\w@|])(\\d*d\\d+(?:\\s*[+-]\\s*\\d+)?)\\b[^{}.,]{0,12}\\}?${PLUS}(\\s*(?:\\+|plus|minus)\\s)?`,
          'gi',
        ),
      ),
  ];
  // More than one, or with something more to it than a modifier.
  if (new Set(said.map((m) => m[1])).size !== 1 || said.some((m) => m[3]))
    return undefined;
  const [, dice, by] = said[0];
  const roll = parseDice(dice.replace(/^d/i, '1d'));
  const more = by && bonusOf(by);
  if (!roll || (by && !more)) return undefined;
  return { ...roll, bonus: [roll.bonus, more].filter(Boolean).join(' + ') };
}

/** Hit Points regained, once, with the modifier the text adds. */
function healed(s: string): Roll | null {
  const m = new RegExp(
    `\\bregains?\\b[^.{]{0,80}?${TAG}${PLUS}|\\bregains?\\b[^.{]{0,80}?\\b(\\d+d\\d+(?:\\s*\\+\\s*\\d+)?)`,
    'i',
  ).exec(s);
  const dice = m && parseDice(m[1] ?? m[3]);
  const more = m?.[2] && bonusOf(m[2]);
  if (!dice || (m[2] && !more)) return null;
  const bonus = [dice.bonus, more].filter(Boolean).join(' + ');
  return { ...dice, bonus, kind: 'healing', types: [] };
}

/** The bearer making an attack with the item, not one something else makes. */
const STRIKE =
  /\b(?:you (?:can |may |must |then |immediately |also )*(?:make|use [^.]{1,60}? to make)|(?:action|reaction|charges?)\b[^.]{0,40}? (?:to|and) make|^\W*make) (?:an?|one) (?:(melee|ranged) )?(?:(spell|weapon) )?attack\b(?! rolls? made)/i;
/** Its number to hit, as the text prints it. */
const TO_HIT =
  /\+(\d+) to hit\b|\b(?:attack |to hit |hit )?bonus (?:of |is |equal to )?\+(\d+)\b|\bwith (?:an? )?\+(\d+)(?: (?:attack )?bonus)?\b/i;

/** Damage that comes turn after turn, not with the hit. */
export const EACH_TURN =
  /\bdamage\b[^.]*\bat the (?:start|end) of (?:each|every|its|their|his|her|the (?:target|creature)['’]s)\b|\bat the (?:start|end) of (?:each|every|its|their|his|her|the (?:target|creature)['’]s)\b[^.]*\bdamage\b/i;

/** An attack the text states in full: how it hits and what a hit deals. One
 * that leaves either out is left for the model. */
function readAttack(
  p: ItemPassage,
  plain: string,
  costsOf: (index: number) => Costs,
  act: (from: Found | undefined) => ItemActivation,
  dealt: (sentence: string) => boolean,
): Passage | undefined {
  const all = sentences(p.text);
  const nth = all.findIndex((s) => {
    const m = STRIKE.exec(untag(s));
    // "until you make an attack", "when you make one" is no attack of its own.
    return (
      m &&
      !/\b(?:until|unless|when(?:ever)?|if|after|before|each time|as part of|while)\b[^,]*$/i.test(
        untag(s).slice(0, m.index),
      )
    );
  });
  if (nth < 0 || CASTS.test(p.text)) return undefined;
  const own = untag(all[nth]);
  const [, kind, manner] = STRIKE.exec(own)!;
  const later = all.slice(nth);
  const leave: Passage = {
    powers: [],
    unread: [{ what: 'an attack', quote: own.trim() }],
  };
  if (!kind) return leave;
  const told = later.map(untag).join(' ');
  const hit = TO_HIT.exec(told);
  const spell = manner?.toLowerCase() === 'spell';
  // Whose number, when none is printed, a weapon attack doesn't say.
  const by = new RegExp(
    `\\bequal to your (${ABILITY}|spellcasting(?: ability)?) modifier (?:plus|\\+) your proficiency bonus\\b`,
    'i',
  ).exec(told)?.[1];
  const ability = by && NAMES[by.toLowerCase()];
  if (!hit && !spell && !by) return leave;
  const text = later.filter((s) => !dealt(untag(s))).join(' ');
  if (EITHER.test(text) || ONLY_IF.test(text) || FOR_EACH.test(text))
    return leave;
  // "… and 1d6 fire damage at the start of each of its turns".
  const after = later.find((s) => EACH_TURN.test(s));
  if (after)
    return {
      powers: [],
      unread: [{ what: 'later damage', quote: untag(after).trim() }],
    };
  const damage = amounts(text);
  if (!damage.length || damage.some((d) => !d)) return leave;
  // What it is made with: the action in its own sentence, or the last before.
  const start = plain.indexOf(own.trim());
  const starts = activations(p.text).filter(
    (a) => a.index < start + own.length,
  );
  const at = starts[starts.length - 1];
  const near = at ? undefined : setOffBy(own);
  const first = starts.find((a) => isStart(plain, a) && a !== at);
  // Something set up first is what costs: "throw the token. You can then use
  // a bonus action to make …".
  const opening =
    first && at && !inOneSentence(plain, first.index, at.index)
      ? readUse(
          p,
          plain.slice(0, at.index).replace(/[^.!?]*$/, ''),
          first,
          act(first),
          costsOf(first.index),
          dealt,
        )
      : { powers: [], unread: [] };
  if (opening.unread.length) return opening;
  const feet = AWAY.exec(told) ?? AWAY.exec(plain);
  const range = feet?.slice(1).find(Boolean);
  const paid = opening.powers.length > 0;
  return {
    powers: [
      ...opening.powers,
      {
        name: paid && p.name ? `${p.name}: Attack` : p.name,
        quote: later
          .map(untag)
          .filter(
            (s, i) =>
              !i || /\bhits?\b|\bto hit\b|\bbonus\b|\bdamage\b/i.test(s),
          )
          .join(' ')
          .trim(),
        activation: near ? { type: 'special', condition: near.text } : act(at),
        attack: {
          ranged: kind.toLowerCase() === 'ranged',
          spell,
          ...(!hit && ability && { ability }),
          ...(hit && { bonus: Number(hit[1] ?? hit[2] ?? hit[3]) }),
          damage: damage as Roll[],
        },
        ...(range && { range: feetOf(range) }),
        affects: 'one',
        ...(!paid && costsOf(Math.max(0, start))),
      },
    ],
    unread: [],
  };
}
/** The sentence with damage or healing in it, the last of some. */
const rolled = (tagged: string[]): string | undefined => {
  const s = tagged.findLast(
    (t) => amounts(t).length || new RegExp(HEALS.source, 'i').test(t),
  );
  return s && untag(s);
};
const setOffBy = (sentence: string) => triggers(sentence).pop();

/** What an action the bearer takes does, when it forces no save. */
function readUse(
  p: ItemPassage,
  plain: string,
  own: Found,
  activation: ItemActivation,
  costs: Costs,
  dealt: (sentence: string) => boolean,
): Passage {
  // `plain` may be only the start of the passage, up to a later save.
  const all = sentences(plain);
  const nth = sentenceAt(plain, own.index);
  const sentence = all[nth] ?? '';
  /** Left whole, with the sentence that holds what couldn't be placed. */
  const leave = (what: string, quote = sentence): Passage => ({
    powers: [],
    unread: [{ what, quote: quote.trim() }],
  });
  const told = all.slice(nth);
  if (/\{@spell /.test(p.text) || !isStart(plain, own))
    return { powers: [], unread: [] };
  if (ATTACKS.test(told.join(' ')))
    return leave(
      'an attack',
      told.find((s) => ATTACKS.test(s)),
    );
  const reaches = AWAY.exec(all.slice(nth, nth + 3).join(' '))
    ?.slice(1)
    .find(Boolean);
  const roll = !amounts(sentences(p.text).slice(nth, all.length).join(' '))
    .length
    ? loneRoll(sentences(p.text).slice(nth, all.length))
    : undefined;
  if (MORE_THAN_USE.test(plain)) return { powers: [], unread: [] };
  if (otherSaves(plain.slice(own.index), []))
    return leave(
      'a save',
      told.find((s) => new RegExp(SAVE.source, 'i').test(s)),
    );
  const check =
    CHECK.exec(all.slice(nth, nth + 3).join(' ')) ?? AND_CHECK.exec(sentence);
  const heal = sentences(p.text)
    .slice(nth, nth + 3)
    .filter(
      (s) =>
        /\bhit points?\b/i.test(untag(s)) &&
        !/\btemporary\b/i.test(untag(s)) &&
        !NOT_ONCE.test(untag(s)),
    )
    .map(healed)
    .find(Boolean);
  if (
    rollsFrom(sentences(p.text).slice(0, all.length), nth, dealt) >
    (heal && !check ? 1 : 0)
  )
    return leave(
      'damage or healing',
      rolled(sentences(p.text).slice(nth, all.length)),
    );
  const near = triggers(sentence).pop();
  // "Once per turn while it glows, …" beside it isn't how often it is lit.
  if (
    costs.limit?.period === 'turn' &&
    /\bonce (?:per|on each of your|each) turns?\b/i.test(plain) &&
    !/\bturns?\b/i.test(sentence)
  )
    costs = { ...costs, limit: undefined };
  return {
    powers: [
      {
        name: p.name,
        quote: sentence,
        activation: {
          ...activation,
          ...(near && activation.type !== 'action' && { condition: near.text }),
        },
        ...(check
          ? {
              check: {
                ability: NAMES[(check[2] ?? check[5]).toLowerCase()],
                skill: (check[3] ?? check[6] ?? '').toLowerCase(),
                dc: Number(check[1] ?? check[4]),
              },
            }
          : heal
            ? {
                healing: heal,
                ...(reaches && { range: feetOf(reaches) }),
              }
            : roll && { roll }),
        ...costs,
      },
    ],
    unread: [],
  };
}

/** Words for having drunk, eaten or used the item before. */
const AFTER_USE =
  /\bunder the (?:effects?|influence) of\b|\b(?:after|once|when(?:ever)?) (?:you|a creature|someone)?\b[^.]{0,12}\b(?:drink|drunk|eat|consum|inhal|swallow|appl|smok|chew|ingest|inject|affix|attach|adher|inser)\w*|\b(?:drinking|eating|consuming|inhaling|swallowing|applying|chewing) (?:this|the|it)\b|\bfor (?:the )?(?:next |duration\b)|\bon each of your turns\b|\bfor \d+ (?:minutes?|hours?|days?) after\b/i;
/** An action that is the using. */
const TO_USE =
  /^[^.]{0,30}?\b(?:drink|eat|consume|ingest|inject|inhale|swallow|apply|affix|attach|adhere|insert|read|throw|hurl|toss|light|pour|break|smash|open|sprinkle|administer|coat|rub|chew|pop)\b/i;
/** Something that happens as it is used: "When ignited", "If you dump the
 * bag out", "When a creature drinks the poison". */
const AS_USED =
  /\b(?:thrown?|drinks?|drunk|eats?|eaten|ingest\w*|consum\w*|swallow\w*|inhal\w*|dump\w*|pour\w*|ignit\w*|lit|opens?|opened|br(?:ea|o)ks?e?n?|shatter\w*|appl(?:y|ies|ied)|read|activat\w*|used?|explod\w*|lands?|detonat\w*|releas\w*|crush\w*|burst\w*|destroyed|exposed to air|strikes?|contact)\b/i;

/** Drinking it, by any word, or handing it to someone to drink. */
const DRINKS =
  /\b(?:drink|drank|drunk|quaff|imbib|ingest|consum|swallow|inhal|sip|pour|appl(?:y|ied|ies|ication)|administ|inject|coat|rub|throw|hurl|toss|open|uncork|break|smash|shatter|sprinkl|spread|splash|feed|eat|affix|attach|adher|insert|chew|smok|lick|pop|place|plant|stick|stuck)\w*\b|\bus(?:e|ing) (?:it|(?:this|the|an?|one) (?!ability|property|effect|feature|action|bonus|reaction)\w)/i;

/** Whether what a passage gives comes after the item was used up. `potion`:
 * it is one, so what an action does with no word of drinking it is what the
 * drinker can do then. */
function comesLater(o: ItemPower, p: ItemPassage, potion: boolean): boolean {
  const { type, condition } = o.activation;
  // Used again another day, so not used up.
  if (o.limit) return false;
  if (condition && !AS_USED.test(condition)) return true;
  if (type === 'special') return false;
  const plain = untag(p.text);
  const at = activationIn(p.text);
  if (
    potion &&
    at &&
    !DRINKS.test(
      (sentences(plain)[sentenceAt(plain, at.index)] ?? '').replace(
        ACTIVATION,
        ' ',
      ),
    )
  )
    return true;
  if (at && TO_USE.test(plain.slice(at.end))) return false;
  // "After a creature eats this snack as an action": the eating.
  if (
    at &&
    /\b(?:drink|eat|consum|inhal|swallow|appl|smok|chew|ingest|inject|affix|attach|adher|insert|coat|rub|drunk|us)\w*\b[^.,;]{0,40}$/i.test(
      plain.slice(0, at.index),
    )
  )
    return false;
  // "It can be stuck to a wall as an action.": what was said before it is the
  // use.
  if (
    at &&
    /^\s*[.,;]/.test(plain.slice(at.end)) &&
    !AFTER_USE.test(sentences(plain.slice(0, at.index)).pop() ?? '')
  )
    return false;
  const lead = at ? plain.slice(0, at.end + 40) : plain;
  return AFTER_USE.test(lead) || AFTER_USE.test(untag(p.intro));
}

/** A lone portion taken: "detach a bead", "1 of the servings", "one dose of
 * the ointment can be". */
export const takesOne = (portion: string): RegExp =>
  new RegExp(
    `\\b(?:remove|detach|tear|pull|take|drink|eat|throw|toss|swallow|appl(?:y|ied)|chew|break|crush|sprinkle|use|steep|light|expend|consume|rub|smash|hurl|place|touch|burn|feed|administer|draw)\\w*[^.,]{0,25}?\\b(?:an?|one|1|the last|some|another)(?: of (?:the|its|these|those))? (?:[\\w-]+ ){0,2}?(?:${portion})s?\\b` +
      `|\\b(?:an?|one|1) (?:[\\w-]+ ){0,2}?(?:${portion})(?: of [\\w' -]+?)? (?:can be|spills)\\b|\\beats? an? (?:${portion})\\b|\\b(?:a pinch|an? (?:${portion})) of\\b`,
    'i',
  );

const isPlainUse = (o: ItemPower): boolean =>
  !o.save && !o.check && !o.healing && !o.damage && !o.attack;

export interface ItemPowers {
  powers: ItemPower[];
  unread: Unread[];
  /** Sentences beside them the text alone tells (`item-tally.ts`). */
  noted: string[];
}

/**
 * Everything an item's text has its bearer do that the rules' wording gives,
 * in reading order, and the properties left whole for having more than this
 * could place. `portion`: what the item is used up by, one of which each
 * property that takes one spends (`ItemReading.portion`). `dealt`: the
 * sentences whose damage a weapon's attack already has. `swallowed`: it is
 * used up by eating or drinking it, so a use of part of its text would stand
 * for the wrong thing.
 */
export function readItemPowers(
  rec: Entity,
  opts: {
    portion?: string;
    dealt?: readonly string[];
    swallowed?: boolean;
  } = {},
): ItemPowers {
  const inPart = () => readPowers(rec, opts, !opts.swallowed);
  if (!rec.poison && !/\bsubjected to\b/i.test(itemText(rec))) return inPart();
  // A poison's save is its button, whatever else the text says of it.
  const read = readPowers(rec, opts, false);
  const poison = read.powers.some((p) => p.save) ? null : readPoison(rec);
  if (!poison) return inPart();
  const { quotes, rest } = poison;
  return {
    powers: [...poison.powers, ...read.powers],
    noted: read.noted,
    unread: [
      ...read.unread.filter(
        (u) => ![...quotes, ...rest].some((q) => q.includes(u.quote.trim())),
      ),
      ...(rest.length
        ? [{ what: 'what else this poison does', quote: rest.join(' ') }]
        : []),
    ],
  };
}

function readPowers(
  rec: Entity,
  {
    portion = '',
    dealt = [],
  }: { portion?: string; dealt?: readonly string[] } = {},
  inPart = true,
): ItemPowers {
  // A recipe tells what is made with it, not what it does.
  if (/\brecipe\b/i.test(String(rec.name)))
    return { powers: [], unread: [], noted: [] };
  const one = portion ? takesOne(portion) : undefined;
  const written = new Set(dealt);
  const potion =
    /^P(?:\||$)/.test(String(rec.type ?? '')) ||
    /\b(?:potion|elixir|draught|philter)\b/i.test(String(rec.name)) ||
    // "When you drink this tea, …".
    /\b(?:when|after|once|if) (?:you|a creature|someone) (?:drinks?|eats?|consumes?|ingests?|imbibes?|swallows?|quaffs?|inhales?|applies|apply)\b|\b(?:drinking|eating|consuming|ingesting|imbibing|swallowing|inhaling) (?:this|the|an?|it)\b/i.test(
      itemText(rec),
    );
  const passages = ownPassages(rec);
  const powers: ItemPower[] = [];
  const unread: Unread[] = [];
  const noted: string[] = [];
  const given = new Map<ItemPassage, ItemPower[]>();
  for (const p of passages) {
    const said = (s: string) => written.has(s);
    let found = readPassage(p, rec, said);
    if (inPart && !found.powers.length) found = readInPart(p, rec, said, found);
    unread.push(...found.unread);
    noted.push(...(found.noted ?? []));
    const own = found.powers.map((o): ItemPower => ({
      ...o,
      ...(comesLater(o, p, potion) && { later: true as const }),
      // A dose, bead or pinch at a time.
      ...(one?.test(untag(p.text)) && !o.spends && !o.limit && { spends: 1 }),
    }));
    if (own.length) given.set(p, own);
    powers.push(...own);
  }
  // "You can use an action to do one of the following:" is each of them, once
  // they are written.
  const leads = passages
    .filter(
      (q) =>
        q.intro &&
        !/\bbenefits?\b/i.test(q.intro) &&
        (/\{@spell /.test(q.text) || given.has(q)),
    )
    .map((q) => ({
      intro: q.intro,
      takes: given.get(q)?.map((o) => o.activation.type) ?? [],
    }));
  for (const [p, own] of given)
    if (
      own.length === 1 &&
      isPlainUse(own[0]) &&
      // One that takes another action is a thing apart.
      leads.some(
        ({ intro, takes }) =>
          p.text.endsWith(intro) &&
          (!takes.length ||
            own[0].activation.type === 'special' ||
            takes.some((t) => t === own[0].activation.type || t === 'special')),
      )
    )
      powers.splice(powers.indexOf(own[0]), 1);
  const [only] = powers;
  const whole = itemText(rec);
  // The one thing to do with a jar of so many doses takes a dose.
  // So does the one with an item of so many charges, when no cost is given.
  if (
    (portion ||
      (/\b(?:has|have|holds?) (?:\d+|\w+) charges\b/i.test(whole) &&
        !/\b(?:expend|spend)/i.test(whole.replace(/\bexpended\b/gi, '')) &&
        // "The sword loses 1 charge if the creature is slain": not each time.
        !/\bloses? (?:\d+|an?|one) (?:of its )?charges?\b/i.test(whole) &&
        thingsToUse(passages) === 1)) &&
    powers.length === 1 &&
    !unread.length &&
    !only.limit
  )
    only.spends ??= 1;
  freeOfOthers(given, rec, noted);
  markCasts(passages, given, rec);
  firstLimited(passages, given);
  const placed = placeLimit(passages, rec, given, powers, unread, noted);
  settleLimits(passages, rec, given, powers, unread, noted, placed);
  leaveOwed(passages, given, powers, unread, noted);
  eatersSaves(given, powers);
  // A save with no DC of its own takes the one the item gives.
  if (powers.some((p) => p.save && !p.save.dc)) {
    const text = itemText(rec);
    const numbers = [
      ...text.matchAll(
        /\bsav(?:e|ing throw) DC\b(?: (?:is|of|for [^.]{1,60}? is))? (\d+)\b|\bDC (?:for|of) [^.]{1,60}? sav(?:e|ing throw)s? is (\d+)\b/gi,
      ),
    ].map((m) => Number(m[1] ?? m[2]));
    const dc: PowerSave['dc'] = numbers.length
      ? { value: numbers[0] }
      : /\byour spell save DC\b/i.test(text)
        ? 'spell'
        : null;
    // It gives one, but in words this can't put to the save.
    const elsewhere =
      new Set(numbers).size > 1
        ? sentences(text).find((s) => /\bDC\b/.test(s))
        : dc
          ? undefined
          : sentences(text).find((s) => DC_ELSEWHERE.test(s));
    if (elsewhere)
      return {
        powers: powers.filter((p) => !p.save || p.save.dc),
        noted,
        unread: [
          ...unread,
          { what: 'a save DC said elsewhere', quote: elsewhere.trim() },
        ],
      };
    // One a table gives, by rarity or by kind, is only described.
    if (!dc && /"[^"]*\bDC\b[^"]*"/.test(tables(rec.entries)))
      return {
        powers: powers.filter((p) => !p.save || p.save.dc),
        noted,
        unread: [
          ...unread,
          ...powers
            .filter((p) => p.save && !p.save.dc)
            .map((p) => ({ what: 'a save DC in a table', quote: p.quote })),
        ],
      };
    for (const p of powers) if (p.save && !p.save.dc) p.save.dc = dc;
  }
  return { powers, unread, noted };
}

/** A save's DC in a sentence of its own, not a bonus to the bearer's. */
const DC_ELSEWHERE =
  /^(?!.*\b(?:bonus|penalty) to\b)(?=.*\bsav(?:es?|ing throws?)\b).*\bDCs?\b/i;

/** Whether a sentence is about something the text before it brought about:
 * "call a ghost", "question the ghost". */
const goesOn = (before: string, said: string): boolean =>
  /\bwhile (?:transformed|active|activated|in this (?:form|way|state))\b/i.test(
    said,
  ) ||
  [
    ...before.matchAll(
      /\b(?:an?|one|another) ([\w'’-]+(?: (?!(?:of|in|on|to|for|that|within|with|and|or|you)\b)[\w'’-]+){0,3})/gi,
    ),
  ]
    .flatMap(([, words]) => words.split(' '))
    .filter((w) => /^[a-z-]{4,}$/i.test(w))
    .some((noun) =>
      new RegExp(`\\b(?:the|that|this) (?:\\w+ )?${noun}\\b`, 'i').test(said),
    );

/** How often, in a sentence that says what can be done that often: "Once per
 * day, you can …", "You can … once per day". */
const PER_TIME =
  '(?:once|twice|thrice|(?:\\w+|\\d+) times) (?:per|each|every|an?) (?:[\\w-]+ ){0,2}?(?:day|dawn|dusk|week|month|year|rests?)\\b';
const FIRST_SAID = new RegExp(
  `^\\W*(?:(?:in addition|additionally|also|furthermore|finally),? )?${PER_TIME},? \\S|\\b${PER_TIME},? you (?:can|may)\\b`,
  'i',
);
const LAST_SAID = new RegExp(`\\byou can \\w+[^.;]*? ${PER_TIME}`, 'i');
/** Of what was said before: "you can use this property once per day". */
const SAID_BEFORE =
  /\b(?:this|the|its|that|these|either) (?:propert(?:y|ies)|features?|abilit(?:y|ies)|powers?|effects?|item)\b|\bcan be (?:used|activated)\b|\b(?:do (?:so|this|it)|in this way|(?:use|activate) (?:it|this|the))\b/i;
/** "When you finish a long rest, you can use the pot to brew a tea". */
const WITH_A_REST =
  /^\W*(?:when(?:ever)?|each time|after|once) you (?:finish|complete) an? (?:short |long )?(?:or long |or short )?rest, you can (?!do so\b|(?:use|activate) (?:it|this)\b)(?![^.]*\bagain\b)/i;
/** Whether a sentence limits what it says itself, not what `use` does. */
const limitsItself = (said: string, use: string): boolean =>
  WITH_A_REST.test(said) ||
  (!SAID_BEFORE.test(said) &&
    (FIRST_SAID.test(said) || (LAST_SAID.test(said) && !sameDeed(said, use))));

/** The effect of a spell with no word of casting it: "as if by {spell}", "the
 * portal duplicates the effect of {spell}". */
const EFFECT_OF =
  /\b(?:as if\b|duplicat\w+|effects? of\b|identical to\b|(?:functions?|works?|acts?|behaves?) (?:as|like)\b|(?:affected|targeted) by\b|under the (?:effects?|influence)\b)[^.]*?\{@spell ([^}|]+)/gi;

/** The sentences of a passage that have the effect of a spell the record says
 * the item casts. */
function castEffects(p: ItemPassage, rec: Entity): string[] {
  const casts = new Set(
    [rec.attachedSpells]
      .flatMap(function names(x: unknown): string[] {
        return typeof x === 'string'
          ? [x]
          : x && typeof x === 'object'
            ? Object.values(x).flatMap(names)
            : [];
      })
      .map((n) => n.split(/[|#]/)[0].trim().toLowerCase()),
  );
  return casts.size
    ? sentences(p.text).filter((s) =>
        [...s.matchAll(EFFECT_OF)].some((m) =>
          casts.has(m[1].trim().toLowerCase()),
        ),
      )
    : [];
}

/** Marks what only starts a spell the item casts, told right after it: "toss
 * the ring … It becomes a portal. The portal duplicates the effect of …". */
function markCasts(
  passages: ItemPassage[],
  given: Map<ItemPassage, ItemPower[]>,
  rec: Entity,
): void {
  for (const [i, p] of passages.entries())
    for (const s of castEffects(p, rec)) {
      const lines = sentences(p.text);
      const said = lines.slice(0, lines.indexOf(s) + 1).join(' ');
      const here = (given.get(p) ?? []).filter((o) =>
        untag(said).includes(untag(o.quote).trim().slice(0, 40)),
      );
      // In a paragraph of its own, it has to say what the one before made.
      const prior = startsUse(said) ? [] : (given.get(passages[i - 1]) ?? []);
      const made =
        /^\W*(?:the|this|that) (?!creature|target)(?:\w+ )?\w+ /i.exec(
          untag(s),
        )?.[0];
      const from = here.length
        ? here
        : made && goesOn(untag(passages[i - 1]?.text ?? ''), made)
          ? prior
          : [];
      if (from.length === 1) from[0].casts = true;
    }
}

/** "A creature who eats the stew must make a save": whoever takes what a use
 * made. */
const EATER =
  /^\W*(?:an?|any|each|every) (?:[\w-]+ )?(?:creature|humanoid|target|person|character|guest) (?:who|that) (?:then )?(?:eats?|drinks?|consumes?|ingests?|inhales?|swallows?|tastes?|samples?|partakes?)\b/i;

/** Gives a use its own button beside the save of everyone who eats or drinks
 * what it made: filling the pot takes the day's use, each bowl of stew doesn't. */
function eatersSaves(
  given: Map<ItemPassage, ItemPower[]>,
  powers: ItemPower[],
): void {
  for (const [p, own] of given)
    for (const o of own) {
      const all = sentences(p.text);
      const at = all.findIndex((s) => EATER.test(untag(s)));
      if (
        at < 1 ||
        !o.save ||
        !(o.limit || o.spends) ||
        o.later ||
        o.activation.type === 'special' ||
        !powers.includes(o) ||
        !untag(all[at]).includes(untag(o.quote).trim().slice(0, 40))
      )
        continue;
      const { limit, spends } = o;
      powers.splice(powers.indexOf(o), 0, {
        name: o.name,
        quote: untag(all[0]),
        activation: o.activation,
        ...(limit && { limit }),
        ...(spends && { spends }),
      });
      delete o.limit;
      delete o.spends;
      if (o.name) o.name = `${o.name}: Save`;
      o.activation = { type: 'special' };
      o.follows = true;
    }
}

/** Takes off a use the limit that is another sentence's own: "As an action,
 * you can change the cloak's color. Once per day, you can turn invisible". */
function freeOfOthers(
  given: Map<ItemPassage, ItemPower[]>,
  rec: Entity,
  noted: string[],
): void {
  for (const [p, own] of given) {
    for (const o of own) {
      const quote = untag(o.quote);
      // One with no start of its own may go with that sentence.
      if (!o.limit || !startsUse(o.quote)) continue;
      const others = sentences(p.text).filter((s) =>
        limitsItself(untag(s), quote),
      );
      const rest = sentences(p.text).filter((s) => !others.includes(s));
      if (
        !others.length ||
        others.some((s) => quote.includes(untag(s).trim())) ||
        ownLimit({ ...p, text: rest.join(' ') }, rec)
      )
        continue;
      delete o.limit;
      for (const s of others.map((x) => untag(x).trim()))
        if (!noted.includes(s)) noted.push(s);
    }
  }
}

/**
 * "Once this property has been used, …" in a paragraph after two that go
 * together is of the one that starts it, not of the last: what the second
 * does it does with what the first made. A second that turns to something
 * else ("In addition, …") has its own.
 */
function firstLimited(
  passages: ItemPassage[],
  given: Map<ItemPassage, ItemPower[]>,
): void {
  for (const [i, q] of passages.entries()) {
    if (q.name) continue;
    const [last, ...others] = given.get(q) ?? [];
    const before = passages[i - 1];
    const [first, ...more] = (before && given.get(before)) ?? [];
    if (
      !last?.limit ||
      others.length ||
      !isPlainUse(last) ||
      !first ||
      more.length ||
      before.name ||
      !isPlainUse(first) ||
      first.limit ||
      first.spends ||
      ANOTHER_THING.test(`. ${untag(q.text).trim()}`) ||
      // Said right with the second, it has to be about what the first made.
      !(q.apart || goesOn(untag(before.text), last.quote))
    )
      continue;
    first.limit = last.limit;
    delete last.limit;
  }
}

/** What casting the item's one spell takes: charges its own sentence names, a
 * limit of its own beside another property's, one of the item's uses, or
 * nothing of them. */
export function spellCost(
  rec: Entity,
): { spends: number } | { limit: StatedLimit } | null {
  const passages = ownPassages(rec);
  const casting = passages.filter((p) => /\{@spell /.test(p.text));
  for (const p of casting)
    for (const s of sentences(p.text)) {
      const m = /\{@spell /.test(s) && CHARGES.exec(untag(s));
      const n = m && chargesOf(m);
      if (n) return { spends: n };
    }
  const own = casting.flatMap((p) => ownLimit(p, rec) ?? []);
  const others = passages.some(
    (p) =>
      !casting.includes(p) &&
      !!p.name &&
      startsUse(p.text) &&
      !!ownLimit(p, rec),
  );
  if (own.length === 1 && others && own[0].period) return { limit: own[0] };
  return limitsSpell(rec) ? { spends: 1 } : null;
}

/** The limits a text puts only on some uses: "If you roll a 1, it can't be
 * used again until". */
export const limitsOnOutcome = (rec: Entity): string[] =>
  sentences(itemText(rec))
    .map((s) => s.trim())
    .filter(
      (s) =>
        /\bagain until\b/i.test(s) && ON_OUTCOME.test(s) && !/\battun/i.test(s),
    );

/** The sentences of an item's text that make something cost charges or limit
 * it, but for those some notes already tell of. */
export const costsOutside = (rec: Entity, told: string): string[] =>
  ownPassages(rec)
    .flatMap((p) => [
      ...costsIn(p.text),
      ...limitsIn(p.text),
      // A spell's too, when nothing casts it.
      ...sentences(p.text)
        .map((s) => untag(s).trim())
        .filter(
          (s) =>
            /\b(?:expend|spend)(?!ed)\w*\b[^.]*\bcharges?\b/i.test(s) ||
            /\bagain until\b/i.test(s),
        ),
    ])
    .filter((s, i, all) => all.indexOf(s) === i && !told.includes(s));

/** Whether the limit an item's text gives is on the spell it casts: said
 * where the spell is, or of the item itself, not of something else it does. */
function limitsSpell(rec: Entity): boolean {
  const passages = ownPassages(rec);
  const casting = passages.filter((p) => /\{@spell /.test(p.text));
  return (
    casting.some((p) =>
      sentences(untag(p.text)).some(
        (x) =>
          /\bagain\b/i.test(x) &&
          /\b(?:this|the) (?:propert(?:y|ies)|feature|ability|power|spells?)\b|\bcast\b/i.test(
            x,
          ),
      ),
    ) ||
    // … unless another thing it does has the same words: then they are of the
    // item, which that one uses.
    (casting.some((p) => !!ownLimit(p, rec)) &&
      !passages.some(
        (p) => !casting.includes(p) && startsUse(p.text) && !!ownLimit(p, rec),
      )) ||
    passages.some((p) =>
      sentences(untag(p.text)).some((x) => WHOLE_USED.test(x)),
    ) ||
    thingsToUse(passages) <= 1
  );
}

/** A limit in words for the item itself: "once the bands are used, they
 * can't", "once used, the tattoo can't", "the conch can't be activated". */
const OF_ITEM =
  /\b(?:the|this|these|its) (?!(?:propert|feature|abilit|effect|power|spell|target|creature|first|second|next|same|latter|former)\w*\b)[\w'’-]+(?: (?!(?:propert|feature|abilit|effect|power)\w*\b)[\w'’-]+){0,2}? (?:(?:is|are|has been|have been|has|have) (?!n['’]t)\w+|can['’]t|cannot|may not)\b/i;
/** … for one thing it did: "used to create a tent", "once the cloth reduces
 * damage", "once you regain hit points in this way". */
const OF_DEED =
  /\b(?:is|are|has been|have been) used to\b|\b(?:has|have) (?!been used\b|used\b)\w+|^\W*(?:once|after|when) (?:(?:the|this|your) (?:[\w'’-]+ ){1,3}?(?!is\b|has\b)\w+s\b|you (?!use|have used)\w+)/i;
/** Whether a deed is what a property does, by the words they share. */
const sameDeed = (deed: string, text: string): boolean =>
  (deed.split(',')[0].match(/[a-z]{4,}/gi) ?? [])
    .filter(
      (w) =>
        !/^(?:once|after|when|this|that|have|been|used|uses|with|from|their|your|creature|target|either|damage|points?)$/i.test(
          w,
        ),
    )
    // Not the item's own name, which is the first noun: "the coin creates".
    .slice(1)
    .some((w) => new RegExp(`\\b${w.slice(0, 5)}`, 'i').test(text));
/** One that says "this property", whatever it is called. */
const OF_PROPERTY =
  /\b(?:propert(?:y|ies)|feature|ability|power|effect|(?:this|that) (?:bonus )?(?:action|reaction))\b|\bth(?:is|ese) ways?\b/i;
/** Something else the bearer can do, though not by an action of its own: "When
 * you use a Metamagic option on a spell, you can roll on the table". */
const OWN_PROPERTY =
  /^\W*(?:when(?:ever)?|if) you\b(?![^.]*\b(?:revert|end|dismiss|close|cancel)\b)[^.]*\byou can\b|\bover the course of [^.]*\byou can\b/i;

/** Whether some words tell of something else to do with an item, so that a
 * "this property" after them is of that. */
const anotherThing = (text: string): boolean =>
  sentences(text).some((x) => {
    const said = untag(x).trim();
    return !ONGOING.test(said) && (OWN_PROPERTY.test(said) || startsUse(x));
  });

/**
 * Gives the one button an item's text makes the limit the text puts on the
 * item, wherever it says so. Not a limit in another property's section, nor
 * one said right after something else the item does: that is only noted, so
 * nobody takes the item's count for this button's. Returns the sentences it
 * settled.
 */
function placeLimit(
  passages: ItemPassage[],
  rec: Entity,
  given: Map<ItemPassage, ItemPower[]>,
  powers: ItemPower[],
  unread: Unread[],
  noted: string[],
): Set<string> {
  const placed = new Set<string>();
  const homeOf = (o: ItemPower) =>
    [...given].find(([, own]) => own.includes(o))?.[0];
  /** The first of them that some hold for, or all. */
  const prefer = (
    some: ItemPower[],
    ...tests: ((o: ItemPower) => boolean)[]
  ): ItemPower[] =>
    tests.reduce((left, t) => {
      const kept = left.filter(t);
      return kept.length ? kept : left;
    }, some);
  const under = (o: ItemPower, by: ItemPower): boolean => {
    const [p, q] = [homeOf(o), homeOf(by)];
    return (
      !!p &&
      !!q &&
      p !== q &&
      [p.under, p.intro].some((x) => !!x && q.text.includes(tagDice(x)))
    );
  };
  const all = powers.filter((o) => !o.follows);
  // Not what another starts: the save a hit sets off, a thing done while in
  // the form an action takes on.
  const starts = prefer(
    all,
    (o) => !o.later,
    (o) => o.activation.type !== 'special',
    (o) => !all.some((by) => under(o, by)),
  );
  const [only] = starts;
  if (starts.length !== 1 || all.some((o) => o.limit || o.spends))
    return placed;
  const home = homeOf(only);
  if (
    !home ||
    passages.some(
      (p) =>
        CASTS.test(p.text) || (!only.casts && castEffects(p, rec).length > 0),
    )
  )
    return placed;
  const at = passages.indexOf(home);
  const special = only.activation.type === 'special';
  for (const [i, q] of passages.entries()) {
    if (q === home) continue;
    for (const said of limitsIn(q.text)) {
      const limit = statedLimit({ ...rec, entries: [said] });
      if (!limit || EACH_LIMITED.test(said) || ONE_OF_THEM.test(said)) continue;
      if (limitsItself(said, untag(home.text)) && startsUse(home.text)) {
        placed.add(said);
        noted.push(said);
        continue;
      }
      const lines = sentences(q.text);
      const own = lines.slice(
        0,
        lines.findIndex((x) => untag(x).trim() === said),
      );
      const listed = !!(q.under || q.intro);
      const between = [
        // Not what a list of benefits or effects says of the button itself.
        ...passages
          .slice(i < at ? 0 : at + 1, i)
          .filter((p) => !p.under && !p.intro)
          .map((p) => p.text),
        ...(listed ? [] : [own.join(' ')]),
      ];
      const another =
        // A save on a hit isn't what an action elsewhere is limited to.
        special && only.activation.condition
          ? passages.some((p) => p !== home && anotherThing(p.text))
          : (listed && own.length > 0) ||
            (i < at ? lines.length > 1 : between.some(anotherThing)) ||
            (i < at && !special && between.some(anotherThing));
      const named =
        /\b((?!(?:This|That|The|Once|When|After)\b)(?:[A-Z][\w'’-]+ )+)(?:property|feature|ability)\b/.exec(
          said,
        )?.[1];
      const its =
        (!q.name || q.name === home.name) &&
        (named
          ? home.text.includes(named.trim())
          : OF_DEED.test(said.split(/\b(?:can['’]t|cannot|may not)\b/)[0])
            ? sameDeed(said, untag(home.text)) && !another
            : (OF_ITEM.test(said) && !OF_PROPERTY.test(said)) || !another);
      placed.add(said);
      if (!its) {
        noted.push(said);
        continue;
      }
      only.limit ??= limit;
      for (const o of all) if (o !== only) o.follows = true;
      // What it was left for is settled.
      const k = unread.findIndex((u) => said.includes(u.quote.trim()));
      if (k >= 0) unread.splice(k, 1);
    }
  }
  // Said only in a table, of one of its results, or beside the name of a spell
  // whose effect it has: of the one thing there is to do.
  if (!placed.size && !only.limit) {
    const said = [
      ...sentences(tables(rec.entries)).filter(
        (x) => /\bagain\b/i.test(x) && OF_ITEM.test(x),
      ),
      ...(passages.some((p) => p !== home && anotherThing(p.text))
        ? []
        : passages
            .filter((p) => p !== home && p.name === home.name)
            .flatMap((p) => sentences(untag(p.text)))
            .filter(
              (x) =>
                !/\b(?:re)?action\b/i.test(x) &&
                !limitsItself(x, untag(home.text)),
            )
            .filter((x) =>
              /\b(?:once|twice) (?:per|every|each) (?:day|week|month|year|(?:short |long )?rest)\b/i.test(
                x,
              ),
            )),
    ];
    const limit = said.length
      ? statedLimit({ ...rec, entries: [untag(said[0])] })
      : null;
    if (limit) only.limit = limit;
  }
  return placed;
}

/** Leaves what its own words, or those it stands under, make cost something
 * it doesn't: "flick the switch, expending 1 charge, to either:". */
function leaveOwed(
  passages: ItemPassage[],
  given: Map<ItemPassage, ItemPower[]>,
  powers: ItemPower[],
  unread: Unread[],
  noted: string[],
): void {
  const pays = (p: ItemPassage | undefined) =>
    !!p &&
    (given.get(p) ?? []).some(
      (o) => powers.includes(o) && (o.spends || o.limit),
    );
  for (const [p, own] of given) {
    if (pays(p)) continue;
    // One of several named things with no action of its own is what the
    // paragraph over them all sets off: "expend a charge to change the arrow".
    const lead =
      p.name && !p.under && own.every((o) => o.activation.type === 'special')
        ? passages.slice(0, passages.indexOf(p)).findLast((q) => !q.name)?.text
        : undefined;
    const over = [p.under, p.intro, lead].filter((x): x is string => !!x);
    const parent = passages.find(
      (q) => q !== p && over.some((x) => q.text.includes(tagDice(x))),
    );
    // How often it works was asked of its own words before (`tally`).
    const said = [
      ...costsIn(p.text),
      ...(pays(parent)
        ? []
        : over.flatMap((x) => [...costsIn(x), ...limitsIn(x)])),
    ].find((x) => !noted.includes(x));
    if (!said || unread.some((u) => u.quote.includes(said))) continue;
    if (own.some((x) => powers.includes(x) && !x.follows))
      unread.push({ what: 'what it costs', quote: said });
  }
}

/** "When one of these properties is used, it can't be used again until the
 * next dawn": every one of them, each on its own. */
export const EACH_LIMITED =
  /^(?:once|when|after|if) (?:(?:one|any|each) of (?:these|the following) \w+|an? (?:property|power|effect|option|rune|ability|benefit)) (?:is|has been) (?:used|activated),? (?:it|that \w+) (?:can['’]t|cannot) be (?:used|activated) again until\b/i;

const WHOLE_USED =
  /^(?:once|when|after) (?:the|this) (?!property\b|feature\b|ability\b|spell\b|effect\b)[\w'’-]+ (?:is|has been) used,/i;

/**
 * A limit said in a paragraph that does nothing else is of something said
 * elsewhere. Each of the properties named under it has its own; otherwise it
 * is of the one right before it, or of any when nothing is, and what it
 * limits is left whole: a button without its limit misleads.
 */
function settleLimits(
  passages: ItemPassage[],
  rec: Entity,
  given: Map<ItemPassage, ItemPower[]>,
  powers: ItemPower[],
  unread: Unread[],
  noted: string[],
  placed: Set<string>,
): void {
  const free = (o: ItemPower) => powers.includes(o) && !o.limit && !o.spends;
  // The button stays, with a gap for its limit.
  const leave = (o: ItemPower, quote: string) => {
    if (!unread.some((u) => u.quote === quote))
      unread.push({ what: 'how often it can be used, said elsewhere', quote });
  };
  /** The paragraph that leads up to one: "You gain these benefits:". */
  const from = (p: ItemPassage) =>
    p.intro
      ? passages.find((q) => q !== p && q.text.endsWith(p.intro))
      : undefined;
  const does = (p: ItemPassage) =>
    given.has(p) ||
    startsUse(p.text) ||
    forcedSaves(untag(p.text)).length > 0 ||
    CASTS.test(p.text) ||
    castEffects(p, rec).length > 0;
  for (const [i, q] of passages.entries()) {
    if (given.has(q)) continue;
    for (const said of limitsIn(q.text)) {
      if (placed.has(said)) continue;
      // What a spell or something left to the model limits is its own, unless
      // it is the item: "Once the ring has been used, …".
      if (does(q) && !WHOLE_USED.test(said)) continue;
      const after = passages.slice(i + 1).filter((p) => p.name);
      if (EACH_LIMITED.test(said) && after.length) {
        const limit = statedLimit({ ...rec, entries: [said] });
        const each = after.flatMap((p) => given.get(p) ?? []).filter(free);
        if (limit) for (const o of each) o.limit = { ...limit };
        if (limit) continue;
      }
      const named = passages.filter(
        (p) => p.name && said.toLowerCase().includes(p.name.toLowerCase()),
      );
      // "Once the cloth reduces damage in this way, …": of what was just told,
      // though nobody presses anything for it.
      const told =
        /\b(?:in this way|do so again)\b/i.test(said) &&
        !/\b(?:is|been) used\b/i.test(said);
      if (told && untag(q.text).trim().indexOf(said) > 0) continue;
      const before = told
        ? passages[i - 1]
        : passages.slice(0, i).filter(does).pop();
      const of =
        /\b(?:either|any|each|both|these|properties|effects|benefits?|options?|an? (?:effect|property|power|ability|rune))\b/i.test(
          said,
        ) || !before
          ? passages
          : named.length
            ? named
            : // "Once the ring has been used": all of it, though a spell or
              // something left to the model comes in between.
              !told &&
                !given.has(before) &&
                !/\b(?:propert(?:y|ies)|feature|ability|power)\b/i.test(said)
              ? passages.slice(0, i)
              : // "In addition, you can use an action to cast …" in a list is
                // of the use that has the list.
                passages.filter(
                  (p) =>
                    p === before || (from(before) === p && !given.has(before)),
                );
      for (const o of of.flatMap((p) => given.get(p) ?? []).filter(free))
        if (startsUse(o.quote) && limitsItself(said, untag(o.quote))) {
          if (!noted.includes(said)) noted.push(said);
        } else leave(o, said);
    }
  }
  // "Once a rune has been activated, that rune can't be used again": of each
  // named under it, though which of them that is, is not said.
  for (const [i, q] of passages.entries())
    if (!given.has(q) && !q.name)
      for (const said of limitsIn(q.text).filter((s) => ONE_OF_THEM.test(s)))
        for (const p of passages.slice(i + 1).filter((o) => o.name))
          for (const o of (given.get(p) ?? []).filter(free)) leave(o, said);
  // A choice under a use that was itself left whole for its limit.
  for (const [p, own] of given) {
    const [said] = p.intro ? limitsIn(p.intro) : [];
    const whole = from(p);
    if (said && whole && !given.has(whole))
      for (const o of own.filter(free)) leave(o, said);
  }
}

/** The item's passages: one kind's own section of a text that has all the
 * kinds ("Knotted Arrows (Rope)": "Chain", "Rope"). */
function ownPassages(rec: Entity): ItemPassage[] {
  const all = itemPassages(rec.entries);
  const kind = /\(([^()]+)\)$/.exec(String(rec.name))?.[1].toLowerCase();
  const own = kind && all.find((p) => p.name.toLowerCase() === kind);
  return own
    ? all.filter((p) => !p.name || p.name === own.name || p.intro !== own.intro)
    : all;
}

/** How many things a text has its bearer do. */
const thingsToUse = (passages: ItemPassage[]): number =>
  passages.reduce((n, p) => {
    const plain = untag(p.text);
    const starts = activations(p.text).filter((a) => isStart(plain, a)).length;
    return (
      n +
      (starts ||
        (forcedSaves(plain).length || /\{@spell /.test(p.text) ? 1 : 0))
    );
  }, 0);

/** How many of an item's properties its text limits, each on its own. A
 * second paragraph that says when the item itself is back ("the figurine
 * can't be used again until 5 days have passed") limits no other one. */
export function limitedPassages(rec: Entity): number {
  const limited = ownPassages(rec).filter((p) => ownLimit(p, rec));
  const whole = limited.filter((p) => limitsItem(untag(p.text))).length;
  return limited.length - Math.max(0, whole - 1);
}

/** Whether a text says the item itself can't be used again, not one
 * property of it. */
const limitsItem = (text: string): boolean =>
  sentences(text).some(
    (s) =>
      /\b(?:it|its property|(?:the|this)(?: [\w'’-]+){1,4}) (?:can['’]t|cannot) (?:be (?:used|activated)|do so)(?! to\b)[^.]*? again (?:until|for)\b/i.test(
        s,
      ) &&
      !/(?<!\bits )\b(?:propert(?:y|ies)|feature|ability|spell|rune)\b/i.test(
        s,
      ),
  );

/** Whether a limit is of whatever the item does ("Once used, it can't …"),
 * not of one thing it did ("Once the cloak reduces damage, it can't …"). */
const limitsWhole = (text: string): boolean =>
  sentences(text).some((s) => {
    const m =
      /^(?:(?:once|after|when)\b([^,]*),\s*)?[^.]*?\b(?:can['’]t|cannot) (?:be (?:used|activated|invoked)|do so)(?! to\b)[^.]*? again (?:until|for)\b/i.exec(
        s,
      );
    return (
      !!m &&
      (!m[1] ||
        /\b(?:used?|activated?|invoked?|summon\w*|transform\w*|becomes?|become|drunk|reverts?|disappears?)\b(?! to\b)/i.test(
          m[1],
        ))
    );
  });

/** Whether a text's name for the item is what it can turn into ("transform
 * the staff into a scythe"), so that what it says of that isn't so of the item
 * at all times. */
export function isOtherForm(named: string, rec: Entity): boolean {
  const noun = named.trim().toLowerCase().split(/\s+/).pop() ?? '';
  if (!noun || /^(?:it|item|weapon)$/.test(noun)) return false;
  if (String(rec.name).toLowerCase().includes(noun.replace(/s$/, '')))
    return false;
  return new RegExp(
    `\\b(?:transform|turn|becom|combin|merg|chang|fus|unfold|shift|join|form)\\w*\\b[^.]*?\\b(?:into|becom\\w+|form\\w*|to|as)\\b[^.]*?\\ban? (?:[\\w'’+-]+ ){0,4}?${noun.replace(/[^\w'’-]/g, '')}\\b`,
    'i',
  ).test(itemText(rec));
}

/** The tables in a text, as written. */
const tables = (node: unknown): string =>
  !node || typeof node !== 'object'
    ? ''
    : (node as { type?: unknown }).type === 'table'
      ? JSON.stringify(node)
      : Object.values(node).map(tables).join('');

/** The text whole, for a reader of one phrase. */
export const itemText = (rec: Entity): string =>
  untag(strings(rec.entries ?? []).join(' '));
