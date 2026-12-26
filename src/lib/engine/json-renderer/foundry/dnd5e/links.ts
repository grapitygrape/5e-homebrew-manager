// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/links.ts — finding an item in the world's compendia.
 *
 * INTENT
 *   dnd5e's monsters link to the system's own spells and gear (decision 38).
 *   The bridge reports every item in the world's Item compendia
 *   (`world.compendium`); this finds one by type and name, preferring a
 *   compendium's over one imported into the world's sidebar over one of the
 *   world's actors (`origin`, 2026-12-15: compendia are the source of
 *   truth, imports likely what's being worked on, actors hold overrides
 *   and fall behind; a copy of a compendium's actor before one made in the
 *   world, 2026-12-15), then the export's rules version, then an item on its
 *   own over a container's copy, then a system's compendium over a
 *   module's, then a module's over the world's.
 *
 *   A feat is only a general feat: an entry whose `subtype` says it's a
 *   class or monster feature of the same name doesn't match.
 *
 *   What the GM replaces (`world.replacements`, 2026-12-26) is linked to its
 *   replacement when that is there, and to the original when it isn't.
 */
import type {
  CompendiumEntry,
  ContentReplacement,
  FoundryExportContext,
} from './types.ts';

const norm = (s: string) =>
  s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

const RANK: Record<string, number> = { system: 0, module: 1, world: 2 };

/** Where an entry is, best first; an entry that doesn't say is a compendium's. */
const ORIGIN: Record<string, number> = { compendium: 0, world: 1, actor: 2 };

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

/** An entry a link lands on; `replaces` names the original it stands in for. */
export type LinkEntry = CompendiumEntry & { replaces?: string };

const rulesNamed = (ctx: FoundryExportContext, name: string) =>
  (ctx.world?.replacements ?? []).filter((r) => norm(r.name) === norm(name));

/** The GM's replacement for exactly this record. */
export const replacementNamed = (
  ctx: FoundryExportContext,
  name: string,
  source?: string,
): ContentReplacement | undefined =>
  source
    ? rulesNamed(ctx, name).find((r) => norm(r.source) === norm(source))
    : undefined;

/**
 * The GM's replacement for a record: by its name and source, else for the
 * world's entry `found` for it, else (the world has no entry) by its name.
 */
export function replacementOf(
  ctx: FoundryExportContext,
  name: string,
  source?: string,
  found?: CompendiumEntry,
): ContentReplacement | undefined {
  const exact = replacementNamed(ctx, name, source);
  if (exact || !found) return exact ?? rulesNamed(ctx, name)[0];
  return found.replaced == null
    ? undefined
    : ctx.world?.replacements?.[found.replaced];
}

/** Text that names the original, naming its replacement: "Fireball (at will)"
 * and "fireball" both, the second in lower case still. */
export function renamed(text: string, from: string, to: string): string {
  const e = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(
    new RegExp(`(?<![\\p{L}\\p{N}])${e}(?![\\p{L}\\p{N}])`, 'giu'),
    (m) => (m === m.toLowerCase() ? to.toLowerCase() : to),
  );
}

/** The level a spell is cast at: never below a replacement's own. */
export const castLevel = (
  level: number | null | undefined,
  linked?: { level?: number | null; replaces?: string },
): number | null =>
  linked?.replaces && level
    ? Math.max(level, linked.level ?? 0)
    : (level ?? (linked?.level || null));

/** The compendium item of `type` named `name`, or the GM's replacement for
 * it when the world has one, or undefined. */
export function findInCompendium(
  ctx: FoundryExportContext,
  type: string,
  name: string,
  source?: string,
): LinkEntry | undefined {
  const found = findNamed(ctx, type, name);
  const to = replacementOf(ctx, name, source, found)?.entry;
  const fits =
    to &&
    (to.type === type ||
      (GEAR_TYPES.includes(type) && GEAR_TYPES.includes(to.type)));
  return fits ? { ...to, replaces: found?.name ?? name } : found;
}

function findNamed(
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
  const matches = found?.filter(
    (e) => type !== 'feat' || !e.subtype || e.subtype === 'feat',
  );
  if (!matches?.length) return undefined;
  const score = (e: CompendiumEntry) =>
    (ORIGIN[e.origin ?? 'compendium'] ?? 2) * 100 +
    // Among the world's actors, a compendium's copy before a hand-made one.
    (e.origin === 'actor' && !e.copied ? 50 : 0) +
    (e.rules && e.rules !== ctx.rules ? 10 : 0) +
    (e.contained ? 5 : 0) +
    (RANK[e.packageType ?? ''] ?? 3);
  return [...matches].sort((a, b) => score(a) - score(b))[0];
}

/** A spell to link: its name, and its source where the record gives one. */
type SpellRef = { name: string; source?: string };

/**
 * The world's compendium spell. Read without a world (`everySpell`), any
 * spell the file doesn't hold itself counts as there, linked by its tag.
 */
export function findSpellInWorld(
  ctx: FoundryExportContext,
  { name, source }: SpellRef,
): LinkEntry | undefined {
  const found = findInCompendium(ctx, 'spell', name, source);
  if (found || !ctx.world?.everySpell) return found;
  if (source && ctx.hasRecord?.('spell', name, source)) return undefined;
  const level = ctx.findSpell?.(name, source || 'PHB')?.level;
  return {
    uuid: `@spell[${name}${source ? `|${source}` : ''}]`,
    name,
    type: 'spell',
    ...(typeof level === 'number' && { level }),
  };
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
export const findGear = (
  ctx: FoundryExportContext,
  name: string,
  source?: string,
) => {
  const by = (n: string) =>
    GEAR_TYPES.map((t) => findInCompendium(ctx, t, n, source)).find(Boolean);
  const found = [name, inverted(name), singular(name)]
    .filter((n): n is string => !!n)
    .map(by)
    .filter((e) => !!e);
  return (
    found.find((e) => e.replaces) ??
    found.find((e) => !e.rules || e.rules === ctx.rules) ??
    found[0]
  );
};

/** Whether references link to compendia (the default) or are copied. */
export const linksOn = (ctx: FoundryExportContext) =>
  (ctx.references ?? 'links') === 'links';
