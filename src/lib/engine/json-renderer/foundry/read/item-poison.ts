// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-poison.ts — what a poison does, one sentence at a
 * time.
 *
 * INTENT
 *   Every book words a poison alike: "A creature subjected to this poison must
 *   succeed on a DC 13 Constitution saving throw or be poisoned for 1 hour. If
 *   the saving throw fails by 5 or more, the creature is also unconscious
 *   while poisoned in this way." The general reader (`item-text.ts`) leaves a
 *   property whole when one sentence of it is beyond it, so half the poisons
 *   had no button at all. A poison's first save stands by itself, as dnd5e's
 *   own compendium has it, so here it is read whatever comes after it.
 *
 *   What comes after is read too where the wording is a set one: a condition
 *   that comes with the first, one for failing by 5 or more, and the damage of
 *   each later save, which is a save of its own.
 *
 * WHAT IT LEAVES ALONE
 *   - A save whose DC isn't printed, and one that does anything but damage or
 *     a condition: the property is then left whole, as before.
 *   - Any other sentence with a rule in it: it is in `rest`, for a gap.
 *
 * REUSE NOTES
 *   - Pure. `readItemPowers` asks this only for a poison it could make no save
 *     of.
 */
import type { Entity } from '../entity.ts';
import { DAMAGE_TYPES, parseDice, type Roll } from './dice.ts';
import type { ItemPower, Lasting, PowerSave } from './item-text.ts';
import type { Ability } from './spell.ts';
import { sentences, strings, untag } from './text.ts';

export interface Poison {
  powers: ItemPower[];
  /** The sentences read, untagged. */
  quotes: string[];
  /** Those after them that say more than was read. */
  rest: string[];
}

const ABILITY = 'Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma';
const CONDITION =
  'blinded|charmed|deafened|frightened|incapacitated|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious';
const DAMAGE = String.raw`(?:\d+ \()?(\d*d\d+(?: ?\+ ?\d+)?)\)? (${DAMAGE_TYPES.join('|')}) damage`;
const WHO = '(?:creature|target|victim|character)';
const SAVE = 'sav(?:e|ing throw)';

const FIRST = new RegExp(
  String.raw`^(?:an?|any|each) ${WHO} (?:(?:that is |who is |is )?(?:subjected|exposed) to|(?:that|who) (?:ingests|drinks|consumes|swallows|inhales|touches)) [^.,]{1,40}? must (?:succeed on|make) an? DC (\d+) (${ABILITY}) ${SAVE}\b(.*)$`,
  'i',
);
/** How long a condition lasts; one with dice only the text can tell. */
const FOR =
  /\bfor (?:the next )?(\d+|an?|one|ten) (round|minute|hour|day)s?\b/i;
const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, ten: 10 };
const ROLLED_TIME =
  /\bfor (?:\d+ \()?\d*d\d+\)? (?:round|minute|hour|day)s?\b/i;
const BEFALLS = new RegExp(
  String.raw`\b(?:be(?:comes?)?|is|falls?|ha(?:s|ve) the) (${CONDITION})(?: condition)?\b`,
  'i',
);
const REPEATS = new RegExp(
  String.raw`(?:,? and )?(?:(?:it|the ${WHO}|the poisoned ${WHO}) )?must repeat the ${SAVE} (?:at the (?:start|end) of each of its turns|every (?:\d+ )?(?:hours?|minutes?|days?))`,
  'i',
);
const ON_FAIL = new RegExp(`\\bon (?:a|each) (?:failure|failed ${SAVE})`, 'gi');
const ON_PASS =
  /,? or (?:takes? )?half (?:as much|the|that)(?: damage)? on a (?:success(?:ful (?:one|save|saving throw))?)\b/i;
/** What may be left of the first sentence once its parts are out. */
const JOINS = /^(?:[\s,.;]|\b(?:or|and|takes?|taking|suffers?)\b)*$/i;

/** "The poisoned creature is unconscious", "Until this poison ends, the
 * target is blinded": it comes with the poison. */
const WITH = new RegExp(
  String.raw`^(?:(?:while (?:it is |the ${WHO} is )?poisoned(?: (?:in )?this way)?|until th(?:is|e) poison ends|while the poisoned condition persists), )?(?:(?:the|an?) (?:poisoned )?${WHO}(?: poisoned (?:in )?this way)?|it) (?:also )?(?:is|has the)(?: also)?(?: the)? (${CONDITION})(?: condition)?(?: while (?:the poisoned condition persists|(?:it is )?poisoned(?: (?:in )?this way)?))?\.?$`,
  'i',
);
/** "If the saving throw fails by 5 or more, the creature is also …". */
const WORSE = new RegExp(
  String.raw`^(?:if (?:the ${SAVE} fails|(?:the|a) ${WHO} fails (?:the|its|this) ${SAVE}) by (\d+) or more, (?:the ${WHO}|it)|(?:an?|the) ${WHO} that fails (?:the|its|this) ${SAVE} by (\d+) or more) (?:also )?(?:is|has the|falls)(?: also)?(?: the)? (${CONDITION})(?: condition)?(?: (?:while|for as long as)(?: the poisoned condition persists|(?: it(?:['’]s| is))? poisoned(?: (?:in )?this way)?))?\.?$`,
  'i',
);
/** "On each successive failed save, the creature takes 1d6 poison damage",
 * "The creature must repeat the save every 24 hours, taking 1d6 …". */
