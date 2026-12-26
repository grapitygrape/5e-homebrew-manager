/**
 * lib/state/send-page.svelte.ts — the Send to Foundry page (routes/files/foundry)
 * for one homebrew file, in three steps: Translate, Look over, Send.
 *
 * FLOW
 *   `start` writes the requests and the picked agent answers them, a few at a
 *   time. Then a fresh session reads each finished document against its text
 *   (the second read); what it calls wrong is asked again once. Every entry
 *   nobody has to look at is accepted. The rest wait at Look over, where each
 *   decision is saved at once.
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
  getIntakeCallPrompt,
  getIntakeFiles,
  openExternalTarget,
  savePastedIntakeReply,
  stopAgentRun,
  undoIntakeApply,
} from '#lib/api/index.ts';
import { copyText } from '#lib/clipboard.ts';
import {
  buildReview,
  entryState,
  finishedDocuments,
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
  type FileEntry,
} from '#lib/intake-run.ts';
import { AgentPick } from '#lib/state/agent-pick.svelte.ts';
import { runtime } from '#lib/state/runtime.svelte.ts';
import { errorText, type Obj } from '#lib/util.ts';

export const SEND_STEPS = ['Translate', 'Look over', 'Send'];

/**
 * Kinds of content that come out wrong too often to be ticked from the start.
 * The page marks them. The counts are in the runs' progress file; the mark is
 * at most 1 wrong in 30 (decided for release on December 30, 2026).
 */
export const UNTESTED_KINDS: ReadonlySet<string> = new Set<string>([]);

/** What the page calls each kind of content, in the order it lists them. */
export const KIND_NAMES: Readonly<Record<string, string>> = {
  item: 'Items',
  spell: 'Spells',
  creature: 'Creature traits and actions',
  feature: 'Class features',
  species: 'Species traits',
  background: 'Backgrounds',
  feat: 'Feats and options',
};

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

export interface KindRow {
  kind: string;
  label: string;
  total: number;
  /** Answered, checked and settled or waiting for a look. */
  done: number;
  on: boolean;
  /** One of `UNTESTED_KINDS`: the page says so. */
  untested: boolean;
}

/** What the page reads and does through; the app's own by default, a fake in tests. */
export interface SendPageIo {
  files: (file: string) => Promise<IntakeFiles>;
  context: (file: string) => Promise<IntakeContext>;
  ask: (ask: AgentAsk) => Promise<AgentAnswer>;
  stop: (run: string) => Promise<void>;
}

const appIo: SendPageIo = {
  files: getIntakeFiles,
  context: (file) => readIntakeContext(file),
  ask: (ask) => askAgent(ask),
  stop: stopAgentRun,
};

export class SendPage {
  readonly file: string;
  readonly pick: AgentPick;
  readonly #io: SendPageIo;
  readonly #untested: ReadonlySet<string>;

  step = $state(0);
  files = $state.raw<IntakeFiles | null>(null);
  loadError = $state('');
  entries = $state.raw<FileEntry[] | null>(null);
  /** The book's own name. */
  title = $state('');
  phase = $state<SendPhase>('');
  stopping = $state(false);
  /** Why the run stopped short, or what it couldn't do; empty when neither. */
  problem = $state('');
  /** The agent couldn't answer at all (not signed in, over its limit): the run ended there. */
  halted = $state(false);
  /** What the agent is on now, by request. */
  asking = $state<Record<string, string>>({});
  secondRead = $state<{ done: number; total: number } | null>(null);
  /** Kinds left out by the creator, or from the start (`UNTESTED_KINDS`). */
  off = $state<Record<string, boolean>>({});
  /** The model that answered last, as the agent named it. */
  used = $state('');

  tab = $state<'look' | 'all'>('look');
  picked = $state<string | null>(null);
  /** A decision was made in this visit, so Undo has something to put back. */
  decided = $state(false);
  pasteError = $state<Record<string, string>>({});
  note = $state('');

