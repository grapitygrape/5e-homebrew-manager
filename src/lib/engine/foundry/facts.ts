/**
 * engine/foundry/facts.ts — read a 5etools entry's facts, set them beside a
 * Foundry copy's, and group copies that agree.
 *
 * INTENT
 *   The bridge reads a Foundry document into `Facts` (scripts/lib/facts.js);
 *   this reads the same facts from the homebrew entry so equal things compare
 *   equal. Pure and sync, so every rule is unit-tested without a Foundry.
 *
 * WHAT THE FILE STATES
 *   Only the entry and the parents it `_copy`s from the same file. A parent in
 *   another file or in official content isn't read, so a fact it would supply
 *   shows as "Foundry only", never as missing from the Foundry copy.
 */
import type { Entity } from '../types.ts';
import { isObj } from '../../util.ts';
import { getEntityKey, resolveCopy } from '../merge/copy.ts';
import { TYPE_MAP } from './candidates.ts';
import { sideRecord } from './pull.ts';
import type {
  CopyGroup,
  CopyMatch,
  FactKey,
  FactRow,
  FactStatus,
  Facts,
  TakeKey,
} from './types.ts';
import {
  ABILITIES,
  DAMAGE_TYPES,
  ITEM_PROPERTIES,
  PLACEHOLDER_IMGS,
  SCHOOLS,
  normalizeFormula,
} from '../../../../foundry-homebrew-bridge/scripts/lib/vocab.js';
import { formatUses } from '../../../../foundry-homebrew-bridge/scripts/lib/facts.js';

type Obj = Record<string, any>;
type Kind = 'spell' | 'item' | 'feat';

/** 5etools range types that describe an area; Foundry calls the range `self`. */
const AREA_RANGES = new Set([
  'radius',
  'sphere',
  'cone',
  'line',
  'cube',
  'hemisphere',
  'emanation',
  'cylinder',
]);

const sortedUnique = (values: string[]): string[] => [...new Set(values)].sort();

/** The kind decides which facts are read and which rows are shown. */
function kindOf(type: string): Kind {
  const expect = TYPE_MAP[type]?.expect ?? [];
  if (expect.length === 1 && expect[0] === 'spell') return 'spell';
  if (expect.length === 1 && expect[0] === 'feat') return 'feat';
  return 'item';
}

// --- reading the entry -------------------------------------------------------

function readRange(range: Obj | undefined): string | undefined {
  if (!range?.type) return undefined;
  if (range.type === 'special') return 'spec';
  if (AREA_RANGES.has(range.type)) return 'self';
  if (range.type !== 'point') return undefined;
  const distance = range.distance;
  switch (distance?.type) {
    case 'feet':
      return `${distance.amount} ft`;
    case 'miles':
      return `${distance.amount} mi`;
    case 'self':
      return 'self';
    case 'touch':
      return 'touch';
    case 'sight':
    case 'unlimited':
      return 'any';
    default:
      return undefined;
  }
}

function readDuration(duration: Obj | undefined): string | undefined {
  switch (duration?.type) {
    case 'instant':
      return 'inst';
    case 'timed':
      return duration.duration
        ? `${duration.duration.amount} ${duration.duration.type}`
        : undefined;
    case 'permanent':
      return 'perm';
    case 'special':
      return 'spec';
    default:
      return undefined;
  }
}

/** The code of a `property` entry: `L|XPHB` and `{ uid }` both read as the code. */
const propertyCode = (p: unknown): string => {
  const raw =
    typeof p === 'string' ? p : String((p as Obj | null)?.uid ?? '');
  return raw.split('|')[0].trim();
};

function readRarity(rarity: unknown): string | undefined {
  if (typeof rarity !== 'string') return undefined;
  const r = rarity.trim().toLowerCase();
  if (!r || r === 'none' || r.startsWith('unknown')) return undefined;
  return r === 'very rare' ? 'veryRare' : r;
}

function readNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** Activity types the file's side data carries; an id-keyed object works too. */
function readActivityTypes(raw: unknown): string[] | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const list = Array.isArray(raw) ? raw : Object.values(raw);
  const types = list
    .map((a) => (a as Obj | null)?.type)
    .filter((t): t is string => typeof t === 'string' && t !== '');
  return types.length ? types.sort() : undefined;
}

/**
 * The entry's facts, with `_copy` resolved from the same file.
 * @param sameFile the parsed brew, for finding parents
 */
