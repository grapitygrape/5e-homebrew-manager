/**
 * lib/write.js — the bookkeeping for writing finished documents into a compendium.
 *
 * The manager's exporters build complete Foundry documents (synced from
 * 5etools-rebuild into engine/json-renderer/foundry/);
 * the bridge only puts them in a pack. These are the pure parts: the pack's
 * name from its label, which documents replace ones already there, a check
 * that a document is one the pack can hold, and which ones go.
 *
 * Also the folders an export goes in: the Compendium sidebar folder its compendia sit in, and
 * the folders inside each compendium.
 *
 * Pure: no `game`, `ui` or `document`, so Vitest runs it directly.
 */

/** A world compendium's name from its label: "My Book spells" → "my-book-spells". */
export function packSlug(label) {
  return (
    String(label ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'export'
  );
}

/** The first name of `base`, `base-2`, `base-3` … that `taken` doesn't have. */
export function freeName(base, taken) {
  let name = base;
  for (let n = 2; taken(name); n++) name = `${base}-${n}`;
  return name;
}

const SCOPE = 'foundry-homebrew-bridge';

const getPath = (o, path) =>
  path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);

function setPath(o, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  let at = o;
  for (const k of keys) at = at[k] && typeof at[k] === 'object' ? at[k] : (at[k] = {});
  at[last] = value;
}

/**
 * An exported item that names a compendium item (a creature's gear), made
 * that item: the compendium's data with the export's id, quantity and
 * equipped state, and the fields the export's `keep` lists (a weapon keeps
 * the stat block's name, text, attack and uses). With no compendium item
 * (`source` null: it's gone from the world), the export's own item, unlinked.
 * @param {Record<string, any>} item the exported item
 * @param {Record<string, any> | null} source the compendium item's `toObject()` data
 * @returns {Record<string, any>}
 */
export function linkedItem(item, source) {
  const link = item?.flags?.[SCOPE];
  if (!link?.compendiumSource) return item;
  const { compendiumSource, keep = [], ...rest } = link;
  const flags = { ...item.flags };
  if (Object.keys(rest).length) flags[SCOPE] = rest;
  else delete flags[SCOPE];
  if (!source) return { ...item, flags };
  const out = structuredClone(source);
  out._id = item._id;
  delete out.folder;
  out.system ??= {};
  for (const path of keep) {
    const v = getPath(item, path);
    if (v !== undefined) setPath(out, path, structuredClone(v));
  }
  if (item.system?.quantity != null) out.system.quantity = item.system.quantity;
  if (item.system?.equipped != null) out.system.equipped = item.system.equipped;
  out.flags = { ...(out.flags ?? {}), ...flags };
  out._stats = { ...(out._stats ?? {}), compendiumSource };
  return out;
}

const ID = /^[a-zA-Z0-9]{16}$/;

const UNREADABLE = "Foundry can't read the one it has, so that was left alone. Open it in Foundry or delete it there, then try again";

const KEPT = ' (the earlier one was kept)';

/** Whether it's the same document, whenever it was written; `a` undefined: none. */
const isSame = (a, b) => {
  const text = (d) => JSON.stringify({ ...d, _stats: undefined });
  return !!a && text(a) === text(b);
};

/**
 * Sort an export into what replaces a document already in the pack and what's new.
 * A document with no usable id is refused: ids are what make a second export
 * overwrite the first instead of adding copies. `refused` has the document's
 * id, but not one it shares: that would name the other, which goes.
 * @param {Set<string>} existing ids already in the pack
 * @param {{ _id?: string, name?: string, type?: string }[]} documents
 * @param {string[]} [types] subtypes the pack's document class allows
 */
export function planWrite(existing, documents, types) {
  const replace = [];
  const create = [];
  const refused = [];
  const seen = new Set();
  for (const doc of documents ?? []) {
    const name = String(doc?.name ?? '?');
    if (!doc || typeof doc !== 'object' || !ID.test(String(doc._id ?? ''))) {
      refused.push({ name, error: 'has no 16-character id' });
    } else if (seen.has(doc._id)) {
      refused.push({
        name,
        error: 'shares its id with another document in this export',
      });
    } else if (types && doc.type && !types.includes(doc.type)) {
      refused.push({
        id: doc._id,
        name,
        error: `is a "${doc.type}", which this world's system doesn't have`,
      });
    } else {
      seen.add(doc._id);
      (existing.has(doc._id) ? replace : create).push(doc);
    }
  }
  return { replace, create, refused };
}

