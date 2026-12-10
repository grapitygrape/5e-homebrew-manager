/**
 * compare.js — the Foundry-facing half of "compare one entry with its copies".
 *
 * `copies` finds every document in this world that looks like one homebrew
 * entry (packs and world items through the normal search, then items owned by
 * actors, which the search index never covers) and reads each one's facts.
 * `dehydrate` turns one copy's activities and effects into Plutonium side data.
 * The rules for both are pure and live in lib/facts.js and lib/dehydrate.js;
 * this file only reaches for the documents they need.
 */

import CONSTANTS from './constants.js';
import { runQuery } from './search.js';
import { factsFromFoundry } from './lib/facts.js';
import { activityRefs, dehydrateCopy } from './lib/dehydrate.js';
import { getPath, inspectDocument } from './lib/inspect.js';
import { normalizeName } from './lib/match.js';

const setting = (key) => game.settings.get(CONSTANTS.MODULE_ID, key);

/** The same options a `query` would carry, read from the module's settings. */
function queryOptions() {
  const read = (key, fallback) => {
    try {
      return setting(key) ?? fallback;
    } catch {
      return fallback;
    }
  };
  return {
    fuzzy: read(CONSTANTS.SETTINGS.FUZZY, true),
    fuzzyThreshold: read(CONSTANTS.SETTINGS.FUZZY_THRESHOLD, 0.72),
    maxMatches: read(CONSTANTS.SETTINGS.MAX_MATCHES, 8),
  };
}

/** The Plutonium import tag, trimmed to what the pane shows. */
function importTag(obj) {
  const tag = obj.flags?.plutonium;
  if (!tag) return undefined;
  const { source, hash, page } = tag;
  return { source, hash, page };
}

/** @param {object} match a search match @returns {import('../../src/lib/engine/foundry/types.ts').CopyWhere} */
function whereOf(match) {
  if (match.pack === 'world') return { kind: 'world', label: game.i18n.localize('HM-BRIDGE.world-items') };
  return { kind: 'compendium', label: match.packLabel };
}

/** @param {unknown} err */
const message = (err) => (err instanceof Error ? err.message : String(err));

/**
 * One copy that throws is reported beside the rest, not in place of them.
 * @param {{ candidate: object }} command
 * @returns {Promise<{ copies: object[], failures: object[] }>} CopyMatch[] and CopyFailure[]
 */
export async function runCopies({ candidate }) {
  const { results } = await runQuery({ candidates: [candidate], options: queryOptions() });
  const copies = [];
  const failures = [];

  for (const match of results[0]?.matches ?? []) {
    try {
      const doc = await fromUuid(match.uuid);
      if (!doc) continue;
      const obj = doc.toObject();
      copies.push({
        ...match,
        where: whereOf(match),
        importTag: importTag(obj),
        facts: factsFromFoundry(obj),
      });
    } catch (err) {
      failures.push({ name: match.name, where: whereOf(match), error: message(err) });
    }
  }

  // Items on actors are not in the index, and are where the Plutonium copies sit.
  const wanted = normalizeName(candidate.name);
  const expect = Array.isArray(candidate.expect) ? candidate.expect : [];
  for (const actor of game.actors) {
    for (const item of actor.items) {
      if (normalizeName(item.name) !== wanted) continue;
      if (expect.length && !expect.includes(item.type)) continue;
      const where = { kind: 'actor', label: actor.name, actor: { name: actor.name, type: actor.type } };
      try {
        const doc = await fromUuid(item.uuid);
        if (!doc) continue;
        const obj = doc.toObject();
        copies.push({
          uuid: doc.uuid,
          name: doc.name,
          docType: doc.type ?? '',
          pack: 'actor',
          packLabel: actor.name,
          matchKind: doc.name === candidate.name ? 'exact' : 'normalized',
          score: 1,
          typeMatch: true,
          ...inspectDocument(obj),
          where,
          importTag: importTag(obj),
          facts: factsFromFoundry(obj),
        });
      } catch (err) {
        failures.push({ name: item.name, where, error: message(err) });
      }
    }
  }

  return { copies, failures };
}

/** Activities as a list, whether `toObject()` gave an array or an object by id. */
function activityList(activities) {
  if (Array.isArray(activities)) return activities;
  return Object.values(activities ?? {});
}

/** `@spell[Name|Source]` for a document with a 5etools source, else null. */
function tagFor(ref) {
  const source = ref?.flags?.plutonium?.source;
  if (!source) return null;
  const kind = ref.documentName === 'Actor' ? 'creature' : ref.type === 'spell' ? 'spell' : 'item';
  return `@${kind}[${ref.name}|${source}]`;
}

/**
 * @param {{ uuid: string, system: string[] }} command
 * @returns {Promise<object>} DehydratedCopy
 */
export async function runDehydrate({ uuid, system }) {
  const doc = await fromUuid(String(uuid ?? ''));
  if (!doc) throw new Error(game.i18n.format('HM-BRIDGE.err-no-doc', { uuid }));
  const obj = doc.toObject();

  // dnd5e's own blank activity of each type, so only what differs is kept.
  const blanks = {};
  for (const type of new Set(activityList(obj.system?.activities).map((a) => a.type))) {
    try {
      const { documentClass } = CONFIG.DND5E.activityTypes[type];
      blanks[type] = new documentClass({ type }, { parent: doc.system }).toObject();
    } catch (err) {
      console.warn(`${CONSTANTS.MODULE_ID} | no blank ${type} activity`, err);
    }
  }

  const tags = {};
  for (const { uuid: refUuid } of activityRefs(obj.system?.activities)) {
    if (refUuid in tags) continue;
    tags[refUuid] = tagFor(await fromUuid(refUuid).catch(() => null));
  }

  const picked = {};
  for (const path of system ?? []) {
    const value = getPath(obj.system, path);
    if (value !== undefined) picked[path] = value;
  }

  return {
    ...dehydrateCopy({ activities: obj.system?.activities, effects: obj.effects, blanks, tags }),
    img: obj.img ?? '',
    system: picked,
  };
}
