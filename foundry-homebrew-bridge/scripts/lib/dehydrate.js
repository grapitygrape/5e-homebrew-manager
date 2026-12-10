/**
 * lib/dehydrate.js — turns a Foundry item's activities and effects into the
 * sparse "side data" Plutonium reads from an entry's `foundryActivities` and
 * `foundryEffects`: only what differs from dnd5e's blank activity, with links
 * between activities and effects written as `{ foundryId }`.
 *
 * PURE: takes `toObject()` data and returns plain data, no Foundry globals. The
 * caller (the bridge) supplies the blank activity of each type and the
 * `@tag[Name|Source]` for each UUID, since both need Foundry to work out.
 *
 * Plutonium pads `foundryId` to 16 characters itself, so the Foundry `_id` is
 * used as it is. It only resolves tags for a cast activity's `spell.uuid` and a
 * summon activity's `profiles[].uuid`; any other UUID can't travel in a file
 * and blocks taking the activities.
 */

import { isPortableImg } from './vocab.js';

/** Blocks of an activity that, with `override: false`, repeat the item's when the item has them. */
const INHERITED_BLOCKS = ['activation', 'duration', 'range', 'target'];

/** Consumption types whose `target` is another item's id (dnd5e ConsumptionTargetData). */
const ITEM_TARGETS = new Set(['itemUses', 'material']);

/** What an effect keeps as it is; the rest is Foundry housekeeping. */
const EFFECT_KEYS = ['name', 'img', 'duration', 'statuses', 'description'];

/** @param {unknown} v @returns {v is Record<string, any>} */
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** @param {unknown} value */
const list = (value) => (value ? [...value] : []);

/** Deep equality for JSON-shaped data. */
function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return false;
}

/**
 * A deep diff: what `value` says that `blank` doesn't. Objects recurse and an
 * empty result is `undefined`. Arrays and primitives are kept whole when they
 * differ, since a half-kept array would mean something else.
 * @param {unknown} value
 * @param {unknown} blank
 * @returns {unknown}
 */
export function sparse(value, blank) {
  if (isPlainObject(value)) {
    const base = isPlainObject(blank) ? blank : {};
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const key of Object.keys(value)) {
      const kept = sparse(value[key], base[key]);
      if (kept !== undefined) out[key] = kept;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return deepEqual(value, blank) ? undefined : value;
}

/** Drops null, empty arrays and empty objects, so a default link reads as nothing. */
function prune(value) {
  if (Array.isArray(value)) return value.length ? value : undefined;
  if (isPlainObject(value)) {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const kept = prune(v);
      if (kept !== undefined) out[k] = kept;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return value === null ? undefined : value;
}

/** An element's empty values: nothing a hydrated default wouldn't give back. */
const isEmptyValue = (v) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (isPlainObject(v) && !Object.keys(v).length);

/**
 * Foundry's full shape inside an array element: its `_id` and every blank
 * field. Plutonium fills dnd5e's defaults back in, and the brew schema rejects
 * an empty `types` or a null `level.min`. An element that empties out stays,
 * since an empty summon profile still means one profile. Arrays of primitives
 * (`save.ability`) are values, and are left alone.
 * @param {unknown} value
 * @returns {unknown}
 */
function leanElements(value) {
  if (Array.isArray(value)) {
    return value.map((el) => (isPlainObject(el) ? leanElement(el) : leanElements(el)));
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, leanElements(v)]));
  }
  return value;
}

/** @param {Record<string, any>} element */
function leanElement(element) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [key, v] of Object.entries(element)) {
    if (key === '_id') continue;
    const lean = Array.isArray(v) || isPlainObject(v) ? leanElements(v) : v;
    const kept = isPlainObject(lean) ? leanElement(lean) : lean;
    if (!isEmptyValue(kept)) out[key] = kept;
  }
  return out;
}

/** @param {any} activity */
const activityName = (activity) => activity.name || activity.type;

/**
 * Activities as a list: dnd5e's `toObject()` keys them by id, a caller may
 * pass an array. Object order is the activities' order.
 * @param {object[] | Record<string, any>} activities
 * @returns {any[]}
 */
function toList(activities) {
  if (Array.isArray(activities)) return activities;
  return Object.entries(activities ?? {}).map(([id, a]) => ({ ...a, _id: a._id ?? id }));
}

/**
 * Every UUID the activities hold, with where it sits. Only a cast activity's
 * `spell.uuid` and a summon's `profiles[].uuid` can be turned into a tag; the
 * rest, and `riders.item`, are listed so the caller can block on them.
 * @param {object[] | Record<string, any>} activities
 * @returns {{ uuid: string, path: string, activity: string }[]}
 */
