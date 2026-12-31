/**
 * lib/state/fake-world.ts: a Foundry world and the app's own files, for tests
 * of what lib/foundry-send.ts sends. The world keeps documents by id, as
 * Foundry does; a `readableWorld` answers `packRead` and writes with the bridge
 * module's own lib/write.js, so the two can't disagree. A test file mocks
 * lib/api with `fakeApi`:
 *
 *   vi.mock('#lib/api/index.ts', async () => (await import('./fake-world.ts')).fakeApi);
 */
import { vi } from 'vitest';
import {
  emptySendLog,
  parseSendLog,
  sendLogText,
  withSent,
  type SendLog,
  type SentUpdate,
  type WorldRef,
} from '../engine/foundry/send-log.ts';
import {
  parseCopies,
  withCopies,
  type CopiesUpdate,
  type PackCopies,
} from '../engine/foundry/sent-copies.ts';
import {
  changedEdits,
  editsText,
  parseEdits,
  type EditsUndo,
  type SavedEdit,
} from '../engine/foundry/saved-edits.ts';
import {
  mergeNewest,
  mergeUndo,
  withEditsMoved,
  withMoved,
} from '../engine/foundry/world-merge.ts';
import type { ExportIo } from '../foundry-export.ts';
import {
  lostByRow,
  parseUndo,
  type EntryUndo,
  type UndoUpdate,
} from '../engine/foundry/entry-undo.ts';
import {
  dropMissingFolders,
  linkedItem,
  planWrite,
  readDocuments,
  removeDocuments,
  writeDocuments,
} from '../../../foundry-homebrew-bridge/scripts/lib/write.js';
import { savedUndo, type HeldUpdate } from '../engine/foundry/held-docs.ts';
import { textHash } from '../engine/intake/state.ts';
import { isObj, type Obj } from '../util.ts';

const empty = () => ({
  log: emptySendLog() as SendLog,
  /** The copies kept, by world and compendium, and the saves asked for. */
  copies: {} as Record<string, PackCopies>,
  saves: [] as CopiesUpdate[],
  /** Which of the next saves of copies fail; `noCopies`: all. */
  failing: [] as boolean[],
  noCopies: false,
  noLog: false,
  /** By world and entry. */
  undo: {} as Record<string, EntryUndo | null>,
  noUndo: false,
  /** The edits saved from Foundry; `noEdits`: their file can't be read; `noEditSaves`: nor written. */
  edits: [] as SavedEdit[],
  noEdits: false,
  noEditSaves: false,
  /** Those of `undo` that can't be opened now. */
  locked: new Set<string>(),
});

/** What the app has on disk; `resetDisk` before each test. */
export const disk = empty();
export const resetDisk = (): void => void Object.assign(disk, empty());

const FULL = 'The disk is full.';

/** An undo as its file has it; a test damages one by putting something else there. */
function undoAt(at: string): EntryUndo | null {
  if (!disk.locked.has(at))
    try {
      return parseUndo(JSON.stringify(disk.undo[at] ?? null));
    } catch {
      // Told the same as one that's locked.
    }
  throw new Error("The record of this entry's last update couldn't be read.");
}

/** What the open world answers about its compendia; each `world()` puts itself here. */
export const catalog = { packs: vi.fn(), rows: vi.fn() };

/** The edits as their file has them. */
function savedEdits(): SavedEdit[] {
  if (disk.noEdits) throw new Error("foundry-edits.json couldn't be read.");
  return parseEdits(editsText(disk.edits));
}

