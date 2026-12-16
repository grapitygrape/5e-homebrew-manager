// Generated copy, edits will be replaced.
/**
 * src/foundry/read/feature-text.ts — what a character feature does, read
 * from its text.
 *
 * INTENT
 *   A feat, a species trait, an invocation or a background feature says in
 *   words what a character sheet needs as data: how it's used ("As a Bonus
 *   Action"), how often ("a number of times equal to your Proficiency
 *   Bonus … when you finish a Long Rest"), what it rolls (a Dexterity save
 *   against 8 + Constitution + Proficiency Bonus, 1d10 fire damage, Hit
 *   Points regained) and what it changes while you have it ("You have
 *   Darkvision with a range of 120 feet", "+2 bonus to attack rolls you
 *   make with Ranged weapons"). `readFeatureText` reads those from the
 *   site's wording, both rules versions, so a writer never parses prose.
 *
 * WHAT IT READS
 *   - Activation: a reaction, a bonus action, or an action (the Magic
 *     action, an Attack action's attack), with the "When …" condition
 *     ("When you reach character level 5" is when it starts, not one).
 *   - Uses: "Once you use this …", "twice", "a number of times equal to
 *     your Proficiency Bonus" or "your Charisma modifier (minimum of
 *     once)", "You can't do so again until …", and the rest that restores
 *     them (short, long, Initiative); a cast "using a warlock spell slot"
 *     takes a slot too.
 *   - A save: its abilities, the DC ("8 plus your Constitution modifier and
 *     Proficiency Bonus" is Constitution; a printed DC is a number), its
 *     damage and what a success does; its area ("15-foot Cone", or
 *     "either a 15-foot Cone or a 30-foot Line" to choose) and range.
 *   - Damage (no save), healing, "drop to 1 Hit Point instead", temporary
 *     Hit Points equal to your Proficiency Bonus.
 *   - Lasting changes: senses with a range, resistances you simply have,
 *     a Hit Point maximum that grows with your level, a bonus to attack
 *     rolls with ranged or melee weapons or to Armor Class, Advantage on
 *     named saving throws or on keeping Concentration, a swim or climb
 *     speed equal to your Speed, and the rules dnd5e keeps as character
 *     flags (a halfling's luck, Powerful Build, Alert's initiative). A
 *     sentence about a limited time ("For that duration") changes nothing
 *     lasting.
 *   - The character level it starts at ("Starting at character level 5").
 *
 * REUSE NOTES
 *   - Pure, format-agnostic: `changes` use plain keys (`senses.darkvision`,
 *     `resist`, `hp.perLevel`, …) a writer maps to its own.
 */
import { damageRolls, healingRoll, parseDice, type Roll } from './dice.ts';
import type { Ability } from './spell.ts';
import { sentences, strings, untag } from './text.ts';

export interface FeatureUses {
  /** "1", "2", "@prof", "max(1, @abilities.cha.mod)". */
  max: string;
  /** "lr" (also "once per day"), "sr", and "initiative" when rolling it
   * restores them too. */
  recovery: ('lr' | 'sr' | 'initiative')[];
  /** The uses are for casting a spell ("cast it once without a spell slot"). */
  casting: boolean;
  /** Each cast also takes a spell slot ("once using a warlock spell slot"). */
  slot?: boolean;
}

export interface FeatureSaveText {
  abilities: Ability[];
  /** The ability the DC is figured from ("con"), or a printed number. */
  dc: { ability: Ability } | { value: number } | null;
  damage: Roll[];
  onSave: 'half' | 'none';
}

export type FeatureChange =
  | { kind: 'sense'; sense: string; range: number }
  | { kind: 'resist'; types: string[] }
  | { kind: 'hpPerLevel'; amount: number }
  | { kind: 'attackBonus'; weapons: 'ranged' | 'melee'; amount: number }
  | { kind: 'acBonus'; amount: number }
  | { kind: 'saveAdvantage'; abilities: Ability[] }
  | { kind: 'concentrationAdvantage' }
  | { kind: 'speedEqual'; mode: 'swim' | 'climb' | 'fly' }
  /** A size it changes you to ("large"). */
  | { kind: 'size'; size: string }
  /** Feet added to every speed. */
  | { kind: 'speedBonus'; feet: number }
  | { kind: 'checkAdvantage'; abilities: Ability[] }
  /** A speed of so many feet (a lineage's faster walk). */
  | {
      kind: 'speed';
      mode: 'walk' | 'swim' | 'climb' | 'fly' | 'burrow';
      feet: number;
    }
  /** One of dnd5e's character flags, by the rule's wording. */
  | { kind: 'flag'; flag: string; value?: string };

