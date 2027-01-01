// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/equipment.ts — starting equipment as dnd5e writes it.
 *
 * INTENT
 *   dnd5e keeps a background's or class's starting equipment as a flat list
 *   of entries that point at their group: AND and OR groups, specific items
 *   (`linked`, a compendium uuid), categories (a tool, weapon, armor or
 *   focus of the player's choice) and coin. This writes a
 *   `readStartingEquipment` tree in that shape, everything under one AND
 *   group as the 2024 compendium does (a list of choices stands at the top,
 *   as its classes have it), with coin offered instead as `wealth` in gold
 *   pieces, or a class's starting gold formula.
 *
 * LINKS
 *   An item the file defines links to its own document (unless the GM
 *   replaced it); any other links to the world's compendia
 *   (`world.compendium`, by name). One the world lacks, and words ("sticks of incense"), are left out with
 *   a note: an entry can only point at an item. A holy symbol, arcane focus
 *   or druidic focus is the focus category, as the compendium writes it.
 *
 * REUSE NOTES
 *   - Pure. Entry ids come from the owner's id and the entry's place, so a
 *     second export keeps them.
 */
import type { Entity } from '../entity.ts';
import type {
  EquipmentNode,
  StartingEquipmentReading,
} from '../read/equipment.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import { itemExported, itemId } from './item.ts';
import { findGear } from './links.ts';
import type { FoundryExportContext } from './types.ts';

export type EquipmentEntry = {
  _id: string;
  group: string | null;
  sort: number;
  type: string;
  count?: number | null;
  key?: string;
  requiresProficiency: boolean;
};

/** The site's equipment types as dnd5e's entry type and key. */
const CATEGORIES: Record<string, [string, string]> = {
  toolArtisan: ['tool', 'art'],
  setGaming: ['tool', 'game'],
  instrumentMusical: ['tool', 'music'],
  weaponSimple: ['weapon', 'sim'],
  weaponMartial: ['weapon', 'mar'],
  weaponSimpleMelee: ['weapon', 'simpleM'],
  weaponSimpleRanged: ['weapon', 'simpleR'],
  weaponMartialMelee: ['weapon', 'martialM'],
  weaponMartialRanged: ['weapon', 'martialR'],
  armorLight: ['armor', 'lgt'],
  armorMedium: ['armor', 'med'],
  armorHeavy: ['armor', 'hvy'],
  focusSpellcastingArcane: ['focus', 'arcane'],
  focusSpellcastingDruidic: ['focus', 'druidic'],
  focusSpellcastingHoly: ['focus', 'holy'],
};

/** Items that are a kind of focus rather than one item. */
const FOCUS_ITEMS: Record<string, string> = {
  'holy symbol': 'holy',
  'arcane focus': 'arcane',
  'druidic focus': 'druidic',
};

/** Coin in the largest piece that pays it whole. */
function coin(cp: number): { count: number; key: string } {
  if (cp % 100 === 0) return { count: cp / 100, key: 'gp' };
  if (cp % 10 === 0) return { count: cp / 10, key: 'sp' };
  return { count: cp, key: 'cp' };
}

const n = (c: number) => (c > 1 ? c : null);

/** The file's own item a reference names (refs are case-insensitive). */
function ownItem(
  ctx: FoundryExportContext,
  name: string,
  source = '',
): Entity | undefined {
  const same = (a: unknown, b: string) =>
    String(a).toLowerCase() === b.toLowerCase();
  return ['item', 'baseitem']
    .flatMap((prop) => ctx.records?.(prop) ?? [])
    .find(
      (r) => same(r.name, name) && same(r.source, source) && itemExported(r),
    );
}

export function startingEquipment(
  ownerId: string,
  reading: StartingEquipmentReading,
  ctx: FoundryExportContext,
  notes: string[],
  /** Starting gold as a formula ("5d4 * 10"), when there's no coin option. */
  wealthFormula = '',
): { startingEquipment: EquipmentEntry[]; wealth: string } {
  const out: EquipmentEntry[] = [];
  let sort = 0;
  const add = (
    path: string,
    group: string | null,
    e: Pick<EquipmentEntry, 'type' | 'count' | 'key'>,
  ): string => {
    const _id = stableId(`${ownerId}:equipment:${path}`);
    sort += 100000;
    out.push({ _id, group, sort, ...e, requiresProficiency: false });
    return _id;
  };

  const write = (node: EquipmentNode, path: string, group: string | null) => {
    switch (node.kind) {
      case 'all':
      case 'one': {
        const id = add(path, group, {
          type: node.kind === 'all' ? 'AND' : 'OR',
        });
        const list = node.kind === 'all' ? node.children : node.options;
        list.forEach((c, i) => write(c, `${path}.${i}`, id));
        return;
      }
      case 'currency':
        add(path, group, { type: 'currency', ...coin(node.cp) });
        return;
      case 'category': {
        const cat = CATEGORIES[node.type];
        if (cat)
          add(path, group, { type: cat[0], key: cat[1], count: n(node.count) });
        else
          notes.push(`startingEquipment: no dnd5e category for "${node.type}"`);
        return;
      }
      case 'words':
        notes.push(`startingEquipment: "${node.text}" isn't an item`);
        return;
      case 'item': {
        const focus = FOCUS_ITEMS[node.name.toLowerCase()];
        if (focus) {
          add(path, group, { type: 'focus', key: focus, count: n(node.count) });
          return;
        }
        // Read without a world, everything counts as there, linked by its tag.
        const found = findGear(ctx, node.name, node.source);
        const own = found?.replaces
          ? undefined
          : ownItem(ctx, node.name, node.source);
        if (own && !ctx.packs?.item)
          notes.push(
            `startingEquipment: the export's item compendium isn't known, so the link to "${node.name}" points at ${UNLINKED_PACK}`,
          );
        const uuid =
          (own
            ? compendiumUuid(
                ctx.packs?.item,
                itemId(String(own.source), String(own.name)),
              )
            : found?.uuid) ??
          (ctx.world?.everySpell
            ? `@item[${node.name}${node.source ? `|${node.source}` : ''}]`
            : undefined);
        if (uuid)
          add(path, group, {
            type: 'linked',
            key: uuid,
            count: n(node.count),
          });
        else
          notes.push(
            `startingEquipment: "${node.name}" isn't in the world's compendia`,
          );
        return;
      }
    }
  };

  // A list of choices (a 2014 class: "(a) … or (b) …" per line) stands at
  // the top, as dnd5e's compendium writes it; anything else goes in one
  // AND group (a 2024 background's gear).
  if (reading.entries.every((e) => e.kind === 'one'))
    reading.entries.forEach((e, i) => write(e, `top.${i}`, null));
  else if (reading.entries.length)
    write({ kind: 'all', children: reading.entries }, 'root', null);
  return {
    startingEquipment: out,
    wealth:
      reading.wealthCp != null
        ? String(Math.floor(reading.wealthCp / 100))
        : wealthFormula,
  };
}
