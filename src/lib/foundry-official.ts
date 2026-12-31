/**
 * lib/foundry-official.ts: what a world's official classes grant, for a book
 * whose classes list official features (json-renderer's official-features.ts).
 * Reads the class documents they call for, and none for any other book.
 */
import {
  featuresNotInFile,
  isOfficialEntry,
  officialFeaturesFrom,
  type FoundryWorldInfo,
} from '#lib/engine/json-renderer/foundry/index.ts';
import type { readFoundryPack } from '#lib/api/index.ts';
import type { Obj } from '#lib/util.ts';

const low = (s: string): string => s.toLowerCase().trim();

export async function readOfficialFeatures(
  brew: Obj,
  clientId: string,
  world: FoundryWorldInfo,
  readPack: typeof readFoundryPack,
): Promise<NonNullable<FoundryWorldInfo['officialFeatures']>> {
  const owners = featuresNotInFile(brew);
  if (!owners.length) return [];
  const compendium = world.compendium ?? [];
  const isWanted = (type: string, name: string): boolean =>
    owners.some((o) =>
      o.subclass
        ? type === 'subclass' && ` ${low(name)} `.includes(` ${low(o.subclass)} `)
        : type === 'class' && low(name) === low(o.className),
    );
  const ids = new Map<string, string[]>();
  for (const e of compendium)
    if (isOfficialEntry(e) && isWanted(e.type, e.name)) {
      const [, scope, name, ...rest] = e.uuid.split('.');
      const pack = `${scope}.${name}`;
      ids.set(pack, [...(ids.get(pack) ?? []), rest[rest.length - 1]]);
    }
  const documents: Obj[] = [];
  for (const [pack, wanted] of ids) documents.push(...(await readPack(clientId, pack, wanted)).stored);
  return officialFeaturesFrom(documents, compendium);
}
