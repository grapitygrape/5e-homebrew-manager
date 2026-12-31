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
 *   once the page has nothing else to do. `act` saves unsaved edits and waits
 *   for every read before it does anything, or `problem` says why it can't.
 *   Reading builds the whole book. Where that would hold the editor up at each
 *   save (`page.slowToBuild`), a save is read only once something needs it: a
 *   card is opened or open, `act`, or the cursor rests in a saved entry there's
 *   no row for (`readSoon`), once for each such thing as it is then: what
 *   gets no row doesn't until its text is another. Until then (`unreadSave`) no card says what the file was
 *   before: Prepare and Send say to open them, as "Sent" would be of the text
 *   before, and View and Update too, but for what Update has of the log and
 *   the world alone.
 *
 * WRITING TO THE FILE
 *   Only the editor writes it (`deps.fields`), so Ctrl+Z and what's typed
 *   meanwhile are safe. `changeFile` is that for Foundry's values, from inside
 *   `act`: written and saved, what was prepared moved along with the text, and
 *   the file read again, so all here is of the new text. Nothing is offered for
 *   the file while the editor can't save it (`canChangeFile`).
 *
 * WHAT COMES NEXT
 *   Each card says whether it's something to do now (`next`); `cards` leaves
 *   that to the first of Prepare, Send and Update, and to none while something
 *   runs for the entry. So one card, or none, has the gold border. Send is
 *   next only while the world has nothing of the entry: from then on what's
 *   new goes with Update, which keeps the edits made there.
 *
 * PREPARE AND SEND
 *   Both go through `act`. The page holds a run that asks the agent, so it goes
 *   on when the card closes (`runState` says whose it is). The page also says
 *   when the book is being sent (`page.sending`). What the world has of the
 *   entry is `stand`. Only one it has nothing of is sent without a yes; one
 *   that's there, or may be, is replaced only after a question (`replacing`),
 *   which lists the edits that would be lost. When none of it is left, an
 *   update or a send may have lost it, so the open card compares before it
 *   offers Send.
 *   What a send came to is in `Writes` (foundry-work.svelte.ts).
 *
 * VIEW
 *   The entry's copies in the chosen world are kept by entry and world, for as
 *   long as this tab is. The world is asked when the pane has shown an entry for
 *   a moment (`lookSoon`), again when `toFind` is another (the entry was renamed,
 *   sent or updated, the world reloaded), and each time the card opens, as they
 *   come and go in Foundry. Meanwhile the earlier list stays, but an earlier "not
 *   there" doesn't outlive a failed look or a send. An answer to what isn't asked
 *   any more is dropped. Nothing here writes, so none of it goes through `act` or
 *   waits for a run or a send.
 *   A world is asked one thing at a time (`WorldQueue`), and then only about the
 *   entry shown by then.
 *   Resting on an entry never builds the book (`copyNeedsBuild`); its card does.
 *
 * UPDATE
 *   entry-update.svelte.ts, as `updating`. Its questions to the world wait
 *   their turn with View's.
 *
 * EDITS SAVED FROM FOUNDRY
 *   Update saves them (`keep`) for what the file has no field for, and both
 *   Update and Prepare list and remove them (`savedEdits`, `removeEdit`). So Prepare can be opened for an entry that has
 *   some, also when there's nothing to prepare. While their file can't be read
 *   nothing of the book can be prepared, sent or updated, and `nothing` says so.
 *
 * REUSE NOTES
 *   - Getters, not $derived: a card asks for them a few times a draw, and the
 *     page's own values are already derived.
 *   - Nothing here ticks an entry or moves the page's step; the page's first
 *     `open` picks a step, whichever view calls it.
 */
import { findFoundryCopies, openInFoundry } from '#lib/api/index.ts';
import type { Pick } from '#lib/engine/foundry/doc-merge.ts';
import {
  copyPlace,
  labelCopies,
  type LabelledCopy,
} from '#lib/engine/foundry/found-copies.ts';
import type { SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import {
  hasFields,
  placeOfRecord,
  turned,
  withFields,
  type FieldSet,
  type RecordRef,
} from '#lib/engine/foundry/json-edit.ts';
import { iconSlots } from '#lib/engine/foundry/icon-edit.ts';
import {
  inModule,
  inWorldText,
  isGone,
  sentOn,
  type InWorld,
} from '#lib/engine/foundry/send-log.ts';
import {
  isEditOf,
  rowAt,
  type SendGroup,
  type SendRow,
} from '#lib/engine/foundry/send-rows.ts';
import { worldLabel } from '#lib/engine/foundry/world-label.ts';
import type { FoundryInstall } from '#lib/data/config.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
  type FoundCopy,
} from '#lib/engine/foundry/types.ts';
import type { EntryComparison } from '#lib/foundry-compare.ts';
import type {
  ExportOutcome,
  ExportProgress,
  SendAsks,
} from '#lib/foundry-export.ts';
import { tooOldToSend } from '#lib/foundry-send.ts';
import { EntryUpdate } from '#lib/state/entry-update.svelte.ts';
import { foundry } from '#lib/state/foundry.svelte.ts';
import {
  backOf,
  BUSY,
  cantBack,
  lostBy,
  OLD_MODULE,
  REST_MS,
  targetOf,
  TODO,
  unreadBack,
  versionIn,
  WorldQueue,
  writesOf,
  type LostOne,
  type Went,
  type Writes,
  type Written,
} from '#lib/state/foundry-work.svelte.ts';
import type {
  Prepared,
  RowPart,
  SendPage,
} from '#lib/state/send-page.svelte.ts';
import {
  errorText,
  formatNumber,
  listNames,
  plural,
  type Obj,
} from '#lib/util.ts';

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
interface UnderCursor {
  prop: string;
  entity: Obj;
  /** The file has unsaved edits. */
  dirty: boolean;
}

const KIND: Readonly<Record<SendGroup, string>> = {
  item: 'Item',
  spell: 'Spell',
  creature: 'Creature',
  vehicle: 'Vehicle',
  trap: 'Trap',
  feature: 'Class',
  species: 'Species',
  background: 'Background',
  feat: 'Feat',
  charoption: 'Character option',
  facility: 'Bastion facility',
  reward: 'Reward',
  table: 'Table',
  rule: 'Rule',
  deck: 'Deck',
  book: 'Book',
};
const KIND_OF_PROP: Readonly<Record<string, string>> = {
  subclass: 'Subclass',
  optionalfeature: 'Optional feature',
  vehicleUpgrade: 'Vehicle upgrade',
  boon: 'Cult boon',
  hazard: 'Hazard',
  object: 'Object',
  adventure: 'Adventure',
  action: 'Journal',
  cult: 'Journal',
  deity: 'Journal',
  language: 'Journal',
  itemGroup: 'Journal',
};

