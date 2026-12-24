/**
 * lib/state/files-page.svelte.ts - the Homebrew Files view's per-file actions
 * and their results: scan, submission lint, copy a fix prompt, check against a
 * connected Foundry world, export into it, deploy, remove, plus the folder-wide collision
 * check, the Foundry bridge badge, how each file stands against the homebrew repo,
 * and bringing the repo's changes into it.
 *
 * Results are kept here by file name rather than in each row, so a row that
 * a search hides and shows again still has them. One instance per visit.
 */
import { invalidateAll } from '$app/navigation';
import { forget, peek, remember, tracked } from '#lib/state/page-cache.svelte.ts';
import { foundry, refreshFoundryStatus } from '#lib/state/foundry.svelte.ts';
import { BusySet } from '#lib/state/busy-set.svelte.ts';
import {
  errorText,
  formatFolderOutcome,
  toggleSet,
  type FolderOutcome,
  type Obj,
} from '#lib/util.ts';
import { copyFixPrompt } from '#lib/prompt-client.ts';
import { describeFixPrompt } from '#lib/engine/audit/index.ts';
import { changedTypes } from '#lib/engine/brew-contents.ts';
import {
  applyUpdate,
  describeUpdate,
  planUpdate,
  type ClashChoice,
  type UpdatePlan,
} from '#lib/engine/brew-update.ts';
import type { LintReport, Collision, CollisionReport } from '#lib/engine/audit/index.ts';
import {
  allowFoundryOrigin,
  checkFoundry as checkFoundryFile,
  deployHomebrew,
  getCollisions,
  homebrewRepoStatus,
  homebrewUpdateSource,
  openInFoundry,
  lintFile,
  readHomebrewFile,
  readHomebrewLibraryFile,
  readHomebrewText,
  replaceHomebrewWithRepoCopy,
  retireHomebrew,
  saveHomebrewUpdate,
  scanHomebrewFile,
  undoHomebrewUpdate,
  type BrewStatus,
  type CheckResponse,
  type DocumentValidation,
} from '#lib/api/index.ts';

/** One file's scan totals, or why the scan failed (ScanSummary draws it). */
export type Scan = DocumentValidation['totals'] | { error: string };

export type LintResult =
  { lint: LintReport; collisions: Collision[] } | { error: string };

/** The types an edited file changed from the repo's copy, or why that isn't known. */
export type RepoChanges = { types: string[] } | { error: string };

/** What the repo has for a file that this copy doesn't, or why there's no telling. */
export type RepoUpdate =
  | {
      outcome: 'waiting';
      plan: UpdatePlan;
      /** Both texts as compared: the update is refused if the file has changed since. */
      mine: string;
      theirs: string;
    }
  | { outcome: 'upToDate' | 'tooDifferent' | 'noHistory' }
  | { outcome: 'failed'; error: string };

export type UpdateNote = FolderOutcome & {
  /** The file as the update left it; Undo needs it unchanged. */
  undo?: string;
};

const STATUS_KEY = 'homebrew-repo-status';

export class FilesPage {
  scans = $state<Record<string, Scan>>({});
  readonly scanning = new BusySet();

  /** Each file against the homebrew repo; null until known, or with no repo. */
  repoStatus = $state<Record<string, BrewStatus> | null>(
    peek<Record<string, BrewStatus>>(STATUS_KEY) ?? null,
  );
  repoChanges = $state<Record<string, RepoChanges>>({});
  readonly comparing = new BusySet();

  /** What each edited file can take from the repo. Raw: a plan holds whole entries. */
  updates = $state.raw<Record<string, RepoUpdate>>({});
  readonly updating = new BusySet();
  updateNotes = $state<Record<string, UpdateNote>>({});
  /** The file whose update is under review. */
  reviewing = $state<string | null>(null);

  // Rows start collapsed to one line; actions and tags show on expand.
  expanded = $state<Set<string>>(new Set());

  bridge = $derived(foundry.status);
  readonly checking = new BusySet();
  checkErrors = $state<Record<string, string>>({});
  report = $state<CheckResponse | null>(null);
  /** The file whose Export to Foundry dialog is open. */
  exporting = $state<string | null>(null);
  readonly deploying = new BusySet();
  deployNote = $state<Record<string, FolderOutcome>>({});

  lints = $state<Record<string, LintResult>>({});
  readonly linting = new BusySet();
  collisionReport = $state<CollisionReport | { error: string } | null>(null);
  collisionsOpen = $state(false);
  loadingCollisions = $state(false);

