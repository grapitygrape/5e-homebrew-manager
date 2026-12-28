/**
 * lib/state/foundry-tab.svelte.ts: the Homebrew Builder's Foundry tab. Which
 * entry it is about, where that one stands (a line for each card), and how a
 * card acts on it.
 *
 * WHICH ENTRY
 *   The one that holds the object under the cursor, as Send to Foundry lists
 *   entries: a feature stands for its class. An open Prepare, Send, View or
 *   Update card keeps the entry it was opened on until Back; the list and
 *   Image follow the cursor. The entry is held by its row's id, as the page
 *   makes new rows each time it reads the file.
 *
 * THE SAVED FILE
 *   Everything here but Image's line is about the file as saved: the page
 *   (send-page.svelte.ts, the same one as the Send to Foundry page's) reads it
 *   from disk. `read` is called with the number of each save, and reads again
 *   once the page has nothing else to do. `act` saves unsaved edits and reads
 *   them before it does anything, or says why it can't.
 *
 * REUSE NOTES
 *   - Getters, not $derived: a card asks for them a few times a draw, and the
 *     page's own values are already derived.
 *   - Nothing here ticks an entry or moves the page's step; the page's first
 *     `open` picks a step, whichever view calls it.
 */
import { iconSlots } from '#lib/engine/foundry/icon-edit.ts';
import { inWorldText, sentOn } from '#lib/engine/foundry/send-log.ts';
import {
  rowAt,
  type SendGroup,
  type SendRow,
} from '#lib/engine/foundry/send-rows.ts';
import { foundry } from '#lib/state/foundry.svelte.ts';
import type {
  Prepared,
  RowPart,
  SendPage,
} from '#lib/state/send-page.svelte.ts';
import { errorText, formatNumber, plural, type Obj } from '#lib/util.ts';

export type FoundryCard = 'image' | 'prepare' | 'send' | 'view' | 'update';

export interface CardLine {
  id: FoundryCard;
  /** Where things stand. */
  line: string;
  tone: 'plain' | 'good' | 'warning';
  /** It can't be opened now; the line says why. */
  off: boolean;
  /** The next thing to do. */
  next: boolean;
}

/** The object under the cursor, as the editor has it. */
export interface UnderCursor {
  prop: string;
  entity: Obj;
  /** The file has unsaved edits. */
  dirty: boolean;
}

const KIND: Readonly<Record<SendGroup, string>> = {
  item: 'Item',
  spell: 'Spell',
  creature: 'Creature',
  feature: 'Class',
  species: 'Species',
  background: 'Background',
  feat: 'Feat',
  table: 'Table',
  rule: 'Rule',
  deck: 'Deck',
  book: 'Book',
};
const KIND_OF_PROP: Readonly<Record<string, string>> = {
  subclass: 'Subclass',
  optionalfeature: 'Optional feature',
  adventure: 'Adventure',
};

/** What the parts of an entry are called, one and several, by its prop. */
const PARTS: Readonly<Record<string, [string, string]>> = {
  class: ['feature', 'features'],
  subclass: ['feature', 'features'],
  background: ['feature', 'features'],
  race: ['trait', 'traits'],
  monster: ['trait or action', 'traits and actions'],
};

/** A part that is the entry itself: a creature's own record beside its traits. */
const isWhole = (row: SendRow, part: RowPart): boolean =>
  part.id.startsWith(`${row.prop.toLowerCase()}|`);

const BUSY =
  "Send to Foundry is working on this book. Try again when it's done.";
/** Stands that leave Prepare something to do. */
const TODO: ReadonlySet<Prepared> = new Set(['look', 'changed', 'new']);

export class FoundryTab {
  /** Send to Foundry for this file; null for one that isn't in the homebrew folder. */
  readonly page: SendPage | null;
  readonly #saveFirst: () => Promise<string>;

