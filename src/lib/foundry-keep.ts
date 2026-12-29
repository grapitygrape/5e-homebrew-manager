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
 *     `asks`, and nothing is written until `withoutCopy` says what to do. The
 *     same goes for a module that can't hand its documents over.
 *
 * WHAT IS LEFT ALONE, and named in `left`
 *   An entry that can't be compared; a document an update lost, or may have, as
 *   its only copy is in that update's undo; an entry deleted in Foundry while
 *   something that went with it is still there. One with nothing left is sent
 *   whole: it's ticked, and there is nothing to lose.
 */
import { getLostDocs } from '#lib/api/index.ts';
import { isGone } from '#lib/engine/foundry/send-log.ts';
import {
  docKey,
  goingDocuments,
  listsSpells,
} from '#lib/engine/foundry/send-rows.ts';
import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
import { emptyOverlay } from '#lib/engine/intake/overlay.ts';
import { FOUNDRY_TYPES } from '#lib/engine/json-renderer/foundry/index.ts';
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
  type SendAsks,
} from '#lib/foundry-export.ts';
import { mergeInto, type Merging } from '#lib/foundry-merge.ts';
import { packsIn, readPresent } from '#lib/foundry-send.ts';

/** How a send goes on. */
export interface Kept extends Merging {
  /** The entries that go. */
  rows: ReadonlySet<string>;
  /** Documents that stay as they are, by `docKey`. */
  leaveOut: ReadonlySet<string>;
  /** What was compared; anything else that's there isn't written. */
  compared: ReadonlySet<string>;
  both: NonNullable<ExportOutcome['both']>;
  left: LeftEntry[];
}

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
async function canRead(clientId: string, io: ExportIo): Promise<boolean> {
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
}

/** `LostEdits` as it is now. `emptied`: what isn't in the file any more is lost too. Writes nothing. */
export async function editsLost(
  target: RowsTarget & { emptied?: boolean },
  options: LookOptions = {},
  io: ExportIo = apiIo,
): Promise<LostEdits> {
  const once = readOnce(io);
  const read = await readApp(target, once);
  const present = await readPresent(target.clientId, read.log);
  const now = await lookRows(target, { ...read, present }, once, options);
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
  const untold = now.groups.flatMap(({ row, keys }) => {
    const key = keys.find((k) => unknown.has(k));
    return key ? [now.rows.get(row)?.name ?? now.docs[key].name] : [];
  });
  return {
    edits:
      its.filter((d) => d.under === 'foundry' || d.under === 'both').length +
      [...now.added.values()].filter(isLost).length,
    untold: [...new Set([...untold, ...now.problems.map((p) => p.name)])],
  };
}

export async function keepEdits(
  target: RowsTarget & { withoutCopy?: 'replace' | 'leave' },
  from: Readings,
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
  /** Whose each is, for the ones that name it. */
  const entryOf = (key: string) => {
    const row = rows.find((r) => wanted.has(r.id) && r.docs.includes(key));
    return row && { row: row.id, entry: row.name };
  };
  if (!(await canRead(clientId, io)))
    return there.length
      ? {
          asks: {
            why: 'old-module',
            documents: there.map((key) => ({
              name: nameOf.get(key)!,
              ...entryOf(key),
            })),
          },
        }
      : null;
  if (!there.length) {
    const { lost, unread } = await getLostDocs(file, world.key);
    const mayBeLost = Object.values(lost).some((docs) =>
      Object.keys(docs).some((key) => going.has(key)),
    );
    if (!mayBeLost && !Object.keys(unread).length) return null;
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
  if (open.size && !withoutCopy) {
    const asked = new Set<string>();
    const documents = now.groups.flatMap(({ row, keys }) =>
      keys.flatMap((key) => {
        if (!open.has(key) || asked.has(key)) return [];
        asked.add(key);
        const entry = now.rows.get(row)?.name;
        return { name: now.docs[key].name, ...(entry && { row, entry }) };
      }),
    );
    return { asks: { why: 'no-copy', documents } };
  }

  const groups =
    withoutCopy === 'leave'
      ? now.groups.filter((g) => !g.keys.some((key) => open.has(key)))
      : now.groups;
  const goes = new Set(groups.map((g) => g.row).filter(Boolean));
  const goingKeys = new Set(groups.flatMap((g) => g.keys));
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
        if (missing.has(d.doc)) return false;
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
  for (const id of goes) {
    const c = now.comparisons.get(id)!;
    const row = now.rows.get(id)!;
    for (const { key, name, row: theirs = id } of c.lost) {
      if (said.has(key)) continue;
      said.add(key);
      left.push({
        row: theirs,
        name,
        why: `An update of ${entryName(theirs)} took it out of Foundry without meaning to. Undo last update there puts it back as it was, and Replace everything sends the file's version.`,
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
  const both = new Map<string, string>();
  const changedInBoth = new Set(
    [...kept.differences.values()]
      .filter((d) => d.under === 'both' && !picked.has(d.id))
      .map((d) => d.doc),
  );
  const listsFor = [...goes].find((id) => listsSpells(now.rows.get(id)!));
  for (const g of groups) {
    const row = g.row || listsFor;
    if (row && !leftRows.has(row) && g.keys.some((k) => changedInBoth.has(k)))
      both.set(row, entryName(row));
  }

  return {
    ...mergeInto(kept, clientId, { picked, opens: true, leave: missing }, io),
    rows: goes,
    leaveOut: new Set([...going].filter((key) => !goingKeys.has(key))),
    compared: goingKeys,
    both: [...both].map(([row, name]) => ({ row, name })),
    left,
  };
}