  readonly prompting = new BusySet();
  promptNote = $state<Record<string, FolderOutcome>>({});

  readonly removing = new BusySet();
  libraryNote = $state<FolderOutcome | null>(null);

  allowing = $state<string | null>(null);
  allowError = $state('');

  /** The world chosen in the picker; undefined until there's more than one. */
  clientId = $state<string | undefined>(undefined);
  activeClient = $derived(
    this.clientId ??
      (this.bridge.clients.length === 1
        ? this.bridge.clients[0].clientId
        : undefined),
  );

  worldLabel = $derived(
    this.bridge.clients.length === 1
      ? this.bridge.clients[0].world
      : this.bridge.clients.length > 1
        ? `${this.bridge.clients.length} worlds`
        : '',
  );

  bridgeTitle = $derived.by(() => {
    const bridge = this.bridge;
    if (bridge.connected) {
      const worlds = bridge.clients
        .map((c) => `${c.world} — ${c.system} ${c.systemVersion}`)
        .join(', ');
      return `Connected to ${worlds}`;
    }
    // Desktop only: the Rust bridge reports where it listens, or why it can't.
    if (bridge.managerUrl && bridge.error) {
      return `The Foundry bridge isn't running: ${bridge.error}`;
    }
    if (bridge.refused.length) {
      const list = bridge.refused
        .map((r) => (r.world ? `${r.world} (${r.origin})` : r.origin))
        .join(', ');
      return `Refused ${list}: not in Settings → Foundry URL. Click Allow to let it connect.`;
    }
    const where = bridge.managerUrl
      ? ` This app listens at ${bridge.managerUrl}; the module connects there by default.`
      : '';
    return `Open a Foundry world with the Homebrew Manager Bridge module enabled.${where} If it still doesn't connect, open Bridge Status in the module's settings.`;
  });

  /** Reads every file, so the list draws without waiting for it. */
  loadRepoStatus = async (): Promise<void> => {
    try {
      this.repoStatus = remember(
        STATUS_KEY,
        await tracked(homebrewRepoStatus()),
      );
    } catch {
      // No backend to ask (a plain dev tab): the list works without badges.
      this.repoStatus = null;
    }
    await this.loadUpdates();
  };

  /** Check the edited files not checked this visit, one at a time: each reads
   * its whole history in the repo. */
  private loadUpdates = async (): Promise<void> => {
    for (const [file, { state }] of Object.entries(this.repoStatus ?? {}))
      if (state === 'edited' && !this.updates[file])
        await this.checkUpdate(file);
  };

  checkUpdate = async (file: string): Promise<RepoUpdate> => {
    const found = await this.findUpdate(file);
    this.updates = { ...this.updates, [file]: found };
    return found;
  };

  private findUpdate = async (file: string): Promise<RepoUpdate> => {
    try {
      const mine = await readHomebrewText(file);
      const { outcome, base, theirs } = await homebrewUpdateSource(file);
      if (outcome !== 'waiting') return { outcome };
      if (base === null || theirs === null)
        throw new Error('The repo sent no version to compare with.');
      const plan = planUpdate(
        JSON.parse(base) as Obj,
        JSON.parse(mine) as Obj,
        JSON.parse(theirs) as Obj,
      );
      // Versions can differ in dates or key order alone.
      return plan.theirs.length || plan.clashes.length
        ? { outcome, plan, mine, theirs }
        : { outcome: 'upToDate' };
    } catch (e) {
      return { outcome: 'failed', error: errorText(e) };
    }
  };

  /** How many of the repo's changes are waiting for a file. */
  updateCount = (file: string): number => {
    const found = this.updates[file];
    return found?.outcome === 'waiting'
      ? found.plan.theirs.length + found.plan.clashes.length
      : 0;
  };

  private noteUpdate(file: string, note: UpdateNote): void {
    this.updateNotes = { ...this.updateNotes, [file]: note };
    this.expand(file);
  }

  /** Read the list again after a file in it was replaced. */
  private reload = async (file: string): Promise<void> => {
    const changes = { ...this.repoChanges };
    delete changes[file];
    this.repoChanges = changes;
    const updates = { ...this.updates };
    delete updates[file];
    this.updates = updates;
    forget('files', 'files-library', 'dashboard');
    await invalidateAll();
    await this.loadRepoStatus();
  };

