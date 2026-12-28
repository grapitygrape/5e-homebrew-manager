/**
 * engine/foundry/left-out.ts: a homebrew file's entries that don't become
 * anything in Foundry, so Send to Foundry can say so by name rather than leave
 * the GM to miss them.
 *
 * The kinds are the ones a player or a GM would look for. Whatever the exporter
 * learns to write drops out by itself.
 */
import { FOUNDRY_TYPES } from '../json-renderer/foundry/index.ts';
import { isObj, type Obj } from '../../util.ts';

const KINDS: Readonly<Record<string, string>> = {
  reward: 'Rewards',
  vehicle: 'Vehicles',
  vehicleUpgrade: 'Vehicle upgrades',
  object: 'Objects',
  trap: 'Traps',
  hazard: 'Hazards',
  itemGroup: 'Item groups',
  deity: 'Deities',
  language: 'Languages',
  psionic: 'Psionics',
  charoption: 'Character creation options',
  action: 'Actions',
  cult: 'Cults',
  boon: 'Boons',
  facility: 'Bastion facilities',
  recipe: 'Recipes',
};

export interface LeftOutKind {
  key: string;
  label: string;
  names: string[];
}

export function leftOutOf(brew: Obj): LeftOutKind[] {
  const written = new Set(FOUNDRY_TYPES.flatMap((t) => [t.key, ...(t.covers ?? [])]));
  return Object.entries(KINDS).flatMap(([key, label]) => {
    const list = brew[key];
    if (written.has(key) || !Array.isArray(list)) return [];
    const names = list.filter(isObj).map((r) => String(r.name ?? '?'));
    return names.length ? [{ key, label, names }] : [];
  });
}