/**
 * A compendium's documents by id: what each holds, and which ids are on its
 * list though Foundry can't read them, as can happen after an upgrade of the
 * system. Foundry gives one that no longer validates all the same, marked
 * `invalid`; it wouldn't take that back. One that throws while it's built takes
 * the others with it, so then they're read one at a time.
 * @param {string[]} ids
 * @param {object} pack the compendium
 * @param {{ has: (id: string) => boolean }} pack.index its live list
 * @param {(ids: string[]) => Promise<{ id: string, invalid?: boolean, toObject: () => any }[]>} pack.load
 * @returns {Promise<{ stored: Map<string, any>, unreadable: string[] }>}
 */
export async function readDocuments(ids, { index, load }) {
  const stored = new Map();
  const take = (docs) => {
    for (const d of docs) if (!d.invalid) stored.set(d.id, d.toObject());
  };
  if (ids.length) {
    try {
      take(await load(ids));
    } catch {
      // Asking for none only fails when it's the world's trouble, not a document's.
      await load([]);
      for (const id of ids) take(await load([id]).catch(() => []));
    }
  }
  return { stored, unreadable: ids.filter((id) => !stored.has(id) && index.has(id)) };
}

/**
 * Write a plan's documents. A replacement can only be made once the old
 * document is deleted, so the old ones are read first and put back where the
 * new one isn't accepted. One whose old document can't be read isn't replaced,
 * as nothing could be put back. Foundry skips an invalid document without an
 * error, so what was made is compared with what was asked for.
 * `failed` names each by id; `lost`: the old one was deleted, and couldn't be
 * put back. A delete that fails may have taken some all the same, so what's
 * there is looked at again; when that can't be done, neither is claimed.
 * @param {{ replace: any[], create: any[] }} plan from `planWrite`
 * @param {object} pack the compendium
 * @param {(ids: string[]) => Promise<any[]>} pack.load the data of those it can read
 * @param {(ids: string[]) => Promise<unknown>} pack.remove
 * @param {(docs: any[]) => Promise<string[]>} pack.create the ids it made
 * @param {(doc: any) => string | undefined} [pack.problem] why Foundry won't take a document
 * @returns {Promise<{ written: number, replaced: number, failed: { id: string, name: string, error: string, lost?: true }[] }>}
 */
export async function writeDocuments(plan, { load, remove, create, problem }) {
  const ids = plan.replace.map((d) => d._id);
  const before = new Map();
  if (ids.length) {
    for (const old of await load(ids)) before.set(old._id, old);
  }
  let undeleted = '';
  const still = new Set();
  if (before.size)
    try {
      await remove([...before.keys()]);
    } catch (err) {
      undeleted = err?.message ?? String(err);
      // Unread, they're all tried: Foundry won't make one whose id is there.
      for (const old of await load([...before.keys()]).catch(() => [])) still.add(old._id);
    }
  const all = [...plan.replace.filter((d) => before.has(d._id) && !still.has(d._id)), ...plan.create];
  const made = new Set();
  const errors = new Map();
  const write = async (docs) => {
    for (const id of await create(docs)) made.add(id);
  };
  try {
    if (all.length) await write(all);
  } catch {
    // One document can fail the whole batch: write them singly to find it.
    for (const doc of all)
      await write([doc]).catch((err) =>
        errors.set(doc._id, err?.message ?? String(err)),
      );
  }
  const failed = plan.replace
    .filter((d) => !before.has(d._id))
    .map((d) => ({ id: d._id, name: String(d.name ?? '?'), error: UNREADABLE }));
  for (const doc of plan.replace)
    if (still.has(doc._id)) failed.push({ id: doc._id, name: String(doc.name ?? '?'), error: undeleted + KEPT });
  for (const doc of all) {
    if (made.has(doc._id)) continue;
    let error =
      errors.get(doc._id) ?? problem?.(doc) ?? "Foundry didn't accept it";
    const old = before.get(doc._id);
    let lost = false;
    if (old) {
      const back = await create([old]).catch(() => []);
      // A module can stop the delete: then the old one is there, and can't be made again.
      const there = back.length ? old : await load([doc._id]).then(([d]) => d, () => null);
      lost = there !== null && !isSame(there, old);
      error += lost
        ? " (the earlier one couldn't be put back)"
        : there
          ? KEPT
          : " (it isn't known whether the earlier one is still there)";
    }
    failed.push({ id: doc._id, name: String(doc.name ?? '?'), error, ...(lost && { lost }) });
  }
  return {
    written: made.size,
    replaced: ids.filter((id) => made.has(id)).length,
    failed,
  };
}

/**
 * Delete the documents a write names, after it. Ones the compendium doesn't
 * have are skipped, and so is one the write was also given: refused, its old
 * version was put back to stay. What was written stands either way, so a
 * delete that fails is reported, not thrown. What went is read off the
 * compendium's list: Foundry leaves a document that no longer validates out of
 * its answer, though it deletes it.
 * @param {string[]|undefined} wanted ids
 * @param {object} pack the compendium
 * @param {Map<string, { name?: string }>} pack.index its live list
 * @param {{ _id?: string }[]} pack.given the documents the write was given
 * @param {(ids: string[]) => Promise<unknown>} pack.remove
 * @returns {Promise<{ removed: number, notRemoved: { id: string, name: string, error: string }[] }>}
 */
