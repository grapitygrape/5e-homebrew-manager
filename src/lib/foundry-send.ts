/**
 * lib/foundry-send.ts — send the entries ticked on Send to Foundry, and keep
 * the log of what each world got, with a copy of each document.
 *
 * FLOW
 *   read the file, its accepted translation and the edits saved from Foundry, once → work out each entry's
 *   version from them → export (lib/foundry-export.ts) only the documents of
 *   the ticked entries → before the first write, note on the lines of those with something prepared that it
 *   may be there → after each compendium, log the entries it took whole
 *   (engine/foundry/send-log.ts), then read back the documents it took (bridge
 *   1.20.0) and keep them as they went and as Foundry stored them
 *   (engine/foundry/sent-copies.ts).
 *
 * WHAT'S THERE ALREADY
 *   Before the first write it knows of every document that goes whether the
 *   world has it, from a fresh look (lib/foundry-keep.ts). With `existing`
 *   unset, one that's there is merged, so an edit made in Foundry stays; and when
 *   nothing tells the edits, nothing is written and the outcome `asks`. Only an
 *   explicit yes writes over what's there: `existing: 'replace'`, "Empty first",
 *   or a module export, whose compendia are its own. A yes is for what was there
 *   when it was asked (`asked`): that's looked at again right before each batch,
 *   and what changed since is left alone and named. "Empty first" looks at all of
 *   it once before it empties anything, and asks again when something changed. The
 *   Manual Steps journal is merged like the rest (lib/foundry-steps.ts), unless the
 *   yes had it in it.
 *
 *   With a send of one entry (`one`) a yes is for that entry's documents. What
 *   only goes along with it, as both journals do and an item another entry has too,
 *   is merged by its own copy, or left alone and named (`keepAlong`).
 *
 * STOPPED HALFWAY
 *   What Foundry has of a document is kept in the app before it's written over,
 *   until it's seen there again (lib/foundry-hold.ts): the bridge deletes it
 *   first. A compendium that's emptied loses its log lines and copies before
 *   that, so what doesn't come back isn't taken for something a GM removed.
 *
 * LINKS TO WHAT DOESN'T GO
 *   A document is written with the compendium of each one it links to, or with
 *   none, which is a dead link: a part of a book sent without knowing where the
 *   rest is would break links that work. So a part first reads what the world
 *   has now, not what the page read earlier. An entry sent before what it links
 *   to is logged with that, and says so once it's there.
 *
 * AS A MODULE
 *   An entry has one line for a world. The one that says what went to the world's
 *   own compendia stays as it is when the book is exported as a module there: Send
 *   and Update go by it. Once nothing it names is in the world any more, and no undo
 *   file holds any of it as lost, the entry has moved, and is logged as the module's,
 *   as one that never went there is. When that can't be told, its line stays.
 *
 * WITH `merge` (lib/foundry-merge.ts: an update, or a send that keeps edits)
 *   What was refused is told by what the compendium has afterwards, not by name
 *   alone, so it's read back first. The copies are kept before the line: stopped
 *   between, the ones from before still tell the GM's edits, where a line newer
 *   than its copies would count as having none. So when the copies can't be
 *   saved, the line isn't either. A copy or line of what it left as it was says
 *   when that last went (`written`), so it doesn't pass for a send.
 *
 * REUSE NOTES
 *   - `sendBook` lists a file's entries for the page and for a send alike, from
 *     the same trial build, so the versions they compare are made the same way.
 *   - The export gets the copies read here, not the file again: an edit made
 *     while it runs then reads as changed since.
 */
import { getFoundryCatalogPacks, getFoundryCatalogRows, getSendLog, getSentCopies, recordSent, saveSentCopies } from '#lib/api/index.ts';
import {
  apiIo,
  isRefused,
  loadSiteFilesChecked,
  readOnce,
  runFoundryExport,
  STEPS_KEY,
  TRIAL_PACKS,
  type ExportIo,
  type ExportOutcome,
  type ExportRequest,
  type MergedPack,
  type SendAsks,
  type WrittenPack,
} from '#lib/foundry-export.ts';
import { compareEntry, readMost, type EntryComparison, type EntryTarget } from '#lib/foundry-compare.ts';
import { countedCopy, Holder } from '#lib/foundry-hold.ts';
import { canRead, editsLost, keepAlong, keepEdits, thereIn, type Kept } from '#lib/foundry-keep.ts';
import { NOT_ASKED, NOT_HELD, SINCE_ASKED } from '#lib/foundry-merge.ts';
import { planSteps } from '#lib/foundry-steps.ts';
import { lostIn } from '#lib/foundry-undo.ts';
import { inModule, isGone, type Present, type SentLine, type WorldLog, type WorldRef } from '#lib/engine/foundry/send-log.ts';
import { wentAt, type PackCopies, type SentCopy } from '#lib/engine/foundry/sent-copies.ts';
import { stampOf } from '#lib/engine/foundry/entry-undo.ts';
import { applyEdits } from '#lib/engine/foundry/apply-edits.ts';
import type { SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import { docKey, goingDocuments, listsSpells, missingLinks, ownDocuments, reachOf, sendRows, versionHash, type Reach, type SendRow } from '#lib/engine/foundry/send-rows.ts';
import { BRIDGE_FEATURES, type BridgeClientInfo, type RefusedDocument, type WantedCopy } from '#lib/engine/foundry/types.ts';
import { brewFamilies } from '#lib/engine/intake/families.ts';
import { applyIntakeOverlay, emptyOverlay, type IntakeOverlay } from '#lib/engine/intake/overlay.ts';
import { resolveFile } from '#lib/engine/json-renderer/api/index.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
  FOUNDRY_TYPES,
  showTables,
  writeBatches,
  type ExportedDocument,
  type ExportedPack,
} from '#lib/engine/json-renderer/foundry/index.ts';
import { errorText, type Obj } from '#lib/util.ts';

