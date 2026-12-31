/**
 * lib/foundry-keep.ts: what a send does about documents that are in the world
 * already, worked out before its first write from what is there, whoever sent it
 * and whatever a page showed. `sendTicked` asks for every send that has no yes
 * to replacing (`existing`), so no caller has to check.
 *
 * WHAT COMES OF IT
 *   - Nothing that goes is there: null, a plain send.
 *   - Some is: it's compared and merged as an update is (lib/foundry-merge.ts),
 *     with the picks the comparison starts with. What isn't there yet goes whole.
 *   - Some that differs has no copy, so nothing says whose a difference is:
 *     `asks`, and nothing is written until `withoutCopy` says what to do. That
 *     answers for what was `asked` about, as it was then: with anything else by
 *     then, it asks again. The same goes for a module that can't hand its
 *     documents over, which can only be replaced.
 *   - "Leave them" leaves the entries the question named. A document one of those
 *     shares with an entry it didn't name is left alone too, and that entry goes
 *     without it.
 *
 * ONE ENTRY (`own`)
 *   A send for one entry asks about, and its yes covers, that entry's documents.
 *   What only goes along with it (the Spell Lists journal, an item another entry
 *   has too) is no reason to ask: the entry goes, and what nothing tells the edits
 *   of is left and named. With a yes (`keepAlong`) the entry's own are written as
 *   the file has them, and those along are still compared and merged. One of those
 *   that was deleted there stays so, and is named.
 *
 * WHAT IS LEFT ALONE, and named in `left`
 *   An entry that can't be compared; a document an update or a send lost, or may
 *   have, as its only copy is in what that kept; an entry deleted in Foundry while
 *   something that went with it is still there. One with nothing left is sent
 *   whole: it's ticked, and there is nothing to lose.
 */
import { getLostDocs, getSentCopies } from '#lib/api/index.ts';
import type { Difference } from '#lib/engine/foundry/doc-merge.ts';
import { BRIDGE } from '#lib/engine/foundry/doc-values.ts';
import { stampOf } from '#lib/engine/foundry/entry-undo.ts';
import {
  inModule,
  isGone,
  type WorldLog,
} from '#lib/engine/foundry/send-log.ts';
import {
  docKey,
  goingDocuments,
  listsSpells,
  reachOf,
  type SendRow,
} from '#lib/engine/foundry/send-rows.ts';
import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
import { emptyOverlay } from '#lib/engine/intake/overlay.ts';
import {
  brewSource,
  FOUNDRY_TYPES,
  type ExportedPack,
} from '#lib/engine/json-renderer/foundry/index.ts';
import {
  byType,
  lookRows,
  readApp,
  split,
  worldLine,
  type LookedRows,
  type LookOptions,
  type Readings,
  type RowsTarget,
} from '#lib/foundry-compare.ts';
import {
  apiIo,
  manualStepsJournal,
  readOnce,
  type ExportIo,
  type ExportOutcome,
  type LeftEntry,
  type ManualSteps,
  type SendAsks,
} from '#lib/foundry-export.ts';
import type { Holder } from '#lib/foundry-hold.ts';
import { mergeInto, type Merging } from '#lib/foundry-merge.ts';
import { packsIn, readPresent } from '#lib/foundry-send.ts';
import { lookSteps } from '#lib/foundry-steps.ts';
import { errorText, isObj, plural, type Obj } from '#lib/util.ts';

/** Why something that only goes along with one entry was left. */
export const ALONG_NO_COPY =
  'Nothing tells what was edited in it, so it was left as it is. A send of the entry from the Send to Foundry page asks whether to replace it.';
export const ALONG_NO_READ =
  "This world's module can't tell what was edited in it, so it was left as it is. A send of the entry from the Send to Foundry page replaces it.";
export const ALONG_UNKNOWN =
  "Nothing says whether it's there already, so it wasn't sent.";

/** How a send goes on. `merge` and the like: none when nothing is merged. */
export interface Kept extends Partial<Merging> {
  /** The entries that go. */
  rows: ReadonlySet<string>;
  /** Documents that stay as they are, by `docKey`. */
  leaveOut: ReadonlySet<string>;
  /** What was compared; anything else that's there isn't written. */
  compared: ReadonlySet<string>;
  /** Documents of entries that go, left as they are by the creator's choice, or as nothing tells what was edited in them. */
  byChoice: ReadonlySet<string>;
  /** Documents of an entry that goes that it goes without, and which stay as whatever last went of them. */
  without: ReadonlySet<string>;
  /** With `merge`: these are written as the file has them. */
  whole?: ReadonlySet<string>;
  both: NonNullable<ExportOutcome['both']>;
  kept: NonNullable<ExportOutcome['kept']>;
  left: LeftEntry[];
}

