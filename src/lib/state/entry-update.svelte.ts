/**
 * lib/state/entry-update.svelte.ts: "Update in Foundry" of the Foundry tab
 * (foundry-tab.svelte.ts, which makes one): what differs between the file and
 * the world for the entry the tab is about, the side picked for each
 * difference, updating, and undoing the last update.
 *
 * COMPARING
 *   A comparison is kept by entry and world, until `idOf` says another could
 *   come out: a save, a translation, a write to a world from here or the page,
 *   or the world reloaded. The pane asks a moment after `toCompare` is another
 *   (`compareSoon`), and the open card asks at once for what isn't kept. What
 *   someone edits in Foundry since isn't seen, so the card says when it looked;
 *   `updateEntry` looks again before it writes.
 *   Each one builds the book a few times. So for a book that's slow to build,
 *   resting on an entry asks nothing (`page.slowToBuild`), and its card does.
 *   Before an entry is replaced it's always asked anew (`compareAnew`), so an
 *   edit made in Foundry since is named before it's lost.
 *   An answer to a question that's no longer asked is dropped. So is one that a
 *   later read of the world contradicts: what it said was gone may be back.
 *   Until the new one is there the earlier list stays, but can't be updated from.
 *
 * NOTING
 *   When the file turns out to have nothing left to send, though the log has
 *   another version, that one is noted at once, with nothing to press (`#note`):
 *   an update may have stopped once its edits were saved, or a saved edit that
 *   wasn't used was removed. Nothing in Foundry changes, and the list stays. It
 *   waits while anything runs. One that couldn't be saved is tried again with
 *   the next comparison, and one Foundry changed under twice waits for it too.
 *
 * COMPARING AGAIN
 *   The world's list of documents and the comparison can tell different things
 *   of one. When the comparison finds it gone, the list is read once more; when
 *   the list says otherwise, the entry is compared once more. They can go on
 *   differing, as a line can name another compendium than the log does. So what
 *   they still differ on after that (`Kept.apart`) starts neither again, until
 *   the list itself is another. A comparison goes by the list as it was when it
 *   was asked, so one that comes in meanwhile has the entry compared once more.
 *
 * PICKS
 *   Only what the creator picked is kept; the rest is as the comparison picks
 *   it. In a new list a pick holds while the difference has the same id and
 *   the same two values. None changes from a press on Update until the answer
 *   (`isLocked`), so what is shown is what is written.
 *
 * KEEPING A VALUE OF FOUNDRY'S
 *   A value picked as Foundry's, or a part added there, can be ticked to be kept
 *   (`savings`), so every later build has it: in the file, where that has a field
 *   for it (lib/foundry-file.ts says so, as part of comparing), or else saved in
 *   the app. One that uses parts added in Foundry takes those along, as without
 *   them it isn't used.
 *   The file is the one true version of the book, so it goes first. An edit in the
 *   app for the same value goes then: the file would say something else than it was
 *   saved for. When the file can't be written, nothing is changed anywhere. When
 *   it isn't known whether it was, the Undo stays, and the card says so.
 *   Update keeps the ticked ones first, then writes, also when nothing is picked
 *   from the file: only an update tells this world that it has them. Before that
 *   it compares once more, as what is saved goes to every world: when anything
 *   isn't as it was shown, nothing is saved either. Several can become one edit,
 *   and one with the file's own value only takes an earlier one out, so what is
 *   told of it is what the app has afterwards (`savedOf`).
 *   What undoes all this is kept before Foundry is touched (`appUndo`), so a press
 *   that stops there, or has nothing to write in Foundry, can be undone too.
 *
 * WRITING
 *   Update and Undo go through the tab's `act`, so on the saved file, and hold
 *   the book as a send does (`page.writing`). What they came to is in `Writes`.
 *   Undo first puts back what a send took out since the last update
 *   (`undoesSend`), and the next press undoes the update. That also takes back
 *   the edits the update saved in the app (`takesBack`) and, last, what it wrote
 *   into the file (`putsBack`), so Foundry's are listed as edited there again.
 *   Stopped before that, the file still has the values that were kept. Both stay
 *   for a document that went again since, and so does a value that was changed in
 *   the file since.
 *   When the list had changed underneath, nothing was written, and the new one
 *   takes its place (`moved`).
 */
