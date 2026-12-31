// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/lore.ts — a creature's or vehicle's lore as biography
 * text. Its pictures are `pictures.ts`'s.
 */
import { renderEntry } from '../../api/index.ts';
import { embedFromEntry, embedTitle } from '../../core/embed.ts';
import { fluffEntries } from '../../core/fluff.ts';
import type { Entry, EntryObject } from '../../core/types.ts';
import type { Entity } from '../entity.ts';
import type { FoundryExportContext } from './types.ts';

/** A stat block shown in the lore, as a link to it: Foundry's text prints
 * none, which would leave "it has the following statistics:" with nothing. */
function embedsAsLinks(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(embedsAsLinks);
  if (!v || typeof v !== 'object') return v;
  if ((v as EntryObject).type === 'statblock') {
    const node = embedFromEntry(v as EntryObject);
    return `See {@${node.tag} ${node.name}|${node.source ?? ''}|${embedTitle(node)}}.`;
  }
  return Object.fromEntries(
    Object.entries(v).map(([k, x]) => [k, embedsAsLinks(x)]),
  );
}

/** Where the lore of a record that has a biography is. */
export const LORE_PROPS: Record<string, string> = {
  monster: 'monsterFluff',
  vehicle: 'vehicleFluff',
};

/** The lore of a `prop` ("monster") record, as its biography prints it. */
export function loreEntries(
  rec: Entity,
  prop: string,
  ctx: FoundryExportContext,
): Entry[] {
  const fluff = ctx.findFluff?.(LORE_PROPS[prop], rec);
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