const LATER = new RegExp(
  String.raw`^(?:on each (?:successive|subsequent) (?:failure|failed ${SAVE}), (?:the ${WHO}|it) takes ${DAMAGE}|(?:the|a) (?:poisoned )?${WHO}(?: poisoned (?:in )?this way)? (?:must repeat|repeats) the ${SAVE} [^,.]*, taking ${DAMAGE} on a fail(?:ure|ed ${SAVE}))\.?$`,
  'i',
);
/** Rules the text tells and nobody presses a button for: when it ends. */
const TOLD = new RegExp(
  String.raw`^(?:it|(?:the|a) (?:poisoned )?${WHO}) (?:must repeat|repeats) the ${SAVE} at the (?:start|end) of each of its turns\.?$|\bcan (?:repeat|make) (?:the|this|another) ${SAVE}\b.*\bend|\bwakes? up\b|\bafter (?:\w+) successful (?:saves|saving throws)\b|\bending the effect\b|\bcan['’]t be healed\b`,
  'i',
);
/** "On a successful save, a creature takes half as much poison damage". */
const HALVED = /^on a success[^.]*\bhalf (?:as much|the|that)\b[^.]*damage\b/i;
/** A sentence with a rule in it. */
const RULE = new RegExp(
  String.raw`\d|\b(?:${CONDITION})\b|\b(?:dis)?advantage\b|\bdamage\b|\bspeed\b|\bmust\b|\bcan(?:['’]t|not)\b|\bhit points?\b|\bexhaustion\b|\bresistan|\bimmun|\bdies?\b`,
  'i',
);

const rollOf = (dice: string, type: string): Roll | null => {
  const d = parseDice(dice.replace(/^d/, '1d'));
  return d && ({ ...d, types: [type.toLowerCase()] } as Roll);
};

const lastsOf = (text: string): Lasting | undefined => {
  const m = FOR.exec(text);
  return m
    ? {
        value: NUMBER[m[1].toLowerCase()] ?? Number(m[1]),
        unit: m[2].toLowerCase() as 'round' | 'minute' | 'hour' | 'day',
      }
    : undefined;
};

/** The save the first sentence asks for, or null when it says more. */
function firstSave(tail: string): Omit<PowerSave, 'abilities' | 'dc'> | null {
  let left = tail;
  const take = (rx: RegExp): RegExpExecArray | null => {
    const m = rx.exec(left);
    if (m) left = left.replace(m[0], ' ');
    return m;
  };
  const half = !!take(ON_PASS);
  take(REPEATS);
  const dealt = take(new RegExp(DAMAGE, 'i'));
  const befalls = take(BEFALLS);
  const lasts = lastsOf(left);
  take(FOR);
  // dnd5e can't roll how long an effect lasts, so its name says it.
  const rolled = take(ROLLED_TIME)?.[0].replace(/\d+ \((.*?)\)/, '$1');
  left = left.replace(ON_FAIL, ' ');
  const damage = dealt ? rollOf(dealt[1], dealt[2]) : null;
  if (!JOINS.test(left) || (!befalls && !damage)) return null;
  return {
    damage: damage ? [damage] : [],
    onSave: damage && half ? 'half' : 'none',
    conditions: befalls
      ? [
          {
            name: befalls[1].toLowerCase(),
            source: '',
            ...(lasts && { lasts }),
            ...(rolled && { when: rolled }),
          },
        ]
      : [],
  };
}

/** "On a failed save, the creature takes …", after a save that says no more. */
const FAILED = new RegExp(
  String.raw`^on a (?:failure|failed ${SAVE}), (?:(?:the|a) ${WHO}|it|they)\b(.*)$`,
  'i',
);

/** A poison's saves, or null when its text isn't worded as one. */
export function readPoison(rec: Entity): Poison | null {
  if (/\brecipe\b/i.test(String(rec.name))) return null;
  const all = strings(rec.entries ?? []).flatMap((s) => sentences(untag(s)));
  const at = all.findIndex((s) => FIRST.test(s.replace(/\.$/, '')));
  if (at < 0) return null;
  const [, dc, ability, tail] = FIRST.exec(all[at].replace(/\.$/, ''))!;
  const failed = tail.trim()
    ? undefined
    : FAILED.exec((all[at + 1] ?? '').replace(/\.$/, ''))?.[1];
  const does = firstSave(failed ?? tail);
  if (!does) return null;
  const save: PowerSave = {
    abilities: [ability.slice(0, 3).toLowerCase() as Ability],
    dc: { value: Number(dc) },
    ...does,
  };
  const quotes = all.slice(at, failed ? at + 2 : at + 1);
  const own = quotes.length;
  const rest: string[] = [];
  const more: ItemPower[] = [];
  const [first] = save.conditions;
  all.forEach((s, i) => {
    if (i >= at && i < at + own) return;
    const comes = WITH.exec(s);
    const worse = WORSE.exec(s);
    const later = LATER.exec(s);
    const roll = later && rollOf(later[1] ?? later[3], later[2] ?? later[4]);
    if (i < at) return;
    if (HALVED.test(s) && save.damage.length) save.onSave = 'half';
    else if (comes && first)
      save.conditions.push({ ...first, name: comes[1].toLowerCase() });
    else if (worse)
      save.conditions.push({
        ...first,
        source: '',
        name: worse[3].toLowerCase(),
        when: `fails by ${worse[1] ?? worse[2]} or more`,
      });
    else if (roll)
      more.push({
        name: 'Later Saves',
        quote: s,
        activation: { type: 'special' },
        save: {
          abilities: save.abilities,
          dc: save.dc,
          damage: [roll],
          onSave: 'none',
          conditions: [],
        },
        follows: true,
        later: true,
      });
    else {
      if (!TOLD.test(s) && RULE.test(s)) rest.push(s);
      return;
    }
    if (!later) quotes.push(s);
  });
  return {
    powers: [
      {
        name: '',
        quote: quotes.join(' '),
        activation: { type: 'action' },
        save,
        affects: 'one',
      },
      ...more,
    ],
    quotes: [...quotes, ...more.map((m) => m.quote)],
    rest,
  };
}
