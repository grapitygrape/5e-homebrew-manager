/**
 * lib/state/parser-controller.svelte.ts — the Homebrew Builder's state and
 * actions: the parse pipeline (collect arrays → validate → nest), full schema
 * validation, the content-link audit, editor ↔ outline navigation, and
 * load/save/deploy.
 *
 * The CodeMirror editor itself is components/parser/codemirror-host.ts; the
 * prompt and merge round trip through an AI model is parser-llm.ts.
 *
 * KEY MECHANICS
 * - Position cache: one bracket-scan over the raw text locates EVERY entity
 *   element (named or not, bookData included), keyed by type + entityIdx.
 *   Navigation, issue decorations and cursor-sync all key off it. Nodes are
 *   compared by key, never by reference ($state proxies make reference
 *   comparisons across raw/proxied nodes unreliable).
 * - Link issues: fetched from POST /api/validate after each parse, kept in a
 *   Map keyed `type:entityIdx` that is reassigned whole, never mutated.
 * - Full schema: the 5etools-utils schemas, checked as the homebrew CI checks
 *   them. Until they load, or if they can't, per-type property checks stand in.
 */
import { Text } from '@codemirror/state';
import type { Diagnostic } from '@codemirror/lint';
import {
  parseHomebrewFile,
  extractPropName,
  buildEntityPositions,
  documentKind,
  issueLocation,
  locatePointers,
  pointerLabel,
  readTypesReply,
  typesPrompt,
  convertTypes,
  isJsonPaste,
  repairJsonPaste,
  BARE_SCHEMA,
  brewFileName,
  buildNewSource,
  NEW_SOURCE_ID,
  type ParsedNode,
  type ParsedHomebrew,
  type FileWarning,
  type EntitySchema,
  type NodeLinkIssues,
  type EntityPosition,
  type DocumentKind,
  type SchemaIssue,
  type SchemaValidator,
  type MergedEntity,
  type FixScope,
} from '#lib/engine/audit/index.ts';
import { errorText, escapeHtml, formatFolderOutcome } from '#lib/util.ts';
import { loadSchemaValidator } from '#lib/schema-validator-client.ts';
import { schemaCompletionSource } from '#lib/editor/schema-completion.ts';
import { EditorHost } from '#lib/components/parser/codemirror-host.ts';
import {
  createHomebrewFile,
  deployHomebrew,
  getTypeSchema,
  homebrewRepoFolder,
  listBrewConversions,
  listBrewDrafts,
  readHomebrewFile,
  readHomebrewLibraryFile,
  readHomebrewText,
  renameBrewDrafts,
  saveBrewConversion,
  saveBrewDraft,
  saveHomebrewFile,
  toEntitySchema,
  validateFile,
} from '#lib/api/index.ts';
import {
  draftsFor,
  pendingRecords,
  renamedRecords,
  type Draft,
  type DraftRecord,
} from '#lib/engine/drafts.ts';
import {
  conversionRunId,
  replyItemCount,
  type ConversionRun,
  type ConversionRunSource,
} from '#lib/engine/conversion-runs.ts';
import { checkDisk, textChange, toLf } from './disk-sync.ts';
import { iconChange, type IconTarget } from '#lib/engine/foundry/icon-edit.ts';
import { mergeReply, recheckNote, type ParserNote } from './parser-llm.ts';
import { AgentPick, AgentStopped } from './agent-pick.svelte.ts';
import {
  agentPrompt,
  reviewedPrompt,
  type AgentImage,
} from '#lib/agent-answer.ts';
import { AgentProgress } from '#lib/agent-progress.ts';
import { watchAgentRun } from '#lib/agent-tools.ts';
import { checkedAnswer } from '#lib/checked-answer.ts';
import {
  checkReply,
  replyChanges,
  schemaLine,
  type ReplyChange,
  type ReplyCheck,
} from '#lib/reply-check.ts';
import {
  makeConvertPrompt,
  makeFixPrompt,
  type ConvertPromptResult,
} from '#lib/prompt-client.ts';

export type { ParserNote };

/** An agent run from a Builder dialog: which one, and what it is doing now. */
export interface AgentRun {
  dialog: 'fix' | 'wizard';
  phase: string;
  /** The step it is on, from its own progress ("Thinking"); '' until it says. */
  doing: string;
  /** Stop was pressed. */
  stopping: boolean;
}

/** What a dialog's agent has been asked, so it can be asked for more. */
interface AgentSession {
  /** The run's id: names the open session while there is one. */
  run: string;
  /** What it first answered, whole: with no open session, a follow-up carries it again. */
  prompt: string;
  /** Its JSON as it last stood. */
  json: string;
  images: AgentImage[];
  stopped: boolean;
}

/** "Spell, Subclass": the types a conversion carries guides for. */
const typeLabels = (types: string[]): string => {
  const all = convertTypes();
  return types
    .map((t) => all.find((x) => x.type === t)?.label ?? t)
    .join(', ');
};

/** The same types picked, in any order; null (the agent finds them) only matches null. */
const sameTypes = (a: string[] | null, b: string[] | null): boolean =>
  a === null || b === null
    ? a === b
    : a.length === b.length && a.every((t) => b.includes(t));

/** A schema issue located in the editor text. */
export interface LocatedIssue {
  html: string;
  /** The same in plain text, for a schema issue. */
  plain?: string;
  from: number;
  to: number;
}

export type SchemaStatus =
  | { state: 'loading' }
  | { state: 'ready' }
  | { state: 'fallback'; reason: string };

/** How often the open file is re-read while the window is showing. */
const DISK_POLL_MS = 3000;

export const keyOf = (n: ParsedNode): string => `${n.type}:${n.entityIdx}`;

// Display label for an entity: many types (bookData, itemGroup…) have no `name`.
export const entityLabel = (n: ParsedNode): string =>
  String(n.entity.name ?? n.entity.id ?? n.entity.source ?? '(unnamed)');

// A queued draft's records as saved; unparsable text leaves them as merged.
function settled(
  records: DraftRecord[],
  merged: string,
  saved: string,
): DraftRecord[] {
  try {
    return pendingRecords(records, JSON.parse(merged), JSON.parse(saved));
  } catch {
    return records;
  }
}

// How a draft names this object; matches brew-merge's labels.
const draftRecordOf = (n: ParsedNode): DraftRecord => ({
  prop: n.type,
  name: String(n.entity.name ?? n.entity.id ?? '(unnamed)'),
  source: typeof n.entity.source === 'string' ? n.entity.source : '',
});

// The book page, shown beside the name as in the Renderer Demo's brew summary.
export const pageOf = (n: ParsedNode): string => {
  const p = n.entity.page;
  return typeof p === 'number' || (typeof p === 'string' && p) ? String(p) : '';
};

// What the site builds an object from (`_copy` with its `_mod` and
// `_templates`, and `_versions`), one line each for the outline's tooltip.
// Empty when the object uses none of them.
export const inheritNote = (n: ParsedNode): string => {
  const e = n.entity;
  const lines: string[] = [];
  const named = (r: unknown): string => {
    const o = (r ?? {}) as Record<string, unknown>;
    return `${String(o.name ?? '(unnamed)')}${o.source ? ` (${String(o.source)})` : ''}`;
  };
  if (e._copy && typeof e._copy === 'object') {
    const copy = e._copy as Record<string, unknown>;
    lines.push(`Copies ${named(copy)}`);
    if (copy._mod && typeof copy._mod === 'object')
      lines.push(`Changes ${Object.keys(copy._mod).join(', ')}`);
    if (Array.isArray(copy._templates) && copy._templates.length)
      lines.push(`Applies ${copy._templates.map(named).join(', ')}`);
  }
  if (Array.isArray(e._versions) && e._versions.length)
    lines.push(
      `${e._versions.length} ${e._versions.length === 1 ? 'version' : 'versions'}`,
    );
  return lines.join('\n');
};

