/**
 * lib/state/build-page.svelte.ts — the Build New Source page (routes/build):
 * the pasted text, the source's details, the run's files as the page reads
 * them (stage, waiting requests, failures) and the page's actions. Thin: the
 * run is lib/build-run.ts (the same steps the agent route runs), the status
 * is engine/intake/agent.ts; this keeps their results in runes.
 *
 * One action runs at a time: while `busy` is set every other action is
 * refused, so a click can't start a second operation on the same run. A run
 * has one page for as long as the app runs (`buildPageFor`), so leaving it
 * doesn't stop the agent, and coming back doesn't start a second one.
 */
import { getIntakeCallPrompt, openExternalTarget, savePastedIntakeReply } from '#lib/api/index.ts';
import {
  apiBuildIo,
  ChangeStalledError,
  acceptLoss,
  applyChange,
  applyPassageChange,
  applyRemoval,
  buildHeadings,
  checkBuild,
  discardRun,
  leaveOut,
  recordAgentRun,
  addRecordNotes,
  recordAnsweredBy,
  renameRun,
  saveAgain,
  settleNote,
  NothingChangedError,
  sourceOfFile,
  startBuild,
  startFromFile,
  type BuildIo,
  type ChangeOutcome,
  type StartInput,
} from '#lib/build-run.ts';
import {
  brewFileName,
  changePrompt,
  madeAnyway,
  oldCopies,
  type Removal,
  looseKey,
  noteKey,
  recordLabel,
  detailsFromPdfName,
  failedNote,
  fileNameProblem,
  findPassage,
  freeSourceId,
  guessSource,
  guidesForProps,
  isBookProp,
  looseNote,
  lossWaiting,
  needsLook,
  partOwner,
  pickableRecords,
  pickedRecords,
  rowKey,
  rowNotes,
  sectionAt,
  sectionPrompt,
  sourceProblems,
  summaryGroups,
  titleDoubt,
  type BuildListing,
  type BuildSource,
  type BuildState,
  type LooseNote,
  type PassageAnchor,
  type PassageAt,
  type PickableRecord,
  type RowNote,
  type UsedIds,
} from '#lib/engine/build/index.ts';
import {
  agentStatus,
  buildQueue,
  buildReview,
  DEFAULT_CALL_TOKENS,
  entryState,
  fixesWaiting,
  pastePrompt,
  promptFromCallFile,
  runSummary,
  type CreatorNote,
  type IntakeCallMeta,
  type IntakeFiles,
} from '#lib/engine/intake/index.ts';
import { readPdfFacts, type PdfRead } from '#lib/build-pdf.ts';
import {
  agentLabel,
  agentMissing,
  answerWaiting,
  atOnceFor,
  readAgentChoice,
  usedLabel,
  type AgentAnswer,
  type AgentChoice,
  type AgentId,
  type AgentSettingCategory,
  type AgentSettingOption,
} from '#lib/agent-answer.ts';
import { copyText } from '#lib/clipboard.ts';
import { runtime } from '#lib/state/runtime.svelte.ts';
import { sendTarget, type SendProvider } from '#lib/intake-send.ts';
import { errorText, plural, type Obj } from '#lib/util.ts';

export type BuildBusy =
  | ''
  | 'load'
  | 'start'
  | 'pdf'
  | 'check'
  | 'save-again'
  | 'ask-change'
  | 'change'
  | 'accept-loss'
  | 'notes'
  | 'settle'
  | 'remove'
  | 'discard'
  | 'agent';

/**
 * A change waiting its turn. Records: by list and name, with what to change
 * in each and in all of them; none is a pass over the whole file. A passage:
 * a book section marked in the book view, found again by its text when it
 * runs, as an earlier change may have moved it.
 */
export type QueuedChange =
  | {
      id: number;
      kind: 'records';
      /** Each record, with what to change in it ('' when only the change for all applies). */
      records: { prop: string; name: string; note: string }[];
      /** What to change in all of them, or in the whole file. */
      note: string;
    }
  | { id: number; kind: 'passage'; anchor: PassageAnchor; heading: string; note: string; all: string };

/** A passage the creator marked, with what to change in it. */
export interface MarkedPassage {
  anchor: PassageAnchor;
  /** Where it is, for its row: the section's headings. */
  heading: string;
  note: string;
}

/** A queued change in a line: each record with the start of its own change, then the change for all. */
export const changeLabel = (c: QueuedChange): string => {
  const short = (t: string) => (t.length > 40 ? `${t.slice(0, 39)}…` : t);
  if (c.kind === 'passage') return `Book, "${c.heading}" (${short(c.note || c.all)})`;
  if (!c.records.length) return `Whole file: ${short(c.note)}`;
  const each = c.records.map((r) => recordLabel(r.prop, r.name) + (r.note ? ` (${short(r.note)})` : '')).join(', ');
  return c.note ? `${each}; all: ${short(c.note)}` : each;
};

/** What a change was asked of, in words. */
export function askedOf(c: QueuedChange): string {
  if (c.kind === 'passage') return `the book section “${c.heading}”`;
  if (!c.records.length) return 'the whole file';
  const names = c.records.slice(0, 5).map((r) => recordLabel(r.prop, r.name));
  const more = c.records.length - names.length;
  return `${names.join(', ')}${more ? ` and ${more} more` : ''} only`;
}

/** All a creator wrote for a change, as they wrote it: each record's own, then the one for all. */
export const askedText = (c: QueuedChange): string =>
  (c.kind === 'passage' ? [c.note, c.all] : [...c.records.filter((r) => r.note).map((r) => `${recordLabel(r.prop, r.name)}: ${r.note}`), c.note]).filter(Boolean).join('\n');

/** A change the agent has answered: what was asked, and what came of it. */
export interface AskedChange {
  change: QueuedChange;
  /** What it did to the file. */
  outcome?: ChangeOutcome;
  /** It changed nothing: the agent's own words for why, '' for none. */
  said?: string;
  /** Why it didn't go through. */
  error?: string;
}

/** What the page is doing, for the progress line and for controls that wait on it. */
export const BUSY_TEXT: Record<Exclude<BuildBusy, ''>, string> = {
  load: 'Reading…',
  start: 'Reading the text and writing the first requests…',
  pdf: 'Reading the PDF…',
  check: 'Checking replies…',
  'save-again': 'Saving the Foundry version…',
  'ask-change': 'Your agent is making a change…',
  change: 'Applying the change…',
  'accept-loss': 'Accepting the loss…',
  notes: 'Finding the records the converter’s notes are about…',
  settle: 'Saving…',
  remove: 'Removing the records…',
  discard: 'Discarding the build…',
  agent: 'Your agent is answering the requests…',
};

/** The details a creator can edit; the file name has its own rule. */
export type SourceField = 'full' | 'abbreviation' | 'json' | 'author' | 'rules' | 'file';

/** A request the run waits on: its meta, and what it asks about. */
export interface WaitingRequest {
  call: IntakeCallMeta;
  names: string[];
  /** A sort or convert request (sections), not an intake one (records). */
  build: boolean;
}

export interface StripStep {
  key: 'sort' | 'convert' | 'land' | 'foundry' | 'save';
  label: string;
  state: 'done' | 'active' | 'todo';
  /** "4/9" while the step has requests. */
  progress?: string;
  /** What answered the step's requests ("Claude · Sonnet 5.5 · Thinking: High"); several, joined, when it changed. */
  answeredBy?: string;
  /** Done, but some of its sections couldn't be converted. */
  warn?: boolean;
}