/** Rules dnd5e keeps as a character flag, by the words that state them. */
const FLAGS: [RegExp, string, string?][] = [
  [/roll a 1 on (?:the d20|an attack roll)[^.]*reroll/i, 'halflingLucky'],
  [
    /critical hit with a melee weapon attack, you can roll one of the weapon's damage dice one additional time/i,
    'meleeCriticalDamageDice',
    '1',
  ],
  [
    /move through the space of any creature that is (?:of )?a size larger than/i,
    'halflingNimbleness',
  ],
  [
    /count as one size larger when determining your carrying capacity/i,
    'powerfulBuild',
  ],
  [
    /when you roll initiative, you can add your proficiency bonus/i,
    'initiativeAlert',
  ],
  [
    /add half your proficiency bonus[^.]*to any ability check/i,
    'jackOfAllTrades',
  ],
  [/treat a d20 roll of 9 or lower as a 10/i, 'reliableTalent'],
];

export interface FeatureTemplate {
  type: 'cone' | 'line' | 'radius' | 'cube' | 'cylinder';
  size: number;
  /** A line's width ("that is 5 feet wide", "a 10-foot-wide Line"). */
  width?: number;
  /** A cylinder's height ("10-foot-radius, 40-foot-high Cylinder"). */
  height?: number;
}

export interface FeatureTextReading {
  activation?: { type: 'action' | 'bonus' | 'reaction'; condition: string };
  uses?: FeatureUses;
  save?: FeatureSaveText;
  /** Damage it deals with no save. */
  damage: Roll[];
  /** Hit Points it restores: a roll, or a flat formula ("1", "@prof"). */
  healing?: { roll?: Roll; formula?: string; temp: boolean };
  range?: number;
  template?: FeatureTemplate;
  /** Shapes to choose from each time ("either a 15-foot Cone or a 30-foot
   * Line"), the first being `template`. */
  templateChoices?: FeatureTemplate[];
  changes: FeatureChange[];
  /** Changes that last only while it's in use ("for 10 minutes"): an
   * effect its activity applies. */
  active: FeatureChange[];
  /** The character level it starts at ("Starting at character level 5"). */
  level?: number;
}

const ABILITY: Record<string, Ability> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};
const ABILITY_RX = Object.keys(ABILITY).join('|');
const abilitiesIn = (s: string): Ability[] =>
  [...s.toLowerCase().matchAll(new RegExp(ABILITY_RX, 'g'))].map(
    (m) => ABILITY[m[0]],
  );

const DAMAGE_TYPE_RX =
  'acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder';

/** A "when" clause that only names the level a feature starts at. */
const LEVEL_TRIGGER =
  /^when(?:ever)? you reach (?:character level \d+|(?:character )?\d+(?:st|nd|rd|th) level|level \d+)\b/i;

function readActivation(text: string): FeatureTextReading['activation'] {
  const t = text.toLowerCase();
  const when = /\b(when(?:ever)? [^,.]{3,120}),/i.exec(text)?.[1]?.trim() ?? '';
  // "When you reach character level 5" says when a feature starts, not
  // what sets it off.
  const condition = LEVEL_TRIGGER.test(when) ? '' : when;
  if (
    /\b(as a reaction|use your reaction|take a reaction|you can use a reaction)\b/.test(
      t,
    )
  )
    return { type: 'reaction', condition };
  if (
    /\bas a bonus action\b|\buse a bonus action\b|\btake a bonus action\b/.test(
      t,
    )
  )
    return { type: 'bonus', condition };
  if (
    /\b(take the magic action|as a magic action|as an action|use your action|use an action)\b/.test(
      t,
    ) ||
    /replace one of your attacks/.test(t)
  )
    return { type: 'action', condition };
  return undefined;
}