  #ctx: Promise<IntakeContext> | null = null;
  #texts = $state.raw<Map<string, Obj>>(new Map());
  #docs = $state.raw<Map<string, Obj>>(new Map());
  #stop = false;
  /** What reads the run's state and saves it back waits its turn here: the creator decides while a run goes on. */
  #turn: Promise<unknown> = Promise.resolve();
  #runs = new Set<string>();
  #opened = false;
  /** Entries the creator asked for again on this page: asked even when their kind is off. */
  #askedAgain = $state.raw<ReadonlySet<string>>(new Set());

  constructor(file: string, io: SendPageIo = appIo, pick: AgentPick = new AgentPick(), untested: ReadonlySet<string> = UNTESTED_KINDS) {
    this.file = file;
    this.#io = io;
    this.pick = pick;
    this.#untested = untested;
    this.off = Object.fromEntries([...untested].map((kind) => [kind, true]));
  }

  // ---- what the page shows ----

  busy = $derived(this.phase !== '');
  /** No agent to ask: the creator pastes each answer. */
  byHand = $derived.by(() => !runtime.tauri || !this.pick.agent);
  review = $derived(this.files ? buildReview(this.files) : null);
  /** The requests to answer: of the kinds left on, and for what the creator asked again. */
  waiting = $derived<IntakeCallMeta[]>(
    (this.review?.waiting ?? []).filter((c) => !this.off[c.kind] || c.records.some((r) => this.#askedAgain.has(r.id))),
  );

  list = $derived.by<SendEntry[]>(() => {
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
  look = $derived(this.list.filter((e) => e.stand === 'look'));
  ready = $derived(this.list.filter((e) => e.stand === 'ready'));
  textOnly = $derived(this.list.filter((e) => e.stand === 'text-only'));
  shown = $derived(this.tab === 'all' ? this.list : this.list.filter((e) => e.stand === 'look' || e.id === this.picked));
  current = $derived(this.list.find((e) => e.id === this.picked) ?? this.look[0] ?? (this.tab === 'all' ? this.list[0] : undefined));

  /** Something was translated before. */
  ran = $derived(this.list.length > 0);
  /** New or edited since, or never answered: what Start would ask about. */
  todo = $derived((this.entries ?? []).filter((e) => !this.off[e.kind] && (e.is !== 'same' || !this.#settled.has(e.id))));
  #settled = $derived(new Set(this.list.filter((e) => e.stand !== 'reading').map((e) => e.id)));
  /** With an answer, whether or not it has been checked against the book: what counts up while a run translates. */
  #answered = $derived(new Set(this.list.filter((e) => e.item.redo === undefined && e.item.status !== 'sent').map((e) => e.id)));

  kinds = $derived.by<KindRow[]>(() => {
    const rows = new Map<string, KindRow>();
    const done = this.busy ? this.#answered : this.#settled;
    for (const e of this.entries ?? []) {
      const row = rows.get(e.kind) ?? { kind: e.kind, label: KIND_NAMES[e.kind] ?? e.kind, total: 0, done: 0, on: !this.off[e.kind], untested: this.#untested.has(e.kind) };
      row.total++;
      if (e.is === 'same' && done.has(e.id)) row.done++;
      rows.set(e.kind, row);
    }
    const order = Object.keys(KIND_NAMES);
    return [...rows.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  });
  /** How far the run is, 0 to 100: answers first, then the second read. */
  percent = $derived.by(() => {
    if (this.phase === 'checking' && this.secondRead) return (100 * this.secondRead.done) / this.secondRead.total;
    return this.total ? (100 * this.done) / this.total : 0;
  });
  total = $derived(this.kinds.filter((k) => k.on).reduce((n, k) => n + k.total, 0));
  done = $derived(this.kinds.filter((k) => k.on).reduce((n, k) => n + k.done, 0));

  /** "Claude, Opus": who answers. */
  agentLine = $derived.by(() => {
    const model = this.pick.options?.find((o) => o.category === 'model');
    const name = model?.choices.find((c) => c.value === this.pick.setting('model'))?.name;
    return [this.pick.label, name].filter(Boolean).join(', ');
  });

  /** What the creator does by hand, by entry: what the answers left out, for the entries that go. */
  manual = $derived(
    this.ready.flatMap((e) => {
      const notes = e.item.result.leftOut
        .filter((l) => !l.assumed && typeof l.reason === 'string' && l.reason.trim())
        .map((l) => String(l.reason).trim());
      return notes.length ? [{ name: e.name, notes }] : [];
    }),
  );

  text(id: string): Paragraph[] {
    const t = this.#texts.get(id);
    return t ? recordParagraphs(t) : [];
  }

  parts(id: string): PlainPart[] {
    const doc = this.#docs.get(id);
    return doc ? plainParts(doc) : [];
  }

  // ---- reading ----

  async load(): Promise<void> {
    try {
      this.files = await this.#io.files(this.file);
      this.loadError = '';
    } catch (e) {
      this.loadError = errorText(e);
    }
  }

  #context(fresh = false): Promise<IntakeContext> {
    if (fresh || !this.#ctx) {
      this.#ctx = this.#io.context(this.file).then((ctx) => {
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
    this.#docs = finishedDocuments(ctx, this.files);
  }

  /** Open the page. A run that's going is left as it is; otherwise the file is read again and the page lands on the step that needs you. */
  async open(): Promise<void> {
    void this.pick.load();
    if (this.busy) return;
    this.phase = 'reading-file';
    try {
      await this.load();
      if (this.loadError) return;
      const ctx = await this.#context(true);
      // The second: a run that ended between the second read and saving what passed it.
      if (await this.#alone(() => redoUnseenCastsIn(this.file, { ctx }))) await this.load();
      if (await this.#alone(() => acceptReady(this.file, { onlyRead: true }))) await this.load();
      this.#look(ctx);
      if (!this.#opened) this.step = this.todo.length || !this.ran ? 0 : this.look.length ? 1 : 2;
      this.#opened = true;
    } catch (e) {
      this.loadError = errorText(e);
    } finally {
      this.phase = '';
    }
  }

  // ---- translating ----

  toggle(kind: string): void {
    this.off = { ...this.off, [kind]: !this.off[kind] };
  }

  /** The kinds asked about: those left on. */
  #kinds(): Set<string> {
    return new Set(this.kinds.filter((k) => k.on).map((k) => k.kind));
  }

  /** Whether something that came back is asked again now. */
  #wants = (id: string): boolean => {
    const kind = this.entries?.find((e) => e.id === id)?.kind;
    return !kind || !this.off[kind] || this.#askedAgain.has(id);
  };

  /** Ask about everything not answered yet, or changed since, then go to the step that needs the creator. */
  start = (): Promise<void> =>
    this.#run(async () => {
      this.phase = 'reading-file';
      const ctx = await this.#context(true);
      await this.#alone(async () => {
        // Answers kept when the app closed before they were checked.
        await checkIntakeReplies(this.file, { ctx });
        await planIntakeRun(this.file, { ctx, kinds: this.#kinds() });
      });
      await this.load();
      this.#look(ctx);
      await this.#work(ctx, true);
    });

  /**
   * Answer, check, read again, until nothing is left to ask; then accept what nobody has to look at. A request
   * whose answer couldn't be kept doesn't hold up the others: it waits, and `problem` says why.
   */
  async #work(ctx: IntakeContext, move: boolean): Promise<void> {
    const gaveUp = new Set<string>();
    // Each record is asked at most three times (a failed check, a second read, the creator), so this ends.
    for (;;) {
      if (!this.byHand) await this.#answer(ctx, gaveUp);
      if (this.#stop || this.halted || (this.byHand && this.waiting.length)) break;
      if (!this.byHand) await this.#readAgain(ctx);
      if (this.#stop || this.halted) break;
      const calls = await this.#alone(() => askFailedAgain(this.file, { ctx, wants: this.#wants }));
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
    if (changed) this.decided = false;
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
      await askFailedAgain(this.file, { ctx, wants: this.#wants });
    });
    // Undo would put back the run as it was before this answer.
    this.decided = false;
    await this.load();
  }

  async #readAgain(ctx: IntakeContext): Promise<void> {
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
      { ctx },
    );
    this.secondRead = null;
    if (out.read) this.decided = false;
    if (out.errors.length && !this.#stop) {
      this.problem ||= out.errors[0];
      this.halted = true;
    }
    await this.load();
  }

  #alone = <T>(fn: () => Promise<T>): Promise<T> => {
    const mine = this.#turn.then(fn);
    this.#turn = mine.catch(() => undefined);
    return mine;
  };

  /** One thing at a time; a second press while something runs does nothing. */
  async #run(fn: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.#stop = false;
    this.halted = false;
    this.problem = '';
    this.phase = 'saving';
    try {
      await fn();
    } catch (e) {
      this.problem = errorText(e);
      await this.load();
    } finally {
      this.phase = '';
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

  async #prompt(call: string): Promise<string> {
    const meta = this.files?.calls.find((c) => c.id === call);
    const text = await getIntakeCallPrompt(this.file, call);
    if (!meta || text == null) throw new Error("This request's file is missing. Press Start again.");
    return pastePrompt(meta, promptFromCallFile(text));
  }

  async copyPrompt(call: string): Promise<void> {
    try {
      await copyText(await this.#prompt(call));
      this.note = 'Copied. Paste it into a chat, then paste the whole answer here.';
    } catch (e) {
      this.note = errorText(e);
    }
  }

  async sendPrompt(call: string, provider: SendProvider): Promise<void> {
    try {
      const prompt = await this.#prompt(call);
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

  savePaste = (call: string, text: string): Promise<void> =>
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
      await this.#check(ctx, call);
      await this.#work(ctx, true);
    });

  // ---- looking over ----

  choose(id: string): void {
    this.picked = id;
  }

  /** Save a decision at once and move to the next entry that needs a look. */
  async #decide(id: string, d: StagedDecision): Promise<void> {
    const after = this.look.filter((e) => e.id !== id);
    const at = this.look.findIndex((e) => e.id === id);
    try {
      await this.#alone(() => applyIntakeStaged(this.file, { [id]: d }));
      this.decided = true;
      this.problem = '';
    } catch (e) {
      this.problem = errorText(e);
    }
    await this.load();
    this.picked = after[Math.min(Math.max(at, 0), after.length - 1)]?.id ?? id;
  }

  looksRight = (id: string): Promise<void> => this.#decide(id, { decision: 'accept' });
  asTextOnly = (id: string): Promise<void> => this.#decide(id, { decision: 'reject' });

  /** Ask for one again with what to change; the agent starts on it while the creator goes on. */
  async askAgain(id: string, note: string): Promise<void> {
    this.#askedAgain = new Set([...this.#askedAgain, id]);
    await this.#decide(id, { decision: 'redo', note });
    // A run under way picks it up when it gets there.
    if (this.busy) return;
    await this.#run(async () => {
      const ctx = await this.#context();
      await this.#alone(() => askFailedAgain(this.file, { ctx, wants: this.#wants }));
      await this.load();
      await this.#work(ctx, false);
    });
  }

  undo = (): Promise<void> =>
    this.#run(async () => {
      await undoIntakeApply(this.file);
      this.decided = false;
      await this.load();
      this.#look(await this.#context());
    });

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

  /** A coding agent or another window changed the run's files. */
  async refresh(): Promise<void> {
    if (this.busy) return;
    await this.load();
    if (this.#ctx) this.#look(await this.#ctx);
  }
}

const pages = new Map<string, SendPage>();

/** The file's page, the same one each time, so a run goes on while the creator is elsewhere. */
export function sendPageFor(file: string): SendPage {
  let page = pages.get(file);
  if (!page) pages.set(file, (page = new SendPage(file)));
  return page;
}

