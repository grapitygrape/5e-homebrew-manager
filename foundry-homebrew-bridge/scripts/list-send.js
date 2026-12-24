/**
 * list-send.js — send a list from the manager's Lists page into this world:
 * where it can go (`listTargets`), and what sending it would do or does
 * (`listSend`) for every kind of list. A merchant's spellcasting becomes an
 * Item Piles service (lib `serviceItem`); an encounter gets a creatures list
 * as members, and a transform or summon activity as profiles, not imports
 * (docs/LISTS-PLAN.md).
 *
 * This file only reads and writes the world. Which targets take which kind of
 * list, how entries match documents and what a send plans are in
 * lib/list-send.js, pure and tested.
 */

import CONSTANTS from './constants.js';
import { NEPTUNIUM_ID, neptuniumFlags } from './lib/neptunium.js';
import {
  ACTIVITY_KINDS,
  bestMatch,
  buildListTargets,
  importPatch,
  importStep,
  matchEntry,
  parseNewTarget,
  planListSend,
  readTargetDocs,
  sendRoute,
  serviceItem,
} from './lib/list-send.js';
import { applyProfilePlan, profileFor, profilesRaw } from './lib/activity-profiles.js';
import { targetKind } from './lib/send.js';
import { applySpellPlan, spellPageRaw, unlinkedSpell } from './lib/spell-list.js';
import { resultsRaw, tableResults } from './lib/roll-table.js';
import { enqueue, isItemPilesMerchant, isMerchant, neptunium, peddler } from './send.js';
import { retypes } from './intercept.js';

/** dnd5e's container item types: `container` now, `backpack` in older data. */
const CONTAINERS = new Set(['container', 'backpack']);

/** Folders and compendiums a list could fill. */
const FILLABLE = new Set(['Item', 'Actor']);

/** Where the bridge puts the spell list pages it makes. */
const SPELL_JOURNAL = 'Homebrew Manager Spell Lists';
/** A registered spell list is read by its registry key, `type:identifier`; it may live in a module. */
const REGISTERED = 'spelllist:';

/** World `spells` pages, and for reading, the lists dnd5e has registered. */
function spellPageCandidates(forRead) {
  const out = [];
  for (const journal of game.journal.contents) {
    for (const page of journal.pages) {
      if (page.type === 'spells') {
        out.push({ uuid: page.uuid, name: page.name, kind: 'spellpage', docType: 'JournalEntryPage', folder: journal.name, locked: false });
      }
    }
  }
  if (!forRead) return out;
  // Module and system lists can be read, so a module's list can be imported.
  for (const option of globalThis.dnd5e?.registry?.spellLists?.options ?? []) {
    out.push({ uuid: `${REGISTERED}${option.value}`, name: option.label, kind: 'spellpage', docType: 'JournalEntryPage', folder: 'Registered', locked: false });
  }
  return out;
}

/** An item's transform and summon activities. `holder` is the actor it's on, which is how it's found. */
function activityCandidates(item, holder) {
  const activities = [...(item.system?.activities ?? [])].filter((a) => ACTIVITY_KINDS.has(a.type));
  return activities.map((activity) => ({
    uuid: activity.uuid,
    // The activity's own name only tells two on one item apart.
    name: activities.length > 1 && activity.name ? `${item.name}: ${activity.name}` : item.name,
    kind: activity.type,
    docType: 'Activity',
    folder: holder ?? item.folder?.name ?? '',
    locked: false,
  }));
}

/** Everything in the world a list might go to, or with `forRead` be read from, before the kind rules. */
function candidates(forRead = false) {
  const out = [...spellPageCandidates(forRead)];
  for (const table of game.tables.contents) {
    out.push({ uuid: table.uuid, name: table.name, kind: 'rolltable', docType: 'RollTable', folder: table.folder?.name ?? '', locked: false });
  }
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
      // A player's Wild Shape or summoning spell is the copy on their sheet.
      out.push(...activityCandidates(item, actor.name));
    }
  }
  for (const item of game.items.contents) {
    out.push(...activityCandidates(item, null));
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
  return buildListTargets(candidates(!kind), kind ?? null);
}