/** What one request was answered with, as a line. */
const answerLine = (a: { agent: string; model?: string; thinking?: string }): string =>
  [a.agent, usedLabel(a)].filter(Boolean).join(' · ');

/** What answered `calls`, each different one once, in the order first used. */
function answeredLine(build: BuildState, calls: string[]): string | undefined {
  const lines = [...new Set(calls.flatMap((c) => (build.answeredBy?.[c] ? [answerLine(build.answeredBy[c])] : [])))];
  return lines.length ? lines.join(', then ') : undefined;
}

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

/** How many creatures lack at least one ability score. */
export function missingAbilityScores(brew: Obj): number {
  const monsters = Array.isArray(brew.monster) ? (brew.monster as Obj[]) : [];
  // A copy takes its scores from the creature it copies.
  return monsters.filter((m) => !m._copy && ABILITIES.some((a) => typeof m[a] !== 'number')).length;
}

/** The brew's Foundry copy lives beside its intake folder: `content/foundry/<file>` for `content/intake/<file>`. */
export function snapshotDirOf(intakeDir: string | undefined): string | undefined {
  return intakeDir?.replace(/([\\/])intake([\\/][^\\/]+)$/, '$1foundry$2');
}

/** A typed call size: a whole number of tokens, at least a thousand. */
const validSize = (text: string): boolean => text.trim() !== '' && Number.isInteger(Number(text)) && Number(text) >= 1000;

const STEPS: { key: StripStep['key']; label: string }[] = [
  { key: 'sort', label: 'Sort the book into sections' },
  { key: 'convert', label: "Convert what the app couldn't read" },
  { key: 'land', label: 'Write the homebrew file' },
  { key: 'foundry', label: 'Fill in Foundry details' },
  { key: 'save', label: 'Save the Foundry version' },
];

/** The page's five steps, shown together; `BuildPage.step` is the one in hand (0-based). */
export const PAGE_STEPS = ['Add your book', 'Name it', 'Convert', 'Review conversion', 'Send to Foundry'] as const;

/** The page of each run opened or started since the app did, by file. */
const live = new Map<string, BuildPage>();

/** A page that outlives the view it is made in: its own root, or its $derived values stop following once that view is left. */
export function newBuildPage(io?: BuildIo): BuildPage {
  let page: BuildPage | undefined;
  $effect.root(() => {
    page = new BuildPage(io);
  });
  // On the server a root runs nothing.
  return page ?? new BuildPage(io);
}

/** A run's page, the same one each time. One at work is as it is; else its files are read again, as they may have changed. */
export function buildPageFor(file: string, io?: BuildIo): BuildPage {
  const page = live.get(file) ?? newBuildPage(io);
  if (!page.busy) void page.open(file);
  return page;
}

export class BuildPage {
  readonly io: BuildIo;

  // ---- the input and the source form ----
  input = $state('');
  /** The PDF the run checks against, once read. Raw: its words are thousands of objects the page never looks into. */
  pdf = $state.raw<(NonNullable<StartInput['pdf']> & Pick<PdfRead, 'pages'>) | null>(null);
  /** Why the chosen file couldn't be read; the run can still start without a PDF. */
  pdfError = $state('');
  source = $state<BuildSource | null>(null);
  /** The homebrew file picked to start from, instead of a text; '' for a text. */
  picked = $state('');
  /** Tokens of records per request; the run keeps it. */
  callTokens = $state(DEFAULT_CALL_TOKENS);
  /** The size field is on "Custom", with this text typed in. */
  custom = $state(false);
  customText = $state('');
  /** The brew file's name: follows the author and title until the creator edits it. */
  file = $state('');
  /** The creator confirmed the name: nothing starts before, so a guessed title can't become the brew's by default. */
  detailsConfirmed = $state(false);
  #fileEdited = false;
  /** A run was opened here (from the address or an agent's build). */
  #opened = $state(false);
  /** The brew files in the working folder, for "a source is built once". */
  existing = $state<string[]>([]);
  /** The source ids homebrew files and official books have. */
  usedIds = $state.raw<UsedIds>(new Map());
  /** The runs in the app data, listed on an empty page to reopen. */
  runs = $state.raw<BuildListing[]>([]);

  // ---- the run, as read from disk ----
  files = $state.raw<IntakeFiles | null>(null);
  /** Section id to its heading, for the requests and failures that name sections. */
  headings = $state.raw<Record<string, string>>({});
  /** Landed creatures missing an ability score; set for a run with no PDF. */
  missingScores = $state<number | null>(null);
  /** The landed brew, to pick records from for a change. */
  brew = $state.raw<Obj | null>(null);
  /** Why the last change reply wasn't applied. */
  changeError = $state('');
  /** The last changes asked for, each with its answer, so one can be asked again. */
  asked = $state.raw<AskedChange[]>([]);
  /** What the last change did: the records and where the old file was kept. */
  lastChange = $state.raw<ChangeOutcome | null>(null);
  /** Changes asked for and not started yet, in order. */
  changeQueue = $state.raw<QueuedChange[]>([]);
  /** The change the agent is making now. */
  changing = $state.raw<QueuedChange | null>(null);
  #changeId = 0;
  #draining: Promise<void> | null = null;
  /** Waiting for the page to be free (a change waits out the step under way). */
  #whenIdle: (() => void)[] = [];
  loadError = $state('');

  busy = $state<BuildBusy>('');
  /** Only the desktop app can start the creator's agent. */
  desktop = $state(runtime.tauri);
  /** The agent that answers requests (desktop only), as saved; null until one is picked. */
  agent = $state.raw<AgentChoice | null>(null);
  /** The model and thinking settings the agent reported; null until read, empty when it has none. */
  agentOptions = $state.raw<AgentSettingOption[] | null>(null);
  readingOptions = $state(false);
  /** Why the agent's settings couldn't be read. */
  optionsError = $state('');
  /** Stop was pressed while the agent answers: the answers under way still finish. */
  stopping = $state(false);
  #stop = false;
  /** The answers under way, by the id each was asked with. */
  #asking = new Set<string>();
  /**
   * What a step of the run reads and writes through: its own questions to the agent (the second read) stop as the
   * rest do. Outside the agent's turn there is no Stop to press, so they wait for it.
   */
  #stepIo: BuildIo;
  /** Stop was pressed again: the answers under way are dropped too. */
  dropping = $state(false);
  banner = $state<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  /** Why a pasted reply wasn't kept, by call id. */
  pasteError = $state<Record<string, string>>({});