/** A file's entries, and what they become. */
export interface SendBook {
  /** The entries, each with the version of its text. */
  rows: SendRow[];
  /** What isn't built, so has no row or is missing from one, and why: a table that can't be rolled, a copy whose original isn't there. */
  failed: { name: string; error: string }[];
  /** All the site data its copies need was there. */
  complete: boolean;
  /** What a build may call a row or a part of it, when it fails. */
  namesOf(row: SendRow): string[];
  /** The rows a build's documents are in. */
  rowsOf(packs: ExportedPack[]): SendRow[];
  /** The build with these results in it and its edits on it, and the rows its documents are in. `aside`: the edits that no longer fit. */
  translated(overlay: IntakeOverlay): { rows: SendRow[]; packs: ExportedPack[]; aside: SavedEdit[] };
  /** The same book with these edits saved from Foundry in place of its own, without building it again. */
  withEdits(edits: readonly SavedEdit[]): SendBook;
  /** `translated` has it ready. Otherwise it takes seconds for a large book, and nothing else runs meanwhile. */
  isBuilt(overlay: IntakeOverlay): boolean;
  /**
   * About the longest that comparing an entry (lib/foundry-compare.ts) holds everything else up, in
   * milliseconds: making this, or the build with the translation and three looks at whose its documents are,
   * and putting its edits on either.
   */
  holdMs: number;
}

export function sendBook(brew: Obj, siteFiles: unknown[], complete = true, edits: readonly SavedEdit[] = []): SendBook {
  const started = performance.now();
  const lib = resolveFile(showTables(brew, { siteFiles }), { siteFiles });
  const families = brewFamilies(brew, (prop) => lib.records(prop) as Obj[]);
  const build = (b: Obj) =>
    exportForFoundry(
      b,
      { source: brewSource(b), rules: brewRules(b), packs: { ...TRIAL_PACKS }, world: { everySpell: true } },
      { siteFiles, folders: false },
    );
  const rowsOf = (packs: ExportedPack[]) => sendRows(brew, families, packs);
  const listed = (packs: ExportedPack[]) => ({ rows: rowsOf(packs), packs });
  const building = performance.now();
  const { packs, failed } = build(brew);
  const built = performance.now();
  const plain = listed(packs);
  const done = performance.now();
  const holdMs = Math.max(done - started, built - building + 3 * (done - built));
  const recordName = new Map(families.flatMap((f) => f.records.map((r) => [r.id, r.key.name] as const)));
  let last: { of: IntakeOverlay; built: ReturnType<typeof listed> } | null = null;
  const isPlain = (overlay: IntakeOverlay) => !Object.keys(overlay.records).length;
  const unedited = (overlay: IntakeOverlay) => {
    if (isPlain(overlay)) return plain;
    if (last?.of !== overlay) last = { of: overlay, built: listed(build(applyIntakeOverlay(brew, overlay).brew).packs) };
    return last.built;
  };
  // An edit brings no document and takes none away, so the rows stay.
  const edited = (its: readonly SavedEdit[], of: ReturnType<typeof listed>) => ({ of, built: { rows: of.rows, ...applyEdits(of.packs, its, TRIAL_PACKS) } });
  const withEdits = (its: readonly SavedEdit[]): SendBook => {
    const editing = performance.now();
    const onPlain = edited(its, plain);
    const ms = performance.now() - editing;
    let latest = onPlain;
    return { ...book, translated, withEdits, isBuilt, holdMs: holdMs + ms };

    function translated(overlay: IntakeOverlay) {
      const of = unedited(overlay);
      if (of === plain) return onPlain.built;
      if (latest.of !== of) latest = edited(its, of);
      return latest.built;
    }
    function isBuilt(overlay: IntakeOverlay): boolean {
      return isPlain(overlay) || (last?.of === overlay && latest.of === last.built);
    }
  };
  const book = {
    rows: plain.rows,
    failed: failed.map(({ name, error }) => ({ name, error })),
    complete,
    namesOf: (row: SendRow) => [
      row.name,
      ...row.records.flatMap((id) => recordName.get(id) ?? []),
      // The rules of a kind are one row.
      ...(row.group === 'rule' ? ((brew[row.prop] ?? []) as Obj[]).map((r) => String(r.name)) : []),
    ],
    rowsOf,
  };
  return withEdits(edits);
}

/** `sendBook`, with the site files the file's copies need. */
export async function readSendBook(brew: Obj): Promise<SendBook> {
  const site = await loadSiteFilesChecked(brew);
  return sendBook(brew, site.files, site.complete);
}

/** The compendia that get something with these rows ticked. A deck's cards go with the deck's. */
export function compendiaFor(book: SendBook, overlay: IntakeOverlay, ticked: ReadonlySet<string>): { key: string; label: string }[] {
  const { rows, packs } = book.translated(overlay);
  const going = goingDocuments(rows, ticked, packs);
  return packs
    .filter((p) => p.documents.some((d) => going.has(docKey(p.key, d.data._id))))
    .filter((p) => !FOUNDRY_TYPES.find((w) => w.key === p.key)?.partOf)
    .map(({ key, label }) => ({ key, label }));
}

/**
 * Whether its translation can make its document another type. Only an item's:
 * loot with something to use becomes a consumable or equipment, also when the
 * translation names no type, so only a build tells.
 */
const canRetype = (overlay: IntakeOverlay, row: SendRow): boolean => row.group === 'item' && row.records.some((id) => overlay.records[id]);