/**
 * What a target uuid points at, with what reading and writing it needs.
 * list-read.js reads with it too. A new target (lib `parseNewTarget`) is made
 * on send, called `newName`.
 */
export async function resolveTarget(uuid, newName = '') {
  const made = parseNewTarget(uuid);
  if (made) {
    const name = newName.trim() || game.i18n.localize('HM-BRIDGE.list-new-name');
    // Only Item Piles has service items; a new merchant is its kind when it's active.
    return { ...made, name, isNew: true, services: Boolean(game.itempiles?.API) };
  }
  if (uuid.startsWith(REGISTERED)) {
    const [type, identifier] = uuid.slice(REGISTERED.length).split(':');
    const registered = globalThis.dnd5e?.registry?.spellLists?.forType(type, identifier);
    if (!registered) throw new Error(game.i18n.format('HM-BRIDGE.err-no-doc', { uuid }));
    return { kind: 'spellpage', docType: 'JournalEntryPage', name: registered.name, registered };
  }
  const pack = game.packs.get(uuid);
  if (pack) return { kind: 'pack', docType: pack.documentName, name: pack.title, pack };
  const doc = await fromUuid(uuid);
  if (doc instanceof Actor) {
    const kind = targetKind(doc, game.actors.party?.id ?? null, isMerchant(doc));
    return { kind, docType: 'Actor', name: doc.name, actor: doc, services: isItemPilesMerchant(doc) };
  }
  // An activity isn't a document of its own; it's part of its item.
  if (ACTIVITY_KINDS.has(doc?.type) && doc.item instanceof Item) {
    return { kind: doc.type, docType: 'Activity', name: doc.item.name, activity: doc };
  }
  if (doc instanceof Item && CONTAINERS.has(doc.type)) {
    return { kind: 'container', docType: 'Item', name: doc.name, container: doc, actor: doc.actor ?? null };
  }
  if (doc instanceof Folder) return { kind: 'folder', docType: doc.type, name: doc.name, folder: doc };
  if (doc instanceof RollTable) return { kind: 'rolltable', docType: 'RollTable', name: doc.name, table: doc };
  if (doc instanceof JournalEntryPage && doc.type === 'spells') {
    return { kind: 'spellpage', docType: 'JournalEntryPage', name: doc.name, page: doc };
  }
  throw new Error(game.i18n.format('HM-BRIDGE.err-no-doc', { uuid }));
}

const PACK_FIELDS = [
  'type',
  `flags.${NEPTUNIUM_ID}`,
  `flags.${CONSTANTS.MODULE_ID}`,
  'system.quantity',
  'system.price',
  'system.source',
  'system.details.source',
  'system.container',
];

const currencies = () => CONFIG.DND5E?.currencies ?? {};

/** The documents the planner compares the list with, and what Import from Foundry reads. */
export async function targetDocs(target, kind) {
  if (target.isNew) return [];
  const read = (raw, container = null) => readTargetDocs(raw, { kind, container, currencies: currencies() });
  if (target.pack) {
    const index = [...(await target.pack.getIndex({ fields: PACK_FIELDS }))];
    return read(index);
  }
  if (target.container) return read([...(await target.container.system.contents)], target.container.id);
  const route = sendRoute(kind, target.kind);
  if (route === 'members') return encounterDocs(target.actor, kind);
  if (route === 'profiles') return read(await activityDocs(target.activity));
  if (route === 'spellpage') return read(await spellPageDocs(target));
  if (route === 'rolltable') return read(await rollTableDocs(target));
  if (target.actor) return read(target.actor.items.contents);
  return read(target.folder.contents);
}

/** An encounter's members as documents: the id is the member's uuid, the quantity its count. */
async function encounterDocs(encounter, kind) {
  const raw = [];
  for (const member of encounter.system.members ?? []) {
    const actor = await fromUuid(member.uuid);
    if (!actor) continue;
    const data = actor.toObject();
    raw.push({ ...data, id: member.uuid, system: { ...data.system, quantity: member.quantity?.value ?? 1 } });
  }
  return readTargetDocs(raw, { kind, currencies: currencies() });
}

