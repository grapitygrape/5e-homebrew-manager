// Generated copy of 5etools-rebuild src/vehicle/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/vehicle/resolve.ts — raw vehicle data into the records the vehicles
 * page and its links work from: `_copy` applied, any `_versions` added as
 * records of their own, `__prop` set. Both of the page's arrays, vehicles
 * then upgrades, as upstream's loader leaves them (DataUtil.vehicle, one
 * file, no post-processing; src/core/page-records.ts).
 *
 * Homebrew: a `_copy` finds its base in the file, its dependencies, then
 * the site; one it can't find stays as written (upstream: the same).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

/** The page's arrays, in upstream's order (UrlUtil.PAGE_TO_PROPS). */
export const VEHICLE_PROPS = ['vehicle', 'vehicleUpgrade'] as const;
export type VehicleProp = (typeof VEHICLE_PROPS)[number];

export type ResolvedVehicle = PageRecord & { __prop: VehicleProp };

/** data/vehicles.json, or any file with one of its arrays. */
export interface VehicleFile {
  vehicle?: Rec[];
  vehicleUpgrade?: Rec[];
  _meta?: Rec;
}

export interface VehicleResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewVehicleOptions extends VehicleResolveOptions {
  /** The site's file (data/vehicles.json), for `_copy` bases. */
  site?: VehicleFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: VehicleFile[];
}

/** The site's vehicles and upgrades, in upstream's order. A `_copy` whose
 * base is missing throws, as upstream's site load does. */
export function resolveVehicles(
  data: VehicleFile,
  opts: VehicleResolveOptions = {},
): ResolvedVehicle[] {
  return VEHICLE_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(data[prop] ?? [], prop, {
        onMissing: 'throw',
        audit: opts.audit,
      }) as ResolvedVehicle[],
  );
}

/** One homebrew file's vehicles and upgrades. */
export function resolveBrewVehicles(
  brew: VehicleFile,
  opts: BrewVehicleOptions = {},
): ResolvedVehicle[] {
  return VEHICLE_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(brew[prop] ?? [], prop, {
        fallback: filesFinder(prop, [
          ...(opts.dependencies ?? []),
          opts.site ?? {},
        ]),
        onMissing: 'keep',
        audit: opts.audit,
      }) as ResolvedVehicle[],
  );
}