// `entries[0].type` + `Unknown type "lst".` → HTML with names in <code>.
const issueHtml = (path: string, message: string): string => {
  const msg = escapeHtml(message).replace(
    /&quot;(.*?)&quot;/g,
    '<code>$1</code>',
  );
  return path ? `<code>${escapeHtml(path)}</code>: ${msg}` : msg;
};

export class ParserController {
  // --- what's open ----------------------------------------------------------
  // The working-folder file; set once a new source is first saved.
  fileParam = $state('');
  readonly repoParam: string;
  readonly repoFile: string;
  /** ?new=1: open with the New source scaffold, when no file is asked for. */
  readonly startNew: boolean;
  fileName = $state('');
  /** Where the open file came from, for the header. */
  fileOrigin = $state('');
  /** A new source not saved yet: Save changes creates its file. */
  isNew = $state(false);
  /** The homebrew-repo folder the open working-folder file came from. */
  repoFolder = $state<string | null>(null);
  /** Show the notice that an edited repo copy stops getting the repo's updates. */
  repoWarning = $state(false);
  readonly #onCreated: (file: string) => void;
  #repoWarned = false;

  // --- parse results --------------------------------------------------------
  parsed = $state<ParsedHomebrew | null>(null);
  parseError = $state('');
  activeKey = $state('');
  /** The last successfully parsed document + its text (Validate tab, Copy fixes). */
  docRecord = $state.raw<Record<string, unknown> | null>(null);
  docText = $state('');
  /** Link issues per node key — reassigned whole after each /api/validate response. */
  linkIssues = $state(new Map<string, NodeLinkIssues>());
  linkTotals = $state<{ brokenLinks: number; linkWarnings: number } | null>(
    null,
  );
  schemaStatus = $state<SchemaStatus>({ state: 'loading' });
  /** A brew file, or a bare entry (outlined as a preview, like the Renderer Demo). */
  docKind = $state<DocumentKind>('brew');
  /** A bare entry as parsed, for the preview. */
  entry = $state.raw<unknown>(null);
  /** Schema issues outside any entity: `_meta`, the top level, or a bare entry. */
  fileIssues = $state<LocatedIssue[]>([]);
  /** Warnings outside any entity (`_meta`), e.g. a source without `colorNight`. */
  fileWarnings = $state<LocatedIssue[]>([]);

  // --- file actions ---------------------------------------------------------
  canSave = $state(false);
  dirty = $state(false);
  /** The file changed on disk while it has unsaved edits here. */
  diskChanged = $state(false);
  saving = $state(false);
  deploying = $state(false);
  // Raw: a note is replaced whole, and the merge's is compared by identity.
  note = $state.raw<ParserNote | null>(null);
  // The Homebrew wizard: text → a prompt for a model → its reply merged in;
  // JSON pasted in goes straight to the merge. The step and pasted texts are
  // kept so a reopened dialog still has them.
  dialog = $state<'wizard' | 'prose' | 'fix' | null>(null);
  wizardStep = $state(0);
  convertText = $state('');
  /** Pictures of the content, sent to the agent beside the text (desktop). */
  convertImages = $state.raw<AgentImage[]>([]);
  replyText = $state('');
  /** The types whose guides the convert prompt carries; null: the agent finds them first. */
  convertTypes = $state<string[] | null>(null);
  // Fix issues: the prompt, then the reply to review and merge in.
  fixStep = $state(0);
  /** The one object or issue Fix issues was opened for; null for the whole file. */
  fixScope = $state.raw<FixScope | null>(null);
  fixReply = $state('');
  /** What the agent wrote besides the JSON (Review, Couldn't fix…): shown, never merged. */
  fixNotes = $state('');
  replyNotes = $state('');
  /** The wizard's paste was JSON, so it went straight to the merge. */
  wizardJson = $state(false);
  /** The review step's reply came from the agent (not pasted by hand). */
  fixFromAgent = $state(false);
  replyFromAgent = $state(false);
  /** The agent's run under way, for the dialog it is for, and what it is doing now. */
  agentRun = $state<AgentRun | null>(null);
  agentError = $state<{ dialog: AgentRun['dialog']; text: string } | null>(
    null,
  );
  /** The agent Fix issues and the wizard's prompts go to (desktop only). */
  readonly agent = new AgentPick();
  // The wizard's run log (engine/conversion-runs.ts): the list shows in place
  // of the steps; a run opened from it fills the three steps again.
  wizardHistory = $state(false);
  wizardRuns = $state.raw<ConversionRun[]>([]);
  wizardRunsLoading = $state(false);
  wizardRunsError = $state('');
  /** The past run the wizard's steps were filled from, until a new one starts. */
  viewedRun = $state.raw<ConversionRun | null>(null);
  /** The prose kept for this brew's conversions (homebrew repo `_drafts`). */
  drafts = $state.raw<Draft[]>([]);

  #sessions: Partial<Record<AgentRun['dialog'], AgentSession>> = {};
  /** The session answering now. */
  #asking: AgentSession | null = null;
  #progress = new AgentProgress();
  /** The page was left while the agent worked: its session closes when it's done. */
  #left = false;

  // --- derived --------------------------------------------------------------
  isEntry = $derived(
    this.docKind === 'entry' && !this.parseError && this.docText !== '',
  );
  activeNode = $derived(
    this.parsed?.nodes.find((n) => keyOf(n) === this.activeKey) ?? null,
  );
  /** Root objects grouped by type, types in file order (both outlines). */
  groups = $derived.by((): [string, ParsedNode[]][] => {
    const map = new Map<string, ParsedNode[]>();
    for (const n of this.parsed?.roots ?? [])
      (map.get(n.type) ?? map.set(n.type, []).get(n.type)!).push(n);
    return [...map.entries()];
  });
  /** Drafts that list the object under the cursor, newest first. */
  activeDrafts = $derived.by((): Draft[] => {
    const n = this.activeNode;
    if (!n || !this.drafts.length) return [];
    return draftsFor(this.drafts, draftRecordOf(n));
  });
  // Inclusive totals: schema issues + link issues, one Errors and one Warnings number.
  totalErrors = $derived(
    (this.parsed?.totals.errors ?? 0) +
      (this.linkTotals?.brokenLinks ?? 0) +
      this.fileIssues.length,
  );
  totalWarnings = $derived(
    (this.parsed?.totals.warnings ?? 0) + (this.linkTotals?.linkWarnings ?? 0),
  );
  cleanCount = $derived.by(() => {
    if (!this.parsed) return 0;
    return this.parsed.nodes.filter(
      (n) =>
        !n.errors.length &&
        !n.warnings.length &&
        !this.linkIssues.has(keyOf(n)),
    ).length;
  });

