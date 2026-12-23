// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-tally.ts — what a passage says in the rules' words
 * and numbers, ticked off against what was read from it.
 *
 * INTENT
 *   `item-text.ts` looks for wordings it knows, so one it has never seen used
 *   to slip by: the save was built and the second roll, the other DC or the
 *   cost after it was not, and half a button misleads. This asks the other
 *   way round. It lists every token of a passage that carries a rule (dice in
 *   any form, amounts of damage, damage types, DCs, "half", conditions,
 *   saves, checks, attacks, costs, limits, durations of a condition, areas,
 *   results of a roll, any other number) and takes off those the built powers
 *   hold. What is left over means the passage wasn't understood, and it is
 *   left whole for the model with the leftover named.
 *
 * WHAT IS HARMLESS
 *   Left over is left out, unless the words are of a kind known to change
 *   nothing on the button:
 *   - when it ends, how long it lasts, how far a target is pushed or a light
 *     reaches: nothing to press or roll;
 *   - an end or a repeat of the same save, and advantage or disadvantage on
 *     it: whoever rolls it adds that;
 *   - who is immune, or a creature that can't be affected again: it is about
 *     the target, not how often the item works;
 *   - of a plain use, sizes, weights and what the thing it makes is like: the
 *     button stands for taking the action, the text tells the rest.
 *   And these, with a note, since the reader may want to add them:
 *   - a check to get free of it, by whoever is caught, and what failing it
 *     brings;
 *   - a resistance or vulnerability it gives, a condition its bearer gets
 *     from a plain use;
 *   - the item breaking when its last charge is spent;
 *   - a limit that hangs on a roll or an outcome: it isn't every use's.
 *
 * REUSE NOTES
 *   - Pure text work on one passage; knows no Foundry.
 */
import type { ItemActivation, ItemPower } from './item-text.ts';
import { DAMAGE_TYPES } from './dice.ts';
import { count, ON_OUTCOME, losesCharges } from './item.ts';
import { sentences, untag } from './text.ts';

export interface Said {
  /** The passage, its tags in place. */
  text: string;
  /** What its heading or the list it is in says it costs. */
  cost?: number;
  /** The number of the sentence its first power starts in. */
  from: number;
  /** Whether it casts a spell, whose cast activity has the limit. */
  casts: boolean;
  /** The actions the bearer starts something with, each with its sentence. */
  actions: { type: ItemActivation['type']; sentence: string }[];
  /** Whether a sentence is an attack's extra damage, written with it. */
  dealt: (sentence: string) => boolean;
}

export interface Leftover {
  /** What kind of thing: "a roll", "a DC". */
  what: string;
  /** The words themselves. */
  said: string;
  sentence: string;
}

export interface Tally {
  left: Leftover[];
  /** Sentences the powers don't hold, but that only the text needs to tell. */
  noted: string[];
}

const TYPE = `(?:${DAMAGE_TYPES.join('|')})`;
const NUMBER = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten)';
const CONDITION =
  /\b(blinded|charmed|deafened|exhaustion|frightened|grappled|incapacitated|invisible|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious|asleep|paralysed)\b/gi;
/** What the condition's word is there for when nobody gets it: whom it can't
 * befall, what it ends, or a word on who already has it. */
