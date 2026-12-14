// Generated copy, edits will be replaced.
/**
 * src/foundry/read/creature-spellcasting.ts — a creature's spellcasting, as data.
 *
 * INTENT
 *   One reading per `spellcasting` entry of a stat block: how it is used
 *   (an action, bonus action, reaction or legendary action, or a trait), its
 *   ability, the save DC and attack bonus it prints, which components it
 *   does without, and every spell it names with how often it can cast it
 *   (at will, so many a day each or shared, per rest, on a recharge, from
 *   spell slots) and the level it casts it at ("level 5 version").
 *
 * REUSE NOTES
 *   - Pure. Input is one entry of a resolved creature.
 */
import type { Ability } from './spell.ts';
import { strings, untag } from './text.ts';

export type CastPeriod = 'day' | 'sr' | 'lr' | 'recharge' | 'legendary';

export interface CastSpell {
  name: string;
  source: string;
  /** The level it casts it at, when the stat block says ("level 5 version"). */
  level?: number;
  /** At will, from slots of a level, or limited. */
  use:
    | { kind: 'will' }
    | { kind: 'slot'; level: number }
    | {
        kind: 'limited';
        uses: number;
        period: CastPeriod;
        /** Uses each, or shared by the whole list. */
        each: boolean;
        /** The list's key, so a shared pool is one pool. */
        pool: string;
        /** A recharge list: the d6 roll it comes back on (its key, "5"). */
        recharge?: number;
      };
  /** What follows it in the list, untagged ("(cast before combat)"). */
  note: string;
}

export interface SpellcastingReading {
  name: string;
  /** How it is used; a trait when the stat block lists it with traits. */
  kind: 'trait' | 'action' | 'bonus' | 'reaction' | 'legendary';
  entry: Record<string, unknown>;
  ability?: Ability;
  dc?: number;
  attack?: number;
  /** The components it does without: "vocal", "somatic", "material". */
  without: string[];
  /** Its caster level ("an 11th-level spellcaster"). */
  casterLevel?: number;
  /** The whole feature's uses a day, from its name ("Misty Step (3/Day)"). */
  perDay?: number;
  /** Spell slots by level. */
  slots: Record<number, number>;
  spells: CastSpell[];
  notes: string[];
}

const SPELL_TAG = /\{@spell ([^}|]+)(?:\|([^}|]*))?[^}]*\}/;

function spellRef(s: unknown, use: CastSpell['use']): CastSpell | null {
  if (typeof s !== 'string') return null;
  const m = SPELL_TAG.exec(s);
  if (!m) return null;
  const rest = untag(s.replace(m[0], '')).trim();
  const lvl = /level (\d+) version/i.exec(rest);
  return {
    name: m[1].trim(),
    source: (m[2] || 'PHB').trim(),
    ...(lvl && { level: Number(lvl[1]) }),
    use,
    note: rest,
  };
}

const PERIODS: [string, CastPeriod][] = [
  ['daily', 'day'],
  ['rest', 'sr'],
  ['restLong', 'lr'],
  ['recharge', 'recharge'],
  ['legendary', 'legendary'],
];

const COMPONENTS: [RegExp, string][] = [
  [/\bverbal\b/i, 'vocal'],
  [/\bsomatic\b/i, 'somatic'],
  [/\bmaterial\b/i, 'material'],
];

export function readSpellcasting(
  entry: Record<string, unknown>,
): SpellcastingReading {
  const notes: string[] = [];
  const perDay = /\((\d+)\/Day/i.exec(String(entry.name ?? ''));
  const header = strings(entry.headerEntries ?? []).join(' ');
  const text = untag(header);
  const name = untag(
    String(entry.name ?? 'Spellcasting').replace(/\{@recharge[^}]*\}/, ''),
  )
    .replace(
      /\s*\((?:[^()]*\/Day[^()]*|Recharge[^()]*|Costs \d+ Actions)\)/i,
      '',
    )
    .trim();
  const dc = /\{@dc (\d+)\}/.exec(header) ?? /save DC (\d+)/i.exec(text);
  const hit = /\{@hit ([+-]?\d+)\}/.exec(header);
  const level = /(\d+)(?:st|nd|rd|th)-level spellcaster/i.exec(text);
  // "requiring no Material components", "requiring no components".
  const no = /requiring no ([^.,(]*?)components/i.exec(text);
  const without = no
    ? no[1].trim()
      ? COMPONENTS.filter(([rx]) => rx.test(no[1])).map(([, c]) => c)
      : ['vocal', 'somatic', 'material']
    : [];
  const spells: CastSpell[] = [];
  const add = (list: unknown, use: CastSpell['use']) => {
    for (const s of Array.isArray(list) ? list : []) {
      const r = spellRef(s, use);
      if (r) spells.push(r);
      else
        notes.push(`${name}: "${untag(String(s))}" isn't a spell it can cast`);
    }
  };
  add(entry.constant, { kind: 'will' });
  add(entry.will, { kind: 'will' });
  for (const [prop, period] of PERIODS) {
    const per = entry[prop] as Record<string, unknown> | undefined;
    if (!per || typeof per !== 'object') continue;
    for (const [k, list] of Object.entries(per)) {
      const m = /^(\d+)(e?)$/.exec(k);
      if (!m) continue;
      // A recharge list's key is the roll it recharges on, not its uses.
      add(
        list,
        period === 'recharge'
          ? {
              kind: 'limited',
              uses: 1,
              period,
              each: !!m[2],
              pool: `${prop}:${k}`,
              recharge: Number(m[1]),
            }
          : {
              kind: 'limited',
              uses: Number(m[1]),
              period,
              each: !!m[2],
              pool: `${prop}:${k}`,
            },
      );
    }
  }
  for (const prop of ['weekly', 'monthly', 'yearly', 'charges', 'ritual'])
    if (entry[prop]) notes.push(`${name}: its ${prop} spells aren't read`);
  const slots: Record<number, number> = {};
  const byLevel = (entry.spells ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  for (const [lv, o] of Object.entries(byLevel)) {
    const n = Number(lv);
    if (!Number.isFinite(n)) continue;
    if (n > 0 && typeof o?.slots === 'number') slots[n] = o.slots;
    add(o?.spells, n === 0 ? { kind: 'will' } : { kind: 'slot', level: n });
  }
  const shown = String(entry.displayAs ?? '');
  const kind =
    (['action', 'bonus', 'reaction', 'legendary'] as const).find(
      (k) => k === shown,
    ) ?? 'trait';
  const ability = String(entry.ability ?? '');
  return {
    name,
    kind,
    entry,
    ...(/^(str|dex|con|int|wis|cha)$/.test(ability) && {
      ability: ability as Ability,
    }),
    ...(dc && { dc: Number(dc[1]) }),
    ...(hit && { attack: Number(hit[1]) }),
    without,
    ...(perDay && { perDay: Number(perDay[1]) }),
    ...(level && { casterLevel: Number(level[1]) }),
    slots,
    spells,
    notes,
  };
}