  // --- internals ------------------------------------------------------------
  #editor: EditorHost | null = null;
  #validator: SchemaValidator | null = null;
  #schemaCache = new Map<string, EntitySchema>();
  #positions: EntityPosition[] = [];
  /** The editor text #positions was built from. */
  #positionsText = '';
  #debounce: ReturnType<typeof setTimeout> | null = null;
  #linkGen = 0; // discards stale /api/validate responses
  /** Schema issues per node key, in the same order as that node's `errors`. */
  #nodeIssues = new Map<string, LocatedIssue[]>();
  /** The editor text as last loaded or saved; null when the file can't be saved. */
  #savedDoc: Text | null = null;
  /** The disk text last seen, when it differs from #savedDoc. */
  #diskText: string | null = null;
  /** A disk version the user chose to keep their edits over. */
  #kept: string | null = null;
  #checkingDisk = false;
  #applyingDisk = false;
  /** Conversions merged since the last save, written to `_drafts` on Save. */
  #pendingDrafts: { records: DraftRecord[]; prose: string; merged: string }[] =
    [];
  /** The text the wizard's last copied prompt converted, until merged. */
  #convertedProse: string | null = null;
  /** The wizard's last prompt shown, for the run a pasted reply makes. */
  #lastPrompt = '';
  /** The last merge's note while the header still shows it, with the entries its source warnings name. */
  #mergeNote: { shown: ParserNote; undeclared: MergedEntity[] } | null = null;
  /** The wizard run under way: logged when the agent answers, again when merged. */
  #run: ConversionRun | null = null;
  /** Runs of a new source with no file yet, logged once it's created. */
  #pendingRuns: ConversionRun[] = [];

  /**
   * `file`: a homebrew-folder file name (?file=). `repo`: `<folder>/<file>` of
   * a homebrew-repo brew that isn't added yet (?repo=).
   */
  constructor(opts: {
    file: string;
    repo: string;
    startNew?: boolean;
    /** Called with the file name when a new source is first saved. */
    onCreated?: (file: string) => void;
  }) {
    this.startNew = !!opts.startNew;
    this.#onCreated = opts.onCreated ?? (() => {});
    this.fileParam = opts.file;
    this.repoParam = opts.repo;
    this.repoFile = opts.repo.slice(opts.repo.indexOf('/') + 1);
    this.fileName = this.fileParam || this.repoFile || 'Untitled.json';
    this.fileOrigin = this.fileParam
      ? 'homebrew folder'
      : this.repoFile
        ? 'homebrew repo'
        : '';
  }

  // --- editor lifecycle -----------------------------------------------------

  /** Create the editor in `parent` and open the requested file. Returns the teardown. */
  mount = (parent: HTMLElement): (() => void) => {
    this.#editor = new EditorHost(parent, {
      completions: schemaCompletionSource(() => ({
        validator: this.#validator,
        kind: this.docKind,
        defaultSource: this.#defaultSource(),
      })),
      onSave: () => {
        if (this.canSave) this.save();
        return this.canSave;
      },
      onNextIssue: this.gotoNextIssue,
      onDocChanged: (doc) => {
        if (!this.#applyingDisk)
          this.dirty = !!this.#savedDoc && !doc.eq(this.#savedDoc);
        if (this.dirty && this.repoFolder && !this.#repoWarned) {
          this.#repoWarned = true;
          this.repoWarning = true;
        }
        if (this.#debounce) clearTimeout(this.#debounce);
        this.#debounce = setTimeout(this.runParse, 300);
      },
      onSelectionChanged: () => this.#syncFromCursor(),
    });

    // The schemas take a second or two to compile; re-check what's in the
    // editor once they're in.
    loadSchemaValidator().then((s) => {
      if (s.ok) {
        this.#validator = s.validator;
        this.schemaStatus = { state: 'ready' };
      } else this.schemaStatus = { state: 'fallback', reason: s.reason };
      if (this.#editor?.doc.length) this.runParse();
    });

    this.#openRequested();

    // Pick up edits made to the file outside the app: on returning to the
    // window, and every few seconds while it's showing.
    const onFocus = () => void this.checkDisk();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void this.checkDisk();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    const poll = setInterval(onVisible, DISK_POLL_MS);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(poll);
      this.#left = true;
      if (!this.agentRun) this.#endSessions();
      this.#editor?.destroy();
      this.#editor = null;
    };
  };

  // --- changes on disk ------------------------------------------------------

  /** Re-read the open file; reload it, or ask first if there are unsaved edits. */
  checkDisk = async (): Promise<void> => {
    const editor = this.#editor;
    const saved = this.#savedDoc;
    if (!editor || !saved || !this.canSave || this.isNew || !this.fileParam)
      return;
    if (this.saving || this.#checkingDisk) return;
    this.#checkingDisk = true;
    try {
      const disk = await readHomebrewText(this.fileParam);
      // A save or another load may have landed while reading.
      if (this.saving || saved !== this.#savedDoc || editor !== this.#editor)
        return;
      const outcome = checkDisk({
        disk,
        saved: saved.toString(),
        current: editor.text(),
        dirty: this.dirty,
        kept: this.#kept,
      });
      if (outcome === 'same') return;
      this.#diskText = disk;
      if (outcome === 'reload') {
        this.#applyDisk(disk);
        this.note = {
          ok: true,
          text: `Reloaded ${this.fileName}: it changed on disk.`,
        };
      } else this.diskChanged = true;
    } catch {
      // Unreadable for now (mid-write, renamed); the next check tries again.
    } finally {
      this.#checkingDisk = false;
    }
  };

  /** Replace the editor text with the changed file. Ctrl+Z gets the edits back. */
  reloadFromDisk = (): void => {
    if (this.#diskText !== null) this.#applyDisk(this.#diskText);
  };

  /** Keep the edits here; Save will overwrite the changed file. */
  keepEdits = (): void => {
    this.#kept = this.#diskText;
    this.diskChanged = false;
  };

  #applyDisk(text: string): void {
    const editor = this.#editor;
    if (!editor) return;
    const change = textChange(editor.text(), toLf(text));
    this.#applyingDisk = true;
    try {
      if (change) editor.change(change);
    } finally {
      this.#applyingDisk = false;
    }
    this.#savedDoc = editor.doc;
    this.dirty = false;
    this.#diskText = null;
    this.#kept = null;
    this.diskChanged = false;
  }

  // Deep link: ?file=<name> loads that homebrew file into the editor,
  // ?repo=<folder>/<name> a brew from the homebrew repo. A working-folder file
  // loads as its raw text so Save keeps its formatting; if that can't be read
  // (a URL homebrew source), it loads read-only. ?new=1 alone starts a new
  // source, as the toolbar's New source button does.
  #openRequested(): void {
    const { fileParam, repoParam, repoFile } = this;
    const slash = repoParam.indexOf('/');
    const pretty = (obj: unknown) => JSON.stringify(obj, null, 2);
    const load: Promise<{ text: string; saveable: boolean }> | null = fileParam
      ? readHomebrewText(fileParam).then(
          (text) => ({ text, saveable: true }),
          async () => ({
            text: pretty(await readHomebrewFile(fileParam)),
            saveable: false,
          }),
        )
      : slash > 0
        ? readHomebrewLibraryFile(repoParam.slice(0, slash), repoFile).then(
            (obj) => ({ text: pretty(obj), saveable: false }),
          )
        : null;
    if (!load) {
      // The editor is still empty, so newSource won't ask to replace it.
      if (this.startNew) void this.newSource();
      return;
    }
    load
      .then(({ text, saveable }) => {
        const editor = this.#editor;
        if (!editor) return;
        editor.replaceAll(text);
        if (saveable) {
          this.#savedDoc = editor.doc;
          this.dirty = false;
          this.canSave = true;
          // Only a hint; a repo that can't be read just means no warning.
          homebrewRepoFolder(fileParam).then(
            (folder) => (this.repoFolder = folder),
            () => {},
          );
          void this.#loadDrafts();
        }
        this.runParse();
      })
      .catch((e) => {
        this.note = {
          ok: false,
          text: `Couldn't open ${this.fileName}: ${(e as Error).message}`,
        };
      });
  }

  /** The brew's first source id, the default for `source` in new entities. */
  #defaultSource(): string | undefined {
    const meta = this.docRecord?._meta as
      { sources?: { json?: unknown }[] } | undefined;
    const id = meta?.sources?.[0]?.json;
    return typeof id === 'string' ? id : undefined;
  }

