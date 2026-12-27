/**
 * lib/foundry-send.ts — send the entries ticked on Send to Foundry, and keep
 * the log of what each world got.
 *
 * FLOW
 *   read the file and its accepted translation, once → work out each entry's
 *   version from them → export (lib/foundry-export.ts) only the documents of
 *   the ticked entries → after each compendium, log the entries Foundry took
 *   whole (engine/foundry/send-log.ts).
 *
 * REUSE NOTES
 *   - `sendBook` lists a file's entries for the page and for a send alike, from
 *     the same trial build, so the versions they compare are made the same way.
 *   - The export gets the copies read here, not the file again: an edit made
 *     while it runs then reads as changed since.
 */
import { getFoundryCatalogPacks, getFoundryCatalogRows, getSendLog, recordSent } from '#lib/api/index.ts';
import {
  apiIo,
  loadSiteFilesChecked,
  runFoundryExport,
  TRIAL_PACKS,
  type ExportIo,
  type ExportOutcome,
  type ExportRequest,
  type WrittenPack,
} from '#lib/foundry-export.ts';
import type { Present, SentLine, WorldLog } from '#lib/engine/foundry/send-log.ts';
import { docKey, goingDocuments, missingLinks, sendRows, versionHash, type SendRow } from '#lib/engine/foundry/send-rows.ts';
import { brewFamilies } from '#lib/engine/intake/families.ts';
import { applyIntakeOverlay, emptyOverlay, type IntakeOverlay } from '#lib/engine/intake/overlay.ts';
import { resolveFile } from '#lib/engine/json-renderer/api/index.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
  FOUNDRY_TYPES,
  type ExportedPack,
} from '#lib/engine/json-renderer/foundry/index.ts';
import type { Obj } from '#lib/util.ts';

/** A file's entries, and what they become. */
export interface SendBook {
  /** The entries, each with the version of its text. */
  rows: SendRow[];
  /** The rows a build's documents are in. */
  rowsOf(packs: ExportedPack[]): SendRow[];
  /** The build with these results in it, and the rows its documents are in. */
  translated(overlay: IntakeOverlay): { rows: SendRow[]; packs: ExportedPack[] };
}

export function sendBook(brew: Obj, siteFiles: unknown[]): SendBook {
  const lib = resolveFile(brew, { siteFiles });
  const families = brewFamilies(brew, (prop) => lib.records(prop) as Obj[]);
  const build = (b: Obj) =>
    exportForFoundry(
      b,
      { source: brewSource(b), rules: brewRules(b), packs: { ...TRIAL_PACKS }, world: { everySpell: true } },
      { siteFiles, folders: false },
    ).packs;
  const rowsOf = (packs: ExportedPack[]) => sendRows(brew, families, packs);
  const listed = (packs: ExportedPack[]) => ({ rows: rowsOf(packs), packs });
  const plain = listed(build(brew));
  let last: { of: IntakeOverlay; built: ReturnType<typeof listed> } | null = null;
  return {
    rows: plain.rows,
    rowsOf,
    translated(overlay) {
      if (!Object.keys(overlay.records).length) return plain;
      if (last?.of !== overlay) last = { of: overlay, built: listed(build(applyIntakeOverlay(brew, overlay).brew)) };
      return last.built;
    },
  };
}

/** `sendBook`, with the site files the file's copies need. */
export const readSendBook = async (brew: Obj): Promise<SendBook> => sendBook(brew, (await loadSiteFilesChecked(brew)).files);

/** The compendia that get something with these rows ticked. A deck's cards go with the deck's. */
export function compendiaFor(book: SendBook, overlay: IntakeOverlay, ticked: ReadonlySet<string>): { key: string; label: string }[] {
  const { rows, packs } = book.translated(overlay);
  const going = goingDocuments(rows, ticked, packs);
  return packs
    .filter((p) => p.documents.some((d) => going.has(docKey(p.key, d.data._id))))
    .filter((p) => !FOUNDRY_TYPES.find((w) => w.key === p.key)?.partOf)
    .map(({ key, label }) => ({ key, label }));
}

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
  /** `worldKey` and name. */
  world: { key: string; name: string };
  /** What the world has; null when that couldn't be read. */
  present: Present | null;
  /** How it's written; the module export passes its own, and `module`. */
  run?: (req: ExportRequest, io: ExportIo) => Promise<ExportOutcome>;
  /** Into a module: other worlds have it too, so it links to nothing of this one's. */
  module?: boolean;
}

/** Send the ticked entries, and log each one Foundry took whole. */
export async function sendTicked(req: TickedSend, io: ExportIo = apiIo): Promise<ExportOutcome> {
  const { ticked, world, present, run = runFoundryExport, module = false, packs, ...rest } = req;
  if (rest.clear && ticked !== 'all') throw new Error('Empty first needs the whole book ticked.');
  const [brew, results, log] = await Promise.all([io.read(req.file), io.intake?.(req.file) ?? null, getSendLog(req.file)]);
  const overlay = results ?? emptyOverlay();
  const book = sendBook(brew, (await io.siteFiles?.(brew))?.files ?? []);
  const version = new Map(book.rows.map((r) => [r.id, versionHash(r, overlay)]));
  const wanted = ticked === 'all' ? new Set(version.keys()) : ticked;
  const at = new Date().toISOString();

  // The rows as the build that is written has them: `choose` is asked of it last.
  let rows: SendRow[] = [];
  const choose = (built: ExportedPack[]): ReadonlySet<string> => {
    rows = book.rowsOf(built);
    return ticked === 'all'
      ? new Set(built.flatMap((p) => p.documents.map((d) => docKey(p.key, d.data._id))))
      : goingDocuments(rows, wanted, built);
  };
  const taken = new Map<string, string>();
  const logged = new Set<string>();
  const onWritten = async (w: WrittenPack): Promise<void> => {
    const type = FOUNDRY_TYPES.find((t) => t.key === w.key)?.documentName;
    for (const d of w.documents)
      if (!w.refused.includes(d.name)) taken.set(docKey(w.key, d.id), `Compendium.${w.pack}.${type}.${d.id}`);
    const lines: Record<string, SentLine> = {};
    for (const r of rows) {
      const hash = version.get(r.id);
      if (hash === undefined || !wanted.has(r.id) || logged.has(r.id) || !r.docs.every((d) => taken.has(d))) continue;
      lines[r.id] = { at, hash, docs: r.docs.map((d) => taken.get(d)!) };
      logged.add(r.id);
    }
    await recordSent(req.file, {
      world: world.key,
      name: world.name,
      at,
      packs: module ? {} : { [w.key]: w.pack },
      rows: lines,
      ...(w.emptied && { emptied: w.pack }),
    });
  };

  const known = Object.entries(log.worlds[world.key]?.packs ?? {}).filter(([, id]) => !present || present.packs.has(id));
  const outcome = await run(
    {
      ...rest,
      // A module declares the compendia it's asked for, so only those that get something.
      packs: { ...(module && Object.fromEntries(compendiaFor(book, overlay, wanted).map((c) => [c.key, c.label]))), ...packs },
      choose,
      onWritten,
      ...(!module && { knownPacks: Object.fromEntries(known) }),
    },
    { ...io, read: async () => brew, intake: async () => results },
  );
  if (ticked === 'all') return outcome;
  const names = new Set(book.rows.filter((r) => wanted.has(r.id)).map((r) => r.name));
  return { ...outcome, failed: outcome.failed.filter((f) => names.has(f.name)) };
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