export async function removeDocuments(wanted, { index, given, remove }) {
  const kept = new Set(given.map((d) => d?._id));
  // Read before the delete, which takes them off the list.
  const names = new Map(
    (wanted ?? []).filter((id) => index.has(id) && !kept.has(id)).map((id) => [id, String(index.get(id).name ?? '?')]),
  );
  if (!names.size) return { removed: 0, notRemoved: [] };
  let error = "Foundry didn't delete it";
  try {
    await remove([...names.keys()]);
  } catch (err) {
    error = err?.message ?? String(err);
  }
  const notRemoved = [...names].filter(([id]) => index.has(id)).map(([id, name]) => ({ id, name, error }));
  return { removed: names.size - notRemoved.length, notRemoved };
}

// ── The world's own documents ────────────────────────────────────────────

/** Where a document sits and who may see it: the world's to say, not a write's. */
const PLACE = ['_id', '_stats', 'folder', 'sort', 'ownership'];

/**
 * Make a document hold `data`, in place: deleted and made again, as a
 * compendium's is, a world actor would leave its tokens and combats without it.
 * Only the fields that differ are sent, each whole, and what's inside it
 * (effects, a creature's items and theirs) is matched by id.
 * @param {any} doc a Foundry document
 * @param {Record<string, any>} data the whole document, as `toObject()` gives it
 */
export async function syncDocument(doc, data) {
  const now = doc.toObject();
  const embedded = Object.entries(doc.constructor.metadata?.embedded ?? {});
  const apart = new Set([...PLACE, ...embedded.map(([, field]) => field)]);
  const differs = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
  const own = Object.fromEntries(
    Object.entries(data).filter(([k, v]) => !apart.has(k) && differs(v, now[k])),
  );
  // As Foundry's own Import Data does: a field is replaced, not merged, so what was taken out goes.
  if (Object.keys(own).length) await doc.update(own, { diff: false, recursive: false });
  for (const [type, field] of embedded) {
    if (!Array.isArray(data[field])) continue;
    const had = new Map((now[field] ?? []).map((d) => [d._id, d]));
    const wanted = new Set(data[field].map((d) => d._id));
    const gone = [...had.keys()].filter((id) => !wanted.has(id));
    const added = data[field].filter((d) => !had.has(d._id));
    if (gone.length) await doc.deleteEmbeddedDocuments(type, gone);
    if (added.length) {
      const made = await doc.createEmbeddedDocuments(type, added, { keepId: true });
      if (made.length < added.length) throw new Error(`Foundry didn't accept everything new in ${doc.name}`);
    }
    for (const d of data[field])
      if (had.has(d._id) && differs(d, had.get(d._id))) await syncDocument(doc[field].get(d._id), d);
  }
}

/**
 * Write documents over the world's own, in place; answers as `writeDocuments`
 * does. One that isn't there any more is refused, not made. When Foundry
 * refuses part of one, it's put back as it was.
 * @param {{ get: (id: string) => any }} directory
 * @param {any[]} documents
 */
export async function updateDocuments(directory, documents) {
  const failed = [];
  let replaced = 0;
  for (const data of documents) {
    const name = String(data?.name ?? '?');
    const doc = directory.get(data?._id);
    if (!doc) {
      failed.push({ id: data?._id, name, error: 'is no longer in the world' });
      continue;
    }
    const before = doc.toObject();
    try {
      await syncDocument(doc, data);
      replaced++;
    } catch (err) {
      const back = await syncDocument(doc, before).then(() => true, () => false);
      failed.push({
        id: data._id,
        name,
        error: (err?.message ?? String(err)) + (back ? KEPT : " (the earlier one couldn't be put back)"),
        ...(!back && { lost: true }),
      });
    }
  }
  return { written: replaced, replaced, failed };
}

// ── Folders ──────────────────────────────────────────────────────────────

/** How deep Foundry nests Compendium folders in the sidebar
 * (`CONST.FOLDER_MAX_DEPTH`), and folders inside a compendium (one less). */
export const SIDEBAR_FOLDER_DEPTH = 4;
export const PACK_FOLDER_DEPTH = 3;

/**
 * The sidebar folder an export asked for, as a path of names: a name or a
 * list of them, trimmed, empty ones dropped, at most four deep.
 * @param {unknown} path
 * @returns {string[]}
 */
export function folderPath(path) {
  const list = Array.isArray(path) ? path : path == null ? [] : [path];
  return list
    .map((n) => String(n ?? '').trim())
    .filter(Boolean)
    .slice(0, SIDEBAR_FOLDER_DEPTH);
}