/** `wantedCopy` would build the book for it. */
export const copyNeedsBuild = (book: SendBook, overlay: IntakeOverlay, row: SendRow): boolean =>
  canRetype(overlay, row) && !book.isBuilt(overlay);

/** What to look for in a world to find an entry's own document. */
export function wantedCopy(book: SendBook, overlay: IntakeOverlay, row: SendRow): WantedCopy | undefined {
  const find = (o: IntakeOverlay): WantedCopy | undefined => {
    for (const { key, documentName, documents } of book.translated(o).packs) {
      const doc = documents.find((d) => docKey(key, d.data._id) === row.docs[0]);
      // An edit can be of its name.
      if (doc) return { name: String(doc.data.name ?? doc.name), documentName, ...(typeof doc.data.type === 'string' && { type: doc.data.type }) };
    }
    return undefined;
  };
  return (canRetype(overlay, row) ? find(overlay) : undefined) ?? find(emptyOverlay());
}

/** Its module can't be sent to: it can't lay out the compendia. */
export const tooOldToSend = (world: Pick<BridgeClientInfo, 'features'>): boolean =>
  !(world.features ?? []).includes(BRIDGE_FEATURES.packLayout);

/** The entries ticked ones link to that neither go nor are in the world. `there`: the ids of the documents it has. */
export function linksLeftOut(
  book: SendBook,
  overlay: IntakeOverlay,
  ticked: ReadonlySet<string>,
  there: ReadonlySet<string>,
): { row: SendRow; from: string[] }[] {
  const { rows, packs } = book.translated(overlay);
  return missingLinks(rows, ticked, packs, there);
}

export interface TickedSend extends Omit<ExportRequest, 'choose' | 'knownPacks' | 'onWritten' | 'packs'> {
  /** Compendium names, by type; default: each type's own. */
  packs?: Record<string, string>;
  /** Row ids, or the whole book. */
  ticked: ReadonlySet<string> | 'all';
  world: WorldRef;
  /** How it's written; the module export passes its own, and `module`. */
  run?: (req: ExportRequest, io: ExportIo) => Promise<ExportOutcome>;
  /**
   * What becomes of documents the world has already. `keep-edits`, the default:
   * what was edited there stays, and the rest is the file's; without a copy to
   * tell by, the outcome `asks` and nothing is written. `replace`: they're
   * written over. Says nothing with `clear`, `module` or `merge`.
   */
  existing?: 'keep-edits' | 'replace';
  /** It's a send for the one ticked entry, not of what's ticked on the page: a yes is for its own documents, not for what only goes along. */
  one?: boolean;
  /** With `one` and `replace`: the `foundry` of the comparison the yes was given to. When that's no longer how it is, nothing is written. */
  seen?: string;
  /**
   * What a yes was given for: `stampOf` what Foundry had of each document, by
   * `docKey` (`SendAsks.stamps`, `LostEdits.stamps`). With `withoutCopy` anything
   * else is asked about; without this, that's all of it. With `replace` anything
   * else is left alone, or with `clear` asked about; without this, the yes is for
   * whatever is there. One entry's yes covers all of its own, but not one of these
   * that changed.
   */
  asked?: Readonly<Record<string, string>>;
  /** With `keep-edits`: the answer for the entries it `asks` about, which `asked` has. */
  withoutCopy?: 'replace' | 'leave';
  /** Into a module: other worlds have it too, so it links to nothing of this one's. */
  module?: boolean;
  /** The send's time, in the log and on the copies; default: now. */
  at?: string;
  /** About how much JSON one save of the copies holds; default `COPY_SLICE`. */
  copySlice?: number;
}

/**
 * Where the world has this book's compendia, by type: the one last sent to
 * while it's there, else the one with most of the type's documents (the book
 * was sent before there was a log, or from another computer). A GM's duplicate
 * can hold as many, under a longer name.
 */
export function packsIn(present: Present, logged: Record<string, string>, packs: ExportedPack[]): Record<string, string> {
  const typeOf = new Map(packs.flatMap((p) => p.documents.map((d) => [d.data._id, p.key] as const)));
  const held = new Map<string, Map<string, number>>();
  for (const uuid of present.uuids) {
    const [, scope, name, , id] = uuid.split('.');
    const type = scope === 'world' ? typeOf.get(id) : undefined;
    if (!type) continue;
    const counts = held.get(type) ?? new Map<string, number>();
    held.set(type, counts.set(`world.${name}`, (counts.get(`world.${name}`) ?? 0) + 1));
  }
  const most = [...held].map(([type, counts]) => [type, [...counts].sort(([a, n], [b, m]) => m - n || a.length - b.length)[0][0]]);
  return { ...Object.fromEntries(most), ...Object.fromEntries(Object.entries(logged).filter(([, id]) => present.packs.has(id))) };
}

const UNCOPIED = "Couldn't keep a copy of what was sent, so Update will list every difference for these entries.";
const UNCOPIED_UPDATE = "Couldn't keep a copy of what was updated, so this entry still reads as changed since it was sent. Update it again.";
const UNCOPIED_KEPT = "Couldn't keep a copy of some of what was sent, so those entries still read as changed since they were sent. Send them again.";

/** A compendium's copies are one file, rewritten by each save, so the slices are large; still far under the web app's body limit. */
const COPY_SLICE = 5_000_000;

/** A document's copy, by its id; null drops the one it had. */
type CopyOf = [id: string, copy: SentCopy | null];

/** In slices of about `most` characters of JSON; a copy larger than that is one of its own. */
function bySize(copies: CopyOf[], most: number): CopyOf[][] {
  const slices: CopyOf[][] = [];
  let size = 0;
  for (const c of copies) {
    const own = JSON.stringify(c).length;
    if (!slices.length || size + own > most) {
      slices.push([]);
      size = 0;
    }
    slices[slices.length - 1].push(c);
    size += own;
  }
  return slices;
}

