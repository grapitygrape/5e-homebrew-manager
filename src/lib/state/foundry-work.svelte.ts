/**
 * lib/state/foundry-work.svelte.ts: what the Foundry tab's parts
 * (foundry-tab.svelte.ts, entry-update.svelte.ts) share about work with a
 * world.
 *
 * - `Writes`: which send, update or undo of an entry is going and how far it
 *   is, and what the last one came to. Kept by page, so a tab made later shows
 *   it. It goes once it has been seen and its card is left or opened again, or
 *   when the entry has another version. With no world open it's shown whichever
 *   world it was in.
 * - `WorldQueue`: a world is asked one thing at a time, as a slow one can take
 *   minutes. What comes meanwhile waits, and then only what is still wanted is
 *   asked.
 */
import {
  isOtherVersion,
  type SentLine,
} from '#lib/engine/foundry/send-log.ts';
import type { FileValue } from '#lib/engine/foundry/entry-undo.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import type { EntryComparison } from '#lib/foundry-compare.ts';
import type { ExportOutcome, ExportProgress } from '#lib/foundry-export.ts';
import type { Prepared, SendPage } from '#lib/state/send-page.svelte.ts';
import { worldKey } from '#lib/state/world-pick.svelte.ts';

export const BUSY =
  "Send to Foundry is working on this book. Try again when it's done.";
/** What View and Update say in a world whose module can't do it. */
export const OLD_MODULE = "Update this world's module in Settings";
/** Stands that leave Prepare something to do. */
export const TODO: ReadonlySet<Prepared> = new Set(['look', 'changed', 'new']);
/** How long the cursor rests in an entry before the world is asked about it. */
export const REST_MS = 500;

/** A document that's missing in Foundry, though nobody removed it. */
export type LostOne = EntryComparison['lost'][number];

/** What took these out of Foundry without meaning to. */
export function lostBy(lost: readonly LostOne[]): string {
  const sends = lost.filter((l) => l.bySend).length;
  if (!sends) return 'An update';
  return sends < lost.length ? 'An update and a send' : 'A send';
}

/** What an Undo can do for lost documents that go back together, as their comparison found it: 'none' when no Undo has one of them. */
export type Back = 'can' | 'stuck' | 'none' | 'unread';
export const backOf = (lost: readonly LostOne[]): Back =>
  lost.some((l) => !l.undo && !l.unread)
    ? 'none'
    : lost.some((l) => l.undo === 'stuck')
      ? 'stuck'
      : lost.some((l) => l.unread)
        ? 'unread'
        : 'can';

/**
 * That an Undo can't put something back, as far as that goes: with the compendium
 * back in Foundry, it can; and without one of its own, another entry's still may.
 * `whose`: the Undo meant, where it isn't that of the entry the card is on.
 */
export const cantBack = (
  it: string,
  back: Back,
  whose = "This entry's Undo",
): string =>
  back === 'stuck'
    ? `Undo can't put ${it} back while a compendium is missing in Foundry.`
    : `${whose} can't put ${it} back.`;

/** That nobody knows whether Undo can put something back, with the undo files that can't be read. */
export function unreadBack(it: string, lost: readonly LostOne[]): string {
  const files = [...new Set(lost.flatMap((l) => l.unread ?? []))];
  return `The app can't tell whether Undo can put ${it} back${files.length ? `, as it can't read ${files.join(' and ')}` : ''}.`;
}

/** An entry in a world. */
export const targetOf = (row: SendRow, world: BridgeClientInfo): string =>
  `${row.id}\n${worldKey(world)}`;

/** What went of an entry, as its line in the log tells it. */
export type Went = Pick<SentLine, 'hash' | 'source'>;

/** An entry as the page has it now. */
export const versionIn = (page: SendPage, { id }: SendRow): Went => {
  const row = page.rows.find((r) => r.id === id);
  return {
    hash: row ? page.versionOf(row) : '',
    ...(row?.source !== undefined && { source: row.source }),
  };
};

