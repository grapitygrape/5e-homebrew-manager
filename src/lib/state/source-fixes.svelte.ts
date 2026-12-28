/**
 * state/source-fixes.svelte.ts — fixes to the homebrew file itself that came
 * out of a translation: a field its text states and the file has wrong or not
 * at all. They count in Foundry either way; written into the file, the site and
 * the next book that builds on it have them too.
 *
 * All of them go in at once, after a copy of the file as it was, and only when
 * the creator says so (components/foundry-send/BookFileModal.svelte). What a
 * world was sent stays "sent": its documents are the same.
 */
import { recordSent, undoIntakeApply } from '#lib/api/index.ts';
import { restamped, type WorldLog } from '#lib/engine/foundry/send-log.ts';
import { fixesWaiting, type IntakeOverlay } from '#lib/engine/intake/index.ts';
import { applyToFile, type ToFilePreview } from '#lib/intake-run.ts';
import { errorText } from '#lib/util.ts';

/** What the page around it knows and does. */
export interface FixesHost {
  readonly file: string;
  overlay: () => IntakeOverlay | undefined;
  /** Each entry's `versionHash` now, by row id. */
  versions: () => ReadonlyMap<string, string>;
  worlds: () => Record<string, WorldLog>;
  /** Read the file, the run and the log again. */
  reread: () => Promise<void>;
  /** Run when nothing else saves. */
  alone: <T>(fn: () => Promise<T>) => Promise<T>;
}

export class SourceFixes {
  readonly #host: FixesHost;
  /** The last write in this visit: how many entries it changed, and where the copy is. */
  written = $state.raw<{ entries: number; backup: string } | null>(null);
  /** Undo would take back that write, not something saved after it. */
  canUndo = $state(false);
  problem = $state('');
  busy = $state(false);

  constructor(host: FixesHost) {
    this.#host = host;
  }

  /** Entries with a fix the file doesn't have yet. */
  waiting = $derived.by(() => fixesWaiting(this.#host.overlay()));

  /** Write what the preview showed. Throws when the file changed since, so the dialog can say so. */
  async write(preview: ToFilePreview): Promise<void> {
    await this.#change(async () => {
      const { backup } = await applyToFile(this.#host.file, preview);
      const entries = preview.plan.records.length;
      this.written = entries && backup ? { entries, backup } : null;
      this.canUndo = !!this.written;
    });
  }

  /** Put the file back as it was before the write. */
  undo = async (): Promise<void> => {
    if (!this.canUndo) return;
    try {
      await this.#change(async () => {
        const { file } = await undoIntakeApply(this.#host.file);
        this.canUndo = false;
        if (file && !file.restored) throw new Error(`The file was edited since, so it was left alone. The copy from before is ${file.backup}`);
        this.written = null;
      });
    } catch (e) {
      this.problem = errorText(e);
    }
  };

  async #change(fn: () => Promise<void>): Promise<void> {
    const { versions, reread, alone, file } = this.#host;
    this.problem = '';
    this.busy = true;
    const before = new Map(versions());
    try {
      await alone(fn);
    } finally {
      try {
        await reread();
        let noted = false;
        for (const [world, log] of Object.entries(this.#host.worlds())) {
          const rows = restamped(log, before, versions());
          if (!Object.keys(rows).length) continue;
          await recordSent(file, { world, name: log.name, at: log.at, packs: {}, rows });
          noted = true;
        }
        if (noted) await reread();
      } finally {
        this.busy = false;
      }
    }
  }
}
