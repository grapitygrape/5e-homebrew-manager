// Generated copy of 5etools-rebuild src/core/vehicle-capacity.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/vehicle-capacity.ts — a ship's or object's capacity lines, as
 * upstream's Renderer.vehicle.getShipCreatureCapacity and
 * getShipCargoCapacity word them. Shared by objects and vehicles.
 */
type Obj = Record<string, unknown>;

/** "4 crew, 20 passengers"; "" when neither. */
export function shipCreatureCapacity(v: Obj): string {
  const crew = v.capCrew as number | undefined;
  const pass = v.capPassenger as number | undefined;
  return [
    crew ? `${crew} crew` : null,
    pass ? `${pass} passenger${pass === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** "1 ton", "1/2 ton"; a string as written. */
export function shipCargoCapacity(v: Obj): string {
  const cargo = v.capCargo;
  return typeof cargo === 'string'
    ? cargo
    : `${cargo} ton${cargo === 1 ? '' : 's'}`;
}

/** Renderer.vehicle.getInfwarCreatureCapacity: "8 Medium creatures". */
export const infwarCreatureCapacity = (v: Obj): string =>
  `${v.capCreature} Medium creatures`;