/** An activity's profiles as raw documents, each the creature it names (lib `profilesRaw`). */
async function activityDocs(activity) {
  const profiles = activity.toObject().profiles ?? [];
  const actors = new Map();
  for (const { uuid } of profiles) {
    if (!uuid || actors.has(uuid)) continue;
    const actor = await fromUuid(uuid);
    if (actor) actors.set(uuid, actor.toObject());
  }
  return profilesRaw(profiles, actors);
}

/** A table's results as raw documents, each document result as the document it points at. */
async function rollTableDocs(target) {
  if (target.isNew) return [];
  const results = target.table.results.contents.map((r) => r.toObject());
  const docs = new Map();
  for (const result of results) {
    if (result.type !== 'document' || !result.documentUuid) continue;
    const doc = await fromUuid(result.documentUuid);
    if (!doc) continue;
    const data = doc.toObject();
    docs.set(result.documentUuid, data);
  }
  return resultsRaw(results, docs);
}

/** A spell page's spells as raw documents: linked ones from their index entry, unlinked as they are. */
async function spellPageDocs(target) {
  if (target.isNew) return [];
  const uuids = target.registered ? [...target.registered.uuids] : [...target.page.system.spells];
  const linked = [];
  for (const uuid of uuids) {
    // A compendium spell gives its index entry without loading the document.
    const found = fromUuidSync(uuid) ?? (await fromUuid(uuid));
    if (found) linked.push({ ...(found.toObject?.() ?? found), uuid });
  }
  return spellPageRaw(linked, target.page?.system.unlinkedSpells ?? []);
}

/** A document the plan names by id, to update or delete. */
async function docById(target, id) {
  if (target.pack) return target.pack.getDocument(id);
  if (target.actor) return target.actor.items.get(id);
  return target.docType === 'Actor' ? game.actors.get(id) : game.items.get(id);
}

/** Neptunium's import options for this target. */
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

/**
 * Each add's entity, scaled when the entry says so, or the add moves to
 * `refuse`. An add in `links` is already in the world, so Neptunium needn't
 * know it.
 */
async function resolveAdds(plan, links) {
  const entities = new Map();
  const add = [];
  for (const item of plan.add) {
    // A table's text row has nothing to look up.
    if (item.as === 'text' || links.has(item)) {
      add.push(item);
      continue;
    }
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
 * Import one planned add through Neptunium and tag what landed.
 * @returns {Promise<foundry.abstract.Document>}
 */
async function importAdd(api, target, add, entity, list) {
  const step = importStep(add);
  const importer = await api.importer.pGetImporter({ page: entity.__prop || step.page });
  if (!importer) throw new Error(game.i18n.format('HM-BRIDGE.err-no-importer', { page: step.page }));
  const opts = importOptions(api, target, step);
  const summary = await importer.pImportEntry(entity, new api.importer.ImportOpts(opts), { quantity: add.quantity });
  await opts.actorMultiImportHelper?.pDoFinalize();
  // A replacement of another type swaps in only now, so the patch below lands on it.
  const doc = await retypes.settle(summary?.getPrimaryDocument?.());
  if (!doc) throw new Error(game.i18n.localize('HM-BRIDGE.err-list-nothing'));
  const landed = { quantity: doc.system?.quantity, container: doc.system?.container, hash: neptuniumFlags(doc)?.hash };
  await doc.update(importPatch(add, landed, { list, containerId: target.container?.id }));
  return doc;
}

/** @returns {Promise<{ plan: object, sent?: number, failed?: { name: string, error: string }[] }>} */
export function runListSend(command) {
  return enqueue(() => listSend(command));
}

async function listSend({ list, targetUuid, mode, dryRun, importTo, newName }) {
  if (targetUuid.startsWith(REGISTERED)) throw new Error(game.i18n.localize('HM-BRIDGE.err-registered-list'));
  // Entries are found through Neptunium's data loader, so even a dry run needs it.
  const api = neptunium();
  const target = await resolveTarget(targetUuid, newName ?? list.name);
  if (target.pack?.locked) throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: target.name }));

  const docs = await targetDocs(target, list.kind);
  const plan = planListSend(list.items, docs, {
    kind: list.kind,
    mode,
    targetKind: target.kind,
    docType: target.docType,
    services: target.services,
  });
  const route = sendRoute(list.kind, target.kind);
  const find = finder();
  // Members, profiles and a spell list link what the world has, and import only the rest.
  const links = new Map();
  if (route === 'members' || route === 'profiles' || route === 'spellpage') {
    for (const add of plan.add) {
      const uuid = await (route === 'spellpage' ? find.spell(add.entry) : find.creature(add.entry));
      if (uuid) links.set(add, uuid);
    }
  }
  const entities = await resolveAdds(plan, links);
  if (dryRun) return { plan };

  // Keep what landed and report what didn't, rather than stopping at a failure.
  const out = { plan, sent: 0, failed: [] };
  if (target.isNew) await makeHolder(target, out);
  // An item superseded by one of another type is swapped once its import is done with it (intercept.js, RETYPING).
  await retypes.hold(async () => {
    if (route === 'members') {
      await sendToEncounter(api, target, plan, entities, links, list, importTo, out);
    } else if (route === 'profiles') {
      await sendToActivity(api, target, plan, entities, links, list, importTo, out);
    } else if (route === 'spellpage') {
      await sendToSpellPage(api, target, plan, entities, links, list, importTo, out);
    } else if (route === 'rolltable') {
      await sendToRollTable(api, target, docs, plan, entities, find, list, importTo, out);
    } else {
      await sendToHolder(api, target, plan, entities, list, out);
    }
  });
  if (out.sent) {
    ui.notifications.info(game.i18n.format('HM-BRIDGE.list-sent', { list: list.name, name: target.name }));
  }
  return out;
}

