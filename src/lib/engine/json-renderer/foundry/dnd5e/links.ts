// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/links.ts — finding an item in the world's compendia.
 *
 * INTENT
 *   dnd5e's monsters link to the system's own spells and gear (decision 38).
 *   The bridge reports every item in the world's Item compendia
 *   (`world.compendium`); this finds one by type and name, preferring the
 *   export's rules version, then a system's compendium over a module's,
 *   then a module's over the world's.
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
  const found =
    map.get(`${type}|${norm(name)}`) ??
    map.get(`${type}|${norm(name.replace(/^[^\s']+['’]s\s+/, ''))}`);
  if (!found?.length) return undefined;
  const score = (e: CompendiumEntry) =>
    (e.rules && e.rules !== ctx.rules ? 10 : 0) +
    (RANK[e.packageType ?? ''] ?? 3);
  return [...found].sort((a, b) => score(a) - score(b))[0];
}

/** Whether references link to compendia (the default) or are copied. */
export const linksOn = (ctx: FoundryExportContext) =>
  (ctx.references ?? 'links') === 'links';
