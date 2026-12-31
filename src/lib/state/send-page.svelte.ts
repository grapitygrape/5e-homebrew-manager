/**
 * lib/state/send-page.svelte.ts — the Send to Foundry page (routes/files/foundry)
 * for one homebrew file, in three steps: Translate, Look over, Send.
 *
 * WHAT IS TICKED
 *   The creator ticks entries (engine/foundry/send-rows.ts: a spell, a class
 *   with its features). Every count, request and decision here is about those;
 *   the rest of the book keeps what it has. The ticks are saved at once, with
 *   the log of what went to each world (engine/foundry/send-log.ts), which
 *   says how each entry stands in the one open now.
 *
 * ONE ENTRY
 *   `prepareOnly` and `sendOnly` do the same for one entry, ticked or not,
 *   and leave the ticks and the step as they are. While it is prepared, or
 *   asked again or answered by hand with `only`, only its records count
 *   (`#only`). `running` and `problemOf` name the entry, so a view of one
 *   entry can tell its own run from the page's.
 *
 * ONE SEND
 *   The bridge takes commands as they come, so two sends of a book would write
 *   over each other. `sending` says one is going, and a second is refused. An
 *   entry's update and its undo hold the book the same way (`writing`).
 *
 * FLOW
 *   `start` writes the requests and the picked agent answers them, a few at a
 *   time. Then a fresh session reads each finished document against its text
 *   (the second read); what it calls wrong is asked again once. Every entry
 *   nobody has to look at is accepted. The rest wait at Look over, where each
 *   decision is saved at once.
 *
 * VALUES TAKEN FROM FOUNDRY
 *   The edits saved in the app (engine/foundry/saved-edits.ts) are read with the
 *   run's files, and are in every version, count and document shown here, as
 *   they're in what is sent. The second read doesn't see them: it judges the
 *   translation. `changeEdits` saves or removes some, or takes back what an update did.
 *   One that the file has a field for goes into the file instead, by the editor;
 *   `keepPrepared` then keeps what was prepared for the entry with its new text.
 *
 * REUSE NOTES
 *   - Thin: the steps are lib/intake-run.ts and lib/agent-answer.ts; this keeps
 *     what the page shows.
 *   - One instance per file for as long as the app runs (`sendPageFor`), so
 *     leaving the page doesn't stop a run or start a second one.
 *   - Everything is on disk after each answer, so a run picks up where it was
 *     after the app closes: `start` again asks only for what's missing.
 *   - With no agent (the web app, or "None" picked) the requests are answered
 *     by hand, and there is no second read.
 */