  /** Update from repo: an edited file opens its review, an unedited one just updates. */
  update = async (file: string): Promise<void> => {
    if (this.repoStatus?.[file]?.state === 'edited') {
      this.reviewing = file;
      return;
    }
    await this.updating.run(file, async () => {
      try {
        // The badge may be older than an edit made since.
        const status = (await homebrewRepoStatus())?.[file];
        if (status?.state !== 'outdated' || !status.repoFile) {
          this.noteUpdate(file, {
            ok: false,
            text: 'This file changed since the list was read, so nothing was updated.',
          });
          await this.reload(file);
          return;
        }
        const [folder, name] = status.repoFile.split('/');
        if (name !== file) await this.replaceRenamed(file, folder, name);
        else await this.takeRepoCopy(file);
      } catch (e) {
        this.noteUpdate(file, { ok: false, text: errorText(e) });
      }
    });
  };

  private takeRepoCopy = async (file: string): Promise<void> => {
    const found = await this.checkUpdate(file);
    if (found.outcome === 'failed') throw new Error(found.error);
    if (found.outcome !== 'waiting' || found.plan.mine.length)
      throw new Error(
        found.outcome === 'noHistory'
          ? "The homebrew repo's history couldn't be read, so nothing was updated."
          : "Your homebrew repo checkout has nothing newer than this file, so nothing was updated.",
      );
    await this.save(file, found, {});
  };

  private replaceRenamed = async (
    file: string,
    folder: string,
    name: string,
  ): Promise<void> => {
    if (
      !confirm(
        `The homebrew repo calls this file “${name}”. Add it under that name and move “${file}” to unused/?`,
      )
    )
      return;
    const { done, errors } = await replaceHomebrewWithRepoCopy(
      file,
      folder,
      name,
    );
    const outcome = formatFolderOutcome(
      `Updated and moved ${file} to unused/ in`,
      done.length,
      errors,
    );
    this.libraryNote = errors.length
      ? { ok: false, text: `${file}: not fully updated. ${outcome.text}` }
      : { ...outcome, text: `${name}: ${outcome.text}` };
    await this.reload(file);
  };

  /** Write a reviewed update. Throws with the reason, for the review to show. */
  applyReview = async (
    file: string,
    choices: Record<string, ClashChoice>,
  ): Promise<void> => {
    const found = this.updates[file];
    if (found?.outcome !== 'waiting') return;
    await this.updating.run(file, () => this.save(file, found, choices));
  };

  private save = async (
    file: string,
    found: Extract<RepoUpdate, { outcome: 'waiting' }>,
    choices: Record<string, ClashChoice>,
  ): Promise<void> => {
    const text = applyUpdate(found.theirs, found.plan, choices);
    await saveHomebrewUpdate(file, found.mine, text);
    this.reviewing = null;
    this.noteUpdate(file, {
      ok: true,
      text: describeUpdate(found.plan, choices),
      undo: text,
    });
    await this.reload(file);
  };

  undoUpdate = async (file: string): Promise<void> => {
    const undo = this.updateNotes[file]?.undo;
    if (undo === undefined) return;
    await this.updating.run(file, async () => {
      try {
        await undoHomebrewUpdate(file, undo);
        this.noteUpdate(file, {
          ok: true,
          text: 'The update was undone. This is your previous version.',
        });
        await this.reload(file);
      } catch (e) {
        this.noteUpdate(file, { ok: false, text: errorText(e) });
      }
    });
  };

  /** Find what an edited file changed from the repo's copy, once per visit. */
  loadRepoChanges = async (file: string): Promise<void> => {
    const status = this.repoStatus?.[file];
    if (status?.state !== 'edited' || !status.repoFile) return;
    if (this.repoChanges[file] || this.comparing.has(file)) return;
    const [folder, name] = status.repoFile.split('/');
    await this.comparing.run(file, async () => {
      let found: RepoChanges;
      try {
        const [local, repo] = await Promise.all([
          readHomebrewFile(file),
          readHomebrewLibraryFile(folder, name),
        ]);
        found = { types: changedTypes(local, repo) };
      } catch (e) {
        found = { error: errorText(e) };
      }
      this.repoChanges = { ...this.repoChanges, [file]: found };
    });
  };

  toggleRow = (file: string): void => {
    this.expanded = toggleSet(this.expanded, file);
  };

  /** Open a row so an action's result, drawn in its detail, can be seen. */
  expand = (file: string): void => {
    if (this.expanded.has(file)) return;
    this.expanded = new Set(this.expanded).add(file);
  };