export function activityRefs(activities) {
  /** @type {{ uuid: string, path: string, activity: string }[]} */
  const refs = [];
  for (const activity of toList(activities)) {
    const name = activityName(activity);
    /** @param {unknown} node @param {(string | number)[]} parts */
    const walk = (node, parts) => {
      if (Array.isArray(node) || node instanceof Set) {
        const items = [...node];
        const isItemRider = parts.at(-1) === 'item' && parts.at(-2) === 'riders';
        items.forEach((item, i) => {
          if (isItemRider && typeof item === 'string' && item) {
            refs.push({ uuid: item, path: [...parts, i].join('.'), activity: name });
          } else {
            walk(item, [...parts, i]);
          }
        });
      } else if (isPlainObject(node)) {
        for (const [key, child] of Object.entries(node)) {
          if (key === 'uuid' && typeof child === 'string' && child) {
            refs.push({ uuid: child, path: [...parts, key].join('.'), activity: name });
          } else {
            walk(child, [...parts, key]);
          }
        }
      }
    };
    walk(activity, []);
  }
  return refs;
}

/** Can a ref at `path` in an activity of `type` become a `@tag[…]`? */
function isConvertible(type, path) {
  return (type === 'cast' && path === 'spell.uuid') || (type === 'summon' && /^profiles\.\d+\.uuid$/.test(path));
}

/** An effect link on an activity, as `{ foundryId, ...rest }`. */
function dehydrateLink(link) {
  const { _id, riders, onSave, ...rest } = link;
  /** @type {Record<string, unknown>} */
  const out = { foundryId: _id };
  if (onSave) out.onSave = true;
  Object.assign(out, prune(rest));
  const ids = (key) => list(riders?.[key]).map((id) => ({ foundryId: id }));
  const kept = prune({ activity: ids('activity'), effect: ids('effect'), item: list(riders?.item) });
  if (kept) out.riders = kept;
  return out;
}

/**
 * One activity as side data, plus what stops it being taken.
 * @param {any} activity
 * @param {Record<string, any>} blanks
 * @param {Record<string, string | null>} tags
 * @param {Set<string>} referenced ids another activity or rider points at
 * @param {{ activity: string, reason: string }[]} blocked
 */
function dehydrateActivity(activity, blanks, tags, referenced, blocked, itemSystem, refImgs) {
  const name = activityName(activity);
  const blank = blanks[activity.type];
  if (!blank) blocked.push({ activity: name, reason: `dnd5e has no ${activity.type} activity here` });

  /** @type {any} */
  const out = { ...(/** @type {any} */ (sparse(activity, blank ?? {})) ?? {}), type: activity.type };
  delete out._id;
  delete out.sort;
  if (!out.flags || !Object.keys(out.flags).length) delete out.flags;
  // Only a block the item has is inherited (dnd5e's canOverride): a spell's
  // activation, a weapon's range. A feat has none, so its activities keep theirs.
  for (const key of INHERITED_BLOCKS) {
    if (activity[key]?.override === false && isPlainObject(itemSystem?.[key])) delete out[key];
  }
  // `description.value` is the world's prose, and the schema types
  // `description` as a string, so only the chat flavor goes, as a dotted key.
  delete out.description;
  const flavor = activity.description?.chatFlavor;
  if (typeof flavor === 'string' && flavor.trim()) out['description.chatFlavor'] = flavor;
  // Spent uses are one sheet's; every import should start fresh.
  if (isPlainObject(out.uses)) {
    delete out.uses.spent;
    if (!Object.keys(out.uses).length) delete out.uses;
  }
  // An item to consume, named by its id on one actor, means nothing elsewhere.
  list(activity.consumption?.targets).forEach((t, i) => {
    if (ITEM_TARGETS.has(t?.type) && typeof t.target === 'string' && t.target) {
      blocked.push({ activity: name, reason: `consumption.targets.${i}.target points at another item on its sheet` });
    }
  });
  if (referenced.has(activity._id)) out.foundryId = activity._id;

  if (Array.isArray(activity.effects) && activity.effects.length) {
    out.effects = activity.effects.map(dehydrateLink);
  }
  if (activity.type === 'forward' && activity.activity?.id) {
    out.activity = { ...out.activity, foundryId: activity.activity.id };
    delete out.activity.id;
  }

  /** @type {Map<string, string>} */
  const replaced = new Map();
  for (const ref of activityRefs([activity])) {
    const tag = tags[ref.uuid];
    if (isConvertible(activity.type, ref.path) && typeof tag === 'string' && tag) {
      replaced.set(ref.path, tag);
    } else if (isConvertible(activity.type, ref.path) && activity.type === 'summon') {
      blocked.push({ activity: name, reason: 'points at an actor with no 5etools source' });
    } else {
      blocked.push({ activity: name, reason: `${ref.path} points at a document with no 5etools source` });
    }
  }
  if (replaced.has('spell.uuid')) out.spell = { ...out.spell, uuid: replaced.get('spell.uuid') };
  // dnd5e draws a cast activity with its spell's art, but Plutonium gives one
  // with no art of its own the plain cast icon; so name the spell's art here.
  const spellImg = refImgs?.[activity.spell?.uuid];
  if (activity.type === 'cast' && !out.img && typeof spellImg === 'string' && isPortableImg(spellImg)) {
    out.img = spellImg;
  }
  if (Array.isArray(out.profiles)) {
    out.profiles = out.profiles.map((p, i) =>
      replaced.has(`profiles.${i}.uuid`) ? { ...p, uuid: replaced.get(`profiles.${i}.uuid`) } : p,
    );
  }
  const { effects: links, ...fields } = out;
  return { ...(/** @type {any} */ (leanElements(fields))), ...(links ? { effects: links } : {}) };
}