function readUses(text: string): FeatureUses | undefined {
  const t = text.toLowerCase();
  const recovery: FeatureUses['recovery'] = [];
  // The rest that brings every use back: "can't … again until you finish
  // a Long Rest" or "regain all … when you finish", before a rest that
  // only gives one back ("regain one expended use when you finish a Short
  // Rest"), which a writer reads on its own.
  const REST = '(short (?:rest )?or long rest|long rest|short rest)';
  const rests = sentences(t).flatMap((sen) => {
    let from = 0;
    return [
      ...sen.matchAll(
        new RegExp(`(until|when) you (?:[^.]*?)finish an? ${REST}`, 'g'),
      ),
    ].map((m) => {
      // The words since the last rest: "you regain one expended use when…".
      const clause = sen.slice(from, m.index);
      from = m.index + m[0].length;
      return {
        which: m[2],
        rank:
          m[1] === 'until'
            ? 0
            : /\bregain (?:one|1|a single|\w+ of)\b/.test(clause)
              ? 2
              : 1,
      };
    });
  });
  const rest = rests.sort((a, b) => a.rank - b.rank)[0];
  // "Once per day", "a number of times per day equal to …": a Long Rest,
  // as dnd5e's Arcane Recovery ("once per day when you finish a Short
  // Rest") has it; a rest named beside it is when it's used.
  const daily =
    /\b(?:once|twice|\w+ times) (?:per|a|each) day\b|\bnumber of times (?:per|a|each) day\b/;
  if (daily.test(t)) recovery.push('lr');
  else if (rest) recovery.push(/short/.test(rest.which) ? 'sr' : 'lr');
  if (
    /until you roll initiative|when you roll initiative/.test(t) &&
    recovery.length
  )
    recovery.push('initiative');
  let max = '';
  // "a number of times (per day) equal to your …"
  const TIMES = 'number of times(?: (?:per|a|each) day)? equal to';
  const ability = new RegExp(`${TIMES} your (${ABILITY_RX}) modifier`).exec(t);
  if (new RegExp(`${TIMES} your proficiency bonus`).test(t)) max = '@prof';
  else if (ability) max = `max(1, @abilities.${ABILITY[ability[1]]}.mod)`;
  else if (
    /\b(?:use (?:this|it)(?: \w+)?|it) twice\b|\btwice (?:per|a|each) day\b/.test(
      t,
    )
  )
    max = '2';
  else if (
    /\bonce you use (?:this|it)\b|\buse (?:this|it) once\b|\bonce without\b|\byou can't (?:use (?:this|it)(?: \w+)?|do so) again\b|\bonce (?:per|a|each) day\b/.test(
      t,
    )
  )
    max = '1';
  if (!max || !recovery.length) return undefined;
  const casting = /\bcast\b/.test(t);
  return {
    max,
    recovery,
    casting,
    ...(casting &&
      /\busing (?:a|an|one of your) [\w ]*?spell slot/.test(t) && {
        slot: true,
      }),
  };
}

/**
 * Whether the words before a saving throw make it one the feature forces on
 * someone ("each creature must make", "you force a creature to make"), not
 * one you make yourself ("an effect that allows you to make", "your total
 * for a Strength saving throw") or a lasting change ("Advantage on").
 */
function forcedSave(before: string): boolean {
  const s =
    untag(before)
      .split(/[.!?]\s/)
      .pop() ?? '';
  if (/advantage on [^.]*$/i.test(s)) return false;
  return !/\b(?:allows? you to|you (?:can |must )?(?:make|succeed|fail)|you(?:'re| are) subjected|your (?:total|roll))\b[^.]*$/i.test(
    s,
  );
}

function readSave(text: string): FeatureSaveText | undefined {
  const m = [
    ...text.matchAll(
      new RegExp(
        `((?:(?:${ABILITY_RX})(?:,\\s*|,?\\s+or\\s+|\\s+and\\s+)?)+)\\s+saving throw`,
        'gi',
      ),
    ),
  ].find((x) => forcedSave(text.slice(Math.max(0, x.index - 200), x.index)));
  if (!m) return undefined;
  const abilities = [...new Set(abilitiesIn(m[1]))];
  // "DC 8 plus your Constitution modifier and Proficiency Bonus".
  const dcAbility = new RegExp(
    `\\b8\\s*(?:plus|\\+)\\s*your (${ABILITY_RX}) modifier`,
    'i',
  ).exec(untag(text));
  const dcValue = /\bdc (\d+)\b/i.exec(text);
  const damage = damageRolls(text);
  // "{@damage 1d10} damage of the type determined by …": a roll, no type.
  if (!damage.length) {
    const bare = /\{@damage ([^}|]+)[^}]*\}\s+damage\b/i.exec(text);
    const dice = bare && parseDice(bare[1]);
    if (dice) damage.push({ ...dice, kind: 'damage', types: [] });
  }
  return {
    abilities,
    dc: dcAbility
      ? { ability: ABILITY[dcAbility[1].toLowerCase()] }
      : dcValue && !/\{@dc 8\}/i.test(text)
        ? { value: Number(dcValue[1]) }
        : null,
    damage,
    onSave: /half as much damage|half damage|half the damage/i.test(text)
      ? 'half'
      : 'none',
  };
}

const SHAPE =
  '(\\d+)-foot[- ](?:long,?\\s+\\d+-foot[- ]wide\\s+|radius,?\\s+\\d+-foot[- ](?:high|tall)\\s+)?(cone|line|cube|emanation|sphere|radius|cylinder)';

