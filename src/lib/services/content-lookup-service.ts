/**
 * services/content-lookup-service.ts — find entries by name, and read one,
 * across the official data, every homebrew file and the open one. What an
 * agent's find_content and read_entry tools answer from (lib/agent-tools.ts).
 */
import { buildLocalIndex, type LinkIndex } from '#lib/engine/audit/index.ts';
import type { Entity } from '#lib/engine/types.ts';
import { getBrewCorpus } from './brew-check-service.ts';
import { getDataSource } from './datasource.ts';
import { getLinkIndex } from './link-service.ts';

type Doc = Record<string, unknown>;

export interface ContentMatch {
  type: string;
  /** Lowercase, as the index keeps it; links don't mind the case. */
  name: string;
  source: string;
}

const MAX_MATCHES = 40;

/** Names holding `part` (any case), exact ones first, then the shortest. */
export async function findContent(
  part: string,
  type: string | undefined,
  doc: Doc | null,
  index?: LinkIndex,
): Promise<{ matches: ContentMatch[]; more: number }> {
  const want = part.trim().toLowerCase();
  const found = new Map<string, ContentMatch>();
  const indexes = [...(doc ? [buildLocalIndex(doc)] : []), index ?? (await getLinkIndex())];
  for (const idx of indexes)
    for (const [prop, names] of idx.sourcesByName) {
      if (type && prop !== type) continue;
      for (const [name, sources] of names)
        if (name.includes(want))
          for (const source of sources) {
            const key = `${prop}|${name}|${source}`.toLowerCase();
            if (!found.has(key)) found.set(key, { type: prop, name, source });
          }
    }
  const all = [...found.values()].sort(
    (a, b) =>
      Number(b.name === want) - Number(a.name === want) ||
      a.name.length - b.name.length ||
      a.name.localeCompare(b.name),
  );
  return { matches: all.slice(0, MAX_MATCHES), more: Math.max(0, all.length - MAX_MATCHES) };
}

/** One entry's JSON: the open file's first, then other homebrew's, then the official one. */
export async function readContent(
  type: string,
  name: string,
  source: string | undefined,
  doc: Doc | null,
): Promise<Entity | null> {
  const same = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();
  const inList = (list: unknown): Entity | undefined =>
    Array.isArray(list)
      ? (list as Entity[]).find((e) => same(e?.name, name) && (!source || same(e.source, source)))
      : undefined;
  const open = inList(doc?.[type]);
  if (open) return open;
  for (const { doc: brew } of await getBrewCorpus()) {
    const hit = inList(brew[type]);
    if (hit) return hit;
  }
  return inList(await getDataSource().getOfficial(type).catch(() => [])) ?? null;
}
