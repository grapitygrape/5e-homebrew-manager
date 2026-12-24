/**
 * engine/audit/guide-types.ts — which guide covers each homebrew array key.
 *
 * INTENT
 *   The coverage audit only scores types that have a guide, so a type with no
 *   guide at all used to read as nothing wrong ("100%" with 30 types missing).
 *   This compares every array key the brew schema's `homebrew.json` declares
 *   with the keys guides own. A key must have a guide or a line in NO_GUIDE
 *   below saying why it has none.
 *
 *   A guide owns its `arrayProp`, and any key whose entries are one of its
 *   `related` definitions (`card` through the deck guide, `subrace` through
 *   the ancestry guide).
 */
import { resolveRef, type SchemaMap } from './schema.ts';
import { GUIDE_MAP } from './guide-map.ts';
import { resolveTypeItemSchema } from './type-schema.ts';

/** Keys with no guide on purpose. One that leaves the schema fails the audit. */
export const NO_GUIDE: readonly string[] = [
  // Not entry arrays. `_meta` is documented by meta.md, which isn't a
  // conversion guide; the rest are for the schema's own use.
  '_meta',
  '_test',
  '$schema',
  'renderdemo',
  // The schema discourages it in shared files, and an entry needs a hash from
  // the site's blocklist tool.
  'blocklist',
  // Conversion-side data, not authored here (as every `foundry*` key, below).
  'roll20Spell',
  // The owner's call: not converting these.
  'recipe',
  'recipeFluff',
  'psionic',
  'crochetPattern',
  'crochetPatternFluff',
  // The site reads these only from its own data, never from homebrew.
  'linkedLootTables',
  'reducedItemProperty',
  'reducedItemType',
];

/** Foundry data is written by the export, not authored (`foundryPsionic*` too). */
const NO_GUIDE_PREFIX = 'foundry';

export interface GuideTypeCoverage {
  /** Array key → the guide that covers it. */
  owners: Map<string, string>;
  /** Keys with neither a guide nor a NO_GUIDE line. */
  unguided: string[];
  /** NO_GUIDE lines the schema no longer has a key for, or that have a guide now. */
  staleExclusions: string[];
}

/** Null when the schemas hold no `homebrew.json`, so nothing can be compared. */
export function guideTypeCoverage(
  schemas: SchemaMap,
): GuideTypeCoverage | null {
  const rootKey = Object.keys(schemas).find(
    (k) => k === 'homebrew.json' || k.endsWith('/homebrew.json'),
  );
  const props = rootKey
    ? (schemas[rootKey] as { properties?: Record<string, unknown> }).properties
    : null;
  if (!props) return null;
  const keys = Object.keys(props);

  const owners = new Map<string, string>();
  for (const [guide, map] of Object.entries(GUIDE_MAP))
    if (map.arrayProp in props && !owners.has(map.arrayProp))
      owners.set(map.arrayProp, guide);

  // A key is covered through `related` when its entries are that definition.
  const entryOf = new Map(
    keys.map((k) => [k, resolveTypeItemSchema(schemas, k)?.schema]),
  );
  for (const [guide, map] of Object.entries(GUIDE_MAP)) {
    for (const r of map.related ?? []) {
      const def = resolveRef(r.rootRef, r.schema, schemas)?.schema;
      if (!def) continue;
      for (const k of keys)
        if (!owners.has(k) && entryOf.get(k) === def) owners.set(k, guide);
    }
  }

  const excluded = new Set(NO_GUIDE);
  return {
    owners,
    unguided: keys
      .filter(
        (k) =>
          !owners.has(k) && !excluded.has(k) && !k.startsWith(NO_GUIDE_PREFIX),
      )
      .sort(),
    staleExclusions: NO_GUIDE.filter(
      (k) => !(k in props) || owners.has(k),
    ).sort(),
  };
}
