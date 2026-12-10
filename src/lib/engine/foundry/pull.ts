/**
 * engine/foundry/pull.ts — write the chosen parts of a Foundry copy into an
 * entry's foundry fields.
 *
 * INTENT
 *   Foundry → file only. Takes what the compare pane picked (art, activities,
 *   `system` values) and returns the entry with `foundryImg`, `foundryActivities`,
 *   `foundryEffects` and `foundrySystem` set. Pure: the caller turns the new
 *   entry into one editor change (parser-controller `replaceEntity`).
 *
 *   Class and subclass features can't carry activities, effects or `system`:
 *   the schema puts those in a top-level `foundryClassFeature` /
 *   `foundrySubclassFeature` record keyed like the feature. `pullIntoFile`
 *   writes that record; their art stays on the feature as `foundryImg`.
 */
import { isObj, type Obj } from '../../util.ts';
import { getEntityKey } from '../merge/copy.ts';
import type { DehydratedCopy, SystemPath } from './types.ts';
import { isPortableImg } from '../../../../foundry-homebrew-bridge/scripts/lib/vocab.js';

// The bridge drops activity and effect art by the same rule, so one copy serves both.
export { isPortableImg };

/** What the pane asked to take. */
export interface Picks {
  img: boolean;
  activities: boolean;
  system: SystemPath[];
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

/**
 * The effects the old activities apply, directly or as a rider of an applied
 * effect. Anything else on the entry is a passive effect, and stays.
 */
function appliedEffectIds(activities: unknown): Set<string> {
  const ids = new Set<string>();
  const add = (e: Obj) => {
    if (typeof e.foundryId === 'string') ids.add(e.foundryId);
  };
  for (const a of list(activities))
    for (const ref of list(a.effects)) {
      add(ref);
      if (isObj(ref.riders)) list(ref.riders.effect).forEach(add);
    }
  return ids;
}

/** `damage.base` → `{ damage: { base: value } }`, merged into `target`. */
function setPath(target: Obj, path: string, value: unknown): void {
  const keys = path.split('.');
  let at = target;
  for (const k of keys.slice(0, -1)) {
    if (!isObj(at[k])) at[k] = {};
    at = at[k] as Obj;
  }
  at[keys[keys.length - 1]] = value;
}

/**
 * The entry with the picks written in. Existing keys keep their place and new
 * `foundry*` keys go last. Throws, with the reason, when a pick can't be taken.
 * `changed` lists the `foundry*` keys written or removed.
 */
export function pullIntoEntity(
  entity: Obj,
  copy: DehydratedCopy,
  picks: Picks,
): { entity: Obj; changed: string[] } {
  const out: Obj = { ...entity };
  const changed: string[] = [];

  if (picks.img) {
    if (!isPortableImg(copy.img))
      throw new Error(
        `Art at "${copy.img}" can't be taken: only icons/, systems/dnd5e/ and web addresses work in every install.`,
      );
    out.foundryImg = copy.img;
    changed.push('foundryImg');
  }

  if (picks.activities) {
    if (copy.blocked.length)
      throw new Error(
        `Activities can't be taken: ${copy.blocked.map((b) => `${b.activity}: ${b.reason}`).join('; ')}`,
      );
    const applied = appliedEffectIds(entity.foundryActivities);
    const incoming = new Set(copy.effects.map((e) => e.foundryId));
    const kept = list(entity.foundryEffects).filter(
      (e) =>
        !applied.has(e.foundryId as string) &&
        !incoming.has(e.foundryId as string),
    );
    const effects = [...kept, ...clone(copy.effects)];

    out.foundryActivities = clone(copy.activities);
    changed.push('foundryActivities');
    if (effects.length) {
      out.foundryEffects = effects;
      changed.push('foundryEffects');
    } else if ('foundryEffects' in out) {
      delete out.foundryEffects;
      changed.push('foundryEffects');
    }
  }

  if (picks.system.length) {
    const system: Obj = isObj(entity.foundrySystem)
      ? clone(entity.foundrySystem)
      : {};
    for (const path of picks.system) {
      if (!(path in copy.system))
        throw new Error(`The copy has no "${path}" to take.`);
      const value = clone(copy.system[path]);
      // Spent uses are one sheet's; every import should start fresh.
      if (path === 'uses' && isObj(value)) delete value.spent;
      setPath(system, path, value);
    }
    out.foundrySystem = system;
    changed.push('foundrySystem');
  }

  return { entity: out, changed };
}

/** Where a type keeps its Foundry side data, when it isn't the entry itself. */
export const SIDE_PROPS: Readonly<Record<string, string>> = {
  classFeature: 'foundryClassFeature',
  subclassFeature: 'foundrySubclassFeature',
};

// The keys a side record needs to name its feature (schema `required`).
const IDENTITY: Record<string, string[]> = {
  classFeature: ['name', 'source', 'className', 'classSource', 'level'],
  subclassFeature: [
    'name',
    'source',
    'className',
    'classSource',
    'level',
    'subclassShortName',
    'subclassSource',
  ],
};

// Side record key ↔ the entry field pullIntoEntity writes.
const SIDE_KEYS = [
  ['activities', 'foundryActivities'],
  ['effects', 'foundryEffects'],
  ['system', 'foundrySystem'],
] as const;

/** The feature's side record in `doc`, if the file has one. */
export function sideRecord(entity: Obj, type: string, doc: Obj): Obj | undefined {
  const prop = SIDE_PROPS[type];
  if (!prop) return undefined;
  const key = getEntityKey(entity, type);
  return list(doc[prop]).find((r) => getEntityKey(r, type) === key);
}

/**
 * `pullIntoEntity` for any type: a class or subclass feature gets its art on
 * the entry and the rest in its side record, which is returned for the caller
 * to write beside the entry. A second pull builds on the record already there.
 */
export function pullIntoFile(
  entity: Obj,
  type: string,
  doc: Obj,
  copy: DehydratedCopy,
  picks: Picks,
): { entity: Obj; side?: { prop: string; record: Obj }; changed: string[] } {
  const prop = SIDE_PROPS[type];
  if (!prop || (!picks.activities && !picks.system.length))
    return pullIntoEntity(entity, copy, picks);

  const art = pullIntoEntity(entity, copy, { img: picks.img, activities: false, system: [] });
  const old = sideRecord(entity, type, doc);
  const record: Obj = old
    ? clone(old)
    : Object.fromEntries(IDENTITY[type].filter((k) => k in entity).map((k) => [k, entity[k]]));
  const view: Obj = {};
  for (const [side, field] of SIDE_KEYS) if (side in record) view[field] = record[side];
  const pulled = pullIntoEntity(view, copy, { img: false, activities: picks.activities, system: picks.system });
  for (const [side, field] of SIDE_KEYS) {
    if (field in pulled.entity) record[side] = pulled.entity[field];
    else delete record[side];
  }
  const changed = SIDE_KEYS.filter(([, field]) => pulled.changed.includes(field)).map(
    ([side]) => `${prop} ${side}`,
  );
  return { entity: art.entity, side: { prop, record }, changed: [...art.changed, ...changed] };
}
