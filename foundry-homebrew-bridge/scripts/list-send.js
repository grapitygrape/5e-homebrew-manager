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
import { NEPTUNIUM_ID } from './lib/neptunium.js';
import {
  buildListTargets,
  importStep,
  matchEntry,
  parseNewTarget,
  planListSend,
  readTargetDocs,
  serviceItem,
} from './lib/list-send.js';
import { targetKind } from './lib/send.js';
import { applySpellPlan, spellPageRaw, unlinkedSpell } from './lib/spell-list.js';
import { resultsRaw, tableResults } from './lib/roll-table.js';
import { enqueue, isMerchant, neptunium } from './send.js';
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
  return buildListTargets(candidates(!kind), kind ?? null);
}

/**
 * What a target uuid points at, with what reading and writing it needs.
 * list-read.js reads with it too. A new target (lib `parseNewTarget`) is made
 * on send, called `newName`.
 */
export async function resolveTarget(uuid, newName = '') {
  const made = parseNewTarget(uuid);
  if (made) return { ...made, name: newName.trim() || game.i18n.localize('HM-BRIDGE.list-new-name'), isNew: true };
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
    return { kind, docType: 'Actor', name: doc.name, actor: doc };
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

/** An actor's source sits under `details`; the planner reads `system.source`. */
const withActorSource = (data) => ({ ...data, system: { ...data.system, source: data.system?.details?.source } });

/** The documents the planner compares the list with, and what Import from Foundry reads. */
export async function targetDocs(target, kind) {
  if (target.isNew) return [];
  const read = (raw, container = null) => readTargetDocs(raw, { kind, container, currencies: currencies() });
  if (target.pack) {
    const index = [...(await target.pack.getIndex({ fields: PACK_FIELDS }))];
    return read(target.docType === 'Actor' ? index.map(withActorSource) : index);
  }
  if (target.container) return read([...(await target.container.system.contents)], target.container.id);
  if (target.kind === 'encounter') return encounterDocs(target.actor, kind);
  if (target.kind === 'spellpage') return read(await spellPageDocs(target));
  if (target.kind === 'rolltable') return read(await rollTableDocs(target));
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
    docs.set(result.documentUuid, doc instanceof Actor ? withActorSource(data) : data);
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

/** Each add's entity, scaled when the entry says so, or the add moves to `refuse`. */
async function resolveAdds(plan) {
  const entities = new Map();
  const add = [];
  for (const item of plan.add) {
    // A table's text row has nothing to look up.
    if (item.as === 'text') {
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
  const patch = { [`flags.${CONSTANTS.MODULE_ID}.list`]: { file: list.file, name: list.name } };
  // Neptunium flags a scaled creature like its base, so the scaling is ours to record.
  if (add.entry.customHashId) patch[`flags.${CONSTANTS.MODULE_ID}.customHashId`] = add.entry.customHashId;
  if (add.price !== undefined) patch['system.price'] = { value: add.price, denomination: 'gp' };
  // Neptunium only applies a quantity on actors; folders and packs need it set.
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
  });
  const entities = await resolveAdds(plan);
  if (dryRun) return { plan };
  if (target.isNew) await makeHolder(target);

  // Keep what landed and report what didn't, rather than stopping at a failure.
  const out = { plan, sent: 0, failed: [] };
  // An item superseded by one of another type is swapped once its import is done with it (intercept.js, RETYPING).
  await retypes.hold(async () => {
    if (target.kind === 'encounter') {
      await sendToEncounter(api, target, plan, entities, list, importTo, out);
    } else if (target.kind === 'spellpage') {
      await sendToSpellPage(api, target, plan, entities, list, importTo, out);
    } else if (target.kind === 'rolltable') {
      await sendToRollTable(api, target, docs, plan, entities, list, importTo, out);
    } else {
      await sendToHolder(api, target, plan, entities, list, out);
    }
  });
  if (out.sent) {
    ui.notifications.info(game.i18n.format('HM-BRIDGE.list-sent', { list: list.name, name: target.name }));
  }
  return out;
}

/** A new folder or world compendium, made just before the send fills it. Spell lists and roll tables are made by their sends. */
async function makeHolder(target) {
  if (target.kind === 'folder') {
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
 * The world's or compendiums' creature for an entry, if there is one: world
 * actors first, then Actor compendiums. Returns its uuid.
 */
async function findCreature(entry) {
  const read = (raw) => readTargetDocs(raw, { kind: 'creatures', currencies: {} });
  const world = read(game.actors.filter((a) => a.type === 'npc').map((a) => ({ ...withActorSource(a.toObject()), id: a.uuid })));
  const inWorld = world.find((doc) => matchEntry(entry, doc));
  if (inWorld) return inWorld.id;
  return findInPacks(entry, 'Actor', 'npc', (raw) => read(raw.map(withActorSource)));
}

/** The first compendium document of `type` matching the entry, as a uuid. */
async function findInPacks(entry, documentName, type, read) {
  for (const pack of game.packs.filter((p) => p.documentName === documentName)) {
    const index = [...(await pack.getIndex({ fields: PACK_FIELDS }))].filter((d) => d.type === type);
    const found = read(index).find((doc) => matchEntry(entry, doc));
    if (found) return pack.getUuid(found.id);
  }
  return null;
}

/** An item in the world's Items, then in Item compendiums. */
async function findItem(entry) {
  const read = (raw) => readTargetDocs(raw, { kind: 'items', currencies: {} });
  const world = read(game.items.map((i) => ({ ...i.toObject(), id: i.uuid })));
  const inWorld = world.find((doc) => matchEntry(entry, doc));
  if (inWorld) return inWorld.id;
  for (const pack of game.packs.filter((p) => p.documentName === 'Item')) {
    const found = read([...(await pack.getIndex({ fields: PACK_FIELDS }))]).find((doc) => matchEntry(entry, doc));
    if (found) return pack.getUuid(found.id);
  }
  return null;
}

/** Whatever the world or a compendium already has for an entry, by its page. */
function findExisting(entry) {
  if (entry.page === 'spells.html') return findSpell(entry);
  if (entry.page === 'bestiary.html') return findCreature(entry);
  return findItem(entry);
}

/**
 * A table is always rebuilt to match the list: each result links what the
 * table already had, else what the world or a compendium has, else what
 * Neptunium imports into `importTo` (the world directory when unset). An
 * entry that can't be had any of those ways becomes text, by name.
 */
async function sendToRollTable(api, target, docs, plan, entities, list, importTo, out) {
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
      let uuid = at >= 0 ? unused.splice(at, 1)[0].documentUuid : await findExisting(entry);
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

/** A spell to link: compendiums first, since a spell list usually points there, then world Items. */
async function findSpell(entry) {
  const read = (raw) => readTargetDocs(raw, { kind: 'spells', currencies: {} });
  const inPacks = await findInPacks(entry, 'Item', 'spell', read);
  if (inPacks) return inPacks;
  const world = read(game.items.filter((i) => i.type === 'spell').map((i) => ({ ...i.toObject(), id: i.uuid })));
  return world.find((doc) => matchEntry(entry, doc))?.id ?? null;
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
async function sendToSpellPage(api, target, plan, entities, list, importTo, out) {
  const destination = importTo ? await resolveTarget(importTo) : null;
  if (destination?.pack?.locked) {
    throw new Error(game.i18n.format('HM-BRIDGE.err-pack-locked', { name: destination.name }));
  }
  const page = target.page ?? (await createSpellPage(target.name));
  const adds = [];
  for (const add of plan.add) {
    try {
      const entity = entities.get(add);
      let uuid = await findSpell(add.entry);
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
async function sendToEncounter(api, target, plan, entities, list, importTo, out) {
  const members = foundry.utils.deepClone(target.actor.system.toObject().members ?? []);
  // No destination: Neptunium's own default folder in the world directory.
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