/**
 * A merchant the shop modules in this world already treat as one: Item Piles
 * reads its flags, Peddler makes its shop itself. Its token is linked, so
 * every token of it sells the one stock.
 */
async function makeMerchant(name, out) {
  const data = { name, type: 'npc', prototypeToken: { actorLink: true } };
  if (game.itempiles?.API) data.flags = { 'item-piles': { data: { enabled: true, type: 'merchant' } } };
  const actor = await Actor.create(data);
  try {
    await peddler()?.setupShop?.(actor, null, { quiet: true });
  } catch (err) {
    // The actor still holds the stock; the shop can be made from its sheet.
    fail(out, name, err);
  }
  return actor;
}

/** A feature with one activity that offers the creatures it's given, for a world's Items. */
async function makeActivity(name, type) {
  const id = foundry.utils.randomID();
  const activity = { _id: id, type, [type]: { mode: '' } };
  const item = await Item.create({ name, type: 'feat', system: { activities: { [id]: activity } } });
  return item.system.activities.get(id);
}

/** A new target, made just before the send fills it. Spell lists and roll tables are made by their sends. */
async function makeHolder(target, out) {
  if (target.kind === 'merchant') {
    target.actor = await makeMerchant(target.name, out);
  } else if (target.kind === 'encounter') {
    target.actor = await Actor.create({ name: target.name, type: 'encounter' });
  } else if (ACTIVITY_KINDS.has(target.kind)) {
    target.activity = await makeActivity(target.name, target.kind);
  } else if (target.kind === 'folder') {
    target.folder = await Folder.create({ name: target.name, type: target.docType });
  } else if (target.kind === 'pack') {
    const base = target.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'list';
    let name = base;
    for (let n = 2; game.packs.get(`world.${name}`); n++) name = `${base}-${n}`;
    target.pack = await foundry.documents.collections.CompendiumCollection.createCompendium({
      label: target.name,
      name,
      type: target.docType,
    });
  }
}

