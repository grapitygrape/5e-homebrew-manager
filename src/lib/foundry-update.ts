/**
 * lib/foundry-update.ts: "Update in Foundry" for one entry: writing the picked
 * differences into the world's compendia.
 *
 * FLOW
 *   Compare again (lib/foundry-compare.ts); anything new, and nothing is written
 *   → save what undoes it (lib/foundry-undo.ts) → `sendTicked` for the entry
 *   alone, where `merge` starts from Foundry's document and takes the picked
 *   differences.
 *
 * WHAT HOLDS
 *   lib/foundry-merge.ts says it for the writing, which a send of many shares.
 *   Besides that:
 *   - The only copy of a document an earlier update lost is carried along in
 *     the new undo. One an update of another entry lost stays in that one's.
 *   - What undoes it is noted at each step. When that can't be read or saved,
 *     it stops there, and says so.
 *   - An update opens no compendium the world has, as that would name and place
 *     it again.
 *   - Stopped halfway, a finished compendium has its new copies and the rest its
 *     old ones, so both a new comparison and Undo work.
 *
 * BEFORE IT
 *   The caller may write some of Foundry's values into the homebrew file and save
 *   others in the app, for this same press. `appUndo` keeps what undoes that,
 *   with the same time, so the update's own takes its place: a press that stops
 *   before Foundry can be undone. It's kept before the file is written, and
 *   dropped when it's known that it wasn't.
 *
 * `noteVersion` is an update that takes nothing: only the app's own files change.
 *
 * The caller sees to it that one update, undo or send runs at a time in the app
 * (`SendPage.sending`), and that the file is saved first. Nothing here checks.
 */
import {
  getEntryUndo,
  getSendLog,
  getSentCopies,
  saveEntryUndo,
} from '#lib/api/index.ts';
import type {
  Difference,
  Pick,
  Versions,
} from '#lib/engine/foundry/doc-merge.ts';
import {
  withUndo,
  type EntryUndo,
  type FileDone,
  type UndoUpdate,
} from '#lib/engine/foundry/entry-undo.ts';
import type { EditsDone } from '#lib/engine/foundry/saved-edits.ts';
import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
import { valueHash } from '#lib/engine/intake/state.ts';
import {
  isAsShown,
  look,
  split,
  worldLine,
  type EntryComparison,
} from '#lib/foundry-compare.ts';
import {
  apiIo,
  readOnce,
  type ExportIo,
  type ExportOutcome,
} from '#lib/foundry-export.ts';
import { mergeInto, touchedBy } from '#lib/foundry-merge.ts';
import { sendTicked } from '#lib/foundry-send.ts';
import { errorText } from '#lib/util.ts';

/** What was done in the app for an update, just before it: to the saved edits, and to the homebrew file. */
export interface AppDone {
  /** The time of the press. */
  at: string;
  edits?: EditsDone;
  file?: FileDone;
}

/** Keeps what undoes a press that so far has changed only the app's own files. */
export interface AppUndo {
  /** The time of the press. */
  at: string;
  /** With all that was done until now, or is about to be. */
  keep: (did: Omit<AppDone, 'at'>) => Promise<void>;
  /** Nothing was done after all: the update before is the last again. Throws when something else was saved since. */
  drop: () => Promise<void>;
}

/** Reads how the entry's line and copies are now, before anything changes, so that nothing does when they can't be. */
export async function appUndo(c: EntryComparison): Promise<AppUndo> {
  const { file, world, row } = c.target;
  const last = await getEntryUndo(file, world.key, row);
  const log = (await getSendLog(file, world)).worlds[world.key];
  const copies: EntryUndo['copies'] = {};
  for (const key of Object.keys(c.docs)) {
    const [type, id] = split(key);
    const pack = log?.packs[type];
    const sent = pack ? await getSentCopies(file, world.key, pack) : {};
    copies[key] = sent[id] ?? null;
  }
  const whose = { world: world.key, row };
  const at = new Date().toISOString();
  const undo: EntryUndo = {
    row,
    at,
    packs: {},
    before: {},
    wrote: {},
    after: {},
    copies,
    line: worldLine(log, row) ?? null,
    sentAt: log?.at ?? '',
    lost: {},
  };
  /** `valueHash` of the undo file as `keep` left it: another window can have saved its own since. */
  let mine = '';
  return {
    at,
    keep: async (did) => {
      const add = { ...whose, undo: { ...undo, ...did } };
      await saveEntryUndo(file, add);
      mine = valueHash(withUndo(last, add));
    },
    drop: () => saveEntryUndo(file, { ...whose, undo: last, of: mine }),
  };
}