export function factsFromHomebrew(
  entity: Obj,
  type: string,
  sameFile: Obj,
): Facts {
  const kind = kindOf(type);

  const entityMap: Record<string, Entity> = {};
  const siblings = sameFile?.[type];
  if (Array.isArray(siblings)) {
    for (const e of siblings) {
      const key = getEntityKey(e as Obj, type);
      if (key) entityMap[key] = e as Entity;
    }
  }
  let e: Obj = entity;
  try {
    e = resolveCopy(entity as Entity, entityMap, type) as Obj;
  } catch {
    // A bad copy reads as the entry alone.
  }
  // A class or subclass feature's Foundry data is in its side record.
  const side = sideRecord(entity, type, sameFile);
  if (side) {
    e = { ...e };
    if (side.activities !== undefined) e.foundryActivities = side.activities;
    if (side.effects !== undefined) e.foundryEffects = side.effects;
    if (side.system !== undefined) e.foundrySystem = side.system;
    if (side.img !== undefined && e.foundryImg === undefined) e.foundryImg = side.img;
  }

  const isSpell = kind === 'spell';
  const entries = JSON.stringify(e.entries ?? []);
  const damage = [...entries.matchAll(/\{@damage\s+([^}|]+)/g)].map((m) =>
    normalizeFormula(m[1]),
  );

  const level = isSpell && typeof e.level === 'number' ? e.level : undefined;
  const hasHigher = Array.isArray(e.entriesHigherLevel)
    ? e.entriesHigherLevel.length > 0
    : !!e.entriesHigherLevel;
  // Most upcasts only add targets. Scaling is stated only for a spell with
  // damage or healing that could scale, or Bless would read as missing it.
  const higher = JSON.stringify(e.entriesHigherLevel ?? []);
  const canScale =
    /\{@(?:damage|scaledamage|scaledice|dice)\s/.test(higher) ||
    (Array.isArray(e.damageInflict) && e.damageInflict.length > 0);
  const scales =
    isSpell && level !== undefined && level >= 1 && canScale
      ? hasHigher || entries.includes('{@scaledamage')
      : undefined;

  const time = Array.isArray(e.time) ? e.time[0] : undefined;
  // A feat has no activation of its own; like the bridge, read its first
  // activity's, where side data leaves out what equals dnd5e's blank: 1 action.
  const firstAct = kind === 'feat' && Array.isArray(e.foundryActivities) ? e.foundryActivities[0] : undefined;
  const act: Obj | undefined = isObj(firstAct) ? (isObj(firstAct.activation) ? firstAct.activation : {}) : undefined;
  const durations: Obj[] = Array.isArray(e.duration) ? e.duration : [];

  const codes = (Array.isArray(e.property) ? e.property : [])
    .map(propertyCode)
    .filter(Boolean);
  const properties = sortedUnique(
    codes.filter((c: string) => c in ITEM_PROPERTIES).map((c: string) => ITEM_PROPERTIES[c as keyof typeof ITEM_PROPERTIES]),
  );
  const unmapped = sortedUnique(codes.filter((c: string) => !(c in ITEM_PROPERTIES)));

  const isItem = kind === 'item';
  const dmgType = DAMAGE_TYPES[e.dmgType as keyof typeof DAMAGE_TYPES];
  const baseFormula = e.dmg1 ? normalizeFormula(e.dmg1) : '';
  const img = typeof e.foundryImg === 'string' ? e.foundryImg.trim() : undefined;
  const system: Obj = e.foundrySystem ?? {};

  return {
    img: img === undefined ? undefined : PLACEHOLDER_IMGS.includes(img) ? '' : img,
    level,
    school: isSpell && e.school ? SCHOOLS[e.school as keyof typeof SCHOOLS] : undefined,
    activation:
      isSpell && time
        ? `${time.unit}:${time.number}`
        : act
          ? `${act.type ?? 'action'}:${act.value ?? 1}`
          : undefined,
    range: isSpell ? readRange(e.range) : undefined,
    duration: isSpell ? readDuration(durations[0]) : undefined,
    // No duration stated means concentration is unstated, not "no".
    concentration:
      isSpell && durations.length ? durations.some((d) => d?.concentration) : undefined,
    damage: sortedUnique(damage),
    textDamage: [],
    damageTypes: sortedUnique(Array.isArray(e.damageInflict) ? e.damageInflict : []),
    saves: sortedUnique(
      (Array.isArray(e.savingThrow) ? e.savingThrow : []).map(
        (s: string) => ABILITIES[s as keyof typeof ABILITIES] ?? s,
      ),
    ),
    scales,
    activities: readActivityTypes(e.foundryActivities),
    properties: Array.isArray(system.properties)
      ? sortedUnique(system.properties)
      : properties,
    systemProperties: Array.isArray(system.properties) ? true : undefined,
    unmapped,
    rarity: isItem ? readRarity(e.rarity) : undefined,
    // Only an explicit `reqAttune: false` states "no"; absent says nothing.
    attunement: isItem && e.reqAttune !== undefined ? !!e.reqAttune : undefined,
    magicalBonus: isItem ? readNumber(e.bonusWeapon ?? e.bonusAc) : undefined,
    baseDamage:
      isItem && baseFormula
        ? dmgType
          ? `${baseFormula} ${dmgType}`
          : baseFormula
        : undefined,
    versatile: isItem && e.dmg2 ? normalizeFormula(e.dmg2) : undefined,
    uses: formatUses(system.uses),
  };
}

// --- comparing ---------------------------------------------------------------

const ROW_ORDER: Record<Kind, FactKey[]> = {
  spell: [
    'level',
    'school',
    'activation',
    'range',
    'duration',
    'concentration',
    'damage',
    'damageTypes',
    'saves',
    'scales',
    'activities',
    'img',
  ],
  item: [
    'rarity',
    'attunement',
    'magicalBonus',
    'baseDamage',
    'versatile',
    'properties',
    'unmapped',
    'damage',
    'damageTypes',
    'saves',
    'uses',
    'activities',
    'img',
  ],
  feat: ['activation', 'damage', 'damageTypes', 'saves', 'uses', 'activities', 'img'],
};

const TAKES: Partial<Record<FactKey, TakeKey>> = {
  img: 'img',
  damage: 'activities',
  damageTypes: 'activities',
  saves: 'activities',
  scales: 'activities',
  activities: 'activities',
  properties: 'system:properties',
  baseDamage: 'system:damage.base',
  versatile: 'system:damage.versatile',
  uses: 'system:uses',
};

/** The dnd5e property keys a file's `property` codes can map to. */
const EXPRESSIBLE = new Set<string>(Object.values(ITEM_PROPERTIES));

type Value = Facts[FactKey];

const isEmpty = (v: Value): boolean =>
  v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

function show(v: Value): string {
  if (v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

const sameValue = (a: Value, b: Value): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** How damage stands: formulas only an inline roll carries are `textOnly`. */
function damageStatus(file: string[], foundry: Facts): FactStatus {
  const inActivities = new Set(foundry.damage);
  const inText = new Set(foundry.textDamage);
  if (file.some((f) => !inActivities.has(f) && !inText.has(f))) return 'missing';
  if (file.some((f) => !inActivities.has(f))) return 'textOnly';
  if (foundry.damage.some((f) => !file.includes(f))) return 'differs';
  return 'same';
}

/**
 * Each fact of the kind's list as a row, in a fixed order. A fact neither
 * side states makes no row.
 */
export function compareFacts(file: Facts, foundry: Facts, type: string): FactRow[] {
  const rows: FactRow[] = [];

  for (const fact of ROW_ORDER[kindOf(type)]) {
    let f: Value = file[fact];
    let c: Value = foundry[fact];
    // A file's property codes can't say `mgc` and the like, so leave out the
    // Foundry keys they can't express, unless the file states dnd5e keys itself.
    if (fact === 'properties' && !file.systemProperties) {
      c = foundry.properties.filter((p) => EXPRESSIBLE.has(p));
    }
    // `false` against nothing says nothing: "not attuned" isn't a stated fact.
    if (f === false && c === undefined) f = undefined;
    if (c === false && f === undefined) c = undefined;
    // Damage only in the description still counts as the copy stating it.
    const cEmpty = fact === 'damage' ? isEmpty(c) && foundry.textDamage.length === 0 : isEmpty(c);

    let status: FactStatus;
    if (fact === 'unmapped') {
      if (isEmpty(f)) continue;
      status = 'noEquivalent';
    } else if (isEmpty(f)) {
      if (isEmpty(c)) continue;
      status = 'foundryOnly';
    } else if (cEmpty) {
      status = 'missing';
    } else if (fact === 'damage') {
      status = damageStatus(file.damage, foundry);
    } else if (fact === 'scales' && f === true && c === false) {
      status = 'missing';
    } else {
      status = sameValue(f, c) ? 'same' : 'differs';
    }

    let foundryText = show(c);
    if (fact === 'damage' && status === 'textOnly') {
      const text = foundry.textDamage.filter((x) => !foundry.damage.includes(x));
      foundryText = [...foundry.damage, ...text.map((x) => `${x} (in description)`)].join(', ');
    }

    const row: FactRow = { fact, file: show(f), foundry: foundryText, status };
    const take = TAKES[fact];
    // A fix made in Foundry can sit where no fact shows it (effects, targets),
    // so a copy's activities can always be taken.
    const always = fact === 'activities' && !!foundry.activities?.length;
    // Art or a system value Foundry lacks would only blank the file's.
    const blanks = status === 'missing' && take !== 'activities';
    if (take && (always || (status !== 'same' && status !== 'noEquivalent' && !blanks)))
      row.take = take;
    rows.push(row);
  }

  return rows;
}

/** Copies with identical facts, in the order the first of each was seen. */
export function groupCopies(copies: CopyMatch[]): CopyGroup[] {
  const groups = new Map<string, CopyGroup>();
  for (const copy of copies) {
    const key = JSON.stringify(copy.facts);
    const group = groups.get(key);
    if (group) group.copies.push(copy);
    else groups.set(key, { key, copies: [copy] });
  }
  return [...groups.values()];
}