export const fakeApi = {
  getSendLog: async (_file: string, world?: WorldRef) => {
    if (world?.was !== undefined) {
      const { key, was } = world;
      const move = <T>(all: Record<string, T>, both: (a: T, b: T) => T) => {
        for (const at of Object.keys(all)) {
          if (!at.startsWith(`${was} `)) continue;
          const to = key + at.slice(was.length);
          all[to] = to in all ? both(all[to], all[at]) : all[at];
          delete all[at];
        }
      };
      move(disk.copies, mergeNewest);
      move(disk.undo, mergeUndo);
      if (!disk.noEdits) disk.edits = withEditsMoved(savedEdits(), world);
      disk.log = withMoved(disk.log, world);
    }
    return parseSendLog(sendLogText(disk.log));
  },
  recordSent: async (_file: string, u: SentUpdate) => {
    if (disk.noLog) throw new Error(FULL);
    disk.log = withSent(disk.log, u);
  },
  saveSentCopies: async (_file: string, u: CopiesUpdate) => {
    disk.saves.push(u);
    if (disk.failing.shift() || disk.noCopies) throw new Error(FULL);
    const at = `${u.world} ${u.pack}`;
    disk.copies[at] = withCopies(disk.copies[at] ?? {}, u);
  },
  getSentCopies: async (_file: string, w: string, pack: string) =>
    parseCopies(JSON.stringify(disk.copies[`${w} ${pack}`] ?? {})),
  getEntryUndo: async (_file: string, w: string, row: string) =>
    undoAt(`${w} ${row}`),
  getLostDocs: async (_file: string, w: string) => {
    const unread: Record<string, string> = {};
    const read = Object.keys(disk.undo)
      .filter((at) => at.startsWith(`${w} `))
      .map((at) => {
        try {
          return undoAt(at);
        } catch {
          unread[textHash(at.slice(w.length + 1))] = `${at}.json`;
          return null;
        }
      });
    return { lost: structuredClone(lostByRow(read)), unread };
  },
  saveEntryUndo: async (_file: string, u: UndoUpdate | HeldUpdate) => {
    if (disk.noUndo) throw new Error(FULL);
    const at = `${u.world} ${u.row}`;
    disk.undo[at] = structuredClone(savedUndo(undoAt(at), u));
  },
  getSavedEdits: async () => savedEdits(),
  changeSavedEdits: async (
    _file: string,
    change: { add?: SavedEdit[]; remove?: string[]; undo?: EditsUndo },
  ) => {
    if (disk.noEditSaves) throw new Error(FULL);
    const before = savedEdits();
    disk.edits = changedEdits(before, change);
    return before;
  },
  getFoundryCatalogPacks: catalog.packs,
  getFoundryCatalogRows: catalog.rows,
  getFoundryWorldInfo: vi.fn(),
  getItemPrices: vi.fn(),
  openFoundryPack: vi.fn(),
  readHomebrewFile: vi.fn(),
  writeFoundryPack: vi.fn(),
  readFoundryPack: vi.fn(),
};

/** A world whose compendia are `<prefix>.<type>`. `refuse`: names it won't take. */
export function world(brew: Obj, prefix = 'world') {
  const docs = new Map<string, Obj>();
  const refuse = new Set<string>();
  const kinds = new Map<string, string>();
  const file = { brew };
  const inPack = (pack: string) =>
    [...docs.keys()]
      .filter((k) => k.startsWith(`${pack}/`))
      .map((k) => k.slice(pack.length + 1));
  /** Makes it the world that's open, when a test has more than one. */
  const open = (): void => {
    catalog.packs.mockImplementation(async () =>
      [...kinds.keys()].map((collection) => ({
        collection,
        packageType: prefix === 'world' ? 'world' : 'module',
        count: inPack(collection).length,
      })),
    );
    catalog.rows.mockImplementation(async (_c: string, pack: string) => ({
      rows: inPack(pack).map((id) => ({
        uuid: `Compendium.${pack}.${kinds.get(pack)}.${id}`,
      })),
    }));
  };
  open();
  /** As the module's packs.js finds one: by id alone when it's given, else by the type; a new one gets a name nobody has. */
  const packFor = ({ key, id }: { key: string; id?: string }): string => {
    const usual = `${prefix}.${key}`;
    if (!id) return usual;
    if (kinds.has(id)) return id;
    let name = usual;
    for (let n = 2; kinds.has(name); n++) name = `${usual}-${n}`;
    return name;
  };
  const io = {
    read: async () => structuredClone(file.brew),
    edits: fakeApi.getSavedEdits,
    worldInfo: async () => ({ spellProperties: ['vocal'], statuses: [] }),
    openPack: async (
      _c: string,
      label: string,
      kind: string,
      clear: boolean,
      _f: unknown,
      o: { key: string; id?: string },
    ) => {
      const pack = packFor(o);
      kinds.set(pack, kind);
      const there = [...docs.keys()].filter((k) => k.startsWith(`${pack}/`));
      if (clear) for (const k of there) docs.delete(k);
      return {
        pack,
        label,
        existed: there.length > 0,
        cleared: clear ? there.length : 0,
      };
    },
    writePack: async (_c: string, pack: string, documents: Obj[]) => {
      const failed = documents
        .filter((d) => refuse.has(String(d.name)))
        .map((d) => ({ name: String(d.name), error: 'no' }));
      for (const d of documents)
        if (!refuse.has(String(d.name)))
          docs.set(`${pack}/${String(d._id)}`, d);
      return { written: documents.length - failed.length, replaced: 0, failed };
    },
  } as unknown as ExportIo;
  return {
    io,
    open,
    docs,
    refuse,
    file,
    kinds,
    packFor,
    named: (name: string) => [...docs.values()].filter((d) => d.name === name),
    /** A compendium deleted in Foundry. */
    drop(pack: string) {
      for (const id of inPack(pack)) docs.delete(`${pack}/${id}`);
      kinds.delete(pack);
    },
    /** One the GM duplicated, with some of the same documents. */
    duplicate(pack: string, as: string, some: number) {
      kinds.set(as, kinds.get(pack)!);
      for (const id of inPack(pack).slice(0, some))
        docs.set(`${as}/${id}`, docs.get(`${pack}/${id}`)!);
    },
  };
}