/** The documents a compendium took. */
const takenBy = ({ documents, refused }: WrittenPack) => documents.filter((d) => !isRefused(refused, d));

/**
 * What a compendium's documents are in Foundry now, by id, as many at a time as
 * a write sends. `whole` is false when a read failed, as it does with a bridge
 * older than 1.20.0; `stored` then has what came before it. Update copes without.
 */
async function readStored(
  clientId: string,
  pack: string,
  written: { name: string; data: Obj }[],
  readPack: NonNullable<ExportIo['readPack']>,
): Promise<{ stored: Map<string, Obj>; whole: boolean }> {
  const stored = new Map<string, Obj>();
  try {
    for (const batch of writeBatches(written.map((d) => ({ ...d, notes: [] }) as unknown as ExportedDocument)))
      for (const doc of (await readPack(clientId, pack, batch.map((d) => d.data._id))).stored) stored.set(String(doc._id), doc);
    return { stored, whole: true };
  } catch {
    // The send went through; only the copies are less complete.
    return { stored, whole: false };
  }
}

/**
 * Keep the copies of a compendium's documents. When a save fails, the copies an
 * earlier send left of what wasn't saved are dropped, if that much can be
 * written: they aren't what Foundry has now. After an update they stay, as its
 * entry's line does: both are of the last send that was kept whole.
 */
async function keepCopies(file: string, world: string, { pack, emptied, merged }: WrittenPack, copies: CopyOf[], most: number): Promise<void> {
  const slices = bySize(copies, most);
  // Emptied, its old copies go even when it took nothing.
  if (emptied && !slices.length) slices.push([]);
  for (const [i, slice] of slices.entries()) {
    // Until the first save is through, the old copies are all there.
    const update = { world, pack, ...(emptied && i === 0 && { emptied }) };
    try {
      await saveSentCopies(file, { ...update, docs: Object.fromEntries(slice) });
    } catch (e) {
      if (merged) throw e;
      const unsaved = slices.slice(i).flat();
      await saveSentCopies(file, { ...update, docs: Object.fromEntries(unsaved.map(([id]) => [id, null])) }).catch(() => undefined);
      throw e;
    }
  }
}

/**
 * What a compendium took of a merge, by id with what it has of each now. Refused
 * is one that's gone, or named and still as it was: an older bridge names no id,
 * and another by the same name may be the one. When it couldn't be read back, one that wasn't
 * named is taken to be as it was written.
 */
function settleMerge({ write, sent, absent, before, now }: MergedPack, refused: WrittenPack['refused']): Map<string, Obj | null> {
  const written = new Map(write.map((d) => [String(d._id), d]));
  const took = new Map<string, Obj | null>(absent.map((id) => [id, null]));
  for (const id of Object.keys(sent).filter((i) => !took.has(i))) {
    const doc = written.get(id);
    if (!doc) {
      took.set(id, before[id]);
      continue;
    }
    const named = isRefused(refused, { id, name: String(doc.name) });
    const has = now.has(id) ? now.get(id) : named ? undefined : doc;
    if (has && !(named && stampOf(has) === stampOf(before[id]))) took.set(id, has);
  }
  return took;
}

/** Whether Foundry has what it had when these were counted. */
const sameStamps = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, stamp]) => b[key] === stamp);

const stampsIn = ({ docs }: EntryComparison): Record<string, string> =>
  Object.fromEntries(Object.entries(docs).flatMap(([key, { foundry }]) => (foundry ? [[key, stampOf(foundry)!]] : [])));

/** The entries that went to the world itself, and of which nothing is there any more, nor held as lost. */
async function movedFrom(t: Omit<EntryTarget, 'row'>, logged: WorldLog | undefined): Promise<Set<string>> {
  const own = Object.entries(logged?.rows ?? {}).filter(([, l]) => !inModule(l));
  if (!own.length) return new Set();
  const present = await readPresent(t.clientId, logged);
  const gone = own.filter(([, l]) => isGone(l, present));
  const lost = await lostIn(t, Object.fromEntries(gone));
  return new Set(gone.flatMap(([id]) => (lost.has(id) ? [] : [id])));
}

