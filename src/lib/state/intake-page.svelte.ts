/**
 * lib/state/intake-page.svelte.ts — the Prepare for Foundry page
 * (routes/files/foundry-prep) for one homebrew file: the intake's files, the
 * brew as the intake reads it, the decisions staged until Apply, and the
 * page's actions. Thin: the logic is engine/intake/review.ts and the steps
 * are lib/intake-run.ts; this keeps their results in runes for the page.
 *
 * Nothing is written to the run's decisions until Apply; plan, check and a
 * pasted reply write their own files (calls, replies, results) as they do
 * from the script.
 */
import {
  getIntakeCallPrompt,
  getIntakeFiles,
  savePastedIntakeReply,
  undoIntakeApply,
} from '#lib/api/index.ts';
import { copyText } from '#lib/clipboard.ts';
import {
  acceptAll,
  buildReview,
  isKeep,
  pastePrompt,
  promptFromCallFile,
  runSummary,
  type IntakeContext,
  type IntakeFiles,
  type Staged,
  type StagedDecision,
} from '#lib/engine/intake/index.ts';
import {
  applyIntakeStaged,
  checkIntakeReplies,
  intakeStatus,
  planIntakeRun,
} from '#lib/intake-run.ts';
import { errorText, plural, type Obj } from '#lib/util.ts';

export type IntakeBusy = '' | 'plan' | 'check' | 'apply' | 'undo';

export class IntakePage {
  readonly file: string;

  files = $state.raw<IntakeFiles | null>(null);
  loadError = $state('');
  /** The brew as the intake reads it: counts, and each record's text for the cards. */
  brew = $state.raw<{ records: number; gated: number; stale: number; open: number } | null>(null);
  texts = $state.raw<Map<string, Obj> | null>(null);
  brewError = $state('');
  #ctx: Promise<IntakeContext> | null = null;

  staged = $state<Staged>({});
  /** The family shown; the first one when unset. */
  family = $state<string | null>(null);
  showKept = $state(false);
  /** Plan every record, not only those the gate picks. */
  everything = $state(false);
  busy = $state<IntakeBusy>('');
  progress = $state<{ done: number; total: number } | null>(null);
  banner = $state<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  /** Why a pasted reply wasn't kept, by call id. */
  pasteError = $state<Record<string, string>>({});

  review = $derived(this.files ? buildReview(this.files) : null);
  summary = $derived(
    this.files
      ? runSummary(this.files, this.brew ? { records: this.brew.records, gated: this.brew.gated, stale: this.brew.stale } : undefined)
      : null,
  );
  current = $derived(
    this.review?.families.find((f) => f.id === this.family) ?? this.review?.families[0] ?? null,
  );
  visible = $derived(this.current?.items.filter((i) => this.showKept || !isKeep(i)) ?? []);
  bulk = $derived(this.current ? acceptAll(this.current, this.staged) : null);
  stagedCount = $derived(Object.keys(this.staged).length);

  constructor(file: string) {
    this.file = file;
  }