import { answerWaiting, atOnceFor, usedLabel, type AgentAnswer, type AgentAsk } from '#lib/agent-answer.ts';
import {
  askAgent,
  changeSavedEdits,
  getIntakeCallPrompt,
  getIntakeFiles,
  getLostDocs,
  getSavedEdits,
  getSendLog,
  keepIntakePrepared,
  openExternalTarget,
  savePastedIntakeReply,
  saveCopyOfficial,
  saveTicked,
  stopAgentRun,
  undoIntakeApply,
} from '#lib/api/index.ts';
import { copyText } from '#lib/clipboard.ts';
import {
  allowedDecisions,
  buildReview,
  entryState,
  finishedDocuments,
  movedRecord,
  pastePrompt,
  plainParts,
  promptFromCallFile,
  recordParagraphs,
  type EntryStand,
  type IntakeCallMeta,
  type IntakeContext,
  type IntakeFiles,
  type Paragraph,
  type PlainPart,
  type ReviewItem,
  type StagedDecision,
} from '#lib/engine/intake/index.ts';
import { emptySendLog, inWorld, isGone, lastWorld, type InWorld, type Present, type SendLog, type SentLine, type WorldLog, type WorldRef } from '#lib/engine/foundry/send-log.ts';
import { isUuidOf } from '#lib/engine/foundry/entry-undo.ts';
import { withMoved } from '#lib/engine/foundry/world-merge.ts';
import { wentAt } from '#lib/engine/foundry/sent-copies.ts';
import { leftOutOf } from '#lib/engine/foundry/left-out.ts';
import { applyEdits } from '#lib/engine/foundry/apply-edits.ts';
import type { SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import type { RecordRef } from '#lib/engine/foundry/json-edit.ts';
import { isEditOf, ownDocuments, SEND_GROUPS, versionHash, type SendGroup, type SendRow } from '#lib/engine/foundry/send-rows.ts';
import type { BridgeClientInfo, WantedCopy } from '#lib/engine/foundry/types.ts';
import { manualStepsJournal, type ExportOutcome } from '#lib/foundry-export.ts';
import { editsLost, type LostEdits } from '#lib/foundry-keep.ts';
import { brewSource, featuresNotInFile, type ExportedPack } from '#lib/engine/json-renderer/foundry/index.ts';
import { compendiaFor, copyNeedsBuild, linksLeftOut, readPresent, readSendBook, sendTicked, wantedCopy, type SendBook, type TickedSend } from '#lib/foundry-send.ts';
import { sendTarget, type SendProvider } from '#lib/intake-send.ts';
import {
  acceptReady,
  applyIntakeStaged,
  askFailedAgain,
  checkIntakeReplies,
  fileEntries,
  planIntakeRun,
  readIntakeContext,
  redoUnseenCastsIn,
  secondReadRun,
  startOver,
  type FileEntry,
} from '#lib/intake-run.ts';
import { AgentPick } from '#lib/state/agent-pick.svelte.ts';
import { runtime } from '#lib/state/runtime.svelte.ts';
import { SourceFixes } from '#lib/state/source-fixes.svelte.ts';
import { WorldPick, worldKey, worldOf } from '#lib/state/world-pick.svelte.ts';
import { errorText, type Obj } from '#lib/util.ts';

export const SEND_STEPS = ['Translate', 'Look over', 'Send'];

/** What the run is doing now; '' when nothing runs. */
export type SendPhase = '' | 'reading-file' | 'translating' | 'checking' | 'saving';

/** An entry as Look over lists it. */
export interface SendEntry {
  id: string;
  name: string;
  stand: EntryStand;
  why: string;
  item: ReviewItem;
}

/** One record of an entry: how it stands, and what a player gets from it. */
export interface RowPart {
  id: string;
  name: string;
  stand: Prepared;
  why: string;
  parts: PlainPart[];
  /** What the creator can decide about it now. */
  can: StagedDecision['decision'][];
}

/** How far a kind's ticked entries are, while a run goes on. */
export interface GroupProgress {
  id: SendGroup;
  label: string;
  total: number;
  /** Answered, checked and settled or waiting for a look. */
  done: number;
}

/** Where a row's translation stands, the most urgent of its parts first. */
const STANDS = ['look', 'changed', 'new', 'text-only', 'ready', 'none'] as const;
export type Prepared = (typeof STANDS)[number];

/** What a run is on, in words. */
export function runText(page: Pick<SendPage, 'phase' | 'stopping' | 'secondRead' | 'asking' | 'waiting'>): string {
  if (page.stopping) return 'Stopping…';
  if (page.phase === 'reading-file') return 'Reading the file…';
  if (page.phase === 'checking')
    return page.secondRead
      ? `Checking each result against its text, ${page.secondRead.done} of ${page.secondRead.total}`
      : 'Checking each result against its text';
  if (page.phase === 'saving') return 'Saving…';
  const asking = [...new Set(Object.values(page.asking))];
  // `asking` has the first entry of each request.
  const others = page.waiting.flatMap((c) => c.records).length > asking.length;
  return asking.length ? `Preparing ${asking.join(', ')}${others ? ' and others' : ''}` : 'Preparing…';
}

/** Held up for longer than this, typing would stutter. */
const SLOW_MS = 100;

/** Kinds that go as they are; any other row nothing asks about goes with its text. */
const NOT_TRANSLATED: ReadonlySet<SendGroup> = new Set(['table', 'rule', 'deck', 'book']);

/** Edits to save, and ids of ones to take out. */
type EditChanges = Parameters<typeof changeSavedEdits>[1];

/** What the page reads and does through; the app's own by default, a fake in tests. */
export interface SendPageIo {
  files: (file: string) => Promise<IntakeFiles>;
  context: (file: string) => Promise<IntakeContext>;
  /** The values taken from Foundry. Throws when they can't be read. */
  edits: (file: string) => Promise<SavedEdit[]>;
  changeEdits: (file: string, change: EditChanges) => Promise<SavedEdit[]>;
  keepPrepared: typeof keepIntakePrepared;
  ask: (ask: AgentAsk) => Promise<AgentAnswer>;
  stop: (run: string) => Promise<void>;
  /** The file's entries, for the picker. */
  book: (brew: Obj) => Promise<SendBook>;
  /** What is ticked, and what went to which world: with `world`, as it's kept now. */
  log: (file: string, world?: WorldRef) => Promise<SendLog>;
  saveTicked: (file: string, ticked: Pick<SendLog, 'all' | 'ticked'>) => Promise<void>;
  saveCopyOfficial: (file: string, on: boolean) => Promise<void>;
  /** What a world has now. */
  present: (clientId: string, logged?: WorldLog) => Promise<Present>;
  send: (req: TickedSend) => Promise<ExportOutcome>;
  /** What writing over what's there would lose. */
  lost: typeof editsLost;
  /** What updates and sends lost there. */
  losses: typeof getLostDocs;
}

/** What a send leaves to its caller; the page knows the rest. */
export type SendOptions = Partial<Omit<TickedSend, 'file' | 'clientId' | 'ticked' | 'world' | 'manualSteps'>>;

const appIo: SendPageIo = {
  files: getIntakeFiles,
  context: (file) => readIntakeContext(file),
  // Looked up when called, so a test's partial mock of lib/api needn't name them.
  edits: (file) => getSavedEdits(file),
  changeEdits: (file, change) => changeSavedEdits(file, change),
  keepPrepared: (file, moved) => keepIntakePrepared(file, moved),
  ask: (ask) => askAgent(ask),
  stop: stopAgentRun,
  book: readSendBook,
  log: getSendLog,
  saveTicked,
  // Looked up when called, like `edits`.
  saveCopyOfficial: (file, on) => saveCopyOfficial(file, on),
  present: readPresent,
  send: (req) => sendTicked(req),
  lost: editsLost,
  losses: async (...ask) => getLostDocs(...ask),
};

export class SendPage {
  readonly file: string;
  readonly pick: AgentPick;
  /** The world it goes to, the same one on every step. */
  readonly world = new WorldPick();
  readonly #io: SendPageIo;

  step = $state(0);
  files = $state.raw<IntakeFiles | null>(null);
  /** The values taken from Foundry, of the whole book. */
  edits = $state.raw<SavedEdit[]>([]);
  loadError = $state('');
  /** `loadError` is about the edits saved from Foundry, not the homebrew file. */
  editsUnread = $state(false);
  entries = $state.raw<FileEntry[] | null>(null);
  /** The book's own name. */
  title = $state('');
  /** The file, for a look at an entry. */
  brew = $state.raw<Obj | null>(null);
  /** `SendLog.copyOfficial`. */
  copyOfficial = $state(false);
  /** A class or subclass of the book lists features the book doesn't have. */
  listsOfficial = $derived(!!this.brew && featuresNotInFile(this.brew).length > 0);
  phase = $state<SendPhase>('');
  stopping = $state(false);
  /** Why the run stopped short, or what it couldn't do; empty when neither. */
  problem = $state('');
  /** The row of the entry `problem`'s run was about; '' for the page's own. */
  problemOf = $state('');
  /** The row of the entry the run is about, '' for the page's own; null when nothing runs. Reading the file isn't a run. */
  running = $state<string | null>(null);
  /** What is being sent: an entry's row id, or '' for the ticked ones; null when nothing is. */
  sending = $state<string | null>(null);
  /** How many times something held the book to write to a world, well or not: what was read of one before may not hold. */
  written = $state(0);
  /** The agent couldn't answer at all (not signed in, over its limit): the run ended there. */
  halted = $state(false);
  /** What the agent is on now, by request. */
  asking = $state<Record<string, string>>({});
  secondRead = $state<{ done: number; total: number } | null>(null);
  /** The whole book is ticked, with what is added to it later. */
  allTicked = $state(false);
  /** Why the world couldn't be read; what is shown is the log's then. */
  checkProblem = $state('');
  /** The model that answered last, as the agent named it. */
  used = $state('');

  tab = $state<'look' | 'all'>('look');
  picked = $state<string | null>(null);
  /** A decision was made in this visit, so Undo has something to put back. */
  decided = $state(false);
  /** What a translation found to fix in the book file itself. */
  readonly fixes: SourceFixes;
  pasteError = $state<Record<string, string>>({});
  note = $state('');
  /** A request couldn't be copied, as its file is gone: a run writes it again. */
  promptMissing = $state(false);

  #ctx: Promise<IntakeContext> | null = null;
  #texts = $state.raw<Map<string, Obj>>(new Map());
  #docs = $state.raw<Map<string, Obj>>(new Map());
  #stop = false;
  /** What reads the run's state and saves it back waits its turn here: the creator decides while a run goes on. */
  #turn: Promise<unknown> = Promise.resolve();
  #runs = new Set<string>();
  #opened = false;
  /** Something changed the run's files while the page was busy. */
  #missed = false;
  /** Entries asked for again, prepared by themselves or answered by hand on this page: they count even when unticked. */
  #askedAgain = $state.raw<ReadonlySet<string>>(new Set());
  /** The records of the one entry a run is about; null otherwise. */
  #only = $state.raw<ReadonlySet<string> | null>(null);
  /** Without the edits. */
  #plain = $state.raw<SendBook | null>(null);
  #book = $derived(this.#plain && this.#plain.withEdits(this.edits));
  #ticked = $state.raw<ReadonlySet<string>>(new Set());
  #saving: Promise<void> = Promise.resolve();
  #log = $state.raw<SendLog>(emptySendLog());
  /** The open world, and what it has once it's read. */
  #client = $state.raw<BridgeClientInfo | undefined>(undefined);
  #present = $state.raw<Present | null>(null);
  /** The uuids of what an update or a send took out of it without meaning to. */
  #lost = $state.raw<ReadonlySet<string>>(new Set());
  #checks = 0;

  constructor(file: string, io: Partial<SendPageIo> = {}, pick: AgentPick = new AgentPick()) {
    this.file = file;
    this.#io = { ...appIo, ...io };
    this.pick = pick;
    this.fixes = new SourceFixes({
      file,
      overlay: () => this.files?.overlay,
      versions: () => this.#versions,
      worlds: () => this.#log.worlds,
      alone: this.#alone,
      reread: async () => {
        this.decided = false;
        await this.load();
        await this.#readLog();
        this.#look(await this.#context(true));
      },
    });
  }

  // ---- what the page shows ----

  busy = $derived(this.phase !== '');
  /** No agent to ask: the creator pastes each answer. */
  byHand = $derived.by(() => !runtime.tauri || !this.pick.agent);
  review = $derived(this.files ? buildReview(this.files) : null);

  /** The file's entries, to pick from. */
  rows = $derived<SendRow[]>(this.#book?.rows ?? []);
  /** Its entries that become nothing in Foundry. */
  leftOut = $derived(this.brew ? leftOutOf(this.brew) : []);
  /** What of the file has no row, and why. */
  notListed = $derived(this.#book?.failed ?? []);
  /** Site data its copies need couldn't be read, so some of that may only be missing now. */
  siteDataMissing = $derived(this.#book?.complete === false);
  tickedRows = $derived(this.rows.filter((r) => this.isTicked(r.id)));
  /** The records of the ticked entries: what is asked about and counted. */
  #wanted = $derived(
    new Set([...this.tickedRows.flatMap((r) => r.records), ...(this.allTicked ? (this.entries ?? []).map((e) => e.id) : [])]),
  );
  /** Whether a record is the creator's concern now. */
  #counts = (id: string): boolean => (this.#only ? this.#only.has(id) : this.#wanted.has(id) || this.#askedAgain.has(id));

  /** The open requests that hold a record `wants` names. */
  #requests(wants: (id: string) => boolean): IntakeCallMeta[] {
    return (this.review?.waiting ?? []).filter((c) =>
      c.records.some((r) => this.files?.state.records[r.id]?.call === c.id && [r.id, ...(r.twins ?? []).map((t) => t.id)].some(wants)),
    );
  }

  /** The requests to answer: those that hold something ticked, or asked again; in a run for one entry, only its own. */
  waiting = $derived<IntakeCallMeta[]>(this.#requests(this.#counts));

  /** Every answered entry of the book. */
  #answers = $derived.by<SendEntry[]>(() => {
    const { review, files } = this;
    if (!review || !files) return [];
    // One deleted or renamed in the file since goes nowhere.
    const there = this.entries && new Set(this.entries.map((e) => e.id));
    return [...review.items.values()]
      .filter((i) => !i.key.fix && (!there || there.has(i.id)))
      .map((item) => {
        const rec = files.state.records[item.id];
        const now = entryState(item, rec);
        // Answered, but the second read hasn't got to it (the run was stopped).
        const unread = now.stand === 'ready' && item.status !== 'accepted' && !rec?.second && !this.byHand;
        return { id: item.id, name: item.key.name, item, ...now, ...(unread ? { stand: 'reading' as const } : {}) };
      });
  });
  list = $derived(this.#answers.filter((e) => this.#counts(e.id)));
  look = $derived(this.list.filter((e) => e.stand === 'look'));
  ready = $derived(this.list.filter((e) => e.stand === 'ready'));
  textOnly = $derived(this.list.filter((e) => e.stand === 'text-only'));
  shown = $derived(this.tab === 'all' ? this.list : this.list.filter((e) => e.stand === 'look' || e.id === this.picked));
  current = $derived(this.list.find((e) => e.id === this.picked) ?? this.look[0] ?? (this.tab === 'all' ? this.list[0] : undefined));

  /** Something was translated before. */
  ran = $derived(this.#answers.length > 0);
  /** Something is ticked, and can be looked over or sent. */
  canGoOn = $derived.by(() => this.tickedRows.length > 0 && (this.ran || !this.todo.length));
  /** New or edited since, or never answered: what Start would ask about. */
  todo = $derived((this.entries ?? []).filter((e) => this.#counts(e.id) && (e.is !== 'same' || !this.#settled.has(e.id))));
  #settled = $derived(new Set(this.#answers.filter((e) => e.stand !== 'reading').map((e) => e.id)));
  /** In use without a second read having seen it: accepted by hand, or before there was one. */
  #unread = $derived.by(
    () => new Set(this.byHand ? [] : this.#answers.filter((e) => e.item.status === 'accepted' && !this.files?.state.records[e.id]?.second).map((e) => e.id)),
  );
  /** What "Check the whole book" has to do: entries with no translation of their text as it is now, and translations nothing was held against. */
  uncheckedInBook = $derived(
    (this.entries ?? []).filter((e) => e.is !== 'same' || !this.#settled.has(e.id) || this.#unread.has(e.id)).length,
  );
  /** With an answer, whether or not it has been checked against the book: what counts up while a run translates. */
  #answered = $derived(new Set(this.#answers.filter((e) => e.item.redo === undefined && e.item.status !== 'sent').map((e) => e.id)));

  /** The ticked entries by kind, and how far each is. */
  progress = $derived.by<GroupProgress[]>(() => {
    const done = this.busy ? this.#answered : this.#settled;
    const mine = this.#only ?? this.#wanted;
    const wanted = (this.entries ?? []).filter((e) => mine.has(e.id));
    return SEND_GROUPS.flatMap(({ id, label }) => {
      const own = wanted.filter((e) => e.kind === id);
      return own.length ? [{ id, label, total: own.length, done: own.filter((e) => e.is === 'same' && done.has(e.id)).length }] : [];
    });
  });

  #stands = $derived.by(() => {
    const stand = new Map(this.#answers.map((e) => [e.id, e.stand]));
    return new Map(
      (this.entries ?? []).map((e): [string, Prepared] => {
        const now = stand.get(e.id);
        return [e.id, e.is !== 'same' ? e.is : !now || now === 'reading' ? 'new' : now];
      }),
    );
  });
  /** Ticked entries that go with less than they could. */
  untranslated = $derived.by(() => this.tickedRows.filter((r) => ['look', 'changed', 'new'].includes(this.prepared(r))).length);
  /** Ticked entries with an answer, which "Translate again" replaces. */
  again = $derived(this.tickedRows.filter((r) => r.records.some((id) => this.#answered.has(id))).length);

  #versions = $derived.by(() => {
    const { files } = this;
    return new Map(files ? this.rows.map((r) => [r.id, versionHash(r, files.overlay, this.edits)]) : []);
  });
  /** The world the page tells of: the one open and chosen, else the last sent to. */
  #worldLog = $derived.by<WorldLog | undefined>(() => {
    const last = lastWorld(this.#log);
    return this.#client ? this.#logOf(this.#client) : last === undefined ? undefined : this.#log.worlds[last];
  });
  worldOpen = $derived(!!this.#client);
  worldName = $derived(this.#client?.world ?? this.#worldLog?.name ?? '');
  /** What the open world has; null while that isn't known. */
  present = $derived(this.#present);

  /** The entries ticked ones link to that neither go nor are in the world. */
  linksOut = $derived.by(() => this.#linksFrom(this.#tickedIds));
  /** The compendia the ticked entries go to. */
  compendia = $derived.by(() => this.#compendiaFor(this.#tickedIds));
  #tickedIds = $derived(new Set(this.tickedRows.map((r) => r.id)));
  /** How far the run is, 0 to 100: answers first, then the second read. */
  percent = $derived.by(() => {
    if (this.phase === 'checking' && this.secondRead) return (100 * this.secondRead.done) / this.secondRead.total;
    return this.total ? (100 * this.done) / this.total : 0;
  });
  total = $derived(this.progress.reduce((n, g) => n + g.total, 0));
  done = $derived(this.progress.reduce((n, g) => n + g.done, 0));

  /** "Claude, Opus": who answers. */
  agentLine = $derived.by(() => {
    const model = this.pick.options?.find((o) => o.category === 'model');
    const name = model?.choices.find((c) => c.value === this.pick.setting('model'))?.name;
    return [this.pick.label, name].filter(Boolean).join(', ');
  });

  /** What the creator does by hand, by entry: what the answers left out. Of the whole book, as each send replaces the journal. */
  manual = $derived(
    this.#answers.filter((e) => e.stand === 'ready').flatMap((e) => {
      const notes = e.item.result.leftOut
        .filter((l) => !l.assumed && typeof l.reason === 'string' && l.reason.trim())
        .map((l) => String(l.reason).trim());
      return notes.length ? [{ id: e.id, name: e.name, notes }] : [];
    }),
  );
  /** Whether an entry is in Look over: what is ticked, or asked again. */
  canOpen = (id: string): boolean => this.list.some((e) => e.id === id);

  text(id: string): Paragraph[] {
    const t = this.#texts.get(id);
    return t ? recordParagraphs(t) : [];
  }

  parts(id: string): PlainPart[] {
    const doc = this.#docs.get(id);
    return doc ? plainParts(doc) : [];
  }

  #compendiaFor(ids: ReadonlySet<string>): { key: string; label: string }[] {
    return this.#book && this.files ? compendiaFor(this.#book, this.files.overlay, ids) : [];
  }

  #linksFrom(ids: ReadonlySet<string>): { row: SendRow; from: string[] }[] {
    if (!this.#book || !this.files) return [];
    const logged = Object.values(this.#worldLog?.rows ?? {}).flatMap((l) => l.docs.map((d) => d.slice(d.lastIndexOf('.') + 1)));
    return linksLeftOut(this.#book, this.files.overlay, ids, this.#present?.ids ?? new Set(logged));
  }

  // ---- one entry ----

  /** Its records, in the row's order. */
  partsOf(row: SendRow): RowPart[] {
    return row.records.flatMap((id) => {
      const entry = this.entries?.find((e) => e.id === id);
      const stand = this.#stands.get(id);
      if (!entry || !stand) return [];
      // An answer to another text says nothing about this one.
      const answer = entry.is === 'same' ? this.#answers.find((e) => e.id === id) : undefined;
      const can = answer && !answer.item.redo ? allowedDecisions(answer.item) : [];
      return [{ id, name: entry.name, stand, why: answer?.why ?? '', parts: this.parts(id), can }];
    });
  }

  /** Its open requests, to answer by hand. */
  waitingOf(row: SendRow): IntakeCallMeta[] {
    return this.#requests((id) => row.records.includes(id));
  }

  /** How it last went to the chosen world. */
  lineOf(row: SendRow): SentLine | undefined {
    return this.#worldLog?.rows[row.id];
  }

  /** What it links to that stays behind when it goes by itself. */
  linksOutOf(row: SendRow): { row: SendRow; from: string[] }[] {
    return this.#linksFrom(new Set([row.id]));
  }

  /** The compendia it goes to by itself. */
  compendiaOf(row: SendRow): { key: string; label: string }[] {
    return this.#compendiaFor(new Set([row.id]));
  }

  /** Its own documents, by `docKey`: replacing it is about these. What only goes along with it keeps its edits. */
  ownDocsOf(row: SendRow): ReadonlySet<string> {
    if (!this.#book || !this.files) return new Set(row.docs);
    const { packs, rows } = this.#book.translated(this.files.overlay);
    return ownDocuments(rows.find((r) => r.id === row.id) ?? row, rows, packs);
  }

  /** What to look for in a world to find copies of it. */
  documentOf(row: SendRow): WantedCopy | undefined {
    return this.#book && this.files ? wantedCopy(this.#book, this.files.overlay, row) : undefined;
  }

  /** `documentOf` would build the book for it, which can hold the editor up for seconds. */
  copyNeedsBuild(row: SendRow): boolean {
    return !!this.#book && !!this.files && copyNeedsBuild(this.#book, this.files.overlay, row);
  }

  /** The values taken from Foundry for it, and whether the file has something else there now, so it isn't used. Builds the book when `copyNeedsBuild` would. */
  editsOf(row: SendRow): { edit: SavedEdit; aside: boolean }[] {
    const its = this.edits.filter((e) => isEditOf(row, e));
    if (!its.length || !this.#book || !this.files) return [];
    const { aside } = this.#book.translated(this.files.overlay);
    return its.map((edit) => ({ edit, aside: aside.includes(edit) }));
  }

  /** Save some (lib/foundry-compare.ts's `editsFrom`), take some out by id, or take back what an update did. Gives those the file had just before, which another window can have changed. Throws only when that didn't happen: not being able to read them after it is `loadError`. */
  async changeEdits(change: EditChanges): Promise<SavedEdit[]> {
    const before = await this.#io.changeEdits(this.file, change);
    await this.load();
    try {
      if (this.#ctx) this.#look(await this.#ctx);
    } catch (e) {
      this.loadError ||= errorText(e);
    }
    return before;
  }

  /** The app changed an entry's record in the file itself: what was prepared for it goes with its new text. Call it before the file is read again. */
  async keepPrepared(key: RecordRef, before: Obj, after: Obj): Promise<void> {
    const { state, overlay } = this.files ?? {};
    if (![state, overlay].some((of) => Object.keys(of?.records ?? {}).length)) return;
    await this.#alone(() => this.#io.keepPrepared(this.file, movedRecord(key, before, after)));
    // Undo would put back a decision with the text it was for.
    this.#saved(false);
  }

  /** Some of it goes with what was prepared, for its text now or an earlier one. */
  hasPrepared(row: Pick<SendRow, 'records'>): boolean {
    return row.records.some((id) => !!this.files?.overlay.records[id]);
  }

  /** Each comparison with a world builds the book a few times, and one of those would hold the editor up. */
  slowToBuild = $derived((this.#book?.holdMs ?? 0) > SLOW_MS);

  /** Of its text and translation: what a send of it now would send. */
  versionOf(row: SendRow): string {
    return this.#versions.get(row.id) ?? '';
  }

  // ---- picking ----

  isTicked(id: string): boolean {
    return this.allTicked || this.#ticked.has(id);
  }

  tick(ids: string[], on: boolean): void {
    const next = new Set(this.tickedRows.map((r) => r.id));
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    this.#keepTicks(next, this.rows.length > 0 && this.rows.every((r) => next.has(r.id)));
  }

  tickAll(on: boolean): void {
    this.#keepTicks(new Set(), on);
  }

  #keepTicks(ticked: ReadonlySet<string>, all: boolean): void {
    this.allTicked = all;
    this.#ticked = all ? new Set() : ticked;
    const now = { all, ticked: [...this.#ticked] };
    this.#saving = this.#saving
      .then(() => this.#io.saveTicked(this.file, now))
      .catch((e) => {
        this.problemOf = '';
        this.problem = `What you ticked couldn't be saved: ${errorText(e)}`;
      });
  }

  /** Copy the official features its classes list where a world doesn't have them, from now on. */
  setCopyOfficial(on: boolean): void {
    this.copyOfficial = on;
    this.#saving = this.#saving
      .then(() => this.#io.saveCopyOfficial(this.file, on))
      .catch((e) => {
        this.copyOfficial = !on;
        this.problemOf = '';
        this.problem = `Your choice to copy official features couldn't be saved: ${errorText(e)}`;
      });
  }

  /** Tick what the ticked entries link to, and go back to step 1 when some of it has to be translated. */
  addLinked = (): void => {
    const rows = this.linksOut.map((l) => l.row);
    this.tick(rows.map((r) => r.id), true);
    if (rows.some((r) => ['changed', 'new'].includes(this.prepared(r)))) this.step = 0;
  };

  prepared(row: SendRow): Prepared {
    const parts = new Set(row.records.map((id) => this.#stands.get(id)));
    return STANDS.find((s) => parts.has(s)) ?? (NOT_TRANSLATED.has(row.group) ? 'none' : 'text-only');
  }

  // ---- the world ----

  inWorld(row: SendRow): InWorld {
    return inWorld(row, this.#versions.get(row.id) ?? '', this.#worldLog?.rows[row.id], this.#present, this.#lost);
  }

  /** The world has it, or some of it: one that's removed can have a part left. */
  isThere(row: SendRow): boolean {
    const { is } = this.inWorld(row);
    if (is !== 'removed') return is !== 'not-sent';
    const line = this.lineOf(row);
    // With no line it was lost by a send that stopped, and nothing of it is there.
    return !!line && (!this.#present || !isGone(line, this.#present));
  }

  /** The world has this book's Manual Steps journal, and a send writes it again. */
  get hasStepsThere(): boolean {
    if (!this.manual.length || !this.#present) return false;
    const { _id: id } = manualStepsJournal([], brewSource(this.brew ?? {}).json, this.file);
    return this.#present.ids.has(String(id));
  }

  /** What sending the ticked entries over what's in a world would lose. `emptied`: with its compendia emptied first. */
  async editsLost(to: BridgeClientInfo, { emptied, onProgress }: { emptied?: boolean; onProgress?: (done: number, total: number) => void } = {}): Promise<LostEdits> {
    // What is built reads what is kept.
    await this.#saving;
    return this.#io.lost({ ...this.#target(to), rows: this.allTicked ? 'all' : this.#tickedIds, emptied, manualSteps: this.manual }, { onProgress });
  }

  /** Again when a world came meanwhile: reading what it has may have moved what's kept of it. That it couldn't is `checkWorld`'s to say. */
  async #readLog(): Promise<SendLog> {
    for (;;) {
      const client = this.#client;
      const log = await this.#io.log(this.file, client && worldOf(client)).catch(() => this.#io.log(this.file));
      if (client === this.#client) return (this.#log = log);
    }
  }

  /** With what's under its address as long as that couldn't be merged. */
  #logOf(client: BridgeClientInfo): WorldLog | undefined {
    const world = worldOf(client);
    return withMoved(this.#log, world).worlds[world.key];
  }

  /** Read what the world has: when the page opens, when another is chosen, after a send. It never blocks. */
  async checkWorld(client: BridgeClientInfo | undefined): Promise<void> {
    const turn = ++this.#checks;
    if (!client || !this.#client || worldKey(client) !== worldKey(this.#client)) this.#present = null;
    this.#client = client;
    this.checkProblem = '';
    try {
      const log = await this.#io.log(this.file, client && worldOf(client));
      if (turn !== this.#checks) return;
      this.#log = log;
      if (!client) return;
      const logged = this.#logOf(client);
      const present = await this.#io.present(client.clientId, logged);
      const lost = await this.#lostIn(client, logged, present);
      if (turn !== this.#checks) return;
      this.#lost = lost;
      this.#present = present;
    } catch (e) {
      if (turn !== this.#checks) return;
      this.#present = null;
      this.checkProblem = errorText(e);
    }
  }

  /** What went missing there by accident: the uuids a line has, and the `docKey`s of what no line has. */
  async #lostIn(client: BridgeClientInfo, logged: WorldLog | undefined, present: Present): Promise<Set<string>> {
    const lines = Object.values(logged?.rows ?? {});
    const named = new Set(lines.flatMap((l) => l.docs));
    const missing = [...named].filter((d) => !present.uuids.has(d));
    // Without it they only read as removed.
    const losses = await this.#io.losses(this.file, worldKey(client)).catch(() => null);
    const lost = Object.values(losses?.lost ?? {}).flatMap((docs) => Object.entries(docs));
    // One that went again since is one somebody removed.
    const wentSince = (uuid: string, since: string) => lines.some((l) => l.docs.includes(uuid) && wentAt(l) > since);
    const isIn = (uuids: ReadonlySet<string>, pack: string, key: string) => [...uuids].some((uuid) => isUuidOf(uuid, pack, key));
    return new Set([
      ...missing.filter((uuid) => lost.some(([key, { pack, since }]) => isUuidOf(uuid, pack, key) && !wentSince(uuid, since))),
      ...lost.flatMap(([key, { pack }]) => (isIn(named, pack, key) || isIn(present.uuids, pack, key) ? [] : [key])),
    ]);
  }

  // ---- reading ----

  async load(): Promise<void> {
    let unread: unknown;
    try {
      const edits = this.#io.edits(this.file).catch((e) => {
        unread = e;
        throw e;
      });
      const [files] = await Promise.all([this.#io.files(this.file), edits]);
      this.files = files;
      this.edits = await edits;
      this.loadError = '';
      this.editsUnread = false;
    } catch (e) {
      this.loadError = errorText(e);
      this.editsUnread = e === unread;
    }
  }

  #context(fresh = false): Promise<IntakeContext> {
    if (fresh || !this.#ctx) {
      this.#ctx = this.#io.context(this.file).then(async (ctx) => {
        this.#plain = await this.#io.book(ctx.brew);
        this.brew = ctx.brew;
        const sources = (ctx.brew._meta as { sources?: { full?: string }[] } | undefined)?.sources;
        this.title = sources?.[0]?.full ?? '';
        this.#texts = new Map([...ctx.record].map(([id, r]) => [id, r.text]));
        return ctx;
      });
      this.#ctx.catch(() => (this.#ctx = null));
    }
    return this.#ctx;
  }

  /** The entries against the run, and the documents they become. */
  #look(ctx: IntakeContext): void {
    if (!this.files) return;
    this.entries = fileEntries(ctx, this.files.state);
    const exporter: IntakeContext['exporter'] = (brew) => {
      const built = ctx.exporter(brew);
      return { ...built, packs: applyEdits(built.packs as ExportedPack[], this.edits).packs };
    };
    this.#docs = finishedDocuments({ ...ctx, exporter }, this.files);
  }

  /** Open the page. A run that's going is left as it is; otherwise the file is read again and the page lands on the step that needs you. */
  async open(): Promise<void> {
    void this.pick.load();
    if (this.busy) return;
    this.phase = 'reading-file';
    try {
      await this.load();
      if (this.loadError) return;
      await this.#saving;
      const log = await this.#readLog();
      this.allTicked = log.all;
      this.#ticked = new Set(log.ticked);
      this.copyOfficial = !!log.copyOfficial;
      const ctx = await this.#context(true);
      // The second: a run that ended between the second read and saving what passed it.
      if (await this.#alone(() => redoUnseenCastsIn(this.file, { ctx }))) await this.load();
      if (await this.#alone(() => acceptReady(this.file, { onlyRead: true }))) await this.load();
      this.#look(ctx);
      if (!this.#opened) this.step = !this.tickedRows.length || this.todo.length ? 0 : this.look.length ? 1 : 2;
      this.#opened = true;
    } catch (e) {
      this.loadError = errorText(e);
    } finally {
      await this.#catchUp();
      this.phase = '';
    }
  }

  // ---- translating ----

  /** Ask about every ticked entry not answered yet, or changed since, then go to the step that needs the creator. */
  start = (): Promise<void> => (this.tickedRows.length ? this.#run(() => this.#translate()) : Promise.resolve());

  /** Tick the whole book, translate what isn't yet, and hold every translation against the book, also those in use already. */
  checkAll = (): Promise<void> => {
    if (this.busy) return Promise.resolve();
    this.tickAll(true);
    return this.#run(() => this.#translate(true));
  };

  /** Translate the ticked entries that have an answer again, as if for the first time, along with the rest. */
  startOver = (): Promise<void> =>
    this.#run(async () => {
      await this.#alone(() => startOver(this.file, this.#wanted));
      // Undo would put back the run as it was before.
      this.#saved(false);
      await this.#translate();
    });

  /** `start` for one entry; `again`: as if for the first time. */
  prepareOnly(row: SendRow, { again = false }: { again?: boolean } = {}): Promise<void> {
    return this.#run(async () => {
      // Set before the file is read, for an ask again made meanwhile.
      this.#only = new Set(row.records);
      this.phase = 'reading-file';
      const ctx = await this.#context(true);
      // As the file has it now: it may have more in it than `row`, or be gone.
      const records = this.rows.find((r) => r.id === row.id)?.records ?? [];
      this.#only = new Set([...records, ...[...this.#only].filter((id) => !row.records.includes(id))]);
      if (!this.#only.size) return this.#look(ctx);
      // So a request answered by hand later still counts.
      this.#askedAgain = new Set([...this.#askedAgain, ...records]);
      if (again) {
        await this.#alone(() => startOver(this.file, new Set(records)));
        this.#saved(false);
      }
      await this.#translate(false, false, ctx);
    }, row.id);
  }

  /** `read`: the file, when the caller has just read it. */
  async #translate(readAccepted = false, move = true, read?: IntakeContext): Promise<void> {
    this.phase = 'reading-file';
    const ctx = read ?? (await this.#context(true));
    await this.#alone(async () => {
      // Answers kept when the app closed before they were checked.
      await checkIntakeReplies(this.file, { ctx });
      await planIntakeRun(this.file, { ctx, only: this.#only ?? new Set([...this.#wanted, ...this.#askedAgain]) });
    });
    await this.load();
    this.#look(ctx);
    await this.#work(ctx, move, readAccepted);
  }

  /**
   * Answer, check, read again, until nothing is left to ask; then accept what nobody has to look at. A request
   * whose answer couldn't be kept doesn't hold up the others: it waits, and `problem` says why.
   * `readAccepted`: read what is in use already too, once.
   */
  async #work(ctx: IntakeContext, move: boolean, readAccepted = false): Promise<void> {
    const gaveUp = new Set<string>();
    // Each record is asked at most three times (a failed check, a second read, the creator), so this ends.
    for (;;) {
      if (!this.byHand) await this.#answer(ctx, gaveUp);
      if (this.#stop || this.halted || (this.byHand && this.waiting.length)) break;
      if (!this.byHand) await this.#readAgain(ctx, readAccepted);
      if (this.#stop || this.halted) break;
      const calls = await this.#alone(() => askFailedAgain(this.file, { ctx, wants: this.#counts }));
      await this.load();
      if (!calls) break;
    }
    // What is through goes, however the run ended.
    this.phase = 'saving';
    await this.#settle();
    this.#look(ctx);
    if (move && !this.#stop && !this.problem && !this.waiting.length) this.step = this.look.length ? 1 : 2;
  }

  /** Accept what nobody has to look at, and drop what no longer stands, so what is sent is what the page shows. */
  async #settle(): Promise<void> {
    const changed = await this.#alone(() => acceptReady(this.file, { onlyRead: !this.byHand }));
    // Undo puts back the last save, which is this one now.
    if (changed) this.#saved(false);
    await this.load();
  }

  /** Before a send: the overlay holds what the page says is set up. */
  settle = (): Promise<void> => (this.busy ? Promise.resolve() : this.#settle());

  async #ask(prompt: string): Promise<AgentAnswer> {
    const run = crypto.randomUUID();
    this.#runs.add(run);
    try {
      return await this.#io.ask({ prompt, run });
    } finally {
      this.#runs.delete(run);
    }
  }

  async #answer(ctx: IntakeContext, gaveUp: Set<string>): Promise<void> {
    const open = () => this.waiting.map((c) => c.id).filter((id) => !gaveUp.has(id));
    if (!open().length) return;
    this.phase = 'translating';
    const out = await answerWaiting({
      waiting: open,
      prompt: async (call) => {
        const meta = this.files?.calls.find((c) => c.id === call);
        if (meta) this.asking = { ...this.asking, [call]: meta.records[0]?.key.name ?? meta.label };
        return this.#prompt(call);
      },
      ask: (prompt) => this.#ask(prompt),
      keep: async (call, text, answer) => {
        await savePastedIntakeReply(this.file, call, text);
        this.used = usedLabel(answer.used) || this.used;
        await this.#check(ctx, call);
        const { [call]: _done, ...rest } = this.asking;
        this.asking = rest;
      },
      stopped: () => this.#stop,
      atOnce: this.pick.agent ? atOnceFor(this.pick.agent) : 1,
    });
    this.asking = {};
    for (const id of Object.keys(out.notKept)) gaveUp.add(id);
    if (out.stoppedBy) {
      this.problem = out.stoppedBy;
      this.halted = true;
    } else if (this.waiting.length && !this.#stop) {
      const [id, why] = Object.entries(out.notKept)[0] ?? [];
      const names = this.waiting.find((c) => c.id === id)?.records.map((r) => r.key.name) ?? [];
      this.problem ||= [why ?? "Some answers didn't come back.", ...(names.length ? [`Not translated: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}.`] : [])].join(' ');
    }
  }

  async #check(ctx: IntakeContext, call: string): Promise<void> {
    await this.#alone(async () => {
      await checkIntakeReplies(this.file, { ctx, call });
      await askFailedAgain(this.file, { ctx, wants: this.#counts });
    });
    // Undo would put back the run as it was before this answer.
    this.#saved(false);
    await this.load();
  }

  async #readAgain(ctx: IntakeContext, readAccepted: boolean): Promise<void> {
    this.phase = 'checking';
    const out = await secondReadRun(
      this.file,
      {
        ask: async (prompt) => {
          const a = await this.#ask(prompt);
          if (a.stopReason !== 'end_turn') throw new Error(`It stopped before it finished (${a.stopReason}).`);
          return a.text;
        },
        stopped: () => this.#stop,
        atOnce: this.pick.agent ? atOnceFor(this.pick.agent) : 1,
        alone: this.#alone,
        onProgress: (done, total) => (this.secondRead = total ? { done, total } : null),
      },
      { ctx, ...(readAccepted && { accepted: this.#unread }), ...(this.#only && { wants: this.#counts }) },
    );
    this.secondRead = null;
    if (out.read) this.#saved(false);
    if (out.errors.length && !this.#stop) {
      this.problem ||= out.errors[0];
      this.halted = true;
    }
    await this.load();
  }

  /** Something was saved: Undo takes back a decision only while that was the last. */
  #saved(decision: boolean): void {
    this.decided = decision;
    this.fixes.canUndo = false;
  }

  #alone = <T>(fn: () => Promise<T>): Promise<T> => {
    const mine = this.#turn.then(fn);
    this.#turn = mine.catch(() => undefined);
    return mine;
  };

  /** One thing at a time; a second press while something runs does nothing. */
  async #run(fn: () => Promise<void>, about = ''): Promise<void> {
    if (this.busy) return;
    this.running = this.problemOf = about;
    this.#stop = false;
    this.halted = false;
    this.problem = '';
    // Said of a request as it was; the run may write it again.
    this.note = '';
    this.promptMissing = false;
    this.phase = 'saving';
    try {
      await fn();
    } catch (e) {
      this.problem = errorText(e);
      await this.load();
    } finally {
      await this.#catchUp();
      this.#only = null;
      this.phase = '';
      this.running = null;
      this.stopping = false;
      this.asking = {};
      this.secondRead = null;
    }
  }

  /** Stop: answers under way are dropped and asked again on the next Start. */
  stop = async (): Promise<void> => {
    if (!this.busy) return;
    this.#stop = true;
    this.stopping = true;
    await Promise.all([...this.#runs].map((run) => this.#io.stop(run).catch(() => undefined)));
  };

  // ---- answering by hand ----

  /** `start`: the button that writes the requests, as the view it's asked from calls it. */
  async #prompt(call: string, start = this.#only ? 'Prepare' : 'Start'): Promise<string> {
    const meta = this.files?.calls.find((c) => c.id === call);
    const text = await getIntakeCallPrompt(this.file, call);
    this.promptMissing = !meta || text == null;
    if (!meta || text == null) throw new Error(`This request's file is missing. Press ${start} again.`);
    return pastePrompt(meta, promptFromCallFile(text));
  }

  async copyPrompt(call: string, start?: string): Promise<void> {
    try {
      await copyText(await this.#prompt(call, start));
      this.note = 'Copied. Paste it into a chat, then paste the whole answer here.';
    } catch (e) {
      this.note = errorText(e);
    }
  }

  async sendPrompt(call: string, provider: SendProvider, start?: string): Promise<void> {
    try {
      const prompt = await this.#prompt(call, start);
      const target = sendTarget(provider, prompt);
      if (!target.prefilled) await copyText(prompt);
      await openExternalTarget(target.url);
      this.note = target.prefilled
        ? `Opened ${target.label}. Send the message, then paste the whole answer here.`
        : `Copied. Paste it into ${target.label}, then paste the whole answer here.`;
    } catch (e) {
      this.note = errorText(e);
    }
  }

  /** `only`: its entry, to leave the other entries' requests, and the step, as they are. */
  savePaste = (call: string, text: string, { only }: { only?: SendRow } = {}): Promise<void> =>
    this.#run(async () => {
      this.phase = 'translating';
      const ctx = await this.#context();
      try {
        await savePastedIntakeReply(this.file, call, text);
      } catch (e) {
        this.pasteError = { ...this.pasteError, [call]: errorText(e) };
        return;
      }
      const { [call]: _kept, ...rest } = this.pasteError;
      this.pasteError = rest;
      this.note = '';
      const ids = this.files?.calls.find((c) => c.id === call)?.records.flatMap((r) => [r.id, ...(r.twins ?? []).map((t) => t.id)]) ?? [];
      // So an answer that fails the check is asked again, also on a page opened since the request was made.
      this.#askedAgain = new Set([...this.#askedAgain, ...ids]);
      if (only) this.#only = new Set([...only.records, ...ids]);
      await this.#check(ctx, call);
      // A request with nothing ticked in it is one entry's own, and leaves the step alone.
      await this.#work(ctx, !only && ids.some((id) => this.#wanted.has(id)));
    }, only?.id);

  // ---- looking over ----

  choose(id: string): void {
    this.picked = id;
  }

  /** Go to one entry in Look over, from anywhere on the page: to see it beside its text, and ask again. */
  openEntry(id: string): void {
    this.tab = 'all';
    this.choose(id);
    this.step = 1;
  }

  /** Save a decision at once and move to the next entry that needs a look. */
  async #decide(id: string, d: StagedDecision): Promise<void> {
    const after = this.look.filter((e) => e.id !== id);
    const at = this.look.findIndex((e) => e.id === id);
    try {
      await this.#alone(() => applyIntakeStaged(this.file, { [id]: d }));
      this.#saved(true);
      this.problem = '';
    } catch (e) {
      this.problem = errorText(e);
      if (this.running === null) this.problemOf = '';
    }
    await this.load();
    this.picked = after[Math.min(Math.max(at, 0), after.length - 1)]?.id ?? id;
  }

  looksRight = (id: string): Promise<void> => this.#decide(id, { decision: 'accept' });
  asTextOnly = (id: string): Promise<void> => this.#decide(id, { decision: 'reject' });

  /**
   * Ask for one again with what to change; the agent starts on it while the creator goes on. `only`: its entry,
   * to leave the other entries' requests and reads for later.
   */
  async askAgain(id: string, note: string, { only }: { only?: SendRow } = {}): Promise<void> {
    this.#askedAgain = new Set([...this.#askedAgain, id]);
    // Also into the run that is preparing another entry.
    if (this.#only) this.#only = new Set([...this.#only, id]);
    await this.#decide(id, { decision: 'redo', note });
    // A run under way picks it up when it gets there.
    if (this.busy) return;
    await this.#run(async () => {
      if (only) this.#only = new Set([...only.records, id]);
      const ctx = await this.#context();
      await this.#alone(() => askFailedAgain(this.file, { ctx, wants: this.#counts }));
      await this.load();
      await this.#work(ctx, false);
    }, only?.id);
  }

  undo = (): Promise<void> =>
    this.#run(async () => {
      await undoIntakeApply(this.file);
      this.#saved(false);
      await this.load();
      this.#look(await this.#context());
    });

  /** Send the ticked entries to a world. How they stand there is read after it, also when it stopped halfway. */
  send = (to: BridgeClientInfo, options: SendOptions = {}): Promise<ExportOutcome> => this.#send(to, options);

  /** `send` for one entry, ticked or not. */
  sendOnly(row: SendRow, to: BridgeClientInfo, options: SendOptions = {}): Promise<ExportOutcome> {
    return this.#send(to, options, row.id);
  }

  #target(to: BridgeClientInfo): Pick<TickedSend, 'file' | 'clientId' | 'world'> {
    return { file: this.file, clientId: to.clientId, world: worldOf(to) };
  }

  #send(to: BridgeClientInfo, options: SendOptions, only?: string): Promise<ExportOutcome> {
    return this.writing(to, only ?? '', () =>
      this.#io.send({
        clear: false,
        ...options,
        ...this.#target(to),
        ...(only !== undefined ? { ticked: new Set([only]), one: true } : { ticked: this.allTicked ? 'all' : this.#tickedIds }),
        // A module holds the book; what a GM does by hand is this world's.
        ...(!options.module && { manualSteps: this.manual }),
      }),
    );
  }

  /** Hold the book while `fn` writes some of it to a world: an entry (its row id), or the ticked ones (''). How they stand there is read after. */
  async writing<T>(to: BridgeClientInfo, about: string, fn: () => Promise<T>): Promise<T> {
    if (this.sending !== null) throw new Error("This book is being sent already. Try again when it's done.");
    // Before anything is awaited, so a second press finds it.
    this.sending = about;
    let started = false;
    try {
      await this.#saving;
      await this.settle();
      started = true;
      return await fn();
    } finally {
      this.sending = null;
      this.written++;
      if (started) {
        // What it had before may not hold, also when this stopped partway.
        this.#present = null;
        void this.checkWorld(to);
      }
    }
  }

  /** Hold the book while `fn` notes something of an entry, with nothing sent: what was compared still holds, and only the log is read again. */
  async noting(to: BridgeClientInfo, about: string, fn: () => Promise<unknown>): Promise<void> {
    if (this.sending !== null) return;
    this.sending = about;
    try {
      await fn();
    } finally {
      this.sending = null;
      await this.checkWorld(to);
    }
  }

  /** The book went to a world: one built here notes it on its run, for Build New Source and the Dashboard. */
  async sent(world: string): Promise<void> {
    if (!this.files?.state.build) return;
    try {
      const { recordFoundrySend } = await import('#lib/build-run.ts');
      await this.#alone(() => recordFoundrySend(this.file, world));
      await this.load();
    } catch {
      // The book is in Foundry; only the note on its run is missing.
    }
  }

  /** A coding agent or another window changed the run's files. While the page is busy, it's read once that's done. */
  async refresh(): Promise<void> {
    if (this.busy) {
      this.#missed = true;
      return;
    }
    await this.load();
    if (this.#ctx) this.#look(await this.#ctx);
  }

  /** Read what `refresh` was told of meanwhile. */
  async #catchUp(): Promise<void> {
    while (this.#missed) {
      this.#missed = false;
      try {
        await this.load();
        if (this.#ctx) this.#look(await this.#ctx);
      } catch (e) {
        this.problem ||= errorText(e);
      }
    }
  }
}

const pages = new Map<string, SendPage>();

/** The file's page, the same one each time, so a run goes on while the creator is elsewhere. */
export function sendPageFor(file: string): SendPage {
  let page = pages.get(file);
  if (page) return page;
  // Its own root: made inside a view, its $derived values would stop following once that view is left.
  $effect.root(() => {
    page = new SendPage(file);
  });
  // On the server a root runs nothing.
  page ??= new SendPage(file);
  pages.set(file, page);
  return page;
}

