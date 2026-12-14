/**
 * write.js — put documents the manager built into a world compendium.
 *
 * The manager's exporters (synced from 5etools-rebuild) turn homebrew into
 * finished Foundry documents. This module doesn't convert anything: it reports
 * what the world supports (`worldInfo`), opens or makes a compendium
 * (`packOpen`), and writes a batch of documents into it (`packWrite`). A
 * document keeps the id the exporter gave it, so exporting again replaces it
 * in place and links to it keep working.
 *
 * Which documents replace, which are new and which are refused is in
 * lib/write.js, pure and tested.
 */

import {
  compendiumEntries,
  freeName,
  linkedItem,
  packSlug,
  planWrite,
} from './lib/write.js';

const compendiums = () => foundry.documents.collections.CompendiumCollection;

/** Every item in the world's Item compendia, for links to them. */
async function compendiumIndex() {
  const packs = [];
  for (const pack of game.packs) {
    if (pack.documentName !== 'Item') continue;
    try {
      const index = await pack.getIndex({
        fields: [
          'system.source.rules',
          'system.level',
          'system.type.value',
          'system.container',
        ],
      });
      packs.push({
        collection: pack.collection,
        packageType: pack.metadata.packageType,
        entries: [...index.values()],
      });
    } catch {
      // A compendium that won't index is left out.
    }
  }
  return compendiumEntries(packs);
}

/** What an exporter needs to know about this world before it builds documents. */
export async function worldInfo() {
  const statuses = CONFIG.statusEffects ?? [];
  return {
    system: game.system?.id ?? '',
    systemVersion: game.system?.version ?? '',
    foundryVersion: game.version ?? '',
    spellProperties: [...(CONFIG.DND5E?.validProperties?.spell ?? [])],
    statuses: statuses.map((s) => s.id),
    statusIcons: Object.fromEntries(
      statuses.map((s) => [s.id, s.img ?? s.icon]).filter(([, img]) => img),
    ),
    compendium: await compendiumIndex(),
  };
}

/**
 * The world compendium labelled `label` for `documentName`, made if missing.
 * With `clear`, an existing one is emptied first, for an export that should
 * leave nothing behind from the last one.
 * @param {{ label: string, documentName: string, clear?: boolean }} command
 */
export async function openPack({ label, documentName, clear = false }) {
  let pack = game.packs.find(
    (p) => p.metadata.packageType === 'world' && p.metadata.label === label,
  );
  if (pack && pack.documentName !== documentName) {
    throw new Error(
      game.i18n.format('HM-BRIDGE.err-pack-type', {
        label,
        has: pack.documentName,
        wants: documentName,
      }),
    );
  }
  const existed = Boolean(pack);
  if (!pack) {
    const name = freeName(packSlug(label), (n) => game.packs.has(`world.${n}`));
    pack = await compendiums().createCompendium({
      label,
      name,
      type: documentName,
    });
  }
  if (pack.locked) await pack.configure({ locked: false });
  let cleared = 0;
  if (clear && existed) {
    const ids = [...(await pack.getIndex()).keys()];
    if (ids.length)
      await pack.documentClass.deleteDocuments(ids, { pack: pack.collection });
    cleared = ids.length;
  }
  return {
    pack: pack.collection,
    label: pack.metadata.label,
    existed,
    cleared,
  };
}

/**
 * Write a batch of documents into a pack `openPack` returned. A document whose
 * id is already there replaces it; one the world refuses is reported and the
 * rest still land.
 * @param {{ pack: string, documents: object[] }} command
 */
/** Each document's items that name a compendium item, made that item. */
async function resolveLinks(documents) {
  const cache = new Map();
  const source = async (uuid) => {
    if (!cache.has(uuid))
      cache.set(
        uuid,
        fromUuid(uuid)
          .then((d) => d?.toObject() ?? null)
          .catch(() => null),
      );
    return cache.get(uuid);
  };
  const out = [];
  for (const doc of documents ?? []) {
    if (!Array.isArray(doc?.items)) {
      out.push(doc);
      continue;
    }
    const items = [];
    for (const item of doc.items) {
      const uuid = item?.flags?.['foundry-homebrew-bridge']?.compendiumSource;
      items.push(uuid ? linkedItem(item, await source(uuid)) : item);
    }
    out.push({ ...doc, items });
  }
  return out;
}

export async function writePack({ pack: id, documents: exported }) {
  // A creature's gear names its compendium item: copy that in.
  const documents = await resolveLinks(exported);
  const pack = game.packs.get(id);
  if (!pack)
    throw new Error(game.i18n.format('HM-BRIDGE.err-no-pack', { pack: id }));
  if (pack.locked) await pack.configure({ locked: false });
  const cls = pack.documentClass;
  const index = await pack.getIndex();
  const plan = planWrite(new Set(index.keys()), documents, cls.TYPES);
  const failed = [...plan.refused];
  if (plan.replace.length)
    await cls.deleteDocuments(
      plan.replace.map((d) => d._id),
      { pack: id },
    );
  const all = [...plan.replace, ...plan.create];
  let written = 0;
  try {
    written = (await cls.createDocuments(all, { pack: id, keepId: true }))
      .length;
  } catch {
    // One document the world won't take fails the whole batch: write them singly to find it.
    for (const doc of all) {
      try {
        written += (
          await cls.createDocuments([doc], { pack: id, keepId: true })
        ).length;
      } catch (err) {
        failed.push({
          name: String(doc.name ?? '?'),
          error: err?.message ?? String(err),
        });
      }
    }
  }
  return { written, replaced: plan.replace.length, failed };
}
