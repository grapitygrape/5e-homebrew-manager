/**
 * convert/srd.ts — the SRD 5.1 and 5.2 data the converter falls back to when
 * no site data is set up (roadmap SETUP-1): the names it links, the base
 * items it reads statistics from and the base creatures boxes copy. A name
 * the SRD doesn't hold stays plain text. `npm run srd:data` writes
 * srd-data.json from a site data folder; it's loaded only when needed.
 */
import type { GearItem } from './gear.ts';
import type { BaseItem } from './items.ts';
import type { RefNames } from './refs.ts';
import type { Monster } from './statblock.ts';

/** What CC-BY-4.0 asks of a work that uses the SRD. */
export const SRD_ATTRIBUTION =
  'This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") and the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC, available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 and SRD 5.2 are licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.';

export interface SrdData {
  attribution: string;
  refs: RefNames;
  baseItems: BaseItem[];
  baseCreatures: Monster[];
  /** Name and source only: all the gear reader looks at. */
  siteItems: GearItem[];
}

/** What the converter takes from site data, and whether it came from the SRD instead. */
export interface ConverterData {
  refs: RefNames;
  baseItems: BaseItem[];
  baseCreatures: Monster[];
  siteItems: GearItem[];
  srd: boolean;
}

export const loadSrd = async (): Promise<SrdData> =>
  (await import('./srd-data.json', { with: { type: 'json' } }))
    .default as unknown as SrdData;

/** Site names hold nothing when no site data is set up: no creature, spell or item at all. */
export const noSiteNames = (r: RefNames | null | undefined): boolean =>
  !r ||
  !(
    r.creatures.length ||
    r.spells.length ||
    r.items.length ||
    r.creatures2024?.length ||
    r.spells2024?.length
  );

/** The note a report or a run shows when the SRD stood in for site data. */
export const SRD_NOTE =
  'No site data is set up: links, base items and base creatures come from the bundled SRD 5.1 and 5.2; a name outside them stays plain text.';
