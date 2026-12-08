/**
 * lib/state/setup-page.svelte.ts — state, folder inspection, git sync, and
 * portable import actions for the first-run Setup walkthrough (`/setup`).
 */
import { goto } from '$app/navigation';
import {
  SOURCE_REPOS,
  defaultRepoFolders,
  isDownloaded,
  type SourceRepoId,
} from '#lib/data/index.ts';
import {
  finishSetup,
  getCapabilities,
  getInstalledSetup,
  getPortableParent,
  isSetupCompleted,
  getSetupDraft,
  gitVersion,
  importInstalledSetup,
  inspectSetupFolder,
  isTauri,
  loadAppFonts,
  nodeVersion,
  useSiteIcons,
  onSetupProgress,
  pickFolderDialog,
  restartLocalServer,
  syncSetupRepo,
  type FolderCheck,
  type SetupDraft,
} from '#lib/api/index.ts';
import { errorText } from '#lib/util.ts';
import { forget } from '#lib/state/page-cache.svelte.ts';
import { resetSourceDisplay } from '#lib/state/source-display.svelte.ts';
import { PREPARE_STEPS } from '#lib/state/deploy-page.svelte.ts';
import type { StepState } from '#lib/services/deploy-progress.ts';
import { startPipelineRun } from '#lib/state/deploy-run.svelte.ts';
import {
  applySetupDefaults,
  fetchRepoDefaults,
  type RepoDefaults,
} from '#lib/services/setup-defaults.ts';

export const SETUP_STEPS = ['Repos', 'Folders', 'Download', 'Deployment'];
export const SETUP_CARD_TITLES = [
  'Repos',
  'Folders',
  'Download or update',
  'Deployment',
];

// Source Data lock entries use these older ids.
const LOCK_IDS: Record<SourceRepoId, string | null> = {
  tools: '5e',
  siteImages: '5e-img',
  homebrew: '5e-homebrew',
  images: 'homebrew-img',
  utils: '5etools-utils',
};

export interface SetupRowRun {
  /** Same states as the Deploy steps, so rows can share their status glyph. */
  state: Exclude<StepState, 'pending'>;
  percent: number | null;
  message: string;
}

/**
 * `Receiving objects:  38% (1/3), 1.20 GiB | 3.00 MiB/s` →
 * phase `Receiving objects 38%`, transfer `1.20 GiB · 3.00 MiB/s`, short
 * enough for one line under the bar. Other lines come back as the phase.
 */
export function gitProgressParts(message: string): {
  phase: string;
  transfer: string | null;
} {
  const line = message.trim().replace(/^remote:\s*/, '');
  const m = /^([^:]+):\s*(\d+%)\s*(?:\([^)]*\))?,?\s*(.*)$/.exec(line);
  if (!m) return { phase: line, transfer: null };
  const rest = m[3].replace(/,?\s*done\.?$/, '').trim();
  return {
    phase: `${m[1].trim()} ${m[2]}`,
    transfer: rest ? rest.split(/\s*\|\s*/).join(' · ') : null,
  };
}

export function folderNote(check: FolderCheck | undefined): {
  text: string;
  variant: 'default' | 'positive' | 'warning';
} {
  switch (check?.state) {
    case 'missing':
      return {
        text: "Doesn't exist yet; it'll be created.",
        variant: 'default',
      };
    case 'empty':
      return { text: 'Empty; the repo downloads here.', variant: 'default' };
    case 'match':
      return {
        text: `Has this repo${check.commitDate ? ` · last commit ${check.commitDate}` : ''}`,
        variant: 'positive',
      };
    case 'otherRepo':
      return {
        text: `Holds a different repo (${check.remote ?? 'no origin'})`,
        variant: 'warning',
      };
    case 'noGit':
      return { text: 'Has files but no git', variant: 'warning' };
    default:
      return { text: '', variant: 'default' };
  }
}

export const canSyncFolder = (check: FolderCheck | undefined): boolean =>
  !check || ['missing', 'empty', 'match'].includes(check.state);

/** GitHub serves the default branch as a ZIP at /archive/HEAD.zip. */
export const zipUrl = (url: string): string =>
  `${url
    .trim()
    .replace(/\.git$/, '')
    .replace(/\/+$/, '')}/archive/HEAD.zip`;