  /** Allowlist a refused world. It reconnects on its own within a few seconds. */
  allow = async (origin: string): Promise<void> => {
    this.allowing = origin;
    this.allowError = '';
    try {
      await allowFoundryOrigin(origin);
      await refreshFoundryStatus();
    } catch (e) {
      this.allowError = (e as Error).message;
    } finally {
      this.allowing = null;
    }
  };

  /** Open a report match's sheet in the world the report came from. */
  openMatch = async (uuid: string): Promise<void> => {
    if (!this.report) return;
    await openInFoundry(this.report.client.clientId, uuid);
  };

  /** Open the Export to Foundry dialog for a file (FoundryExportModal does the export). */
  exportToFoundry = (file: string): void => {
    this.exporting = file;
  };

  checkFoundry = async (file: string): Promise<void> => {
    await this.checking.run(file, async () => {
      this.checkErrors = { ...this.checkErrors, [file]: '' };
      try {
        this.report = await checkFoundryFile(file, this.activeClient);
      } catch (e) {
        this.checkErrors = { ...this.checkErrors, [file]: errorText(e) };
        // A report opens in its own dialog; only a failure shows in the row.
        this.expand(file);
      }
    });
  };

  scan = async (file: string): Promise<void> => {
    this.expand(file);
    await this.scanning.run(file, async () => {
      try {
        this.scans = {
          ...this.scans,
          [file]: (await scanHomebrewFile(file)).totals,
        };
      } catch (e) {
        this.scans = { ...this.scans, [file]: { error: errorText(e) } };
      }
    });
  };

  lint = async (file: string): Promise<void> => {
    const prev = this.lints[file];
    if (prev && !('error' in prev)) {
      // A second click hides the results.
      const next = { ...this.lints };
      delete next[file];
      this.lints = next;
      return;
    }
    this.expand(file);
    await this.linting.run(file, async () => {
      try {
        this.lints = { ...this.lints, [file]: await lintFile(file) };
      } catch (e) {
        this.lints = { ...this.lints, [file]: { error: errorText(e) } };
      }
    });
  };

  /** Scan + lint the file and copy a prompt a model can fix it from. */
  copyPrompt = async (file: string): Promise<void> => {
    this.expand(file);
    await this.prompting.run(file, async () => {
      try {
        const p = await copyFixPrompt({ file });
        this.promptNote = {
          ...this.promptNote,
          [file]: { ok: true, text: describeFixPrompt(p) },
        };
      } catch (e) {
        this.promptNote = {
          ...this.promptNote,
          [file]: {
            ok: false,
            text: `Couldn't copy a fix prompt: ${errorText(e)}`,
          },
        };
      }
    });
  };

  loadCollisions = async (refresh = false): Promise<void> => {
    this.collisionsOpen = true;
    this.loadingCollisions = true;
    try {
      this.collisionReport = await getCollisions(refresh);
    } catch (e) {
      this.collisionReport = { error: (e as Error).message };
    } finally {
      this.loadingCollisions = false;
    }
  };

  toggleCollisions = (): void => {
    if (this.collisionsOpen && this.collisionReport)
      this.collisionsOpen = false;
    else this.loadCollisions();
  };

  /** Resolves true once the file is gone from every folder. */
  remove = async (file: string): Promise<boolean> => {
    if (!confirm(`Move “${file}” to unused/ and drop it from index.json?`))
      return false;
    return this.removing.run(file, async () => {
      try {
        const { done, errors } = await retireHomebrew(file);
        const outcome = formatFolderOutcome(
          'Moved to unused/ in',
          done.length,
          errors,
        );
        this.libraryNote = { ...outcome, text: `${file} — ${outcome.text}` };
        // Wait for the real list; the remembered one still has the file in it.
        forget('files', 'files-library', 'dashboard');
        await invalidateAll();
        void this.loadRepoStatus();
        return outcome.ok;
      } catch (e) {
        this.libraryNote = { ok: false, text: errorText(e) };
        return false;
      }
    });
  };

  deploy = async (file: string): Promise<void> => {
    this.expand(file);
    await this.deploying.run(file, async () => {
      this.deployNote = { ...this.deployNote, [file]: { ok: true, text: '' } };
      try {
        const { copied, errors: errs, warnings } = await deployHomebrew(file);
        this.deployNote = {
          ...this.deployNote,
          [file]: formatFolderOutcome(
            'Copied to',
            copied.length,
            errs,
            'Deploy failed',
            warnings,
          ),
        };
      } catch (e) {
        this.deployNote = {
          ...this.deployNote,
          [file]: { ok: false, text: errorText(e) },
        };
      }
    });
  };
}