/** What a sidebar folder the bridge made is marked with (its flag): the path
 * it was made for, so the next export finds it even after the GM renames or
 * moves it. */
export const folderKey = (path) =>
  path.map((n) => String(n).trim().toLowerCase()).join('/');

/**
 * Which of the world's Compendium folders is the one at `name` under
 * `parent`: the one the bridge made for this path (by its key, wherever it
 * now is and whatever it's called), else one named `name` under `parent`.
 * @param {{ id: string, name: string, folder?: string|null, key?: string }[]} folders
 * @param {{ name: string, parent: string|null, key: string }} want
 * @returns {string|undefined}
 */
export function findSidebarFolder(folders, { name, parent, key }) {
  const same = (a, b) =>
    String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
  return (
    folders.find((f) => f.key && f.key === key) ??
    folders.find((f) => (f.folder ?? null) === (parent ?? null) && same(f.name, name))
  )?.id;
}

/**
 * Whether an export puts its compendium in the folder it asked for. A new
 * compendium, one never placed (`current` undefined), and one whose folder
 * is gone are placed; so is one in the book's own folder (`ours`). One the GM
 * put in any other folder, or took out of its folder (`current` null), stays
 * where they put it, as Foundry does for a module's `packFolders`.
 * @param {{ isNew: boolean, current: string|null|undefined, exists: boolean, ours: boolean, target: string }} p
 */
export function placePack({ isNew, current, exists, ours, target }) {
  if (current === target) return false;
  if (isNew || current === undefined) return true;
  if (current === null) return false;
  return !exists || ours;
}

const FOLDER_FIELDS = ['name', 'folder', 'sorting', 'sort', 'color'];

/**
 * Which of an export's folders inside a compendium are new, which changed,
 * and which can't be made. Folders keep the export's ids, so a second export
 * finds its own; one the GM renamed is renamed back, as its documents are
 * replaced.
 * @param {Map<string, object>} existing the compendium's folders by id (`toObject()` data)
 * @param {object[]} folders the export's, parents first
 * @param {string} type the compendium's document type
 * @returns {{ create: object[][], update: object[], refused: { name: string, error: string }[] }}
 *   `create` by depth, outermost first, so each parent is made before its children
 */
export function planFolders(existing, folders, type) {
  const create = [];
  const update = [];
  const refused = [];
  const depthOf = new Map();
  const existingDepth = (id) => {
    let depth = 0;
    const seen = new Set();
    for (let at = id; at && existing.has(at) && !seen.has(at); depth++) {
      seen.add(at);
      at = existing.get(at)?.folder ?? null;
    }
    return depth;
  };
  for (const f of folders ?? []) {
    const name = String(f?.name ?? '?');
    if (!f || typeof f !== 'object' || !ID.test(String(f._id ?? ''))) {
      refused.push({ name, error: 'has no 16-character id' });
      continue;
    }
    if (f.type && f.type !== type) {
      refused.push({ name, error: `is a folder for ${f.type}, in a compendium of ${type}` });
      continue;
    }
    const parent = f.folder ?? null;
    let depth;
    if (parent === null) depth = 1;
    else if (depthOf.has(parent)) depth = depthOf.get(parent) + 1;
    else if (existing.has(parent)) depth = existingDepth(parent) + 1;
    else {
      refused.push({ name, error: 'its parent folder is missing' });
      continue;
    }
    if (depth > PACK_FOLDER_DEPTH) {
      refused.push({ name, error: `would be more than ${PACK_FOLDER_DEPTH} folders deep` });
      continue;
    }
    depthOf.set(f._id, depth);
    const data = {
      _id: f._id,
      name,
      type,
      folder: parent,
      sorting: f.sorting === 'm' ? 'm' : 'a',
      sort: Number.isFinite(f.sort) ? f.sort : 0,
      color: f.color ?? null,
    };
    const have = existing.get(f._id);
    if (!have) {
      (create[depth - 1] ??= []).push(data);
      continue;
    }
    const changes = Object.fromEntries(
      FOLDER_FIELDS.filter((k) => (have[k] ?? null) !== data[k]).map((k) => [k, data[k]]),
    );
    if (Object.keys(changes).length) update.push({ _id: f._id, ...changes });
  }
  return { create: create.filter(Boolean), update, refused };
}

/**
 * Documents whose folder isn't in the compendium, without it, so no document
 * points at a folder the compendium lacks (a folder it refused, or an old
 * bridge's export).
 * @param {object[]} documents
 * @param {Set<string>} folderIds the compendium's folders
 */
export function dropMissingFolders(documents, folderIds) {
  return (documents ?? []).map((d) => {
    if (!d || typeof d !== 'object' || !d.folder || folderIds.has(d.folder)) return d;
    const { folder: _, ...rest } = d;
    return rest;
  });
}
