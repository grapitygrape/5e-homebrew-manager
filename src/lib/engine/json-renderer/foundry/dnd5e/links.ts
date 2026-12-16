// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/links.ts — finding an item in the world's compendia.
 *
 * INTENT
 *   dnd5e's monsters link to the system's own spells and gear (decision 38).
 *   The bridge reports every item in the world's Item compendia
 *   (`world.compendium`); this finds one by type and name, preferring the
 *   export's rules version, then an item on its own over a container's copy,
 *   then a system's compendium over a module's, then a module's over the
 *   world's.
 */
import type { CompendiumEntry, FoundryExportContext } from './types.ts';

const norm = (s: string) =>
  s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

const RANK: Record<string, number> = { system: 0, module: 1, world: 2 };

const INDEX = new WeakMap<object, Map<string, CompendiumEntry[]>>();

function index(entries: CompendiumEntry[]) {
  let map = INDEX.get(entries);
  if (!map) {
    map = new Map();
    for (const e of entries) {
      const k = `${e.type}|${norm(e.name)}`;
      const list = map.get(k);
      if (list) list.push(e);
      else map.set(k, [e]);
    }
    INDEX.set(entries, map);
  }
  return map;
}

/** The compendium item of `type` named `name`, or undefined. */
export function findInCompendium(
  ctx: FoundryExportContext,
  type: string,
  name: string,
): CompendiumEntry | undefined {
  const entries = ctx.world?.compendium;
  if (!entries?.length) return undefined;
  const map = index(entries);
  // The SRD names some spells without their inventor ("X's Acid Arrow" is
  // "Acid Arrow" there).
  // A few take "Arcane" or "Arcanist's" in its place ("X's Hand" is
  // "Arcane Hand").
  const bare = name.replace(/^[^\s']+['’]s\s+/, '');
  const found =
    map.get(`${type}|${norm(name)}`) ??
    map.get(`${type}|${norm(bare)}`) ??
    (bare !== name
      ? (map.get(`${type}|${norm(`arcane ${bare}`)}`) ??
        map.get(`${type}|${norm(`arcanist's ${bare}`)}`))
      : undefined);
  if (!found?.length) return undefined;
  const score = (e: CompendiumEntry) =>
    (e.rules && e.rules !== ctx.rules ? 10 : 0) +
    (e.contained ? 5 : 0) +
    (RANK[e.packageType ?? ''] ?? 3);
  return [...found].sort((a, b) => score(a) - score(b))[0];
}

/** The gear item types a creature can carry. */
export const GEAR_TYPES = [
  'weapon',
  'equipment',
  'consumable',
  'tool',
  'loot',
  'container',
];

/** "Traveler's Clothes" as dnd5e's 2024 compendium names it: "Clothes, Traveler's". */
const inverted = (name: string) => {
  const m = /^(.+)\s+(\S+)$/.exec(name.trim());
  return m && !name.includes(',') ? `${m[2]}, ${m[1]}` : null;
};

/** "Arrows" as dnd5e's 2014 compendium names one: "Arrow". */
const singular = (name: string) =>
  /[^s]s$/i.test(name.trim()) ? name.trim().slice(0, -1) : null;

/** A piece of gear in the world's compendia, whatever its item type: by its
 * name, its name the other way round, or its name in the singular, the
 * first in the export's rules (else the first found). */
export const findGear = (ctx: FoundryExportContext, name: string) => {
  const by = (n: string) =>
    GEAR_TYPES.map((t) => findInCompendium(ctx, t, n)).find(Boolean);
  const found = [name, inverted(name), singular(name)]
    .filter((n): n is string => !!n)
    .map(by)
    .filter((e) => !!e);
  return found.find((e) => !e.rules || e.rules === ctx.rules) ?? found[0];
};

/** Whether references link to compendia (the default) or are copied. */
export const linksOn = (ctx: FoundryExportContext) =>
  (ctx.references ?? 'links') === 'links';