/** Something that's there and nothing tells the edits of, besides the entries: the Manual Steps journal. */
export interface OpenDoc {
  key: string;
  name: string;
  stamp: string;
}

/** An answer to `asks`: what to do, and what it was about (`SendAsks.stamps`). */
export interface Answer {
  withoutCopy?: 'replace' | 'leave';
  asked?: Readonly<Record<string, string>>;
}

/** Whether this was asked about: to write it over, as it was then. */
export const isAnswered = (
  { withoutCopy, asked }: Answer,
  key: string,
  stamp: string | null,
): boolean =>
  !!withoutCopy &&
  asked?.[key] !== undefined &&
  (withoutCopy === 'leave' || asked[key] === stamp);

/** Which documents that would go are in the world, by `docKey`: in the compendium of `packs` they go to. */
export const thereIn =
  (present: Readings['present'], packs: Record<string, string>) =>
  (key: string): boolean => {
    const at = key.indexOf('|');
    const type = key.slice(0, at);
    const kind = FOUNDRY_TYPES.find((t) => t.key === type)?.documentName;
    return (
      !!packs[type] &&
      present.uuids.has(
        `Compendium.${packs[type]}.${kind}.${key.slice(at + 1)}`,
      )
    );
  };

/** Whether the world's module hands its documents over. A world that can't say is taken to: the read tells. */
export async function canRead(
  clientId: string,
  io: ExportIo,
): Promise<boolean> {
  if (!io.readPack) return false;
  const features = await io.pictures
    ?.bridgeFeatures(clientId)
    .catch(() => undefined);
  return !features || features.includes(BRIDGE_FEATURES.packRead);
}

/** Not there, though nobody removed it, as far as anyone can tell. */
const missingOf = (now: LookedRows): Set<string> =>
  new Set(
    [...now.comparisons.values()].flatMap((c) =>
      [...c.lost, ...c.unsure].map(({ key }) => key),
    ),
  );

/** The entries of which nothing is left. */
const goneOf = (
  now: LookedRows,
  present: Readings['present'],
  missing: ReadonlySet<string>,
): Set<string> =>
  new Set(
    now.groups
      .filter(({ row, keys }) => {
        if (!row || keys.some((key) => missing.has(key))) return false;
        const line = worldLine(now.log, row);
        return line
          ? isGone(line, present)
          : !keys.some((key) => now.docs[key].versions.foundry);
      })
      .map((g) => g.row),
  );

/** What a send that writes over what's there loses. */
export interface LostEdits {
  /** How many edits made in Foundry, what was added or removed there among them. */
  edits: number;
  /** The entries it can't tell that of: they have no copy, or can't be compared. Of what isn't the file's and can't be read, how many there are. */
  untold: string[];
  /** Whose work goes though it isn't in the file: what was made there, which is one of `edits` each, and what left the file and was edited. */
  others?: string[];
  /** What a send or an update that stopped took out of Foundry, with edits: only the app has it, and no Undo can bring it back as things stand (`drops` in lib/foundry-compare.ts). */
  held?: string[];
  /** The Manual Steps journal is one of `held`. It's no entry's, so it has no Undo: a send that merges puts it back. */
  heldNotes?: true;
  /** What an update lost, with edits, that an entry's Undo can bring back as things stand (`keptBy` in lib/foundry-compare.ts): not lost, until that entry's next update. By entry. */
  kept?: { id: string; entry: string; docs: string[] }[];
  /** What Foundry has of each, which a yes to losing them is for (`TickedSend.asked`). */
  stamps: Record<string, string>;
}

/** Written by the app: whatever the exporter makes says so. */
const isOurs = ({ flags }: Obj): boolean => {
  const ours = isObj(flags) ? flags[BRIDGE] : undefined;
  return isObj(ours) && !!ours.exporter;
};

const labelOf = (type: string): string =>
  FOUNDRY_TYPES.find((t) => t.key === type)?.label ?? type;

