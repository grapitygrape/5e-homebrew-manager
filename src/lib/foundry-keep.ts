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
 * WHAT IS LEFT ALONE, and named in `left`
 *   An entry that can't be compared; a document an update or a send lost, or may
 *   have, as its only copy is in what that kept; an entry deleted in Foundry while
 *   something that went with it is still there. One with nothing left is sent
 *   whole: it's ticked, and there is nothing to lose.
 */
import { getLostDocs } from '#lib/api/index.ts';
import type { Difference } from '#lib/engine/foundry/doc-merge.ts';
import { stampOf } from '#lib/engine/foundry/entry-undo.ts';
import { isGone } from '#lib/engine/foundry/send-log.ts';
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
} from '#lib/engine/json-renderer/foundry/index.ts';
import {
  lookRows,
  readApp,
  worldLine,
  type LookedRows,
  type LookOptions,
  type Readings,
  type RowsTarget,
} from '#lib/foundry-compare.ts';
import {
  apiIo,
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

/** How a send goes on. */
export interface Kept extends Merging {
  /** The entries that go. */
  rows: ReadonlySet<string>;
  /** Documents that stay as they are, by `docKey`. */
  leaveOut: ReadonlySet<string>;
  /** What was compared; anything else that's there isn't written. */
  compared: ReadonlySet<string>;
  /** Documents of entries that go, left as they are by the creator's choice. */
  byChoice: ReadonlySet<string>;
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
  /** The entries it can't tell that of: they have no copy, or can't be compared. */
  untold: string[];
  /** What Foundry has of each, which a yes to losing them is for (`TickedSend.asked`). */
  stamps: Record<string, string>;
}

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
  /** Not in the file any more, and nothing says how it went. */
  const isUntold = (key: string): boolean => {
    const { file, foundry } = now.docs[key].versions;
    return (
      !!target.emptied &&
      !file &&
      !!foundry &&
      !now.counts[key] &&
      !now.lost[key]
    );
  };
  const untold = now.groups.flatMap(({ row, keys }) => {
    const key = keys.find((k) => unknown.has(k) || isUntold(k));
    return key ? [now.rows.get(row)?.name ?? now.docs[key].name] : [];
  });
  const steps = target.manualSteps?.length
    ? await lookSteps(
        {
          file: target.file,
          clientId: target.clientId,
          world: target.world.key,
          source: brewSource(await once.read(target.file)).json,
          steps: target.manualSteps,
        },
        read.log,
        present,
        once,
      )
    : null;
  const journal = steps === 'gone' ? null : steps;
  const isEdit = (d: Difference): boolean =>
    d.under === 'foundry' || d.under === 'both';
  if (journal?.isOpen) untold.push(journal.name);
  return {
    edits:
      its.filter(isEdit).length +
      [...now.added.values()].filter(isLost).length +
      (journal
        ? journal.differences.filter(isEdit).length + journal.added.length
        : 0),
    untold: [...new Set([...untold, ...now.problems.map((p) => p.name)])],
    stamps: {
      ...stampsOf(now, Object.keys(now.docs)),
      ...(journal && { [journal.key]: journal.stamp }),
    },
  };
}

/** `stampOf` what Foundry has of these; those it hasn't aren't in it. */
export const stampsOf = (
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

/** `also`: what else is open. `holder`: gets what's about to be written over. */
export async function keepEdits(
  target: RowsTarget & Answer,
  from: Readings,
  { also = [], holder }: { also?: OpenDoc[]; holder: Holder },
  io: ExportIo,
  options: LookOptions,
): Promise<Kept | { asks: SendAsks } | null> {
  const { file, clientId, world, withoutCopy } = target;
  const { book, overlay, log, present } = from;
  const { packs, rows } = book.translated(overlay);
  const nameOf = new Map(
    packs.flatMap((p) =>
      p.documents.map((d) => [
        docKey(p.key, d.data._id),
        String(d.data.name ?? d.name),
      ]),
    ),
  );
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
    return there.length + also.length
      ? {
          asks: {
            why: 'old-module',
            documents: [
              ...there.map((key) => ({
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
  if (!there.length) {
    const { lost, unread } = await getLostDocs(file, world.key);
    const mayBeLost = Object.values(lost).some((docs) =>
      Object.keys(docs).some((key) => going.has(key)),
    );
    if (!mayBeLost && !Object.keys(unread).length)
      return alsoOpen.length ? question([], {}) : null;
  }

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

  const open = new Set(
    [...now.differences.values()]
      .filter((d) => d.under === 'unknown' && now.docs[d.doc].versions.file)
      .map((d) => d.doc),
  );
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
  /** Shared with an entry that's left. */
  const byChoice = new Set(
    isLeaving ? [...open].filter((key) => goingKeys.has(key)) : [],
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
  const entryName = (row: string): string =>
    now.rows.get(row)?.name ?? "an entry that isn't in this file any more";
  for (const { row, keys } of groups)
    for (const key of keys) {
      if (!byChoice.has(key) || said.has(key)) continue;
      said.add(key);
      left.push({
        ...(row && { row }),
        name: now.docs[key].name,
        why: 'Another entry has it too, and you left that one as it is.',
      });
    }
  for (const id of goes) {
    const c = now.comparisons.get(id)!;
    const row = now.rows.get(id)!;
    for (const { key, name, row: theirs = id } of c.lost) {
      if (said.has(key)) continue;
      said.add(key);
      left.push({
        row: theirs,
        name,
        why: `${
          now.lost[key].bySend
            ? 'A send that stopped partway'
            : `An update of ${entryName(theirs)}`
        } took it out of Foundry without meaning to. Undo last update ${
          now.lost[key].bySend ? "on the entry's Update card" : 'there'
        } puts it back as it was, and Replace everything sends the file's version.`,
      });
    }
    for (const { key, name, files } of c.unsure) {
      if (said.has(key)) continue;
      said.add(key);
      left.push({
        row: id,
        name,
        why: `It isn't in Foundry. Someone removed it there, or an update took it out without meaning to: this app can't tell, as it can't read ${files.join(' and ')}.`,
      });
    }
    const [main] = row.docs;
    const one = now.docs[main]?.versions;
    if (one?.file && !one.foundry && !missing.has(main) && !whole.has(main))
      if (one.sent)
        left.push({
          row: id,
          name: row.name,
          why: 'It was removed in Foundry, and some of what went with it is still there. Replace everything sends it again.',
        });
  }

  const leftRows = new Set(left.map((l) => l.row));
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
      return leftRows.has(row) ? [] : [{ row, name: entryName(row) }];
    });
  const docsUnder = (side: Difference['under']): Set<string> =>
    new Set(
      [...kept.differences.values()]
        .filter((d) => d.under === side && !picked.has(d.id))
        .map((d) => d.doc),
    );
  const edited = docsUnder('foundry');
  for (const { doc } of now.added.values())
    if (goingKeys.has(doc)) edited.add(doc);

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
    both: having(docsUnder('both')),
    kept: having(edited),
    left,
  };
}