/** What the parts of an entry are called, one and several, by its prop. */
const PARTS: Readonly<Record<string, [string, string]>> = {
  class: ['feature', 'features'],
  subclass: ['feature', 'features'],
  background: ['feature', 'features'],
  race: ['trait', 'traits'],
  subrace: ['trait', 'traits'],
  monster: ['trait or action', 'traits and actions'],
  vehicle: ['part', 'parts'],
  object: ['action', 'actions'],
};

/**
 * Whose work is going on, as an entry's card tells it: its own run or send,
 * another's, or only a read of the file. `noting`: the end of a comparison
 * (entry-update.svelte.ts), with nothing sent.
 */
type RunState = '' | 'preparing' | 'sending' | 'noting' | 'other' | 'reading';

const DOING: Readonly<Record<Written['did'] | 'note', string>> = {
  send: 'Sending',
  update: 'Updating',
  undo: 'Undoing the last update of',
  note: 'Checking',
};

/** Whether it's known if an entry is in the world: the log or the world says, or neither does yet, or the world can't be read. */
export type Presence = 'known' | 'reading' | 'unread';

/**
 * What the chosen world has of an entry: `new`: it never had it; `there`: it, or
 * some of it; `gone`: nothing any more, and it wasn't lost; `module`: only a
 * module there has it. `reading`: not known yet; `unknown`: it couldn't be told.
 */
export type Stand = 'reading' | 'unknown' | 'new' | 'gone' | 'module' | 'there';

/** What the world is asked for View. */
interface Question {
  row: SendRow;
  world: BridgeClientInfo;
  /** The entry and world, which its answer is kept by. */
  about: string;
  /** Another one when an earlier answer may not hold any more. */
  id: string;
}

/** What the last look for an entry came to. */
interface Looked {
  /** `Question.id` it was asked by. */
  id: string;
  /** From this look, or an earlier one when it failed; null for none. */
  copies: FoundCopy[] | null;
  /** Compendia it couldn't look in. */
  unread: string[];
  /** Why it failed; '' when it didn't. */
  problem: string;
}

/** A part that is the entry itself: a creature's own record beside its traits. A subrace has its race's too. */
const isWhole = (row: SendRow, part: RowPart): boolean =>
  part.id.startsWith(`${row.prop.toLowerCase()}|`) ||
  (row.prop === 'subrace' && part.id.startsWith('race|'));

const GONE = "This entry isn't in the saved file any more.";
/** Prepare's line while the last save isn't read. */
const UNREAD = 'Open to read the saved file';
/** The cards that can be the next step, the first to do first. */
const STEPS: readonly FoundryCard[] = ['prepare', 'send', 'update'];

/** Fields of a record to set in the open file. */
type OfFields = [
  /** Another can have been opened meanwhile. */
  file: string,
  record: RecordRef,
  sets: readonly FieldSet[],
];

/** `no`: why the file couldn't be changed. Nothing did then, unless `unsure`: it isn't known what the file has now. */
interface NotChanged {
  no: string;
  unsure?: true;
}

/** The editor, for what changes a record's fields in the file (`ParserController.fields`). */
export interface FieldsEditor {
  /** It can save the file: one it only shows can't be. */
  canSave: () => boolean;
  /** False from a save that broke off, or may have, until the file is read or written whole again. */
  isWhole: () => boolean;
  /** Why they can't be changed now; '' when they can. Changes nothing. */
  whyNot: (...of: OfFields) => Promise<string>;
  /** Change and save them. */
  change: (
    ...of: OfFields
  ) => Promise<{ before: Obj; after: Obj } | NotChanged>;
}

export class FoundryTab {
  /** Send to Foundry for this file; null for one that isn't in the homebrew folder. */
  readonly page: SendPage | null;
  readonly #saveFirst: () => Promise<string>;
  readonly #fields: FieldsEditor | null;