/** `LostEdits` as it is now. `emptied`: what isn't in the file any more is lost too. Writes nothing. */
export async function editsLost(
  target: RowsTarget & { emptied?: boolean; manualSteps?: ManualSteps[] },
  options: LookOptions = {},
  io: ExportIo = apiIo,
): Promise<LostEdits> {
  const once = readOnce(io);
  const read = await readApp(target, once);
  const present = await readPresent(target.clientId, read.log);
  const now = await lookRows(target, { ...read, present }, once, {
    ...options,
    behind: target.emptied,
  });
  // Of an entry that's gone, any send brings everything back.
  const gone = goneOf(now, present, missingOf(now));
  const goneDocs = new Set(
    now.groups.flatMap((g) => (gone.has(g.row) ? g.keys : [])),
  );
  const isLost = ({ doc }: { doc: string }): boolean =>
    !goneDocs.has(doc) && (!!target.emptied || !!now.docs[doc].versions.file);
  const its = [...now.differences.values()].filter(isLost);
  const unknown = new Set(
    its.filter((d) => d.under === 'unknown').map((d) => d.doc),
  );
  /** Made in Foundry, as nothing says the app did. One that couldn't be read is among the problems. */
  const made = [...now.strangers].filter((key) => {
    const has = now.docs[key]?.versions.foundry;
    return !!has && !isOurs(has);
  });
  /** Not in the file any more, and nothing says how it went. */
  const isUntold = (key: string): boolean => {
    const { file, foundry } = now.docs[key].versions;
    return (
      !!target.emptied &&
      !file &&
      !!foundry &&
      !made.includes(key) &&
      !now.counts[key] &&
      !now.lost[key]
    );
  };
  const untold = now.groups.flatMap(({ row, keys }) => {
    const key = keys.find((k) => unknown.has(k) || isUntold(k));
    return key ? [now.rows.get(row)?.name ?? now.docs[key].name] : [];
  });
  const source = brewSource(await once.read(target.file)).json;
  const steps = target.manualSteps?.length
    ? await lookSteps(
        {
          file: target.file,
          clientId: target.clientId,
          world: target.world.key,
          source,
          steps: target.manualSteps,
        },
        read.log,
        present,
        once,
        // It alone can't be read, or the world would have said so before.
      ).catch(() => 'unread' as const)
    : null;
  if (steps === 'unread')
    untold.push(
      String(manualStepsJournal(target.manualSteps!, source, target.file).name),
    );
  const journal = steps === 'gone' || steps === 'unread' ? null : steps;
  const isEdit = (d: Difference): boolean =>
    d.under === 'foundry' || d.under === 'both';
  const added = [...now.added.values()].filter(isLost);
  const journalEdits = journal
    ? journal.differences.filter(isEdit).length + journal.added.length
    : 0;
  const isHeld = !!journal?.lost && (journal.isOpen || journalEdits > 0);
  if (journal?.isOpen && !isHeld) untold.push(journal.name);
  // What nobody named and can't be read is in the problems without a name.
  const unnamed = byType(
    [...now.strangers].filter((key) => !now.docs[key]?.versions.foundry),
  );
  for (const [type, { length: n }] of unnamed)
    untold.push(
      `${n} ${plural(n, 'document')} in ${labelOf(type)} that can't be opened`,
    );
  const namesOf = (keys: Iterable<string>): string[] => [
    ...new Set([...keys].map((key) => now.docs[key].name)),
  ];
  const edited = [...its.filter(isEdit), ...added].map((d) => d.doc);
  const others = namesOf([
    ...edited.filter((key) => !now.docs[key].versions.file),
    ...made,
  ]);
  const held = [
    ...namesOf(now.drops.keys()),
    ...(isHeld ? [journal!.name] : []),
  ];
  const keepers = new Map<string, string[]>();
  for (const [key, id] of now.keptBy)
    keepers.set(id, [...(keepers.get(id) ?? []), key]);
  const kept = [...keepers].map(([id, keys]) => ({
    id,
    entry: now.rows.get(id)?.name ?? '',
    docs: namesOf(keys),
  }));
  return {
    edits:
      edited.length +
      made.length +
      [...now.drops.values()].reduce(
        (n, d) => n + d.differences.filter(isEdit).length + d.added.length,
        0,
      ) +
      journalEdits,
    untold: [
      ...new Set([
        ...untold,
        ...now.problems.flatMap((p) => (p.name ? [p.name] : [])),
      ]),
    ],
    ...(others.length && { others }),
    ...(held.length && { held }),
    ...(isHeld && { heldNotes: true }),
    ...(kept.length && { kept }),
    stamps: {
      ...stampsOf(now, Object.keys(now.docs)),
      ...(journal && { [journal.key]: journal.stamp }),
    },
  };
}