/** A sheet, container, folder or compendium: import the adds, then update and remove documents. */
async function sendToHolder(api, target, plan, entities, list, out) {
  for (const add of plan.add) {
    try {
      const entity = entities.get(add);
      if (add.as === 'service') {
        // Item Piles services aren't Neptunium imports; the bridge makes them itself.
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
 * Finds what the world or a compendium already has for an entry, as a uuid.
 * Each place is read once a send, and one that surely is the entry (lib
 * `bestMatch`) wins wherever it is: the same name is in several books' packs.
 */
function finder() {
  const cache = new Map();
  const once = (key, load) => {
    if (!cache.has(key)) cache.set(key, load());
    return cache.get(key);
  };
  const packs = (documentName, type, kind) =>
    once(`packs:${kind}`, async () => {
      const out = [];
      for (const pack of game.packs.filter((p) => p.documentName === documentName)) {
        const index = [...(await pack.getIndex({ fields: PACK_FIELDS }))].filter((d) => !type || d.type === type);
        for (const doc of readTargetDocs(index, { kind, currencies: {} })) out.push({ ...doc, id: pack.getUuid(doc.id) });
      }
      return out;
    });
  const world = (kind, raw) =>
    once(`world:${kind}`, () => readTargetDocs(raw().map((d) => ({ ...d.data, id: d.uuid })), { kind, currencies: {} }));
  const npcs = () => game.actors.filter((a) => a.type === 'npc').map((a) => ({ uuid: a.uuid, data: a.toObject() }));
  const spells = () => game.items.filter((i) => i.type === 'spell').map((i) => ({ uuid: i.uuid, data: i.toObject() }));
  const items = () => game.items.map((i) => ({ uuid: i.uuid, data: i.toObject() }));

  const find = {
    /** World actors first, then Actor compendiums. */
    creature: async (entry) =>
      bestMatch(entry, [...world('creatures', npcs), ...(await packs('Actor', 'npc', 'creatures'))])?.id ?? null,
    /** Compendiums first, since a spell list usually points there, then world Items. */
    spell: async (entry) =>
      bestMatch(entry, [...(await packs('Item', 'spell', 'spells')), ...world('spells', spells)])?.id ?? null,
    /** The world's Items, then Item compendiums. */
    item: async (entry) => bestMatch(entry, [...world('items', items), ...(await packs('Item', null, 'items'))])?.id ?? null,
    /** Whatever there is for an entry, by its page. */
    any: (entry) =>
      entry.page === 'spells.html' ? find.spell(entry) : entry.page === 'bestiary.html' ? find.creature(entry) : find.item(entry),
  };
  return find;
}

/**
 * A table is always rebuilt to match the list: each result links what the
 * table already had, else what the world or a compendium has, else what
 * Neptunium imports into `importTo` (the world directory when unset). An
 * entry that can't be had any of those ways becomes text, by name.
 */
async function sendToRollTable(api, target, docs, plan, entities, find, list, importTo, out) {
  const destination = importTo ? await resolveTarget(importTo) : {};
  if (destination.pack?.locked) {
    throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: destination.name }));
  }
  const byEntry = new Map(plan.add.map((add) => [add.entry, add]));
  const unused = docs.filter((doc) => doc.documentUuid);
  const links = [];
  for (const entry of list.items) {
    if ('text' in entry) {
      links.push(null);
      continue;
    }
    try {
      const at = unused.findIndex((doc) => matchEntry(entry, doc));
      let uuid = at >= 0 ? unused.splice(at, 1)[0].documentUuid : await find.any(entry);
      const add = byEntry.get(entry);
      if (!uuid && add && entities.has(add)) uuid = (await importAdd(api, destination, add, entities.get(add), list)).uuid;
      links.push(uuid);
    } catch (err) {
      links.push(null);
      fail(out, entry.name ?? entry.h, err);
    }
  }
  const formula = list.formula || undefined;
  const table = target.table ?? (await RollTable.create({ name: target.name, formula }));
  await table.deleteEmbeddedDocuments('TableResult', table.results.map((r) => r.id));
  await table.createEmbeddedDocuments('TableResult', tableResults(list.items, links));
  if (formula && table.formula !== formula) await table.update({ formula });
  out.sent += list.items.length;
}

/** The page a new spell list goes on, in the bridge's own journal. */
async function createSpellPage(name) {
  const journal = game.journal.getName(SPELL_JOURNAL) ?? (await JournalEntry.create({ name: SPELL_JOURNAL }));
  const identifier = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'list';
  const [page] = await journal.createEmbeddedDocuments('JournalEntryPage', [
    { name, type: 'spells', system: { type: 'other', identifier, grouping: 'level' } },
  ]);
  return page;
}

/** dnd5e only offers a spell list it knows; the bridge's own pages are kept in a setting and registered on ready. */
async function registerSpellPage(page) {
  const key = CONSTANTS.SETTINGS.SPELL_LISTS;
  const known = game.settings.get(CONSTANTS.MODULE_ID, key) ?? [];
  if (!known.includes(page.uuid)) await game.settings.set(CONSTANTS.MODULE_ID, key, [...known, page.uuid]);
  await globalThis.dnd5e?.registry?.spellLists?.register(page.uuid);
}

/** Register every spell page the bridge made, on each client's ready. */
export function registerSpellPages() {
  for (const uuid of game.settings.get(CONSTANTS.MODULE_ID, CONSTANTS.SETTINGS.SPELL_LISTS) ?? []) {
    globalThis.dnd5e?.registry?.spellLists?.register(uuid)?.catch?.((err) =>
      console.warn(`${CONSTANTS.MODULE_ID} | could not register spell list ${uuid}`, err),
    );
  }
}

/**
 * A spell list page holds links, not documents: each add links the spell a
 * compendium or the world has, else imports it into `importTo` (an Item
 * folder or compendium) and links that, else keeps it unlinked.
 */
async function sendToSpellPage(api, target, plan, entities, links, list, importTo, out) {
  const destination = importTo ? await resolveTarget(importTo) : null;
  if (destination?.pack?.locked) {
    throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: destination.name }));
  }
  const page = target.page ?? (await createSpellPage(target.name));
  const adds = [];
  for (const add of plan.add) {
    try {
      const entity = entities.get(add);
      let uuid = links.get(add);
      if (!uuid && destination) uuid = (await importAdd(api, destination, add, entity, list)).uuid;
      adds.push(uuid ?? unlinkedSpell(entity));
      out.sent += 1;
    } catch (err) {
      fail(out, add.name, err);
    }
  }
  const next = applySpellPlan(
    { spells: page.system.spells, unlinkedSpells: page.system.toObject().unlinkedSpells ?? [] },
    plan.remove.map((r) => r.id),
    adds,
  );
  await page.update({ 'system.spells': next.spells, 'system.unlinkedSpells': next.unlinkedSpells });
  out.sent += plan.remove.length;
  await registerSpellPage(page);
}