  // --- parse pipeline -------------------------------------------------------

  runParse = async (): Promise<void> => {
    const editor = this.#editor;
    this.#linkGen++; // discard any in-flight link-check for the previous document
    editor?.clearMarks(); // stale from the last parse
    // Untrimmed: schema issue offsets index into the editor text as is.
    const text = editor?.text() ?? '';
    const raw = text.trim();
    if (!raw) {
      this.parsed = null;
      this.parseError = '';
      this.docRecord = null;
      this.docText = '';
      this.#positions = [];
      this.linkIssues = new Map();
      this.linkTotals = null;
      this.entry = null;
      this.docKind = 'brew';
      this.fileWarnings = [];
      this.#clearSchemaIssues();
      return;
    }

    let obj: unknown;
    try {
      obj = JSON.parse(raw);
    } catch (e) {
      this.parsed = null;
      this.parseError = `Invalid JSON — ${(e as Error).message}`;
      this.#positions = [];
      this.fileWarnings = [];
      this.#clearSchemaIssues();
      return;
    }
    this.parseError = '';

    // A bare entry (or array of entries): validate it and show a preview.
    this.docKind = documentKind(obj, this.#validator?.brewProps);
    if (this.docKind === 'entry') {
      this.parsed = null;
      this.docRecord = null;
      this.docText = raw;
      this.#positions = [];
      this.linkIssues = new Map();
      this.linkTotals = null;
      this.entry = obj;
      this.fileWarnings = [];
      if (this.#validator)
        this.#applySchemaIssues(
          text,
          this.#validator.validate(obj, 'entry'),
          null,
        );
      else this.#clearSchemaIssues();
      return;
    }
    this.entry = null;

    // Pre-load schemas for the types present, then parse purely. With the
    // full schema loaded, its issues replace the property checks below.
    const record = obj as Record<string, unknown>;
    this.docRecord = record;
    this.docText = raw;
    this.#recheckMergeNote(record);
    const presentTypes = Object.keys(record).filter(
      (k) => Array.isArray(record[k]) && (record[k] as unknown[]).length,
    );
    if (!this.#validator) await this.#ensureSchemas(presentTypes);
    const result = parseHomebrewFile(record, (t) =>
      this.#validator ? BARE_SCHEMA : (this.#schemaCache.get(t) ?? BARE_SCHEMA),
    );
    if (this.#validator)
      this.#applySchemaIssues(
        text,
        this.#validator.validate(record, 'brew'),
        result,
      );
    else this.#clearSchemaIssues();

    this.parsed = result;
    this.fileWarnings = this.#locateWarnings(text, result.fileWarnings);
    this.linkIssues = new Map();
    this.linkTotals = null;
    this.#positionsText = this.#editor?.text() ?? '';
    this.#positions = buildEntityPositions(this.#positionsText, result.nodes);
    this.#editor?.clearHighlight();
    this.#applyIssueDecorations();
    this.#syncFromCursor();
    this.#runLinkCheck(record);
  };

  /** Place file-level parse warnings (`_meta`) in the editor text. */
  #locateWarnings(raw: string, warnings: FileWarning[]): LocatedIssue[] {
    if (!warnings.length) return [];
    const spans = locatePointers(
      raw,
      warnings.map((w) => w.pointer),
    );
    return warnings.map((w) => {
      const span = spans.get(w.pointer);
      // Point at the source's opening brace, not the whole object.
      const from = span?.from ?? 0;
      const to = span ? span.from + 1 : Math.min(1, raw.length);
      return { html: w.html, from, to };
    });
  }

  async #ensureSchemas(types: string[]): Promise<void> {
    await Promise.all(
      types.map(async (type) => {
        if (this.#schemaCache.has(type)) return;
        try {
          const typeSchema = await getTypeSchema(type);
          this.#schemaCache.set(
            type,
            typeSchema ? toEntitySchema(typeSchema) : BARE_SCHEMA,
          );
        } catch {
          this.#schemaCache.set(type, BARE_SCHEMA);
        }
      }),
    );
  }

  // --- full schema validation -----------------------------------------------

