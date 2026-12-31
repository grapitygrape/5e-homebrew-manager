/**
 * lib/state/parser-controller.svelte.ts — the Homebrew Builder's state and
 * actions: the parse pipeline (collect arrays → validate → nest), full schema
 * validation, the content-link audit, editor ↔ outline navigation, and
 * load/save/deploy.
 *
 * The CodeMirror editor itself is components/parser/codemirror-host.ts. The
 * dialogs that go through an AI model have their own state: Fix issues
 * (parser-fix.svelte.ts), the conversion wizard (parser-wizard.svelte.ts) and
 * the agent both can ask (parser-agent-runs.svelte.ts). Merging a reply is
 * here, over parser-llm.ts, as it edits the open file.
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
import { ChangeSet, Text } from '@codemirror/state';
import type { Diagnostic } from '@codemirror/lint';
import {
  parseHomebrewFile,
  extractPropName,
  buildEntityPositions,
  documentKind,
  issueLocation,
  locatePointers,
  pointerLabel,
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
  listBrewDrafts,
  readHomebrewFile,
  readHomebrewLibraryFile,
  readHomebrewText,
  renameBrewDrafts,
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
import { checkDisk, textChange, toLf } from './disk-sync.ts';
import { iconChange, type IconTarget } from '#lib/engine/foundry/icon-edit.ts';
import {
  planFields,
  type FieldSet,
  type FieldsPlan,
  type RecordRef,
} from '#lib/engine/foundry/json-edit.ts';
import type { FieldsEditor } from './foundry-tab.svelte.ts';
import { mergeReply, recheckNote, type ParserNote } from './parser-llm.ts';
import { AgentRuns, type BuilderFile } from './parser-agent-runs.svelte.ts';
import { FixIssues } from './parser-fix.svelte.ts';
import { ConversionWizard } from './parser-wizard.svelte.ts';
import {
  checkReply,
  replyChanges,
  schemaLine,
  type ReplyChange,
  type ReplyCheck,
} from '#lib/reply-check.ts';
import type { FixPromptSource } from '#lib/prompt-client.ts';

export type { ParserNote };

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

export class ParserController implements BuilderFile {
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
  /** Goes up each time the saved file is loaded or written here, for what reads it from disk. */
  diskVersion = $state(0);
  /** The file changed on disk while it has unsaved edits here. */
  diskChanged = $state(false);
  saving = $state(false);
  deploying = $state(false);
  // Raw: a note is replaced whole, and the merge's is compared by identity.
  note = $state.raw<ParserNote | null>(null);
  /** Goes up on each `revalidate`, so the Validate tab's repo checks rerun too. */
  validateRuns = $state(0);
  /** The dialog that's open; each keeps its state while closed. */
  dialog = $state<'wizard' | 'prose' | 'fix' | null>(null);
  readonly agentRuns = new AgentRuns(this);
  readonly fix = new FixIssues(this, this.agentRuns);
  readonly wizard = new ConversionWizard(this, this.agentRuns);
  /** The prose kept for this brew's conversions (homebrew repo `_drafts`). */
  drafts = $state.raw<Draft[]>([]);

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
  /** What was typed after `changeFields` changed the text, while that is saved. */
  #typed: ChangeSet | null = null;
  #checkingDisk = false;
  #applyingDisk = false;
  /** What a save that failed was to write, while the file may have only part of it: that isn't loaded unasked, and the editor counts as unsaved, so all of it can be written again. */
  #halfSaved: string | null = $state.raw(null);
  /** Conversions merged since the last save, written to `_drafts` on Save. */
  #pendingDrafts: { records: DraftRecord[]; prose: string; merged: string }[] =
    [];
  /** The last merge's note while the header still shows it, with the entries its source warnings name. */
  #mergeNote: { shown: ParserNote; undeclared: MergedEntity[] } | null = null;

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
      onDocChanged: (doc, changes) => {
        this.#typed = this.#typed?.compose(changes) ?? null;
        if (!this.#applyingDisk)
          this.dirty =
            !!this.#savedDoc &&
            (this.#halfSaved !== null || !doc.eq(this.#savedDoc));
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
      this.agentRuns.leave();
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
      // Whole after all, as it was or as it was to be: like any other change.
      if (
        this.#halfSaved !== null &&
        [saved.toString(), this.#halfSaved].includes(toLf(disk))
      ) {
        this.#halfSaved = null;
        this.diskChanged = false;
        this.dirty = !editor.doc.eq(saved);
      }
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
    this.#halfSaved = null;
    this.diskVersion++;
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
          this.diskVersion++;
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

  /** Check the editor's text again, though it hasn't changed. */
  revalidate = (): void => {
    if (this.#debounce) clearTimeout(this.#debounce);
    this.validateRuns++;
    void this.runParse();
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

  // --- the AI model round trip ----------------------------------------------

  /** Open Fix issues for the whole file, or for one object or issue of it. */
  openFix = (scope: FixScope | null = null): void => {
    this.fix.open(scope);
    this.dialog = 'fix';
  };

  /** A schema message of an object's row in the check's own words, to fix it alone. */
  issueText = (node: ParsedNode, i: number, html: string): string =>
    this.#nodeIssues.get(keyOf(node))?.[i]?.plain ??
    html.replace(/<[^>]+>/g, '');

  /** The full schema's errors; undefined until the schema has loaded. */
  schemaErrors = (): FixPromptSource['schema'] =>
    this.#validator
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
      : undefined;

  /** Try a reply on the file as it is now (lib/reply-check.ts), against one issue when given. */
  checkReply = (reply: string, issue?: string): Promise<ReplyCheck> =>
    checkReply(
      this.#editor?.text() ?? this.docText,
      reply,
      {
        schema: (doc) => this.#validator?.validate(doc, 'brew') ?? null,
        validate: validateFile,
      },
      issue,
    );

  /** Each entry of a reply beside the one it replaces in the file. */
  replyChanges = (reply: string): ReplyChange[] =>
    replyChanges(this.#editor?.text() ?? this.docText, reply);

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
    if (fromWizard) {
      const prose = records.length ? this.wizard.takeProse() : null;
      if (prose)
        this.#pendingDrafts.push({ records, prose, merged: editor.text() });
      const warning = await this.wizard.merged(text, records.length);
      if (warning) note.warnings = [...(note.warnings ?? []), warning];
    }
    this.wizard.reply = '';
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
      await this.#landed(doc, before, warnings);
      return true;
    } catch (e) {
      this.note = { ok: false, text: (e as Error).message };
      return false;
    } finally {
      this.saving = false;
    }
  };

  /** The file has `doc` now. `before`: its text before that. */
  async #landed(
    doc: Text,
    before: string | null,
    warnings: string[] = [],
  ): Promise<void> {
    this.#savedDoc = doc;
    this.#halfSaved = null;
    this.diskVersion++;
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
  }

  /** Save unsaved edits for something that reads the file from disk. Returns why it couldn't, or ''. */
  saveFirst = async (): Promise<string> => {
    if (!this.dirty) return '';
    // Save overwrites it, which nobody asked for here.
    if (this.diskChanged)
      return `${this.fileName} changed on disk. Reload it or keep your edits first.`;
    if (this.saving) return 'The file is being saved. Try again in a moment.';
    if (await this.save()) return '';
    return this.note && !this.note.ok ? this.note.text : "The file couldn't be saved.";
  };

  /**
   * The change that sets fields of one record in the file, as the editor and the
   * disk have it now. It's only for text this knows: with nothing typed since
   * (`saveFirst` goes before it), and with the file on disk as it was opened,
   * which is read again right here, as the poll may not have seen it change yet.
   */
  #planFields = async (
    file: string,
    record: RecordRef,
    sets: readonly FieldSet[],
  ): Promise<FieldsPlan | { no: string }> => {
    const editor = this.#editor;
    const saved = this.#savedDoc;
    const name = this.fileName;
    const isOpen = file === this.fileParam;
    if (!isOpen || !editor || !saved || !this.canSave || this.isNew)
      return { no: "This file can't be changed from here." };
    const whyNot = (): string => {
      if (this.diskChanged)
        return `${name} changed on disk. Reload it or keep your edits first.`;
      if (this.saving) return `${name} is being saved. Try again in a moment.`;
      if (this.dirty || editor !== this.#editor || saved !== this.#savedDoc)
        return `${name} was changed meanwhile. Try again.`;
      return '';
    };
    let no = whyNot();
    if (no) return { no };
    try {
      const disk = toLf(await readHomebrewText(this.fileParam));
      if (disk !== saved.toString()) {
        // Shows what's there now, as the poll would have.
        await this.checkDisk();
        return { no: `${name} changed on disk. Look at it as it is now, then try again.` };
      }
    } catch (e) {
      return { no: `${name} couldn't be read. ${errorText(e)}` };
    }
    // Typing or a save can have started while it was read.
    no = whyNot();
    if (no) return { no };
    return (
      planFields(editor.text(), record, sets) ?? {
        no: `${record.name} isn't in ${name} as it was when this was compared.`,
      }
    );
  };

  /**
   * Set fields of one record in the file and save it: Foundry's values, from
   * "Update in Foundry". One undo step in the editor. `no`: why not, and then
   * neither the file nor the editor changed. A save can fail after it wrote, so
   * the file is read again then. `unsure`: that didn't tell what it has now. A
   * save that broke off leaves part of the text: the creator is asked, as for a
   * file that changed on disk.
   */
  changeFields = async (
    file: string,
    record: RecordRef,
    sets: readonly FieldSet[],
  ): ReturnType<FieldsEditor['change']> => {
    const plan = await this.#planFields(file, record, sets);
    if ('no' in plan) return plan;
    const editor = this.#editor!;
    const name = this.fileName;
    const was = editor.doc;
    const made = this.#applyEdits(plan);
    const doc = editor.doc;
    const done = { before: plan.before, after: plan.after };
    this.#typed = ChangeSet.empty(doc.length);
    try {
      if (await this.save()) return done;
      const why = this.note && !this.note.ok ? this.note.text : '';
      // No other save meanwhile.
      this.saving = true;
      let disk: string | null = null;
      try {
        disk = toLf(await readHomebrewText(file));
        if (disk === plan.text) {
          await this.#landed(doc, was.toString());
          return done;
        }
      } catch {
        // Then it isn't known.
      } finally {
        this.saving = false;
      }
      const isAsBefore = disk === was.toString();
      if (!isAsBefore) this.#halfSaved = plan.text;
      const isBack = this.#takeBack(made, was);
      if (!isAsBefore) this.dirty = true;
      const isOther = disk !== null && !isAsBefore;
      if (isOther) {
        this.#diskText = disk;
        this.diskChanged = true;
      }
      const isSame = disk !== null && !!planFields(disk, record, sets);
      return {
        no: [
          `${name} couldn't be saved.`,
          why,
          !isBack &&
            'The editor still has the change, as you typed there meanwhile.',
          isOther &&
            'What is on disk now may be only part of it. The editor has all of it: choose “Keep my edits” there, then save.',
        ]
          .filter(Boolean)
          .join(' '),
        ...(!isSame && { unsure: true as const }),
      };
    } finally {
      this.#typed = null;
    }
  };

  /**
   * Take a change back that couldn't be saved: left in the editor, the next save
   * would write what nobody was told of. It goes by what was typed since, which
   * needn't be whole yet. Typed in the change itself, all of it stays, unless
   * that took it back already, as Ctrl+Z does. `was`: the text before it. Tells
   * whether it's gone.
   */
  #takeBack(made: ChangeSet, was: Text): boolean {
    const typed = this.#typed!;
    const now = this.#editor?.doc;
    let isTouched = false;
    let isBack = true;
    made.iterChangedRanges((from, to, start, end) => {
      isTouched ||= !!typed.touchesRange(start, end);
      isBack &&=
        now?.sliceString(typed.mapPos(start, -1), typed.mapPos(end, 1)) ===
        was.sliceString(from, to);
    });
    if (isBack) return true;
    if (!isTouched) this.#editor?.change(made.invert(was).map(typed));
    return !isTouched;
  }

  /** For the Foundry tab. */
  readonly fields: FieldsEditor = {
    canSave: () => this.canSave && !this.isNew,
    isWhole: () => this.#halfSaved === null,
    whyNot: async (...of) => {
      const plan = await this.#planFields(...of);
      return 'no' in plan ? plan.no : '';
    },
    change: this.changeFields,
  };

  /** All of them as one change, so one Ctrl+Z. Gives that change. */
  #applyEdits({ edits }: FieldsPlan): ChangeSet {
    const editor = this.#editor!;
    let all = ChangeSet.empty(editor.doc.length);
    for (const edit of edits)
      all = all.compose(ChangeSet.of(edit, all.newLength));
    editor.change(all);
    return all;
  }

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
    return this.wizard.logPendingRuns();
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