  /** The brew read for the intake, once per visit (plan reads it again). */
  #context(fresh = false): Promise<IntakeContext> {
    if (fresh || !this.#ctx) {
      this.#ctx = intakeStatus(this.file).then((s) => {
        this.#setBrew(s);
        return s.ctx;
      });
      this.#ctx.catch((e) => {
        this.brewError = errorText(e);
        this.#ctx = null;
      });
    }
    return this.#ctx;
  }

  #setBrew(s: Awaited<ReturnType<typeof intakeStatus>>) {
    this.brew = { records: s.records, gated: s.gaps.gated, stale: s.gaps.stale, open: s.gaps.open };
    this.texts = new Map([...s.ctx.record].map(([id, r]) => [id, r.text]));
    this.brewError = '';
  }

  async #refreshBrew() {
    if (!this.#ctx) return;
    try {
      this.#setBrew(await intakeStatus(this.file, { ctx: await this.#ctx }));
    } catch (e) {
      this.brewError = errorText(e);
    }
  }

  async load(): Promise<void> {
    try {
      this.files = await getIntakeFiles(this.file);
      this.loadError = '';
    } catch (e) {
      this.loadError = errorText(e);
    }
  }

  /** Open the page: the files first, then the brew in the background. */
  async open(): Promise<void> {
    await this.load();
    this.#context().catch(() => undefined);
  }

  async #run(kind: IntakeBusy, fn: () => Promise<void>) {
    this.busy = kind;
    this.banner = null;
    try {
      await fn();
    } catch (e) {
      this.banner = { tone: 'error', text: errorText(e) };
    } finally {
      this.busy = '';
      this.progress = null;
    }
  }

  plan = () =>
    this.#run('plan', async () => {
      const ctx = await this.#context(true);
      const out = await planIntakeRun(this.file, { all: this.everything, ctx });
      await this.load();
      this.banner = out.calls
        ? {
            tone: 'ok',
            text: `${out.calls} ${plural(out.calls, 'request')} ready for ${out.gated} ${plural(out.gated, 'record')}${out.reused ? ` (${out.reused} already written)` : ''}. Answer them with Claude Code, or copy each one below.`,
          }
        : { tone: 'ok', text: 'Nothing to ask: every record the check picks is answered or decided.' };
    });

  check = (call?: string) =>
    this.#run('check', async () => {
      const ctx = await this.#context();
      const out = await checkIntakeReplies(this.file, {
        ctx,
        ...(call ? { call } : {}),
        onProgress: (done, total) => (this.progress = { done, total }),
      });
      await this.load();
      await this.#refreshBrew();
      this.banner = !out.checked
        ? { tone: 'ok', text: 'No new replies to check.' }
        : {
            tone: out.invalid ? 'warn' : 'ok',
            text: `Checked ${out.checked} ${plural(out.checked, 'reply', 'replies')}: ${out.change} to review, ${out.keep} need no change, ${out.invalid} failed the checks.${out.schema ? '' : " The schema check didn't run (the schema isn't available)."}`,
          };
    });

  stage(id: string, d: StagedDecision) {
    this.staged[id] = d;
  }

  unstage(id: string) {
    delete this.staged[id];
  }

  /** Accept every proposal "accept all" covers in the family shown. */
  acceptFamily() {
    for (const id of this.bulk?.ready ? this.bulk.ids : []) this.staged[id] = { decision: 'accept' };
  }

  discard() {
    this.staged = {};
  }

  apply = () =>
    this.#run('apply', async () => {
      const out = await applyIntakeStaged(this.file, $state.snapshot(this.staged));
      this.staged = {};
      await this.load();
      const parts = [
        out.accepted && `${out.accepted} accepted`,
        out.rejected && `${out.rejected} rejected`,
        out.redo && `${out.redo} to ask again`,
      ].filter(Boolean);
      this.banner = parts.length
        ? {
            tone: out.skipped.length ? 'warn' : 'ok',
            text: `Applied: ${parts.join(', ')}. Accepted results go into the next Export to Foundry.${out.skipped.length ? ` ${out.skipped.length} changed since you decided and were left alone.` : ''}`,
          }
        : { tone: 'warn', text: 'Nothing applied: those records changed since you decided.' };
    });

  undo = () =>
    this.#run('undo', async () => {
      const { restored } = await undoIntakeApply(this.file);
      await this.load();
      this.banner = restored
        ? { tone: 'ok', text: 'Undone: your decisions are back as they were before the last apply.' }
        : { tone: 'warn', text: 'Nothing to undo.' };
    });

  async copyPrompt(call: string) {
    try {
      const meta = this.files?.calls.find((c) => c.id === call);
      const text = await getIntakeCallPrompt(this.file, call);
      if (!meta || text == null) throw new Error("This request's file is missing. Plan the run again.");
      await copyText(pastePrompt(meta, promptFromCallFile(text)));
      this.banner = { tone: 'ok', text: 'Copied. Paste it into a chat with Claude, then paste the whole answer into the box.' };
    } catch (e) {
      this.banner = { tone: 'error', text: errorText(e) };
    }
  }

  /** Keep a pasted answer as the call's reply, then check it. */
  async savePaste(call: string, text: string) {
    try {
      await savePastedIntakeReply(this.file, call, text);
    } catch (e) {
      this.pasteError[call] = `Not kept: ${errorText(e)}`;
      return;
    }
    delete this.pasteError[call];
    await this.check(call);
  }
}
