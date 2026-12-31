// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/lore.ts — a record's lore: what the site keeps beside its
 * rules (its Info and Images tabs). The creature and vehicle writers put it in
 * the biography; `record-lore.ts` gives it to every other document, and
 * `journal-rules.ts` to a rule's page. Its pictures are `pictures.ts`'s.
 */
import { renderEntry } from '../../api/index.ts';
import { fluffEntries } from '../../core/fluff.ts';
import type { Entry } from '../../core/types.ts';
import type { Entity } from '../entity.ts';
import { embedsAsLinks } from '../read/shown-records.ts';
import type { FoundryExportContext } from './types.ts';

/** Where the site keeps each kind's lore. */
export const LORE_PROPS: Record<string, string> = {
  monster: 'monsterFluff',
  vehicle: 'vehicleFluff',
  trap: 'trapFluff',
  hazard: 'hazardFluff',
  object: 'objectFluff',
  race: 'raceFluff',
  subrace: 'raceFluff',
  background: 'backgroundFluff',
  class: 'classFluff',
  subclass: 'subclassFluff',
  spell: 'spellFluff',
  feat: 'featFluff',
  optionalfeature: 'optionalfeatureFluff',
  reward: 'rewardFluff',
  charoption: 'charoptionFluff',
  facility: 'facilityFluff',
  // Every kind of item shares one.
  item: 'itemFluff',
  baseitem: 'itemFluff',
  itemGroup: 'itemFluff',
  magicvariant: 'itemFluff',
  condition: 'conditionFluff',
  disease: 'diseaseFluff',
  status: 'statusFluff',
  language: 'languageFluff',
};

/** The kinds whose own writer puts the lore in the biography. */
export const WRITES_LORE: ReadonlySet<string> = new Set(['monster', 'vehicle']);

/** The lore of a `prop` ("monster") record, as its biography prints it. */
export function loreEntries(
  rec: Entity,
  prop: string,
  ctx: FoundryExportContext,
): Entry[] {
  const fluff = LORE_PROPS[prop] && ctx.findFluff?.(LORE_PROPS[prop], rec);
  return fluff
    ? (embedsAsLinks(fluffEntries(String(rec.name ?? ''), fluff)) as Entry[])
    : [];
}

export function loreText(
  rec: Entity,
  prop: string,
  ctx: FoundryExportContext,
): string {
  const lore = loreEntries(rec, prop, ctx);
  return lore.length ? renderEntry(lore as never, 'foundry') : '';
}

/** The pictures the site shows with a `prop` record. */
export const loreImages = (
  rec: Entity,
  prop: string,
  ctx: FoundryExportContext,
): Entry[] =>
  (LORE_PROPS[prop] && ctx.findFluff?.(LORE_PROPS[prop], rec)?.images) || [];
