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
 * The caller sees to it that one update, undo or send runs at a time in the app
 * (`SendPage.sending`), and that the file is saved first. Nothing here checks.
 */
import { saveEntryUndo } from '#lib/api/index.ts';
import type {
  Difference,
  Pick,
  Versions,
} from '#lib/engine/foundry/doc-merge.ts';
import type { EntryUndo, UndoUpdate } from '#lib/engine/foundry/entry-undo.ts';
import { look, type EntryComparison } from '#lib/foundry-compare.ts';
import {
  apiIo,
  readOnce,
  type ExportIo,
  type ExportOutcome,
} from '#lib/foundry-export.ts';
import { mergeInto, touchedBy } from '#lib/foundry-merge.ts';
import { sendTicked } from '#lib/foundry-send.ts';
import { errorText } from '#lib/util.ts';

const reads = (d: Difference): string =>
  JSON.stringify([d.id, d.under, d.foundry, d.file, d.paths]);

/**
 * Write the picked differences. `picks`: by the difference's id; one that isn't
 * there goes as it's picked at first. When the file or Foundry has changed since
 * `c` was made, nothing is written and the new list comes back. A difference
 * that's gone is no reason for that: there's nothing left to write for it.
 */
export async function updateEntry(
  c: EntryComparison,
  picks: Readonly<Record<string, Pick>>,
  io: ExportIo = apiIo,
): Promise<{ outcome: ExportOutcome } | { changed: EntryComparison }> {
  const open = c.differences.filter((d) => !(picks[d.id] ?? d.pick));
  if (open.length)
    throw new Error(
      `Pick a version first: ${open.map((d) => `${d.heading}, ${d.what}`).join('; ')}.`,
    );

  const { target } = c;
  const held = readOnce(io);
  const now = await look(target, held);
  const shown = new Set(c.differences.map(reads));
  if (
    now.comparison.foundry !== c.foundry ||
    now.comparison.differences.some((d) => !shown.has(reads(d)))
  )
    return { changed: now.comparison };

  const picked = new Set(
    now.comparison.differences
      .filter((d) => (picks[d.id] ?? d.pick) === 'file')
      .map((d) => d.id),
  );
  const touched = touchedBy(now, picked);
  const versionsOf = (key: string): Versions => now.docs[key].versions;

  const at = new Date().toISOString();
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
