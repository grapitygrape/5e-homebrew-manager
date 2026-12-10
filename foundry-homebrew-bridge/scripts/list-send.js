/**
 * list-send.js — send a list from the manager's Lists page into this world:
 * where it can go (`listTargets`), and what sending it would do or does
 * (`listSend`) for items, spells and creatures lists. A merchant's
 * spellcasting becomes an Item Piles service (lib `serviceItem`); an
 * encounter gets members, not imports. Tables come with N2 (docs/LISTS-PLAN.md).
 *
 * This file only reads and writes the world. Which targets take which kind of
 * list, how entries match documents and what a send plans are in
 * lib/list-send.js, pure and tested.
 */

import CONSTANTS from './constants.js';
import {
  buildListTargets,
  importStep,
  matchEntry,
  planListSend,
  readTargetDocs,
  serviceItem,
} from './lib/list-send.js';
import { targetKind } from './lib/send.js';
import { enqueue, isMerchant, neptunium } from './send.js';

/** dnd5e's container item types: `container` now, `backpack` in older data. */
const CONTAINERS = new Set(['container', 'backpack']);

/** Folders and compendiums a list could fill; roll tables and spell pages come with N1/N2. */
const FILLABLE = new Set(['Item', 'Actor']);

/** Everything in the world a list might go to, before the kind rules. */
function candidates() {
  const out = [];
  const primary = game.actors.party?.id ?? null;
  for (const actor of game.actors.contents) {
    const kind = targetKind(actor, primary, isMerchant(actor));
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
    const kind = targetKind(doc, game.actors.party?.id ?? null, isMerchant(doc));
    return { kind, docType: 'Actor', name: doc.name, actor: doc };
  }
  if (doc instanceof Item && CONTAINERS.has(doc.type)) {
    return { kind: 'container', docType: 'Item', name: doc.name, container: doc, actor: doc.actor ?? null };
  }
  if (doc instanceof Folder) return { kind: 'folder', docType: doc.type, name: doc.name, folder: doc };
  throw new Error(game.i18n.format('HM-BRIDGE.err-no-doc', { uuid }));
}

const PACK_FIELDS = [
  'type',
  'flags.plutonium',
  `flags.${CONSTANTS.MODULE_ID}`,
  'system.quantity',
  'system.price',
  'system.source',
  'system.details.source',
  'system.container',
];

const currencies = () => CONFIG.DND5E?.currencies ?? {};

/** An actor's source sits under `details`; the planner reads `system.source`. */
const withActorSource = (data) => ({ ...data, system: { ...data.system, source: data.system?.details?.source } });

/** The documents the planner compares the list with. */
async function targetDocs(target, kind) {
  const read = (raw, container = null) => readTargetDocs(raw, { kind, container, currencies: currencies() });
  if (target.pack) {
    const index = [...(await target.pack.getIndex({ fields: PACK_FIELDS }))];
    return read(target.docType === 'Actor' ? index.map(withActorSource) : index);
  }
  if (target.container) return read([...(await target.container.system.contents)], target.container.id);
  if (target.kind === 'encounter') return encounterDocs(target.actor, kind);
  if (target.actor) return read(target.actor.items.contents);
  const contents = target.folder.contents.map((d) => (target.docType === 'Actor' ? withActorSource(d.toObject()) : d));
  return read(contents);
}

/** An encounter's members as documents: the id is the member's uuid, the quantity its count. */
async function encounterDocs(encounter, kind) {
  const raw = [];
  for (const member of encounter.system.members ?? []) {
    const actor = await fromUuid(member.uuid);
    if (!actor) continue;
    const data = withActorSource(actor.toObject());
    raw.push({ ...data, id: member.uuid, system: { ...data.system, quantity: member.quantity?.value ?? 1 } });
  }
  return readTargetDocs(raw, { kind, currencies: currencies() });
}