const NOT_GIVEN =
  /\b(?:(?:can['’]t|cannot) (?:benefit from being|become|be|have)|(?:is|are|be|being|become|becoming)n['’]t|not|no longer|never|ceases? to be|ceases? to have the|stops? being|can['’]t be|cannot be|immun\w+ to(?: being)?|against(?: being)?|ends? (?:the|its|this)|ending the|avoid being|resist being|while|unless|cure[ds]? of|free of|neutraliz\w+)\b[^,.;]*$/i;

const ROLL = /(?<![\w.])(\d*d\d+)(?:\s*([+\-−–])\s*(\d+))?(?!\w)/gi;
/** Damage as a bare number: "takes 5 fire damage", "15 points of damage". */
const FLAT = new RegExp(
  `(?<![\\w.,(])(\\d+)\\s+(?:points? of\\s+)?(?:extra\\s+)?(?:${TYPE}(?:,? or |, | and )?)*\\s*damage\\b`,
  'gi',
);
const HALF =
  /\bhalf (?:as (?:much|many)|that|this|of (?:it|that|the damage)|(?:the |any |this |that )?(?:\w+ )?damage|on an?|if|with)\b|\bhalv(?:e|es|ing)\b[^.;]{0,20}\bdamage\b|\bdamage (?:is|are|gets) halved\b|\bor half\b/i;
const DEFENSE =
  /\b(?:resistan(?:ce|t)|immun(?:e|ity)|vulnerab(?:le|ility)|resists?)\b/i;

/** A way out of it, for whoever is caught: "can use its action to make a DC
 * 13 Strength check, freeing itself". */
const WAY_OUT =
  /\b(?:free(?:s|d|ing)?|escap\w+|end(?:s|ing)? (?:the|this|it)|break\w*|pull\w*|remov\w+|wip\w+|extinguish\w*|put(?:s|ting)? out|douse\w*|snuff\w*|undo\w*|unt(?:ie|ying)\w*|(?:is|are) no longer|loosen\w*|cut\w*|tear\w*|dislodg\w+|shake\w*|climb\w* out)\b/i;
/** A way to see through or find it, for whoever looks. */
const SEEN_THROUGH =
  /\b(?:reveal|illusi|disguis|examin|discern|notic|determin|identif|detect|spot|realiz|recogniz|see through|tell)\w*\b/i;
/** Words that only say when, or what has to be so. */
const IN_CLAUSE =
  /\b(?:if|when|whenever|once|after|before|until|unless|while|each time|as part of|the next time)\b(?![^,.;:]*\bfails?\b)[^,.;:]*$/i;
/** Whose DC may be written: the bearer's. */
const BEARERS =
  /^(?:you|your|yours|bearer|wielder|wearer|user|holder|owner|attuned|item|weapon|it)$/i;
/** "If you expend the last charge, roll a d20. On a 1, it crumbles". */
const LAST_ONE =
  /\b(?:last|final) (?:\w+ )?(?:charge|use|dose|bead)s?\b|\b(?:no|0) (?:more )?charges (?:remain|left)|\bno (?:more |remaining )?charges\b/i;
/** Whose limit it is: one creature's, not the item's. */
const ITS_TARGET =
  /\bimmune\b|\b(?:creature|target|it|they)s? can (?:only )?(?:repeat|reattempt|retry|make|attempt)\b|\b(?:creature|target)s? (?:can['’]t|cannot) be \w+\b|\b(?:it|they) (?:can['’]t|cannot) be (?:affected|targeted|chosen|charmed|frightened)\b|\bon (?:that|the same) (?:creature|target)\b|\bsame (?:creature|target)\b/i;
const LIMIT = new RegExp(
  [
    String.raw`\b(?:can['’]?t|cannot|can not|may not|won['’]t|must\b[^.]*?\b(?:rest|dawn|dusk|hours?|days?))\b[^.;]*?\bagain\b(?!st)`,
    String.raw`\b(?:will|may|would|shall)(?:n['’]?t| not)\b[^.;]*?\bagain\b`,
    String.raw`\bagain (?:until|after)\b`,
    // "The pen won't work until the next dawn".
    String.raw`\b(?:won['’]?t|will not|doesn['’]?t|does not|can(?:not|['’]?t)|stops?|ceases? to)\b[^.;]{0,20}\b(?:function|work|operat|activat)\w*\b[^.;]*?\b(?:until|for)\b`,
    // "You can't turn another item to gold for a week".
    String.raw`\byou (?:can['’]?t|cannot|may not) (?!use\b)\w+ (?:another|a second|more)\b[^.;]*?\b(?:for|until)\b`,
    String.raw`\bthrice\b`,
    String.raw`\bmust (?:first )?(?:be )?(?:cool|rest|recharg|refill|refuel|dry|sit|wait|reload|rewound|wound|clean|repair)\w*\b`,
    String.raw`\b(?:but|only|just|no more than) (?:once|twice)\b`,
    String.raw`\bonce (?:(?:per|every|each|in an?) \w+|a (?:fortnight|season|moon|tide|generation|lifetime|night|fight|battle))\b`,
    String.raw`\b(?:finish|complete|take|completed|finished)\w*\b[^.;]*?\bbefore\b[^.;]*?\bagain\b`,
    String.raw`\b(?:once|only|twice|just|(?:\w+|\d+) times?)\b[^.;,]{0,40}?\b(?:per|every|each|an?|in an?) (?:[\w-]+ ){0,2}?(?:day|week|month|year|century|turn|round|rest|dawn|dusk|combat|encounter|hours|minutes|days)\b`,
    String.raw`\b(?:once|twice|(?:\w+|\d+) times)\b[^.;]*?\b(?:between|before|until) (?:the |an? |your |finishing )*(?:next )?(?:dawn|dusk|sunrise|sunset|midnight|noon|(?:short |long )?rests?)\b`,
    String.raw`\b(?:can|may) be (?:\w+ )?\w+\b[^.;]{0,40}?\b(?:once|twice|(?:\w+|\d+) times)\b`,
    String.raw`\bnumber of times\b|\bas (?:often|many times) as\b`,
    String.raw`\b(?:needs?|requires?)\b[^.;]{0,20}\b(?:hours?|days?|weeks?|months?|nights?)\b`,
    String.raw`\b\d+\s*\/\s*(?:day|rest|turn|round|dawn|SR|LR)\b`,
    String.raw`\bregain(?:s|ed|ing)?\b[^.;]*?\b(?:uses?\b|use of (?:it|this|that)|ability to)`,
    String.raw`\b(?:recharges?|replenish\w*)\b`,
    // "good for one throw a day".
    String.raw`\b(?:one|two|three|four|five|six|\d+) (?!(?:feet|foot|miles?|pounds?)\b)\w+ (?:per|an?|each|every) (?:day|night|week|month|(?:short |long )?rest)\b`,
    // "The horn then lies dormant for three days".
    String.raw`\b(?:is|goes|go|lies|falls|becomes?|turns|remains|stays|left)(?: then)? (?:inert|dormant|useless|powerless|dark|silent|mute|depleted|spent|drained|exhausted|inactive|idle|nonmagical|mundane)\b[^.;,]{0,20}\b(?:for|until)\b`,
  ].join('|'),
  'i',
);

export const ONE_OF_THEM =
  /\b(?:once|when|after|if)\b[^.]*?\b(?:an?|one|each|any)(?: of (?:the|these|its|your))? (?!property\b)(\w+?)s?\b[^.]*,[^.]*?\bthat (?:same )?\1\b[^.]*\bagain\b/i;

/** Any other count of uses, whatever is counted. */
const SO_MANY_TIMES =
  /\b(?:one time|thrice|(?:two|three|four|five|six|seven|eight|nine|ten|twelve|\d+) times)\b(?! (?:the|its|that|as|your|larger|bigger|longer|normal))/i;
/** A condition put in other words. */
const OTHER_WORDS =
  /\b(?:goes?|turns?|turned|leaves?|left|struck|made|renders?|rendered|becomes?|is|are|falls?|fell) (?:it |them |him |her )?(?:blind|deaf|mute|asleep|to stone|to salt|helpless)\b|\b(?:stuns|blinds|deafens|paraly[sz]es|petrifies|charms|frightens|restrains|grapples|poisons|incapacitates|enthralls) (?:it|them|him|her|the (?:target|creature))\b/i;

const COST = new RegExp(
  `\\((?:costs? )?(${NUMBER}) charges?[^)]*\\)|\\b(${NUMBER}|all|any(?! \\d)|some|more|another|additional|second|last|remaining)\\s+(?:(?:or more|more|additional|extra|of|remaining)\\b[^.;,()]{0,45}?\\s)?(?:\\w+\\s+)?charges?\\b|\\b(?:expend|spend|sacrific|consum)(?!ed)\\w* (?:the )?charges\\b`,
  'gi',
);
/** Something other than charges it costs. */
const OTHER_COST =
  /\b(?:expend|spend|sacrific|incinerat|consum|use up|uses up)(?!ed\b)\w* (?:one|two|three|\d+) of (?:them\b|(?:the|its|your|these|those) (?!following\b|(?:\w+ )?propert))|\b(?:expend|spend|sacrific|burn|deduct|pay|use up|give up|consum)(?!ed\b)\w*\b[^.;]{0,50}?\b(?:hit (?:die|dice|points?)|spell slots?|(?:ki|sorcery|focus|psi|mana|luck|superiority|discipline) (?:points?|dic?e)|(?:\d+|one|two|three) (?:\w+ )?points?|inspiration|channel divinity|rage|gp|gold|coins?|(?:two|three|\d+) (?:doses|uses)|(?:an?|one|1|any|all) (?:of )?(?:your )?(?:\w+ )?uses? of|fuel|(?:minutes?|hours?) (?:of|from))\b/i;
const PRICE =
  /\bcosts? (?:you )?(?:an?\b|\d|one\b|two\b|three\b|your\b)[^.;]*/i;
/** An amount by something else: "for each charge", "equal to your level". */
const VARIES =
  /\bfor (?:each|every)\b(?! of (?:its|their|your) turns?)|\bper (?:target|charge|creature|level|die|dose|foot|point|round|size)\b|\b(?:equal to|times|plus|minus|add(?:ing)?)\b[^.]{0,40}\b(?:modifier|bonus|level|score|half|twice|number of|result|total)\b|\bproficiency bonus\b|\b(?:doubled?|twice|triple|maximiz\w+|maximum) (?:the |that |this |normal )?(?:\w+ )?damage\b|\bdamage\b[^.]{0,30}\b(?:doubled?|increas\w+|maximiz\w+|reroll\w*|explod\w+ on)\b/i;
/** Something that has to happen first, whatever the action before it. */
const LATER_ON =
  /\b(?:when(?:ever)?|each time|the (?:first|next) time|if|after) (?:you|an?|any|the|that|it|someone) ?(?:[\w'’-]+ ){0,4}?(?:hits?|enters?|starts?|ends? (?:its|their)|moves?|dies|drops?|touch(?:es)?|attacks?|casts?|deals?|takes?|is hit|attempts?|tries)\b[^.,;]*/i;
/** Damage spoken of beside the amount: some of it, or more. */
const SHARE =
  /\b(?:an equal|the same) (?:share|amount|measure)\b|\b(?:quarter|third|fourth|fifth|tenth|part|portion|share|most|all|rest|remainder|same) (?:amount )?(?:of )?(?:the |that |this )?(?:\w+ )?damage\b/i;
const RESULT =
  /\bon an? (?:\d+(?:\s*(?:[-–—]|or|to)\s*(?:\d+|lower|higher|less|more|above|below))?|odd|even)\b|\b(?:roll|throw)s? (?:an?|the|one|two|some|percentile) (?:\w+ )?(?:die|dice)\b|\bpercentile\b|\broll\w* (?:above|below|under|over|at least|higher than|lower than|more than|less than) (?:an? )?\d+\b|\b(?:roll|result)s? (?:of )?(?:an? )?\d+(?: or \w+)?\b/i;
const ATTACK =
  /\b(?:makes?|making)\b[^.]{0,40}?\battacks?\b(?! rolls?\b)|(?<!\w)\+\d+ to hit\b|\battack bonus of\b|(?<!\b(?:hits?|against|by|from|using|when|first|next)\b[^.,;]*)\b(?:an?|one|two|three|\d+) (?:\w+ )?(?:spell|melee|ranged|weapon) attacks?\b(?! (?:rolls?|bonus)\b)/i;
const SAVE =
  /\b(strength|dexterity|constitution|intelligence|wisdom|charisma)\b(?:,? (?:or|and) (strength|dexterity|constitution|intelligence|wisdom|charisma)\b)?\s+(?:sav(?:e|ing throw)s?)\b/gi;
const CHECK =
  /\b(?:strength|dexterity|constitution|intelligence|wisdom|charisma|ability|skill|acrobatics|arcana|athletics|deception|history|insight|intimidation|investigation|medicine|nature|perception|performance|persuasion|religion|stealth|survival|[a-z]+ing)\b(?: \([^)]*\))? (?:check|contest|test)s?\b/i;
/** Hit Points somebody gets or loses, not those a thing has or is down to. */
const HEALS =
  /\bmaximum hit points?\b|\bhit points? (?:(?:is|are) (?:reduced|lowered|halved)|(?:falls?|drops?) by)\b|\b(?:regains?|restores?|recovers?|heals?|gains?|gives?|grants?|mends?|los(?:es?|ing)|drains?)\b[^.;]{0,60}?\b(?:hit points?|hp)\b|\b(?:you|it|they|bearer|creature|target) heals?\b|\btemporary hit points?\b|\bhit points? (?:equal|maximum)\b|(?<!\b(?:ha[sv]e?|having|with|and|than|to|at|of|AC \d+,) )\b[1-9]\d* (?:hit points?|hp)\b(?! or (?:fewer|less|more)\b)/i;
/** What a bearer can run out of besides charges, whatever it is that takes
 * it. */
const RESOURCE =
  /\b(?:hit (?:die|dice)|spell slots?|(?:ki|sorcery|focus|superiority) (?:points?|dic?e)|bardic inspiration|channel divinity)\b/i;
/** A time that measures uses, once the ends of what lasts are gone. */
const TIME_OF_DAY =
  /\b(?:(?:short|long) rests?|between rests|dawn|dusk|sun(?:rise|set|down|up)|midnight|noon|(?:new|full) moon)\b/i;
/** "advantage on", "a bonus to", "has disadvantage on the save". */
const FAVOR =
  /\b(?:(?:dis)?advantage|bonus|penalty|proficien\w+|\+\d+)\b[^.;]*$/i;

const MOVED =
  /\b(?:push|pull|mov|knock|fling|flung|thrown?|hurl|teleport|fall|fell|slid|drag|leap|jump|fl(?:y|ies|ew)|carri|float|ris|hover|speed|climb|swim|light|sheds?|glow|audible|hear|heard|visible|tall|high|deep|thick|weigh|wide|long|reach|launch|walk|step|closer|away from|toward|land|retreat|travel|dash|swap|stand|darkvision|blindsight|vision)\w*/i;
const FEET = /\b(\d{1,3}(?:,\d{3})+|\d+)[- ]?(?:foot|feet|ft)\b\.?/gi;
/** The words that make a distance the reach or area of what it does. */
const AIMS =
  /\b(?:within|out to|radius|cone|line|cube|sphere|cylinder|emanation|square|range)\b/i;
/** Numbers that are no rule of the button's. */
const PLAIN_NUMBER =
  /\b(?:3-quarters|half) cover\b|\b(?:1 (?:exhaustion )?level|1 exhaustion|\d+[- ]?(?:foot|feet|ft|inch(?:es)?|miles?|pounds?|lbs?|gallons?|ounces?|gp|sp|cp|gold|rounds?|minutes?|hours?|days?|weeks?|months?|years?|seconds?|turns?|levels?|degrees|percent)\b\.?|(?:challenge rating|CR|AC|armor class|intelligence|wisdom|charisma|strength|dexterity|constitution|speed|level|size|weigh\w*|rank|chapter|page)(?: score)?(?: (?:of|is|equal to|increases? (?:to|by)))?(?: at least)? \d+(?:\/\d+)?(?: or (?:lower|higher|less|more|fewer))?|\d+(?:st|nd|rd|th)\b|\d+ (?:(?:or (?:fewer|more|less)|other|different|such) )?(?:hit points?|(?:\w+ ){0,2}?creatures?|targets?|people|humanoids?|objects?|allies|enemies|beasts?|dragons?)(?: or (?:fewer|more|less))?|0 hit points|\d+ or (?:fewer|less|more) hit points)/gi;

/** What the powers built from a passage hold. */
function held(powers: ItemPower[]) {
  const rolls = powers.flatMap((p) => [
    ...(p.save?.damage ?? []),
    ...(p.damage ?? []),
    ...(p.attack?.damage ?? []),
    ...(p.healing ? [p.healing] : []),
    ...(p.roll ? [p.roll] : []),
  ]);
  return {
    dice: rolls.filter((r) => r.die).map((r) => `${r.number}d${r.die}`),
    flat: new Set(
      rolls.flatMap((r) => (r.bonus.match(/\d+/g) ?? []).map(Number)),
    ),
    /** What its attacks add to the roll. */
    hits: new Set(powers.flatMap((p) => p.attack?.bonus ?? [])),
    byModifier: rolls.some((r) => r.bonus.includes('@')),
    types: new Set(rolls.flatMap((r) => ('types' in r ? r.types : []))),
    dcs: new Set(
      powers.flatMap((p) => [
        ...(p.save?.dc && typeof p.save.dc === 'object' && 'value' in p.save.dc
          ? [p.save.dc.value]
          : []),
        ...(p.check ? [p.check.dc] : []),
      ]),
    ),
    ownDc: powers.some(
      (p) =>
        p.save &&
        !(p.save.dc && typeof p.save.dc === 'object' && 'value' in p.save.dc),
    ),
    abilities: new Set(powers.flatMap((p) => p.save?.abilities ?? [])),
    half: powers.some((p) => p.save?.onSave === 'half'),
    conditions: new Set(
      powers.flatMap((p) => p.save?.conditions.map((c) => c.name) ?? []),
    ),
    spends: powers.flatMap((p) => p.spends ?? []),
    limits: powers.filter((p) => p.limit).length,
    times: new Set(powers.flatMap((p) => p.limit?.max ?? [])),
    feet: new Set(
      powers.flatMap((p) => [
        ...(p.area ? [p.area.size, p.area.width, p.area.height] : []),
        ...(typeof p.range === 'number' ? [p.range] : []),
      ]),
    ),
    attacks: powers.filter((p) => p.attack).length,
    checks: powers.filter((p) => p.check).length,
    heals: powers.some((p) => p.healing),
    saves: powers.filter((p) => p.save).length,
  };
}

/** The charges an item has, which are its uses. */
const HAS_CHARGES =
  /\b(?:has|have|holds?|contains?|with) (?:up to |a (?:total|maximum) of )?[\w +]{1,14}? charges?\b(?:,? (?:which|that|and) (?:(?:is|are) )?(?:replenish|restor|recharg|refresh|return)\w*[^.;]*)?/gi;

/** A limit or a cost a passage states, but only of something used before or
 * after it: no creature's, nor how often in a turn something happens. */
const OF_ANOTHER =
  /\bagain\b|\banother\b|\bexpended uses\b|\b(?:inert|dormant|useless|powerless|depleted|spent|drained|exhausted|inactive|idle|nonmagical|mundane)\b|\b(?:\w+|\d+) times\b|\btwice\b|\b(?:per|each|every|a) (?:day|week|month|year|(?:short |long )?rest)\b|\brecharg\w+\b|\bneeds?\b[^.]*\b(?:hours?|days?|weeks?|months?|nights?)\b/i;
const NOT_OF_IT =
  /\bfirst time\b|(?<!\b(?:once|twice|times|only) )\b(?:each|every) day\b(?![^.]*\b(?:use|again)\b)|\bas many times as (?:you|it)\b|\btwice in\b|\btimes in an? (?:turn|round)\b|\bat least once\b|\b(?:target|creature|companion)s? (?:must|can|may)\b|\bover the course\b|\bas part of an?\b[^.;]*\brest\b|\battun\w+\b|\b(?:per|on a|in a single) turn\b|\b(?:a|an|the|that|each|any) (?:\w+ )?creature (?:can|cannot|can['’]t|that|who)\b|\bcast(?:s|ing)?\b|\bspells?\b/i;

/** Words for using something, or its being ready. */
const USED =
  /\b(?:us(?:e|es|ed|ing)|again|rests?|ready|renew\w*|restor\w+|refill\w*|return\w*|refresh\w*|works?|function\w*|activat\w+)\b/i;

/** The sentences of a passage that say how often something works, or what
 * charges it takes. */
export const limitsIn = (text: string): string[] =>
  sentences(text)
    .map((s) => untag(s).trim())
    .filter((s) => {
      // The charges it has or gets back are its counter, not a cost.
      const words = s
        .replace(HAS_CHARGES, ' ')
        .replace(/\bregains?\b[^.;]*?\bcharges?\b[^.;]*/gi, ' ')
        .replace(/\bregains? (?:them|all)\b[^.;]*/gi, (m) =>
          /\bcharges?\b/i.test(s) ? ' ' : m,
        );
      if (NOT_OF_IT.test(s) || ITS_TARGET.test(s) || ON_OUTCOME.test(s))
        return false;
      // What it lasts or waits for isn't how often: "glows until dawn".
      const day = TIME_OF_DAY.exec(
        words.replace(/\b(?:until|between|from|at the next)\b[^.;]*/gi, ' '),
      );
      return (
        (LIMIT.test(words) && OF_ANOTHER.test(words)) ||
        (!!day && USED.test(words) && !/\bcharges?\b/i.test(s)) ||
        /\b(?:each|every|any|either|these|this|using|doing so)\b[^.]*\b(?:\d+|an?|one|two|three) (?:of (?:its|the) )?(?:\w+ )?charges?\b/i.test(
          words,
        )
      );
    });

/** The sentences that make something cost charges, but not those about a
 * spell. */
export const costsIn = (text: string): string[] =>
  sentences(text)
    .filter((s) => !/\bcast(?:s|ing)?\b|\{@spell /i.test(s))
    .map((s) => untag(s).trim())
    .filter((s) =>
      /\b(?:expend|spend|us|cost|consum|deduct|tak|requir)(?!ed\b)\w*\b[^.;]*?\bcharges?\b/i.test(
        s
          .replace(HAS_CHARGES, ' ')
          .replace(/\bregains?\b[^.;]*/gi, ' ')
          .replace(
            /\b(?:without|doesn['’]t|don['’]t) (?:expend|spend|us|cost)\w*\b[^.;,]*/gi,
            ' ',
          )
          .replace(/\bexpended\b/gi, ' ')
          .replace(/\b(?:last|final) (?:\w+ )?charge\b/gi, ' '),
      ),
    );

/** Every rule a passage states that the powers built from it don't hold. */
export function tally(said: Said, powers: ItemPower[]): Tally {
  const left: Leftover[] = [];
  const noted: string[] = [];
  const has = held(powers);
  const printed = [...has.dice];
  /** Only a button: nothing it does is rolled but what `roll` gives. */
  const plain = powers.every(
    (p) => !p.save && !p.damage && !p.attack && !p.healing && !p.check,
  );
  const shown = powers.flatMap((p) => p.activation.condition ?? []);
  const all = sentences(said.text);
  // A save for an action can't be one for something that happens later.
  const save = powers.find((p) => p.save);
  const quick =
    save &&
    /^(?:action|bonus)$/.test(save.activation.type) &&
    !save.activation.condition;
  const due = save
    ? all.findIndex((s) => untag(s).trim() === firstOf(save.quote))
    : -1;
  let breaks = false;
  let paid = 0;

  for (const [i, tagged] of all.entries()) {
    const raw = untag(tagged);
    if (said.dealt(raw)) continue;
    const add = (what: string, words: string) =>
      left.push({
        what,
        // As the sentence has it, without what was already taken out of it.
        said: (words.split(/\s{2,}/).find((w) => w && raw.includes(w)) ?? words)
          .replace(/[:"]/g, '')
          .trim(),
        sentence: raw.trim(),
      });
    const note = () => noted.push(raw.trim());

    // "The sword loses 1 charge if the creature is slain".
    if (/\bloses? (?:\d+|an?|one) (?:of its )?charges?\b/i.test(raw)) note();

    // "Each failed check deals 1 piercing damage": part of getting free.
    if (/\bfailed (?:ability )?check\b/i.test(raw)) {
      note();
      continue;
    }

    // How it is attuned to, not how it is used.
    if (
      /\battun(?:e[ds]?|ing) to\b/i.test(raw) &&
      /\brest\b/i.test(raw) &&
      !/\bagain\b|\bcharges?\b|\bDC\b|\d/i.test(raw)
    )
      continue;

    // "If you expend the last charge, roll a d20. On a 1, it crumbles."
    const more = /\bDC\b|\bdamage\b|\bsav(?:e|ing throw)\b/i.test(raw);
    if (!more && LAST_ONE.test(raw)) {
      breaks = true;
      note();
      continue;
    }
    if (breaks && !more && /^\W*(?:on an? \d|if you roll an? \d)/i.test(raw)) {
      note();
      continue;
    }
    breaks &&= /\broll\b/i.test(raw);
    // The item's uses hold when its charges are lost.
    if (losesCharges(raw)) continue;

    let words = raw
      // The item's own charges are its uses.
      .replace(HAS_CHARGES, ' ')
      // "… has been summoned at least once a day for 7 days".
      .replace(/\bat least (?:once|twice)\b[^.;,]*/gi, ' ')
      .replace(/\bregains?\b[^.;]*?\bcharges?\b[^.;]*/gi, ' ')
      .replace(
        /\b(?:gains?|maximum of|up to|stores?|has fewer than|loses?)\b[^.;,]{0,15}?\bcharges?\b/gi,
        ' ',
      )
      .replace(/\bwithout (?:expending|spending|using)\b[^.;,]*/gi, ' ');
    for (const c of shown) words = without(words, c);

    // A spell's own cost, DC and limit are its cast activity's.
    const casts = /\bcast(?:s|ing)?\b[^.]*\{@spell /i.test(tagged);

    // --- How often, and what it costs ---
    const limit = LIMIT.exec(words);
    if (limit && !said.casts && !ITS_TARGET.test(words)) {
      if (ON_OUTCOME.test(raw)) {
        note();
        continue;
      }
      // "Once a rune has been activated, that rune can't be used again": of
      // one of several, each its own.
      if (ONE_OF_THEM.test(raw)) add('how often each can be used', limit[0]);
      if (!has.limits) add('how often it can be used', limit[0]);
      const times = /\b(twice|\w+(?= times))\b/i.exec(words)?.[1].toLowerCase();
      const n = times === 'twice' ? 2 : times && count(times);
      if (n && has.limits && !has.times.has(n))
        add('how often it can be used', limit[0]);
    }
    const many = SO_MANY_TIMES.exec(words);
    if (!limit && many && !has.limits && !said.casts && i >= said.from)
      add('how often it can be used', many[0]);
    if (limit) words = without(words, limitClause(words, limit));
    if (!casts)
      for (const m of words.matchAll(COST)) {
        const n = count((m[1] ?? m[2] ?? '').toLowerCase());
        if (n == null || !has.spends.includes(n)) add('a cost', m[0]);
        else paid++;
      }
    words = words.replace(COST, ' ');
    const other = OTHER_COST.exec(words) ?? PRICE.exec(words);
    if (other && i >= said.from - 1) add('a cost', other[0]);
    else if (i >= said.from) {
      const spent = RESOURCE.exec(words);
      if (
        spent &&
        !IN_CLAUSE.test(words.slice(0, spent.index)) &&
        !/\b(?:regain|recover|restor|gain|giv|grant|roll|such as)\w*\b/i.test(
          raw,
        )
      )
        add('a cost', spent[0]);
    }
    if (!has.limits && !said.casts && i >= said.from) {
      const lasting = words.replace(/\b(?:until|between)\b[^.;]*/gi, ' ');
      const day = TIME_OF_DAY.exec(lasting);
      if (
        day &&
        !IN_CLAUSE.test(lasting.slice(0, day.index)) &&
        !/\bbenefit|\btak(?:e|ing) a (?:short|long)\b|\b(?:target|creature) must\b/i.test(
          words,
        )
      )
        add('how often it can be used', day[0]);
    }

    // What is said before the property starts is about something else, or
    // only leads up to it.
    if (i < said.from) continue;

    if (quick && i <= due) {
      const when = LATER_ON.exec(words);
      if (when) add('when it comes', when[0]);
    }

    // --- Rolls and amounts ---
    const rolls = [...words.matchAll(ROLL)];
    for (const m of rolls) {
      const dice = m[1].replace(/^d/i, '1d').toLowerCase();
      const n = has.dice.indexOf(dice);
      // Each roll stands for one place that prints it.
      // A success's half, printed.
      const [many, die] = dice.split('d').map(Number);
      if (n < 0 && has.half && printed.includes(`${many * 2}d${die}`)) continue;
      if (n < 0 || (m[3] && !has.flat.has(Number(m[3])))) add('a roll', m[0]);
      else has.dice.splice(n, 1);
    }
    for (const m of words.matchAll(FLAT))
      if (
        !has.flat.has(Number(m[1])) &&
        // A success's half, printed.
        !(has.half && has.flat.has(Number(m[1]) * 2)) &&
        !IN_CLAUSE.test(words.slice(0, m.index))
      )
        add('an amount of damage', m[0]);
    if (/\bdamage equal to\b/i.test(words) && !rolls.length)
      add('an amount of damage', 'damage equal to');
    const types = [...words.matchAll(new RegExp(`\\b${TYPE}\\b`, 'gi'))];
    if (/\bdamage\b/i.test(words) && !DEFENSE.test(words)) {
      const odd = types.find(
        (t) => !has.types.has(t[0].toLowerCase() as never),
      );
      if (odd && !plain && !IN_CLAUSE.test(words.slice(0, odd.index)))
        add('a damage type', odd[0]);
    } else if (types.length && DEFENSE.test(words)) note();
    if (!plain && HALF.test(words) && !has.half)
      add('half damage', HALF.exec(words)![0]);
    const varies = VARIES.exec(words);
    if (varies && !plain && !has.ownDc && !has.byModifier)
      add('an amount that varies', varies[0]);
    const share = SHARE.exec(words);
    if (share && !plain && !DEFENSE.test(words))
      add('an amount of damage', share[0]);
    const twice =
      !plain &&
      /\b(?:twice|thrice|doubled?|tripled?|an? (?:quarter|third|fourth|fifth|tenth)|two[- ]thirds)\b/i.exec(
        words,
      );
    if (twice && !has.limits) add('an amount that varies', twice[0]);
    for (const m of plain
      ? []
      : words.matchAll(
          /\b(strength|dexterity|constitution|intelligence|wisdom|charisma)\b(?! (?:scores?|modifier|sav|check|\())(?!,? (?:or|and|,))/gi,
        ))
      if (
        !has.abilities.has(m[1].slice(0, 3).toLowerCase() as never) &&
        !FAVOR.test(words.slice(0, m.index)) &&
        !IN_CLAUSE.test(words.slice(0, m.index))
      )
        add('another ability', m[0]);
    const result = RESULT.exec(
      words.replace(/\b(?:critical hit|crits?)\b[^.;,]*/gi, ' '),
    );
    if (result && !powers.some((p) => p.roll))
      add('a result of a roll', result[0]);
    const anew = !plain && /\breroll\w*\b/i.exec(words);
    if (anew) add('a roll', anew[0]);

    // --- Saves, checks, attacks, healing ---
    // How to get free of it, or to see through it: said here, or by what a
    // success does in the next sentence.
    const next = /^\W*(?:on|with) a success/i.test(untag(all[i + 1] ?? ''))
      ? untag(all[i + 1])
      : '';
    const out =
      (CHECK.test(words) || /\bescape DC\b/i.test(words)) &&
      (WAY_OUT.test(`${words} ${next}`) || SEEN_THROUGH.test(words));
    if (out) note();
    // What a failure does that no effect of the save's has: "its speed is
    // halved".
    if (
      !plain &&
      i >= due &&
      /\bspeeds?\b[^.;]*\b(?:halved|reduced|0|half|decreas\w+|drops?)\b|\bhalv\w+ [^.;]*\bspeed\b|\bcan['’]t (?:move|take (?:re)?actions?)\b/i.test(
        words,
      )
    )
      note();
    words = words.replace(
      /\(?\bDCs?(?: for [^.;)]{1,40}?)? (?:(?:=|is|are|equals?|equal to)[^.;)]*?|)\s*\b8\b[^.;)]*/gi,
      (m) => (has.ownDc ? ' ' : m),
    );
    for (const m of out || casts
      ? []
      : words.matchAll(/\bDCs?\b\s*(?:of\s*|is\s*)?(\d+)?/g)) {
      const whose = /([\w]+)['’]s? (?:[\w'’]+ ){0,3}$/i.exec(
        words.slice(0, m.index),
      );
      if (whose && !BEARERS.test(whose[1]))
        add('another’s DC', whose[0] + m[0]);
      else if (
        m[1]
          ? !has.dcs.has(Number(m[1]))
          : !has.ownDc && !has.dcs.size && !plain
      )
        add('a DC', m[0]);
    }
    // The same save asked for again, later or of someone else.
    if (
      !casts &&
      i > due &&
      due >= 0 &&
      /\b(?:must|makes?)\b[^.;]*\bsav(?:e|ing throw)\b/i.test(words) &&
      !/\b(?:repeats?|(?:dis)?advantage|automatically)\b/i.test(words) &&
      !/\bon an? (?:failed|successful)\b/i.test(words)
    )
      note();
    for (const m of words.matchAll(SAVE)) {
      const named = [m[1], m[2]]
        .filter(Boolean)
        .map((a) => a.slice(0, 3).toLowerCase());
      const before = words.slice(0, m.index);
      if (FAVOR.test(before)) continue;
      if (!named.every((a) => has.abilities.has(a as never)))
        add('another save', m[0]);
      else if (
        /\b(?:additional|another|second|new)\b[^.,]{0,20}$/i.test(before) &&
        !/\b(?:repeat|end|start) (?:of|at)\b|\bat the (?:end|start) of (?:each|its|their)\b/i.test(
          words,
        )
      )
        add('another save', m[0]);
    }
    const check = !out && CHECK.exec(words);
    if (
      check &&
      !has.checks &&
      !IN_CLAUSE.test(words.slice(0, check.index)) &&
      !FAVOR.test(words.slice(0, check.index)) &&
      // Not one on a list of rolls it helps: "attack roll, ability check, or".
      !/\bability checks?,? (?:or |and )?(?:an? )?(?:attack|saving)|\b(?:attack roll|saving throw)s?,? (?:or |and )?(?:an? )?ability check/i.test(
        words,
      ) &&
      (!plain ||
        /\bcontest|\b(?:make|makes|making|succeeds? on|succeed(?:ing)? on|successful|beats?|passes|passing|fails|failing|roll|must)\b(?: (?:an?|the|on|with|your|its|their|his|her))*(?: (?:DC \d+|successful))* $/i.test(
          /\bcontest/i.test(words) ? words : words.slice(0, check.index),
        ))
    )
      add('a check', check[0]);
    const attack = ATTACK.exec(words);
    if (
      attack &&
      !casts &&
      !has.attacks &&
      !IN_CLAUSE.test(words.slice(0, attack.index))
    )
      add('an attack', attack[0]);
    const heals = HEALS.exec(words);
    if (
      heals &&
      !IN_CLAUSE.test(words.slice(0, heals.index)) &&
      !(has.heals && !/\btemporary\b/i.test(heals[0]))
    )
      add('hit points', heals[0]);

    // --- What it puts on someone ---
    for (const m of words.matchAll(CONDITION)) {
      const name = m[1].toLowerCase().replace(/^paralysed$/, 'paralyzed');
      if (has.conditions.has(name)) continue;
      if (NOT_GIVEN.test(words.slice(0, m.index))) continue;
      const before = words.slice(0, m.index);
      if (/\b(?:until|unless)\b[^.;,]*$/i.test(before)) continue;
      if (IN_CLAUSE.test(before)) continue;
      // Of a plain use, only one somebody gets.
      if (
        plain &&
        !/\b(?:is|are|be|becom\w+|falls?|knock\w*|(?:gain|suffer|tak)\w* (?:\w+ )?levels? of|ha(?:s|ve) the|turns?|remains?|and|or)\s+(?:\w+\s+)?$/i.test(
          before,
        )
      )
        continue;
      if (
        /^\s*(?:\w+ )*(?:is|are) removed\b/i.test(
          words.slice(m.index + name.length),
        )
      )
        continue;
      if (name === 'asleep' && has.conditions.has('unconscious')) continue;
      if (
        /^\s*(?:creatures?|targets?|condition)\b[^.]*\b(?:immune|succeeds?|unaffected)\b/i.test(
          words.slice(m.index + name.length),
        )
      )
        continue;
      const bearer =
        /\byou(?:['’]re| are| become| can become| turn| fall| remain| have the| gain the| magically become)\s+(?:\w+\s+){0,2}$/i.test(
          words.slice(0, m.index),
        );
      if (plain && (bearer || name === 'invisible')) note();
      else add('a condition', m[0]);
    }

    const put = !plain && OTHER_WORDS.exec(words);
    if (
      put &&
      !(has.conditions.size && /\b(?:is|are)\b/i.test(put[0])) &&
      !IN_CLAUSE.test(words.slice(0, put.index)) &&
      !/\basleep\b/i.test(has.conditions.has('unconscious') ? put[0] : '')
    )
      add('a condition', put[0]);

    // --- How far ---
    // Of the use before a save that comes later, it is only where that goes.
    const opens = powers.length > 1 && !quick && i < due;
    if (!plain && !opens)
      for (const m of words.matchAll(FEET)) {
        if (has.feet.has(Number(m[1].replace(/,/g, '')))) continue;
        const near = words.slice(
          Math.max(0, m.index - 45),
          m.index + m[0].length + 25,
        );
        // Whom it is for beside the target, or how near its bearer has to be.
        if (
          /\b(?:an?|another|one|different) (?:[\w-]+ ){0,3}?(?:creature|target|enemy|ally)[^.,;]{0,20} within \d+ feet of (?:the|that|it|them)\b/i.test(
            words,
          ) ||
          /\b(?:you|it) (?:are|is|were|remain) within\b/i.test(near)
        )
          continue;
        const favor = /\b(?:dis)?advantage\b/i.test(words);
        // "The ray is 90 feet long and 6 inches wide", with nothing aimed.
        const shape =
          !has.feet.size && /\bfeet long\b[^.]*\bwide\b/i.test(words);
        if (shape || (AIMS.test(near) && !favor && !MOVED.test(near)))
          add('an area', m[0]);
      }

    // --- Any other number ---
    if (!plain) {
      const some =
        /\bhal(?:f|v(?:es?|ed|ing))\b(?!(?: (?:of|its|their|your|the|a|an|normal))* (?:walking )?(?:speed|movement|size|height|length|cover|foot|mile|hour|minute|an?)\b)/i.exec(
          words.replace(/\b(?:speeds?|movement)\b[^.;,]*\bhalved\b/gi, ' '),
        );
      if (some && !has.half) add('half of something', some[0]);
      const nth =
        /\b(?:third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\b(?! (?:level|command))/i.exec(
          words,
        );
      if (nth) add('a number', nth[0]);
      if (
        /\bsaves? (?:again|once more|anew)\b/i.test(words) &&
        !/\bturns?\b/i.test(words)
      )
        add('another save', 'saves again');
      const rest = digits(words)
        .replace(ROLL, ' ')
        .replace(FLAT, ' ')
        .replace(FEET, ' ')
        .replace(/\bDC\s*(?:of\s*|is\s*)?\d+/g, ' ')
        // What helps or hinders the save is for whoever rolls it.
        .replace(
          /[+–-]\d+ (?:bonus|penalty) (?:to|on) (?:the|its|this|that) sav\w+/gi,
          ' ',
        )
        .replace(PLAIN_NUMBER, ' ')
        .replace(RESULT, ' ')
        .replace(/\buntil\b[^.;]*/gi, ' ');
      for (const m of rest.matchAll(/(?<![\w.,/])(\d+)(?!\w)/g))
        if (
          Number(m[1]) &&
          !has.hits.has(Number(m[1])) &&
          !(
            has.limits && /^\s*times\b/i.test(rest.slice(m.index + m[1].length))
          ) &&
          // "14 (4d6)": what the dice, now gone, come to.
          !/^\s*\(\s*\)/.test(rest.slice(m.index + m[1].length))
        )
          add('a number', asWritten(raw, m[1]));
    }
  }

  // Two costs for one button: a choice, or a cost of something else.
  if (paid > has.spends.length + 0 && has.spends.length && paid > 1)
    left.push({
      what: 'a second cost',
      said: 'charges',
      sentence: untag(all.find((s) => /\bcharges?\b/i.test(s)) ?? ''),
    });
  if (has.spends.length && !paid && said.cost == null && !left.length)
    left.push({
      what: 'a cost that isn’t said',
      said: String(has.spends[0]),
      sentence: untag(all[said.from] ?? ''),
    });
  const types = new Set(powers.map((p) => p.activation.type));
  const odd = said.actions.find((a) => !types.has(a.type));
  if (odd)
    left.push({
      what: 'another action',
      said: odd.type,
      sentence: odd.sentence,
    });
  return { left, noted: [...new Set(noted)] };
}

/** "six pourings" as "6 pourings", so a number in words counts as one. */
const digits = (text: string): string =>
  text.replace(
    /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty)\b/gi,
    (w) => String(count(w) ?? WORDS[w.toLowerCase()] ?? w),
  );
/** A number and what it counts, as the text writes it: "three floors". */
const asWritten = (raw: string, n: string): string => {
  const m = [...raw.matchAll(/(?<![\w.,/])(\w+)(?=( [\w'’-]+)?)/g)].find(
    ([, w]) => digits(w) === n,
  );
  return m ? `${m[1]}${m[2] ?? ''}` : n;
};
const WORDS: Record<string, number> = { eleven: 11, twelve: 12, twenty: 20 };

const firstOf = (quote: string): string => sentences(quote)[0]?.trim() ?? '';

/** A limit's words with all that says when it ends. */
const limitClause = (text: string, m: RegExpExecArray): string =>
  /\bagain\b/i.test(m[0]) ? /^[^.;]*/.exec(text.slice(m.index))![0] : m[0];

/** A text without some words of it, however their capitals. */
function without(text: string, words: string): string {
  const at = text.toLowerCase().indexOf(words.toLowerCase());
  return at < 0
    ? text
    : `${text.slice(0, at)} ${text.slice(at + words.length)}`;
}