/**
 * An encounter holds members, not documents: each add becomes a member, using
 * the creature the world or a compendium already has, else importing it into
 * `importTo` (an Actor folder or compendium; the world directory when unset).
 */
async function sendToEncounter(api, target, plan, entities, links, list, importTo, out) {
  const members = foundry.utils.deepClone(target.actor.system.toObject().members ?? []);
  // No destination: Neptunium's own default folder in the world directory.
  const destination = importTo ? await resolveTarget(importTo) : {};
  if (destination.pack?.locked) {
    throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: destination.name }));
  }

  for (const add of plan.add) {
    try {
      const uuid = links.get(add) ?? (await importAdd(api, destination, add, entities.get(add), list)).uuid;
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

/**
 * A transform or summon activity offers creatures by profile: each add
 * becomes one, naming the creature the world or a compendium already has,
 * else one imported into `importTo` like an encounter's. The activity is set
 * to offer exactly its profiles' creatures.
 */
async function sendToActivity(api, target, plan, entities, links, list, importTo, out) {
  const { activity } = target;
  const destination = importTo ? await resolveTarget(importTo) : {};
  if (destination.pack?.locked) {
    throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: destination.name }));
  }
  const added = [];
  for (const add of plan.add) {
    try {
      const uuid = links.get(add) ?? (await importAdd(api, destination, add, entities.get(add), list)).uuid;
      added.push(profileFor(activity.type, uuid, add, activity.transform?.preset));
      out.sent += 1;
    } catch (err) {
      fail(out, add.name, err);
    }
  }
  const profiles = applyProfilePlan(activity.toObject().profiles ?? [], plan, added);
  await activity.update({ profiles, [`${activity.type}.mode`]: '' });
  out.sent += plan.update.length + plan.remove.length;
}

function fail(out, name, err) {
  console.error(`${CONSTANTS.MODULE_ID} | could not send ${name}`, err);
  out.failed.push({ name, error: err?.message ?? String(err) });
}