/**
 * Write the picked differences. `picks`: by the difference's id; one that isn't
 * there goes as it's picked at first. When the file or Foundry has changed since
 * `c` was made, nothing is written and the new list comes back. A difference
 * that's gone is no reason for that: there's nothing left to write for it.
 * `did`: what was done in the app just before it, for its Undo.
 */
export async function updateEntry(
  c: EntryComparison,
  picks: Readonly<Record<string, Pick>>,
  io: ExportIo = apiIo,
  { did }: { did?: AppDone } = {},
): Promise<{ outcome: ExportOutcome } | { changed: EntryComparison }> {
  const open = c.differences.filter((d) => !(picks[d.id] ?? d.pick));
  if (open.length)
    throw new Error(
      `Pick a version first: ${open.map((d) => `${d.heading}, ${d.what}`).join('; ')}.`,
    );

  const { target } = c;
  const held = readOnce(io);
  const now = await look(target, held);
  if (!isAsShown(c, now.comparison)) return { changed: now.comparison };

  const picked = new Set(
    now.comparison.differences
      .filter((d) => (picks[d.id] ?? d.pick) === 'file')
      .map((d) => d.id),
  );
  const touched = touchedBy(now, picked);
  const versionsOf = (key: string): Versions => now.docs[key].versions;

  const at = did?.at ?? new Date().toISOString();
  const { file, world, row, clientId } = target;
  const { undo: last } = now;
  const undo: EntryUndo = {
    row,
    at,
    packs: {},
    before: Object.fromEntries(
      [...touched].map((key) => [key, versionsOf(key).foundry]),
    ),
    wrote: {},
    after: {},
    copies: now.copies,
    line: now.line ?? null,
    sentAt: now.log?.at ?? '',
    lost: Object.fromEntries(
      Object.entries(now.lost).filter(([, one]) => !one.row),
    ),
    ...did,
    ...(last && { was: last }),
  };
  await saveEntryUndo(file, { world: world.key, row, undo });
  /** Add to it. */
  const note = (add: Omit<UndoUpdate, 'world' | 'row'>): Promise<void> =>
    saveEntryUndo(file, { world: world.key, row, ...add }).catch((e) => {
      throw new Error(
        `The update stopped partway, as what undoes it couldn't be kept. ${errorText(e)}`,
      );
    });

  const { merge, leaving, openPack } = mergeInto(
    now,
    clientId,
    { picked, note },
    held,
  );
  const outcome = await sendTicked(
    {
      file,
      clientId,
      clear: false,
      world,
      ticked: new Set([row]),
      at,
      merge,
      leaving,
    },
    { ...held, openPack },
  );
  return { outcome };
}

/**
 * Note that the world has the entry as it is now, once the file has nothing left
 * for it: an update that keeps all of Foundry's, and can't change anything there.
 * Like an update, it notes nothing when `c` doesn't hold any more, and returns
 * the new one; else null.
 */
export async function noteVersion(
  c: EntryComparison,
  io: ExportIo = apiIo,
): Promise<EntryComparison | null> {
  const never = () =>
    Promise.reject(new Error('Noting a version changes nothing in Foundry.'));
  const theirs = c.differences.map((d) => [d.id, 'foundry'] as const);
  const got = await updateEntry(c, Object.fromEntries(theirs), {
    ...io,
    openPack: never,
    writePack: never,
    // Taken for copied, as a comparison takes them.
    ...(io.pictures && {
      pictures: {
        bridgeFeatures: async () => Object.values(BRIDGE_FEATURES),
        copyPictures: async (_, pictures) => ({
          copied: [],
          present: pictures.map((p) => p.path),
          failed: [],
          left: [],
        }),
      },
    }),
  });
  return 'changed' in got ? got.changed : null;
}
