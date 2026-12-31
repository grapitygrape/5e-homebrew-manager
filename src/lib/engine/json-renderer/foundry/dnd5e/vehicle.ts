// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/vehicle.ts — a site vehicle as a dnd5e vehicle actor, and
 * a vehicle upgrade as an item to drop on one.
 *
 * INTENT
 *   dnd5e's own vehicles keep most of a stat block in the description. Its
 *   vehicle sheet can do more, and this fills it in: the hull's Armor Class,
 *   hit points and damage threshold, crew, passengers and cargo, how fast it
 *   goes in a fight and on a journey, and its price.
 *
 *   What is mounted on it is a **station**, with its own Armor Class, hit
 *   points, crew and cover: a siege weapon when it makes an attack, else a
 *   piece of vehicle equipment (a helm, the oars). The sheet has no place for
 *   any other weapon but the cargo, so every attack is a station. Its traits
 *   and other actions are features.
 *
 *   A ship whose crew decides how many actions it has a turn ("only 2 actions
 *   if it has fewer than forty crew") has them on the sheet, and its actions
 *   spend them. Its weapons don't: one action fires all its ballistas.
 *
 * REUSE NOTES
 *   - A vehicle has no proficiency bonus in dnd5e, so its attacks and saves
 *     are written with the numbers as printed (`featureItems`, `flat`).
 *   - A part's item goes by its list and name, as a creature's does, so side
 *     data reaches both the same way (`side-data.ts`).
 *   - Pure.
 */
import { renderEntry } from '../../api/index.ts';
import { fluffEntries } from '../../core/fluff.ts';
import type { Entity } from '../entity.ts';
import { slugify } from '../read/class.ts';
import { ABILITIES } from '../read/creature.ts';
import { readFeature } from '../read/creature-feature.ts';
import {
  readVehicle,
  vehicleParts,
  type Mounted,
  type VehicleReading,
} from '../read/vehicle.ts';
import { conditionTraits, damage, SIZE, TOKEN } from './creature.ts';
import { featureItems } from './creature-items.ts';
import { stableId } from './ids.ts';
import { itemToFoundry, price } from './item.ts';
import { FLAG_SCOPE } from './spell.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

type Raw = Record<string, unknown>;

/** A vehicle's actor id (a journal's `{@vehicle}` link finds it). */
export const vehicleId = (source: string, name: string): string =>
  stableId(`vehicle:${source}:${name}`);
export const vehicleUpgradeId = (source: string, name: string): string =>
  stableId(`vehicleUpgrade:${source}:${name}`);

/** A feature's item as the station it is. */
function station(item: Raw, m: Mounted): Raw {
  const { equipped: _e, proficient: _p, ...system } = item.system as Raw;
  const isWeapon = item.type === 'weapon';
  return {
    ...item,
    name: m.count > 1 ? `${String(item.name)} (${m.count})` : item.name,
    type: isWeapon ? 'weapon' : 'equipment',
    system: {
      ...system,
      type: { value: isWeapon ? 'siege' : 'vehicle', baseItem: '' },
      properties: isWeapon ? system.properties : [],
      quantity: m.count,
      armor: { value: m.ac },
      hp: { value: m.hp, max: m.hp, dt: m.dt, conditions: '' },
      crew: { max: m.crew, value: [] },
      cover: m.cover,
      ...(m.cost != null && { price: price(m.cost) }),
      ...(m.speed && { speed: { ...m.speed, units: 'ft' } }),
    },
  };
}

const NOT_MOUNTED: Mounted = {
  ac: null,
  hp: null,
  dt: null,
  crew: null,
  cover: null,
  count: 1,
  cost: null,
};

/** The first activity's activation on every one that goes by it. */
function activate(item: Raw, type: string, value: number | null): void {
  const acts = Object.values((item.system as Raw).activities as Raw) as Raw[];
  for (const a of acts) {
    const was = a.activation as Raw;
    if (was?.type === 'action') a.activation = { ...was, type, value };
  }
}

/** Its parts as items: stations, then features. */
function partItems(
  id: string,
  rec: Entity,
  v: VehicleReading,
  source: Raw,
  ctx: FoundryExportContext,
  notes: string[],
): Raw[] {
  const parts = vehicleParts(rec);
  const read = parts.map((p) => readFeature(p.entry, p.prop, v.name));
  const { items, notes: said } = featureItems(id, v.base, read, source, ctx, {
    flat: true,
  });
  notes.push(...said);
  return items.map((item, i) => {
    const mounted =
      parts[i].mounted ?? (item.type === 'weapon' ? NOT_MOUNTED : undefined);
    // The ship's action fires its weapons, or has the crew work its stations.
    if (v.actions)
      activate(item, mounted ? 'special' : 'crew', mounted ? null : 1);
    return mounted ? station(item, mounted) : item;
  });
}

export function vehicleToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const v = readVehicle(rec);
  const id = vehicleId(v.source, v.name);
  const notes = [...v.notes];
  if (!v.typeGiven) notes.push('Kind of vehicle: its fields give none');
  if (v.ac == null) notes.push('Armor Class: its fields give none');
  if (v.hp.max == null) notes.push('Hit Points: its fields give none');
  const source = {
    book: ctx.source.abbreviation || ctx.source.json,
    page: v.page != null ? String(v.page) : '',
    custom: '',
    rules: ctx.rules,
    revision: 1,
    license: '',
  };
  const sizes = v.base.size;
  const size = SIZE[sizes[sizes.length - 1]] ?? 'lg';
  const { speed } = v.base;
  const movement: Raw = { units: 'ft', hover: speed.hover };
  for (const m of ['walk', 'fly', 'swim', 'climb', 'burrow'] as const)
    if (speed[m] != null) movement[m] = String(speed[m]);
  const { length, width, text: dimensions } = v.dimensions;
  const text = [...(v.sizeText ? [`Size: ${v.sizeText}`] : []), ...v.text];
  const fluff = ctx.findFluff?.('vehicleFluff', rec);
  const lore = fluff ? fluffEntries(v.name, fluff) : [];

  const data = {
    _id: id,
    name: v.name,
    type: 'vehicle',
    system: {
      identifier: slugify(v.name),
      abilities: Object.fromEntries(
        ABILITIES.map((a) => [
          a,
          { value: v.base.abilities[a], proficient: 0 },
        ]),
      ),
      attributes: {
        // "flat" would take no bonus, cover or other effect.
        ac: { calc: 'natural', flat: v.ac },
        hp: { value: v.hp.max, max: v.hp.max, dt: v.hp.dt, mt: v.hp.mt },
        // Without a crew's actions of its own, each station acts by itself.
        actions: v.actions
          ? {
              stations: false,
              max: v.actions.max,
              spent: 0,
              thresholds: Object.fromEntries(
                v.actions.crew.map((n, i) => [i, n]),
              ),
            }
          : { stations: true },
        capacity: {
          creature: '',
          cargo: {
            value: v.cargo?.value ?? null,
            units: v.cargo?.units ?? 'tn',
          },
        },
        movement,
        travel: {
          units: 'mph',
          speeds: Object.fromEntries(
            Object.entries(v.pace).map(([k, n]) => [k, String(n)]),
          ),
        },
        ...(v.cost != null && { price: price(v.cost) }),
      },
      crew: { max: v.crew, value: [] },
      passengers: { max: v.passengers, value: [] },
      details: {
        type: v.type,
        biography: {
          // What its text says in play, then its lore.
          value: [text, lore]
            .filter((x) => x.length)
            .map((x) => renderEntry(x as never, 'foundry'))
            .join(''),
          public: '',
        },
      },
      traits: {
        size,
        dimensions,
        keel: { value: length, units: 'ft' },
        beam: { value: width, units: 'ft' },
        weight: { value: v.weight, units: 'lb' },
        di: damage(v.base.immune),
        dr: damage(v.base.resist),
        dv: damage(v.base.vulnerable),
        ci: conditionTraits(v.base),
      },
      source,
    },
    prototypeToken: {
      name: v.name,
      width: TOKEN[size] ?? 1,
      height: TOKEN[size] ?? 1,
      disposition: 0,
    },
    items: partItems(id, rec, v, source, ctx, notes),
    effects: [],
    flags: {
      // The sheet leaves the ability scores out unless told to show them.
      ...(v.hasAbilities && { dnd5e: { showVehicleAbilities: true } }),
      [FLAG_SCOPE]: { source: v.source, name: v.name, exporter: 'vehicle@1' },
    },
  };
  return { name: v.name, data, notes };
}

/**
 * An upgrade as an item: written as any item, so its text is the model's to
 * read, and mounted on a vehicle as its other parts are.
 */
export function vehicleUpgradeToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const { cost, upgradeType: _, ...rest } = rec as Raw;
  const doc = itemToFoundry(
    {
      ...rest,
      rarity: 'none',
      ...(typeof cost === 'number' && { value: cost }),
    } as unknown as Entity,
    { sideDataType: 'equipment', ...ctx },
  );
  const { source, name } = rec as { source: string; name: string };
  const system = doc.data.system as Raw;
  if (doc.data.type === 'equipment' || doc.data.type === 'weapon')
    system.type = {
      value: doc.data.type === 'weapon' ? 'siege' : 'vehicle',
      baseItem: '',
    };
  doc.data._id = vehicleUpgradeId(source, name);
  doc.data.flags = {
    ...(doc.data.flags as Raw),
    [FLAG_SCOPE]: { source, name, exporter: 'vehicleUpgrade@1' },
  };
  return doc;
}
