// Generated copy, edits will be replaced.
/**
 * src/foundry/read/creature-feature.ts — a creature's traits and actions, as data.
 *
 * INTENT
 *   One reading per entry of a stat block's trait, action, bonus action,
 *   reaction and legendary action lists: its name without the bracketed
 *   limits, how often it can be used (a recharge, so many a day, a
 *   legendary action's cost), and what it does, read from the tags the
 *   site's stat blocks use: an attack roll ({@atkr m} {@hit 4}, reach or
 *   range, the damage after {@h}), or a saving throw ({@actSave dex}
 *   {@dc 13}, the area, the damage on a failure and what a success does).
 *
 * REUSE NOTES
 *   - Pure. Input is one entry of a resolved creature; output is data.
 *   - `notes` lists what it saw but couldn't read.
 */
import type { Ability } from './spell.ts';
import { DAMAGE_TYPES, damageRolls, healingRoll, type Roll } from './dice.ts';
import { strings, untag } from './text.ts';

export type FeatureKind =
  'trait' | 'action' | 'bonus' | 'reaction' | 'legendary' | 'mythic';

export interface FeatureAttack {
  /** Melee, ranged, or either ("m,r"). */
  melee: boolean;
  ranged: boolean;
  spell: boolean;
  /** The printed to-hit bonus. */
  bonus: number | null;
  reach?: number;
  range?: { normal: number; long?: number };
  /** The damage on a hit, the first roll first. */
  damage: Roll[];
}

export interface FeatureSave {
  abilities: Ability[];
  dc: number | null;
  /** The damage on a failed save. */
  damage: Roll[];
  /** What a successful save does: half the damage, or none of it. */
  onSave: 'half' | 'none';
}

export interface FeatureReading {
  kind: FeatureKind;
  /** The name without its limits ("Acid Breath"). */
  name: string;
  /** The name as printed, untagged ("Acid Breath (Recharge 5–6)"). */
  label: string;
  entries: unknown[];
  /** Recharges on this roll of a d6 or higher. */
  recharge?: number;
  /** So many uses a day. */
  perDay?: number;
  /** A legendary action's cost in actions. */
  cost?: number;
  attack?: FeatureAttack;
  save?: FeatureSave;
  area?: { shape: string; size: number; width?: number };
  multiattack: boolean;
  /** The spell it casts ("uses Spellcasting to cast Fear"). */
  casts?: { name: string; source: string; level?: number };
  /** Damage it deals with no attack or save (a fire aura). */
  damage?: Roll[];
  /** Hit Points it regains (Regeneration). */
  heal?: Roll;
  /** When in a round it happens: "at the start of each of its turns". */
  timing?: 'turnStart' | 'turnEnd';
  /** The DC to escape the grapple it imposes. */
  escape?: number;
  /** Legendary Resistance: its uses a day. */
  legendaryResistance?: number;
  notes: string[];
}

