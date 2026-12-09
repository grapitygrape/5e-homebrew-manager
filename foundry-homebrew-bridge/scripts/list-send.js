/**
 * list-send.js — where a list from the manager's Lists page can go in this
 * world. Sending it is S3 in docs/LISTS-PLAN.md.
 *
 * This file only gathers what's in the world. Which targets take which kind of
 * list, and their order, are in lib/list-send.js, pure and tested.
 */

import { buildListTargets, listTargetKind } from './lib/list-send.js';

/** dnd5e's container item types: `container` now, `backpack` in older data. */
const CONTAINERS = new Set(['container', 'backpack']);

/** Folders and compendiums a list could fill; roll tables and spell pages come with N1/N2. */
const FILLABLE = new Set(['Item', 'Actor']);

function isMerchant(actor) {
  try {
    return Boolean(game.itempiles?.API?.isItemPileMerchant?.(actor));
  } catch {
    // An Item Piles error mustn't hide the actor; it's then a plain NPC.
    return false;
  }
}

/** Everything in the world a list might go to, before the kind rules. */
function candidates() {
  const out = [];
  const primary = game.actors.party?.id ?? null;
  for (const actor of game.actors.contents) {
    const kind = listTargetKind(actor, primary, isMerchant(actor));
    if (kind) {
      out.push({
        uuid: actor.uuid,
        name: actor.name,
        kind,
        docType: 'Actor',
        folder: actor.folder?.name ?? '',
        locked: false,
      });
    }
    // A container an actor carries is named by its actor, which is how it's found.
    for (const item of actor.items) {
      if (CONTAINERS.has(item.type)) {
        out.push({ uuid: item.uuid, name: item.name, kind: 'container', docType: 'Item', folder: actor.name, locked: false });
      }
    }
  }
  for (const item of game.items.contents) {
    if (CONTAINERS.has(item.type)) {
      out.push({
        uuid: item.uuid,
        name: item.name,
        kind: 'container',
        docType: 'Item',
        folder: item.folder?.name ?? '',
        locked: false,
      });
    }
  }
  for (const folder of game.folders.contents) {
    if (FILLABLE.has(folder.type)) {
      out.push({
        uuid: folder.uuid,
        name: folder.name,
        kind: 'folder',
        docType: folder.type,
        folder: folder.folder?.name ?? '',
        locked: false,
      });
    }
  }
  for (const pack of game.packs) {
    if (FILLABLE.has(pack.documentName)) {
      // A pack has no document UUID; its collection id is what S3 looks it up by.
      out.push({
        uuid: pack.collection,
        name: pack.title,
        kind: 'pack',
        docType: pack.documentName,
        folder: pack.metadata?.packageType === 'world' ? '' : (pack.metadata?.packageName ?? ''),
        locked: Boolean(pack.locked),
      });
    }
  }
  return out;
}

/** The Lists page's picker entries for a list of `kind`. */
export function findListTargets({ kind }) {
  return buildListTargets(candidates(), kind);
}
