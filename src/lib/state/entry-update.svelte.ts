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
 * PICKS
 *   Only what the creator picked is kept; the rest is as the comparison picks
 *   it. In a new list a pick holds while the difference has the same id and
 *   the same two values. None changes from a press on Update until the answer
 *   (`isLocked`), so what is shown is what is written.
 *
 * WRITING
 *   Update and Undo go through the tab's `act`, so on the saved file, and hold
 *   the book as a send does (`page.writing`). What they came to is in `Writes`.
 *   When the list had changed underneath, nothing was written, and the new one
 *   takes its place (`moved`).
 */
import type { Difference, Pick } from '#lib/engine/foundry/doc-merge.ts';
import { inModule, type Present } from '#lib/engine/foundry/send-log.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
} from '#lib/engine/foundry/types.ts';
import {
  compareEntry,
  type EntryComparison,
  type EntryTarget,
} from '#lib/foundry-compare.ts';
import { undoOf, undoUpdate } from '#lib/foundry-undo.ts';
import { updateEntry } from '#lib/foundry-update.ts';
import type { CardLine, FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
import {
  BUSY,
  OLD_MODULE,
  REST_MS,
  targetOf,
  TODO,
  writesOf,
  type WorldQueue,
  type Written,
} from '#lib/state/foundry-work.svelte.ts';
import { worldKey } from '#lib/state/world-pick.svelte.ts';
import { errorText, formatNumber, plural } from '#lib/util.ts';

/** Where the card lists a difference: 'pick' is one nobody can pick for you, 'left' something new that was left out before. */
export type Section = 'pick' | 'both' | 'file' | 'left' | 'foundry';

export function sectionOf(d: Difference): Section {
  if (!d.pick || d.under === 'unknown') return 'pick';
  // One the file dropped is kept in Foundry too until someone picks, but that's there.
  const isLeft =
    d.under === 'file' && d.pick === 'foundry' && d.foundry === null;
  return isLeft ? 'left' : d.under;
}

interface Question {
  row: SendRow;
  world: BridgeClientInfo;
  /** The entry and world, which its answer is kept by. */
  target: string;
  /** Another one when an earlier answer may not hold any more. */
  id: string;
}

/** What the last comparison of an entry with a world came to. */
interface Kept {
  /** `Question.id` it was asked by. */
  id: string;
  /** From an earlier one when this one failed; null for none. */
  comparison: EntryComparison | null;
  /** What the creator picked, by the difference's id. */
  picks: Record<string, Pick>;
  /** Why it failed; '' when it didn't. */
  problem: string;
  /** What had changed since the list an update was pressed on, so nothing was written. */
  moved: '' | 'foundry' | 'file';
  /** When it was made, in milliseconds. */
  at: number;
  /** `page.present` when it was asked. */
  present: Present | null;
}

const same = (a: Difference, b: Difference): boolean =>
  a.id === b.id && a.foundry === b.foundry && a.file === b.file;

/** The document's id, of a `docKey`. */
const idIn = (key: string): string => key.slice(key.indexOf('|') + 1);

/** `n` of something, or nothing for none. */
const some = (n: number, one: string, many: string): string[] =>
  n ? [`${formatNumber(n)} ${plural(n, one, many)}`] : [];

export class EntryUpdate {
  readonly #tab: FoundryTab;
  readonly #queue: WorldQueue;
  /** By `Question.target`. */
  #kept = $state.raw<Record<string, Kept>>({});
  /** What Undo has, by `targetOf`: the time of the last update, '' for none, and why that can't be read. */
  #undos = $state.raw<Record<string, { at: string; problem: string }>>({});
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

  /** It has some beside what was prepared: comparing now would list activities that Prepare brings back. */
  get #isHalfPrepared(): boolean {
    const { page, row } = this.#tab;
    return this.#hasTodo && page!.hasPrepared(row!);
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
   * An update would undo something it was sent with, as its text isn't prepared.
   * What was prepared is dropped when no answer passes, so then the send log says
   * whether there was any, and the comparison whether the update would touch it.
   * The exporter makes activities by itself too, and they pair with prepared
   * ones, so any change counts. A line from before the log noted it can't say:
   * there only what the file has none of does, or one sent as text would be held
   * by each change to its save.
   */
  get needsPreparing(): boolean {
    if (this.#isHalfPrepared) return true;
    if (!this.#hasTodo || this.wentAsText) return false;
    const isKnown = this.#sentPrepared === true;
    return !!this.#current?.comparison?.differences.some(
      ({ file, under, part, paths }) => {
        if (under !== 'file' && under !== 'both') return false;
        const isPressed = ['activities', 'effects'].includes(
          part.at(-1)?.kind ?? '',
        );
        if (!isKnown) return isPressed && file === null;
        return isPressed || paths.some((p) => /^system\.uses\b/.test(p));
      },
    );
  }

  /** The file has another version than the last send took, by the log alone. */
  get isBehind(): boolean {
    const { page, row } = this.#tab;
    if (!page || !row) return false;
    const { is } = page.inWorld(row);
    // Some of it being removed is said before this.
    return (
      is === 'changed' ||
      (is === 'removed' && page.lineOf(row)?.hash !== page.versionOf(row))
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
      world: { key: worldKey(world), name: world.world },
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
    ].join('\n');
  }

  /** null when there is nothing to compare: no world, an older bridge, or an entry its own compendia haven't got. */
  get #question(): Question | null {
    const { page, row, world, presence } = this.#tab;
    if (!page || !row || !world || this.tooOld || this.inModule) return null;
    // Also one that's gone from Foundry: an update may have lost it.
    if (presence !== 'known' || page.inWorld(row).is === 'not-sent')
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
    if (this.#isHalfPrepared && !sendCompares) return '';
    return this.#isOutdated ? `${q.id}\nagain` : q.id;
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

  /** `compare`, unless the answer is there. */
  async compareOnce(): Promise<void> {
    if (!this.#current || this.#current.problem) await this.compare();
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
    let comparison: EntryComparison | null = null;
    let problem = '';
    try {
      comparison = await compareEntry(this.#entry(q.row, q.world));
    } catch (e) {
      problem = errorText(e);
    }
    // A failure counts after the entry was left too: the answer it was to replace may not hold.
    const failedAgain = !!problem && this.#kept[q.target]?.id === q.id;
    if (q.id === this.#question?.id || failedAgain)
      this.#keep(q.target, q.id, comparison, { problem, present });
  }

  #keep(
    target: string,
    id: string,
    comparison: EntryComparison | null,
    {
      problem = '',
      moved = '',
      present = this.#tab.page!.present,
    }: Partial<globalThis.Pick<Kept, 'problem' | 'moved' | 'present'>>,
  ): void {
    const before = this.#kept[target];
    const was = before?.comparison?.differences ?? [];
    const still = (d: Difference) => was.some((w) => same(w, d));
    const picks = comparison
      ? Object.fromEntries(
          comparison.differences.flatMap((d) => {
            const pick = before?.picks[d.id];
            return pick && still(d) ? [[d.id, pick]] : [];
          }),
        )
      : (before?.picks ?? {});
    this.#kept = {
      ...this.#kept,
      [target]: {
        id,
        comparison: comparison ?? before?.comparison ?? null,
        picks,
        problem,
        moved,
        at: Date.now(),
        present,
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
    const { page, row } = this.#tab;
    const last = this.#last;
    const present = page?.present;
    if (!last || !present || present === last.present) return false;
    if (last.problem) return true;
    if (!last.comparison) return false;
    const { docs, lost } = last.comparison;
    const had = new Map([
      ...Object.entries(docs).map(
        ([key, d]) => [idIn(key), !!d.foundry] as const,
      ),
      ...lost.map((l) => [idIn(l.key), false] as const),
    ]);
    return (page.lineOf(row!)?.docs ?? []).some((uuid) => {
      const was = had.get(uuid.slice(uuid.lastIndexOf('.') + 1));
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

  /** Foundry has nothing of it any more, and no update lost it: a send puts it back. */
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
    const under = (s: Section) =>
      differences.filter((d) => sectionOf(d) === s).length;
    const toPick = under('pick') + under('both');
    const toSend = under('file');
    // Listed, but not asked for again.
    const left = differences.filter((d) => sectionOf(d) === 'left');
    const isFeatures = left.every((d) => d.what === 'New feature');
    const leftOut = some(
      left.length,
      `new ${isFeatures ? 'feature' : 'document'} left out`,
      `new ${isFeatures ? 'features' : 'documents'} left out`,
    );
    // Edits made in Foundry are the creator's: they don't make it out of date.
    if (!lost.length && !toPick && !toSend)
      return {
        line: ['Up to date', ...leftOut].join(', '),
        tone: 'good',
        next: false,
      };
    return {
      line: [
        ...some(lost.length, 'document lost', 'documents lost'),
        ...some(toSend, 'change to send', 'changes to send'),
        ...some(under('foundry'), 'edit kept', 'edits kept'),
        ...some(toPick, 'to pick', 'to pick'),
        ...leftOut,
      ].join(', '),
      tone: lost.length ? 'warning' : 'plain',
      next: true,
    };
  }

  // ---- updating ----

  /** How many of the file's versions are picked. */
  get toWrite(): number {
    return Object.values(this.picks).filter((p) => p === 'file').length;
  }

  /** How many differences have no side yet. */
  get unpicked(): number {
    const { differences = [] } = this.comparison ?? {};
    return differences.length - Object.keys(this.picks).length;
  }

  /** There is something an update would do, if only note which of Foundry's versions stay. */
  get hasWork(): boolean {
    const { differences = [] } = this.comparison ?? {};
    return (
      !!this.toWrite ||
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

  /** Write the picked differences. When Foundry or the file changed since the list was made, nothing is written and the list is made again. */
  async update(): Promise<void> {
    const { comparison, picks, toWrite } = this;
    if (!comparison || !this.canUpdate) return;
    await this.#write('update', 'Updating', async (row, world) => {
      const got = await updateEntry(comparison, picks);
      if ('outcome' in got) return { outcome: got.outcome, picked: toWrite };
      const { changed } = got;
      return () =>
        this.#keep(targetOf(row, world), this.#idOf(row, world), changed, {
          moved: changed.foundry === comparison.foundry ? 'file' : 'foundry',
        });
    });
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
      const version = page.versionOf(row);
      writes.end(
        target,
        last && {
          did,
          target,
          world: to.world,
          version,
          seen: false,
          outcome: null,
          error: '',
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

  /** Read whether the last update can be undone. */
  async readUndo(): Promise<void> {
    const { row, world } = this.#tab;
    const { toUndo } = this;
    if (!toUndo) return;
    const target = targetOf(row!, world!);
    const undo = { at: '', problem: '' };
    try {
      undo.at = (await undoOf(this.#entry(row!, world!)))?.at ?? '';
    } catch (e) {
      undo.problem = errorText(e);
    }
    // Something was written meanwhile: that is read by itself.
    if (toUndo.endsWith(`\n${this.#tab.page!.written}`))
      this.#undos = { ...this.#undos, [target]: undo };
  }

  /** The time of the update Undo would undo; '' for none. */
  get undoable(): string {
    return this.#undos[this.#target]?.at ?? '';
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
    const { undoable } = this;
    const { asking } = this.#tab;
    if (!undoable) return;
    await this.#write('undo', 'Undoing the last update', async (row, world) => {
      const got = await undoUpdate(this.#entry(row, world), { evenIfChanged });
      if (got === 'changed') return () => void (this.#asked = asking);
      return { undid: undoable, ...(got !== 'done' && { kept: got.kept }) };
    });
  }
}