/** A document the plan names by id, to update or delete. */
async function docById(target, id) {
  if (target.pack) return target.pack.getDocument(id);
  if (target.actor) return target.actor.items.get(id);
  return target.docType === 'Actor' ? game.actors.get(id) : game.items.get(id);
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

/** Each add's 5etools entity, scaled when the entry says so, or the add moves to `refuse`. */
async function resolveAdds(plan) {
  const entities = new Map();
  const add = [];
  for (const item of plan.add) {
    const step = importStep(item);
    const page = item.entry.page || step.page;
    let entity = null;
    try {
      entity = await globalThis.DataLoader.pCacheAndGetHash(page, item.entry.h, { isCopy: true });
      if (entity && item.entry.customHashId) {
        entity = await globalThis.Renderer.monster.pGetModifiedCreature(entity, item.entry.customHashId);
      }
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

/**
 * Import one planned add through Plutonium and tag what landed.
 * @returns {Promise<foundry.abstract.Document>}
 */
async function importAdd(api, target, add, entity, list) {
  const step = importStep(add);
  const importer = await api.importer.pGetImporter({ page: entity.__prop || step.page });
  if (!importer) throw new Error(game.i18n.format('HM-BRIDGE.err-no-importer', { page: step.page }));
  const opts = importOptions(api, target, step);
  const summary = await importer.pImportEntry(entity, new api.importer.ImportOpts(opts), { quantity: add.quantity });
  await opts.actorMultiImportHelper?.pDoFinalize();
  const doc = summary?.getPrimaryDocument?.();
  if (!doc) throw new Error(game.i18n.localize('HM-BRIDGE.err-list-nothing'));
  const patch = { [`flags.${CONSTANTS.MODULE_ID}.list`]: { file: list.file, name: list.name } };
  // Plutonium flags a scaled creature like its base, so the scaling is ours to record.
  if (add.entry.customHashId) patch[`flags.${CONSTANTS.MODULE_ID}.customHashId`] = add.entry.customHashId;
  if (add.price !== undefined) patch['system.price'] = { value: add.price, denomination: 'gp' };
  // Plutonium only applies a quantity on actors; folders and packs need it set.
  if (add.quantity !== undefined && target.docType === 'Item' && doc.system?.quantity !== add.quantity) {
    patch['system.quantity'] = add.quantity;
  }
  await doc.update(patch);
  return doc;
}

/** @returns {Promise<{ plan: object, sent?: number, failed?: { name: string, error: string }[] }>} */
export function runListSend(command) {
  return enqueue(() => listSend(command));
}

async function listSend({ list, targetUuid, mode, dryRun, importTo }) {
  if (list.kind === 'table') throw new Error(game.i18n.localize('HM-BRIDGE.err-list-kind'));
  // Entries are found through Neptunium's data loader, so even a dry run needs it.
  const api = neptunium();
  const target = await resolveTarget(targetUuid);
  if (target.pack?.locked) throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: target.name }));

  const docs = await targetDocs(target, list.kind);
  const plan = planListSend(list.items, docs, {
    kind: list.kind,
    mode,
    targetKind: target.kind,
    docType: target.docType,
  });
  const entities = await resolveAdds(plan);
  if (dryRun) return { plan };

  // Keep what landed and report what didn't, rather than stopping at a failure.
  const out = { plan, sent: 0, failed: [] };
  if (target.kind === 'encounter') {
    await sendToEncounter(api, target, plan, entities, list, importTo, out);
  } else {
    await sendToHolder(api, target, plan, entities, list, out);
  }
  if (out.sent) {
    ui.notifications.info(game.i18n.format('HM-BRIDGE.list-sent', { list: list.name, name: target.name }));
  }
  return out;
}

/** A sheet, container, folder or compendium: import the adds, then update and remove documents. */
async function sendToHolder(api, target, plan, entities, list, out) {
  for (const add of plan.add) {
    try {
      const entity = entities.get(add);
      if (add.as === 'service') {
        // Item Piles services aren't Plutonium imports; the bridge makes them itself.
        const data = foundry.utils.mergeObject(serviceItem(add, entity), {
          flags: { [CONSTANTS.MODULE_ID]: { list: { file: list.file, name: list.name } } },
        });
        await target.actor.createEmbeddedDocuments('Item', [data]);
      } else {
        await importAdd(api, target, add, entity, list);
      }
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
}

/**
 * The world's or compendiums' creature for an entry, if there is one: world
 * actors first, then Actor compendiums. Returns its uuid.
 */
async function findCreature(entry) {
  const read = (raw) => readTargetDocs(raw, { kind: 'creatures', currencies: {} });
  const world = read(game.actors.filter((a) => a.type === 'npc').map((a) => ({ ...withActorSource(a.toObject()), id: a.uuid })));
  const inWorld = world.find((doc) => matchEntry(entry, doc));
  if (inWorld) return inWorld.id;
  for (const pack of game.packs.filter((p) => p.documentName === 'Actor')) {
    const index = [...(await pack.getIndex({ fields: PACK_FIELDS }))].filter((d) => d.type === 'npc');
    const found = read(index.map(withActorSource)).find((doc) => matchEntry(entry, doc));
    if (found) return pack.getUuid(found.id);
  }
  return null;
}

/**
 * An encounter holds members, not documents: each add becomes a member, using
 * the creature the world or a compendium already has, else importing it into
 * `importTo` (an Actor folder or compendium; the world directory when unset).
 */
async function sendToEncounter(api, target, plan, entities, list, importTo, out) {
  const members = foundry.utils.deepClone(target.actor.system.toObject().members ?? []);
  // No destination: Plutonium's own default folder in the world directory.
  const destination = importTo ? await resolveTarget(importTo) : {};
  if (destination.pack?.locked) {
    throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: destination.name }));
  }

  for (const add of plan.add) {
    try {
      let uuid = await findCreature(add.entry);
      if (!uuid) {
        const doc = await importAdd(api, destination, add, entities.get(add), list);
        uuid = doc.uuid;
      }
      members.push({ uuid, quantity: { value: add.quantity ?? 1 } });
      out.sent += 1;
    } catch (err) {
      fail(out, add.name, err);
    }
  }
  for (const change of plan.update) {
    const member = members.find((m) => m.uuid === change.id);
    if (member && change.quantity !== undefined) {
      member.quantity = { ...member.quantity, value: change.quantity };
      out.sent += 1;
    }
  }
  const gone = new Set(plan.remove.map((r) => r.id));
  const kept = members.filter((m) => !gone.has(m.uuid));
  out.sent += members.length - kept.length;
  await target.actor.update({ 'system.members': kept });
}

function fail(out, name, err) {
  console.error(`${CONSTANTS.MODULE_ID} | could not send ${name}`, err);
  out.failed.push({ name, error: err?.message ?? String(err) });
}