/** `stampOf` what Foundry has of these; those it hasn't aren't in it. */
const stampsOf = (
  now: Pick<LookedRows, 'docs' | 'lost'>,
  keys: Iterable<string>,
): Record<string, string> =>
  Object.fromEntries(
    [...keys].flatMap((key) => {
      const stamp = now.lost[key]
        ? null
        : stampOf(now.docs[key].versions.foundry);
      return stamp ? [[key, stamp]] : [];
    }),
  );

const entryNameIn =
  (now: LookedRows) =>
  (row: string): string =>
    now.rows.get(row)?.name ?? "an entry that isn't in this file any more";

/** Why one that's lost was left, by what its entry's comparison says an Undo can do as things stand. `row`: whose update lost it. */
function lostWhy(
  now: LookedRows,
  of: { bySend?: true } & Awaited<ReturnType<LookedRows['undoFor']>>,
  row: string,
): string {
  const took = `${
    of.bySend
      ? 'A send that stopped partway'
      : `An update of ${entryNameIn(now)(row)}`
  } took it out of Foundry without meaning to.`;
  if (of.undo === 'can')
    return `${took} ${
      of.bySend ? "Undo on the entry's Update card" : 'Undo last update there'
    } puts it back as it was, and Replace everything sends the file's version.`;
  return `${took} ${
    of.unread
      ? "The app can't tell whether Undo can put it back."
      : `Undo can't put it back${
          of.undo === 'stuck' ? ' while a compendium is missing in Foundry' : ''
        }.`
  } Replace everything sends the file's version.`;
}

/** Why one was left that may be lost: `files` can't be read. */
const unsureWhy = (files: string[]): string =>
  `It isn't in Foundry. Someone removed it there, or an update or a send took it out without meaning to: this app can't tell, as it can't read ${files.join(' and ')}.`;

const namesIn = (packs: ExportedPack[]): Map<string, string> =>
  new Map(
    packs.flatMap((p) =>
      p.documents.map((d) => [
        docKey(p.key, d.data._id),
        String(d.data.name ?? d.name),
      ]),
    ),
  );

/** Whether an update or a send may have lost one of these. */
async function anyLost(
  { file, world }: Pick<RowsTarget, 'file' | 'world'>,
  keys: ReadonlySet<string>,
): Promise<boolean> {
  const { lost, unread } = await getLostDocs(file, world.key);
  return (
    !!Object.keys(unread).length ||
    Object.values(lost).some((docs) =>
      Object.keys(docs).some((key) => keys.has(key)),
    )
  );
}

/** Whether one of these went to the world before, by a line or a copy of it: then what isn't there was removed, also with its compendium. */
async function anyWent(
  { file, world }: Pick<RowsTarget, 'file' | 'world'>,
  log: WorldLog | undefined,
  packs: Record<string, string>,
  keys: ReadonlySet<string>,
): Promise<boolean> {
  const types = new Map<string, Set<string>>();
  for (const [type, id] of [...keys].map(split))
    types.set(type, (types.get(type) ?? new Set()).add(id));
  const ids = new Set([...types.values()].flatMap((of) => [...of]));
  const lines = Object.values(log?.rows ?? {}).filter((l) => !inModule(l));
  if (lines.some((l) => l.docs.some((d) => ids.has(d.split('.').at(-1)!))))
    return true;
  for (const [type, its] of types) {
    const pack = packs[type] ?? log?.packs[type];
    if (!pack) continue;
    // Copies that can't be read: the comparison says so.
    const copies = await getSentCopies(file, world.key, pack).catch(() => null);
    if (!copies || [...its].some((id) => copies[id])) return true;
  }
  return false;
}