export class SetupPage {
  desktop = $state(false);
  nativeDialogs = $state(false);
  step = $state(0);
  draft = $state<SetupDraft | null>(null);
  loadError = $state<string | null>(null);
  checks = $state<Partial<Record<SourceRepoId, FolderCheck>>>({});
  git = $state<string | null | undefined>(undefined);
  node = $state<string | null | undefined>(undefined);
  /** Set when the gist with the default repo links couldn't be read. */
  defaultsError = $state<string | null>(null);
  quickError = $state<string | null>(null);
  /** Unknown until read. A first run opens on the start screen. */
  completed = $state<boolean | undefined>(undefined);
  customizing = $state(false);
  readonly showStart = $derived(this.completed === false && !this.customizing);
  runs = $state<Partial<Record<SourceRepoId, SetupRowRun>>>({});
  syncing = $state(false);
  finishing = $state(false);
  finishError = $state<string | null>(null);

  // A portable copy on a machine with the installed app can import its setup.
  installed = $state<string | null>(null);
  importOpen = $state(true);
  importing = $state(false);
  importError = $state<string | null>(null);
  imported = $state<string[] | null>(null);

  readonly requiredUrlsSet = $derived(
    !!this.draft &&
      SOURCE_REPOS.every(
        (r) => !r.required || this.draft!.repos[r.id].url.trim(),
      ),
  );

  /** On a first run, Back from the first step returns to the start screen. */
  readonly canGoBack = $derived(
    !this.syncing && (this.step > 0 || this.completed === false),
  );

  back = (): void => {
    if (this.step > 0) this.step--;
    else this.customizing = false;
  };

  /** A rerun from Settings leaves without saving; the draft is discarded. */
  cancel = (): void => {
    void goto('/settings');
  };

  /** Whether the step indicator can jump to step `i`; same gates as Back/Next. */
  canGoTo(i: number): boolean {
    if (i === this.step || this.syncing) return false;
    return i === 0 || this.requiredUrlsSet;
  }

  // Image repos are optional: with no URL, or set to load from GitHub, they aren't downloaded.
  readonly activeRepos = $derived(
    SOURCE_REPOS.filter(
      (r) =>
        r.required ||
        (this.draft?.repos[r.id].url.trim() &&
          isDownloaded(r, this.draft.repos[r.id])),
    ),
  );