  #problem = $state('');
  /** Where the cursor was when `#problem` was said. */
  #problemAt: UnderCursor | null = null;
  #open = $state<FoundryCard | null>(null);
  /** The row the open card keeps; '' when it follows the cursor. */
  #held = $state('');
  #at = $state.raw<UnderCursor | null>(null);
  /** The last save there was, and the one the page has read; -1 before the first read. */
  #saved = $state(0);
  #read = $state(-1);
  #reading: Promise<void> | null = null;
  /** The last save wasn't read, as that would hold the editor up and nothing needed it. */
  #putOff = $state(false);
  /** What the cursor was in after a read, saved, and had no row: its text, by `#keyOf`. As it is it doesn't go to Foundry, so no save is read for it until it's another: one saved half done gets a row later. */
  #rowless = new Map<string, string>();
  /** `act` is saving, and reads the file itself after. */
  #saving = false;
  #acting = $state(false);
  /** Cards opened and closed, so `act` can tell its card was left. */
  #turns = 0;
  /** The entry `openAt` is to open once the file is read; '' for none. */
  #toOpen = '';
  /** `asking` when Replace was pressed. */
  #replacing = $state('');
  /** The entry and world a send wrote nothing to, as it found some of the entry there that nothing here knew of. */
  #found = $state('');
  /** What that send found there, by `targetOf`: what a yes is for until the comparison is as new. */
  #foundThere: {
    target: string;
    seen?: string;
    asked?: SendAsks['stamps'];
  } | null = null;
  readonly #writes: Writes | null;
  readonly #queue = new WorldQueue();
  /** Update: what differs, the picks, and undoing. */
  readonly updating = new EntryUpdate(this, this.#queue);
  /** By `Question.about`. */
  #looked = $state.raw<Record<string, Looked>>({});
  /** The `id` of the question left for the card to ask; '' for none. */
  #unasked = $state('');
  /** The question the last press on a copy was for, and why it failed; '' when it opened. */
  #opened = $state.raw<{ id: string; why: string } | null>(null);

  /** `saveFirst`: saves unsaved edits; '' when saved, else why not. */
  constructor(deps: {
    page: SendPage | null;
    saveFirst: () => Promise<string>;
    fields?: FieldsEditor;
  }) {
    this.page = deps.page;
    this.#writes = deps.page ? writesOf(deps.page) : null;
    this.#saveFirst = deps.saveFirst;
    this.#fields = deps.fields ?? null;
  }

  // ---- which entry ----

  /** The object under the cursor now. */
  follow(at: UnderCursor | null): void {
    this.#at = at;
    if (!this.#problem || this.#held || !at) return;
    // Said about the entry the cursor was in: gone once it's in another.
    const was = this.#problemAt;
    if (!was || this.#keyOf(was) !== this.#keyOf(at)) this.#say('');
  }

  /** The entry an object belongs to; the object itself for one that has no row. */
  #keyOf({ prop, entity }: UnderCursor): string {
    const row = rowAt(this.page?.rows ?? [], prop, entity);
    return row?.id ?? `${prop}|${String(entity.name)}`;
  }

  /** The open card; none while the entry it keeps can't be read or is gone. */
  get open(): FoundryCard | null {
    return this.#held && !this.#heldRow ? null : this.#open;
  }

  set open(card: FoundryCard | null) {
    if (this.#writes?.last?.seen) this.#writes.last = null;
    this.#held = card && card !== 'image' ? (this.row?.id ?? '') : '';
    this.#open = card;
    this.#turns++;
    this.dropQuestions();
    this.#opened = null;
    // Said of a request on the card that was open.
    if (this.page) {
      this.page.note = '';
      this.page.promptMissing = false;
    }
    this.#say('');
    const ask = () => {
      if (card === 'view') void this.look();
      if (card === 'update' || this.sendCompares)
        void this.updating.compareOnce();
    };
    if (!this.#held || !this.unreadSave) ask();
    else {
      // The card is about the file as saved: read that before anything is asked.
      const turns = this.#turns;
      void this.#readSave().then(() => {
        if (turns === this.#turns) ask();
      });
    }
  }

  /** Nobody is there to answer them any more: the card or the pane was left. */
  dropQuestions(): void {
    this.#replacing = '';
    this.updating.dropQuestion();
  }

  /** Open an entry's Update card, by its row's id, once the file is read: from its link on Send to Foundry. */
  openAt(row: string): void {
    this.#toOpen = row;
  }

  /** Open another entry's Update card now: something a send left alone is that one's to settle. */
  openUpdateOf(row: string): void {
    this.openAt(row);
    this.#openAsked();
  }

  #openAsked(): void {
    const id = this.#toOpen;
    if (!id || this.page?.loadError) return;
    this.#toOpen = '';
    if (!this.page?.rows.some((r) => r.id === id)) return this.#say(GONE);
    this.#held = id;
    this.open = 'update';
  }

  get #heldRow(): SendRow | undefined {
    return this.#held && !this.page?.loadError
      ? this.page?.rows.find((r) => r.id === this.#held)
      : undefined;
  }

  /** Close a card whose entry is gone, so it doesn't open by itself if the name comes back. */
  #closeLost(): void {
    if (!this.#held || this.#heldRow || this.page?.loadError) return;
    this.#held = '';
    this.#open = null;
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

  /** ", with its 4 features", or ''. */
  get withParts(): string {
    const { row } = this;
    const names = row && PARTS[row.prop];
    const parts = names
      ? this.#parts(row).filter((p) => !isWhole(row, p)).length
      : 0;
    return names && parts
      ? `, with its ${formatNumber(parts)} ${plural(parts, ...names)}`
      : '';
  }

  get heading(): { name: string; about: string } {
    const { row } = this;
    if (!row) return { name: '', about: '' };
    // The conditions of a book, say: one document for all of them.
    if (row.id.startsWith('rule:'))
      return { name: row.name, about: 'One journal' };
    const kind = KIND_OF_PROP[row.prop] ?? KIND[row.group];
    // Its parts are the last read's.
    const parts = this.unreadSave ? '' : this.withParts;
    return { name: row.name, about: `${kind}${parts}` };
  }

  /** Why there are no cards, or only Image; '' when there are. */
  get nothing(): string {
    const { page } = this;
    if (!page) return 'Save it to your homebrew folder first.';
    if (page.loadError) return this.#unread;
    if (this.row) return '';
    if (!this.#at) return 'Put the cursor in an entry.';
    if (this.#at.dirty) return 'Save the file to see this entry here.';
    // Saved, but the page hasn't come to it.
    if (page.phase === 'reading-file' || this.unreadEntry)
      return 'Reading the file…';
    if (this.unreadSave) return "This doesn't go to Foundry.";
    if (this.#saved !== this.#read)
      return 'A new entry shows here once Send to Foundry is done with this book.';
    return "This doesn't go to Foundry.";
  }

  /** Why the file couldn't be read, or ''. */
  get #unread(): string {
    const { page } = this;
    // That one says which file it is.
    if (page?.editsUnread) return page.loadError;
    return page?.loadError
      ? `Couldn't read ${page.file}: ${page.loadError}`
      : '';
  }

  // ---- the cards ----

  get cards(): CardLine[] {
    const { page, row } = this;
    // Image writes to the editor's text, so it needs no saved file.
    if (!page || page.loadError) return [this.#image()];
    if (!row) {
      const unread =
        page.phase === 'reading-file' || this.#saved !== this.#read;
      return this.#at && (this.#at.dirty || unread) ? [this.#image()] : [];
    }
    if (this.unreadSave) return this.#unreadCards(page, row);
    const cards = [
      this.#image(),
      this.#prepare(row, this.#parts(row), TODO.has(page.prepared(row))),
      this.#send(page, row),
      this.#view(),
      this.updating.line,
    ];
    const next = this.doing
      ? undefined
      : STEPS.find((id) => cards.some((c) => c.id === id && c.next));
    return cards.map((c) => ({ ...c, next: c.id === next }));
  }

  /** While the last save isn't read: what holds whatever it changed, and nothing is next. */
  #unreadCards(page: SendPage, row: SendRow): CardLine[] {
    const card = { tone: 'plain', off: false, next: false } as const;
    const { world, updating } = this;
    const [send, view, update] = [
      this.#send(page, row),
      this.#view(),
      updating.line,
    ];
    // Those that are off, or ask for a newer module, say so of the world.
    const asIs = (c: CardLine) => c.off || c.line === OLD_MODULE;
    // The log and the world say these of Update, whatever the file is now.
    const isLost = !!page.inWorld(row).lost && update.next;
    return [
      this.#image(),
      { ...card, id: 'prepare', line: UNREAD },
      // "Sent" would be of the text before, and no other card says it changed.
      // What runs is said, whatever was saved meanwhile.
      asIs(send) || this.doing === 'send'
        ? send
        : { ...card, id: 'send', line: UNREAD },
      asIs(view) || !world
        ? view
        : { ...card, id: 'view', line: `Open to look in ${world.world}` },
      asIs(update) ||
      !world ||
      updating.inModule ||
      isLost ||
      this.doing === 'update' ||
      this.doing === 'undo'
        ? { ...update, next: isLost }
        : {
            ...card,
            id: 'update',
            line: `Open to compare with ${world.world}`,
          },
    ];
  }

  #parts(row: SendRow): RowPart[] {
    return this.page?.partsOf(row) ?? [];
  }

  /** What several of its parts are called together. */
  #many(row: SendRow, parts: RowPart[]): string {
    return PARTS[row.prop] && !parts.some((p) => isWhole(row, p))
      ? PARTS[row.prop][1]
      : 'parts';
  }

  /** What the entries of a request to answer by hand are called, one and several. */
  get asked(): readonly [string, string] {
    const { row } = this;
    const names = row && PARTS[row.prop];
    if (!names) return ['entry', 'entries'];
    return this.#parts(row).some((p) => isWhole(row, p))
      ? ['part', 'parts']
      : names;
  }

  /** Prepare has something to do, and nothing was prepared before. */
  get isUnprepared(): boolean {
    const { page, row } = this;
    return (
      !!page && !!row && TODO.has(page.prepared(row)) && !page.hasPrepared(row)
    );
  }

  /** What of the entry goes without what Prepare would give it; '' when nothing does. */
  get asText(): string {
    const { page, row } = this;
    if (!page || !row) return '';
    const parts = this.#parts(row);
    const n = parts.filter(
      (p) =>
        p.stand === 'text-only' ||
        // What was prepared before stays in use until a new answer passes.
        (TODO.has(p.stand) && !page.hasPrepared({ records: [p.id] })),
    ).length;
    if (!n) return '';
    if (parts.length === 1) {
      const { stand } = parts[0];
      if (stand === 'look')
        return 'It needs a look, so for now it goes as text.';
      return `${stand === 'text-only' ? 'It' : "It isn't prepared, so it"} goes as text, with nothing to press.`;
    }
    return `${formatNumber(n)} of its ${this.#many(row, parts)} ${n === 1 ? 'goes' : 'go'} as text.`;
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
    if (!parts.length) {
      const edits = this.page!.edits.filter((e) => isEditOf(row, e)).length;
      const line = edits
        ? `${formatNumber(edits)} ${plural(edits, 'edit')} saved from Foundry`
        : 'Nothing to prepare';
      return { ...card, line, off: !edits, next: false };
    }
    if (this.doing === 'prepare') return { ...card, line: 'Preparing…' };
    const many = this.#many(row, parts);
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

  #send(page: SendPage, row: SendRow): CardLine {
    const card = {
      id: 'send',
      tone: 'plain',
      off: false,
      next: false,
    } as const;
    if (!page.worldOpen) return { ...card, line: this.noWorld, off: true };
    if (this.doing === 'send') return { ...card, line: 'Sending…' };
    const { presence, stand, world } = this;
    if (presence === 'reading')
      return { ...card, line: 'Reading what the world has…' };
    if (presence === 'unread')
      return { ...card, line: "Couldn't read what's there", tone: 'warning' };
    const canSend = !world || !tooOldToSend(world);
    if (stand === 'new')
      return { ...card, line: inWorldText({ is: 'not-sent' }), next: canSend };
    const there = page.inWorld(row);
    if (stand === 'there' || stand === 'module')
      return { ...card, ...this.#sentLine(page, row, there) };
    return {
      ...card,
      line: inWorldText({ is: 'removed', lost: there.lost }),
      tone: 'warning',
      // One that was lost is Update's, which has what Undo puts back.
      next: canSend && stand !== 'unknown' && !there.lost,
    };
  }

  /** What Send says of an entry that's in the world, or in a module there. */
  #sentLine(
    page: SendPage,
    row: SendRow,
    there: InWorld,
  ): globalThis.Pick<CardLine, 'line' | 'tone'> {
    const { updating } = this;
    const sent = sentOn(there.at);
    // No other card says these for a module, or an older one.
    if (updating.inModule)
      return {
        line: `${sent} to a module${updating.isBehind ? ', changed since' : ''}`,
        tone: 'plain',
      };
    if (updating.isCurrent && updating.comparison!.lost.length) {
      const by = lostBy(updating.comparison!.lost).toLowerCase();
      const line = `${this.isLost ? '' : 'some of it '}lost by ${by}`;
      return {
        // The log has nothing of a first send that stopped partway.
        line: there.at
          ? `${sent}, ${line}`
          : `${line[0].toUpperCase()}${line.slice(1)}`,
        tone: 'warning',
      };
    }
    if (this.mayBeLost)
      return { line: `${sent}, not there any more`, tone: 'warning' };
    if (there.lost && !updating.isCurrent)
      return { line: `${sent}, some of it missing there`, tone: 'warning' };
    if (there.is === 'removed')
      return { line: `${sent}, some of it removed there`, tone: 'plain' };
    if (updating.tooOld) return { line: inWorldText(there), tone: 'plain' };
    // That the file is ahead of Foundry is Prepare's and Update's to say.
    return {
      line:
        there.is === 'changed' || there.is === 'links'
          ? sent
          : inWorldText(there),
      tone: 'plain',
    };
  }

  /** What a card says that needs a world, with none open or chosen. */
  get noWorld(): string {
    return foundry.status.clients.length
      ? 'Choose a world first'
      : 'No world is open';
  }

  #view(): CardLine {
    const card = {
      id: 'view',
      tone: 'plain',
      off: false,
      next: false,
    } as const;
    const { world, copies, unread } = this;
    if (!world) return { ...card, line: this.noWorld, off: true };
    // Not off: the card says what to do.
    if (this.tooOldToView) return { ...card, line: OLD_MODULE };
    if (this.lookProblem && !this.looking)
      return {
        ...card,
        line: `Couldn't look in ${world.world}`,
        tone: 'warning',
      };
    if (!copies)
      return {
        ...card,
        line:
          this.#unasked === this.toFind && !this.looking
            ? `Open to look in ${world.world}`
            : `Looking in ${world.world}…`,
      };
    if (unread.length)
      return {
        ...card,
        line: `${copies.length ? formatNumber(copies.length) : 'None'} found in ${world.world}, ${formatNumber(unread.length)} ${plural(unread.length, 'compendium')} couldn't be read`,
        tone: 'warning',
      };
    const n = copies.length;
    if (!n) return { ...card, line: `Not in ${world.world}` };
    const isOthers =
      this.stand === 'new' && !copies.some((c) => c.ours || c.sentFromHere);
    return {
      ...card,
      line: `${formatNumber(n)} found${isOthers ? `, from ${plural(n, 'another source', 'other sources')}` : ` in ${world.world}`}`,
    };
  }

  // ---- prepare and send ----

  /** The world the cards are about. */
  get world(): BridgeClientInfo | undefined {
    return this.page?.world.world(foundry.status.clients);
  }

  get runState(): RunState {
    const { page, row } = this;
    if (!page) return '';
    if (page.sending !== null) {
      if (page.sending !== row?.id) return 'other';
      return this.#writes!.doing === 'note' ? 'noting' : 'sending';
    }
    if (!page.busy) return '';
    if (row && page.running === row.id) return 'preparing';
    return page.phase === 'reading-file' ? 'reading' : 'other';
  }

  /** What runs for this entry now; '' for nothing. */
  get doing(): 'prepare' | Written['did'] | '' {
    const { runState } = this;
    if (runState === 'preparing') return 'prepare';
    const doing = this.#writes?.doing;
    return runState === 'sending' && doing !== 'note' ? doing || 'send' : '';
  }

  /** What else runs, so nothing can be started here: "Preparing Grave Bloom"; '' for nothing. */
  get otherWork(): string {
    const { page } = this;
    if (!page || this.runState !== 'other') return '';
    const id = page.sending ?? page.running;
    const what =
      page.sending === null
        ? 'Preparing'
        : DOING[this.#writes!.doing || 'send'];
    const name = page.rows.find((r) => r.id === id)?.name;
    return `${what} ${name ?? 'entries on the Send to Foundry page'}`;
  }

  /** A press can't be taken now. */
  get blocked(): boolean {
    return this.#acting || !!this.runState;
  }

  get presence(): Presence {
    const { page, row } = this;
    if (!page || !row || page.present) return 'known';
    const line = page.lineOf(row);
    // The last send doesn't say whether the world has one from before that.
    if (line && !inModule(line)) return 'known';
    return page.checkProblem ? 'unread' : 'reading';
  }

  /** The last send of it found it there, whatever the log and the list say. */
  get isFound(): boolean {
    const { row, world } = this;
    return !!row && !!world && this.#found === targetOf(row, world);
  }

  get stand(): Stand {
    const { page, row, presence, updating } = this;
    if (!page || !row) return 'new';
    if (presence !== 'known')
      return presence === 'reading' ? 'reading' : 'unknown';
    if (this.isFound) return 'there';
    const { is } = page.inWorld(row);
    if (is === 'not-sent') return 'new';
    const line = page.lineOf(row);
    const { present } = page;
    const noneLeft = is === 'removed' && this.#isNoneLeft;
    if (updating.inModule) {
      const ids = new Set(line!.docs.map((d) => d.slice(d.lastIndexOf('.'))));
      const own = [...present!.uuids].some(
        (u) =>
          u.startsWith('Compendium.world.') &&
          ids.has(u.slice(u.lastIndexOf('.'))),
      );
      // From a send before the one to the module.
      if (own) return 'there';
      return noneLeft ? 'gone' : 'module';
    }
    if (updating.isGone) return 'gone';
    if (!noneLeft) return 'there';
    // It came back since, or it was lost: an Undo has the only copy.
    if (updating.isCurrent) return 'there';
    // No update from here ever went to such a world.
    if (updating.tooOld) return 'gone';
    return updating.problem ? 'unknown' : 'reading';
  }

  /** The world's list has nothing of what was sent. With no line, that's one a first send lost. */
  get #isNoneLeft(): boolean {
    const { page, row } = this;
    if (!row || !page?.present) return false;
    const line = page.lineOf(row);
    return line ? isGone(line, page.present) : !!page.inWorld(row).lost;
  }

  /** The world has nothing of what was sent, and it was compared since. */
  get #isNoneThere(): boolean {
    return this.updating.isCurrent && this.#isNoneLeft;
  }

  /** An update or a send lost all of it: an Undo has the only copy. */
  get isLost(): boolean {
    return this.#isNoneThere && this.updating.comparison!.lost.length > 0;
  }

  /** Some of it, or all, went missing there and nobody removed it: by the comparison, or by the world's list until there is one. */
  get hasMissing(): boolean {
    const { page, row, updating } = this;
    if (!page || !row) return false;
    return updating.isCurrent
      ? updating.comparison!.lost.length > 0
      : !!page.inWorld(row).lost;
  }

  /** Nothing of it is there, and an undo file that may say why can't be read. */
  get mayBeLost(): boolean {
    return (
      this.#isNoneThere &&
      !this.isLost &&
      this.updating.comparison!.unsure.length > 0
    );
  }

  /** Those that only go along with it, which replacing it leaves missing. */
  #along(lost: readonly LostOne[]): LostOne[] {
    const own = this.page!.ownDocsOf(this.row!);
    return lost.filter((l) => !own.has(l.key));
  }

  /** Update has more to say of one that `isLost` than that replacing it is what's left. */
  get updateHelps(): boolean {
    const lost = this.isLost ? this.updating.comparison!.lost : [];
    const no = lost.filter((l) => l.undo !== 'can' && !l.unread);
    return no.length < lost.length || this.#along(no).length > 0;
  }

  /** What can bring back one that `isLost`, as things stand: the Undo of each entry whose update took some of it, or else replacing it. */
  get howBack(): string {
    if (!this.isLost) return '';
    const { lost } = this.updating.comparison!;
    const back = lost.filter((l) => l.undo === 'can');
    const unread = lost.filter((l) => l.unread);
    const no = lost.filter((l) => l.undo !== 'can' && !l.unread);
    const untold = unread.length
      ? unreadBack(back.length ? listNames(unread) : 'it', unread)
      : '';
    if (!back.length && untold) return untold;
    if (!back.length) {
      const along = this.#along(no);
      return `${cantBack('it', backOf(no))} Replacing it sends this file's version${
        along.length
          ? `, but not of ${listNames(along)}. Update says what does`
          : ''
      }.`;
    }
    const others = this.page!.rows.filter((r) =>
      back.some((l) => !l.bySend && l.row === r.id),
    );
    const undo = `Undo last update for ${listNames(others, others.length)}`;
    const ofOthers = `${undo}, on ${plural(others.length, 'its Update card', 'their Update cards')}, can put it back as it was.`;
    const ofOwn = others.length
      ? `Update can put back part of it, and ${undo} the rest.`
      : 'Update can put it back as it was.';
    const how = back.some((l) => l.bySend || !l.row) ? ofOwn : ofOthers;
    // Not by replacing it: that writes over what the Undo has.
    const rest = no.length
      ? `That doesn't bring back ${listNames(no)}. Update says what does.`
      : '';
    return [how, rest, untold].filter(Boolean).join(' ');
  }

  /** The open Send card needs to know what the world has: for a question, or to tell whether an update or a send lost the entry. */
  get sendCompares(): boolean {
    if (this.open !== 'send') return false;
    const { stand } = this;
    return (
      this.replacing ||
      (this.presence === 'known' &&
        (stand === 'reading' || stand === 'unknown'))
    );
  }

  /** `page.prepareOnly` for the entry as saved. */
  async prepare(again = false): Promise<void> {
    await this.act(() => this.page!.prepareOnly(this.row!, { again }));
  }

  async askAgain(id: string, note: string): Promise<void> {
    await this.act(() => this.page!.askAgain(id, note, { only: this.row! }));
  }

  looksRight(id: string): Promise<void> {
    return this.#decide((page) => page.looksRight(id));
  }

  asTextOnly(id: string): Promise<void> {
    return this.#decide((page) => page.asTextOnly(id));
  }

  /** A decision runs nothing, so what stopped it is this action's to say. */
  async #decide(fn: (page: SendPage) => Promise<void>): Promise<void> {
    await this.act(async () => {
      await fn(this.page!);
      if (this.page!.problem) throw new Error(this.page!.problem);
    });
  }

  /** Keep a chat's answer, pasted for one of the entry's requests. */
  async paste(call: string, text: string): Promise<void> {
    await this.act(() => this.page!.savePaste(call, text, { only: this.row! }));
  }

  /** The question before an entry that's there is replaced. */
  get replacing(): boolean {
    return !!this.#replacing && this.#replacing === this.asking;
  }

  set replacing(on: boolean) {
    this.#replacing = on ? this.asking : '';
    // The edits it would lose, as they are now.
    if (on) void this.updating.compareAnew();
  }

  /** What a question on a card is about. Another once the world was changed, also when it's changed back: the list under it is old then. */
  get asking(): string {
    const { page, row, world } = this;
    return row && world
      ? [targetOf(row, world), world.clientId, page!.world.picks].join('\n')
      : '';
  }

  /**
   * Send the entry to the chosen world. `installs`: to name the world in the
   * book's notes. `replace`: the creator said yes to writing over what may be
   * there, for what was listed then. Without that, or when Foundry changed since,
   * the send can find something there it would lose: it writes nothing, `asks`
   * says why, and the card asks.
   */
  async send(
    installs: FoundryInstall[] = [],
    { replace = false }: { replace?: boolean } = {},
  ): Promise<void> {
    const to = this.world;
    const writes = this.#writes;
    // Saving outdates the comparison that says so.
    const wasGone = this.stand === 'gone';
    const wasPresent = this.page?.present;
    const seen =
      replace && this.updating.isCurrent ? this.comparison?.foundry : undefined;
    const found = replace && seen === undefined ? this.#foundThere : null;
    this.#replacing = '';
    if (!to || !writes || this.page!.sending !== null || tooOldToSend(to))
      return;
    await this.act(async () => {
      const page = this.page!;
      const row = this.row!;
      // Looked at here, on the entry as saved: the card shows the same.
      const { presence } = this;
      if (this.world?.clientId !== to.clientId || presence === 'reading')
        return;
      const { stand } = this;
      const isFree =
        stand === 'new' ||
        stand === 'gone' ||
        stand === 'module' ||
        // Unless the world was read again meanwhile, and has some of it.
        (wasGone && (stand === 'reading' || page.present === wasPresent));
      if (!replace && !isFree) return;
      // Another send can have started while this one saved.
      if (page.sending !== null) throw new Error(BUSY);
      const target = targetOf(row, to);
      const about = {
        did: 'send',
        target,
        world: to.world,
        seen: false,
      } as const;
      const { asking } = this;
      const turns = this.#turns;
      let step = '';
      let went: Went | undefined;
      let last: Written;
      this.#found = '';
      this.#foundThere = null;
      writes.start('send');
      try {
        const outcome = await page.sendOnly(row, to, {
          ...(replace && {
            existing: 'replace',
            ...(found?.target === target
              ? { seen: found.seen, asked: found.asked }
              : { seen }),
          }),
          onProgress: (p) => {
            writes.progress = p;
            step = p.step;
            // The page has settled what goes by now.
            went ??= versionIn(page, row);
          },
        });
        if (outcome.asks) {
          this.#found = target;
          const { comparison, stamps } = outcome.asks;
          this.#foundThere = {
            target,
            ...(comparison ? { seen: comparison.foundry } : { asked: stamps }),
          };
          went ??= versionIn(page, row);
          writes.end(target, { ...about, ...went, outcome, error: '' });
          if (this.asking === asking && this.#turns === turns)
            this.replacing = true;
          return;
        }
        went ??= versionIn(page, row);
        last = { ...about, ...went, outcome, error: '' };
        void page.sent(worldLabel(to, installs));
      } catch (e) {
        const error = [step, errorText(e)].filter(Boolean).join(': ');
        went ??= versionIn(page, row);
        last = { ...about, ...went, outcome: null, error };
      }
      writes.end(target, last);
    });
  }

  /** What the last send, update or undo of this entry in this world came to, or in any with none open; null for none. */
  get lastWritten(): Written | null {
    return this.#writes?.lastOf(this.page!, this.row, this.world) ?? null;
  }

  get #lastSend(): Written | null {
    const last = this.lastWritten;
    return last?.did === 'send' ? last : null;
  }

  /** The card is showing the result. */
  seen(): void {
    const last = this.lastWritten;
    if (last) last.seen = true;
  }

  /** What the last send of this entry did; null for none, or one that `asks`. */
  get outcome(): ExportOutcome | null {
    const outcome = this.#lastSend?.outcome;
    return outcome && !outcome.asks ? outcome : null;
  }

  /** Why the last send of this entry wrote nothing: it has to be answered first. */
  get asks(): SendAsks | null {
    return this.#lastSend?.outcome?.asks ?? null;
  }

  get sendError(): string {
    return this.#lastSend?.error ?? '';
  }

  /** How far a send, update or undo is. */
  get progress(): ExportProgress | null {
    return this.#writes?.progress ?? null;
  }

  clearOutcome(): void {
    if (this.#writes) this.#writes.last = null;
  }

  // ---- update ----

  /** What differs between the file and the world; null when nothing says yet. */
  get comparison(): EntryComparison | null {
    return this.updating.comparison;
  }

  /** What is ticked to be saved in the app with the next update: true by the difference's or added part's id. */
  get keep(): Record<string, boolean> {
    return this.updating.keep;
  }

  /** The entry's edits saved from Foundry. `aside`: not used, as what it was of isn't in the file any more. */
  get savedEdits(): { edit: SavedEdit; aside: boolean }[] {
    const { page, row, updating } = this;
    if (!page || !row) return [];
    const edits = page.editsOf(row);
    if (!updating.isCurrent) return edits;
    // A build for this world has its links; the page's own hasn't.
    const { aside, edits: used } = updating.comparison!;
    const has = (of: readonly SavedEdit[], id: string) =>
      of.some((e) => e.id === id);
    return edits.map((e) => ({
      ...e,
      aside: has(aside, e.edit.id) || (e.aside && !has(used, e.edit.id)),
    }));
  }

  /** Take one out of the app. What Foundry has stays until the next update. */
  async removeEdit(id: string): Promise<void> {
    await this.act(async () => {
      const page = this.page!;
      // A send can have started while this one saved.
      if (page.sending !== null) throw new Error(BUSY);
      await page.changeEdits({ remove: [id] });
    });
  }

  /** The side picked for each difference that has one, by its id. */
  get picks(): Record<string, Pick> {
    return this.updating.picks;
  }

  compare(): Promise<void> {
    return this.updating.compare();
  }

  update(): Promise<void> {
    return this.updating.update();
  }

  undo(): Promise<void> {
    return this.updating.undo();
  }

  // ---- view ----

  /** The chosen world's bridge can't look for copies. */
  get tooOldToView(): boolean {
    const { world } = this;
    return (
      !!world && !(world.features ?? []).includes(BRIDGE_FEATURES.findCopies)
    );
  }

  get #question(): Question | null {
    const { row, world } = this;
    if (!row || !world || this.tooOldToView) return null;
    const target = targetOf(row, world);
    // A renamed entry can keep its row's id.
    const about = [target, row.name, row.docs[0]].join('\n');
    const ended = this.#writes?.ended[target] ?? 0;
    return {
      row,
      world,
      about,
      id: [about, world.clientId, ended].join('\n'),
    };
  }

  /** What there is to look for; '' for nothing. When it's another, call `lookSoon`. */
  get toFind(): string {
    return this.#question?.id ?? '';
  }

  /** Look for the entry's copies in a moment, unless that's done or under way by then. Returns what calls it off. */
  lookSoon(): () => void {
    const timer = setTimeout(() => {
      const q = this.#question;
      if (!q) return;
      const looked = this.#looked[q.about];
      if (looked?.id === q.id && !looked.problem) return;
      if (!this.#leftToCard(q)) void this.look();
    }, REST_MS);
    return () => clearTimeout(timer);
  }

  /** Nobody pressed for this, and it would build the book: the card asks once it's opened. */
  #leftToCard(q: Question): boolean {
    const left = this.open !== 'view' && this.page!.copyNeedsBuild(q.row);
    if (left) this.#unasked = q.id;
    return left;
  }

  /**
   * Ask the world for the entry's copies, once it has answered what it's on.
   * Being asked that very thing already is enough, unless `again`: then it's
   * asked once more.
   */
  look({ again = false }: { again?: boolean } = {}): Promise<void> {
    const q = this.#question;
    if (!q) return Promise.resolve();
    return this.#queue.take(
      q.world.clientId,
      q.id,
      () => this.#ask(q),
      // The card may have been closed since.
      () => q.id === this.toFind && !this.#leftToCard(q),
      again,
    );
  }

  async #ask(q: Question): Promise<void> {
    let looked: Looked;
    try {
      const wanted = this.page!.documentOf(q.row);
      if (!wanted) throw new Error(GONE);
      const found = await findFoundryCopies(q.world.clientId, [wanted]);
      looked = { ...found, id: q.id, problem: '' };
    } catch (e) {
      // An earlier list is still of use; an earlier "none" says nothing now.
      const before = this.#looked[q.about]?.copies;
      const copies = before?.length ? before : null;
      looked = { id: q.id, copies, unread: [], problem: errorText(e) };
    }
    // A failure counts after the entry was left too: the answer it was to replace may not hold.
    const failedAgain = !!looked.problem && this.#looked[q.about]?.id === q.id;
    if (q.id === this.toFind || failedAgain)
      this.#looked = { ...this.#looked, [q.about]: looked };
  }

  /** The world is being asked about this entry, or will be once it has answered. */
  get looking(): boolean {
    const { world, toFind } = this;
    return !!world && !!toFind && this.#queue.isAsked(world.clientId, toFind);
  }

  get #lastLook(): Looked | undefined {
    const q = this.#question;
    return q ? this.#looked[q.about] : undefined;
  }

  /** Why the last look for this entry failed, or ''. */
  get lookProblem(): string {
    const looked = this.#lastLook;
    return looked?.id === this.toFind ? looked.problem : '';
  }

  /** The entry's copies as last found; null when nothing says yet, or any more, if there are any. */
  get copies(): LabelledCopy[] | null {
    const looked = this.#lastLook;
    if (!looked?.copies) return null;
    if (!looked.copies.length && looked.id !== this.toFind) return null;
    return labelCopies(looked.copies, this.page!.lineOf(this.row!));
  }

  /** The compendia the last look couldn't look in: a copy there isn't listed. */
  get unread(): string[] {
    return this.#lastLook?.unread ?? [];
  }

  /** Open a copy in Foundry. When that fails, look again: it may be gone. */
  async openCopy(copy: LabelledCopy): Promise<void> {
    const q = this.#question;
    if (!q) return;
    const turns = this.#turns;
    // The card was left, or is about something else.
    const left = () => q.id !== this.toFind || turns !== this.#turns;
    this.#opened = null;
    try {
      await openInFoundry(q.world.clientId, copy.uuid);
      if (!left()) this.#opened = { id: q.id, why: '' };
    } catch (e) {
      if (left()) return;
      await this.look({ again: true });
      if (left()) return;
      const gone =
        !this.lookProblem &&
        !this.unread.length &&
        !this.copies?.some((c) => c.uuid === copy.uuid);
      this.#opened = {
        id: q.id,
        why: gone
          ? `The copy in ${copyPlace(copy)} isn't there any more.`
          : errorText(e),
      };
    }
  }

  /** Why the last press on a copy opened nothing, or ''. */
  get openProblem(): string {
    const last = this.#opened;
    return last?.id === this.toFind ? last.why : '';
  }

  /** The last press on a copy opened it. */
  get hasOpened(): boolean {
    const last = this.#opened;
    return last?.id === this.toFind && !last.why;
  }

  // ---- the saved file ----

  /** The number of the last save. */
  get saved(): number {
    return this.#saved;
  }

  /**
   * Read the file for the save numbered `saved`, unless that's done; while the
   * page is busy, call it again after. Where the build would hold the editor
   * up, only when `needed` or a card is open.
   */
  async read(saved: number, needed = false): Promise<void> {
    this.#saved = saved;
    if (!this.page || this.#saving || this.page.busy) return;
    this.#closeLost();
    if (saved === this.#read) return;
    // Not one after a read that failed: that would leave its reason standing.
    this.#putOff =
      !needed &&
      this.#read >= 0 &&
      this.page.slowToBuild &&
      !this.#held &&
      !this.page.loadError;
    if (this.#putOff) return;
    this.#read = saved;
    await this.#track(this.page.open());
    this.#openAsked();
    // Saved, read, and still no row: it doesn't go to Foundry.
    const at = this.#at;
    const isLast = this.#read === this.#saved;
    if (isLast && at && !at.dirty && !this.page.loadError && !this.row)
      this.#rowless.set(this.#keyOf(at), JSON.stringify(at.entity));
  }

  /**
   * The tab is looked at again, or a coding agent changed what is stored for
   * this file. A file that couldn't be read is tried once more.
   */
  refresh(): void {
    const { page } = this;
    if (!page || page.busy) return;
    if (page.loadError) {
      this.#read = -1;
      void this.read(this.#saved);
    } else void this.#track(page.refresh()).catch(() => undefined);
  }

  /** The last save isn't read yet: nothing needed it, and the cards say so. */
  get unreadSave(): boolean {
    return this.#putOff && this.#saved !== this.#read;
  }

  /** The cursor is in a saved entry that only reading that save can show. */
  get unreadEntry(): boolean {
    return (
      this.unreadSave &&
      !!this.#at &&
      !this.#at.dirty &&
      !this.row &&
      !this.page?.busy &&
      this.#rowless.get(this.#keyOf(this.#at)) !==
        JSON.stringify(this.#at.entity)
    );
  }

  /** Read the save in a moment, when the cursor still rests in such an entry. Returns what calls it off. */
  readSoon(): () => void {
    const timer = setTimeout(() => {
      if (this.unreadEntry) void this.#readSave();
    }, REST_MS);
    return () => clearTimeout(timer);
  }

  /** Keep a read, for `act` to wait for. */
  async #track(reading: Promise<void>): Promise<void> {
    this.#reading = reading;
    try {
      await reading;
    } finally {
      if (this.#reading === reading) this.#reading = null;
      this.#closeLost();
    }
  }

  // ---- acting on the entry ----

  /** Why the last action stopped; '' when it didn't. */
  get problem(): string {
    return this.#unread || this.#problem;
  }

  #say(problem: string): void {
    this.#problem = problem;
    this.#problemAt = this.#at;
  }

  /** Save unsaved edits, read the file again, then do `fn`, for the entry as saved. Else `problem` says why not. */
  async act<T>(fn: () => Promise<T>): Promise<T | undefined> {
    const { page } = this;
    if (!page || this.#acting) return undefined;
    const id = this.#held || this.row?.id;
    const turns = this.#turns;
    this.#acting = true;
    this.#say('');
    try {
      while (this.#behind) await this.#catchUp();
      const unsaved = page.busy ? BUSY : await this.#save();
      if (unsaved) return void this.#say(unsaved);
      // Another save can land, and be read, while this waits. So look again
      // after each read, and don't await anything between the last look and `fn`.
      while (this.#behind) await this.#catchUp();
      if (page.busy) return void this.#say(BUSY);
      if (page.loadError) return undefined;
      if (!id || this.row?.id !== id) {
        // They went Back and on to something else: nothing to tell them.
        if (this.#turns !== turns) return undefined;
        return void this.#say(GONE);
      }
      return await fn();
    } catch (e) {
      this.#say(errorText(e));
      return undefined;
    } finally {
      this.#acting = false;
      // A save this missed is read now.
      void this.read(this.#saved);
    }
  }

  /** The tab is reading the file, or can read a save it hasn't. Ends when reads fail: each counts as read. */
  get #behind(): boolean {
    return !!this.#reading || (this.#read !== this.#saved && !this.page?.busy);
  }

  #catchUp(): Promise<void> {
    return this.#reading ?? this.read(this.#saved, true);
  }

  /**
   * Read the last save for something that needs it, after whatever is being
   * read now: a refresh isn't a read of the save, also one that fails. Stops
   * when the read of the save fails or can't start, so it never goes round for
   * nothing; the next press tries again.
   */
  async #readSave(): Promise<void> {
    while (this.#behind) {
      const [waited, read] = [!!this.#reading, this.#read];
      try {
        await this.#catchUp();
      } catch {
        if (!waited) return;
      }
      if (!waited && this.#read === read) return;
    }
  }

  /** Values from Foundry can go into the file. */
  get canChangeFile(): boolean {
    return !!this.#fields?.canSave();
  }

  /** No save of the file broke off: it can be told what an Undo does in it. */
  get isFileWhole(): boolean {
    return this.#fields?.isWhole() ?? true;
  }

  /** Whether an entry's record has these values already. */
  #hasNow(record: RecordRef, sets: readonly FieldSet[]): Obj | null {
    const { brew } = this.page!;
    const now = brew && placeOfRecord(brew, record)?.record;
    return now && hasFields(now, sets, 'now') ? now : null;
  }

  /** Why `changeFile` couldn't do that now; '' when it can. */
  async whyNotChange(
    record: RecordRef,
    sets: readonly FieldSet[],
  ): Promise<string> {
    if (this.#hasNow(record, sets)) return '';
    if (!this.#fields)
      return 'Open it in the Homebrew Builder and try again there.';
    return this.#fields.whyNot(this.page!.file, record, sets);
  }

  /**
   * Set fields of an entry's record in the file and save it, for `act`'s `fn`.
   * `no`: why that couldn't be (`NotChanged`). `problem`: what went wrong
   * after it was written; '' for nothing. One that has these values already is
   * left, but what was prepared for it still moves along, as that may be what
   * went wrong the last time.
   */
  async changeFile(
    record: RecordRef,
    sets: readonly FieldSet[],
  ): Promise<NotChanged | { problem: string }> {
    const page = this.page!;
    const now = this.#hasNow(record, sets);
    let problem = '';
    this.#saving = true;
    try {
      const got = now
        ? { before: withFields(now, turned(sets)), after: now }
        : await this.#fields!.change(page.file, record, sets);
      if ('no' in got) return got;
      try {
        await page.keepPrepared(record, got.before, got.after);
      } catch (e) {
        problem = `What was prepared for ${record.name} couldn't be kept with its new text. ${errorText(e)}`;
      }
      this.#read = -1;
    } finally {
      this.#saving = false;
    }
    try {
      while (this.#behind) await this.#catchUp();
    } catch (e) {
      // It's written all the same, which the caller has to know.
      problem ||= errorText(e);
    }
    const isRead = this.#read === this.#saved;
    return { problem: problem || page.loadError || (isRead ? '' : BUSY) };
  }

  /** Save unsaved edits: '' when saved, and the file is to be read again; else why not. `read` waits meanwhile. */
  async #save(): Promise<string> {
    this.#saving = true;
    try {
      const why = await this.#saveFirst();
      if (!why) this.#read = -1;
      return why;
    } finally {
      this.#saving = false;
    }
  }
}