const ABILITY = /^(str|dex|con|int|wis|cha)$/;
const TYPES = DAMAGE_TYPES.join('|');
const FLAT = new RegExp(String.raw`\{@h\}(\d+)\s+(${TYPES})\s+damage`, 'i');
const AREA =
  /(\d+)-foot(?:-radius|-long)?,?(?:\s+(\d+)-foot-wide)?\s+(?:\{@variantrule\s+)?(cone|cube|cylinder|emanation|line|sphere)/i;

/** The damage a part of the text deals, with a flat "1 Piercing damage". */
function rolls(text: string): Roll[] {
  const out = damageRolls(text);
  const flat = FLAT.exec(text);
  if (!out.length && flat)
    out.push({
      number: 0,
      die: 0,
      bonus: flat[1],
      kind: 'damage',
      types: [flat[2].toLowerCase() as Roll['types'][number]],
    });
  return out;
}

function readAttack(text: string): FeatureAttack | undefined {
  const atk = /\{@atkr? ([a-z,]+)\}/.exec(text);
  if (!atk) return undefined;
  const kinds = atk[1].split(',');
  const hit = /\{@hit ([+-]?\d+)\}/.exec(text);
  const reach = /reach (\d+) ft/.exec(text);
  const range = /range (\d+)(?:\/(\d+))? ft/.exec(text);
  const after = text.split('{@h}').slice(1).join('{@h}');
  return {
    melee: kinds.some((k) => k.startsWith('m')),
    ranged: kinds.some((k) => k.startsWith('r')),
    spell: kinds.some((k) => k.endsWith('s')),
    bonus: hit ? Number(hit[1]) : null,
    ...(reach && { reach: Number(reach[1]) }),
    ...(range && {
      range: {
        normal: Number(range[1]),
        ...(range[2] && { long: Number(range[2]) }),
      },
    }),
    damage: rolls(`{@h}${after}`),
  };
}

function readSave(text: string): FeatureSave | undefined {
  const save = /\{@actSave ([a-z,]+)\}/.exec(text);
  if (!save) return undefined;
  const dc = /\{@dc (\d+)\}/.exec(text);
  const fail =
    /\{@actSaveFail(?: \d+)?\}(.*?)(?=\{@actSave(?:Success|SuccessOrFail|Fail \d)|$)/s.exec(
      text,
    );
  const success = /\{@actSaveSuccess\}([^{]*)/.exec(text);
  return {
    abilities: save[1].split(',').filter((a): a is Ability => ABILITY.test(a)),
    dc: dc ? Number(dc[1]) : null,
    damage: rolls(fail?.[1] ?? ''),
    onSave: success && /half/i.test(success[1]) ? 'half' : 'none',
  };
}

/** One entry of a stat block's lists. */
export function readFeature(entry: unknown, kind: FeatureKind): FeatureReading {
  const o = (entry ?? {}) as Record<string, unknown>;
  const rawName = String(o.name ?? '');
  const label = untag(
    rawName.replace(
      /\{@recharge ?(\d*)\}/,
      (_m, n) => `(Recharge ${n || 6}${n && n !== '6' ? '–6' : ''})`,
    ),
  ).trim();
  const entries = Array.isArray(o.entries) ? o.entries : [];
  const text = strings(entries).join(' ');
  const notes: string[] = [];
  const out: FeatureReading = {
    kind,
    name: untag(
      rawName
        .replace(/\{@recharge[^}]*\}/, '')
        .replace(/\s*\((?:[^()]*\/Day[^()]*|Costs \d+ Actions)\)/i, ''),
    ).trim(),
    label,
    entries,
    multiattack: /^multiattack$/i.test(rawName.trim()),
    notes,
  };
  const recharge = /\{@recharge ?(\d*)\}/.exec(rawName);
  if (recharge) out.recharge = recharge[1] ? Number(recharge[1]) : 6;
  const perDay = /\((\d+)\/Day/i.exec(rawName);
  if (perDay) out.perDay = Number(perDay[1]);
  const cost = /\(Costs (\d+) Actions\)/i.exec(rawName);
  if (kind === 'legendary') out.cost = cost ? Number(cost[1]) : 1;
  if (/^legendary resistance/i.test(out.name))
    out.legendaryResistance = out.perDay ?? 3;
  const escape = /escape (?:\{@dc |DC )(\d+)/i.exec(text);
  if (escape) out.escape = Number(escape[1]);
  const cast =
    /\bcasts?\s+(?:the\s+)?\{@spell ([^}|]+)(?:\|([^}|]*))?[^}]*\}(?:\s*\(level (\d+) version\))?/i.exec(
      text,
    );
  // A Multiattack that may swap an attack for a spell doesn't cast it.
  if (cast && !out.multiattack)
    out.casts = {
      name: cast[1].trim(),
      source: (cast[2] || 'PHB').trim(),
      ...(cast[3] && { level: Number(cast[3]) }),
    };
  const attack = readAttack(text);
  if (attack) out.attack = attack;
  const save = readSave(text);
  if (save) out.save = save;
  if (!attack && !save) {
    const damage = rolls(text);
    if (damage.length) out.damage = damage;
    const flatHeal = /regains (\d+) Hit Points/i.exec(untag(text));
    const heal =
      healingRoll(text) ??
      (flatHeal
        ? {
            number: 0,
            die: 0,
            bonus: flatHeal[1],
            kind: 'healing' as const,
            types: [],
          }
        : null);
    if (heal) out.heal = heal;
  }
  const plain = untag(text);
  // "At the end of each of the balor's turns", "the start of its turn".
  const turn =
    /\b(start|end) of (?:each of )?(?:its|the [\w' -]{1,40}?['’]s) turns?\b/i.exec(
      plain,
    );
  if (turn)
    out.timing = turn[1].toLowerCase() === 'start' ? 'turnStart' : 'turnEnd';
  const area = AREA.exec(untag(text));
  if (area && save)
    out.area = {
      shape: area[3].toLowerCase(),
      size: Number(area[1]),
      ...(area[2] && { width: Number(area[2]) }),
    };
  if (attack && !attack.damage.length && /\{@h\}/.test(text))
    notes.push(`${out.name}: its damage on a hit isn't read`);
  return out;
}

/** Every trait and action of a creature, in stat block order. */
export function readFeatures(rec: Record<string, unknown>): FeatureReading[] {
  const out: FeatureReading[] = [];
  const lists: [string, FeatureKind][] = [
    ['trait', 'trait'],
    ['action', 'action'],
    ['bonus', 'bonus'],
    ['reaction', 'reaction'],
    ['legendary', 'legendary'],
    ['mythic', 'mythic'],
  ];
  for (const [prop, kind] of lists)
    for (const e of Array.isArray(rec[prop]) ? (rec[prop] as unknown[]) : [])
      if (e && typeof e === 'object' && (e as { name?: unknown }).name)
        out.push(readFeature(e, kind));
  return out;
}
