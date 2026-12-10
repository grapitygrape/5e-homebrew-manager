/**
 * list-send.js — send a list from the manager's Lists page into this world:
 * where it can go (`listTargets`), and what sending it would do or does
 * (`listSend`). Items lists only so far; docs/LISTS-PLAN.md has the rest.
 *
 * This file only reads and writes the world. Which targets take which kind of
 * list, how entries match documents and what a send plans are in
 * lib/list-send.js, pure and tested.
 */

import CONSTANTS from './constants.js';
import {
  buildListTargets,
  importStep,
  listTargetKind,
  planListSend,
  readTargetDocs,
  withoutServices,
} from './lib/list-send.js';
import { enqueue, neptunium } from './send.js';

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

/** What a target uuid points at, with what reading and writing it needs. */
async function resolveTarget(uuid) {
  const pack = game.packs.get(uuid);
  if (pack) return { kind: 'pack', docType: pack.documentName, name: pack.title, pack };
  const doc = await fromUuid(uuid);
  if (doc instanceof Actor) {
    const kind = listTargetKind(doc, game.actors.party?.id ?? null, isMerchant(doc));
    return { kind, docType: 'Actor', name: doc.name, actor: doc };
  }
  if (doc instanceof Item && CONTAINERS.has(doc.type)) {
    return { kind: 'container', docType: 'Item', name: doc.name, container: doc, actor: doc.actor ?? null };
  }
  if (doc instanceof Folder) return { kind: 'folder', docType: doc.type, name: doc.name, folder: doc };
  throw new Error(game.i18n.format('HM-BRIDGE.err-no-doc', { uuid }));
}

const PACK_FIELDS = ['type', 'flags.plutonium', 'system.quantity', 'system.price', 'system.source', 'system.container'];

/** The documents the planner compares the list with. */
async function targetDocs(target, kind) {
  const currencies = CONFIG.DND5E?.currencies ?? {};
  if (target.pack) {
    const index = await target.pack.getIndex({ fields: PACK_FIELDS });
    return readTargetDocs([...index], { kind, currencies });
  }
  if (target.container) {
    const contents = await target.container.system.contents;
    return readTargetDocs([...contents], { kind, container: target.container.id, currencies });
  }
  if (target.actor) return readTargetDocs(target.actor.items.contents, { kind, currencies });
  return readTargetDocs(target.folder.contents, { kind, currencies });
}

/** A document the plan names by id, to update or delete. */
async function docById(target, id) {
  if (target.pack) return target.pack.getDocument(id);
  if (target.actor) return target.actor.items.get(id);
  return game.items.get(id);
}

/** Plutonium's import options for this target. */
function importOptions(api, target, step) {
  const opts = { isSpellScroll: step.isSpellScroll };
  if (target.pack) return { ...opts, pack: target.pack };
  if (target.folder) return { ...opts, folderId: target.folder.id };
  if (target.container) opts.container = target.container;
  if (target.actor) {
    opts.actor = target.actor;
    opts.actorMultiImportHelper = new api.importer.ActorMultiImportHelper({ actor: target.actor });
  }
  return opts;
}

/** Each add's 5etools entity, or the add moves to `refuse`. */
async function resolveAdds(plan) {
  const entities = new Map();
  const add = [];
  for (const item of plan.add) {
    const step = importStep(item);
    const page = item.entry.page || step.page;
    let entity = null;
    try {
      entity = await globalThis.DataLoader.pCacheAndGetHash(page, item.entry.h, { isCopy: true });
    } catch (err) {
      console.warn(`${CONSTANTS.MODULE_ID} | could not load ${item.name}`, err);
    }
    if (entity) {
      entities.set(item, entity);
      add.push(item);
    } else {
      plan.refuse.push({ name: item.name, entry: item.entry, reason: game.i18n.localize('HM-BRIDGE.list-unresolved') });
    }
  }
  plan.add = add;
  return entities;
}

/** @returns {Promise<{ plan: object, sent?: number, failed?: { name: string, error: string }[] }>} */
export function runListSend(command) {
  return enqueue(() => listSend(command));
}

async function listSend({ list, targetUuid, mode, dryRun }) {
  if (list.kind !== 'items') throw new Error(game.i18n.localize('HM-BRIDGE.err-list-kind'));
  // Entries are found through Neptunium's data loader, so even a dry run needs it.
  const api = neptunium();
  const target = await resolveTarget(targetUuid);
  if (target.pack?.locked) throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: target.name }));

  const docs = await targetDocs(target, list.kind);
  const plan = withoutServices(
    planListSend(list.items, docs, { kind: list.kind, mode, targetKind: target.kind, docType: target.docType }),
  );
  const entities = await resolveAdds(plan);
  if (dryRun) return { plan };

  // Keep what landed and report what didn't, rather than stopping at a failure.
  const out = { plan, sent: 0, failed: [] };
  const tag = { [`flags.${CONSTANTS.MODULE_ID}.list`]: { file: list.file, name: list.name } };

  for (const add of plan.add) {
    try {
      const step = importStep(add);
      const entity = entities.get(add);
      const importer = await api.importer.pGetImporter({ page: entity.__prop || step.page });
      if (!importer) throw new Error(game.i18n.format('HM-BRIDGE.err-no-importer', { page: step.page }));
      const opts = importOptions(api, target, step);
      const summary = await importer.pImportEntry(entity, new api.importer.ImportOpts(opts), { quantity: add.quantity });
      await opts.actorMultiImportHelper?.pDoFinalize();
      const doc = summary?.getPrimaryDocument?.();
      if (!doc) throw new Error(game.i18n.localize('HM-BRIDGE.err-list-nothing'));
      const patch = { ...tag };
      if (add.price !== undefined) patch['system.price'] = { value: add.price, denomination: 'gp' };
      // Plutonium only applies a quantity on actors; folders and packs need it set.
      if (add.quantity !== undefined && doc.system?.quantity !== add.quantity) patch['system.quantity'] = add.quantity;
      await doc.update(patch);
      out.sent += 1;
    } catch (err) {
      fail(out, add.name, err);
    }
  }

  for (const change of plan.update) {
    try {
      const doc = await docById(target, change.id);
      const patch = {};
      if (change.quantity !== undefined) patch['system.quantity'] = change.quantity;
      if (change.price !== undefined) patch['system.price'] = { value: change.price, denomination: 'gp' };
      await doc.update(patch);
      out.sent += 1;
    } catch (err) {
      fail(out, change.name, err);
    }
  }

  for (const gone of plan.remove) {
    try {
      const doc = await docById(target, gone.id);
      await doc?.delete();
      out.sent += 1;
    } catch (err) {
      fail(out, gone.name, err);
    }
  }

  if (out.sent) {
    ui.notifications.info(game.i18n.format('HM-BRIDGE.list-sent', { list: list.name, name: target.name }));
  }
  return out;
}

function fail(out, name, err) {
  console.error(`${CONSTANTS.MODULE_ID} | could not send ${name}`, err);
  out.failed.push({ name, error: err?.message ?? String(err) });
}