  /**
   * Locate schema issues in the text, hand per-entity ones to their nodes
   * (replacing the property checks) and the rest to fileIssues, and underline
   * them all in the editor.
   */
  #applySchemaIssues(
    raw: string,
    issues: SchemaIssue[],
    result: ParsedHomebrew | null,
  ): void {
    const spans = locatePointers(
      raw,
      issues.map((i) => i.pointer),
    );
    const byKey = new Map<string, ParsedNode>();
    for (const n of result?.nodes ?? []) byKey.set(keyOf(n), n);
    if (result)
      for (const n of result.nodes) {
        n.errors = [];
        n.warnings = [];
      }

    const nextNode = new Map<string, LocatedIssue[]>();
    const nextFile: LocatedIssue[] = [];
    const diags: Diagnostic[] = [];
    for (const issue of issues) {
      const span = spans.get(issue.pointer);
      let from = 0;
      let to = Math.min(1, raw.length);
      if (span) {
        // Underline a key or a scalar; for a whole object or array, just its
        // name (or opening bracket), not the whole block.
        const block = raw[span.from] === '{' || raw[span.from] === '[';
        if ((issue.atKey || block) && span.keyFrom != null) {
          from = span.keyFrom;
          to = span.keyTo!;
        } else if (block) {
          from = span.from;
          to = span.from + 1;
        } else {
          from = span.from;
          to = span.to;
        }
      }
      diags.push({
        from,
        to,
        severity: 'error',
        source: 'Schema',
        message: issue.message,
      });
      const where = result ? issueLocation(issue.pointer) : null;
      const node = where && byKey.get(`${where.type}:${where.entityIdx}`);
      if (node && where) {
        const html = issueHtml(where.path, issue.message);
        node.errors.push(html);
        const k = keyOf(node);
        (nextNode.get(k) ?? nextNode.set(k, []).get(k)!).push({
          html,
          plain: schemaLine(where.path, issue.message),
          from,
          to,
        });
      } else {
        nextFile.push({
          html: issueHtml(pointerLabel(issue.pointer), issue.message),
          plain: schemaLine(pointerLabel(issue.pointer), issue.message),
          from,
          to,
        });
      }
    }
    if (result) {
      let errors = 0;
      let clean = 0;
      for (const n of result.nodes) {
        errors += n.errors.length;
        if (!n.errors.length) clean++;
      }
      // Schema issues replace the entity property checks; file-level parse
      // warnings (`_meta`) still stand.
      result.totals = {
        ...result.totals,
        errors,
        warnings: result.fileWarnings.length,
        clean,
      };
    }
    this.#nodeIssues = nextNode;
    this.fileIssues = nextFile;
    this.#editor?.showDiagnostics(diags);
  }

  #clearSchemaIssues(): void {
    this.#nodeIssues = new Map();
    this.fileIssues = [];
    this.#editor?.showDiagnostics([]);
  }

  // --- content-link audit ---------------------------------------------------
  // POST /api/validate resolves everything server-side; we consume its link
  // half (schema validation already ran locally with the same schemas, so the
  // schema half would only duplicate what's on screen).

  async #runLinkCheck(doc: Record<string, unknown>): Promise<void> {
    const gen = ++this.#linkGen;
    try {
      const body = await validateFile(doc);
      if (gen !== this.#linkGen || !this.parsed) return;

      const next = new Map<string, NodeLinkIssues>();
      for (const n of body.issues) {
        if (!n.linkErrors.length && !n.linkWarnings.length) continue;
        next.set(`${n.type}:${n.entityIdx}`, {
          type: n.type,
          entityIdx: n.entityIdx,
          errors: n.linkErrors,
          warnings: n.linkWarnings,
        });
      }
      this.linkIssues = next; // single reassignment → badges/tabs/totals all react
      this.linkTotals = {
        brokenLinks: body.totals.brokenLinks ?? 0,
        linkWarnings: body.totals.linkWarnings ?? 0,
      };
      this.#applyIssueDecorations();
      this.#editor?.showLinkMarks(this.#positions, (node) =>
        this.linkIssues.get(keyOf(node)),
      );
    } catch {
      /* link audit is best-effort — schema validation already rendered */
    }
  }

  #applyIssueDecorations(): void {
    this.#editor?.showIssueLines(this.#positions, (node) => {
      const li = this.linkIssues.get(keyOf(node));
      return {
        errors: node.errors.length + (li?.errors.length ?? 0),
        warnings: node.warnings.length + (li?.warnings.length ?? 0),
      };
    });
  }

  // --- navigation (outline ↔ editor) ----------------------------------------

  /** Select an object (and optionally one of its properties) in the editor. */
  navigateTo = (node: ParsedNode, propName?: string | null): void => {
    const k = keyOf(node);
    const cached = this.#positions.find((p) => keyOf(p.node) === k);
    if (!this.#editor || !cached) return;
    this.#editor.highlightEntity(cached.pos, cached.end, propName);
    this.activeKey = k;
  };

  /** Set a Foundry image on the object under the cursor (the dev icon picker). */
  setFoundryIcon = async (
    target: IconTarget,
    path: string,
  ): Promise<boolean> => {
    const editor = this.#editor;
    if (!editor) return false;
    // Typed since the last parse: the positions would point at old offsets.
    if (editor.text() !== this.#positionsText) await this.runParse();
    const k = this.activeKey;
    const at = this.#positions.find((p) => keyOf(p.node) === k);
    if (!at || this.#editor !== editor) return false;
    const change = iconChange(editor.text(), at.pos, target, path);
    if (!change) return false;
    editor.change(change);
    return true;
  };

  /** Select a span in the editor and bring it into view. */
  jumpTo = (from: number, to: number): void => {
    this.#editor?.select(from, to);
  };

  /** An issue row's click: the exact spot for schema issues, else the property. */
  gotoIssue = (node: ParsedNode, i: number, msg: string): void => {
    const at = this.#nodeIssues.get(keyOf(node))?.[i];
    this.navigateTo(node, at ? null : extractPropName(msg));
    if (at) this.jumpTo(at.from, at.to);
  };

  /**
   * Move to the next error or warning after the cursor, wrapping at the end
   * (Alt+E, as in the site Renderer Demo). Covers schema underlines, link
   * marks and, without the schema, the first line of each flagged object.
   */
  gotoNextIssue = (): boolean => {
    const editor = this.#editor;
    if (!editor) return false;
    const points = editor.issueStarts();
    for (const w of this.fileWarnings) points.push(w.from);
    if (!this.#validator)
      for (const { node, pos } of this.#positions)
        if (node.errors.length || node.warnings.length) points.push(pos);
    if (!points.length) return false;
    points.sort((a, b) => a - b);
    const head = editor.cursor;
    const next = points.find((p) => p > head) ?? points[0];
    this.jumpTo(next, next);
    return true;
  };

  #syncFromCursor(): void {
    const editor = this.#editor;
    if (!editor || !this.#positions.length) return;
    const cursor = editor.cursor;
    let best: ParsedNode | null = null;
    for (const { node, pos } of this.#positions) {
      if (pos <= cursor) best = node;
      else break;
    }
    if (best) this.activeKey = keyOf(best);
  }

  // --- the AI model round trip (parser-llm.ts) -----------------------------------

  /** Open Fix issues for the whole file, or for one object or issue of it. A run under way keeps the dialog. */
  openFix = (scope: FixScope | null = null): void => {
    const same = JSON.stringify(scope) === JSON.stringify(this.fixScope);
    if (!same && this.agentRun?.dialog !== 'fix') {
      this.fixScope = scope;
      this.fixStep = 0;
      this.fixReply = '';
      this.fixNotes = '';
      this.fixFromAgent = false;
      if (this.agentError?.dialog === 'fix') this.agentError = null;
      this.#endSession('fix');
    }
    this.dialog = 'fix';
  };

  /** A schema message of an object's row in the check's own words, to fix it alone. */
  issueText = (node: ParsedNode, i: number, html: string): string =>
    this.#nodeIssues.get(keyOf(node))?.[i]?.plain ??
    html.replace(/<[^>]+>/g, '');

  /** The Fix issues prompt for what's in the editor, its guides in it. Throws when there is nothing to fix. */
  fixPrompt = async (): Promise<string> => {
    if (!this.docRecord) throw new Error('The file has not parsed yet.');
    const p = await makeFixPrompt(
      {
        file: this.fileName,
        doc: this.docRecord,
        raw: this.docText,
        inHomebrew: !!this.fileParam,
        // What Validate shows; without the full schema the prompt's own checks are the same ones.
        schema: this.#validator
          ? {
              entities: (this.parsed?.nodes ?? []).flatMap((n) =>
                (this.#nodeIssues.get(keyOf(n)) ?? []).map((i) => ({
                  type: n.type,
                  entityIdx: n.entityIdx,
                  name: entityLabel(n),
                  message: i.plain ?? '',
                })),
              ),
              file: this.fileIssues.map((i) => i.plain ?? ''),
            }
          : undefined,
        only: this.fixScope ?? undefined,
      },
      true,
    );
    if (!p.problems)
      throw new Error(
        this.fixScope
          ? 'Nothing to fix here any more.'
          : 'Nothing to fix: no errors, warnings or lint failures.',
      );
    return p.text;
  };

  /**
   * The wizard's convert prompt for the pasted text: with the picked types'
   * guides in it, or (no types picked) pointing at the guides, to copy.
   */
  convertPrompt = async (): Promise<ConvertPromptResult> => {
    // A past run shows the prompt it sent, while its text and types stand.
    const seen = this.viewedRun;
    if (
      seen?.prompt &&
      seen.pasted === this.convertText &&
      seen.images === this.convertImages.length &&
      sameTypes(seen.types, this.convertTypes)
    ) {
      this.#convertedProse = this.convertText;
      return { text: seen.prompt, statusLabel: '', warnings: [] };
    }
    const result = await makeConvertPrompt(
      {
        source: this.convertText,
        file: this.fileName,
        inHomebrew: !!this.fileParam,
        doc: this.docRecord,
        images: this.convertImages.length,
      },
      this.convertTypes ?? undefined,
    );
    this.#convertedProse = this.convertText;
    this.#lastPrompt = result.text;
    return result;
  };

  /**
   * The wizard's Next from the paste: prose goes on to its prompt; JSON
   * (isJsonPaste) has nothing to convert, so it goes to the last step as the
   * reply to merge. No prose comes with it, so its merge keeps no draft.
   */
  wizardNext = (): void => {
    if (!this.convertText.trim() && !this.convertImages.length) return;
    if (!isJsonPaste(this.convertText)) {
      // This text replaced a JSON paste, whose reply and run aren't its own.
      if (this.wizardJson) {
        this.replyText = '';
        this.#run = null;
        this.viewedRun = null;
      }
      this.wizardJson = false;
      this.wizardStep = 1;
      return;
    }
    // A piece cut from a brew file goes in made whole, so the box holds what merges.
    this.replyText = repairJsonPaste(this.convertText) ?? this.convertText;
    this.replyNotes = '';
    this.replyFromAgent = false;
    this.#convertedProse = null;
    this.wizardJson = true;
    this.wizardStep = 2;
    this.#run = this.#newRun('json');
  };

  /** The wizard's step buttons: text changed since a JSON paste is taken up as Next would first. */
  wizardGo = (step: number): void => {
    if (step > 0 && this.wizardJson && this.#run?.pasted !== this.convertText)
      this.wizardNext();
    this.wizardStep = step;
  };

  /** Check content's "I'll paste in the reply": the box takes a whole reply, so the agent's notes go. */
  wizardPaste = (): void => {
    this.replyFromAgent = false;
    this.wizardJson = false;
    this.replyNotes = '';
    this.wizardStep = 2;
    this.#run = this.#newRun('pasted');
    this.#run.prompt = this.#lastPrompt;
  };

  /** Show the run log in the wizard, read fresh. */
  showWizardHistory = async (): Promise<void> => {
    this.wizardHistory = true;
    this.wizardRunsError = '';
    if (!this.fileParam) {
      this.wizardRuns = [...this.#pendingRuns].reverse();
      return;
    }
    this.wizardRunsLoading = true;
    try {
      this.wizardRuns = await listBrewConversions(this.fileParam);
    } catch (e) {
      this.wizardRunsError = errorText(e);
    } finally {
      this.wizardRunsLoading = false;
    }
  };

  /**
   * Fill the wizard's three steps from a past run and show its last one:
   * the pasted text, the types and prompt, the JSON and notes. Merging it
   * again updates that run.
   */
  openWizardRun = (run: ConversionRun): void => {
    this.viewedRun = run;
    this.convertText = run.pasted;
    this.convertImages = [];
    this.convertTypes = run.types;
    this.replyText = run.json;
    this.replyNotes = run.notes;
    this.replyFromAgent = run.source === 'agent';
    this.wizardJson = run.source === 'json';
    this.#convertedProse = run.source === 'json' ? null : run.pasted;
    this.#lastPrompt = run.prompt;
    this.agentError = run.error ? { dialog: 'wizard', text: run.error } : null;
    this.#run = { ...run };
    this.#endSession('wizard');
    if (run.source === 'agent' && run.prompt)
      this.#sessions.wizard = this.#newSession(
        reviewedPrompt(run.prompt, this.agent.takesTools),
        [],
        run.json,
      );
    this.wizardHistory = false;
    this.wizardStep = 2;
  };

  #newRun(source: ConversionRunSource): ConversionRun {
    const now = new Date();
    this.viewedRun = null;
    return {
      id: conversionRunId(now),
      at: now.toISOString(),
      source,
      pasted: this.convertText,
      images: this.convertImages.length,
      types: this.convertTypes ? [...this.convertTypes] : null,
      foundTypes: [],
      prompt: '',
      agent: '',
      reply: '',
      json: '',
      notes: '',
      error: '',
      items: 0,
      merged: false,
    };
  }

  /** "Claude Code (opus)": the agent and the model picked for it, if one was. */
  #agentName(): string {
    const model = this.agent.agent?.model || this.agent.setting('model');
    return model ? `${this.agent.label} (${model})` : this.agent.label;
  }

  /** Log a run; returns why it wasn't, else null. A new source's wait for its file. */
  async #keepRun(run: ConversionRun): Promise<string | null> {
    const copy = { ...run };
    if (!this.fileParam) {
      this.#pendingRuns = [
        ...this.#pendingRuns.filter((r) => r.id !== copy.id),
        copy,
      ];
      return null;
    }
    try {
      await saveBrewConversion(this.fileParam, copy);
      return null;
    } catch (e) {
      return `The run wasn't added to the conversion history: ${errorText(e)}`;
    }
  }

  /**
   * Run Fix issues with the agent: Review changes opens at once with the
   * run's banner, then gets the reply's JSON in its box and the notes beside.
   * The reply is tried on the file first, and what fails goes back to the
   * agent (lib/checked-answer.ts). Stopped, it goes back to the prompt.
   */
  runFix = async (prompt: string): Promise<void> => {
    this.fixStep = 1;
    this.fixReply = '';
    this.fixNotes = '';
    this.fixFromAgent = true;
    const session = this.#startSession(
      'fix',
      reviewedPrompt(prompt, this.agent.takesTools),
      [],
    );
    const finished = await this.#runAgent(
      'fix',
      session,
      `${this.agent.label} is fixing the issues`,
      async () => {
        const got = await this.#checked('fix', session);
        this.fixReply = got.json;
        this.fixNotes = got.notes;
      },
    );
    if (!finished) this.fixStep = 0;
  };

  /**
   * Run the wizard's conversion with the agent, as runFix does. With no
   * types picked, it is asked which the text holds first, and the prompt it
   * then gets carries those types' guides.
   */
  runConvert = async (prompt: string): Promise<void> => {
    this.wizardStep = 2;
    this.wizardJson = false;
    this.replyText = '';
    this.replyNotes = '';
    this.replyFromAgent = true;
    const run = this.#newRun('agent');
    run.agent = this.#agentName();
    run.prompt = prompt;
    this.#run = run;
    const images = this.convertImages;
    const session = this.#startSession('wizard', '', images);
    const finished = await this.#runAgent(
      'wizard',
      session,
      `${this.agent.label} is working on it`,
      async (say) => {
        const name = this.agent.label;
        let text = prompt;
        let types = this.convertTypes ?? [];
        if (!this.convertTypes) {
          say(`${name} is finding the types ${images.length ? 'it' : 'the text'} holds`);
          types = readTypesReply(
            await this.agent.ask(
              agentPrompt(typesPrompt(this.convertText, images.length)),
              { run: session.run, images },
            ),
          );
          run.foundTypes = types;
          text = (
            await makeConvertPrompt(
              {
                source: this.convertText,
                file: this.fileName,
                inHomebrew: !!this.fileParam,
                doc: this.docRecord,
                images: images.length,
              },
              types,
            )
          ).text;
          run.prompt = text;
        }
        say(`${name} is converting: ${typeLabels(types)}`);
        this.#convertedProse = this.convertText;
        session.prompt = reviewedPrompt(text, this.agent.takesTools);
        const got = await this.#checked('wizard', session);
        run.reply = got.replies.join('\n\n');
        this.replyText = run.json = got.json;
        this.replyNotes = run.notes = got.notes;
        run.items = replyItemCount(got.json);
      },
    );
    if (!finished) {
      // Stopped with nothing to show, so there is nothing to log.
      this.wizardStep = 1;
      this.#run = null;
      return;
    }
    if (this.agentError?.dialog === 'wizard') run.error = this.agentError.text;
    await this.#logRun(run);
  };

  /** The dialog's reply came from an agent that can be asked to change it. */
  canAskAgain = (dialog: AgentRun['dialog']): boolean =>
    this.agent.ready &&
    !this.agentRun &&
    !!this.#sessions[dialog] &&
    (dialog === 'fix' ? this.fixFromAgent : this.replyFromAgent);

  /**
   * Ask for a change to the reply under review. The agent answers with the
   * entries it changed, laid over the JSON in the box as the creator left it.
   * Resolves true when it did; a failed or stopped one leaves the box alone.
   */
  askForChange = async (
    dialog: AgentRun['dialog'],
    request: string,
  ): Promise<boolean> => {
    const session = this.#sessions[dialog];
    if (!session || !request.trim() || !this.canAskAgain(dialog)) return false;
    session.stopped = false;
    const fix = dialog === 'fix';
    const json = fix ? this.fixReply : this.replyText;
    let changed = false;
    await this.#runAgent(
      dialog,
      session,
      `${this.agent.label} is making your change`,
      async () => {
        const got = await this.#checked(dialog, session, {
          json,
          request,
          edited: json !== session.json,
        });
        const notes = [
          fix ? this.fixNotes : this.replyNotes,
          `Your change: ${request.trim()}\n${got.notes}`.trim(),
        ]
          .filter(Boolean)
          .join('\n\n');
        if (fix) {
          this.fixReply = got.json;
          this.fixNotes = notes;
        } else {
          this.replyText = got.json;
          this.replyNotes = notes;
          if (this.#run)
            this.#run = {
              ...this.#run,
              json: got.json,
              notes,
              reply: [this.#run.reply, ...got.replies].join('\n\n'),
              items: replyItemCount(got.json),
            };
        }
        changed = true;
      },
    );
    if (changed && !fix && this.#run) await this.#logRun(this.#run);
    return changed;
  };

  /** Stop the agent. What it had finished stays. */
  stopAgent = (): void => {
    const session = this.#asking;
    if (!session || !this.agentRun) return;
    session.stopped = true;
    this.agentRun.stopping = true;
    // Between two answers there is nothing to stop; the next one isn't asked.
    void this.agent.stop(session.run).catch(() => undefined);
  };

  /** Try a reply on the file as it is now (lib/reply-check.ts). */
  checkReply = (
    reply: string,
    dialog: AgentRun['dialog'] = 'wizard',
  ): Promise<ReplyCheck> =>
    checkReply(
      this.#editor?.text() ?? this.docText,
      reply,
      {
        schema: (doc) => this.#validator?.validate(doc, 'brew') ?? null,
        validate: validateFile,
      },
      dialog === 'fix' ? this.fixScope?.issue : undefined,
    );

  /** Each entry of a reply beside the one it replaces in the file. */
  replyChanges = (reply: string): ReplyChange[] =>
    replyChanges(this.#editor?.text() ?? this.docText, reply);

  /** Fix issues is done with its reply. */
  resetFix = (): void => {
    this.fixReply = '';
    this.fixNotes = '';
    this.fixFromAgent = false;
    this.fixStep = 0;
    this.fixScope = null;
    this.#endSession('fix');
  };

  #newSession(prompt: string, images: AgentImage[], json = ''): AgentSession {
    return { run: crypto.randomUUID(), prompt, json, images, stopped: false };
  }

  #startSession(
    dialog: AgentRun['dialog'],
    prompt: string,
    images: AgentImage[],
  ): AgentSession {
    this.#endSession(dialog);
    return (this.#sessions[dialog] = this.#newSession(prompt, images));
  }

  #endSession(dialog: AgentRun['dialog']): void {
    const session = this.#sessions[dialog];
    if (!session) return;
    delete this.#sessions[dialog];
    // One left open closes by itself after a while.
    void this.agent.end(session.run).catch(() => undefined);
  }

  #endSessions(): void {
    this.#endSession('fix');
    this.#endSession('wizard');
  }

  /** One checked answer from a dialog's session; why its fixing ended early shows as the dialog's error. */
  async #checked(
    dialog: AgentRun['dialog'],
    session: AgentSession,
    change?: Parameters<typeof checkedAnswer>[2],
  ) {
    const got = await checkedAnswer(
      session.prompt,
      {
        ask: async (prompt, followUp) => {
          if (session.stopped) throw new AgentStopped();
          return this.agent.ask(prompt, {
            run: session.run,
            followUp,
            images: session.images,
            keep: true,
            tools: this.agent.takesTools,
          });
        },
        check: (json) => this.checkReply(json, dialog),
        fixing: (n) =>
          this.#say(
            `${this.agent.label} is fixing ${n === 1 ? 'an error' : `${n} errors`} the check found`,
          ),
      },
      change,
    );
    session.json = got.json;
    if (got.warning) this.agentError = { dialog, text: got.warning };
    return got;
  }

  async #logRun(run: ConversionRun): Promise<void> {
    const warning = await this.#keepRun(run);
    if (warning) this.note = { ok: false, text: warning };
  }

  #say(phase: string): void {
    if (!this.agentRun) return;
    this.#progress = new AgentProgress();
    this.agentRun = { ...this.agentRun, phase, doing: '' };
  }

  /**
   * One agent run for a dialog, with what it's doing now; an error stays for
   * the dialog to show. Resolves false when it was stopped.
   */
  async #runAgent(
    dialog: AgentRun['dialog'],
    session: AgentSession,
    phase: string,
    work: (say: (phase: string) => void) => Promise<void>,
  ): Promise<boolean> {
    this.agentError = null;
    this.agentRun = { dialog, phase, doing: '', stopping: false };
    this.#progress = new AgentProgress();
    this.#asking = session;
    let unwatch = () => {};
    try {
      unwatch = await watchAgentRun(session.run, {
        progress: (e) => {
          if (this.agentRun) this.agentRun.doing = this.#progress.read(e);
        },
        tools: {
          doc: () => this.docRecord,
          check: (json) => this.checkReply(json, dialog),
        },
      });
      await work((p) => this.#say(p));
      return true;
    } catch (e) {
      if (session.stopped) return false;
      this.agentError = { dialog, text: errorText(e) };
      return true;
    } finally {
      unwatch();
      this.#asking = null;
      this.agentRun = null;
      if (this.#left) this.#endSessions();
    }
  }

  /**
   * Merge a model's reply into the editor as one undoable change. From the
   * wizard (`fromWizard`), the text its last prompt converted is kept on the
   * next Save, once: a later merge without a new prompt keeps nothing.
   */
  mergeReply = async (text: string, fromWizard = false): Promise<void> => {
    const editor = this.#editor;
    if (!editor) return;
    const { changes, note, first, records, undeclared } = mergeReply(
      editor.text(),
      text,
    );
    editor.change(changes);
    const prose = fromWizard ? this.#convertedProse : null;
    if (prose?.trim() && records.length) {
      this.#pendingDrafts.push({ records, prose, merged: editor.text() });
      this.#convertedProse = null;
    }
    if (fromWizard) {
      const warning = await this.#keepRun(this.#mergedRun(text, records.length));
      if (warning) note.warnings = [...(note.warnings ?? []), warning];
      this.#run = null;
      this.viewedRun = null;
      this.#endSession('wizard');
    }
    this.replyText = '';
    this.note = note;
    this.#mergeNote = undeclared.length ? { shown: note, undeclared } : null;

    // Parse now rather than after the debounce, then show the first entry.
    if (this.#debounce) clearTimeout(this.#debounce);
    await this.runParse();
    if (!first) return;
    const node = this.parsed?.nodes.findLast(
      (n) => n.type === first.prop && entityLabel(n) === first.name,
    );
    if (node) this.navigateTo(node);
  };

  /** Drop the last merge's source warnings that the file no longer has, as Validate reruns. */
  #recheckMergeNote(doc: unknown): void {
    const merge = this.#mergeNote;
    if (!merge) return;
    // Another action's note took its place.
    if (this.note !== merge.shown) {
      this.#mergeNote = null;
      return;
    }
    const next = recheckNote(merge.shown, merge.undeclared, doc);
    if (next === merge.shown) return;
    this.note = merge.shown = next;
  }

  /** The run a wizard merge closes: the one under way, or a pasted reply's when the text changed since. */
  #mergedRun(json: string, items: number): ConversionRun {
    let run = this.#run;
    if (!run || (run.source !== 'json' && run.pasted !== this.convertText)) {
      run = this.#newRun('pasted');
      run.prompt = this.#lastPrompt;
    }
    return { ...run, json, notes: this.replyNotes || run.notes, items, merged: true };
  }

  // --- file actions -------------------------------------------------------------

  /** Replace the editor with an empty brew (a _meta and one source) to fill in. */
  newSource = async (): Promise<void> => {
    const editor = this.#editor;
    if (!editor) return;
    const hasText = editor.text().trim() !== '';
    if (
      hasText &&
      !confirm(
        'Replace what is in the editor with a new source? Ctrl+Z undoes it.',
      )
    )
      return;
    // Not tied to an open file: Save changes creates one. Saved state is an
    // empty editor, so the scaffold counts as a change and Discard clears it.
    if (!this.fileParam) {
      this.isNew = true;
      this.canSave = true;
      this.fileOrigin = 'new file, not saved yet';
      this.#savedDoc = Text.empty;
    }
    editor.replaceAll(buildNewSource());
    editor.focus();
    this.note = {
      ok: true,
      text: `Started a new source with _meta prefilled: ${NEW_SOURCE_ID}.`,
    };
    if (this.#debounce) clearTimeout(this.#debounce);
    await this.runParse();
  };

  /**
   * Write the editor text back to the open working-folder file, or for a new
   * source, create its file, named from its first source's authors and title.
   */
  save = async (): Promise<boolean> => {
    const editor = this.#editor;
    if (!editor || !this.canSave || this.saving) return false;
    const doc = editor.doc;
    const before = this.isNew ? null : (this.#savedDoc?.toString() ?? null);
    const warnings: string[] = [];
    this.saving = true;
    try {
      if (this.isNew) warnings.push(...(await this.#create(doc.toString())));
      else await saveHomebrewFile(this.fileParam, doc.toString());
      this.#savedDoc = doc;
      this.#diskText = null;
      this.#kept = null;
      this.diskChanged = false;
      // Typing during the save leaves those edits unsaved.
      this.dirty = !!this.#editor && !this.#editor.doc.eq(doc);
      warnings.push(...(await this.#keepDrafts(before, doc.toString())));
      this.note = {
        ok: true,
        text: `Saved ${this.fileName}.`,
        warnings: warnings.length ? warnings : undefined,
      };
      // Checks that read other files (links) now see this one as saved.
      if (this.#debounce) clearTimeout(this.#debounce);
      void this.runParse();
      return true;
    } catch (e) {
      this.note = { ok: false, text: (e as Error).message };
      return false;
    } finally {
      this.saving = false;
    }
  };

  /** Create the new source's file, then log the runs held for it. Returns warnings. */
  async #create(text: string): Promise<string[]> {
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch (e) {
      throw new Error(
        `Not saved: the text is not valid JSON (${(e as Error).message})`,
      );
    }
    const name = brewFileName(doc);
    if (!name)
      throw new Error(
        'Not saved: give the first source in _meta a "full" name; the file is named after it',
      );
    await createHomebrewFile(name, text);
    this.fileParam = name;
    this.fileName = name;
    this.fileOrigin = 'homebrew folder';
    this.isNew = false;
    this.#onCreated(name);
    const runs = this.#pendingRuns;
    this.#pendingRuns = [];
    const warnings: string[] = [];
    for (const run of runs) {
      const warning = await this.#keepRun(run);
      if (warning) warnings.push(warning);
    }
    return warnings;
  }

  async #loadDrafts(): Promise<void> {
    if (!this.fileParam) return;
    try {
      this.drafts = await listBrewDrafts(this.fileParam);
    } catch {
      // No readable repo: there's just nothing to compare with.
      this.drafts = [];
    }
  }

  /**
   * After a save: write the queued conversions' prose, follow renames from
   * `before` to `after` into existing drafts, reload the list. Returns
   * warnings; the save itself already succeeded.
   */
  async #keepDrafts(before: string | null, after: string): Promise<string[]> {
    const warnings: string[] = [];
    const file = this.fileParam;
    const pending = this.#pendingDrafts;
    this.#pendingDrafts = [];
    let wrote = false;
    for (const d of pending) {
      const records = settled(d.records, d.merged, after);
      if (!records.length) continue;
      wrote = true;
      try {
        await saveBrewDraft(file, records, d.prose);
      } catch (e) {
        warnings.push(`The converted text wasn't kept: ${errorText(e)}`);
      }
    }
    let renamed = 0;
    if (before != null && this.drafts.length) {
      try {
        const renames = renamedRecords(JSON.parse(before), JSON.parse(after));
        if (renames.length) renamed = await renameBrewDrafts(file, renames);
      } catch (e) {
        // Text that isn't JSON has no records to follow.
        if (!(e instanceof SyntaxError))
          warnings.push(`Drafts weren't updated for renames: ${errorText(e)}`);
      }
    }
    if (wrote || renamed) await this.#loadDrafts();
    return warnings;
  }

  /** Put the editor back to the last save (empty, for an unsaved new source). */
  discard = (): void => {
    const editor = this.#editor;
    if (!editor || !this.dirty || !this.#savedDoc) return;
    editor.replaceAll(this.#savedDoc);
    // The merges being thrown away keep no draft.
    this.#pendingDrafts = [];
    if (this.isNew) {
      // Nothing left to save; Create new on Homebrew Files starts another.
      this.isNew = false;
      this.canSave = false;
      this.fileOrigin = '';
      this.#savedDoc = null;
      this.dirty = false;
      this.note = { ok: true, text: 'Discarded the new source.' };
      return;
    }
    this.note = { ok: true, text: 'Discarded your changes. Ctrl+Z undoes it.' };
    // If the file changed on disk meanwhile, take that version now.
    this.#kept = null;
    this.diskChanged = false;
    void this.checkDisk();
  };

  /** Save if there are changes, then copy the file to Settings' deploy folders. */
  deploy = async (): Promise<void> => {
    if (!this.canSave || this.deploying) return;
    this.deploying = true;
    try {
      if (this.dirty && !(await this.save())) return;
      const { copied, errors: errs, warnings } = await deployHomebrew(this.fileParam);
      this.note = formatFolderOutcome(
        `Deployed ${this.fileName} to`,
        copied.length,
        errs,
        'Deploy failed',
        warnings,
      );
    } catch (e) {
      this.note = { ok: false, text: errorText(e) };
    } finally {
      this.deploying = false;
    }
  };
}