/** One entry goes without these, as they only go along with it and nothing tells what was edited in them. */
function goWithout(
  target: RowsTarget & { rows: ReadonlySet<string> },
  keys: string[],
  names: ReadonlyMap<string, string>,
  why: string,
): Kept {
  const [row] = target.rows;
  return {
    rows: target.rows,
    leaveOut: new Set(keys),
    compared: new Set(),
    byChoice: new Set(),
    without: new Set(keys),
    both: [],
    kept: [],
    left: keys.map((key) => ({ row, name: names.get(key)!, why })),
  };
}

/** With a yes to replacing one entry: what becomes of the documents that aren't its `own`. Null: nothing of them is there, or was. */
export async function keepAlong(
  target: RowsTarget & { rows: ReadonlySet<string> },
  from: Omit<Readings, 'present'> & Partial<Pick<Readings, 'present'>>,
  { own, holder }: { own: ReadonlySet<string>; holder: Holder },
  io: ExportIo,
  options: LookOptions,
): Promise<Kept | null> {
  const { clientId } = target;
  const [row] = target.rows;
  const { book, overlay, log, present } = from;
  const { packs, rows } = book.translated(overlay);
  const names = namesIn(packs);
  const going = goingDocuments(rows, target.rows, packs);
  const along = new Set([...going].filter((key) => !own.has(key)));
  if (!along.size) return null;
  if (!present) return goWithout(target, [...along], names, ALONG_UNKNOWN);
  const known = packsIn(
    present,
    log?.packs ?? {},
    book.translated(emptyOverlay()).packs,
  );
  const there = [...along].filter(thereIn(present, known));
  if (!(await canRead(clientId, io)))
    return there.length ? goWithout(target, there, names, ALONG_NO_READ) : null;
  if (!there.length && !(await anyLost(target, along))) {
    // Of an entry that's gone, any send brings everything back.
    const line = worldLine(log, row);
    const isWhole = line
      ? isGone(line, present)
      : ![...own].some(thereIn(present, known));
    if (isWhole || !(await anyWent(target, log, known, along))) return null;
  }

  let now: LookedRows;
  try {
    now = await lookRows(target, { ...from, present }, io, {
      ...options,
      just: along,
    });
  } catch (e) {
    return goWithout(target, [...along], names, errorText(e));
  }
  const compared = new Set(now.groups.flatMap((g) => g.keys));
  const failed = [...along].filter((key) => !compared.has(key));
  const missing = [...compared].filter(
    (key) => now.lost[key] || now.unsure.has(key),
  );
  const differences = [...now.differences.values()];
  const open = new Set(
    differences.filter((d) => d.under === 'unknown').map((d) => d.doc),
  );
  const leave = new Set([...missing, ...open]);
  /** Why each that's lost was left: only those go by themselves, so no comparison says. */
  const whys = new Map<string, string>();
  for (const key of missing) {
    const lost = now.lost[key];
    if (!lost) continue;
    const of = { ...lost, ...(await now.undoFor(key, row)) };
    whys.set(key, lostWhy(now, of, lost.row ?? row));
  }
  const picked = new Set(
    differences
      .filter((d) => d.pick === 'file' && !leave.has(d.doc))
      .map((d) => d.id),
  );
  const named = (keys: Iterable<string>): { row: string; name: string }[] =>
    [...new Set(keys)].map((key) => ({ row, name: names.get(key)! }));
  const docsUnder = (side: Difference['under']): string[] =>
    differences
      .filter((d) => d.under === side && !leave.has(d.doc))
      .map((d) => d.doc);
  return {
    ...mergeInto(
      now,
      clientId,
      {
        picked,
        opens: true,
        leave,
        makes: [...own].filter((key) => going.has(key)).map((k) => split(k)[0]),
        holder,
      },
      io,
    ),
    rows: target.rows,
    leaveOut: new Set(failed),
    compared,
    byChoice: open,
    without: new Set([...failed, ...missing]),
    whole: own,
    both: named(docsUnder('both')),
    kept: named([
      ...docsUnder('foundry'),
      ...[...now.added.values()].map((a) => a.doc).filter((k) => !leave.has(k)),
    ]),
    left: [
      ...now.problems.map((p) => ({ ...p, row })),
      ...[...open].map((key) => ({
        row,
        name: names.get(key)!,
        why: ALONG_NO_COPY,
      })),
      ...missing.map((key) => ({
        row: now.lost[key]?.row ?? row,
        name: names.get(key)!,
        why: whys.get(key) ?? unsureWhy(now.unsure.get(key)!),
      })),
    ],
  };
}