/** As it goes over the wire: no undefined fields, nothing shared. */
const wired = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Every text in `value` as Foundry's server tidies it. */
function tidied(value: unknown): unknown {
  if (typeof value === 'string')
    return value.replaceAll('&nbsp;', '\u00a0').replace(/<(hr|br)>/g, '<$1 />');
  if (Array.isArray(value)) return value.map(tidied);
  return isObj(value)
    ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tidied(v)]))
    : value;
}

/**
 * `world`, with a bridge of 1.20.0: `forms` fills in defaults and looks up a
 * creature's gear, a write stamps what it stores and tidies its text, and a
 * document that's refused is put back as it was.
 */
export function readableWorld(brew: Obj) {
  const w = world(brew);
  const { docs, refuse } = w;
  /** What a creature's gear links to, by uuid. */
  const gear = new Map<string, Obj>();
  /** Names or ids it won't delete, and those it can't put back once refused. */
  const undeletable = new Set<string>();
  const lost = new Set<string>();
  /** Those it lists and can't read, as after an upgrade of its system. */
  const unreadable = new Set<string>();
  /** Folders inside the compendia, by `<pack>/<id>`. */
  const folders = new Map<string, Obj>();
  /** The commands that change or make something, in order. */
  const log: {
    action: 'open' | 'write';
    pack: string;
    documents: string[];
    remove: string[];
  }[] = [];
  const state = { closed: false, tick: 0 };
  /** Run before a command is answered; a test closes the world in it, or edits. */
  const hooks = {
    before: (_action: 'open' | 'read' | 'write', _pack: string): void =>
      undefined,
    /** Between a write's delete and its create. */
    deleted: (_pack: string): void => undefined,
    /** What dnd5e makes of a document's older fields when it stores it. */
    stored: (doc: Obj): Obj => doc,
    /** Once a write is done, before it's answered: closed here, only the answer is lost. */
    written: (_pack: string): void => undefined,
  };
  const enter = (action: 'open' | 'read' | 'write', pack: string): void => {
    hooks.before(action, pack);
    if (state.closed) throw new Error('Foundry went away.');
  };
  const known = (pack: string): Map<string, Obj> =>
    new Map(
      [...docs]
        .filter(([k]) => k.startsWith(`${pack}/`))
        .map(([k, d]) => [k.slice(pack.length + 1), d]),
    );
  const isIn = (names: ReadonlySet<string>, d: Obj): boolean =>
    names.has(String(d.name)) || names.has(String(d._id));

  /** Those of a compendium, as the bridge reads them. */
  const readIn = (pack: string, ids: string[]) => {
    const index = known(pack);
    const load = async (some: string[]) =>
      some.flatMap((id) => {
        const doc = index.get(id);
        return doc
          ? [{ id, invalid: isIn(unreadable, doc), toObject: () => doc }]
          : [];
      });
    return readDocuments(ids, { index, load });
  };

  const form = (doc: Obj): Obj => {
    const items = (doc.items as Obj[] | undefined)?.map((i) => {
      const uuid = (
        (i.flags as Obj | undefined)?.['foundry-homebrew-bridge'] as
          Obj | undefined
      )?.compendiumSource;
      return uuid ? linkedItem(i, gear.get(String(uuid)) ?? null) : i;
    });
    const stored = wired({
      img: 'icons/svg/item-bag.svg',
      effects: [],
      flags: {},
      folder: null,
      sort: 0,
      ownership: { default: 0 },
      ...doc,
      ...(items && { items }),
      _stats: { ...(doc._stats as Obj), systemVersion: '6.1.2' },
    });
    return hooks.stored(stored);
  };
  const { openPack } = w.io;
  const io: ExportIo = {
    ...w.io,
    openPack: async (...ask) => {
      const pack = w.packFor(ask[5] as { key: string; id?: string });
      enter('open', pack);
      log.push({ action: 'open', pack, documents: [], remove: [] });
      return { ...(await openPack(...ask)), makesFolders: true };
    },
    readPack: async (_c, pack, ids, documents = []) => {
      enter('read', pack);
      if (!w.kinds.has(pack))
        throw new Error(`There is no compendium ${pack}.`);
      const read = await readIn(pack, ids);
      return {
        stored: wired(ids.flatMap((id) => read.stored.get(id) ?? [])),
        missing: ids.filter((id) => !known(pack).has(id)),
        unreadable: read.unreadable,
        forms: wired(documents).map((d) =>
          d.name === 'Unreadable' ? null : form(d),
        ),
      };
    },
    writePack: async (_c, pack, documents, wanted = [], remove = []) => {
      enter('write', pack);
      if (!w.kinds.has(pack))
        throw new Error(`There is no compendium ${pack}.`);
      for (const f of wanted) folders.set(`${pack}/${String(f._id)}`, wired(f));
      const there = new Set(
        [...folders.keys()].map((k) => k.slice(pack.length + 1)),
      );
      const given = dropMissingFolders(wired(documents), there) as Obj[];
      log.push({
        action: 'write',
        pack,
        documents: given.map((d) => String(d.name)),
        remove: [...remove],
      });
      const plan = planWrite(new Set(known(pack).keys()), given, undefined);
      const old = new Set<unknown>();
      const drop = (ids: string[]) =>
        ids.forEach((id) => docs.delete(`${pack}/${id}`));
      const result = await writeDocuments(plan, {
        load: async (ids) => {
          const was = [...(await readIn(pack, ids)).stored.values()];
          was.forEach((d) => old.add(d));
          return was;
        },
        remove: async (ids) => {
          drop(ids);
          hooks.deleted(pack);
        },
        create: async (all) => {
          if (state.closed) throw new Error('Foundry went away.');
          const bad = all.find((d: Obj) =>
            old.has(d) ? isIn(lost, d) : isIn(refuse, d),
          );
          if (bad) throw new Error('no');
          for (const d of all as Obj[]) {
            const made = tidied(form(d)) as Obj;
            state.tick++;
            docs.set(`${pack}/${String(d._id)}`, {
              ...made,
              _stats: {
                ...(made._stats as Obj),
                createdTime: state.tick,
                modifiedTime: state.tick,
              },
            });
          }
          return all.map((d: Obj) => String(d._id));
        },
      });
      if (state.closed) throw new Error('Foundry went away.');
      const index = {
        has: (id: string) => docs.has(`${pack}/${id}`),
        get: (id: string) => docs.get(`${pack}/${id}`),
      } as unknown as Map<string, { name?: string }>;
      const removal = await removeDocuments(remove, {
        index,
        given,
        remove: async (ids) => {
          const kept = ids.filter((id) =>
            isIn(undeletable, docs.get(`${pack}/${id}`)!),
          );
          drop(ids.filter((id) => !kept.includes(id)));
          if (kept.length) throw new Error('It is locked.');
        },
      });
      hooks.written(pack);
      if (state.closed) throw new Error('Foundry went away.');
      return {
        written: result.written,
        replaced: result.replaced,
        failed: [...plan.refused, ...result.failed],
        ...removal,
      };
    },
  };
  return {
    ...w,
    io,
    gear,
    undeletable,
    lost,
    unreadable,
    folders,
    log,
    state,
    hooks,
    /** What a GM does to a document, by its name. */
    edit(name: string, change: (doc: Obj) => void) {
      const [key, doc] = [...docs].find(([, d]) => d.name === name)!;
      const now = structuredClone(doc);
      change(now);
      docs.set(key, {
        ...now,
        _stats: { ...(now._stats as Obj), modifiedTime: ++state.tick },
      });
    },
    /** One deleted in Foundry. */
    remove(name: string) {
      docs.delete([...docs].find(([, d]) => d.name === name)![0]);
    },
  };
}
