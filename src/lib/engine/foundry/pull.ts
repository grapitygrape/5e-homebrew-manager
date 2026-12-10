/**
 * engine/foundry/pull.ts — write the chosen parts of a Foundry copy into an
 * entry's foundry fields.
 *
 * INTENT
 *   Foundry → file only. Takes what the compare pane picked (art, activities,
 *   `system` values) and returns the entry with `foundryImg`, `foundryActivities`,
 *   `foundryEffects` and `foundrySystem` set. Pure: the caller turns the new
 *   entry into one editor change (parser-controller `replaceEntity`).
 */
import { isObj, type Obj } from '../../util.ts';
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
        `Art at "${copy.img}" can't be taken: only icons/ and systems/dnd5e/ paths exist in every install.`,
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