  build = $derived<BuildState | null>(this.files?.state.build ?? null);
  /** The `?file=` the address should carry: the run's file once there is one, so it can be found again. */
  address = $derived(this.build ? this.file : '');
  openRuns = $derived(this.runs.filter((r) => r.stage !== 'done'));
  doneRuns = $derived(this.runs.filter((r) => r.stage === 'done'));
  /** The homebrew files a run can start from: those with none. */
  startable = $derived(this.existing.filter((f) => !this.runs.some((r) => r.file === f)));
  /** The brew's records by list, for picking. */
  pickable = $derived(this.brew ? pickableRecords(this.brew) : []);
  stage = $derived(this.build?.stage ?? null);
  failed = $derived(this.build?.failed ?? []);
  /** What the converter said needs a person when the run started (its needs and warnings). */
  converterNotes = $derived(this.build?.converterNotes ?? []);
  /** How much of the input reached the brew, once it has landed. */
  coverage = $derived(this.build?.coverage ?? null);
  /** The run waits for the creator to accept what the brew lost. */
  lossWaiting = $derived(!!this.build && lossWaiting(this.build));
  status = $derived(this.files && this.build ? agentStatus(this.file, this.files, this.headings) : null);
  /** Records whose Foundry answer failed the checks: in the file, without that data. Not asked again by themselves. */
  foundryFailed = $derived(this.status?.failed ?? []);
  /** Each record's notes, read again with the file: a change that fixes one takes it away. */
  rows = $derived(
    this.brew
      ? rowNotes({
          brew: this.brew,
          recordNotes: this.build?.recordNotes,
          converterNotes: this.build?.converterNotes,
          // A creature's action goes on the creature's row.
          foundryFailed: this.foundryFailed.map((f) => {
            const key = this.files?.state.records[f.id]?.key;
            const owner = partOwner(key);
            return { ...f, ...(key ? { prop: key.prop } : {}), ...(owner ? { owner } : {}) };
          }),
          failed: this.failed,
          changed: this.build?.changed,
          settled: this.build?.settledNotes,
        })
      : null,
  );
  /** The converter's notes that name no record of the file, with the list each is about. */
  looseNotes = $derived<LooseNote[]>(this.rows?.loose ?? this.converterNotes.map((n) => looseNote(n)));
  #settled = $derived(new Set(this.build?.settledNotes ?? []));
  /** Whether the creator said this note is fine as it is. */
  isSettled = (key: string): boolean => this.#settled.has(key);
  /** Records a rename left behind, each with the one that took its place. */
  oldCopies = $derived(this.brew ? oldCopies(this.brew) : []);
  /** Records with something to look at. */
  needLook = $derived(this.rows ? [...this.rows.byRow.values()].filter(needsLook).length : 0);
  /**
   * The Conversion summary: the records by type, each type with the notes
   * about it and no one record (sections that didn't make it in, converter
   * notes), General first. The book's group is there whenever there's a
   * coverage to show with it.
   */
  summary = $derived(
    summaryGroups(
      this.pickable,
      [
        // One that is in the file all the same is on its record's row.
        ...this.failed.filter((f) => !this.brew || !madeAnyway(this.brew, f)).map((f) => failedNote(f, this.build?.types ?? {}, this.headings)),
        ...this.looseNotes,
        ...(this.missingScores === null
          ? []
          : [
              {
                about: 'No PDF was given',
                text: `${this.missingScores ? `${this.missingScores} ${plural(this.missingScores, 'creature')} may be missing ability scores, and tables` : 'Tables'} weren't checked against the page.`,
                ...(this.missingScores ? { tone: 'issue' as const } : {}),
              },
            ]),
      ].map((n) => (this.isSettled(looseKey(n)) ? { ...n, settled: true as const } : n)),
      this.coverage ? ['book'] : [],
    ),
  );
  /** The passages the file lost, each with the key it is settled by. */
  lostPassages = $derived(
    (this.coverage?.markdown.passages ?? []).map((passage) => {
      const key = noteKey('book', '', `missing: ${passage.first}`);
      return { passage, key, settled: this.isSettled(key) };
    }),
  );
  /** What is listed about no one record, to check or mark as fine: the types' notes and the lost passages. */
  notesNeedLook = $derived(
    this.summary.flatMap((g) => g.notes).filter((n) => !n.settled).length + this.lostPassages.filter((p) => !p.settled).length,
  );
  waiting = $derived.by<WaitingRequest[]>(() => {
    const files = this.files;
    if (!files || !this.status) return [];
    const isBuild = new Set(buildQueue(files).waiting.map((c) => c.id));
    return this.status.waiting.flatMap((w) => {
      const call = files.calls.find((c) => c.id === w.call);
      return call ? [{ call, names: w.records, build: isBuild.has(w.call) }] : [];
    });
  });
  /** The save step isn't through: it was stopped, or the app closed, while the agent read the documents again. */
  saveLeft = $derived(this.build?.stage === 'save' && !this.build.savedAt && this.build.agentRun !== undefined);
  /** Everything is answered but the Foundry version wasn't saved, and no agent is to go on with it. */
  saveFailed = $derived(this.build?.stage === 'save' && !this.build.savedAt && !this.saveLeft && !this.busy);
  /** The agent can be asked: on the desktop, one is picked with what it needs, and requests wait or its reading isn't done. */
  canAnswer = $derived(
    this.desktop && !this.busy && !!this.agent && !agentMissing(this.agent) && (this.waiting.length > 0 || this.saveLeft),
  );
  /** Requests the agent answered but whose answer wasn't kept: these need the creator. */
  needsYou = $derived(this.waiting.filter((w) => this.pasteError[w.call.id]));
  /** Replies kept and not checked yet. */
  unchecked = $derived(this.status?.unchecked.length ?? 0);
  /** What stops a run from starting; empty once it has started (the name is taken by then), and for a file there already. */
  problems = $derived(this.build || this.picked || !this.source ? [] : sourceProblems({ ...this.source, file: this.file }, this.existing, this.usedIds));
  /** A short id nothing uses, when the form's is taken. */
  freeId = $derived(!this.build && this.source ? freeSourceId(this.source.json, this.usedIds) : '');
  /** Why the homebrew folder would refuse this run's file name, while it can still be changed. */
  nameProblem = $derived(this.build && !this.build.landedAt ? fileNameProblem(this.build.source.file) : '');
  /** The run's own call size once it has one. */
  runCallTokens = $derived(this.files?.state.callTokens ?? this.files?.appCallTokens ?? DEFAULT_CALL_TOKENS);
  /** Why the typed custom size can't be used; empty when it's fine or not in use. */
  sizeProblem = $derived(this.custom && !validSize(this.customText) ? 'Enter a whole number of at least 1000 tokens.' : '');
  canStart = $derived(
    !this.busy &&
      !this.build &&
      this.detailsConfirmed &&
      !!(this.picked || this.input.trim()) &&
      !!this.source &&
      this.problems.length === 0 &&
      !this.sizeProblem,
  );
  snapshotDir = $derived(snapshotDirOf(this.files?.dir));
  /** Why the title may not be the book's own, while it can still be changed. */
  titleDoubt = $derived(this.source && !this.build && !this.picked ? titleDoubt(this.source.full) : '');
  /** A title and publisher read from the PDF's name, offered when they differ from the form's. */
  pdfDetails = $derived.by(() => {
    if (this.build || !this.pdf || !this.source) return null;
    const d = detailsFromPdfName(this.pdf.name);
    if (!d || (d.full === this.source.full && (!d.author || d.author === this.source.author))) return null;
    return d;
  });
  /**
   * The step in hand, 0 to 4: add the book, name it, convert, review the conversion, send to Foundry.
   * Converting runs on through the Foundry details; review starts once the
   * Foundry version is saved, though the file can be looked at from when it lands.
   */
  step = $derived.by<0 | 1 | 2 | 3 | 4>(() => {
    const stage = this.build?.stage;
    // Sending is next once the run is done; until then (saving, or held for a loss) the review is.
    if (stage === 'done') return 4;
    if (stage === 'save') return 3;
    if (this.build || this.detailsConfirmed) return 2;
    if (this.input.trim() && this.source) return 1;
    return 0;
  });
  /** The run's requests answered so far and in all, the build's own and the Foundry pass's. */
  requests = $derived.by(() => {
    const build = this.build;
    if (!build) return { done: 0, total: 0 };
    const calls = Object.values(build.calls);
    const intake = this.files ? runSummary(this.files) : null;
    return {
      done: calls.filter((c) => c.status !== 'sent').length + (intake?.checked ?? 0),
      total: calls.length + (intake?.calls ?? 0),
    };
  });
  /** The Foundry pass is through and its version saved: the brew can go to a world. */
  sendReady = $derived(!!this.build?.savedAt);
  /** Entries the Send to Foundry page would stop at: the creator looks at them before they go. */
  toLookAt = $derived.by(() => {
    const { files } = this;
    if (!files || !this.sendReady) return 0;
    return [...buildReview(files).items.values()].filter(
      (i) => !i.key.fix && entryState(i, files.state.records[i.id]).stand === 'look',
    ).length;
  });
  /** Entries with a fix for the homebrew file that isn't in it: a run from a file leaves them to the creator. */
  fixesWaiting = $derived(this.build?.fromFile ? fixesWaiting(this.files?.overlay) : 0);
  /** Where the brew was last sent. */
  sent = $derived(this.build?.sentToFoundry ?? null);
  /** What answered the run's requests, by stage, for Review ("Sort the book…: Claude · Opus"). */
  answeredSummary = $derived.by<{ label: string; by: string }[]>(() => {
    const build = this.build;
    if (!build) return [];
    const byStage = this.strip.flatMap((s) => (s.answeredBy ? [{ label: s.label, by: s.answeredBy }] : []));
    // A run from before each request was noted keeps only what answered last.
    if (!byStage.length && build.answeredWith) return [{ label: 'The requests', by: answerLine(build.answeredWith) }];
    return byStage;
  });
  strip = $derived.by<StripStep[]>(() => {
    const build = this.build;
    if (!build) return [];
    // A run from a homebrew file has nothing to sort, convert or write.
    const steps = build.fromFile ? STEPS.filter((s) => s.key === 'foundry' || s.key === 'save') : STEPS;
    const at = build.stage === 'done' ? steps.length : steps.findIndex((s) => s.key === build.stage);
    const requests = (kind: 'build-sort' | 'build-convert') => {
      const calls = Object.values(build.calls).filter((c) => c.kind === kind);
      return calls.length ? `${calls.filter((c) => c.status !== 'sent').length}/${calls.length}` : undefined;
    };
    const intake = this.files ? runSummary(this.files) : null;
    const progress: Partial<Record<StripStep['key'], string | undefined>> = {
      sort: requests('build-sort'),
      convert: requests('build-convert'),
      foundry: intake?.calls ? `${intake.checked}/${intake.calls}` : undefined,
    };
    const ids = (kind: string) => Object.values(build.calls).flatMap((c) => (c.kind === kind ? [c.id] : []));
    // The Foundry pass's requests are the run's other ones.
    const foundryIds = Object.keys(build.answeredBy ?? {}).filter((id) => !(id in build.calls));
    const answered: Partial<Record<StripStep['key'], string | undefined>> = {
      sort: answeredLine(build, ids('build-sort')),
      convert: answeredLine(build, ids('build-convert')),
      foundry: answeredLine(build, foundryIds),
    };
    return steps.map((s, i) => {
      const state = i < at ? 'done' : i === at ? 'active' : 'todo';
      return {
        ...s,
        state,
        ...(progress[s.key] ? { progress: progress[s.key] } : {}),
        ...(answered[s.key] ? { answeredBy: answered[s.key] } : {}),
        ...(s.key === 'convert' && state === 'done' && build.failed.length ? { warn: true } : {}),
      };
    });
  });

