/**
 * lib/services/srd-service.ts — 5etools tags for the dnd5e documents a Foundry
 * copy's activities cast or summon, read from the configured 5etools data.
 * The matching rule is engine/foundry/srd.ts; this only loads what it needs.
 */
import { srdTag, SRD_PROP, type SrdRef } from '#lib/engine/foundry/srd.ts';
import { getDataSource } from './datasource';

/** Tags by uuid, for the refs 5etools knows; the rest are left out. */
export async function srdTags(refs: Record<string, SrdRef>): Promise<Record<string, string>> {
  const ds = getDataSource();
  const tags: Record<string, string> = {};
  for (const [uuid, ref] of Object.entries(refs)) {
    const prop = SRD_PROP[ref.kind];
    if (!prop) continue;
    const tag = srdTag(ref, await ds.getOfficial(prop).catch(() => []));
    if (tag) tags[uuid] = tag;
  }
  return tags;
}