/** `also`: what else is open. `own`: with a send for one entry, its documents. `holder`: gets what's about to be written over. */
export async function keepEdits(
  target: RowsTarget & Answer,
  from: Readings,
  {
    also = [],
    own,
    holder,
  }: { also?: OpenDoc[]; own?: ReadonlySet<string>; holder: Holder },
  io: ExportIo,
  options: LookOptions,
): Promise<Kept | { asks: SendAsks } | null> {
  const { clientId, withoutCopy } = target;
  const { book, overlay, log, present } = from;
  const { packs, rows } = book.translated(overlay);
  const nameOf = namesIn(packs);
  /** Only goes along with the one entry the send is for. */
  const isAlong = (key: string): boolean => !!own && !own.has(key);
  const wanted =
    target.rows === 'all' ? new Set(book.rows.map((r) => r.id)) : target.rows;
  const going =
    target.rows === 'all'
      ? new Set(nameOf.keys())
      : goingDocuments(rows, wanted, packs);
  const known = packsIn(
    present,
    log?.packs ?? {},
    book.translated(emptyOverlay()).packs,
  );
  const there = [...going].filter(thereIn(present, known));
  if (!(await canRead(clientId, io))) {
    /** Whose each is: the entry's own, or what the first one brings along. */
    const reach = reachOf(rows, wanted, packs);
    const entryOf = (key: string) => {
      const its = (r: SendRow) => wanted.has(r.id) && r.docs.includes(key);
      const row =
        rows.find(its) ?? rows.find((r) => reach.get(r.id)?.docs.includes(key));
      return row && { row: row.id, entry: row.name };
    };
    const its = there.filter((key) => !isAlong(key));
    if (!its.length && there.length)
      return goWithout(
        { ...target, rows: wanted },
        there,
        nameOf,
        ALONG_NO_READ,
      );
    return its.length + also.length
      ? {
          asks: {
            why: 'old-module',
            documents: [
              ...its.map((key) => ({
                name: nameOf.get(key)!,
                ...entryOf(key),
              })),
              ...also.map(({ name }) => ({ name })),
            ],
          },
        }
      : null;
  }
  const alsoOpen = also.filter((d) => !isAnswered(target, d.key, d.stamp));
  /** `documents`: of the entries. */
  const question = (
    documents: SendAsks['documents'],
    stamps: Record<string, string>,
  ): { asks: SendAsks } => ({
    asks: {
      why: 'no-copy',
      documents: [...documents, ...also.map(({ name }) => ({ name }))],
      stamps: {
        ...stamps,
        ...Object.fromEntries(also.map((d) => [d.key, d.stamp])),
      },
      ...(withoutCopy && { again: true }),
    },
  });
  if (!there.length && !(await anyLost(target, going)))
    return alsoOpen.length ? question([], {}) : null;

  const now = await lookRows(target, from, io, options);
  const missing = missingOf(now);
  const goneRows = goneOf(now, present, missing);
  const whole = new Set(
    now.groups.flatMap((g) =>
      goneRows.has(g.row)
        ? g.keys.filter((key) => !now.docs[key].versions.foundry)
        : [],
    ),
  );

  const unknown = new Set(
    [...now.differences.values()]
      .filter((d) => d.under === 'unknown' && now.docs[d.doc].versions.file)
      .map((d) => d.doc),
  );
  const open = new Set([...unknown].filter((key) => !isAlong(key)));
  /** Nothing to ask about: the entry goes without them. */
  const openAlong = [...unknown].filter(isAlong);
  /** Each with the entry it's of, or else the first that has it. */
  const ownerOf = new Map<string, string>();
  for (const isOwn of [true, false])
    for (const { row, keys } of now.groups)
      for (const key of keys)
        if (
          open.has(key) &&
          !ownerOf.has(key) &&
          (!isOwn || now.rows.get(row)?.docs.includes(key))
        )
          ownerOf.set(key, row);
  const documents = now.groups.flatMap(({ row, keys }) =>
    keys.flatMap((key) => {
      if (ownerOf.get(key) !== row) return [];
      const entry = now.rows.get(row)?.name;
      return { name: now.docs[key].name, ...(entry && { row, entry }) };
    }),
  );
  const stamps = stampsOf(now, open);
  if (
    alsoOpen.length ||
    [...open].some((key) => !isAnswered(target, key, stamps[key] ?? null))
  )
    return question(documents, stamps);

  const isLeaving = withoutCopy === 'leave';
  const named = new Set(documents.map((d) => d.row));
  const groups = isLeaving
    ? now.groups.filter(({ row, keys }) =>
        row ? !named.has(row) : !keys.some((key) => open.has(key)),
      )
    : now.groups;
  const goes = new Set(groups.map((g) => g.row).filter(Boolean));
  const goingKeys = new Set(groups.flatMap((g) => g.keys));
  /** Shared with an entry that's left, or only goes along. */
  const byChoice = new Set(
    [...(isLeaving ? open : []), ...openAlong].filter((key) =>
      goingKeys.has(key),
    ),
  );
  const kept: LookedRows = {
    ...now,
    groups,
    differences: new Map(
      [...now.differences].filter(([, d]) => goingKeys.has(d.doc)),
    ),
  };
  const picked = new Set(
    [...kept.differences.values()]
      .filter((d) => {
        if (missing.has(d.doc) || byChoice.has(d.doc)) return false;
        if (whole.has(d.doc)) return true;
        // One that left the file stays, as it does with any send.
        if (d.under === 'unknown') return !!now.docs[d.doc].versions.file;
        return d.pick === 'file';
      })
      .map((d) => d.id),
  );

  const left: LeftEntry[] = now.problems.map((p) => ({ ...p }));
  const said = new Set<string>();
  /** The entries that are said to be gone themselves. */
  const removed = new Set<string>();
  const entryName = entryNameIn(now);
  for (const { row, keys } of groups)
    for (const key of keys) {
      if (!byChoice.has(key) || said.has(key)) continue;
      said.add(key);
      left.push({
        ...(row && { row }),
        name: now.docs[key].name,
        why: isAlong(key)
          ? ALONG_NO_COPY
          : 'Another entry has it too, and you left that one as it is.',
      });
    }
  for (const id of goes) {
    const c = now.comparisons.get(id)!;
    const row = now.rows.get(id)!;
    for (const lost of c.lost) {
      const { key, name, row: theirs = id } = lost;
      if (said.has(key)) continue;
      said.add(key);
      left.push({ row: theirs, name, why: lostWhy(now, lost, theirs) });
    }
    for (const { key, name, files } of c.unsure) {
      if (said.has(key)) continue;
      said.add(key);
      left.push({
        row: id,
        name,
        why: unsureWhy(files),
      });
    }
    const [main] = row.docs;
    const one = now.docs[main]?.versions;
    if (one?.file && !one.foundry && !missing.has(main) && !whole.has(main))
      if (one.sent) {
        removed.add(id);
        left.push({
          row: id,
          name: row.name,
          why: 'It was removed in Foundry, and some of what went with it is still there. Replace everything sends it again.',
        });
      }
  }

  const listsFor = [...goes].find((id) => listsSpells(now.rows.get(id)!));
  /** Those with one of `docs`; a journal that goes along with many by its own name. */
  const having = (
    docs: ReadonlySet<string>,
  ): { row?: string; name: string }[] =>
    groups.flatMap(({ row, keys }) => {
      if (!keys.some((key) => docs.has(key))) return [];
      if (!row)
        return [
          { ...(listsFor && { row: listsFor }), name: now.docs[keys[0]].name },
        ];
      return removed.has(row) ? [] : [{ row, name: entryName(row) }];
    });
  const docsUnder = (side: Difference['under']): Set<string> =>
    new Set(
      [...kept.differences.values()]
        .filter(
          (d) => d.under === side && !picked.has(d.id) && !said.has(d.doc),
        )
        .map((d) => d.doc),
    );
  const edited = docsUnder('foundry');
  for (const { doc } of now.added.values())
    if (goingKeys.has(doc) && !said.has(doc)) edited.add(doc);

  return {
    ...mergeInto(
      kept,
      clientId,
      {
        picked,
        opens: true,
        leave: new Set([...missing, ...byChoice]),
        holder,
      },
      io,
    ),
    rows: goes,
    leaveOut: new Set([...going].filter((key) => !goingKeys.has(key))),
    compared: goingKeys,
    byChoice,
    without: new Set(),
    both: having(docsUnder('both')),
    kept: having(edited),
    left,
  };
}