  constructor(io: BuildIo = apiBuildIo) {
    this.io = io;
    const { askAgent } = io;
    this.#stepIo = {
      ...io,
      ...(askAgent ? { askAgent: (prompt: string) => this.#askOnce(prompt) } : {}),
      stopped: () => this.#stop || (this.busy !== 'agent' && this.canChange),
    };
  }

  /** One question to the agent that Stop can end. */
  async #askOnce(prompt: string): Promise<AgentAnswer> {
    const run = crypto.randomUUID();
    this.#asking.add(run);
    try {
      return await this.io.askAgent!(prompt, run);
    } finally {
      this.#asking.delete(run);
    }
  }

  // ---- the source form ----

  /** Read the pasted text for the source's details (the raw text: the run handles its own repair). */
  guess(): void {
    if (!this.input.trim()) return;
    this.picked = '';
    this.source = guessSource(this.input);
    this.file = this.source.file;
    this.#fileEdited = false;
    this.detailsConfirmed = false;
  }

  /** The creator checked the details: Start can be pressed once the convert step is set. */
  confirmDetails(): void {
    if (this.build || !this.source || this.problems.length) return;
    this.detailsConfirmed = true;
  }

  /** Back to the form, before a run starts. */
  editDetails(): void {
    if (this.build || this.busy) return;
    this.detailsConfirmed = false;
  }

  /** Take the title (and publisher, if it named one) from the PDF's file name. */
  usePdfDetails(): void {
    const d = this.pdfDetails;
    if (!d || this.detailsConfirmed) return;
    this.setField('full', d.full);
    if (d.author) this.setField('author', d.author);
  }

  /** A text opened from a file replaces the input and is read for details. */
  loadText(text: string): void {
    this.input = text;
    this.guess();
  }