  /** The first repo whose default folder is unset or can't be used. */
  readonly #stuckRepo = $derived(
    this.activeRepos.find(
      (r) =>
        !this.draft?.repos[r.id].path.trim() ||
        !canSyncFolder(this.checks[r.id]),
    ),
  );

  readonly #hasSiteFolder = $derived(
    !!this.draft?.siteDeployFolders.some((f) => f.trim()),
  );

  /** Everything the one-button setup needs is filled in and usable. */
  readonly quickReady = $derived(
    !!this.git &&
      !!this.node &&
      this.requiredUrlsSet &&
      this.#hasSiteFolder &&
      !this.#stuckRepo,
  );

  /** The same needs as a checklist; ok is undefined while still checking. */
  readonly quickChecks = $derived<{ label: string; ok?: boolean }[]>([
    {
      label: this.git ? `Git ${this.git} installed` : 'Git installed',
      ok: this.git === undefined ? undefined : !!this.git,
    },
    {
      label: this.node ? `Node.js ${this.node} installed` : 'Node.js installed',
      ok: this.node === undefined ? undefined : !!this.node,
    },
    { label: 'Default repo links found', ok: this.requiredUrlsSet },
    {
      label: 'Default folders are free',
      ok: this.#hasSiteFolder && !this.#stuckRepo,
    },
  ]);

  /** Why the default-settings deploy can't run, while quickReady is false. */
  readonly quickBlocker = $derived.by((): string => {
    if (this.git === undefined || this.node === undefined)
      return 'Checking for Git and Node.js…';
    const missing = [!this.git && 'Git', !this.node && 'Node.js'].filter(
      Boolean,
    );
    if (missing.length) return `Needs ${missing.join(' and ')} installed.`;
    if (!this.requiredUrlsSet)
      return this.defaultsError
        ? `Couldn't fetch the default repo links (${this.defaultsError}).`
        : "The default repo links aren't set.";
    if (!this.#hasSiteFolder)
      return 'This copy has no default folders. Use Customize install.';
    const stuck = this.#stuckRepo;
    if (!stuck || !this.draft) return '';
    const path = this.draft.repos[stuck.id].path.trim();
    return path
      ? `${stuck.label}: ${path} ${folderNote(this.checks[stuck.id]).text.toLowerCase()}. Use Customize install.`
      : `${stuck.label} has no default folder. Use Customize install.`;
  });

  inspect = async (id: SourceRepoId): Promise<void> => {
    if (!this.draft) return;
    const { url, path } = this.draft.repos[id];
    if (!path.trim()) {
      delete this.checks[id];
      return;
    }
    const check = await inspectSetupFolder(path, url).catch(() => null);
    if (!check) return;
    this.checks[id] = check;
    // An existing checkout tells us its URL.
    if (!url.trim() && check.remote) this.draft.repos[id].url = check.remote;
  };

  inspectAll = (): Promise<void[]> =>
    Promise.all(SOURCE_REPOS.map((r) => this.inspect(r.id)));

  checkGit = async (): Promise<void> => {
    this.git = await gitVersion().catch(() => null);
  };

  checkNode = async (): Promise<void> => {
    this.node = await nodeVersion().catch(() => null);
  };

  setParent = (parent: string): void => {
    if (!this.draft) return;
    this.draft.parent = parent;
    if (!parent.trim()) return;
    const folders = defaultRepoFolders(parent.trim());
    for (const r of SOURCE_REPOS) this.draft.repos[r.id].path = folders[r.id];
    void this.inspectAll();
  };

  browseParent = async (): Promise<void> => {
    const picked = await pickFolderDialog(this.draft?.parent || undefined);
    if (picked) this.setParent(picked);
  };

  browseRepo = async (id: SourceRepoId): Promise<void> => {
    if (!this.draft) return;
    const picked = await pickFolderDialog(
      this.draft.repos[id].path || undefined,
    );
    if (picked) {
      this.draft.repos[id].path = picked;
      void this.inspect(id);
    }
  };

  syncAll = async (): Promise<void> => {
    if (!this.draft) return;
    this.syncing = true;
    // One at a time: several large clones at once only compete for bandwidth.
    for (const r of this.activeRepos) {
      const { url, path } = this.draft.repos[r.id];
      if (!url.trim() || !path.trim() || !canSyncFolder(this.checks[r.id]))
        continue;
      this.runs[r.id] = {
        state: 'running',
        percent: null,
        message: 'Starting…',
      };
      try {
        const out = await syncSetupRepo({
          id: r.id,
          url,
          path,
          lockId: LOCK_IDS[r.id],
        });
        const locked = out.action === 'skippedLocked';
        this.runs[r.id] = {
          state: locked ? 'warn' : 'done',
          percent: 100,
          message: locked
            ? 'Locked in Source Data, not updated'
            : out.action === 'cloned'
              ? 'Downloaded'
              : 'Updated',
        };
      } catch (err) {
        this.runs[r.id] = {
          state: 'failed',
          percent: null,
          message: errorText(err),
        };
      }
      await this.inspect(r.id);
    }
    this.syncing = false;
  };

  /** A download row's glyph and one-line label: this session's run, else the folder. */
  rowStatus = (id: SourceRepoId): { state: StepState; text: string } => {
    const run = this.runs[id];
    if (run) return { state: run.state, text: run.message };
    const check = this.checks[id];
    if (check?.state === 'match')
      return {
        state: 'done',
        text: check.commitDate ? `Last updated ${check.commitDate}` : 'Present',
      };
    if (check?.state === 'otherRepo')
      return { state: 'warn', text: 'Another repo, change in Folders' };
    if (check?.state === 'noGit')
      return { state: 'warn', text: 'Not a git folder, change in Folders' };
    return { state: 'pending', text: 'Not downloaded yet' };
  };

  async #save(): Promise<boolean> {
    if (!this.draft) return false;
    this.finishing = true;
    this.finishError = null;
    try {
      await finishSetup(this.draft);
      // The Tools source checkout may have just arrived with its icons.
      void useSiteIcons();
      forget();
      resetSourceDisplay();
      // The local site server serves the tools folder, which may have moved.
      await restartLocalServer().catch(() => null);
      return true;
    } catch (err) {
      this.finishError = errorText(err);
      return false;
    } finally {
      this.finishing = false;
    }
  }

  finish = async (): Promise<void> => {
    if (await this.#save()) await goto('/');
  };

  /**
   * Download, save, then Prepare and Publish on the Deploy page, which shows
   * the run. A failed download keeps the others and saves nothing.
   */
  quickStart = async (): Promise<void> => {
    if (!this.quickReady) return;
    this.quickError = null;
    // The download rows show the progress.
    this.customizing = true;
    this.step = 2;
    await this.syncAll();
    const failed = this.activeRepos.filter(
      (r) => this.runs[r.id]?.state === 'failed',
    );
    if (failed.length) {
      this.quickError = `Couldn't download ${failed.map((r) => r.label).join(', ')}. The rest are kept; press Download / update all to retry.`;
      return;
    }
    if (!(await this.#save())) {
      this.quickError = `Downloaded, but couldn't save the setup: ${this.finishError}`;
      return;
    }
    await goto('/deploy');
    void startPipelineRun({
      action: 'full',
      label: 'Set up and deploy',
      prepareSteps: PREPARE_STEPS,
      publishSteps: ['copy'],
    });
  };

  loadDraft = async (): Promise<void> => {
    let draft: SetupDraft;
    try {
      draft = await getSetupDraft();
    } catch (err) {
      this.loadError = errorText(err);
      return;
    }
    const [defaults, portableParent] = await Promise.all([
      fetchRepoDefaults().catch((err): RepoDefaults => {
        this.defaultsError = errorText(err);
        return {};
      }),
      getPortableParent().catch(() => null),
    ]);
    this.draft = draft;
    this.checks = {};
    // Checkouts fill in their own remotes first, so the defaults don't override them.
    await this.inspectAll();
    applySetupDefaults(this.draft, defaults, portableParent);
    await this.inspectAll();
  };

  importInstalled = async (): Promise<void> => {
    this.importing = true;
    this.importError = null;
    try {
      this.imported = await importInstalledSetup();
      this.importOpen = false;
      this.step = 0;
      // The layout loads fonts once at startup, before these were here.
      void loadAppFonts();
      void useSiteIcons();
      await this.loadDraft();
    } catch (err) {
      this.importError = errorText(err);
    } finally {
      this.importing = false;
    }
  };

  #start(portableImport: boolean): Promise<() => void> {
    void this.loadDraft();
    if (portableImport) {
      getInstalledSetup()
        .then((p) => (this.installed = p))
        .catch(() => null);
    }
    void this.checkGit();
    void this.checkNode();
    isSetupCompleted()
      .then((done) => (this.completed = done))
      .catch(() => (this.completed = true));
    return onSetupProgress((ev) => {
      const id = ev.id as SourceRepoId;
      const run = this.runs[id];
      if (run?.state !== 'running') return;
      run.message = ev.message;
      if (ev.percent !== null) run.percent = ev.percent;
    });
  }

  mount = (): (() => void) | void => {
    const tauri = isTauri();
    this.desktop = tauri;
    this.nativeDialogs = tauri;
    if (tauri) {
      const unlisten = this.#start(true);
      return () => {
        void unlisten.then((stop) => stop());
      };
    }
    let unlisten: Promise<() => void> | null = null;
    let disposed = false;
    void getCapabilities()
      .then((caps) => {
        if (disposed || !caps.repos) return;
        this.desktop = true;
        this.nativeDialogs = caps.nativeDialogs;
        unlisten = this.#start(caps.portableImport);
        if (disposed) void unlisten.then((stop) => stop());
      })
      .catch(() => null);
    return () => {
      disposed = true;
      if (unlisten) void unlisten.then((stop) => stop());
    };
  };
}