/**
 * A change row as Plutonium reads it. Foundry 14 calls the mode `type`.
 * The schema requires `value` even when empty, and types `priority` and
 * `phase` so a null one can't stay.
 * @param {Record<string, any>} row
 */
function dehydrateChange(row) {
  /** @type {Record<string, unknown>} */
  const out = { key: row.key, mode: row.mode ?? row.type, value: 'value' in row ? row.value : '' };
  if (row.priority !== null && row.priority !== undefined) out.priority = row.priority;
  if (typeof row.phase === 'string' && row.phase) out.phase = row.phase;
  return out;
}

/** An effect as side data: what Plutonium reads, plus its `foundryId`. */
function dehydrateEffect(effect) {
  /** @type {Record<string, unknown>} */
  const out = { foundryId: effect._id };
  for (const key of EFFECT_KEYS) {
    const value = effect[key];
    if (value !== undefined && value !== null) out[key] = value instanceof Set ? [...value] : value;
  }
  // The schema only takes `true` here, and Plutonium reads absent as false.
  if (effect.disabled === true) out.disabled = true;
  if (effect.transfer === true) out.transfer = true;
  if (effect.type === 'enchantment') out.type = 'enchantment';
  if (effect.flags && Object.keys(effect.flags).length) out.flags = effect.flags;
  const lean = /** @type {Record<string, unknown>} */ (leanElements(out));
  // Foundry 13 keeps the rows on the effect, Foundry 14 under `system`.
  const changes = effect.changes ?? effect.system?.changes;
  if (Array.isArray(changes)) lean.changes = changes.filter(isPlainObject).map(dehydrateChange);
  return lean;
}

/**
 * Whole activities as dnd5e shows them: a block the activity doesn't override
 * takes the item's values, as dnd5e's prepareFinalData does, rather than the
 * stale ones stored on the activity.
 * @param {object[] | Record<string, object>} activities
 * @param {Record<string, any> | undefined} itemSystem
 * @returns {any[]}
 */
export function withItemBlocks(activities, itemSystem) {
  return toList(activities).map((activity) => {
    const out = { ...activity };
    for (const key of INHERITED_BLOCKS) {
      if (isPlainObject(out[key]) && !out[key].override && isPlainObject(itemSystem?.[key])) {
        out[key] = { ...out[key], ...itemSystem[key] };
      }
    }
    return out;
  });
}

/**
 * A copy's activities and effects as Plutonium side data. Effects no activity
 * applies are left out: they belong to the item, not to its activities.
 * `img` and `system` are filled by the caller.
 * @param {{
 *   activities: object[] | Record<string, object>,
 *   effects: any[],
 *   blanks: Record<string, object>,
 *   tags: Record<string, string | null>,
 *   itemSystem?: Record<string, any>,
 *   refImgs?: Record<string, string>,
 * }} input `blanks` by activity type; `tags` by UUID, null when no 5etools source;
 *   `itemSystem` the item's `system`, whose blocks an activity may inherit;
 *   `refImgs` the art of each referenced document, by UUID
 * @returns {{ activities: any[], effects: any[], blocked: { activity: string, reason: string }[], droppedImages: number }}
 */
export function dehydrateCopy({ activities, effects, blanks, tags, itemSystem, refImgs }) {
  const acts = toList(activities);

  // Ids that something points at, which then need a foundryId to be found by.
  const referenced = new Set();
  const applied = new Set();
  for (const a of acts) {
    for (const link of list(a.effects)) {
      if (link._id) applied.add(link._id);
      for (const id of list(link.riders?.activity)) referenced.add(id);
      for (const id of list(link.riders?.effect)) applied.add(id);
    }
    if (a.type === 'forward' && a.activity?.id) referenced.add(a.activity.id);
  }

  /** @type {{ activity: string, reason: string }[]} */
  const blocked = [];
  // Art only one world has would break everywhere else. Without it Plutonium
  // uses the item's art, and dnd5e the activity type's.
  let droppedImages = 0;
  /** @param {Record<string, any>} out */
  const portable = (out) => {
    if (typeof out.img === 'string' && out.img && !isPortableImg(out.img)) {
      delete out.img;
      droppedImages++;
    }
    return out;
  };
  return {
    activities: acts.map((a) => portable(dehydrateActivity(a, blanks ?? {}, tags ?? {}, referenced, blocked, itemSystem, refImgs))),
    effects: list(effects)
      .filter((e) => applied.has(e._id))
      .map((e) => portable(dehydrateEffect(e))),
    blocked,
    droppedImages,
  };
}
