// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/gaps.ts — what an exported document's text says that
 * the document doesn't do, as structured gaps.
 *
 * INTENT
 *   The exporter reads what a creator's data and wording state reliably;
 *   what needs judgment goes to the manager's LLM intake pass. The intake
 *   only sends a record to a model when something is missing (the gate,
 *   the manager's `docs/intake/PIPELINE.md` section 4): this says what. Each
 *   exported document gets `gaps` beside its `notes`, each with a kind the
 *   gate can test (`GAP_KINDS`: model work, or the world's or dnd5e's).
 *
 * KINDS
 *   Read from the finished document (after side data), its text being its
 *   description:
 *   - `prose-activity`: no activity, or only a utility with no roll, and no
 *     effect, while the text has a roll, a save or DC, an action, bonus
 *     action or reaction, healing, a limited use or an attack (the "strong"
 *     gate), or, on an item, only an ability check with a DC. An action or a limited use is no gap when a utility already
 *     has an activation (decision 93), unless the text summons, casts a
 *     spell or turns someone invisible. A creature's traits and actions are
 *     checked one by one.
 *   - `category`: a loot item or container (dnd5e gives them no
 *     activities) whose text has those, or whose side data has activities;
 *     or a weapon neither simple nor martial, or armor with no armor value,
 *     which dnd5e counts as an Armor Class of 0 when worn.
 *   - `uses`: activities, but no uses anywhere, while the text limits them
 *     ("once per", "twice", "until you finish a Long Rest"); or an activity
 *     that spends the item's own uses when it has none: dnd5e then counts
 *     0 left and refuses the click, as it does one that spends more than
 *     the item holds; or uses that nothing brings back, or charges no
 *     activity adds, on an item whose text says something does; or uses
 *     no activity spends, where nothing else says why.
 *   - `duration`: activities and no effect, while the text says how long
 *     something lasts ("for 1 minute", "until the end of your next turn")
 *     and no activity's own duration is that long (decision 92).
 *   - `condition`: the text puts a condition on someone ("has the
 *     Frightened condition", "knocked prone") and no effect applies it.
 *   - `advancement-prose`: a feature, trait, feat or background whose text
 *     grants a proficiency, a resistance or immunity (each kind: damage
 *     resistance, damage or condition immunity, vulnerability), a sense,
 *     a language, a bonus to rolls, a wider critical range, a spell to
 *     cast, or "one of the following" that no advancement, effect or
 *     activity holds (a species trait's also count when the species holds
 *     them). A spell's or item's text granting a resistance, immunity or
 *     sense that no effect holds is one too.
 *   - `damage-unread`: damage the text deals ("1d10 + your Strength
 *     modifier Bludgeoning damage", "takes 200 Poison damage", "extra
 *     Poison damage equal to your Intelligence modifier") that no
 *     activity, weapon or effect rolls.
 *   - `activity-mismatch`: an activity that does something other than its
 *     text says: a save its text never forces ("when a target succeeds on
 *     a saving throw against a spell you cast"), healing whose dice the
 *     text gives back as something else ("regain 1d4 focus points"),
 *     dice rolled once that the text gives per level ("1d8 force damage
 *     per level of spell slot used").
 *   A creature's own condition ("she has the Blinded condition") isn't one
 *   it applies.
 *   From the exporter's notes, each note one gap: `scaling` (higher-level
 *   text beyond dice), `damage-unread` (damage the activity doesn't roll),
 *   `hp-formula` (hit points by level), `activity-config` (an enchant or
 *   summon made from an old action type with nothing in the data to fill
 *   it: what it enchants or summons is only in its text), and the kinds
 *   that aren't model work: `world` (the world's compendia, links),
 *   `dnd5e-limit` (dnd5e has no place for it), `side-data` (what the
 *   file's side data did), `exporter` (anything else).
 *
 * REUSE NOTES
 *   - Pure. `documentGaps` takes the document and, for a species trait,
 *     its species' document.
 */
import { DAMAGE_TYPES } from '../read/dice.ts';
import { selfSubject } from '../read/creature-feature.ts';
import { startsUse } from '../read/item-text.ts';
import { isAsideEffect, isLimitedEffect } from './item-effects.ts';
import { itemUsesSpent, recordKey } from './side-data.ts';
import type { ExportGap, ExportedPack, GapKind, TextReading } from './types.ts';

type Raw = Record<string, unknown>;

/** Every gap kind, and whether it's work for the intake's model. */
export const GAP_KINDS: Readonly<
  Record<GapKind, { model: boolean; about: string }>
> = {
  'prose-activity': {
    model: true,
    about:
      'No real activity and no effect, while the text has a roll, a save, an action, healing, a limited use or an attack.',
  },
  category: {
    model: true,
    about:
      'A loot item or container whose text (or side data) has something to use: dnd5e gives those types no activities.',
  },
  uses: {
    model: true,
    about: 'Activities with no uses, while the text limits how often.',
  },
  duration: {
    model: true,
    about: 'Activities and no effect, while the text says how long it lasts.',
  },
  condition: {
    model: true,
    about: 'The text applies a condition no effect applies.',
  },
  'advancement-prose': {
    model: true,
    about:
      'The text grants a proficiency, resistance or immunity, sense, language, bonus to rolls, critical range, spell or a choice of named options no advancement, effect or activity holds.',
  },
  scaling: {
    model: true,
    about: 'Higher-level text that changes more than the dice.',
  },
  'damage-unread': {
    model: true,
    about: 'Damage in the text that no activity rolls.',
  },
  'activity-mismatch': {
    model: true,
    about:
      "An activity that does something other than its text says: a save the text never forces, healing that isn't hit points, dice the text gives per level rolled once.",
  },
  'hp-formula': {
    model: true,
    about: "Hit points stated by level or spell level (a companion's).",
  },
  'activity-config': {
    model: true,
    about:
      'An enchant or summon activity made from an old action type, whose enchantment or creatures only its text gives.',
  },
  world: {
    model: false,
    about:
      "Needs the world's compendia or the export's own (a spell, an item, a link).",
  },
  'dnd5e-limit': {
    model: false,
    about: 'dnd5e has no place for it.',
  },
  'side-data': {
    model: false,
    about: "What the file's side data did, or couldn't do.",
  },
  exporter: { model: false, about: 'Anything else the export notes.' },
};

/** Kinds that are work for the intake's model. */
export const MODEL_GAP_KINDS: ReadonlySet<GapKind> = new Set(
  (Object.keys(GAP_KINDS) as GapKind[]).filter((k) => GAP_KINDS[k].model),
);

// --- Text ------------------------------------------------------------------

const ABILITY_NAMES: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
/** dnd5e's skills: their names and default abilities. */
const SKILLS: Record<string, [string, string]> = {
  acr: ['Acrobatics', 'dex'],
  ani: ['Animal Handling', 'wis'],
  arc: ['Arcana', 'int'],
  ath: ['Athletics', 'str'],
  dec: ['Deception', 'cha'],
  his: ['History', 'int'],
  ins: ['Insight', 'wis'],
  itm: ['Intimidation', 'cha'],
  inv: ['Investigation', 'int'],
  med: ['Medicine', 'wis'],
  nat: ['Nature', 'int'],
  prc: ['Perception', 'wis'],
  prf: ['Performance', 'cha'],
  per: ['Persuasion', 'cha'],
  rel: ['Religion', 'int'],
  slt: ['Sleight of Hand', 'dex'],
  ste: ['Stealth', 'dex'],
  sur: ['Survival', 'wis'],
};

/** The words a dnd5e save, check, skill or tool enricher shows ("[[/save
 * ability=dex dc=15]]": "DC 15 Dexterity saving throw"; "[[/check
 * ability=str skill=ath dc=20]]": "DC 20 Strength (Athletics) check"). A
 * DC given as a formula isn't shown. */
function rollWords(kind: string, args: string): string {
  let ability = '';
  let skill = '';
  let dc = '';
  for (const t of args.trim().split(/\s+/)) {
    const [k, v] = t.includes('=') ? t.split('=', 2) : ['', t];
    const first = v.split(/[/|,]/)[0].toLowerCase();
    if (k === 'ability' || (!k && first in ABILITY_NAMES)) ability = first;
    else if (k === 'skill' || (!k && first in SKILLS)) skill = first;
    else if (k === 'dc' || (!k && /^\d+$/.test(v)))
      dc = /^\d+$/.test(v) ? v : '';
  }
  if (!ability && SKILLS[skill]) ability = SKILLS[skill][1];
  const pre = dc ? `DC ${dc} ` : '';
  const name = ABILITY_NAMES[ability] ?? '';
  if (kind === 'save') return `${pre}${name ? `${name} ` : ''}saving throw`;
  const sk = SKILLS[skill] ? ` (${SKILLS[skill][0]})` : '';
  return `${pre}${name || 'ability'}${sk} check`;
}

/** A description's words: dnd5e's enrichers as the words they show, no
 * markup. */
export function descriptionText(html: unknown): string {
  return (
    String(html ?? '')
      .replace(
        /\[\[\/(save|check|skill|tool)\b([^\]]*)\]\](?:\{([^}]*)\})?/g,
        (_, kind: string, args: string, label: string | undefined) =>
          label ?? rollWords(kind, args),
      )
      // A lookup shows its label, else the value it looks up (a name).
      .replace(
        /\[\[lookup\b[^\]]*\]\](?:\{([^}]*)\})?/g,
        (_, label: string | undefined) => label ?? 'it',
      )
      .replace(
        /\[\[\/damage ([^\]\s]+)(?: type=(\w+))?[^\]]*\]\](?:\{([^}]*)\})?/g,
        (
          _,
          roll: string,
          type: string | undefined,
          label: string | undefined,
        ) => label ?? `${roll}${type ? ` ${type}` : ''}`,
      )
      .replace(
        /\[\[\/\w+ ([^\]]*)\]\](?:\{([^}]*)\})?/g,
        (_, roll: string, label: string | undefined) => label ?? roll,
      )
      .replace(
        /&(?:amp;)?Reference\[([^\]\s]+)[^\]]*\](?:\{([^}]*)\})?/g,
        (_, name: string, label: string | undefined) => label ?? name,
      )
      // A link: its label, else the last part of what it names.
      .replace(
        /@(?:UUID|Compendium)\[([^\]]*)\](?:\{([^}]*)\})?/g,
        (_, target: string, label: string | undefined) =>
          label ?? target.split('.').pop() ?? '',
      )
      .replace(/<\/(?:p|li|h\d|tr|div)>/g, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

const sentencesOf = (text: string): string[] =>
  text.split(/(?<=[.!?:])\s+(?=[A-Z0-9"'(])/).filter(Boolean);

/** The first sentence `rx` finds something in, shortened for a quote. */
function quoteFor(text: string, rx: RegExp): string | undefined {
  const s = sentencesOf(text).find((x) => rx.test(x));
  if (!s) return undefined;
  return s.length > 300 ? `${s.slice(0, 297)}...` : s;
}

/** What calls for an activity, by what a reader would call it. */
const MECHANICS: [string, RegExp][] = [
  ['a roll', /\b\d+d\d+\b/i],
  ['a save', /saving throw|\bDC\b/],
  [
    'an action',
    /\bas an? (?:bonus )?action\b|\bas a reaction\b|\bmagic action\b/i,
  ],
  ['healing', /\bregains?\b[^.]*\bhit points\b|\btemporary hit points\b/i],
  [
    'a limited use',
    // "three times as loud", "two times its size": a size, not a count of uses
    /\bonce per\b|\b(?:one|two|three|\d+) times\b(?!\s+(?:as|its|their|your|the|larger|smaller|bigger|longer|more)\b)|\bper (?:long|short) rest\b|\bfinish a (?:long|short) rest\b/i,
  ],
  ['an attack', /\bmake an? (?:melee|ranged)(?: spell| weapon)? attack\b/i],
];

/** An ability check with a DC the text has someone make: "you make a DC 11
 * ability check", "a creature can use an action to make a DC 15 Strength
 * check". dnd5e has an activity for it. */
const MAKES_CHECK =
  /\b(?:(?:make|makes|making|attempts?) an?|succeeds? on an?|succeeding on an?) (?:successful )?DC \d+ (?:ability check\b|(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\b(?! sav))/i;

const ABILITY = 'Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma';

/** Saving throws in general, the bearer's own: "on saving throws", "to
 * saving throws", "on all saving throws", "to your saving throws", and in a
 * list: "on attack rolls, ability checks, and saving throws", "proficiency
 * in Wisdom and Charisma saving throws", "makes Strength checks and
 * Strength saving throws with Advantage", "on any saving throw you make",
 * "on all ability checks and any saving throws", "on spell attack rolls and
 * saving throws". */
const OWN_ROLL = `(?:(?:all\\s+|any\\s+)?(?:(?:spell\\s+)?attack rolls|ability checks|saving throws)|(?:${ABILITY})(?:\\s+checks)?)`;
const OWN_SAVES = new RegExp(
  `\\b(?:(?:on|to|in)\\s+(?:all\\s+|your\\s+|its\\s+|their\\s+|any\\s+)?|makes?\\s+(?=[^.]*\\bwith\\s+(?:dis)?advantage\\b))` +
    `(?:${OWN_ROLL}(?:,\\s*(?:and\\s+|or\\s+)?|\\s+(?:and|or)\\s+)){0,4}(?:any\\s+|(?:AC|Armor Class)\\s+and\\s+)?` +
    `(?:(?:${ABILITY}|death)\\s+)?saving throws?\\b`,
  'gi',
);

/** A save the bearer makes that the text only changes: "when you fail a
 * Dexterity saving throw", "you can reroll a saving throw", "an effect
 * that allows you (or it) to make a Dexterity saving throw", "if you (or
 * it) succeed on the saving throw", "whenever you make a Death Saving
 * Throw". */
const YOUR_SAVES = new RegExp(
  `\\b(?:when|whenever|if)\\s+you\\s+(?:fail|succeed\\s+on|make)\\s+(?:an?|the|your)\\s+(?:(?:${ABILITY}|death)\\s+)?saving throws?\\b` +
    `|\\bif\\s+(?:it|they)\\s+succeeds?\\s+on\\s+the\\s+saving throw\\b` +
    `|\\byou\\s+can\\s+reroll\\s+an?\\s+saving throw\\b` +
    `|\\ballows\\s+(?:you|it|them|the\\s+\\w+)\\s+to\\s+make\\s+an?\\s+(?:(?:${ABILITY})\\s+)?saving throw\\b`,
  'gi',
);

/** A save some other effect forces, which the text only reacts to or
 * changes: "when you cast a spell that forces a creature to make a saving
 * throw", "succeeds on a saving throw against your cantrip", "fails a
 * saving throw against an effect that", "fails its saving throw against
 * your Turn Undead feature", "Some … effects require saving throws", "If
 * the monster fails a saving throw, it can choose to succeed instead",
 * "whenever you or a friendly creature … must make a saving throw, the
 * creature gains a bonus to the saving throw", "your total for a Strength
 * check or Strength saving throw", "makes an attack roll or a saving
 * throw" (another's roll it helps), "on its first saving throw made
 * against the spell", "uses its saving throws", "Creatures making a saving
 * throw against a spell cast using this wand", "must make a saving throw
 * against the spell using their own spell save DC" (a spell turned back). */
const REACTED_SAVES = new RegExp(
  `\\bspell\\s+that\\s+forces\\s+(?:an?\\s+|one\\s+or\\s+more\\s+|other\\s+)?creatures?\\s+to\\s+make\\s+an?\\s+(?:(?:${ABILITY})\\s+)?saving throw\\b` +
    `|\\b(?:succeeds?|fails?)\\s+(?:on\\s+)?(?:an?|its|the)\\s+(?:(?:${ABILITY})\\s+)?saving throw\\s+against\\s+(?:your|the|an?)\\s+(?:cantrip|effect|(?:[A-Z][\\w']*\\s+){1,3}feature)\\b` +
    `|\\bsome\\b[^.]*?\\brequires?\\s+(?:(?:your|the|a)\\s+target\\s+to\\s+make\\s+an?\\s+)?saving throws?\\b` +
    `|\\bfails\\s+an?\\s+saving throw,\\s+(?:it|they|you|(?:the\\s+)?\\w+)\\s+can\\s+choose\\s+to\\s+succeed\\b` +
    `|\\b(?:you|a\\s+friendly\\s+creature|an?\\s+ally|another\\s+creature)\\b[^.,]*?\\bmust\\s+make\\s+an?\\s+saving throw,\\s+(?:the|that)\\s+creature\\s+gains\\s+a\\s+bonus\\s+to\\s+the\\s+saving throw\\b` +
    `|\\byour\\s+total\\s+for\\s+an?\\s+(?:(?:${ABILITY})\\s+)?check\\s+or\\s+(?:(?:${ABILITY})\\s+)?saving throw\\b` +
    `|\\bmakes\\s+an?\\s+(?:attack roll|ability check)\\s+or\\s+a\\s+saving throw\\b` +
    `|\\bon\\s+its\\s+first\\s+saving throw\\s+made\\s+against\\b` +
    `|\\buses\\s+(?:its|their|your)\\s+saving throws\\b` +
    `|\\bcreatures?\\s+making\\s+an?\\s+saving throw\\s+against\\s+an?\\s+spell\\b` +
    `|\\bmake\\s+an?\\s+saving throw\\s+against\\s+the\\s+spell\\s+using\\s+(?:its|their)\\s+own\\b`,
  'gi',
);

/** A DC an ability check sets is no save: "a DC 20 Intelligence
 * (Investigation) check", "escape DC 13", "a check with a DC equal to", "an
 * Intelligence (Investigation) check against your spell save DC", "an
 * ability check using your spellcasting ability (DC 10 plus the spell's
 * level)", "succeed on a DC 11 Intelligence (Arcana)" (its skill in
 * brackets says it's a check). */
const CHECK_DC = new RegExp(
  `\\bDC\\s*\\d+\\s+(?:(?:ability|${ABILITY})\\s+check\\b|(?:${ABILITY})\\s*\\([A-Za-z ]+\\)(?!\\s+or\\b))` +
    `|\\bescape DC\\b|\\bcheck\\s+with\\s+a\\s+DC\\b` +
    `|\\bcheck\\s+against\\s+(?:\\S+\\s+){0,3}(?:spell\\s+)?save\\s+DC\\b` +
    `|\\bcheck\\b[^.()]*\\(\\s*DC\\b`,
  'gi',
);

/** A spell save DC named or defined ("the saving throw DC for your druid
 * spells", "uses the slot level, spell save DC and"), unless a save is made
 * against it ("a saving throw against your spell save DC"). Left out only
 * on a creature (its spells are items of their own) or where the text casts
 * nothing: a wand's "cast the web spell (save DC 15)" and a potion's "the
 * effect of the detect thoughts spell (save DC 13)" still want an activity. */
const SPELL_SAVE_DC =
  /(?<!\bagainst\s+(?:\S+\s+){0,3})\b(?:spell\s+)?sav(?:e|ing throw)\s+DC\b/gi;

/** The save DC of whichever spell an item happens to hold, which the item
 * itself forces on nobody: "If the spell requires a saving throw or an
 * attack roll, the spell save DC is 13" (a spell scroll), "uses the slot
 * level, spell save DC, … and spellcasting ability of the original caster"
 * (a ring that stores spells). Not "cast the web spell (save DC 15)". */
const HELD_SPELL_SAVE =
  /\bif\s+the\s+spell\s+requires\s+a\s+saving throw\b[^.]*|\bspell\s+save\s+DC\b(?=[^.]*\bof\s+the\s+original\s+caster\b)/gi;

/** Healing a swarm's or mob's text rules out: "can't regain Hit Points or
 * gain Temporary Hit Points". Only the whole phrase: "… and can't regain Hit
 * Points", said of the targets, is a debuff the gate has no other word for. */
const NO_HEALING =
  /\b(?:can't|cannot|can not)\s+regain\s+hit points\s+or\s+gain\s+temporary\s+hit points\b/gi;

/** Words about a rest or a count that limit no use: "once per turn" and
 * "once per round" (dnd5e counts no use for them), "attack three times
 * instead of once", "Whenever you finish a Long Rest, you can change one
 * of those weapon choices", "You regain all expended spell slots when you
 * finish a Long Rest" (the slots are the class's, not this feature's),
 * "finish a Long Rest in 4 hours", "Once a creature has saved …" (after it
 * has). */
const NOT_LIMITED = new RegExp(
  `\\bonce\\s+per\\s+(?:turn|round)\\b` +
    `|\\b(?:one|two|three|four|\\d+)\\s+times\\s+instead\\s+of\\b` +
    `|\\bwhenever\\s+you\\s+finish\\s+an?\\s+(?:long|short)\\s+rest,\\s+you\\s+can\\s+(?:change|replace|swap|practice|study|choose)\\b` +
    `|\\bregain\\s+all\\s+(?:of\\s+your\\s+)?expended\\s+(?:spell\\s+)?slots\\s+when\\s+you\\s+finish\\s+an?\\s+(?:long|short)\\s+rest\\b` +
    `|\\bfinish\\s+an?\\s+long\\s+rest\\s+in\\s+\\d+\\s+hours\\b` +
    `|\\bonce\\s+a\\s+(?:\\w+\\s+)?(?:creature|target)\\s`,
  'gi',
);
/** The same for an item (not a feature): who it is done to, a roll that ends
 * it for the day (noted apart), and the thing broken. */
const ITEM_NOT_LIMITED = new RegExp(
  [
    `\\b(?:creatures?|targets?)\\s+can(?:['’]t|not|\\s+(?:only|also))?\\b[^.]*`,
    `\\bon\\s+an?\\s+(?:roll\\b|\\d)[^.]*`,
    `\\bif\\s+you\\s+roll\\b[^.]*`,
    `\\bif\\s+[^.,]*\\b0\\s+hit\\s+points,[^.]*`,
  ].join('|'),
  'gi',
);

/** Dice nobody rolls as an activity: how far a stone orbits ("at a
 * distance of 1d3 feet"), an example ("For example, instead of restoring
 * 2d6 hit points, you restore 12"), another feature's damage this one
 * raises ("The extra damage of your Brutal Strike increases to 2d10") and
 * how long something takes ("After 1d6 weeks, … hatches"). */
const DICE = String.raw`\d*d\d+(?:\s*[+\u2212-]\s*\d+)?`;
const NOT_ROLLED = new RegExp(
  `\\bat\\s+a\\s+distance\\s+of\\s+${DICE}\\s+feet\\b` +
    `|\\bfor\\s+example,\\s+instead\\s+of\\b[^.]*` +
    `|\\bthe\\s+(?:extra\\s+)?damage\\s+of\\s+your\\s+[^.]*?\\bincreases\\s+to\\s+${DICE}` +
    `|\\bafter\\s+${DICE}\\s+(?:days|weeks|months|years)\\b`,
  'gi',
);

/** An item's dice that set its stock, not a roll: the charges it regains
 * ("regains 1d6 + 1 expended charges daily at dawn", its uses' recovery)
 * and how much there is when found ("When found, a container contains 1d6 +
 * 1 ounces", "A newly found rod has 1d10 levels"), and whether it outlasts
 * its last charge ("If you expend the wand's last charge, roll 1d20").
 * Left out only when the item has activities: with none, that roll is often
 * the only word that shows a charged item or a consumable wants one ("you
 * can use an action to expend 1 charge"). */
const STOCK_ROLL = new RegExp(
  `\\bregains?\\s+${DICE}\\s+(?:expended\\s+)?charges\\b` +
    `|\\b(?:when|newly|typically)\\s+found\\b[^.]*` +
    `|\\bexpend\\s+(?:the|its)\\s+(?:[\\w']+\\s+)?last\\s+charge,\\s+roll\\s+(?:a\\s+|1)d\\d+\\b`,
  'gi',
);

/** Healing no activity rolls: damage of a kind turned into Hit Points
 * ("Whenever it is subjected to fire damage, it … regains a number of Hit
 * Points equal to the fire damage dealt"; not a drain's "you regain Hit
 * Points equal to the necrotic damage dealt"), and a
 * change to the bearer's own Hit Dice ("whenever you roll a Hit Point Die
 * to regain Hit Points, double the number"). */
const PASSIVE_HEALING =
  /\bsubjected\s+to\s+[^.]*?\bregains?\s+(?:a\s+number\s+of\s+)?hit points\s+equal\s+to\s+the\s+(?:\w+\s+)?damage\s+(?:dealt|taken)\b|\broll\s+an?\s+hit\s+(?:point\s+)?die\s+to\s+regain\s+hit points\b/gi;

/** An attack a weapon makes, which ammunition's text only speaks of:
 * "Arrows are used with a weapon that has the ammunition property to make a
 * ranged attack". */
const WEAPONS_ATTACK =
  /\bused\s+with\s+a\s+weapon\b[^.]*?\bto\s+make\s+an?\s+(?:melee|ranged)\s+attack\b/gi;

/** What a plain "use" doesn't do, though its text rolls nothing: summoning,
 * casting a spell, turning invisible. */
const MORE_THAN_USE =
  /\bsummons?\b|\bto cast\b(?! (?:this|the) spell\b)|\bcast (?:the |a )?[A-Z]|\b(?:turns?|becomes?) invisible\b/;

const CASTS = /\bcast\b|\bspell\s*\(\s*(?:spell\s+)?save DC\b/i;

/** The text without the sentences about a save the creature (`self`)
 * itself makes. */
function othersSaves(text: string, self: string): string {
  return sentencesOf(text)
    .filter((s) => {
      const m =
        /\b(?:must\s+(?:succeed\s+on|make|attempt)|makes|succeeds\s+on|fails)\b/i.exec(
          s,
        );
      return !(
        m &&
        /saving throw|\bDC\b/.test(s) &&
        selfSubject(s.slice(0, m.index + m[0].length), self, m[0])
      );
    })
    .join(' ');
}

/** A limit on how often (not "once per turn", which dnd5e doesn't count,
 * nor "attacks four times"). */
const LIMITED =
  /\bonce (?:per|each|a) (?!turn\b)\w+|\btwice (?:per|a|each|before)\b|\btimes (?:per|a|each|before|between)\b|\bfinish a (?:long|short) rest\b|\buntil you finish\b|\bcan't (?:use|do) (?:it|this|so) again\b|\bcan be used (?:once|twice|\w+ times)\b|\brecharges?\b/i;

/** The same for an item, read more closely (not "once a spell is cast", nor how long something
 * lasts: "until you finish a long rest"). */
const PER =
  '(?:day|dawn|dusk|night|hour|minute|week|month|year|rest|short|long|combat|encounter|battle|\\w+ hours|intrigue)';
const ITEM_LIMITED = new RegExp(
  [
    `\\bonce (?:per|each|every|an?) (?:\\w+ )?${PER}\\b`,
    `\\b(?:twice|times) (?:per|an?|each|every) (?:\\w+ )?${PER}\\b`,
    '\\b(?:twice|times) (?:before|between)\\b(?= (?:(?:you|it|they|finishing|having|needing|a|an|each|the|long|short) )*(?:finish|rest|dawn|dusk|regain|recharg|need|must))',
    "\\bcan(?:['’]t|not)\\b[^.]*\\b(?:until|unless) [^.]*\\bfinish(?:ed)? an? (?:short|long)\\b[^.]*\\brest\\b",
    '\\b(?:must|need to|have to) finish an? (?:short|long)\\b[^.]*\\brest\\b[^.]*\\b(?:again|before)\\b',
    '\\bregain\\w*\\b[^.]*\\b(?:uses?|charges?|ability to)\\b[^.]*\\brest\\b',
    "\\bcan(?:['’]t|not) (?:use|do|cast|play|activate|cause) [^.]{0,60}\\b(?:again\\b|until the next)",
    "\\bcan(?:['’]t|not) be (?:used|cast|activated|fired|invoked)\\b[^.]*\\b(?:again\\b|until the next)",
    '\\bcan(?: only)? be (?:used|cast)(?: \\w+){0,3} (?:once|twice|\\w+ times)\\b(?! the)',
    '\\bcast\\b[^.]*\\b(?:once|twice|\\w+ times) each\\b',
    '\\brecharges?\\b',
  ].join('|'),
  'i',
);

const DURATION =
  /\bfor (?:1|one|\d+|ten) (?:round|minute|hour|day)s?\b|\buntil the (?:start|end) of (?:your|its|their|the \w+'s) next turn\b/i;

/** A time, a rolled one too, or another end. */
const STATES_END =
  /\b(?:for|lasts?) (?:up to )?(?:the (?:next )?)?(?:\d*d?\d+(?: ?\+ ?\d+)?|an?|one|two|ten|duration)? ?(?:rounds?|minutes?|hours?|days?|weeks?)\b|\buntil\b/i;

/** Whether an effect a button applies stays for good. */
function neverEnds(e: Raw, acts: Raw[]): boolean {
  const { value, expiry } = (e.duration ?? {}) as Raw;
  const changes = ((e.system as Raw | undefined)?.changes ?? []) as unknown[];
  if (e.transfer !== false || !changes.length || value || expiry) return false;
  const by = acts.filter((a) =>
    ((a.effects ?? []) as Raw[]).some((x) => x._id === e._id),
  );
  return (
    by.length > 0 &&
    by.every((a) =>
      ['inst', '', undefined].includes(
        (a.duration as { units?: string } | undefined)?.units,
      ),
    )
  );
}

/** Seconds in a unit of time, for telling "6 hours" and 360 minutes alike. */
const SECONDS: Record<string, number> = {
  round: 6,
  minute: 60,
  hour: 3600,
  day: 86400,
};
const NUMBER_WORDS: Record<string, number> = { one: 1, ten: 10 };

/** Whether an activity's own duration is the time `said` names ("for 6
 * hours", "until the end of your next turn"), or the time it takes to use
 * is ("let it grow for 30 days"). */
function heldByActivity(said: string, acts: Raw[]): boolean {
  const m = /for (\w+) (round|minute|hour|day)/i.exec(said);
  const seconds = m
    ? (NUMBER_WORDS[m[1].toLowerCase()] ?? Number(m[1])) *
      SECONDS[m[2].toLowerCase()]
    : undefined;
  return acts.some((a) => {
    const d = (a.duration ?? {}) as Raw;
    const units = String(d.units ?? '');
    const value = Number(d.value);
    if (seconds == null)
      return (units === 'turn' || units === 'round') && value === 1;
    const uses = (a.activation ?? {}) as Raw;
    const takes = String(uses.type ?? '');
    return (
      (units in SECONDS && value * SECONDS[units] === seconds) ||
      (a.type !== 'cast' &&
        takes in SECONDS &&
        Number(uses.value) * SECONDS[takes] === seconds)
    );
  });
}

/** A creature an effect can't take hold of again for a time: "is immune to
 * this effect for 24 hours", "is immune to the doll's Lullaby for 24
 * hours". Not a defense it gains for a time ("immune to fire damage for 1
 * hour", "immune to the Charmed condition for 1 hour"). */
const NOT_AGAIN_ON_IT =
  /\b(?:is|are|becomes?)\s+immune\s+to\s+(?:(?!\bdamage\b|\bconditions?\b|\bdiseases?\b|\bbeing\b)[^.])*?\bfor\s+(?:the\s+next\s+)?24\s+hours\b/gi;

/** The text a duration is looked for in: without how long until something
 * can be used again ("can't take this action again until the start of its
 * next turn", "can't use this feature again for 7 days") or work on the same
 * creature again ("is immune to this effect for 24 hours"), and, where a cast
 * activity casts the spell, without a spell's effect for a time ("the
 * effect of the haste spell for 1 minute": the spell's duration), and
 * without the times an activity's own duration holds. */
function lastingText(text: string, acts: Raw[]): string {
  const cast = acts.some((a) => a.type === 'cast');
  return sentencesOf(
    text
      .replace(/\bcan(?:'t|not)\b[^.]*?\bagain\b[^.]*/gi, '')
      .replace(NOT_AGAIN_ON_IT, ''),
  )
    .filter(
      (s) => !(cast && /\beffects? of (?:the|a|an) [^.]*?\bspell\b/i.test(s)),
    )
    .join(' ')
    .replace(new RegExp(DURATION.source, 'gi'), (said) =>
      heldByActivity(said, acts) ? '' : said,
    );
}

const CONDITIONS =
  'blinded|charmed|deafened|frightened|grappled|incapacitated|invisible|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious';
const APPLIES = new RegExp(
  `\\b(?:has|have|gains?|is|are|be|becomes?|falls?)\\s+(?:the\\s+)?(${CONDITIONS})\\b|\\bknock(?:s|ed)?\\s+(?:\\w+\\s+){0,3}?(prone)\\b`,
  'gi',
);
/** Words before a condition that mean it isn't applied ("can't be
 * charmed", "until you … or have the Incapacitated condition", "ends if
 * it is incapacitated", "a creature that is invisible", "neither reduce
 * your Speed nor cause you to have the Paralyzed condition", "can't be
 * grappled, petrified, knocked prone", "effects that would knock it
 * prone"), or that it is kept off or ended ("advantage on saving throws to
 * avoid being knocked prone", "end any effects causing you to be
 * grappled"). */
const NOT_APPLIED =
  /(?:n't|\bnot|\bimmune|\bagainst|\bending)\W*(?:\w+\W+){0,2}$|\b(?:until|unless|while)\b[^.]*$|\bif\b[^,.;]*$|\bor\s+$|\b(?:that|who|which)\s+$|(?:n't|\bnot|\bnor|\bneither)\b[^.]*\bcause\s+(?:\w+\s+){1,3}to\s+$|n't\s+be\s+(?:\w+,?\s+(?:or\s+)?){1,5}$|\bwould\s+$|\b(?:(?:dis)?advantage\s+on|reaction)\b[^.]*\bto\s+avoid\s+being\s+$|\beffects?\s+(?:on\s+(?:\w+\s+){1,3})?(?:that(?:\s+is|\s+are|'s)\s+)?causing\s+(?:\w+\s+){1,3}to\s+$/i;

/** A condition something cures ("ceases to have the Poisoned condition"),
 * not one the text itself put there ("ceases to be charmed in this way"). */
const cured = (before: string, after: string): boolean =>
  /\bceases?\s+to\s+$/i.test(before) && !/^[^.;]*\bin this way\b/i.test(after);

/** The conditions a text puts on someone, with the sentence; not those a
 * creature (`self`) gets itself ("she has the Blinded condition"). */
function appliedConditions(text: string, self = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of sentencesOf(text))
    for (const m of s.matchAll(APPLIES)) {
      const before = s.slice(Math.max(0, (m.index ?? 0) - 80), m.index);
      if (NOT_APPLIED.test(before)) continue;
      if (cured(before, s.slice((m.index ?? 0) + m[0].length))) continue;
      if (self && selfSubject(s.slice(0, (m.index ?? 0) + m[0].length), self))
        continue;
      const c = (m[1] ?? m[2]).toLowerCase();
      if (!out.has(c)) out.set(c, s);
    }
  return out;
}

// --- What the text does that the activities don't -----------------------------

const TYPES = DAMAGE_TYPES.join('|');
const TYPE_LIST = String.raw`(?:${TYPES})(?:(?:,\s*|,?\s+(?:or|and)\s+)(?:${TYPES}))*`;
/** Damage the text deals: dice ("1d10 + your Strength modifier + your
 * level Bludgeoning damage"), a flat amount ("takes 200 Poison damage"),
 * or an amount by an ability ("extra Poison damage equal to your
 * Intelligence modifier"). */
const TEXT_DAMAGE: [kind: 'dice' | 'flat' | 'mod', rx: RegExp][] = [
  [
    'dice',
    new RegExp(
      String.raw`\b(\d+d\d+)\b(?:\s*(?:\+|plus)\s*[\w' ]{1,60}?)*\)?\s+${TYPE_LIST}\s+damage\b`,
      'gi',
    ),
  ],
  [
    'flat',
    new RegExp(
      String.raw`\b(?:takes?|taking)\s+(\d+)\s+${TYPE_LIST}\s+damage\b`,
      'gi',
    ),
  ],
  [
    'mod',
    new RegExp(
      String.raw`\b${TYPE_LIST}\s+damage equal to (?:twice |half )?(?:your|its) \w+ modifier\b`,
      'gi',
    ),
  ],
];

const HIGHER =
  /\b(?:slot|spell) levels? above\b|\bwhen you reach \d+(?:st|nd|rd|th) level\b|\bincreases? by\b|\bat higher levels\b/i;

/** Every damage or healing formula a document rolls or adds: activities'
 * parts, a weapon's own damage, effect values. */
function rolledFormulas(d: Raw): string[] {
  const out: string[] = [];
  const part = (p: unknown) => {
    const x = (p ?? {}) as Raw;
    if (x.number && x.denomination) out.push(`${x.number}d${x.denomination}`);
    else if (x.denomination && x.number == null)
      out.push(`1d${x.denomination}`);
    if (x.bonus) out.push(String(x.bonus));
    const c = x.custom as Raw | undefined;
    if (c?.enabled && c.formula) out.push(String(c.formula));
  };
  for (const a of activitiesOf(d)) {
    for (const p of ((a.damage as Raw | undefined)?.parts as unknown[]) ?? [])
      part(p);
    if (a.healing) part(a.healing);
    const roll = (a.roll as Raw | undefined)?.formula;
    if (roll) out.push(String(roll));
  }
  const dmg = ((d.system as Raw | undefined)?.damage ?? {}) as Raw;
  part(dmg.base);
  part(dmg.versatile);
  for (const e of effectsOf(d)) {
    // The dice an enchantment sets on a weapon one field at a time.
    const set: Record<string, Raw> = {};
    for (const c of (((e.system as Raw | undefined)?.changes ?? e.changes) as
      Raw[] | undefined) ?? []) {
      const key = String(c.key ?? '');
      // The text an enchantment gives the item rolls nothing.
      if (key === 'system.description.value') continue;
      const [, dice, field] =
        /^(.*\bdamage\.\w+)\.(number|denomination)$/.exec(key) ?? [];
      if (dice) (set[dice] ??= {})[field] = c.value;
      // Damage it adds to an attack is a whole part, as JSON.
      if (/\bdamage\.parts$/.test(key)) part(damagePartOf(c.value));
      out.push(String(c.value ?? ''), key);
    }
    Object.values(set).forEach(part);
  }
  return out;
}

/** The damage part a change's value holds, as an object or as JSON. */
function damagePartOf(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** Damage the text deals that nothing in the document rolls, in words. */
function unreadDamage(d: Raw, text: string): string | undefined {
  // Damage already part of another attack, or a summoned creature's.
  if (/\bincluded in (?:the|its|that) attacks?\b/i.test(text)) return;
  const acts = activitiesOf(d);
  if (acts.some((a) => a.type === 'summon' || a.type === 'transform')) return;
  // Damage to click in an activity's chat line ("[[/damage 1d12 type=psychic]]
  // to self") is rolled; a line that only names it is not.
  const rolled = rolledFormulas(d);
  for (const a of acts)
    for (const m of String(
      (a.description as Raw | undefined)?.chatFlavor ?? '',
    ).matchAll(/\[\[\/damage ([^\]]+)\]\]/g))
      rolled.push(m[1]);
  const has = (s: string) =>
    rolled.some((f) =>
      new RegExp(String.raw`(?:^|[^\d])${s}(?![\d])`, 'i').test(f),
    );
  // Not what higher levels add ("increases by 1d8 for each slot level
  // above 4th", "when you reach 5th level (2d8)").
  const said = sentencesOf(text)
    .filter((s) => !HIGHER.test(s))
    .join(' ');
  for (const [kind, rx] of TEXT_DAMAGE)
    for (const m of said.matchAll(rx)) {
      if (kind === 'dice' && !has(m[1])) return m[0];
      if (kind === 'flat' && !has(m[1])) return m[0];
      if (
        kind === 'mod' &&
        !rolled.some((f) => /@(?:abilities|mod)\b|\bdamage\b/i.test(f))
      )
        return m[0];
    }
  return undefined;
}

/** A save the text forces on someone ("must succeed on", "must first
 * succeed on", "DC 15", "a Dexterity Saving Throw:", "if it fails a
 * Dexterity saving throw", "that succeeds on a Constitution saving throw",
 * "the saving throw DC", "the DC equals"). A save named without its
 * ability ("succeeds on a saving throw against your spell") is someone
 * else's. */
const FORCES_SAVE =
  /\b(?:succeeds?|fails?)\s+(?:on\s+)?an?\s+(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\s+sav(?:e|ing throw)\b(?!\s+against\b)|\bsaving throw DC\b|\bthe DC equals\b|\b(?:must|to)\s+(?:first\s+|then\s+|also\s+|instead\s+)?(?:make|succeed on|attempt|roll|repeat)\b[^.]*\bsav(?:e|ing throw)|\bmakes?\s+an?\s+(?:[\w,]+\s+){0,5}?sav(?:e|ing throw)\b|\bDC\s*\d+|\bsave DC\b|\bforc(?:e|es|ing)\s+(?:\w+\s+){0,4}?to make\b|\bon a (?:failed|successful)\s+(?:\w+\s+)?(?:save|saving throw|one)\b|\bfailed (?:save|saving throw)\b|\b(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw:/i;

/** "per level of spell slot used", "for each frost token you hold": dice
 * the text gives by a level (not "for each slot level above 1st", the
 * higher-level scaling). */
const perLevel = (dice: string) =>
  new RegExp(
    String.raw`\b${dice}\b[^.]{0,80}?\b(?:per|for each|for every)\s+(?:[\w-]+\s+){0,4}?levels?\b(?!\s+above)`,
    'i',
  );

/** Activities that do something other than the text says, in words. */
function mismatches(d: Raw, text: string): string[] {
  const out: string[] = [];
  const acts = activitiesOf(d);
  // A save the text speaks of only as someone else's ("when a target
  // succeeds on a saving throw against a spell you cast").
  if (
    acts.some((a) => a.type === 'save') &&
    /\bsav(?:e|es|ing throws?)\b/i.test(text) &&
    !FORCES_SAVE.test(text)
  )
    out.push('a save activity, while its text forces no saving throw');
  for (const a of acts) {
    if (a.type === 'heal') {
      const h = (a.healing ?? {}) as Raw;
      const dice =
        h.number && h.denomination ? `${h.number}d${h.denomination}` : '';
      const said = dice
        ? sentencesOf(text).filter((s) =>
            new RegExp(String.raw`\b${dice}\b`).test(s),
          )
        : [];
      if (
        said.length &&
        !said.some((s) => /\bhit points?\b|\bhp\b|\bheal/i.test(s))
      )
        out.push(
          `heals ${dice}, which its text gives back as something other than hit points`,
        );
    }
    const consumption = (a.consumption ?? {}) as Raw;
    if ((consumption.scaling as Raw | undefined)?.allowed) continue;
    for (const p of ((a.damage as Raw | undefined)?.parts as Raw[]) ?? []) {
      const sc = (p.scaling ?? {}) as Raw;
      if (sc.mode || sc.formula || /@/.test(String(p.bonus ?? ''))) continue;
      if (!p.number || !p.denomination) continue;
      const dice = `${p.number}d${p.denomination}`;
      if (perLevel(dice).test(text))
        out.push(`rolls ${dice} once, while its text gives it per level`);
    }
  }
  return [...new Set(out)];
}

const PROFICIENCY =
  /\b(?:gain|gains|have|has) proficiency (?:in|with)\b|\byou(?:'re| are) proficient (?:in|with)\b|\btraining with\b/i;
const DEFENSE =
  /\byou\b[^.]*\b(?:resistance|immunity|vulnerability|resistant|immune|vulnerable) to\b/i;
const NAMES_DEFENSE =
  /\b(?:resistance|immunity|vulnerability|resistant|immune|vulnerable) to\b/i;
const LANGUAGE =
  /\byou can (?:speak|read)\b[^.]*\blanguages?\b|\byou can speak, read, and write\b|\blearn (?:one|two|three|four|five|six|seven|eight|nine|ten|\d+) (?:additional |extra |other )?languages?\b/i;
/** What each kind of defense needs: "resistance to" a `dr`, "immune to …
 * damage" a `di`, "immune to" a condition or disease a `ci`, "vulnerable"
 * a `dv`. */
const DEFENSE_KINDS: [key: string, rx: RegExp][] = [
  ['dr', /\b(?:resistance|resistant) to\b/i],
  // Not "immunity to the charmed condition and resistance to psychic damage".
  [
    'di',
    /\b(?:immunity|immune) to\b(?:(?!\b(?:resistan[ct]|vulnerab))[^.])*?\bdamage\b/i,
  ],
  [
    'ci',
    new RegExp(
      String.raw`\b(?:immunity|immune) to (?:being |the )?(?:${CONDITIONS}|diseases?|exhaustion)\b`,
      'i',
    ),
  ],
  ['dv', /\b(?:vulnerability|vulnerable) to\b/i],
];
/**
 * A defense the text names and doesn't give:
 *   - what an attack gets past: "magical for the purpose of overcoming
 *     resistance and immunity to nonmagical attacks", "ignores resistance to";
 *   - someone else's: "even if the target is immune to the poisoned condition";
 *   - to the thing's own effect: "you are immune to this effect for 24 hours".
 * Immunity to a named spell, or to magic of a kind, is one: dnd5e has a line of
 * its own words for it.
 */
const NO_DEFENSE = [
  /\b(?:overcom\w+|ignor(?:e|es|ing)|bypass\w*)\s+(?:resistances?|immunit(?:y|ies))\b[^.,;]*/gi,
  /\b(?:if|unless|provided|whether|that)\s+(?:(?!you\b)\w+\s+){0,3}?(?:is|are|isn['’]t|aren['’]t)\s+(?:(?:not|also|either|already|resistant|or)\s+){0,3}(?:immune|resistant|vulnerable)\s+to\b/gi,
  /\b(?:immune|immunity)\s+to\s+(?:this|that|its|(?:the|this)(?:\s+spell['’]s)?)\s+effects?\b(?!\s+(?:of|that)\b)/gi,
];
/** A thing that can be attacked ("leaves it vulnerable to attack") has no
 * vulnerability. */
const ATTACKABLE = /\bvulnerable\s+to\s+attacks?\b/gi;
const SENSE =
  /\byou (?:have|gain)\b[^.]*\b(?:blindsight|darkvision|tremorsense|truesight)\b/i;
/** A sense that isn't one the text gives its bearer: a spell sensor's ("you have
 * Truesight … centered on the spell's sensor"), or one the bearer already
 * has ("any special senses you have, except for tremorsense"). */
const OTHERS_SENSE =
  /\byou have\b[^.]*\bcentered on the spell's sensor\b|\bsenses you have\b[^.]*/gi;
/** Whether the text gives its bearer a sense. */
const givesSense = (text: string): boolean =>
  SENSE.test(text.replace(OTHERS_SENSE, ''));
const CRITICAL =
  /\b(?:score|scores|scoring) a critical hit on a (?:roll of )?(?:1[5-9])\b|\bcritical hit range\b/i;
const ROLL_BONUS =
  /\badds? (?:your|its) \w+ modifier to (?:the |its |your )?(?:damage|attack)(?: rolls?)?\b/i;
const CASTS_SPELL =
  /\byou (?:can|may) (?:also )?cast (?!spells?\b|it\b|them\b|this\b|that\b|these\b|those\b|a\b|an\b|any\b|one\b|your\b|the spell\b|the chosen\b|each\b|cantrips?\b)[a-z][^.]*?\b(?:at[- ]will|once|twice|without (?:expending|using)|\w+ times)\b|\byou learn the (?:spell|cantrip) [a-z]|\byou (?:learn|know) the [a-z][\w' ]{2,40} (?:spell|cantrip)\b/i;

const OPTIONS =
  /\bchoose (?:one|two|three|four|five|\d+|a|an) (?:of|from) the following\b|\bgains? (?:one|two|three|\d+) of the following\b|\b(?:one|two|three) of the following (?:benefits|options|features|traits)\b/i;

// --- Reading a document ----------------------------------------------------

const objects = (v: unknown): Raw[] =>
  Object.values(v && typeof v === 'object' ? (v as Raw) : {}).filter(
    (x): x is Raw => !!x && typeof x === 'object',
  );

const activitiesOf = (d: Raw): Raw[] =>
  objects((d.system as Raw | undefined)?.activities);

const advancementOf = (d: Raw): Raw[] =>
  objects((d.system as Raw | undefined)?.advancement);

const effectsOf = (d: Raw): Raw[] =>
  (Array.isArray(d.effects) ? d.effects : []).filter(
    (x): x is Raw => !!x && typeof x === 'object',
  );

/** An activity that does something: any but a utility, or a utility that rolls. */
const isReal = (a: Raw): boolean =>
  a.type !== 'utility' ||
  !!String(((a.roll as Raw | undefined)?.formula as string) ?? '').trim();

const grantsItems = (d: Raw): boolean =>
  advancementOf(d).some(
    (a) => a.type === 'ItemGrant' || a.type === 'ItemChoice',
  );

/** The trait keys a document's Trait advancement grants or offers. */
function traitKeys(d: Raw | undefined): string[] {
  if (!d) return [];
  return advancementOf(d)
    .filter((a) => a.type === 'Trait')
    .flatMap((a) => {
      const c = (a.configuration ?? {}) as Raw;
      const mode = String(c.mode ?? 'default');
      const keys = [
        ...((c.grants as string[] | undefined) ?? []),
        ...((c.choices as Raw[] | undefined) ?? []).flatMap(
          (x) => (x.pool as string[] | undefined) ?? [],
        ),
      ];
      return mode === 'default' ? keys : [...keys, `mode:${mode}`];
    });
}

/** Change keys of a document's effects. */
const changeKeys = (d: Raw): string[] =>
  effectsOf(d).flatMap((e) =>
    (
      (((e.system as Raw | undefined)?.changes ?? e.changes) as
        Raw[] | undefined) ?? []
    ).map((c) => String(c.key ?? '')),
  );

const statusesOf = (d: Raw): Set<string> =>
  new Set(
    effectsOf(d).flatMap((e) =>
      Array.isArray(e.statuses) ? e.statuses.map(String) : [],
    ),
  );

/** Item types that hold no activities of their own to judge. */
const HOLDERS = new Set(['class', 'subclass', 'race', 'background']);
const NO_ACTIVITIES = new Set(['loot', 'container']);

/** Whether an activity spends (or gives back) the uses of its own item. */
const spendsItemUses = (a: Raw): boolean =>
  (
    ((a.consumption as Raw | undefined)?.targets as Raw[] | undefined) ?? []
  ).some((t) => t.type === 'itemUses' && !t.target);

/** Whether an activity gives its item uses back. */
const givesItemUses = (a: Raw): boolean =>
  (
    ((a.consumption as Raw | undefined)?.targets as Raw[] | undefined) ?? []
  ).some(
    (t) => t.type === 'itemUses' && !t.target && /^\s*-/.test(String(t.value)),
  );

/** The item types a weapon, wand or cloak is, which outlast their uses. */
const LASTING = new Set(['weapon', 'equipment', 'tool']);
/** "regains all its charges when …", "the charges are restored by …": its
 * own, not hit points for each charge. */
const COMES_BACK =
  /(?<!(?:n['’]?t|\bcannot|\bnot|\bnever) )\b(?:regains?|recovers?|replenish\w*|restores?|recharges?|refills?)\b (?:(?!hit points?\b)[^.;])*?\b(?:charges?|uses?)\b|\b(?:charges?|uses?)\b[^.;]*\b(?:are|is) (?:replenished|restored|regained|recharged|refilled)\b/i;

/** "it gains 1 charge", whenever something happens. */
const ADDS =
  /\bgains? (?:an?|one|two|three|\d+)(?: additional)? charges?\b(?![^.]*\b(?:dawn|dusk|start of each of your turns)\b)/i;

/** What its charges go on. */
const SPENT_ON =
  /\b(?:expend(?:s|ing)?|spend(?:s|ing)?|us(?:e|ing)|costs?|consum(?:es?|ing))\b[^.;]*\bcharges?\b/i;
/** What says it was used up: "can't be used again until the next dawn". */
const USED_UP =
  /(?:n['’]t|not)\b[^.;]*\bagain\b|\b(?:once|twice|times) (?:per|each|every|a) (?:\w+ )?(?:day|dawn|dusk|week|month|year|rest)\b/i;
/** A lamp's one use is the oil in it, which burning takes. */
const BURNS_OIL = /\bpints? of oil\b/i;

/** One item's gaps (a document, or an item on a creature). `standing`: the id
 * of an effect holding only what the text says its bearer simply has, which
 * does nothing else the text asks for. `left`: its properties left whole are
 * gaps already. `waits`: a note says why its uses don't come back. */
function itemGaps(
  d: Raw,
  opts: {
    species?: Raw;
    prefix?: string;
    self?: string;
    notedDamage?: boolean;
    standing?: string;
    left?: boolean;
    waits?: boolean;
    /** A note says what its text spends its uses on. */
    idle?: boolean;
    /** A spell it casts isn't in the world. */
    unlinked?: boolean;
  } = {},
): ExportGap[] {
  const out: ExportGap[] = [];
  const type = String(d.type ?? '');
  const system = (d.system ?? {}) as Raw;
  const text = descriptionText((system.description as Raw | undefined)?.value);
  if (!text) return out;
  const pre = opts.prefix ?? '';
  const acts = activitiesOf(d);
  // A light or a bonus to attacks does none of what the text asks for.
  const effects = effectsOf(d).filter(
    (e) => !isAsideEffect(e) && (!opts.standing || e._id !== opts.standing),
  );
  const add = (kind: GapKind, what: string, rx?: RegExp, quote?: string) =>
    out.push({
      kind,
      text: `${pre}${what}`,
      ...((quote ?? (rx && quoteFor(text, rx)))
        ? { quote: quote ?? quoteFor(text, rx!) }
        : {}),
    });
  // A creature's own saves ("the barghest must succeed on a DC 15
  // Constitution saving throw or be banished") are nothing it does.
  // The bearer's own saves ("Advantage on saving throws against extreme
  // cold", "a +1 bonus to saving throws", "when you fail a Dexterity
  // saving throw") are no save it forces either.
  // Nor is a DC an ability check sets, or a spell save DC where nothing is
  // cast.
  let rolledText = text.replace(NOT_ROLLED, '');
  if (acts.length) rolledText = rolledText.replace(STOCK_ROLL, '');
  let forced = (opts.self ? othersSaves(text, opts.self) : text)
    .replace(OWN_SAVES, '')
    .replace(YOUR_SAVES, '')
    .replace(REACTED_SAVES, '')
    .replace(CHECK_DC, '')
    .replace(HELD_SPELL_SAVE, '');
  if (opts.self || !CASTS.test(text))
    forced = forced.replace(SPELL_SAVE_DC, '');
  // Features keep the plainer check until their own turn.
  const isItem = !pre && type !== 'feat' && type !== 'spell';
  const limits = isItem ? ITEM_LIMITED : LIMITED;
  let unlimited = text.replace(NOT_LIMITED, '');
  if (isItem) unlimited = unlimited.replace(ITEM_NOT_LIMITED, '');
  // "You can use an action to enter it". One that casts a spell the world
  // lacks is a gap for that already.
  const starts =
    isItem && !opts.unlinked && !NO_ACTIVITIES.has(type) && startsUse(text);
  const found = MECHANICS.filter(
    ([w, rx]) =>
      (w === 'an action' && starts) ||
      rx.test(
        w === 'a save'
          ? forced
          : w === 'healing'
            ? text.replace(NO_HEALING, '').replace(PASSIVE_HEALING, '')
            : w === 'a limited use'
              ? unlimited
              : w === 'a roll'
                ? rolledText
                : w === 'an attack'
                  ? text.replace(WEAPONS_ATTACK, '')
                  : text,
      ),
  );
  // An item whose text has nothing but a check to make still wants that check.
  if (
    !found.length &&
    !pre &&
    type !== 'feat' &&
    type !== 'spell' &&
    MAKES_CHECK.test(text)
  )
    found.push(['a check', MAKES_CHECK]);
  const mechanics = found.map(([w]) => w);
  const words = (list: string[]) =>
    list.length > 1
      ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`
      : list[0];

  if (NO_ACTIVITIES.has(type)) {
    if (mechanics.length)
      add(
        'category',
        `a ${type} item, which dnd5e gives no activities, while its text has ${words(mechanics)}`,
        found[0][1],
      );
    return out;
  }
  if (HOLDERS.has(type)) {
    if (type === 'race' || type === 'background')
      out.push(...proseAdvancement(d, text, pre, opts.species));
    return out;
  }

  const real = acts.some(isReal);
  // Using it is all an action or a limited use asks for, and a utility
  // with an activation does that (the uses are their own gap).
  const used =
    mechanics.every((m) => m === 'an action' || m === 'a limited use') &&
    !MORE_THAN_USE.test(text) &&
    acts.some((a) => !!(a.activation as Raw | undefined)?.type);
  const bare =
    !real &&
    // A limited bonus waiting to be turned on doesn't use the item.
    effects.every((e) => isLimitedEffect(e, d.name)) &&
    !grantsItems(d) &&
    mechanics.length > 0 &&
    !used;
  if (bare && !opts.left)
    add(
      'prose-activity',
      `${acts.length ? 'only a utility with no roll' : 'no activity'}, and no effect, while its text has ${words(mechanics)}`,
      found[0][1],
      quoteFor(text, found[0][1]) ?? sentencesOf(text).find(startsUse),
    );
  // Damage the text deals that nothing rolls (a bare document's is part of
  // its prose-activity gap).
  // One damage-unread gap is enough (the exporter's note may have it).
  const unread = bare || opts.notedDamage ? undefined : unreadDamage(d, text);
  if (unread)
    add(
      'damage-unread',
      `its text deals damage no activity rolls ("${unread}")`,
      undefined,
      quoteFor(text, new RegExp(unread.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
    );
  for (const m of mismatches(d, text)) add('activity-mismatch', m);
  // A spell's or item's defenses and senses (a creature's are the actor's).
  if (!pre && type !== 'feat') out.push(...proseEffects(d, text, pre));
  if (type !== 'spell' && acts.length && !grantsItems(d)) {
    const uses = (system.uses ?? {}) as Raw;
    const itemUses =
      !!String(uses.max ?? '').trim() ||
      // An enchantment gives the item it enchants its uses.
      changeKeys(d).includes('system.uses.max');
    const hasUses =
      itemUses ||
      acts.some(
        (a) =>
          !!String(((a.uses as Raw | undefined)?.max as string) ?? '').trim() ||
          (
            ((a.consumption as Raw | undefined)?.targets as
              unknown[] | undefined) ?? []
          ).length > 0,
      );
    const most = Math.max(...acts.map(itemUsesSpent));
    if (!itemUses && acts.some(spendsItemUses))
      add(
        'uses',
        'an activity spends its uses, and it has none',
        undefined,
        quoteFor(unlimited, limits),
      );
    else if (Number(uses.max) < most)
      add('uses', `an activity spends ${most} uses, and it holds ${uses.max}`);
    // A spell the world lacks takes its limit with it, and is a gap already.
    else if (!hasUses && !opts.unlinked && limits.test(unlimited))
      add(
        'uses',
        'activities with no uses, while its text limits them',
        undefined,
        quoteFor(unlimited, limits),
      );
  }
  // Uses an enchantment gives the item it enchants, which its own activities
  // spend.
  const given = effectsOf(d)
    .filter((e) => e.type === 'enchantment')
    .flatMap((e) => ((e.system as Raw | undefined)?.changes ?? []) as Raw[])
    .find((c) => c.key === 'system.uses.max')?.value;
  const spent = quoteFor(text, SPENT_ON) ?? quoteFor(text, USED_UP);
  if (
    given &&
    spent &&
    isItem &&
    !opts.left &&
    !opts.idle &&
    !opts.unlinked &&
    !acts.some(spendsItemUses) &&
    !out.some((g) => g.kind === 'prose-activity')
  )
    add(
      'uses',
      `the item it enchants gets ${Number(given) === 1 ? '1 use, and no activity spends it' : `${String(given)} uses, and no activity spends them`}`,
      undefined,
      spent,
    );
  const held = (system.uses ?? {}) as Raw;
  if (
    LASTING.has(type) &&
    !pre &&
    !opts.waits &&
    String(held.max ?? '').trim() &&
    !(held.recovery as unknown[] | undefined)?.length &&
    !acts.some(givesItemUses)
  ) {
    const quote = quoteFor(text, COMES_BACK);
    if (quote)
      add(
        'uses',
        'its uses never come back, while its text says they do',
        undefined,
        quote,
      );
  }
  if (
    LASTING.has(type) &&
    !pre &&
    String(held.max ?? '').trim() &&
    ADDS.test(text) &&
    !acts.some(givesItemUses)
  )
    add('uses', 'its text adds charges, and no activity does', ADDS);
  // Uses only a player can tick off by hand. What is left whole or has no
  // activity at all is a gap already, and once a turn needs no count.
  if (
    LASTING.has(type) &&
    !pre &&
    !opts.left &&
    !opts.idle &&
    String(held.max ?? '').trim() &&
    (held.recovery as Raw[] | undefined)?.[0]?.period !== 'turn' &&
    !acts.some(spendsItemUses) &&
    !BURNS_OIL.test(text) &&
    // An enchantment's are the item's it enchants.
    !effectsOf(d).some((e) => e.type === 'enchantment') &&
    !out.some((g) => g.kind === 'prose-activity')
  )
    add(
      'uses',
      `it holds ${held.max} ${Number(held.max) === 1 ? 'use' : 'uses'}, and no activity spends ${Number(held.max) === 1 ? 'it' : 'them'}`,
      undefined,
      quoteFor(text, SPENT_ON) ??
        quoteFor(text, USED_UP) ??
        quoteFor(text, /\b(?:charges?|uses?)\b/i),
    );
  if (
    type === 'equipment' &&
    !pre &&
    ['light', 'medium', 'heavy', 'shield'].includes(
      String((system.type as Raw | undefined)?.value),
    ) &&
    !Number((system.armor as Raw | undefined)?.value) &&
    !effectsOf(d).some((e) => e.type === 'enchantment')
  )
    add(
      'category',
      (system.type as Raw).value === 'shield'
        ? 'a shield with no armor value, so it adds nothing to AC'
        : 'armor with no armor value, so whoever wears it has an AC of 0',
    );
  if (
    type === 'weapon' &&
    !pre &&
    (system.type as Raw | undefined)?.value === ''
  )
    add(
      'category',
      'a weapon of no category (simple or martial), so nobody is proficient with it',
    );
  const have = statusesOf(d);
  let conditions = 0;
  for (const [c, s] of appliedConditions(text, opts.self))
    if (!have.has(c)) {
      add(
        'condition',
        `its text applies ${c} and no effect does`,
        undefined,
        s,
      );
      conditions++;
    }
  // How long a condition lasts is part of that condition's gap.
  const lasting = lastingText(text, acts);
  if (
    type !== 'spell' &&
    acts.length &&
    !grantsItems(d) &&
    !effects.length &&
    !conditions &&
    DURATION.test(lasting)
  )
    add(
      'duration',
      'activities and no effect, while its text says how long something lasts',
      undefined,
      quoteFor(lasting, DURATION),
    );
  // dnd5e never ends an effect that has no time of its own when the button
  // that applies it is instant: a potion's resistance would be for good.
  const endless =
    type === 'consumable' &&
    effects.find((e) => neverEnds(e, acts)) &&
    quoteFor(text, STATES_END);
  if (endless)
    add(
      'duration',
      'what using it gives never ends: its effect and the button that applies it have no duration',
      undefined,
      endless,
    );
  // A creature's traits and actions take no advancement.
  if (type === 'feat' && !opts.prefix)
    out.push(...proseAdvancement(d, text, pre, opts.species));
  return out;
}

/** Whether a species document holds senses of its own. */
const hasSenses = (d: Raw | undefined): boolean =>
  Object.values(
    (((d?.system as Raw | undefined)?.senses as Raw | undefined)?.ranges ??
      {}) as Raw,
  ).some((v) => v != null && v !== '' && v !== 0);

/**
 * The first defense a text grants ("you have resistance to necrotic
 * damage", "you are immune to diseases") that neither a trait key nor an
 * effect holds, as the regex that finds it; each kind checked on its own.
 */
function missingDefense(
  text: string,
  keys: string[],
  changes: string[],
): RegExp | undefined {
  const own = sentencesOf(text)
    .filter((s) => DEFENSE.test(s))
    .map((s) =>
      NO_DEFENSE.reduce((t, rx) => t.replace(rx, ''), s).replace(
        ATTACKABLE,
        '',
      ),
    )
    .filter((s) => NAMES_DEFENSE.test(s))
    .join(' ');
  if (!own) return undefined;
  for (const [key, rx] of DEFENSE_KINDS) {
    if (!rx.test(own)) continue;
    const held =
      keys.some((k) => k.startsWith(`${key}:`)) ||
      changes.some((k) => k.startsWith(`system.traits.${key}`));
    if (!held) return rx;
  }
  // Wording the kinds don't name ("immunity to poison"): any defense will do.
  if (
    !DEFENSE_KINDS.some(([, rx]) => rx.test(own)) &&
    !keys.some((k) => /^(?:dr|di|dv|ci):/.test(k)) &&
    !changes.some((k) => /^system\.traits\.(?:dr|di|dv|ci)\b/.test(k))
  )
    return DEFENSE;
  return undefined;
}

/** A spell's or item's text granting a defense or sense that no effect
 * holds. */
function proseEffects(d: Raw, text: string, pre: string): ExportGap[] {
  const out: ExportGap[] = [];
  const changes = changeKeys(d);
  const add = (what: string, rx: RegExp) => {
    const quote = quoteFor(text, rx);
    out.push({
      kind: 'advancement-prose',
      text: `${pre}${what}`,
      ...(quote ? { quote } : {}),
    });
  };
  const defense = missingDefense(text, [], changes);
  if (defense)
    add('its text grants a resistance or immunity no effect holds', defense);
  if (givesSense(text) && !changes.some((k) => /\.senses\./.test(k)))
    add('its text grants a sense no effect holds', SENSE);
  return out;
}

/** Proficiencies, defenses, senses, languages, bonuses, spells and named
 * options the text grants that no advancement, effect or activity holds. */
function proseAdvancement(
  d: Raw,
  text: string,
  pre: string,
  species?: Raw,
): ExportGap[] {
  const out: ExportGap[] = [];
  const keys = [...traitKeys(d), ...traitKeys(species)];
  const changes = [...changeKeys(d), ...(species ? changeKeys(species) : [])];
  const has = (rx: RegExp) => keys.some((k) => rx.test(k));
  const add = (what: string, rx: RegExp) => {
    const quote = quoteFor(text, rx);
    out.push({
      kind: 'advancement-prose',
      text: `${pre}${what}`,
      ...(quote ? { quote } : {}),
    });
  };
  if (
    PROFICIENCY.test(text) &&
    !has(/^(?:skills|tool|weapon|armor|saves):|^mode:/)
  )
    add('its text grants a proficiency no advancement holds', PROFICIENCY);
  const defense = missingDefense(text, keys, changes);
  if (defense)
    add(
      'its text grants a resistance or immunity no advancement or effect holds',
      defense,
    );
  if (LANGUAGE.test(text) && !has(/^languages:/))
    add('its text grants a language no advancement holds', LANGUAGE);
  if (
    givesSense(text) &&
    !changes.some((k) => /\.senses\./.test(k)) &&
    !hasSenses(d) &&
    !hasSenses(species)
  )
    add('its text grants a sense no effect holds', SENSE);
  if (CRITICAL.test(text) && !changes.some((k) => /critical/i.test(k)))
    add('its text widens the critical hit range and no effect does', CRITICAL);
  if (
    ROLL_BONUS.test(text) &&
    !changes.some((k) => /\.bonuses\.|\.rolls\.(?:attack|damage)\b/.test(k)) &&
    !activitiesOf(d).some((a) =>
      /@(?:abilities|mod)\b/.test(JSON.stringify(a.damage ?? '')),
    )
  )
    add('its text adds a bonus to rolls no effect holds', ROLL_BONUS);
  if (
    CASTS_SPELL.test(text) &&
    !activitiesOf(d).some((a) => a.type === 'cast') &&
    !grantsItems(d)
  )
    add(
      'its text grants a spell no advancement grants and no activity casts',
      CASTS_SPELL,
    );
  if (
    OPTIONS.test(text) &&
    !advancementOf(d).some((a) => a.type === 'ItemChoice')
  )
    add('its text offers named options no choice holds', OPTIONS);
  return out;
}

// --- Notes -------------------------------------------------------------------

/** A property of an item's text left whole (`item-text.ts` `unreadNotes`). */
const LEFT_WHOLE = /^left to the model, for ([^:]+) code can't place: "(.*)"$/s;

/** The exporter's notes by kind, first match wins. */
const NOTE_KINDS: [GapKind, RegExp][] = [
  ['prose-activity', LEFT_WHOLE],
  ['scaling', /higher-level text changes something other than its dice/],
  [
    'damage-unread',
    /rolls more damage than its first damage sentence|^no damage roll$|its damage on a hit isn't read/,
  ],
  [
    'hp-formula',
    /^Hit Points: .*(?:\blevel\b|\btimes\b|×|\bper\b|\bfor each\b)/i,
  ],
  ['category', /^side data: activities on a (?:loot|container) item/],
  [
    'activity-config',
    /activity made from the old action type .*only in its text/,
  ],
  ['side-data', /^(?:[^:]{1,80}: )?side data\b/],
  [
    'world',
    /isn't in the world's compendia|world\.unlinked|point at no compendium|wasn't told its id|compendium isn't known|isn't in this export or the world's compendia|which this export doesn't write/,
  ],
  [
    'dnd5e-limit',
    /dnd5e (?:has no|can't|doesn't|narrows|gives|takes)|has no dnd5e|isn't a restriction dnd5e has|isn't listed|the largest is used|type is a choice|aren't carried over|isn't carried over|not exported yet/,
  ],
];

/** A note's gap kind. */
export function noteKind(note: string): GapKind {
  return NOTE_KINDS.find(([, rx]) => rx.test(note))?.[0] ?? 'exporter';
}

/** A summon spell's "use the higher level wherever the spell's level appears in the stat block". */
const SUMMON_LEVEL =
  /\bspell(?:'s|’s| slot's| slot’s) level\b[^.]*\bstat block\b/i;

/**
 * A summon spell whose higher-level text only raises the spell's level in the stat block, and whose summon
 * activity already adds it (bonuses that go by `@item.level`, as dnd5e's own and the site's side data write them):
 * its higher-level text is done, so the exporter's note isn't the model's work.
 */
function summonsByLevel(d: Raw): boolean {
  const system = d.system as Raw | undefined;
  const text = descriptionText((system?.description as Raw | undefined)?.value);
  return (
    SUMMON_LEVEL.test(text) &&
    activitiesOf(d).some(
      (a) =>
        a.type === 'summon' &&
        Object.values((a.bonuses as Raw | undefined) ?? {}).some((v) =>
          /@item\.level\b/.test(String(v)),
        ),
    )
  );
}

/**
 * Whether a weapon with no damage roll of its own needs none: an activity of
 * its rolls damage (its side data's), or it has the Special property and its
 * record gives no damage, so its text says what a hit does instead (a net).
 * What that text does say about damage is still looked for.
 */
function needsNoDamageRoll(d: Raw, record?: Raw): boolean {
  const properties = (d.system as Raw | undefined)?.properties;
  return (
    (Array.isArray(properties) &&
      properties.includes('spc') &&
      record?.dmg1 == null) ||
    activitiesOf(d).some(
      (a) => ((a.damage as Raw | undefined)?.parts as unknown[])?.length > 0,
    )
  );
}

/** What an item's text may say its bearer simply has. */
const STANDING_KEY =
  /\.senses\.|\.traits\.|\.roll\.mode$|\.movement\.|\.hp\.bonuses\.|\.ac\.bonus$|\.save(?:\.roll)?\.bonus$|\.(?:check|skills\.\w+)\.roll\.bonus$|\.abilities\.\w+\.value$/;

/**
 * The id of an item's effect when it holds only what its bearer simply has,
 * read from the text ("While wearing this ring, you have darkvision …").
 */
function standingEffect(d: Raw, fromText?: TextReading[]): string | undefined {
  // One with a field is the record's own effect, and only its duration read.
  const id = fromText?.find((t) => t.what === 'effect' && !t.field)?.effect;
  const own = effectsOf(d).filter((e) => id && e._id === id);
  return own.length &&
    changeKeys({ effects: own }).every((k) => STANDING_KEY.test(k))
    ? id
    : undefined;
}

/**
 * A document's gaps: its notes, each as a gap of its kind, then what its
 * text says that it doesn't do (for an actor, each of its items).
 * `species`: a species trait's species, whose advancement counts as the
 * trait's.
 */
export function documentGaps(
  doc: {
    data: Raw;
    notes: string[];
    origin?: { record: Raw };
    fromText?: TextReading[];
  },
  opts: { species?: Raw } = {},
): ExportGap[] {
  const d = doc.data;
  const record = doc.origin?.record;
  const out: ExportGap[] = doc.notes
    .map((n) => {
      const left = LEFT_WHOLE.exec(n);
      return left
        ? {
            kind: 'prose-activity' as const,
            text: `left whole, for ${left[1]} code can't place`,
            quote: left[2],
          }
        : { kind: noteKind(n), text: n };
    })
    .filter((g) => !(g.kind === 'scaling' && summonsByLevel(d)))
    .filter(
      (g) => !(g.text === 'no damage roll' && needsNoDamageRoll(d, record)),
    );
  // Damage the exporter already noted it didn't read needs no second gap.
  const noted = out
    .filter((g) => g.kind === 'damage-unread')
    .map((g) => g.text);
  if (Array.isArray(d.items) && (d.type === 'npc' || d.type === 'character'))
    for (const item of d.items as Raw[]) {
      const prefix = `${String(item.name)}: `;
      out.push(
        ...itemGaps(item, {
          prefix,
          self: String(d.name ?? ''),
          notedDamage: noted.some((t) => t.startsWith(prefix)),
        }),
      );
    }
  else if (d.system && typeof d.type === 'string')
    out.push(
      ...itemGaps(d, {
        ...opts,
        notedDamage: noted.length > 0,
        standing: standingEffect(d, doc.fromText),
        left: doc.notes.some((n) => LEFT_WHOLE.test(n)),
        waits: doc.notes.some((n) => /doesn't come back by itself$/.test(n)),
        idle: doc.notes.some((n) => /^no button spends its uses/.test(n)),
        unlinked: doc.notes.some((n) =>
          /isn't in the world's compendia$/.test(n),
        ),
      }),
    );
  return out;
}

/**
 * Every document of an export given its record key (from its origin) and
 * its gaps. Runs last, after side data, so gaps describe what the world
 * receives.
 */
export function addRecordsAndGaps(packs: ExportedPack[]): void {
  // A species trait's species, by the species' name and source.
  const key = (name: unknown, source: unknown) =>
    `${String(name ?? '').toLowerCase()}|${String(source ?? '').toLowerCase()}`;
  const species = new Map<string, Raw>();
  for (const pack of packs)
    for (const doc of pack.documents)
      if (doc.origin?.prop === 'race')
        species.set(
          key(doc.origin.record.name, doc.origin.record.source),
          doc.data,
        );
  for (const pack of packs)
    for (const doc of pack.documents) {
      const o = doc.origin;
      // A writer may have set it (a roll table inside a record).
      if (o) doc.record ??= recordKey(o);
      const r = o?.record;
      doc.gaps = documentGaps(doc, {
        species:
          o?.prop === 'raceFeature'
            ? species.get(key(r?.raceName, r?.raceSource))
            : undefined,
      });
    }
}