function template(size: string, shape: string, text: string): FeatureTemplate {
  const s = shape.toLowerCase();
  const width =
    /that is (\d+) feet wide/i.exec(text) ??
    /\b(\d+)(?:-foot| feet)[- ]wide\b/i.exec(text);
  const height = /\b(\d+)(?:-foot| feet)[- ](?:high|tall)\b/i.exec(text);
  return {
    type:
      s === 'emanation' || s === 'sphere' || s === 'radius'
        ? 'radius'
        : (s as 'cone' | 'line' | 'cube' | 'cylinder'),
    size: Number(size),
    ...(s === 'line' && width && { width: Number(width[1]) }),
    ...(s === 'cylinder' && height && { height: Number(height[1]) }),
  };
}

/** "a 40-foot-tall Cylinder with a 10-foot radius". */
const TALL_CYLINDER =
  /(\d+)-foot[- ](?:high|tall)\s+cylinder\s+with an? (\d+)-foot[- ]radius/i;

function readTemplate(text: string): FeatureTextReading['template'] {
  const tall = TALL_CYLINDER.exec(text);
  if (tall)
    return { type: 'cylinder', size: Number(tall[2]), height: Number(tall[1]) };
  const m = new RegExp(SHAPE, 'i').exec(text);
  return m ? template(m[1], m[2], text) : undefined;
}

/** "either a 15-foot Cone or a 30-foot Line": both shapes. */
function readTemplateChoices(text: string): FeatureTemplate[] | undefined {
  const m = new RegExp(`either an? ${SHAPE}[^.]*? or an? ${SHAPE}`, 'i').exec(
    text,
  );
  return m
    ? [template(m[1], m[2], text), template(m[3], m[4], text)]
    : undefined;
}

/** Lasting changes in one sentence (none in a sentence about a limited time). */
/** A sentence about a limited time: what it changes lasts only while used. */
const LIMITED =
  /for that duration|for the duration|until the end of|for 1 (minute|hour)|for 10 minutes/i;

/** Changes that only last while a feature is in use ("for 10 minutes"). */
function readActiveChanges(s: string): FeatureChange[] {
  const out: FeatureChange[] = [];
  for (const m of s.matchAll(
    /you (?:gain|have) (darkvision|truesight|blindsight|tremorsense) with a range of (\d+) feet/gi,
  ))
    out.push({ kind: 'sense', sense: m[1].toLowerCase(), range: Number(m[2]) });
  const speed = /your speed increases by (\d+) feet/i.exec(s);
  if (speed) out.push({ kind: 'speedBonus', feet: Number(speed[1]) });
  const equal = /(swim|climb|fly) speed equal to your speed/i.exec(s);
  if (equal)
    out.push({
      kind: 'speedEqual',
      mode: equal[1].toLowerCase() as 'swim' | 'climb' | 'fly',
    });
  const size = /change your size to (tiny|small|medium|large|huge)/i.exec(s);
  if (size) out.push({ kind: 'size', size: size[1].toLowerCase() });
  const adv = new RegExp(
    `advantage on ((?:(?:${ABILITY_RX})(?:,\\s*|,?\\s+(?:and|or)\\s+)?)+) checks`,
    'i',
  ).exec(s);
  if (adv) out.push({ kind: 'checkAdvantage', abilities: abilitiesIn(adv[1]) });
  return out;
}