  /** Why the last action stopped; '' when it didn't. */
  problem = $state('');
  #open = $state<FoundryCard | null>(null);
  /** The row the open card keeps; '' when it follows the cursor. */
  #held = $state('');
  #at = $state.raw<UnderCursor | null>(null);
  /** The last save there was, and the one the page has read; -1 before the first read. */
  #saved = $state(0);
  #read = $state(-1);
  #reading: Promise<void> | null = null;
  /** `act` is saving, and reads the file itself after. */
  #saving = false;
  #acting = false;

  /** `saveFirst`: saves unsaved edits; '' when saved, else why not. */
  constructor(deps: {
    page: SendPage | null;
    saveFirst: () => Promise<string>;
  }) {
    this.page = deps.page;
    this.#saveFirst = deps.saveFirst;
  }

  // ---- which entry ----

  /** The object under the cursor now. */
  follow(at: UnderCursor | null): void {
    this.#at = at;
  }

  /** The open card; none once the entry it keeps is gone from the file. */
  get open(): FoundryCard | null {
    return this.#held && !this.#heldRow ? null : this.#open;
  }

  set open(card: FoundryCard | null) {
    this.#held = card && card !== 'image' ? (this.row?.id ?? '') : '';
    this.#open = card;
    this.problem = '';
  }

  get #heldRow(): SendRow | undefined {
    return this.#held
      ? this.page?.rows.find((r) => r.id === this.#held)
      : undefined;
  }

