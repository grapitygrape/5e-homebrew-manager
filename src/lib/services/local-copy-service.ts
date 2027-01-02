/**
 * services/local-copy-service.ts — the local entries Foundry documents could
 * be copies of, in the official data and every homebrew file, for Browse
 * Foundry's "Compare Foundry items to local content" (engine/foundry/site-check.ts).
 */
import { sourceNames } from '#lib/engine/foundry/candidates.ts';
import {
  localCopies,
  localLists,
  namesOf,
  type LocalCopy,
} from '#lib/engine/foundry/site-check.ts';
import type { CatalogRow } from '#lib/engine/foundry/types.ts';
import type { Entity } from '#lib/engine/types.ts';
import { normalizeName } from '../../../foundry-homebrew-bridge/scripts/lib/match.js';
import { getBrewCorpus } from './brew-check-service.ts';
import { getDataSource } from './datasource.ts';
import { resolvePreview } from './preview-service.ts';

/** A generic variant keeps its source in `inherits`. */
const sourceOf = (e: Entity): string => {
  const inherits = e.inherits as { source?: unknown } | undefined;
  const source = e.source ?? inherits?.source;
  return typeof source === 'string' ? source : '';
};

/** Official source ids and the books' full titles, which some modules record instead. */
async function officialTitles(): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  for (const list of ['book', 'adventure']) {
    const data = await getDataSource()
      .readDataFile(`${list}s.json`)
      .catch(() => null);
    const books = data?.[list];
    for (const b of Array.isArray(books) ? (books as Entity[]) : [])
      if (typeof b.source === 'string' && typeof b.name === 'string')
        titles.set(b.source.toLowerCase(), b.name);
  }
  return titles;
}

/** Each row's possible local copies, by uuid; empty when there are none. */
export async function findLocalCopies(
  rows: { row: CatalogRow; packageId: string }[],
): Promise<Record<string, LocalCopy[]>> {
  const lists = [...new Set(rows.flatMap(({ row }) => localLists(row)))];
  const wanted = new Set(rows.map(({ row }) => normalizeName(row.name)));
  const [brews, titles] = await Promise.all([
    getBrewCorpus(),
    officialTitles(),
  ]);

  // By list, then name: only the names asked for.
  const found = new Map<string, Map<string, LocalCopy[]>>();
  const add = (
    type: string,
    entity: Entity,
    names: string[],
    file?: string,
  ) => {
    const source = sourceOf(entity);
    const copy: LocalCopy = {
      type,
      name: String(entity.name),
      source,
      sourceNames: names,
      ...(file ? { file } : {}),
      entity,
    };
    const byName = found.get(type) ?? new Map<string, LocalCopy[]>();
    found.set(type, byName);
    for (const name of namesOf(entity))
      if (wanted.has(name))
        byName.set(name, [...(byName.get(name) ?? []), copy]);
  };
  for (const type of lists) {
    for (const { file, doc } of brews) {
      const list = doc[type];
      for (const e of Array.isArray(list) ? (list as Entity[]) : [])
        if (e?.name) add(type, e, sourceNames(doc, sourceOf(e)), file);
    }
    // Not caught: data that can't be read isn't "none found".
    for (const e of await getDataSource().getOfficial(type)) {
      if (!e?.name) continue;
      const source = sourceOf(e);
      const title = titles.get(source.toLowerCase());
      add(type, e, title ? [source, title] : [source]);
    }
  }

  return Object.fromEntries(
    rows.map(({ row, packageId }) => [
      row.uuid,
      localCopies(
        row,
        packageId,
        localLists(row).flatMap(
          (type) => found.get(type)?.get(normalizeName(row.name)) ?? [],
        ),
      ),
    ]),
  );
}

/** The copy with its `_copy` carried out, as the site shows it. */
export async function resolveLocalCopy(copy: LocalCopy): Promise<LocalCopy> {
  if (!copy.entity._copy) return copy;
  const { resolved } = await resolvePreview({
    type: copy.type,
    entity: copy.entity,
  });
  return { ...copy, entity: resolved };
}
