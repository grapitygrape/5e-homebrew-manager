/**
 * lib/activity-profiles.js — a creatures list as the profiles of a dnd5e
 * transform or summon activity: one profile per creature, naming its Actor,
 * which is how an activity offers chosen creatures (its "direct" mode, an
 * empty `mode`). PURE; the Foundry calls are in ../list-send.js. The findings
 * behind this are in docs/LISTS-PLAN.md (finding 7 and task N3).
 */

/** A CR as a number: `1/4` is 0.25. Null when it isn't one. */
export function crNumber(cr) {
  const text = String(cr ?? '').trim();
  if (!text) return null;
  const [top, bottom] = text.split('/');
  const value = bottom === undefined ? Number(top) : Number(top) / Number(bottom);
  return Number.isFinite(value) ? value : null;
}

/**
 * The druid level a Wild Shape form of this CR opens at: the 2024 rules'
 * steps (CR ¼ from the start, ½ at level 4, 1 at level 8), and above CR 1
 * the Circle of the Moon's level ÷ 3. Null for no limit.
 */
export function wildShapeLevel(cr) {
  const value = crNumber(cr);
  if (value === null || value <= 0.25) return null;
  if (value <= 0.5) return 4;
  if (value <= 1) return 8;
  return Math.ceil(value * 3);
}

/** What a profile offers when it names no creature: a filter by CR and type. */
function filterName(profile) {
  if (profile.name) return profile.name;
  const types = [...(profile.types ?? [])].join(', ');
  const what = [profile.cr ? `CR ${profile.cr}` : '', types].filter(Boolean).join(' ');
  return what ? `Filter: ${what}` : 'Filter';
}

/**
 * An activity's profiles as the raw documents `readTargetDocs` takes. Each
 * is its creature with the profile's id (and, for a summon, its count); one
 * with no creature, or whose creature is gone, is a `filter`.
 * @param {object[]} profiles the activity's `profiles`, as plain data
 * @param {Map<string, object>} actors each profile uuid's Actor data
 */
export function profilesRaw(profiles, actors) {
  return profiles.map((profile) => {
    const actor = profile.uuid ? actors.get(profile.uuid) : null;
    if (!actor) return { id: profile._id, name: filterName(profile), type: 'filter' };
    const count = Number(profile.count);
    return {
      ...actor,
      id: profile._id,
      system: { ...actor.system, quantity: Number.isFinite(count) && count > 0 ? count : 1 },
    };
  });
}

/**
 * The profile for one creature. A summon's count is how many appear; a Wild
 * Shape form gets the druid level it opens at.
 * @param {'transform'|'summon'} type
 * @param {string} uuid the creature's Actor, in the world or a compendium
 * @param {{ quantity?: number, entry: { cr?: string } }} add the planned add
 * @param {string} [preset] the transform's preset
 * @returns {{ uuid: string, count?: string, level?: { min: number } }}
 */
export function profileFor(type, uuid, add, preset) {
  /** @type {{ uuid: string, count?: string, level?: { min: number } }} */
  const profile = { uuid };
  if (type === 'summon') profile.count = String(add.quantity ?? 1);
  const level = type === 'transform' && preset === 'wildshape' ? wildShapeLevel(add.entry.cr) : null;
  if (level !== null) profile.level = { min: level };
  return profile;
}

/**
 * An activity's profiles after a send: the removed ones gone, counts set, the
 * new ones at the end.
 * @param {object[]} profiles
 * @param {import('../../../src/lib/engine/foundry/types.ts').ListSendPlan} plan
 * @param {object[]} added profiles from `profileFor`
 */
export function applyProfilePlan(profiles, plan, added) {
  const gone = new Set(plan.remove.map((r) => r.id));
  const counts = new Map(plan.update.filter((u) => u.quantity !== undefined).map((u) => [u.id, u.quantity]));
  return [
    ...profiles
      .filter((profile) => !gone.has(profile._id))
      .map((profile) => (counts.has(profile._id) ? { ...profile, count: String(counts.get(profile._id)) } : profile)),
    ...added,
  ];
}