/** What a write from the tab came to. */
export interface Written extends Went {
  did: 'send' | 'update' | 'undo';
  /** `targetOf` it, and the world's name. */
  target: string;
  world: string;
  /** A card has shown it. */
  seen: boolean;
  /** Of a send or an update. */
  outcome: ExportOutcome | null;
  /** Why it stopped; '' when it didn't. */
  error: string;
  /** How many of the file's versions an update was to write. */
  picked?: number;
  /** How many edits the app has from an update, also when it stopped after that; or how many of those an undo took out again, also when that stopped after it. */
  saved?: number;
  /** How many earlier edits an undo has as they were before the update. */
  back?: number;
  /** How many of the update's edits an undo left in the app, as their document was sent or updated since. */
  stay?: number;
  /** What an update wrote into the homebrew file, or an undo put back there, also when that stopped after it. */
  inFile?: FileValue[];
  /** What an undo left in the file, as it was changed there since. */
  fileStay?: FileValue[];
  /** What it left there, as the app can't tell which record it was in. */
  fileLost?: FileValue[];
  /** What it left there, as the entry's document was sent or updated since. */
  fileSent?: FileValue[];
  /** What an undo that stopped was still to put back there. */
  fileLeft?: FileValue[];
  /** How many saved edits it took out of the app, as Foundry has the file's own value. */
  taken?: number;
  /** How many it left there for part of their values, as Foundry has the file's own for the rest. */
  cut?: number;
  /** What an undo left as it was, by name. */
  kept?: string[];
  /** What it couldn't read, so it can't be sure of those. */
  unread?: string[];
  /** The time of the update an undo was of. */
  undid?: string;
  /** That undo was of what a send took out. */
  bySend?: boolean;
}

export class Writes {
  /** What the tab is doing to the entry that holds the book (`page.sending`); '' for nothing. 'note': its version, which changes nothing in Foundry and leaves `last`. */
  doing = $state<Written['did'] | 'note' | ''>('');
  progress = $state.raw<ExportProgress | null>(null);
  last = $state.raw<Written | null>(null);
  /** How many writes of an entry to a world have ended, well or not, by `targetOf`. */
  ended = $state.raw<Record<string, number>>({});

  start(did: Written['did'], progress: ExportProgress | null = null): void {
    this.doing = did;
    this.progress = progress;
    this.last = null;
  }

  end(target: string, last: Written | null): void {
    this.doing = '';
    this.last = last;
    this.ended = { ...this.ended, [target]: (this.ended[target] ?? 0) + 1 };
  }

  /** `last`, when it's of this entry as it is now, in this world; in any, with none open. */
  lastOf(
    page: SendPage,
    row: SendRow | undefined,
    world: BridgeClientInfo | undefined,
  ): Written | null {
    const { last } = this;
    return last &&
      row &&
      (world
        ? last.target === targetOf(row, world)
        : last.target.startsWith(`${row.id}\n`)) &&
      !isOtherVersion(row, page.versionOf(row), last)
      ? last
      : null;
  }
}

const writes = new WeakMap<SendPage, Writes>();
export function writesOf(page: SendPage): Writes {
  let own = writes.get(page);
  if (!own) writes.set(page, (own = new Writes()));
  return own;
}

export class WorldQueue {
  /** The question each world is on, by its connection. `done` never rejects. */
  #on = $state.raw<Record<string, { id: string; done: Promise<void> }>>({});
  /** The questions that wait for that. */
  #waiting = $state.raw<ReadonlySet<string>>(new Set());

  /** The world is being asked this, or will be once it has answered. */
  isAsked(clientId: string, id: string): boolean {
    return this.#on[clientId]?.id === id || this.#waiting.has(id);
  }

  /**
   * `ask` the question `id`, once the world has answered what it's on, if it's
   * still `wanted` then. Being on that very one already is enough, unless
   * `again`: then it's asked once more. `ask` doesn't reject.
   */
  take(
    clientId: string,
    id: string,
    ask: () => Promise<void>,
    wanted: () => boolean,
    again = false,
  ): Promise<void> {
    const now = this.#on[clientId];
    if (now?.id === id && !again) return now.done;
    if (now) {
      this.#waiting = new Set([...this.#waiting, id]);
      return now.done.then(() => {
        this.#waiting = new Set([...this.#waiting].filter((w) => w !== id));
        return wanted() ? this.take(clientId, id, ask, wanted) : undefined;
      });
    }
    const done = ask().finally(() => {
      const { [clientId]: _, ...rest } = this.#on;
      this.#on = rest;
    });
    this.#on = { ...this.#on, [clientId]: { id, done } };
    return done;
  }
}