  get row(): SendRow | undefined {
    if (!this.page) return undefined;
    return (
      this.#heldRow ??
      (this.#at
        ? rowAt(this.page.rows, this.#at.prop, this.#at.entity)
        : undefined)
    );
  }

  get heading(): { name: string; about: string } {
    const { row } = this;
    if (!row) return { name: '', about: '' };
    // The conditions of a book, say: one document for all of them.
    if (row.id.startsWith('rule:'))
      return { name: row.name, about: 'One journal' };
    const kind = KIND_OF_PROP[row.prop] ?? KIND[row.group];
    const names = PARTS[row.prop];
    const parts = names
      ? this.#parts(row).filter((p) => !isWhole(row, p)).length
      : 0;
    return {
      name: row.name,
      about: parts
        ? `${kind}, with its ${formatNumber(parts)} ${plural(parts, ...names)}`
        : kind,
    };
  }

  /** Why there are no cards, or only Image; '' when there are. */
  get nothing(): string {
    const { page } = this;
    if (!page) return 'Save it to your homebrew folder first.';
    if (this.row) return '';
    if (!this.#at) return 'Put the cursor in an entry.';
    if (this.#at.dirty) return 'Save the file to see this entry here.';
    // Saved, but the page hasn't come to it.
    if (page.phase === 'reading-file') return 'Reading the file…';
    if (this.#saved !== this.#read)
      return 'A new entry shows here once Send to Foundry is done with this book.';
    return "This doesn't go to Foundry.";
  }

  // ---- the cards ----

  get cards(): CardLine[] {
    const { page, row } = this;
    if (!page) return [this.#image()];
    if (!row) return [];
    const parts = this.#parts(row);
    const ready = !TODO.has(page.prepared(row));
    return [
      this.#image(),
      this.#prepare(row, parts, !ready),
      this.#send(page, row, ready),
    ];
  }

  #parts(row: SendRow): RowPart[] {
    return this.page?.partsOf(row) ?? [];
  }

  /** The cursor's object, not the saved one: that is what Image writes to. */
  #image(): CardLine {
    const path = this.#at ? iconSlots(this.#at.entity)[0].value : '';
    return {
      id: 'image',
      line: path.slice(path.lastIndexOf('/') + 1) || 'None picked',
      tone: 'plain',
      off: false,
      next: false,
    };
  }

  #prepare(row: SendRow, parts: RowPart[], next: boolean): CardLine {
    const card = { id: 'prepare', tone: 'plain', off: false, next } as const;
    if (!parts.length)
      return { ...card, line: 'Nothing to prepare', off: true, next: false };
    const many =
      PARTS[row.prop] && !parts.some((p) => isWhole(row, p))
        ? PARTS[row.prop][1]
        : 'parts';
    const at = (stand: Prepared) =>
      parts.filter((p) => p.stand === stand).length;
    /** "1 of 4 features needs a look", or `alone` for an entry that is one part. */
    const some = (n: number, one: string, several: string, alone: string) =>
      parts.length === 1
        ? alone
        : `${formatNumber(n)} of ${formatNumber(parts.length)} ${many} ${n === 1 ? one : several}`;
    const look = at('look');
    if (look)
      return {
        ...card,
        line: some(look, 'needs a look', 'need a look', 'Needs a look'),
        tone: 'warning',
      };
    const changed = at('changed');
    if (changed)
      return {
        ...card,
        line: some(
          changed,
          'changed since',
          'changed since',
          'Its text changed since',
        ),
        tone: 'warning',
      };
    const fresh = at('new');
    if (fresh === parts.length)
      return { ...card, line: 'Builds its activities, uses and effects' };
    if (fresh)
      return {
        ...card,
        line: some(fresh, "isn't prepared yet", "aren't prepared yet", ''),
      };
    if (at('text-only') === parts.length) return { ...card, line: 'Text only' };
    return { ...card, line: 'Ready', tone: 'good' };
  }

  #send(page: SendPage, row: SendRow, ready: boolean): CardLine {
    const card = {
      id: 'send',
      tone: 'plain',
      off: false,
      next: false,
    } as const;
    if (!page.worldOpen)
      return {
        ...card,
        line: foundry.status.clients.length
          ? 'Choose a world first'
          : 'No world is open',
        off: true,
      };
    const there = page.inWorld(row);
    return {
      ...card,
      // That the file is ahead of Foundry is Prepare's and Update's to say.
      line: there.is === 'changed' ? sentOn(there.at) : inWorldText(there),
      tone:
        there.is === 'removed' || there.is === 'links' ? 'warning' : 'plain',
      next: ready && (there.is === 'not-sent' || there.is === 'removed'),
    };
  }

  // ---- the saved file ----

  /** Read the file for the save numbered `saved`, unless that's done; while the page is busy, call it again after. */
  async read(saved: number): Promise<void> {
    this.#saved = saved;
    if (!this.page || saved === this.#read || this.#saving || this.page.busy)
      return;
    this.#read = saved;
    await (this.#reading = this.page.open());
  }

  /** The tab is looked at again: a file that couldn't be read is tried once more. */
  retry(): void {
    if (this.page?.loadError) this.#read = -1;
  }

  /** Save unsaved edits, read the file again, then do `fn`, for the entry as saved. Else `problem` says why not. */
  async act<T>(fn: () => Promise<T>): Promise<T | undefined> {
    const { page } = this;
    if (!page || this.#acting) return undefined;
    this.#acting = true;
    this.problem = '';
    try {
      const why = await this.#fresh(page);
      if (!why) return await fn();
      this.problem = why;
    } catch (e) {
      this.problem = errorText(e);
    } finally {
      this.#acting = false;
    }
    return undefined;
  }

  /** Save and read again. Returns why that didn't work, or ''. */
  async #fresh(page: SendPage): Promise<string> {
    const id = this.row?.id;
    await this.#reading;
    if (page.busy) return BUSY;
    this.#saving = true;
    try {
      const why = await this.#saveFirst();
      if (why) return why;
      // A run started meanwhile: `open` would read nothing.
      if (page.busy) return BUSY;
      this.#read = this.#saved;
      this.#reading = page.open();
    } finally {
      this.#saving = false;
      // A save this missed is read now.
      void this.read(this.#saved);
    }
    await this.#reading;
    if (page.loadError) return `Couldn't read the file: ${page.loadError}`;
    return id !== undefined && this.row?.id === id
      ? ''
      : "This entry isn't in the saved file any more.";
  }
}