function readChanges(s: string): FeatureChange[] {
  const out: FeatureChange[] = [];
  if (LIMITED.test(s)) return out;
  for (const m of s.matchAll(
    /you have (darkvision|truesight|blindsight|tremorsense) (?:with a range of|out to) (\d+) feet/gi,
  ))
    out.push({ kind: 'sense', sense: m[1].toLowerCase(), range: Number(m[2]) });
  const see =
    /see normally in [^.]*darkness[^.]*?(?:within|to a distance of) (\d+) feet/i.exec(
      s,
    );
  if (see)
    out.push({ kind: 'sense', sense: 'darkvision', range: Number(see[1]) });
  const resist = new RegExp(
    `^you have resistance to ((?:(?:${DAMAGE_TYPE_RX})(?:,\\s*|,?\\s+(?:and|or)\\s+)?)+) damage`,
    'i',
  ).exec(s.trim());
  if (resist && !/\bor\b/i.test(resist[1]))
    out.push({
      kind: 'resist',
      types: [
        ...resist[1].toLowerCase().matchAll(new RegExp(DAMAGE_TYPE_RX, 'g')),
      ].map((x) => x[0]),
    });
  const hp =
    /hit point maximum increases by (\d+),? and it increases by \1 (?:again whenever|every time) you gain a level/i.exec(
      s,
    );
  if (hp) out.push({ kind: 'hpPerLevel', amount: Number(hp[1]) });
  const atk =
    /\+(\d+) bonus to attack rolls you make with (ranged|melee) weapons/i.exec(
      s,
    );
  if (atk)
    out.push({
      kind: 'attackBonus',
      weapons: atk[2].toLowerCase() as 'ranged' | 'melee',
      amount: Number(atk[1]),
    });
  const ac = /\+(\d+) bonus to (?:your )?(?:armor class|ac)\b/i.exec(s);
  if (ac) out.push({ kind: 'acBonus', amount: Number(ac[1]) });
  const conc =
    /advantage on constitution saving throws (?:that )?you make to maintain concentration/i.test(
      s,
    );
  if (conc) out.push({ kind: 'concentrationAdvantage' });
  else {
    const adv = new RegExp(
      `you have advantage on ((?:(?:${ABILITY_RX})(?:,\\s*|,?\\s+and\\s+)?)+) saving throws\\.?$`,
      'i',
    ).exec(s.trim());
    if (adv)
      out.push({ kind: 'saveAdvantage', abilities: abilitiesIn(adv[1]) });
  }
  for (const [rx, flag, value] of FLAGS)
    if (rx.test(s)) out.push({ kind: 'flag', flag, ...(value && { value }) });
  const speed = /(swim|climb|fly) speed equal to your speed/i.exec(s);
  if (speed)
    out.push({
      kind: 'speedEqual',
      mode: speed[1].toLowerCase() as 'swim' | 'climb' | 'fly',
    });
  return out;
}

export function readFeatureText(entries: unknown): FeatureTextReading {
  const text = strings(entries).join(' ');
  const plain = untag(text);
  const out: FeatureTextReading = { damage: [], changes: [], active: [] };
  const activation = readActivation(plain);
  if (activation) out.activation = activation;
  const uses = readUses(plain);
  if (uses) out.uses = uses;
  const save = readSave(text);
  if (save) out.save = save;
  else out.damage = damageRolls(text);
  const heal = healingRoll(text);
  if (heal) out.healing = { roll: heal, temp: false };
  else if (/drop to 1 hit point instead/i.test(plain))
    out.healing = { formula: '1', temp: false };
  else if (/temporary hit points equal to your proficiency bonus/i.test(plain))
    out.healing = { formula: '@prof', temp: true };
  const range = /(?:within|up to) (\d+) feet/i.exec(plain);
  if (range) out.range = Number(range[1]);
  const choices = readTemplateChoices(plain);
  const template = choices?.[0] ?? readTemplate(plain);
  if (template) out.template = template;
  if (choices) out.templateChoices = choices;
  // A sentence about a limited time, and the one after it ("For that
  // duration, …"), change things only while it's in use.
  let limited = false;
  for (const s of sentences(plain)) {
    const now = LIMITED.test(s);
    if (now || limited) out.active.push(...readActiveChanges(s));
    else out.changes.push(...readChanges(s));
    limited = now;
  }
  const level =
    /(?:starting at|when you reach|once you reach|at) character level (\d+)/i.exec(
      plain,
    );
  if (level) out.level = Number(level[1]);
  return out;
}

/** A reading without uses that are only for casting a spell ("once
 * without a spell slot"): the spell, granted or cast, carries those. */
export const withoutCastingUses = (
  r: FeatureTextReading,
): FeatureTextReading => (r.uses?.casting ? { ...r, uses: undefined } : r);

/**
 * Lasting changes a record's own fields state: `senses` ([{ darkvision:
 * 60 }]) and `resist` (plain damage types). Choices are left to the text.
 */
export function fieldChanges(rec: Record<string, unknown>): FeatureChange[] {
  const out: FeatureChange[] = [];
  for (const s of Array.isArray(rec.senses) ? rec.senses : [])
    if (s && typeof s === 'object')
      for (const [sense, range] of Object.entries(s))
        if (typeof range === 'number')
          out.push({ kind: 'sense', sense, range });
  const types = (Array.isArray(rec.resist) ? rec.resist : []).filter(
    (t): t is string => typeof t === 'string',
  );
  if (types.length)
    out.push({ kind: 'resist', types: types.map((t) => t.toLowerCase()) });
  return out;
}

/** The changes of a text reading and a record's fields, each once. */
export function mergeChanges(...lists: FeatureChange[][]): FeatureChange[] {
  const seen = new Set<string>();
  return lists.flat().filter((c) => {
    const k = JSON.stringify(c);
    return !seen.has(k) && (seen.add(k), true);
  });
}