  /** Start from a homebrew file there already: its own details stand, so nothing is left to name. */
  pickFile = (file: string): Promise<void> =>
    this.#run('load', async () => {
      if (this.build) return;
      const [brew, { state, appCallTokens }] = await Promise.all([this.io.read(file), this.io.files(file)]);
      this.source = sourceOfFile(file, brew);
      this.callTokens = state.callTokens ?? appCallTokens ?? DEFAULT_CALL_TOKENS;
      this.file = file;
      this.input = '';
      this.pdf = null;
      this.picked = file;
      this.detailsConfirmed = true;
    });

  /** Back to the empty form, before the run starts. */
  unpickFile(): void {
    if (this.build || this.busy) return;
    this.picked = '';
    this.file = '';
    this.source = null;
    this.detailsConfirmed = false;
  }

  setField(field: SourceField, value: string): void {
    if (this.detailsConfirmed) return;
    if (field === 'file') {
      this.file = value;
      this.#fileEdited = true;
      return;
    }
    if (!this.source) return;
    if (field === 'rules') this.source.rules = value === '2024' ? '2024' : '2014';
    else this.source[field] = value;
    if ((field === 'author' || field === 'full') && !this.#fileEdited) this.file = brewFileName(this.source);
  }

  /** The size field's choice: a preset's number, or "custom". */
  chooseSize(v: string): void {
    if (v === 'custom') {
      this.custom = true;
      this.customText = String(this.callTokens);
      return;
    }
    this.custom = false;
    this.callTokens = Number(v);
  }

  /** A typed size is in use as soon as it's valid. */
  setCustomText(text: string): void {
    this.customText = text;
    if (validSize(text)) this.callTokens = Number(text);
  }

  // ---- reading the run ----

  /** The brew files in the working folder, and the runs to list. */
  async load(): Promise<void> {
    try {
      this.existing = await this.io.list();
    } catch (e) {
      this.loadError = errorText(e);
    }
    // The list is a way back in, not needed to start a run: a failure leaves it empty.
    this.runs = (await this.io.listBuilds?.().catch((): BuildListing[] => [])) ?? [];
    this.agent = (await this.io.agent?.().catch(() => null)) ?? null;
    if (!this.#opened) this.usedIds = (await this.io.sourceIds?.().catch(() => null)) ?? this.usedIds;
  }

  /**
   * Whether this page is the one for the address's `?file=` (empty: no run).
   * A page that started or opened a run belongs to that run's address only;
   * any other address gets a fresh page, so nothing of this run carries over.
   */
  shows(file: string): boolean {
    const mine = this.#opened || !!this.build;
    return file ? mine && this.file === file : !mine;
  }

  /** Read the run's files again. */
  async refresh(): Promise<void> {
    try {
      const files = await this.io.files(this.file);
      const build = files.state.build ?? null;
      // The outline is read only when something names a section. Headings are
      // cosmetic: if the kept input can't be read, sections show by id.
      const named = !!build && !build.fromFile && (buildQueue(files).waiting.length > 0 || build.failed.length > 0);
      this.headings = named ? await buildHeadings(this.file, this.io).catch((): Record<string, string> => ({})) : {};
      const brew = build?.landedAt ? await this.io.read(this.file).catch((): Obj | null => null) : null;
      this.missingScores = build?.landedAt && !build.pdf && !build.fromFile ? missingAbilityScores(brew ?? {}) : null;
      this.brew = brew;
      this.files = files;
      if (build) {
        this.source = build.source;
        this.callTokens = files.state.callTokens ?? files.appCallTokens ?? DEFAULT_CALL_TOKENS;
      }
      this.loadError = '';
    } catch (e) {
      this.loadError = errorText(e);
    }
  }

  /** Open the page on a run (`?file=`): the folder's names, then the run's files. */
  async open(file: string): Promise<void> {
    live.set(file, this);
    this.file = file;
    this.#fileEdited = true;
    this.#opened = true;
    await this.load();
    await this.refresh();
    if (!this.build) {
      if (!this.loadError && this.existing.includes(file)) await this.pickFile(file);
      return;
    }
    // A run from before the notes named their records: its input is read again for them, once. Not worth a failure.
    if (this.build?.landedAt && !this.build.recordNotes)
      await this.#run('notes', async () => {
        if (await addRecordNotes(this.file, this.io).catch(() => false)) await this.refresh();
      });
    // A run the agent was answering when the page was left carries on; one the creator stopped waits for Resume.
    // With no agent to ask any more, a save that waited for its reading goes on without.
    if (!this.canChange) await this.#readOn();
    else if (this.build?.agentRun === 'on') await this.#carryOn();
  }

  /**
   * A coding agent ran a step (lib/intake-agent.ts). A fresh page takes up a
   * build the agent starts; otherwise only this run's own file is read again.
   */
  async agentChanged(file: string, op: string): Promise<void> {
    if (this.busy) return;
    if (!this.#opened && !this.build) {
      if (op !== 'build' || this.input.trim() || this.picked) return;
      await this.open(file);
      return;
    }
    if (file === this.file) await this.refresh();
  }

  // ---- actions ----

  async #run(kind: Exclude<BuildBusy, ''>, fn: () => Promise<void>): Promise<void> {
    if (this.busy) {
      this.banner = { tone: 'warn', text: 'Another step is still running. Try again when it finishes.' };
      return;
    }
    this.busy = kind;
    this.banner = null;
    try {
      await fn();
    } catch (e) {
      this.banner = { tone: 'error', text: errorText(e) };
    } finally {
      this.busy = '';
      for (const done of this.#whenIdle.splice(0)) done();
    }
  }

  /** Read the chosen PDF. A file that can't be read clears any PDF chosen before and shows the reason; the run can still start without one. */
  readPdf = (file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<void> =>
    this.#run('pdf', async () => {
      this.pdfError = '';
      try {
        this.pdf = await readPdfFacts(new Uint8Array(await file.arrayBuffer()), file.name);
      } catch (e) {
        this.pdf = null;
        this.pdfError = errorText(e);
      }
    });

  removePdf(): void {
    if (this.busy) return;
    this.pdf = null;
    this.pdfError = '';
  }

  start = (): Promise<void> =>
    this.#run('start', async () => {
      const source = this.source;
      const { picked } = this;
      if (!source || !(picked || this.input.trim())) return;
      await this.load();
      const file = this.file.trim();
      // Before the run is on disk, so coming back to it in the meantime finds this page.
      const mine = !live.has(file);
      if (mine) live.set(file, this);
      const started = await (picked
        ? startFromFile(file, { callTokens: this.callTokens, agent: this.canChange }, this.#stepIo)
        : startBuild(
            {
              markdown: this.input,
              source: { ...source, file },
              ...(this.pdf ? { pdf: this.pdf } : {}),
              callTokens: this.callTokens,
            },
            this.io,
          )
      ).catch((e: unknown) => {
        if (mine) live.delete(file);
        throw e;
      });
      this.file = file;
      await this.load();
      await this.refresh();
      this.banner = { tone: 'ok', text: `Run started at the ${started.stage} stage.` };
    }).then(() => this.#goAhead());

  /** A step is running or changes wait: the run's files are still being written. */
  get atWork(): boolean {
    return !!this.busy || !!this.changing || this.changeQueue.length > 0;
  }

  /**
   * Take a run off the list: its folder is set aside whole, its homebrew file
   * stays. One that started from a homebrew file leaves its answers in place.
   * Refused while the run is at work, as its next save would bring part of the
   * folder back. Resolves true once it is gone.
   */
  discardBuild = async (file: string): Promise<boolean> => {
    const { setAside } = this.io;
    if (!setAside) return false;
    const open = live.get(file);
    if (this.atWork || open?.atWork) {
      this.banner = { tone: 'warn', text: 'This build is still working. Open it and press Stop, or wait for it to finish, then discard it.' };
      return false;
    }
    const listed = this.runs.find((r) => r.file === file);
    const written = open?.build?.landedAt ?? listed?.landedAt;
    const fromFile = open?.build?.fromFile ?? listed?.fromFile;
    const text = fromFile
      ? `Discard the build of “${file}”? The homebrew file and its Foundry details stay.`
      : written
        ? `Discard the build of “${file}”? The homebrew file stays, but Foundry details kept only in the build are no longer used when you send or publish it.`
        : `Discard the build of “${file}”? It hasn't written a homebrew file yet.`;
    if (!confirm(fromFile ? text : `${text} The build's folder is kept in the app data, renamed.`)) return false;
    let gone = false;
    await this.#run('discard', async () => {
      const kept = await discardRun(file, this.io);
      gone = true;
      live.delete(file);
      // A page still showing the run lets go of it, so its address doesn't come back.
      if (open) open.files = null;
      if (this.file === file) this.files = null;
      await this.load();
      this.banner = { tone: 'ok', text: `Discarded the build of ${file}.${kept ? ` Its folder is now ${kept}` : ''}` };
    });
    return gone;
  };

  /** The full check: replies kept, then the stage's next steps (the agent route's `check`). */
  check = (call?: string): Promise<void> => this.#run('check', () => this.#check(call)).then(() => this.#readOn());

  async #check(call?: string): Promise<void> {
    const out = await checkBuild(this.file, call ? { call } : {}, this.#stepIo).catch(async (e: unknown) => {
      // What it did before it failed is kept, so the page shows that.
      await this.refresh().catch(() => undefined);
      throw e;
    });
    await this.refresh();
    const note = out.did.length ? ` ${out.did.join('; ')}.` : '';
    this.banner = out.checked
      ? {
          tone: out.failed ? 'warn' : 'ok',
          text: `Checked ${out.checked} ${plural(out.checked, 'reply', 'replies')}${out.failed ? `, ${out.failed} failed` : ''}.${note}`,
        }
      : { tone: 'ok', text: `No new replies to check.${note}` };
  }

  /** Try the last save of a run once more (`saveFailed`). */
  finishSave = (): Promise<void> =>
    this.#run('save-again', async () => {
      await this.#check();
      if (this.sendReady) this.banner = { tone: 'ok', text: 'Saved the Foundry version.' };
    });

  saveAgain = (): Promise<void> =>
    this.#run('save-again', async () => {
      await saveAgain(this.file, this.io);
      await this.refresh();
      this.banner = { tone: 'ok', text: 'Saved the Foundry version again from the file as it is now.' };
    });

  /** Accept what the brew lost; the run can finish. */
  acceptLoss = (): Promise<void> =>
    this.#run('accept-loss', async () => {
      const out = await acceptLoss(this.file, this.io);
      await this.refresh();
      this.banner = { tone: 'ok', text: `Loss accepted.${out.did.length ? ` ${out.did.join('; ')}.` : ''}` };
    });

  /** Take records out of the file, with no agent. The file as it was is kept, and the Foundry version is saved again without them. */
  removeRecords = async (records: Removal[]): Promise<void> => {
    if (!records.length || this.changing || this.changeQueue.length) return;
    await this.#run('remove', async () => {
      this.changeError = '';
      try {
        this.lastChange = await applyRemoval(this.file, $state.snapshot(records), this.#stepIo);
      } catch (e) {
        this.changeError = errorText(e);
        if (e instanceof ChangeStalledError) this.lastChange = e.outcome;
      }
      await this.refresh();
    });
    await this.#carryOn();
  };

  /** A note is fine as it is, or needs a look after all. */
  settleNote = (key: string, fine: boolean): Promise<void> =>
    this.#run('settle', async () => {
      await settleNote(this.file, key, fine, this.io);
      await this.refresh();
    });

  /** Keep a pasted answer as the request's reply, then check. */
  savePaste = (call: string, text: string): Promise<void> =>
    this.#run('check', async () => {
      try {
        await savePastedIntakeReply(this.file, call, text);
      } catch (e) {
        this.pasteError[call] = `Not kept: ${errorText(e)}`;
        return;
      }
      delete this.pasteError[call];
      await this.#check(call);
    }).then(() => this.#readOn());

  /** Go on without a waiting request (one the model won't answer): its sections are listed as left out, a record's Foundry details wait for Send to Foundry. */
  leaveOut = (call: string): Promise<void> =>
    this.#run('check', async () => {
      const { names, build: sections } = this.waiting.find((w) => w.call.id === call) ?? { names: [], build: true };
      const out = await leaveOut(this.file, call, this.#stepIo);
      delete this.pasteError[call];
      await this.refresh();
      this.banner = {
        tone: 'ok',
        text: `${
          sections
            ? `Left out ${names.length} ${plural(names.length, 'section')}: ${names.join(', ')}. The run goes on without ${plural(names.length, 'it', 'them')}.`
            : `Left out the Foundry details of ${names.join(', ')}. ${plural(names.length, "It's", "They're")} in the file, and Send to Foundry can ask for them again.`
        }${out.did.length ? ` ${out.did.join('; ')}.` : ''}`,
      };
    }).then(() => (this.needsYou.length ? undefined : this.#carryOn()));

  /** Another file name for a run whose own the homebrew folder refuses; then the run goes on. */
  changeFileName = (name: string): Promise<void> =>
    this.#run('check', async () => {
      const was = this.file;
      this.file = await renameRun(was, name, this.io);
      live.delete(was);
      live.set(this.file, this);
      await this.refresh();
      await this.#check();
    }).then(() => this.#carryOn());

  // ---- answering with the creator's agent ----

  /** Pick the agent ('' for none); what was typed for the others is kept, but a model picked for one agent isn't another's. */
  async chooseAgent(id: AgentId | ''): Promise<void> {
    if (id === (this.agent?.id ?? '')) return;
    const next: AgentChoice | null = id ? { ...this.agent, id } : null;
    if (next) delete next.config;
    this.agentOptions = null;
    this.optionsError = '';
    await this.#saveAgent(next);
    // None: the creator answers by hand. A running agent finishes what it has under way.
    if (!next) {
      if (!this.stopping) await this.stopAgent();
      await this.#readOn();
      return;
    }
    // Picking an agent during a run is the go-ahead; one already answering takes the new pick from its next request.
    if (this.busy !== 'agent') await this.#goAhead();
  }

  /**
   * Read the model and thinking settings the saved agent offers. It starts
   * the agent for a moment, so the page asks once per agent picked.
   */
  async loadAgentOptions(): Promise<void> {
    const read = this.io.agentOptions;
    if (!read || !this.agent || this.agent.id === 'api' || this.readingOptions) return;
    this.readingOptions = true;
    this.optionsError = '';
    try {
      this.agentOptions = await read();
    } catch (e) {
      this.agentOptions = [];
      this.optionsError = errorText(e);
    } finally {
      this.readingOptions = false;
    }
  }

  /** Pick a value for one of the agent's settings ('' leaves it to the agent). Applies from the next request. */
  async setAgentSetting(category: AgentSettingCategory, value: string): Promise<void> {
    if (!this.agent) return;
    const config = { ...this.agent.config };
    if (value) config[category] = value;
    else delete config[category];
    const next: AgentChoice = { ...this.agent, config };
    if (!Object.keys(config).length) delete next.config;
    await this.#saveAgent(next);
  }

  /** The value picked for a setting, else the agent's own. */
  agentSetting(category: AgentSettingCategory): string {
    return this.agent?.config?.[category] ?? this.agentOptions?.find((o) => o.category === category)?.current ?? '';
  }

  /** A custom agent's command, or the API's base URL, model or how many at once. */
  async setAgentField(field: 'command' | 'baseUrl' | 'model' | 'concurrency', value: string): Promise<void> {
    if (!this.agent) return;
    const next = readAgentChoice({ ...this.agent, [field]: field === 'concurrency' ? Number(value) : value.trim() });
    if (!next || JSON.stringify(next) === JSON.stringify(this.agent)) return;
    await this.#saveAgent(next);
  }

  async #saveAgent(agent: AgentChoice | null): Promise<void> {
    try {
      await this.io.setAgent?.(agent);
      this.agent = agent;
    } catch (e) {
      this.banner = { tone: 'error', text: `The agent wasn't saved: ${errorText(e)}` };
    }
  }

  /**
   * Ask the agent for every waiting request, a few at a time, keeping and
   * checking each answer as it comes; the next stage's requests follow, so
   * one press can carry a run from sorting to Foundry.
   */
  answerWithAgent = (): Promise<void> =>
    this.#run('agent', async () => {
      const ask = this.io.askAgent;
      const agent = this.agent;
      if (!ask || !agent) return;
      this.#stop = false;
      const name = agentLabel(agent);
      const stopDone = () => {
        this.stopping = false;
        this.dropping = false;
      };
      // Its reading of the documents was stopped: it goes on there first, and that may ask some again.
      const reading = this.saveLeft;
      if (reading) await this.#check().catch((e: unknown) => {
        stopDone();
        throw e;
      });
      const out = await answerWaiting({
        waiting: () => this.waiting.map((w) => w.call.id),
        prompt: (call) => this.#prompt(call),
        ask: (prompt) => this.#askOnce(prompt),
        keep: async (call, text, answer) => {
          await savePastedIntakeReply(this.file, call, text);
          delete this.pasteError[call];
          // What answered this request, kept with the run so each stage can say so after the page is left.
          // The agent can be changed while it answers: the one picked now is the one that was asked.
          const used = {
            agent: this.agent ? agentLabel(this.agent) : name,
            ...(answer.used?.model ? { model: answer.used.model } : {}),
            ...(answer.used?.thinking ? { thinking: answer.used.thinking } : {}),
          };
          await recordAnsweredBy(this.file, call, used, this.io).catch(() => undefined);
          await this.#check(call);
        },
        // Stop, or a change asked for: it goes before the requests not yet started.
        stopped: () => this.#stop || this.changeQueue.length > 0,
        atOnce: atOnceFor(agent),
      }).finally(stopDone);
      // An agent that can't answer at all (not signed in, say) would fail again on its own: it waits for Resume.
      // Noted again after Stop too, once the answers under way are kept: theirs may have written over Stop's.
      if (out.stoppedBy || this.#stop) await recordAgentRun(this.file, 'stopped', this.io).catch(() => undefined);
      await this.refresh();
      for (const [call, why] of Object.entries(out.notKept)) this.pasteError[call] = `${name}'s answer wasn't kept: ${why}`;
      const missed = Object.keys(out.notKept).length;
      const n = out.answered.length;
      const said = [
        // Only the reading was left: what it did is said by the check.
        ...(n || !reading ? [`${name} answered ${n} ${plural(n, 'request')}.`] : []),
        ...(missed ? [`${missed} ${plural(missed, 'answer')} not kept; each request says why.`] : []),
        ...(out.stoppedBy ? [`It stopped: ${out.stoppedBy}`] : this.#stop ? ['Stopped.'] : []),
      ];
      if (said.length) this.banner = { tone: out.stoppedBy ? 'error' : missed ? 'warn' : 'ok', text: said.join(' ') };
    }).then(() => (this.canChange ? undefined : this.#readOn()));

  /**
   * Start no more requests; the ones under way finish, or with a second press
   * are dropped, and wait again. The run waits for Resume, even after the
   * page is left.
   */
  async stopAgent(): Promise<void> {
    if (this.busy === 'agent') {
      if (this.stopping) {
        this.dropping = true;
        const { stopAgentRun } = this.io;
        await Promise.all([...this.#asking].map((run) => stopAgentRun?.(run).catch(() => undefined)));
        return;
      }
      // Noted when the answers under way are kept (answerWithAgent), so no answer's save writes over it.
      this.#stop = true;
      this.stopping = true;
      return;
    }
    if (!this.build) return;
    await recordAgentRun(this.file, 'stopped', this.io).catch(() => undefined);
    await this.refresh();
  }

  /** Answer with the picked agent again after Stop (or once an API or custom agent has what it needs). */
  resumeAgent = (): Promise<void> => this.#goAhead();

  /** The creator said go: the agent answers this run from now on, starting with what waits. */
  async #goAhead(): Promise<void> {
    if (!this.build || !this.desktop || !this.agent || agentMissing(this.agent)) return;
    await recordAgentRun(this.file, 'on', this.io).catch(() => undefined);
    await this.refresh();
    await this.#carryOn();
  }

  /** A step left the save waiting on the agent's reading: the agent does it, or, with none to ask, the save goes on without. */
  async #readOn(): Promise<void> {
    if (!this.saveLeft || this.busy) return;
    if (this.canChange) await this.#carryOn();
    else await this.#run('check', () => this.#check());
  }

  /** The agent answers what waits, unless the run was stopped or something else is running. */
  async #carryOn(): Promise<void> {
    if (this.build?.agentRun !== 'on' || !this.canAnswer || !this.io.askAgent) return;
    await this.answerWithAgent();
  }

  // ---- copying a request out ----

  async #prompt(call: string): Promise<string> {
    const meta = this.files?.calls.find((c) => c.id === call);
    const text = await getIntakeCallPrompt(this.file, call);
    if (!meta || text == null) throw new Error("This request's file is missing.");
    return pastePrompt(meta, promptFromCallFile(text));
  }

  async copyPrompt(call: string): Promise<void> {
    await this.#copy(() => this.#prompt(call));
  }

  async sendPrompt(call: string, provider: SendProvider): Promise<void> {
    await this.#send(() => this.#prompt(call), provider);
  }

  async #copy(prompt: () => Promise<string>): Promise<void> {
    try {
      await copyText(await prompt());
      this.banner = { tone: 'ok', text: 'Copied. Paste it into a chat with Claude, then paste the whole answer into the box.' };
    } catch (e) {
      this.banner = { tone: 'error', text: errorText(e) };
    }
  }

  async #send(getPrompt: () => Promise<string>, provider: SendProvider): Promise<void> {
    try {
      const prompt = await getPrompt();
      const target = sendTarget(provider, prompt);
      if (!target.prefilled) await copyText(prompt);
      await openExternalTarget(target.url);
      this.banner = {
        tone: 'ok',
        text: target.prefilled
          ? `Opened ${target.label} with the prompt filled in. Send it, then paste the whole answer into the box.`
          : `Prompt copied: paste it into the new ${target.label} chat, then paste the whole answer into the box.`,
      };
    } catch (e) {
      this.banner = { tone: 'error', text: errorText(e) };
    }
  }

  // ---- changing records after the run ----

  /** The prompt asking for each picked record's change and the one for all, with the guides of their types. */
  async #changePrompt(picked: { record: PickableRecord; note: string }[], all: string): Promise<string> {
    const build = this.build;
    const brew = this.brew;
    if (!build || !brew) throw new Error('The homebrew file has not been read yet.');
    const records = pickedRecords(
      brew,
      picked.map((p) => p.record),
    );
    const guides: Record<string, string> = {};
    for (const name of guidesForProps(Object.keys(records))) guides[name] = await this.io.guide(name);
    // What's known to be wrong with each, so the agent can fix it along with the change.
    const asks = picked.map(({ record: r, note }) => ({
      prop: r.prop,
      name: r.name,
      note,
      problems: (this.notesOf(r.prop, r.name) ?? []).filter((n) => n.tone === 'issue' && !n.changed && !n.settled).map((n) => n.text),
    }));
    return changePrompt(records, asks, all, build.source, guides);
  }

  /** A record's notes, for its row. */
  notesOf(prop: string, name: string): RowNote[] | undefined {
    return this.rows?.byRow.get(rowKey(prop, name));
  }

  /** The agent can make a change: on the desktop, one is picked with what it needs. */
  get canChange(): boolean {
    return this.desktop && !!this.io.askAgent && !!this.agent && !agentMissing(this.agent);
  }

  /** The book section a marked passage is in, in the file as it is now. */
  passageAt(anchor: PassageAnchor): PassageAt | null {
    return this.brew ? findPassage(this.brew, anchor) : null;
  }

  /**
   * Add changes to the queue; the agent makes them in turn. The picked
   * records go as one change; nothing picked and no passages, with a change
   * for all, is a pass over the whole file. Each marked passage is a change
   * of its own, with the change for all too. One asked for while the agent
   * answers requests goes first: the requests under way finish, then the
   * changes, then the Foundry requests they bring, once. Resolves when the
   * queue is empty.
   */
  queueChange = (picked: { record: PickableRecord; note: string }[], all: string, passages: MarkedPassage[] = []): Promise<void> => {
    if (!this.canChange) return Promise.resolve();
    const note = all.trim();
    const next: QueuedChange[] = [];
    if (picked.length ? note || picked.some((p) => p.note.trim()) : note && !passages.length) {
      // By list and name: a change can add records, so a place in a list may not hold.
      const records = picked.map(({ record: { prop, name }, note }) => ({ prop, name, note: note.trim() }));
      next.push({ id: ++this.#changeId, kind: 'records', records, note });
    }
    for (const p of passages)
      if (p.note.trim() || note) next.push({ id: ++this.#changeId, kind: 'passage', anchor: p.anchor, heading: p.heading, note: p.note.trim(), all: note });
    if (!next.length) return Promise.resolve();
    this.changeQueue = [...this.changeQueue, ...next];
    return this.#drain();
  };

  /** A change's records as they are in the file now; null when one is gone (renamed, say), as what's left isn't what was asked. */
  recordsOf(c: QueuedChange): { record: PickableRecord; note: string }[] | null {
    if (c.kind !== 'records' || !c.records.length) return null;
    const found = c.records.flatMap((r) => {
      const record = this.pickable.find((g) => g.prop === r.prop)?.records.find((x) => x.name === r.name);
      return record ? [{ record, note: r.note }] : [];
    });
    return found.length === c.records.length ? found : null;
  }

  /** Take a change off the queue before it starts. */
  unqueueChange(id: number): void {
    this.changeQueue = this.changeQueue.filter((c) => c.id !== id);
  }

  #drain(): Promise<void> {
    this.#draining ??= (async () => {
      this.changeError = '';
      this.asked = [];
      const failures: string[] = [];
      let made = 0;
      try {
        while (this.changeQueue.length) {
          // Whatever runs (the agent's requests, a check) finishes first.
          if (this.busy) {
            await new Promise<void>((done) => this.#whenIdle.push(done));
            continue;
          }
          const [next, ...rest] = this.changeQueue;
          this.changeQueue = rest;
          this.changing = next;
          const before = this.lastChange;
          const failed = await this.#makeOne(next);
          const outcome = this.lastChange && this.lastChange !== before ? { outcome: this.lastChange } : {};
          const answer = typeof failed !== 'string' ? { said: failed.said } : failed ? { error: failed } : {};
          this.asked = [...this.asked, { change: next, ...outcome, ...answer }];
          if (typeof failed === 'string' && failed) failures.push(`${changeLabel(next)}: ${failed}`);
          else if (typeof failed === 'string') made++;
          this.changeError = failures.join('\n');
        }
      } finally {
        this.changing = null;
        this.#draining = null;
      }
      // The changed records' Foundry requests: the agent answers them, as it made the changes.
      if (made) await this.#goAhead();
    })();
    return this.#draining;
  }

  /** Ask the agent for one change and merge its answer. Why it didn't go through, what the agent `said` when it changed nothing, else ''. */
  async #makeOne(change: QueuedChange): Promise<string | { said: string }> {
    const ask = this.io.askAgent;
    const agent = this.agent;
    if (!this.canChange || !ask || !agent) return 'No agent is picked to make it.';
    if (change.kind === 'passage') return this.#makePassage(change);
    // None named: the whole file but its book text, which goes by passage.
    const picked = change.records.length
      ? change.records.flatMap((r) => {
          const hit = this.pickable.find((g) => g.prop === r.prop)?.records.find((x) => x.name === r.name);
          return hit ? [{ record: hit, note: r.note }] : [];
        })
      : this.pickable.filter((g) => !isBookProp(g.prop)).flatMap((g) => g.records.map((record) => ({ record, note: '' })));
    if (!picked.length) return 'Its records are no longer in the file.';
    const reply = await this.#ask(() => this.#changePrompt(picked, change.note));
    if (!reply.ok) return reply.why;
    // Each record's own note goes on to its Foundry request; the note for all of them is about the file.
    const notes = picked.flatMap((p) => (p.note.trim() ? [{ prop: p.record.prop, name: p.record.name, note: p.note }] : []));
    const out = await this.#applyReply(reply.text, notes);
    return out.ok ? '' : (out.unchanged ?? out.error);
  }

  /** One marked passage: its section alone goes to the agent, and its answer goes back in its place. */
  async #makePassage(change: Extract<QueuedChange, { kind: 'passage' }>): Promise<string | { said: string }> {
    const at = this.passageAt(change.anchor);
    const section = at && this.brew ? sectionAt(this.brew, at.path) : null;
    const build = this.build;
    if (!at || !section || !build) return 'The passage is no longer in the file.';
    const reply = await this.#ask(async () => {
      const guides: Record<string, string> = {};
      for (const name of guidesForProps([String(at.path[0])])) guides[name] = await this.io.guide(name);
      return sectionPrompt(section, change.note, change.all, build.source, guides);
    });
    if (!reply.ok) return reply.why;
    const out = await this.#applyReply(reply.text, [], at.path);
    return out.ok ? '' : (out.unchanged ?? out.error);
  }

  /** Ask the agent; its whole answer, or why there is none (nothing was changed). */
  async #ask(prompt: () => Promise<string>): Promise<{ ok: true; text: string } | { ok: false; why: string }> {
    const ask = this.io.askAgent!;
    const agent = this.agent!;
    let reply: string | null = null;
    let why = '';
    await this.#run('ask-change', async () => {
      const text = await prompt();
      try {
        const answer = await ask(text);
        if (answer.stopReason === 'end_turn') reply = answer.text;
        else why = `${agentLabel(agent)} stopped before it finished (${answer.stopReason}). Nothing was changed.`;
      } catch (e) {
        why = `${agentLabel(agent)} couldn't answer: ${errorText(e)}. Nothing was changed.`;
      }
    });
    if (reply == null) return { ok: false, why: why || (this.banner?.text ?? 'It could not be asked.') };
    return { ok: true, text: reply };
  }

  /** Merge a reply into the file; the run goes back to the Foundry stage. True when it was applied. */
  applyChange = async (reply: string): Promise<boolean> => {
    this.lastChange = null;
    const out = await this.#applyReply(reply);
    this.changeError = out.ok ? '' : out.error;
    if (out.ok) await this.#carryOn();
    return out.ok;
  };

  /** `path`: a book section's place, for an answer that is that one section. */
  async #applyReply(
    reply: string,
    notes: CreatorNote[] = [],
    path?: (string | number)[],
  ): Promise<{ ok: true } | { ok: false; error: string; unchanged?: { said: string } }> {
    let result: { ok: true } | { ok: false; error: string; unchanged?: { said: string } } = { ok: false, error: '' };
    await this.#run('change', async () => {
      let out: ChangeOutcome;
      try {
        out = path ? await applyPassageChange(this.file, reply, path, this.#stepIo, notes) : await applyChange(this.file, reply, this.#stepIo, notes);
      } catch (e) {
        result = { ok: false, error: errorText(e), ...(e instanceof NothingChangedError ? { unchanged: { said: e.said } } : {}) };
        // The file was written but the Foundry pass didn't restart: show what was done, and the run as it is.
        if (e instanceof ChangeStalledError) {
          this.lastChange = e.outcome;
          await this.refresh();
          // The card may be gone by now (the run left Done), so the error goes in the banner too.
          this.banner = { tone: 'error', text: errorText(e) };
        }
        return;
      }
      result = { ok: true };
      this.lastChange = out;
      await this.refresh();
      const part = (verb: string, list: string[]) => (list.length ? [`${verb} ${list.length} ${plural(list.length, 'record')}: ${list.join(', ')}.`] : []);
      this.banner = {
        tone: out.warnings.length ? 'warn' : 'ok',
        text: [
          ...part('Replaced', out.replaced),
          ...part('Added', out.added),
          ...part('Removed', (out.removed ?? []).map((r) => r.name)),
          ...out.warnings,
          `The file as it was is kept at ${out.backup}.`,
          ...(this.stage === 'done' ? [] : ['The Foundry data is being asked again.']),
        ].join(' '),
      };
    });
    // Refused because another step runs: the banner says so.
    if (!result.ok && !result.error) result = { ok: false, error: this.banner?.text ?? 'Another step is still running.' };
    return result;
  }
}