/** Send the ticked entries, log each one Foundry took whole, and keep what went. */
export async function sendTicked(req: TickedSend, io: ExportIo = apiIo): Promise<ExportOutcome> {
  const {
    ticked, world, run = runFoundryExport, module = false, packs, copySlice = COPY_SLICE, at = new Date().toISOString(),
    existing = 'keep-edits', one = false, seen, withoutCopy, asked: shown, manualSteps, ...rest
  } = req;
  const { file, clientId } = req;
  const started = performance.now();
  if (rest.clear && ticked !== 'all') throw new Error('Empty first needs the whole book ticked.');
  const nothingSent = (asks: SendAsks): ExportOutcome => ({ file, packs: [], failed: [], asks, warnings: [], elapsedMs: Math.round(performance.now() - started) });
  /** It has to know what's there, and may write over none of it. */
  const guarded = !req.merge && !module && !rest.clear && existing !== 'replace';
  let asked = shown;
  const isOne = (one || seen !== undefined) && ticked !== 'all' && !req.merge && !module;
  if (seen !== undefined && !guarded && ticked !== 'all') {
    const [row] = ticked;
    const comparison = await compareEntry({ file, clientId, world, row }, io);
    asked = stampsIn(comparison);
    if (comparison.foundry !== seen) {
      const documents = Object.values(comparison.docs).flatMap((d) => (d.foundry ? { name: String(d.foundry.name), row } : []));
      return nothingSent({ why: 'changed', documents, comparison, stamps: asked });
    }
  }
  if (guarded) io = readOnce(io);
  // First: it may have to move the world's other records, and what the edits note of it.
  const log = await getSendLog(file, world);
  const [brew, results, edits] = await Promise.all([io.read(file), io.intake?.(file) ?? null, io.edits?.(file) ?? []]);
  const overlay = results ?? emptyOverlay();
  const book = sendBook(brew, (await io.siteFiles?.(brew))?.files ?? [], true, edits);
  const logged = log.worlds[world.key];
  // Everything from here on writes through this.
  const { openPack: openIt, writePack: writeIt } = io;
  io = {
    ...io,
    openPack: async (...ask) => {
      // Emptying a compendium is a write too.
      if (ask[3]) await marked();
      const opened = await openIt(...ask);
      typeIn.set(opened.pack, ask[5]?.key ?? '');
      return opened;
    },
    writePack: async (...ask) => {
      await marked(ask[1]);
      return writeIt(...ask);
    },
  };
  const warnings: string[] = [];
  let known: Record<string, string> | undefined;
  let present: Present | undefined;
  let kept: Kept | null = null;
  const readable = !module && !req.merge && (await canRead(clientId, io));
  // The whole book opens every compendium it links to, and a module's are in its module.json.
  const readsWorld = guarded || (ticked !== 'all' && !module);
  if (readsWorld || readable) {
    req.onProgress?.({ step: 'Reading what the world has', done: 0, total: 0 });
    try {
      present = await readPresent(req.clientId, logged);
      if (readsWorld) known = packsIn(present, logged?.packs ?? {}, book.translated(emptyOverlay()).packs);
    } catch (e) {
      if (guarded) throw new Error(`Couldn't read what ${world.name} has, so nothing was sent. ${errorText(e)}`);
      if (readsWorld) known = logged?.packs;
      warnings.push(
        `Couldn't read what ${world.name} has, so links to entries that weren't in this send may not open. Sending the whole book sets them right. (${errorText(e)})`,
      );
    }
  }
  let reach = new Map<string, Reach>();
  let lastBuilt: ExportedPack[] = [];
  /** Every entry that has a document, ticked or not: any of their Undos puts back one that's lost. */
  let owners: Map<string, string[]> | null = null;
  const holder = new Holder(file, world.key, (key) => {
    if (key.startsWith('spellList|')) return book.rows.filter(listsSpells).map((r) => r.id);
    if (!owners) {
      owners = new Map();
      const every = ticked === 'all' ? reach : reachOf(book.rowsOf(lastBuilt), new Set(version.keys()), lastBuilt);
      for (const [id, { docs }] of every)
        for (const doc of docs) {
          const its = owners.get(doc);
          if (its) its.push(id);
          else owners.set(doc, [id]);
        }
    }
    return owners.get(key) ?? [];
  });
  /**
   * What an earlier send lost, and the copies, were looked for under the world's key. Once another window
   * has moved them to its new one, this send can't know of them: it would write over what only they tell of,
   * or ask about it.
   */
  const checkRecords = async (): Promise<void> => {
    const now = (await getSendLog(file, world)).worlds[world.key];
    if ((logged && !now) || (await holder.isStale()))
      throw new Error(`What the app keeps about ${world.name} changed in another window while this was starting, so nothing was written to Foundry. Try again.`);
  };
  /** The type of each compendium that was opened. */
  const typeIn = new Map<string, string>();

  // ---- before the first write ----
  const withPrepared = new Set(book.rows.filter((r) => r.records.some((id) => overlay.records[id])).map((r) => r.id));
  /** Those that can have a page in the Spell Lists journal, and whether that went. */
  const listing = new Set(book.rows.filter(listsSpells).map((r) => r.id));
  let listsWent = false;
  /** With an export as a module: the entries that went to the world itself, and of which nothing is there or held as lost. */
  const moved = module ? await movedFrom({ file, clientId, world }, logged).catch(() => new Set<string>()) : new Set<string>();
  /** A line of what went to the world itself: an export as a module is not about that. */
  const isWorlds = (id: string, line: SentLine | undefined): boolean => module && !!line && !inModule(line) && !moved.has(id);
  /**
   * Note on the lines of what goes that something prepared may be there from now on: Foundry can take
   * only part of it, or its answer can be lost. When that can't be saved, nothing is written.
   * It's the lines as they are now, and not one this send has written: nothing more goes of that entry.
   * Only the Spell Lists journal may, and it can hold spells that were prepared: its entries get the note anyway.
   */
  const markPrepared = async (ids: string[]): Promise<void> => {
    const now = (await getSendLog(file, world)).worlds[world.key];
    const rows = Object.fromEntries(
      ids.flatMap((id) => {
        const line = now?.rows[id];
        return line && !isWorlds(id, line) && !line.prepared && withPrepared.has(id) ? [[id, { ...line, prepared: true }]] : [];
      }),
    );
    if (Object.keys(rows).length) await recordSent(file, { world: world.key, name: now.name, at: now.at, packs: {}, rows });
  };
  let marking: Promise<void> | undefined;
  let markingLists: Promise<void> | undefined;
  /** Before a write, into `pack`: once for the send, and once more for that journal. */
  const marked = async (pack = ''): Promise<void> => {
    await (marking ??= checkRecords().then(() => markPrepared([...reach.keys()].filter((id) => !done.has(id)))));
    const type = typeIn.get(pack) ?? Object.entries(known ?? {}).find(([, id]) => id === pack)?.[0];
    if (type !== 'spellList') return;
    listsWent = true;
    await (markingLists ??= markPrepared([...reach.keys()].filter((id) => listing.has(id))));
  };

  // One it can't read now can't be added to either: then nothing is written over.
  if (readable && present) await holder.prune(present).catch(() => undefined);
  const steps = await planSteps(req, {
    brew, holder, log: logged, present, readable, isGuarded: guarded, isOne, asked,
  }, io);
  const comparing = {
    references: rest.references,
    worldTargets: rest.worldTargets,
    onProgress: (done: number, total: number) => req.onProgress?.({ step: `Comparing with what ${world.name} has`, done, total }),
  };
  // Before anything is emptied: afterwards there is nothing to look at.
  if (rest.clear && asked && readable) {
    const { stamps } = await editsLost({ file, clientId, world, rows: ticked, emptied: true, manualSteps }, comparing, io);
    if (!sameStamps(asked, stamps)) return nothingSent({ why: 'changed', documents: [], stamps });
  }
  /** With a send for one entry, its own documents. */
  let own: ReadonlySet<string> | undefined;
  if (isOne) {
    const { rows, packs: built } = book.translated(overlay);
    const row = rows.find((r) => ticked.has(r.id));
    if (row) own = ownDocuments(row, rows, built);
  }
  const from = { book, edits, overlay, log: logged };
  if (guarded) {
    const found = await keepEdits(
      { file, clientId, world, rows: ticked, withoutCopy, asked },
      { ...from, present: present! },
      { ...(steps.open && { also: [steps.open] }), own, holder },
      io,
      comparing,
    );
    if (found && 'asks' in found) {
      await checkRecords();
      return nothingSent(found.asks);
    }
    kept = found;
  } else if (own && ticked !== 'all') kept = await keepAlong({ file, clientId, world, rows: ticked }, { ...from, present }, { own, holder }, io, comparing);
  const isThere = guarded ? thereIn(present!, known!) : () => false;
  const version = new Map(book.rows.map((r) => [r.id, versionHash(r, overlay, edits)]));
  const sourceOf = new Map(book.rows.map((r) => [r.id, r.source]));
  const wanted = kept?.rows ?? (ticked === 'all' ? new Set(version.keys()) : ticked);

  // `choose` is asked of a trial build, which has every link, and last of the one that is written.
  let all: Map<string, Reach> | undefined;
  const choose = (built: ExportedPack[]): ReadonlySet<string> => {
    const rows = book.rowsOf(built);
    reach = reachOf(rows, wanted, built);
    [lastBuilt, owners] = [built, null];
    all ??= reach;
    const going =
      ticked === 'all'
        ? new Set(built.flatMap((p) => p.documents.map((d) => docKey(p.key, d.data._id))))
        : goingDocuments(rows, wanted, built);
    for (const key of kept?.leaveOut ?? []) going.delete(key);
    // None is there that wasn't looked at. If a build ever has one more, nothing is written.
    const unseen = [...going].filter((key) => isThere(key) && !kept?.compared.has(key));
    if (unseen.length) throw new Error(`${world.name} has something of this already that couldn't be compared, so nothing was sent.`);
    return going;
  };
  /** The uuids of the documents taken, by `docKey`; null: kept out by choice. */
  const taken = new Map<string, string | null>([...(kept?.without ?? [])].map((key) => [key, null]));
  /** Those that left the file and are still in Foundry against the pick: their entry's line keeps them, so it's asked again. */
  const stuck: string[] = [];
  const done = new Set<string>();
  /** What to say when a compendium's copies couldn't be kept. */
  let uncopied: string | undefined;
  const merge = req.merge ?? kept?.merge;
  /** Of an entry that goes without one its creator left alone: that's no reason not to log it. */
  const byChoice = kept?.byChoice ?? new Set<string>();
  /** What a merge changed, by uuid. One can leave everything of an entry as it was: then that didn't go again. */
  const changed = new Set<string>();
  /** The documents Foundry had that something was merged into, by `docKey`. */
  const merged = new Set<string>();
  /** The documents of compendia whose copies a merge couldn't keep, by `docKey`. */
  const unkept = new Set<string>();
  let { readPack } = io;
  /** Log the entries that are whole now. `there`: the compendium has some of it. */
  const logTaken = (w: WrittenPack, there = true): Promise<void> => {
    const lines: Record<string, SentLine> = {};
    for (const [id, { docs, links }] of reach) {
      const hash = version.get(id);
      const before = logged?.rows[id];
      if (hash === undefined || done.has(id) || !docs.every((d) => taken.has(d))) continue;
      // Newer than a copy, a line would make what a GM deleted read as new.
      if (docs.some((d) => unkept.has(d))) continue;
      if (isWorlds(id, before)) continue;
      const source = sourceOf.get(id);
      const unlinked = [...(all?.get(id)?.links ?? [])].filter((l) => !links.has(l));
      const uuids = [...docs.flatMap((d) => taken.get(d) ?? []), ...(before?.docs ?? []).filter((d) => stuck.includes(d))];
      const wrote = !merge || [...uuids, ...(before?.docs ?? [])].some((d) => changed.has(d));
      // Written whole, a line says it anew; merged into what was there, it keeps what it said, also when that's nothing.
      const isAnew = !docs.some((d) => merged.has(d));
      const prepared = ((wrote || (listsWent && listing.has(id))) && withPrepared.has(id)) || (isAnew ? false : before?.prepared);
      lines[id] = { at, ...(!wrote && { written: wentAt(before) }), hash, ...(source !== undefined && { source }), docs: uuids, ...(unlinked.length && { unlinked }), ...(prepared !== undefined && { prepared }) };
      done.add(id);
    }
    return recordSent(req.file, {
      world: world.key,
      name: world.name,
      at: !merge || changed.size ? at : (logged?.at ?? at),
      packs: module || !there ? {} : { [w.key]: w.pack },
      rows: lines,
      ...(w.emptied && { emptied: w.pack }),
    });
  };
  /** The compendia whose first documents were kept. */
  const made = new Set<string>();
  const onWritten = async (w: WrittenPack): Promise<void> => {
    const type = w.key === STEPS_KEY ? 'JournalEntry' : FOUNDRY_TYPES.find((t) => t.key === w.key)?.documentName;
    const uuidOf = (id: string) => `Compendium.${w.pack}.${type}.${id}`;
    const { merged: how } = w;
    // A compendium this send made: the copies from before are of what went with the old one, and would hold that back.
    const isMade = !!present && !present.packs.has(w.pack) && !made.has(w.pack);
    made.add(w.pack);
    const asKept = isMade ? { ...w, emptied: true } : w;
    if (how) {
      const took = settleMerge(how, w.refused);
      const { notRemoved = [] } = w;
      for (const id of Object.keys(how.before)) if (!kept?.whole) merged.add(docKey(w.key, id));
      const isSame = (id: string, now: Obj | null) => stampOf(now) === stampOf(how.before[id]);
      const copies: CopyOf[] = [
        ...[...took].map(([id, now]): CopyOf => [
          id,
          {
            at,
            ...(isSame(id, now) && { written: how.went[id] }),
            // One that's new there went whole.
            ...((!now || how.before[id]) && { whole: how.since[id] }),
            sent: how.sent[id],
            stored: how.stored(id, now),
            ...(how.declined.includes(id) && { declined: true }),
          },
        ]),
        ...how.left.filter((id) => !notRemoved.includes(id)).map((id): CopyOf => [id, null]),
      ];
      for (const [id, now] of took) if (!isSame(id, now)) changed.add(uuidOf(id));
      for (const id of how.remove) if (!notRemoved.includes(id)) changed.add(uuidOf(id));
      await keepCopies(req.file, world.key, asKept, copies, copySlice).catch(() => {
        uncopied = req.merge ? UNCOPIED_UPDATE : UNCOPIED_KEPT;
        for (const [id] of copies) unkept.add(docKey(w.key, id));
      });
      for (const [id, now] of took) taken.set(docKey(w.key, id), now && uuidOf(id));
      for (const id of how.stays) if (byChoice.has(docKey(w.key, id))) taken.set(docKey(w.key, id), uuidOf(id));
      stuck.push(...[...notRemoved, ...how.stays].filter((id) => !kept?.without.has(docKey(w.key, id))).map(uuidOf));
      return logTaken(w, took.size > how.absent.length);
    }
    for (const d of takenBy(w)) {
      taken.set(docKey(w.key, d.id), uuidOf(d.id));
      changed.add(uuidOf(d.id));
    }
    // Written whole, so nothing an earlier send lost of them counts any more.
    holder.settle(takenBy(w).map((d) => docKey(w.key, d.id)));
    // Logged first: a world that hangs on the read, or an app closed meanwhile, loses no line.
    const logging = logTaken(w);
    await logging.catch(() => undefined);
    const read = readPack && (await readStored(req.clientId, w.pack, takenBy(w), readPack));
    // One that hung once would hold up every compendium after it.
    if (!read?.whole) readPack = undefined;
    // Kept unlogged too: an older copy isn't what Foundry has now.
    const copies = takenBy(w).map((d): CopyOf => {
      const stored = read?.stored.get(d.id);
      return [d.id, { at, sent: d.data, ...(stored && { stored }) }];
    });
    await keepCopies(req.file, world.key, asKept, copies, copySlice).catch(() => (uncopied = UNCOPIED));
    // A line that couldn't be saved is still the export's to report.
    await logging;
  };

  /** Those that were emptied: nothing is there to look at. */
  const emptied = new Set<string>();
  const openPack: ExportIo['openPack'] = async (...ask) => {
    const [client, label, kind, clear, folder, o] = ask;
    const key = o?.key ?? '';
    if (clear) {
      await marked();
      const [pack] = [...typeIn].find(([, type]) => type === key) ?? [];
      if (pack) {
        emptied.add(pack);
        await saveSentCopies(file, { world: world.key, pack, emptied: true, docs: {} }).catch(() => undefined);
        await recordSent(file, { world: world.key, name: world.name, at: logged?.at ?? at, packs: {}, rows: {}, emptied: pack }).catch(() => undefined);
      }
    }
    // The compendium that was looked in, also when the world has two for this book.
    const id = guarded ? known?.[key] : undefined;
    // The merge of the entries knows nothing of the notes' journal.
    const merging = (key === STEPS_KEY ? steps.merge : kept)?.openPack;
    const opened = await (merging ? merging(...ask) : io.openPack(client, label, kind, clear, folder, id ? { ...o, id } : o));
    return opened;
  };
  /** The copies from before this send: one file for a compendium, so read once and not for each batch. */
  const earlier = new Map<string, Promise<PackCopies>>();
  const copiesBefore = (pack: string): Promise<PackCopies> => {
    const its = earlier.get(pack) ?? getSentCopies(file, world.key, pack);
    earlier.set(pack, its);
    return its;
  };
  /** The log's lines by `<compendium>.<id>`. */
  let lines: Map<string, SentLine[]> | undefined;
  const linesOf = (at: string): SentLine[] => {
    if (!lines) {
      lines = new Map();
      for (const line of Object.values(logged?.rows ?? {}))
        for (const uuid of line.docs) {
          const [, scope, name, , id] = uuid.split('.');
          const its = `${scope}.${name}.${id}`;
          lines.set(its, [...(lines.get(its) ?? []), line]);
        }
    }
    return lines.get(at) ?? [];
  };
  /** With a yes: what Foundry has is looked at once more, and kept until the new one is there. */
  const writePack: ExportIo['writePack'] = async (client, pack, documents, folders, remove) => {
    const type = typeIn.get(pack) ?? '';
    const keyOf = (d: Obj) => docKey(type, String(d._id));
    const isMerged = type === STEPS_KEY ? !!steps.merge : guarded || (!!kept?.merge && !documents.some((d) => kept.whole?.has(keyOf(d))));
    // What a merge writes was looked at by it.
    if (emptied.has(pack) || isMerged) return io.writePack(client, pack, documents, folders, remove);
    const names = new Map(documents.map((d) => [String(d._id), String(d.name)]));
    const readNow = (docs: Obj[]) => readMost(io, client, pack, docs.map((d) => String(d._id)), (id) => names.get(id));
    const { has, unread } = await readNow(documents);
    const failed: RefusedDocument[] = [];
    /** Why the yes isn't for what's there; '' when it is. */
    const notCovered = (d: Obj): string => {
      const [id, key] = [String(d._id), keyOf(d)];
      const now = has.get(id);
      if (unread.has(id)) return unread.get(id)!;
      if (!now) return '';
      // Along with one entry goes only what wasn't there.
      if (isOne && !own?.has(key)) return NOT_ASKED;
      const was = asked?.[key];
      if (was !== undefined) return was === stampOf(now) ? '' : SINCE_ASKED;
      return !asked || (isOne && seen === undefined) ? '' : NOT_ASKED;
    };
    let go = documents.filter((d) => {
      const error = notCovered(d);
      if (error) failed.push({ id: String(d._id), name: String(d.name), error });
      return !error;
    });
    const over = go.filter((d) => has.has(String(d._id)));
    try {
      const copies = over.length ? await copiesBefore(pack) : {};
      await holder.hold(
        pack,
        over.map((d) => {
          const id = String(d._id);
          return { key: keyOf(d), doc: has.get(id)!, copy: countedCopy(copies[id], linesOf(`${pack}.${id}`)) };
        }),
      );
    } catch {
      failed.push(...go.map((d) => ({ id: String(d._id), name: String(d.name), error: NOT_HELD })));
      go = [];
    }
    // The batches after it need its folders.
    if (!go.length && !folders?.length) return { written: 0, replaced: 0, failed };
    const result = await io.writePack(client, pack, go, folders, remove);
    // One it refused is put back, mostly.
    const asks = over.filter((d) => isRefused(result.failed, { id: String(d._id), name: String(d.name) }));
    const there = asks.length ? await readNow(asks).then((r) => r.has, () => new Map<string, Obj>()) : new Map<string, Obj>();
    holder.settle(over.filter((d) => !asks.includes(d) || there.has(String(d._id))).map(keyOf));
    return { ...result, failed: [...failed, ...result.failed] };
  };

  const ran = await run(
    {
      ...rest,
      ...(steps.goes && { manualSteps }),
      ...(steps.merge && { mergeSteps: { ...steps.merge, openPack } }),
      // A module declares the compendia it's asked for, so only those that get something.
      packs: { ...(module && Object.fromEntries(compendiaFor(book, overlay, wanted).map((c) => [c.key, c.label]))), ...packs },
      choose,
      onWritten,
      ...(known && { knownPacks: known }),
      ...(kept?.merge && { merge: kept.merge, leaving: kept.leaving, whole: kept.whole }),
    },
    {
      ...io,
      read: async () => brew,
      intake: async () => results,
      edits: async () => edits,
      ...(!module && !req.merge && { openPack }),
      ...(readable && { writePack }),
    },
  );
  // What's still in there is missing in Foundry. Not saved, it's sorted out by what's there the next time.
  await holder.done().catch(() => undefined);
  const both = [...(kept?.both ?? []), ...steps.both];
  const edited = [...(kept?.kept ?? []), ...steps.kept];
  const left = [...(kept?.left ?? []), ...steps.left];
  const { manualSteps: hasSteps, ...others } = ran;
  const outcome: ExportOutcome = {
    ...others,
    // With Foundry's kept, it doesn't say what these notes do.
    ...(hasSteps && !steps.both.length && { manualSteps: hasSteps }),
    ...(both.length && { both }),
    ...(edited.length && { kept: edited }),
    ...(left.length && { left }),
    warnings: uncopied ? [...ran.warnings, uncopied] : ran.warnings,
  };
  if (ticked === 'all') return outcome;
  const names = new Set(book.rows.filter((r) => wanted.has(r.id)).flatMap(book.namesOf));
  return { ...outcome, failed: outcome.failed.filter((f) => names.has(f.name)), warnings: [...warnings, ...outcome.warnings] };
}

const SLICE = 1000;
const AT_ONCE = 4;

/** What a world has now: every document in its own compendia, and in those of a module the log says this book went to. */
export async function readPresent(clientId: string, logged?: WorldLog): Promise<Present> {
  const sources = (await getFoundryCatalogPacks(clientId)).filter((s) => !s.collection.startsWith('world:'));
  const sent = new Set(Object.values(logged?.rows ?? {}).flatMap((l) => l.docs.map((d) => d.split('.').slice(1, 3).join('.'))));
  const slices = sources
    .filter((s) => s.packageType === 'world' || sent.has(s.collection))
    .flatMap((s) => Array.from({ length: Math.ceil(s.count / SLICE) }, (_, i) => ({ pack: s.collection, offset: i * SLICE })));
  const uuids = new Set<string>();
  let next = 0;
  const worker = async () => {
    while (next < slices.length) {
      const { pack, offset } = slices[next++];
      for (const r of (await getFoundryCatalogRows(clientId, pack, offset, SLICE)).rows) uuids.add(r.uuid);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return {
    uuids,
    ids: new Set([...uuids].map((u) => u.slice(u.lastIndexOf('.') + 1))),
    packs: new Set(sources.map((s) => s.collection)),
  };
}