import type { Added, Difference, Pick } from '#lib/engine/foundry/doc-merge.ts';
import type { FileDone, FileValue } from '#lib/engine/foundry/entry-undo.ts';
import {
  hasFields,
  placeOfRecord,
  turned,
  type FieldSet,
} from '#lib/engine/foundry/json-edit.ts';
import {
  changedEdits,
  editsDone,
  isAdding,
  savedOf,
  undoneEdits,
  type EditsUndo,
  type SavedEdit,
} from '#lib/engine/foundry/saved-edits.ts';
import {
  inModule,
  isOtherVersion,
  type Present,
} from '#lib/engine/foundry/send-log.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
} from '#lib/engine/foundry/types.ts';
import {
  compareEntry,
  editFrom,
  editsFrom,
  wordsOfEdit,
  isAsShown,
  type EntryComparison,
  type EntryTarget,
} from '#lib/foundry-compare.ts';
import {
  fitInFile,
  withFileOffers,
  type FileOffer,
} from '#lib/foundry-file.ts';
import {
  undoOf,
  undoUpdate,
  type FilePutter,
  type UndoStep,
} from '#lib/foundry-undo.ts';
import {
  appUndo,
  noteVersion,
  updateEntry,
  type AppDone,
} from '#lib/foundry-update.ts';
import type { CardLine, FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
import {
  BUSY,
  OLD_MODULE,
  REST_MS,
  targetOf,
  TODO,
  versionIn,
  writesOf,
  type LostOne,
  type WorldQueue,
  type Written,
} from '#lib/state/foundry-work.svelte.ts';
import { worldOf } from '#lib/state/world-pick.svelte.ts';
import { errorText, formatNumber, plural, type Obj } from '#lib/util.ts';

/** Where the card lists a difference: 'pick' is one nobody can pick for you, 'left' something new that was left out before. */
export type Section = 'pick' | 'both' | 'file' | 'left' | 'foundry';

export function sectionOf(d: Difference): Section {
  if (!d.pick || d.under === 'unknown') return 'pick';
  // One the file dropped is kept in Foundry too until someone picks, but that's there.
  const isLeft =
    d.under === 'file' && d.pick === 'foundry' && d.foundry === null;
  return isLeft ? 'left' : d.under;
}

/**
 * The checkbox that keeps one of Foundry's values, and what that does: in the app,
 * or in the file for one that has a field there. Each listed one brings its own
 * (`Saving`).
 */
const EVERY_SEND = {
  label: 'Use this in every send to Foundry',
  does: "It's kept in the app and goes to other worlds as well. The file itself doesn't change.",
};

const IN_FILE = {
  label: 'Change it in this file too',
  does: 'Update writes it into this file and saves that, so every send has it.',
};

/** What the checkbox says of one that's listed. */
export interface Saving {
  label: string;
  /** It goes into the file. */
  inFile: boolean;
  /** What ticking it does. */
  does: string;
  /** Ticked: it goes with the next press on Update. */
  on: boolean;
  /** Why it can't be saved; '' when it can. */
  no: string;
  /** What it uses, which is saved with it; in the file, what follows from it there. */
  takes: string[];
  /** The ticked ones that use it. */
  usedBy: string[];
}

/** A listed one as an edit or as a change of the file, or why it can't be one. */
interface Offer {
  of: Difference | Added;
  name: string;
  no: string;
  /** The ids of listed ones that its edit needs, or that change with it in the file. */
  needs: string[];
  file?: FileOffer;
}

/** A new document that isn't in Foundry: nothing there to save. */
const isNotThere = (d: Difference): boolean =>
  !d.part.length && !d.paths.length && d.foundry === null && d.under === 'file';

/** Made once for a comparison: each reads its whole document. */
const offers = new WeakMap<EntryComparison, ReadonlyMap<string, Offer>>();
function offersOf(c: EntryComparison): ReadonlyMap<string, Offer> {
  const known = offers.get(c);
  if (known) return known;
  const all = [...c.differences.filter((d) => !isNotThere(d)), ...c.added];
  const made = all.map((of) => ({ of, edit: editFrom(c, of) }));
  const partIn = (e: SavedEdit) => e.part.at(-1)!.id;
  const saved = new Set(c.edits.filter(isAdding).map(partIn));
  /** The listed ones that would put a part in, by its id. */
  const adding = new Map(
    made.flatMap(({ of, edit }) =>
      'no' in edit || !isAdding(edit) ? [] : [[partIn(edit), of.id]],
    ),
  );
  const got = new Map(
    made.map(({ of, edit }): [string, Offer] => {
      const isValue = 'paths' in of && of.paths.length > 0;
      const offer = {
        of,
        name: isValue ? `${of.heading}, ${of.what}` : of.heading,
        no: '',
        needs: [],
      };
      if ('no' in edit) return [of.id, { ...offer, no: edit.no }];
      const file = c.inFile?.find((o) => o.ids.includes(of.id));
      if (file)
        return [
          of.id,
          { ...offer, file, needs: file.ids.filter((id) => id !== of.id) },
        ];
      const needs = (edit.needs ?? []).filter((id) => !saved.has(id));
      return [
        of.id,
        needs.every((id) => adding.has(id))
          ? { ...offer, needs: needs.map((id) => adding.get(id)!) }
          : {
              ...offer,
              no: "It uses something else added in Foundry that can't be saved in the app.",
            },
      ];
    }),
  );
  offers.set(c, got);
  return got;
}

/** An offer's needs, and what those need. */
function allNeeds(all: ReadonlyMap<string, Offer>, id: string): Set<string> {
  // Two can need each other.
  const found = new Set([id]);
  for (const one of found)
    for (const need of all.get(one)?.needs ?? []) found.add(need);
  found.delete(id);
  return found;
}

interface Question {
  row: SendRow;
  world: BridgeClientInfo;
  /** The entry and world, which its answer is kept by. */
  target: string;
  /** Another one when an earlier answer may not hold any more. */
  id: string;
}

/** How many edits an update saved in the app, took out, and cut down (`savedOf`), and what it wrote into the file. */
type Did = Required<
  globalThis.Pick<Written, 'saved' | 'taken' | 'cut' | 'inFile'>
>;
const NONE: Did = { saved: 0, taken: 0, cut: 0, inFile: [] };

/** What an Undo does to the edits its update saved, and to earlier ones: how many it takes out, has back, and leaves. */
type TakenBack = Required<globalThis.Pick<Written, 'saved' | 'back' | 'stay'>>;
function takenBack(
  edits: readonly SavedEdit[],
  undo: EditsUndo | null | undefined,
): TakenBack {
  if (!undo) return { saved: 0, back: 0, stay: 0 };
  const { out, back, stayed } = undoneEdits(edits, undo);
  return { saved: out, back, stay: stayed };
}

/** What an Undo does to what its update wrote into the file: what goes back, what stays as its document went again since (`sent`), what was changed there since, and what it can't find: its record isn't the only one by that name. */
interface PutBack {
  back: FileValue[];
  sent: FileValue[];
  stay: FileValue[];
  lost: FileValue[];
}
function putBackIn(
  brew: Obj | null,
  file: FileDone | undefined,
  stays = false,
): PutBack {
  const none: PutBack = { back: [], sent: [], stay: [], lost: [] };
  if (!file) return none;
  const { record, values } = file;
  const now = brew && placeOfRecord(brew, record)?.record;
  if (!now) return { ...none, lost: values };
  const has = (v: FileValue, which: 'was' | 'now') =>
    hasFields(now, v.sets, which);
  const its = values.filter((v) => has(v, 'now'));
  return {
    ...none,
    back: stays ? [] : its,
    sent: stays ? its : [],
    stay: values.filter((v) => !has(v, 'now') && !has(v, 'was')),
  };
}

/** "Hit points", but "Armor Class". */
const isMany = ({ what }: FileValue): boolean => /[^s]s$/.test(what);

/** Those an undo leaves in the file with what they are, in the card's words. */
export const sentText = (values: readonly FileValue[]): string =>
  values
    .map(
      (v) =>
        `${v.what} ${isMany(v) ? 'stay' : 'stays'} ${v.foundry ?? 'as it is'} in this file, as this entry was sent or updated since.`,
    )
    .join(' ');

const listOf = (values: readonly FileValue[]): string =>
  values.map((v) => v.what).join(' and ');
const areMany = (values: readonly FileValue[]): boolean =>
  values.length > 1 || values.some(isMany);

/** What an undo is going to put back in the file, in the card's words. */
export const backText = (values: readonly FileValue[]): string =>
  values
    .map(
      (v) =>
        `${v.what} ${isMany(v) ? 'go' : 'goes'} back to ${v.file ?? 'nothing'} in this file.`,
    )
    .join(' ');

/** Those it leaves, as they were changed in the file since, or as it can't tell where they are. */
export const stayText = (
  stay: readonly FileValue[],
  lost: readonly FileValue[],
): string =>
  [
    stay.length &&
      `${listOf(stay)} ${areMany(stay) ? 'were changed in this file since, so those stay' : 'was changed in this file since, so that stays'}.`,
    lost.length &&
      `${listOf(lost)} ${areMany(lost) ? 'stay as they are' : 'stays as it is'} in this file, as the app can't tell which entry by this name it changed.`,
  ]
    .filter(Boolean)
    .join(' ');

/** Those an undo that stopped hasn't put back in the file yet, in the card's words. */
export const leftText = (values: readonly FileValue[]): string =>
  values
    .map(
      (v) =>
        `${v.what} ${isMany(v) ? 'are' : 'is'} still ${v.foundry ?? 'left out'} in this file.`,
    )
    .join(' ');

/** What the file has of some values now, in the card's words. `side`: Foundry's after an update, its own after an undo. */
export function fileText(
  values: readonly FileValue[],
  side: Pick,
  when = side === 'foundry' ? 'now' : 'again',
): string {
  return values
    .map((v) => {
      const value = v[side];
      return value === null
        ? `${v.what} ${isMany(v) ? "aren't" : "isn't"} in this file ${side === 'foundry' ? 'any more' : when}.`
        : `${v.what} ${isMany(v) ? 'are' : 'is'} ${value} in this file ${when}.`;
    })
    .join(' ');
}

/** What an entry's Undo has; `step` null: nothing. `problem`: why that can't be read. */
interface UndoRead {
  step: UndoStep | null;
  problem: string;
}

/** What the last comparison of an entry with a world came to. */
interface Kept {
  /** `Question.id` it was asked by. */
  id: string;
  /** From an earlier one when this one failed; null for none. */
  comparison: EntryComparison | null;
  /** What the creator picked, by the difference's id. */
  picks: Record<string, Pick>;
  /** What the creator ticked to save in the app, by the id of the difference or added part. */
  ticks: Record<string, true>;
  /** Why it failed; '' when it didn't. */
  problem: string;
  /** What an update had done to the edits in the app when it found that. */
  did: Did;
  /** What had changed since the list an update was pressed on, so nothing was written. */
  moved: '' | 'foundry' | 'file';
  /** When it was made, in milliseconds. */
  at: number;
  /** `page.present` when it was asked. */
  present: Present | null;
  /** How many times its version was to be noted; `MOST_TRIES` once that's done, or failed. */
  tries: number;
  /** Documents the world's list and the comparison tell different things of, though each was asked again. */
  apart: string[];
}
/** Someone can edit it in Foundry just then: once more, and then it's for the next comparison. */
const MOST_TRIES = 2;

const fileOf = (d: Difference | Added): string | null =>
  'file' in d ? d.file : null;
const same = (a: Difference | Added, b: Difference | Added): boolean =>
  a.id === b.id && a.foundry === b.foundry && fileOf(a) === fileOf(b);

/** All that's listed. */
const allOf = (
  c: EntryComparison | null | undefined,
): (Difference | Added)[] => (c ? [...c.differences, ...c.added] : []);

/** The document's id, of a `docKey`. */
const idIn = (key: string): string => key.slice(key.indexOf('|') + 1);

/** Whether a comparison found a document in Foundry, by its uuid; undefined: it isn't one of its. */
function found(c: EntryComparison): (uuid: string) => boolean | undefined {
  const has = new Map([
    ...Object.entries(c.docs).map(
      ([key, d]) => [idIn(key), !!d.foundry] as const,
    ),
    ...c.lost.map((l) => [idIn(l.key), false] as const),
  ]);
  return (uuid) => has.get(uuid.slice(uuid.lastIndexOf('.') + 1));
}

/** Whether a world had the same documents and compendiums both times. */
const hasSame = (a: Present, b: Present | null): boolean =>
  (['uuids', 'packs'] as const).every(
    (of) =>
      a[of].size === b?.[of].size && [...a[of]].every((x) => b[of].has(x)),
  );

/** `n` of something, or nothing for none. */
const some = (n: number, one: string, many: string): string[] =>
  n ? [`${formatNumber(n)} ${plural(n, one, many)}`] : [];

export class EntryUpdate {
  readonly #tab: FoundryTab;
  readonly #queue: WorldQueue;
  /** By `Question.target`. */
  #kept = $state.raw<Record<string, Kept>>({});
  /** What Undo has, by `targetOf`. */
  #undos = $state.raw<Record<string, UndoRead>>({});
  /** The tab's `asking` when Undo found something changed since, so it asks first. */
  #asked = $state('');
  /** The entry and world an update or undo was pressed for, until it's done; '' for none. */
  #pressed = $state('');
  /** How many times an entry was asked for anew, by `targetOf`: what was found before that doesn't count. */
  #anew = $state.raw<Record<string, number>>({});

  constructor(tab: FoundryTab, queue: WorldQueue) {
    this.#tab = tab;
    this.#queue = queue;
  }

  // ---- what it's about ----

  /** The chosen world's bridge can't read documents back. */
  get tooOld(): boolean {
    const { world } = this.#tab;
    return (
      !!world && !(world.features ?? []).includes(BRIDGE_FEATURES.packRead)
    );
  }

  /** Its last send went to a module, and only the world's own compendia can be updated. */
  get inModule(): boolean {
    const { page, row } = this.#tab;
    const line = row && page?.lineOf(row);
    return !!line && inModule(line);
  }

  /** Text that's new, changed or needs a look. */
  get #hasTodo(): boolean {
    const { page, row } = this.#tab;
    return !!page && !!row && TODO.has(page.prepared(row));
  }

  /** What the send log says went with it: see `SentLine.prepared`. */
  get #sentPrepared(): boolean | undefined {
    const { page, row } = this.#tab;
    return row && page?.lineOf(row)?.prepared;
  }

  /** It was sent as text, so an update as text loses nothing. */
  get wentAsText(): boolean {
    return this.#sentPrepared === false;
  }

  /**
   * Something prepared is there, in the app or by the log in the world, that an
   * update as text would undo: comparing now would list what Prepare brings back.
   */
  get #waitsForPrepare(): boolean {
    const { page, row } = this.#tab;
    return (
      this.#hasTodo && (page!.hasPrepared(row!) || this.#sentPrepared === true)
    );
  }

  /**
   * An update would undo something it was sent with, as its text isn't prepared.
   * A line from before the log noted whether anything prepared went can't say:
   * there only what the file has none of holds it, or one sent as text would be
   * held by each change to its save.
   */
  get needsPreparing(): boolean {
    if (this.#waitsForPrepare) return true;
    return (
      this.#hasTodo &&
      !this.wentAsText &&
      !!this.#current?.comparison?.differences.some(
        ({ file, under, part }) =>
          file === null &&
          (under === 'file' || under === 'both') &&
          ['activities', 'effects'].includes(part.at(-1)?.kind ?? ''),
      )
    );
  }

  /** The file has another version than the last send took, by the log alone. */
  get isBehind(): boolean {
    const { page, row } = this.#tab;
    if (!page || !row) return false;
    const { is } = page.inWorld(row);
    const line = page.lineOf(row);
    // Some of it being removed is said before this.
    return (
      is === 'changed' ||
      (is === 'removed' &&
        !!line &&
        isOtherVersion(row, page.versionOf(row), line))
    );
  }

  get #target(): string {
    const { row, world } = this.#tab;
    return row && world ? targetOf(row, world) : '';
  }

  #entry(row: SendRow, world: BridgeClientInfo): EntryTarget {
    return {
      file: this.#tab.page!.file,
      clientId: world.clientId,
      world: worldOf(world),
      row: row.id,
    };
  }

  /** `Question.id`. */
  #idOf(row: SendRow, world: BridgeClientInfo): string {
    const { page, saved } = this.#tab;
    return [
      'compare',
      targetOf(row, world),
      world.clientId,
      saved,
      page!.versionOf(row),
      page!.written,
      this.#anew[targetOf(row, world)] ?? 0,
      // What's offered for the file goes by it.
      this.#tab.canChangeFile,
    ].join('\n');
  }

  /** null when there is nothing to compare: no world, an older bridge, or an entry its own compendia haven't got. */
  get #question(): Question | null {
    const { page, row, world, presence } = this.#tab;
    if (!page || !row || !world || this.tooOld || this.inModule) return null;
    // Also one that's gone from Foundry: an update may have lost it.
    const { isFound } = this.#tab;
    if (
      presence !== 'known' ||
      (page.inWorld(row).is === 'not-sent' && !isFound)
    )
      return null;
    const target = targetOf(row, world);
    return { row, world, target, id: this.#idOf(row, world) };
  }

  // ---- comparing ----

  /** What there is to compare now; '' for nothing, or not yet. When it's another, call `compareSoon`. */
  get toCompare(): string {
    const { page, sendCompares } = this.#tab;
    const q = this.#question;
    if (!q || page!.sending !== null || page!.phase === 'reading-file')
      return '';
    // What a send loses is there to see before the new text is prepared.
    if (this.#waitsForPrepare && !sendCompares) return '';
    // Another text for each answer: a list that came in meanwhile can outdate the new one too.
    // Not while the world is still on this question, its version being noted: asked now, it would be taken for the same one.
    if (this.#isOutdated)
      return this.checking ? '' : `${q.id}\nagain\n${this.#last!.at}`;
    return this.#isUnnoted ? `${q.id}\nnote` : q.id;
  }

  /** Compare in a moment, unless that's done or under way by then. Returns what calls it off. */
  compareSoon(): () => void {
    const timer = setTimeout(() => {
      if (!this.#leftToCard) void this.compareOnce();
    }, REST_MS);
    return () => clearTimeout(timer);
  }

  /** Nobody pressed for this, and it would hold the editor up. */
  get #leftToCard(): boolean {
    const { page, open, sendCompares } = this.#tab;
    return !!page?.slowToBuild && open !== 'update' && !sendCompares;
  }

  /** `compare`, unless the answer is there; then only what is left to note. */
  async compareOnce(): Promise<void> {
    if (!this.#current || this.#current.problem) return this.compare();
    const q = this.#question!;
    if (this.#isUnnoted)
      await this.#queue.take(
        q.world.clientId,
        q.id,
        () => this.#note(q),
        () => q.id === this.#question?.id,
      );
  }

  /** Compare, whatever was found before: until then nothing says what differs. */
  async compareAnew(): Promise<void> {
    const target = this.#target;
    if (!target) return;
    this.#anew = { ...this.#anew, [target]: (this.#anew[target] ?? 0) + 1 };
    await this.compare();
  }

  /** Compare again, once the world has answered what it's on. Doing that already is enough. */
  compare(): Promise<void> {
    const q = this.#question;
    if (!q || !this.toCompare) return Promise.resolve();
    return this.#queue.take(
      q.world.clientId,
      q.id,
      () => this.#ask(q),
      // The card may have been closed since.
      () =>
        q.id === this.#question?.id && !!this.toCompare && !this.#leftToCard,
    );
  }

  async #ask(q: Question): Promise<void> {
    const { present } = this.#tab.page!;
    // Asked again for what the two said of a document: what they still do stands.
    const last = this.#last;
    const again = last?.id === q.id && !last.problem && this.#isOutdated;
    let comparison: EntryComparison | null = null;
    let problem = '';
    try {
      comparison = await this.#withOffers(
        await compareEntry(this.#entry(q.row, q.world)),
      );
    } catch (e) {
      problem = errorText(e);
    }
    // A failure counts after the entry was left too: the answer it was to replace may not hold.
    const failedAgain = !!problem && this.#kept[q.target]?.id === q.id;
    if (q.id === this.#question?.id || failedAgain) {
      const apart = again && comparison ? this.#apart(comparison, present) : [];
      this.#keep(q.target, q.id, comparison, { problem, present, apart });
    }
    await this.#note(q);
  }

  /** With what of it can go into the file, when that can be written. */
  #withOffers(c: EntryComparison): Promise<EntryComparison> {
    return this.#tab.canChangeFile ? withFileOffers(c) : Promise.resolve(c);
  }

  /** The file has nothing to send, though the log has another version. */
  get #isUnnoted(): boolean {
    const { page, row, blocked } = this.#tab;
    const last = this.#current;
    const c = last?.comparison;
    return (
      !!c &&
      !last.problem &&
      last.tries < MOST_TRIES &&
      // One that's partly removed there says that, until an update leaves it out.
      page!.inWorld(row!).is === 'changed' &&
      !blocked &&
      !this.hasWork &&
      !c.lost.length &&
      !c.unsure.length &&
      !this.needsPreparing
    );
  }

  /** See NOTING above. */
  async #note(q: Question): Promise<void> {
    if (q.id !== this.#question?.id || !this.#isUnnoted) return;
    const { page } = this.#tab;
    const last = this.#kept[q.target];
    this.#kept = {
      ...this.#kept,
      [q.target]: { ...last, tries: MOST_TRIES },
    };
    const c = last.comparison!;
    const has = found(c);
    if (page!.lineOf(q.row)!.docs.some((uuid) => has(uuid) === false)) {
      // Removed since the world was read: read now, it says so.
      if (!last.apart.length) await page!.checkWorld(q.world);
      return;
    }
    const writes = writesOf(page!);
    const { present } = page!;
    let changed: EntryComparison | null = null;
    writes.doing = 'note';
    try {
      await page!.noting(q.world, q.row.id, async () => {
        const got = await noteVersion(c);
        changed = got && (await this.#withOffers(got));
      });
    } catch {
      // It still reads as changed, and is noted after the next comparison.
    } finally {
      // Something can have been pressed since the book was let go.
      if (writes.doing === 'note') writes.doing = '';
    }
    if (changed && q.id === this.#question?.id) {
      const { moved, did, apart } = last;
      const tries = last.tries + 1;
      this.#keep(q.target, q.id, changed, {
        present,
        moved,
        did,
        apart,
        tries,
      });
    }
  }

  #keep(
    target: string,
    id: string,
    comparison: EntryComparison | null,
    {
      problem = '',
      moved = '',
      did = NONE,
      present = this.#tab.page!.present,
      tries = 0,
      apart = [],
    }: Partial<
      Omit<Kept, 'id' | 'comparison' | 'picks' | 'ticks' | 'at'>
    >,
  ): void {
    const before = this.#kept[target];
    const was = allOf(before?.comparison);
    const still = (d: Difference | Added) => was.some((w) => same(w, d));
    const picks = comparison
      ? Object.fromEntries(
          comparison.differences.flatMap((d) => {
            const pick = before?.picks[d.id];
            return pick && still(d) ? [[d.id, pick]] : [];
          }),
        )
      : (before?.picks ?? {});
    const ticks = comparison
      ? Object.fromEntries(
          allOf(comparison)
            .filter((d) => before?.ticks[d.id] && still(d))
            .map((d) => [d.id, true as const]),
        )
      : (before?.ticks ?? {});
    this.#kept = {
      ...this.#kept,
      [target]: {
        id,
        comparison: comparison ?? before?.comparison ?? null,
        picks,
        ticks,
        problem,
        moved,
        did,
        at: Date.now(),
        present,
        tries,
        apart,
      },
    };
  }

  #forget(target: string): void {
    const { [target]: _, ...rest } = this.#kept;
    this.#kept = rest;
  }

  get #last(): Kept | undefined {
    return this.#kept[this.#target];
  }

  /** The answer to what there is to compare now. */
  get #current(): Kept | undefined {
    const last = this.#last;
    return last && last.id === this.#question?.id && !this.#isOutdated
      ? last
      : undefined;
  }

  /**
   * The world was read after the last comparison, and has a document that one
   * found gone, or the other way round. One that failed may work by now.
   */
  get #isOutdated(): boolean {
    const last = this.#last;
    const present = this.#tab.page?.present;
    if (!last || !present || present === last.present) return false;
    if (last.problem) return true;
    if (!last.comparison) return false;
    const apart = this.#apart(last.comparison, present);
    return (
      apart.some((d) => !last.apart.includes(d)) ||
      // Something came or went there since, which may be what it was.
      (apart.length > 0 && !hasSame(present, last.present))
    );
  }

  /** The documents its line has that are there by one of the two, and not by the other. */
  #apart(c: EntryComparison, present: Present | null): string[] {
    const { page, row } = this.#tab;
    if (!present) return [];
    const has = found(c);
    return (page!.lineOf(row!)?.docs ?? []).filter((uuid) => {
      const was = has(uuid);
      return was !== undefined && was !== present.uuids.has(uuid);
    });
  }

  /** The entry is being compared, or will be once the world has answered. */
  get checking(): boolean {
    const q = this.#question;
    return !!q && this.#queue.isAsked(q.world.clientId, q.id);
  }

  /** What differs, as last found; null when nothing says, or the last look failed. */
  get comparison(): EntryComparison | null {
    const last = this.#last;
    return last && !last.problem ? last.comparison : null;
  }

  /** `comparison` is of the file and the world as they are, as far as this knows. */
  get isCurrent(): boolean {
    return !!this.comparison && !!this.#current && !this.checking;
  }

  /** Foundry has nothing of it any more, and it wasn't lost: a send puts it back. */
  get isGone(): boolean {
    if (!this.isCurrent) return false;
    const { docs, lost, unsure } = this.comparison!;
    return (
      !lost.length &&
      !unsure.length &&
      Object.values(docs).every((d) => !d.foundry)
    );
  }

  /** Why the entry couldn't be compared, or its last update not read; '' when neither. */
  get problem(): string {
    if (this.checking) return '';
    return this.#current?.problem || (this.#undos[this.#target]?.problem ?? '');
  }

  /** What had changed when Update was pressed on an earlier list; '' for nothing. */
  get moved(): Kept['moved'] {
    return this.#last?.moved ?? '';
  }

  /** What was done to the edits in the app before that was found. */
  get movedAfter(): Did {
    return this.#last?.did ?? NONE;
  }

  /** When it was compared, in milliseconds. */
  get comparedAt(): number {
    return this.#last?.at ?? 0;
  }

  // ---- picks ----

  /** The side of each difference that has one, by its id. */
  get picks(): Record<string, Pick> {
    const own = this.#last?.picks ?? {};
    return Object.fromEntries(
      (this.comparison?.differences ?? []).flatMap((d) => {
        const pick = own[d.id] ?? d.pick;
        return pick ? [[d.id, pick]] : [];
      }),
    );
  }

  /** An update or undo of it was pressed, and isn't done: no pick can change. */
  get isLocked(): boolean {
    return (
      (!!this.#pressed && this.#pressed === this.#target) ||
      this.#tab.runState === 'sending'
    );
  }

  pick(id: string, side: Pick): void {
    this.#pickEach([id], side);
  }

  /** One side for everything nobody could pick for the creator ("Pick one"). */
  pickAll(side: Pick): void {
    const { differences = [] } = this.comparison ?? {};
    const open = differences.filter((d) => sectionOf(d) === 'pick');
    this.#pickEach(
      open.map((d) => d.id),
      side,
    );
  }

  #pickEach(ids: string[], side: Pick): void {
    const last = this.#last;
    if (!last || this.isLocked) return;
    const picks = {
      ...last.picks,
      ...Object.fromEntries(ids.map((id) => [id, side])),
    };
    this.#kept = { ...this.#kept, [this.#target]: { ...last, picks } };
  }

  // ---- saving in the app ----

  /** Foundry's is picked, or there's nothing to pick. */
  #isTheirs({ of }: Offer, picks: Record<string, Pick>): boolean {
    return !('file' in of) || picks[of.id] === 'foundry';
  }

  /** The ids of what the next update saves in the app. */
  get #toSave(): string[] {
    const last = this.#last;
    const { comparison, picks } = this;
    const ticked = Object.keys(last?.ticks ?? {});
    if (!comparison || !ticked.length) return [];
    const all = offersOf(comparison);
    const isOn = (id: string): boolean => {
      const offer = all.get(id);
      return (
        !!last!.ticks[id] &&
        !!offer &&
        !offer.no &&
        this.#isTheirs(offer, picks)
      );
    };
    return ticked.filter((id) => [id, ...allNeeds(all, id)].every(isOn));
  }

  /** `#toSave`, for a checkbox. */
  get keep(): Record<string, boolean> {
    return Object.fromEntries(this.#toSave.map((id) => [id, true]));
  }

  /** Those of them that go into the file, and the others. */
  #kinds(c: EntryComparison): { file: string[]; app: string[] } {
    const all = offersOf(c);
    const isFile = (id: string) => !!all.get(id)?.file;
    return {
      file: this.#toSave.filter(isFile),
      app: this.#toSave.filter((id) => !isFile(id)),
    };
  }

  /** How many are saved in the app. */
  get toSave(): number {
    return this.comparison ? this.#kinds(this.comparison).app.length : 0;
  }

  /** How many go into the file: what changes along with one isn't counted. */
  get toFile(): number {
    const { comparison } = this;
    if (!comparison) return 0;
    const all = offersOf(comparison);
    return new Set(this.#kinds(comparison).file.map((id) => all.get(id)!.file))
      .size;
  }

  /** What the checkbox says, by id, for each that's picked as Foundry's or was added there. */
  get savings(): Record<string, Saving> {
    const { comparison, picks } = this;
    if (!comparison) return {};
    const all = offersOf(comparison);
    const on = this.#toSave;
    const names = (ids: string[]) => ids.map((id) => all.get(id)!.name);
    return Object.fromEntries(
      [...all].flatMap(([id, offer]): [string, Saving][] => {
        if (!this.#isTheirs(offer, picks)) return [];
        const needs = [...allNeeds(all, id)];
        const isOut = (need: string) =>
          !!all.get(need)!.no || !this.#isTheirs(all.get(need)!, picks);
        const out = names(needs.filter(isOut));
        return [
          [
            id,
            {
              ...(offer.file ? IN_FILE : EVERY_SEND),
              inFile: !!offer.file,
              on: on.includes(id),
              no:
                offer.no ||
                (out.length
                  ? `${offer.file ? 'It changes' : 'It uses'} ${out.join(' and ')}, which isn't kept from Foundry.`
                  : ''),
              takes: names(needs),
              usedBy: names(on.filter((o) => allNeeds(all, o).has(id))),
            },
          ],
        ];
      }),
    );
  }

  /** No checkbox can change: something runs for the book, or was pressed. */
  get isHeld(): boolean {
    return this.isLocked || this.#tab.blocked;
  }

  /** Tick one to be saved in the app, with what it uses, or untick it and those that use it. */
  keepInApp(id: string, on: boolean): void {
    const last = this.#last;
    if (!last?.comparison || this.isHeld) return;
    const all = offersOf(last.comparison);
    if (!all.has(id)) return;
    const ticks = { ...last.ticks };
    if (on) for (const one of [id, ...allNeeds(all, id)]) ticks[one] = true;
    else
      for (const one of all.keys())
        if (one === id || allNeeds(all, one).has(id)) delete ticks[one];
    this.#kept = { ...this.#kept, [this.#target]: { ...last, ticks } };
  }

  /** They were saved. */
  #untick(target: string): void {
    const last = this.#kept[target];
    if (last) this.#kept = { ...this.#kept, [target]: { ...last, ticks: {} } };
  }

  // ---- the card's line ----

  get line(): CardLine {
    const card = {
      id: 'update',
      tone: 'plain',
      off: false,
      next: false,
    } as const;
    const { page, row, world, presence, doing } = this.#tab;
    if (!page || !row || !world)
      return { ...card, line: this.#tab.noWorld, off: true };
    if (doing === 'update') return { ...card, line: 'Updating…' };
    if (doing === 'undo') return { ...card, line: 'Undoing…' };
    // Not off, nor are those below that say what to do first: the card says how.
    if (this.tooOld) return { ...card, line: OLD_MODULE };
    if (presence !== 'known')
      return {
        ...card,
        line:
          presence === 'reading'
            ? 'Reading what the world has…'
            : "Couldn't read what's there",
        off: true,
      };
    if (this.inModule) return { ...card, line: 'Send it to the world first' };
    if (!this.#question) return { ...card, line: 'Send it first', off: true };
    if (this.isGone) return { ...card, line: `Not in ${world.world} any more` };
    if (this.needsPreparing)
      return {
        ...card,
        line:
          page.prepared(row) === 'look'
            ? 'Look over the new text first'
            : 'Prepare the new text first',
      };
    if (this.problem)
      return {
        ...card,
        line: `Couldn't compare it with ${world.world}`,
        tone: 'warning',
      };
    if (this.isCurrent) return { ...card, ...this.#counts(this.comparison!) };
    if (!this.#leftToCard || this.checking)
      return { ...card, line: 'Checking…' };
    // Nothing is compared until the card is opened, but the log knows this much.
    if (page.inWorld(row).lost)
      return {
        ...card,
        line: 'Missing in Foundry. Open to get it back',
        tone: 'warning',
        next: true,
      };
    if (this.#tab.stand === 'there') {
      if (this.isBehind)
        return {
          ...card,
          line: 'Changed since sent. Open to compare',
          next: true,
        };
      if (page.inWorld(row).is === 'links')
        return {
          ...card,
          line: 'Has links to add. Open to compare',
          next: true,
        };
    }
    return { ...card, line: `Open to compare with ${world.world}` };
  }

  #counts({
    differences,
    lost,
  }: EntryComparison): globalThis.Pick<CardLine, 'line' | 'tone' | 'next'> {
    const { toSave: saving, toFile, keep } = this;
    const rest = differences.filter((d) => !keep[d.id]);
    const under = (s: Section) => rest.filter((d) => sectionOf(d) === s).length;
    const toPick = under('pick') + under('both');
    const toSend = under('file');
    // Listed, but not asked for again.
    const left = rest.filter((d) => sectionOf(d) === 'left');
    const isFeatures = left.every((d) => d.what === 'New feature');
    const leftOut = some(
      left.length,
      `new ${isFeatures ? 'feature' : 'document'} left out`,
      `new ${isFeatures ? 'features' : 'documents'} left out`,
    );
    // Edits made in Foundry are the creator's: they don't make it out of date.
    if (!lost.length && !toPick && !toSend && !saving && !toFile)
      return {
        line: ['Up to date', ...leftOut].join(', '),
        tone: 'good',
        next: false,
      };
    return {
      line: [
        ...some(lost.length, 'document lost', 'documents lost'),
        ...some(toSend, 'change to send', 'changes to send'),
        ...some(toFile, 'edit for this file', 'edits for this file'),
        ...some(saving, 'edit to save', 'edits to save'),
        ...some(under('foundry'), 'edit kept', 'edits kept'),
        ...some(toPick, 'to pick', 'to pick'),
        ...leftOut,
      ].join(', '),
      tone: lost.length ? 'warning' : 'plain',
      next: true,
    };
  }

  // ---- updating ----

  /** What a saved edit and the file have now, in words; not there when nothing says. */
  wordsOf(edit: SavedEdit): { saved?: string | null; file?: string | null } {
    return this.comparison ? wordsOfEdit(this.comparison, edit) : {};
  }

  /** How many of the file's versions are picked. */
  get toWrite(): number {
    return Object.values(this.picks).filter((p) => p === 'file').length;
  }

  /** How many differences have no side yet. */
  get unpicked(): number {
    const { differences = [] } = this.comparison ?? {};
    return differences.length - Object.keys(this.picks).length;
  }

  /** There is something an update would do, if only save edits, or note which of Foundry's versions stay. */
  get hasWork(): boolean {
    const { differences = [] } = this.comparison ?? {};
    return (
      !!this.toWrite ||
      !!this.#toSave.length ||
      differences.some((d) => ['pick', 'both', 'file'].includes(sectionOf(d)))
    );
  }

  get canUpdate(): boolean {
    return (
      this.isCurrent &&
      this.hasWork &&
      !this.unpicked &&
      !this.needsPreparing &&
      !this.#tab.blocked
    );
  }

  /** Write the ticked ones into the file or save them in the app, then write the picked differences. When Foundry or the file changed since the list was made, nothing is written and the list is made again. */
  async update(): Promise<void> {
    const { comparison: shown, picks, toWrite } = this;
    if (!shown || !this.canUpdate) return;
    const ticked = this.#kinds(shown);
    const isTicked = ticked.file.length + ticked.app.length > 0;
    await this.#write('update', 'Updating', async (row, world) => {
      const target = targetOf(row, world);
      let did = NONE;
      const again = async (changed: EntryComparison) => {
        const next = await this.#withOffers(changed);
        return () => {
          this.#keep(target, this.#idOf(row, world), next, {
            moved: next.foundry === shown.foundry ? 'file' : 'foundry',
            did,
          });
        };
      };
      let done: AppDone | undefined;
      if (isTicked) {
        const now = await compareEntry(this.#entry(row, world));
        const listed = new Set(allOf(now).map((d) => d.id));
        if (
          !isAsShown(shown, now) ||
          ![...ticked.file, ...ticked.app].every((id) => listed.has(id))
        )
          return again(now);
        const kept = await this.#keepTicked(now, ticked, (d) => (did = d));
        // Nothing went to Foundry yet, and the rest can be tried again.
        if ('error' in kept) {
          if (did !== NONE) this.#untick(target);
          return { ...kept, ...did };
        }
        ({ done } = kept);
      }
      try {
        const got = await updateEntry(shown, picks, undefined, { did: done });
        if ('changed' in got) return again(got.changed);
        return { outcome: got.outcome, picked: toWrite, ...did };
      } catch (e) {
        if (isTicked) this.#untick(target);
        return { error: errorText(e), ...did };
      }
    });
  }

  /**
   * Keep the ticked ones of a comparison, the file's first, and what undoes that.
   * `tell`: what was done so far. `error`: why it stopped; when the file wasn't
   * written, nothing changed.
   */
  async #keepTicked(
    c: EntryComparison,
    ticked: { file: string[]; app: string[] },
    tell: (did: Did) => void,
  ): Promise<{ done: AppDone } | { error: string }> {
    const page = this.#tab.page!;
    const all = allOf(c);
    const byId = (id: string) => all.find((d) => d.id === id) as Difference;
    let file: FileDone | undefined;
    // With the file's own value, once that is Foundry's, an edit only takes earlier ones out.
    const asFile = editsFrom(c, ticked.file.map(byId)).map((e) => ({
      ...e,
      changes: e.changes.map((ch) => ({ ...ch, was: ch.now })),
    }));
    const toSave = editsFrom(
      c,
      all.filter((d) => ticked.app.includes(d.id)),
    );
    // Its time is no earlier than that of what it saves.
    const undo = await appUndo(c);
    if (ticked.file.length) {
      const offers = await fitInFile(c, new Set(ticked.file));
      if (!offers)
        return {
          error:
            "The ticked values can't go into this file together, so nothing was changed. Untick one of them and try again.",
        };
      const { prop, name, source } = c.entry!;
      file = {
        record: { prop, name, source },
        doc: c.entry!.doc,
        values: offers.map(({ ids: [id], sets }) => {
          const { what, foundry, file: own } = byId(id);
          return { what, foundry, file: own, sets };
        }),
      };
      await undo.keep({ file });
      const got = await this.#tab.changeFile(
        file.record,
        file.values.flatMap((v) => v.sets),
      );
      if ('no' in got) {
        // It may have the values, and then Undo is what puts them back. Not promised: it may be cut short too.
        if (got.unsure)
          return {
            error: `Nothing was changed in Foundry, and the app can't tell whether this file was changed. ${got.no} Look at the file before you go on.`,
          };
        // Left, it would undo nothing.
        await undo.drop().catch(() => undefined);
        return {
          error: `The file couldn't be changed, so nothing was changed in Foundry either. ${got.no}`,
        };
      }
      tell({ ...NONE, inFile: file.values });
      if (got.problem)
        return { error: `Nothing was changed in Foundry yet. ${got.problem}` };
    }
    const inFile = file?.values ?? [];
    const add = [...(page.edits.length ? asFile : []), ...toSave];
    if (!add.length) return { done: { at: undo.at, file } };
    // The app's file of them: another window can have changed it since this page read it.
    let before: SavedEdit[];
    try {
      before = await page.changeEdits({ add });
    } catch (e) {
      return {
        error: `Couldn't save the edits in the app, so nothing was changed in Foundry. ${errorText(e)}`,
      };
    }
    // They were saved, also when they can't be read back.
    const after = page.loadError ? changedEdits(before, { add }) : page.edits;
    const edits = editsDone(add, before, after);
    const got = savedOf(add, before, after);
    tell({ ...got, saved: got.saved.length, inFile });
    const did = { ...(file && { file }), ...(edits && { edits }) };
    try {
      if (edits) await undo.keep(did);
    } catch (e) {
      return { error: `Nothing was changed in Foundry yet. ${errorText(e)}` };
    }
    return { done: { at: undo.at, ...did } };
  }

  /**
   * `act`, then hold the book for `fn`. It gives what is to be told of it, or,
   * when nothing was done, what to do instead once the book is free.
   */
  #write(
    did: 'update' | 'undo',
    step: string,
    fn: (
      row: SendRow,
      world: BridgeClientInfo,
    ) => Promise<Partial<Written> | (() => void)>,
  ): Promise<void> {
    const tab = this.#tab;
    const to = tab.world;
    this.#asked = '';
    if (!to || tab.page!.sending !== null || this.#pressed)
      return Promise.resolve();
    // Before it's saved and read again, which can take a while.
    this.#pressed = this.#target;
    const work = tab.act(async () => {
      const page = tab.page!;
      const row = tab.row!;
      if (tab.world?.clientId !== to.clientId) return;
      // Saving can have changed its text: the card says it's to be prepared.
      if (did === 'update' && this.needsPreparing) return;
      // A send can have started while this one saved.
      if (page.sending !== null) throw new Error(BUSY);
      const writes = writesOf(page);
      const target = targetOf(row, to);
      writes.start(did, { step, done: 0, total: 0 });
      let last: Partial<Written> | null = null;
      let instead: (() => void) | undefined;
      try {
        const got = await page.writing(to, row.id, () => fn(row, to));
        if (typeof got === 'function') instead = got;
        else last = got;
      } catch (e) {
        last = { error: errorText(e) };
      }
      // The list it was pressed on is done with; after a failure its picks are still of use.
      if (last && !last.error) this.#forget(target);
      writes.end(
        target,
        last && {
          did,
          target,
          world: to.world,
          ...versionIn(page, row),
          seen: false,
          outcome: null,
          error: '',
          saved: 0,
          ...last,
        },
      );
      instead?.();
    }) as Promise<void>;
    return work.finally(() => (this.#pressed = ''));
  }

  /** What the last update or undo of this entry in this world came to; null for none. */
  get result(): Written | null {
    const last = this.#tab.lastWritten;
    return last && last.did !== 'send' ? last : null;
  }

  // ---- undoing ----

  /** What `readUndo` would read: when it's another, call that. '' for nothing. */
  get toUndo(): string {
    const { page, world } = this.#tab;
    return world && !this.tooOld && this.#target
      ? `${this.#target}\n${page!.written}`
      : '';
  }

  async #undoFor(row: SendRow, world: BridgeClientInfo): Promise<UndoRead> {
    try {
      return { step: await undoOf(this.#entry(row, world)), problem: '' };
    } catch (e) {
      return { step: null, problem: errorText(e) };
    }
  }

  /** Read whether the last update can be undone. */
  async readUndo(): Promise<void> {
    const { row, world, page } = this.#tab;
    if (!this.toUndo) return;
    const { written } = page!;
    const undo = await this.#undoFor(row!, world!);
    // Something was written meanwhile: that is read by itself.
    if (written === page!.written)
      this.#undos = { ...this.#undos, [targetOf(row!, world!)]: undo };
  }

  /** The time of the update Undo would undo; '' for none. */
  get undoable(): string {
    return this.#undos[this.#target]?.step?.at ?? '';
  }

  /** What Undo puts back first is what a send took out since the last update. */
  get undoesSend(): boolean {
    return !!this.#undos[this.#target]?.step?.bySend;
  }

  /** What Undo takes back in the app: how many of the edits that update saved go, how many earlier ones are back as they were, and how many of its stay, as their document was sent or updated since. */
  get takesBack(): TakenBack {
    const { edits } = this.#undos[this.#target]?.step ?? {};
    return takenBack(this.#tab.page!.edits, edits);
  }

  /** What Undo does to what that update wrote into the file; nothing is promised while the file may be cut short. */
  get putsBack(): PutBack {
    const { file, fileStays } = this.#undos[this.#target]?.step ?? {};
    return putBackIn(
      this.#tab.page!.brew,
      this.#tab.isFileWhole ? file : undefined,
      fileStays,
    );
  }

  /** Foundry isn't as the update left it: the creator is asked first. */
  get asksUndo(): boolean {
    return !!this.#asked && this.#asked === this.#tab.asking;
  }

  /** The question was answered with no, or left. */
  dropQuestion(): void {
    this.#asked = '';
  }

  /** Put back what the last update replaced. `evenIfChanged`: the creator said yes to `asksUndo`. */
  async undo({
    evenIfChanged = false,
  }: { evenIfChanged?: boolean } = {}): Promise<void> {
    const { undoable, undoesSend: bySend } = this;
    const { asking } = this.#tab;
    if (!undoable) return;
    const step = bySend
      ? 'Putting back what a send took out'
      : 'Undoing the last update';
    await this.#write('undo', step, async (row, world) => {
      const page = this.#tab.page!;
      let took: TakenBack | undefined;
      const takeBack = async (undo: EditsUndo) => {
        took = takenBack(await page.changeEdits({ undo }), undo);
      };
      let told: globalThis.Pick<
        Written,
        'inFile' | 'fileStay' | 'fileLost' | 'fileSent' | 'fileLeft'
      > = {};
      /** The fields that go back. When they are already, as it's tried again, what was prepared may still have to move along. */
      const setsOf = (
        { values }: FileDone,
        { back, stay, lost }: PutBack,
      ): FieldSet[] => {
        const its = back.length
          ? back
          : values.filter((v) => !stay.includes(v) && !lost.includes(v));
        return turned(its.flatMap((v) => v.sets));
      };
      const inFile: FilePutter = {
        check: async (file, stays) => {
          const does = putBackIn(page.brew, file, stays);
          if (!stays) {
            const sets = setsOf(file, does);
            const no =
              sets.length && (await this.#tab.whyNotChange(file.record, sets));
            if (no)
              throw new Error(
                `The file couldn't be changed, so nothing was undone. ${no}`,
              );
          }
          told = {
            fileSent: does.sent,
            fileStay: does.stay,
            fileLost: does.lost,
            fileLeft: does.back,
          };
        },
        putBack: async (file) => {
          const does = putBackIn(page.brew, file);
          const sets = setsOf(file, does);
          const got = sets.length
            ? await this.#tab.changeFile(file.record, sets)
            : { problem: '' };
          if ('no' in got) {
            if (got.unsure) told = { ...told, fileLeft: [] };
            throw new Error(
              got.unsure
                ? `All but the file is as it was before, and the app can't tell whether that was changed back. ${got.no} Once the file is whole and saved, Undo can be tried again.`
                : `All but the file is as it was before, and the file couldn't be changed. ${got.no} Undo can be tried again.`,
            );
          }
          told = {
            fileStay: does.stay,
            fileLost: does.lost,
            inFile: does.back,
          };
          if (got.problem)
            throw new Error(
              `All of it is as it was before, but Undo has to be tried again. ${got.problem}`,
            );
        },
      };
      let got: Awaited<ReturnType<typeof undoUpdate>>;
      try {
        got = await undoUpdate(this.#entry(row, world), {
          evenIfChanged,
          takeBack,
          inFile,
        });
      } catch (e) {
        return {
          error: errorText(e),
          bySend,
          ...told,
          ...took,
        };
      }
      if (got === 'changed') return () => void (this.#asked = asking);
      return {
        undid: undoable,
        bySend,
        ...told,
        ...took,
        ...(got !== 'done' && got),
      };
    });
  }
}
