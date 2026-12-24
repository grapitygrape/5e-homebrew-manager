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
  openExternalTarget,
  saveIntakeCallSize,
  savePastedIntakeReply,
  undoIntakeApply,
} from '#lib/api/index.ts';
import { sendTarget, type SendProvider } from '#lib/intake-send.ts';
import { copyText } from '#lib/clipboard.ts';
import {
  acceptAll,
  buildReview,
  DEFAULT_CALL_TOKENS,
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
  applyToFile,
  askFailedAgain,
  checkIntakeReplies,
  intakeStatus,
  planIntakeRun,
  previewApplyToFile,
  type ToFilePreview,
} from '#lib/intake-run.ts';
import { errorText, plural, type Obj } from '#lib/util.ts';

export type IntakeBusy = '' | 'plan' | 'check' | 'apply' | 'undo' | 'to-file';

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
  /** Plan every record; off, only those the gate finds a gap in. */
  everything = $state(true);
  busy = $state<IntakeBusy>('');
  progress = $state<{ done: number; total: number } | null>(null);
  banner = $state<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  /** Why a pasted reply wasn't kept, by call id. */
  pasteError = $state<Record<string, string>>({});
  /** "Apply to file": what it would change, shown for confirmation. */
  toFile = $state.raw<ToFilePreview | null>(null);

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
  /** The call size a plan uses: this book's, else the app's, else the default (tokens of records per call). */
  callTokens = $derived(this.files?.state.callTokens ?? this.files?.appCallTokens ?? DEFAULT_CALL_TOKENS);
  /** Where that size comes from. */
  callSizeFrom = $derived<'book' | 'app' | 'default'>(
    this.files?.state.callTokens ? 'book' : this.files?.appCallTokens ? 'app' : 'default',
  );
  /** Accepted records with 5etools fields not yet written into the file ("apply to file"). */
  toFileCount = $derived(
    Object.values(this.files?.overlay.records ?? {}).filter((r) => r.native?.some((n) => !n.written)).length,
  );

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
      const out = await planIntakeRun(this.file, { gapsOnly: !this.everything, ctx });
      await this.load();
      const fixes = out.fixes
        ? ` ${out.fixes} ${plural(out.fixes, 'fix', 'fixes')} the manager made itself (table roll headers) ${out.fixes === 1 ? 'is' : 'are'} ready to review.`
        : '';
      this.banner = out.calls
        ? {
            tone: 'ok',
            text: `${out.calls} ${plural(out.calls, 'request')} of up to about ${Math.round(out.callTokens / 1000)}k tokens of records ready for ${out.gated} ${plural(out.gated, 'record')}${out.reused ? ` (${out.reused} already written)` : ''}${out.retired ? `; ${out.retired} unanswered from an earlier split set aside` : ''}. Answer them with Claude Code, or copy each one below.${fixes}`,
          }
        : { tone: 'ok', text: `Nothing to ask: every record the check picks is answered or decided.${fixes}` };
    });

  check = (call?: string) =>
    this.#run('check', async () => {
      const ctx = await this.#context();
      const out = await checkIntakeReplies(this.file, {
        ctx,
        ...(call ? { call } : {}),
        onProgress: (done, total) => (this.progress = { done, total }),
      });
      const asked = await askFailedAgain(this.file, { ctx });
      await this.load();
      await this.#refreshBrew();
      this.banner = !out.checked
        ? { tone: 'ok', text: 'No new replies to check.' }
        : {
            tone: out.invalid ? 'warn' : 'ok',
            text: `Checked ${out.checked} ${plural(out.checked, 'reply', 'replies')}: ${out.change} to review, ${out.keep} need no change, ${out.invalid} failed the checks.${asked ? ` ${asked} ${plural(asked, 'request')} asked again with what failed.` : ''}${out.schema ? '' : " The schema check didn't run (the schema isn't available)."}`,
          };
    });

  /** Set the call size for this book (null: back to the app's), or for every book. */
  async setCallSize(size: number | null, scope: 'book' | 'app' = 'book') {
    try {
      await saveIntakeCallSize(this.file, scope === 'app' ? { app: size, book: null } : { book: size });
      await this.load();
      this.banner = {
        tone: 'ok',
        text: `Call size set to about ${Math.round(this.callTokens / 1000)}k tokens of records${scope === 'app' ? ' for every book' : ' for this book'}. Plan a run to split the requests again; answered ones are kept.`,
      };
    } catch (e) {
      this.banner = { tone: 'error', text: errorText(e) };
    }
  }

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
      const { restored, file } = await undoIntakeApply(this.file);
      await this.load();
      if (file?.restored) await this.#context(true).catch(() => undefined);
      this.banner = !restored
        ? { tone: 'warn', text: 'Nothing to undo.' }
        : !file
          ? { tone: 'ok', text: 'Undone: your decisions are back as they were before the last apply.' }
          : file.restored
            ? { tone: 'ok', text: `Undone: ${this.file} is back as it was before it was written into, and so are your decisions.` }
            : {
                tone: 'warn',
                text: `Undone: your decisions are back as they were. ${this.file} was edited after it was written into, so it was left alone; the copy from before the write is ${file.backup}.`,
              };
    });

  /** A call as the one prompt to paste into a chat. */
  async #prompt(call: string): Promise<string> {
    const meta = this.files?.calls.find((c) => c.id === call);
    const text = await getIntakeCallPrompt(this.file, call);
    if (!meta || text == null) throw new Error("This request's file is missing. Plan the run again.");
    return pastePrompt(meta, promptFromCallFile(text));
  }

  async copyPrompt(call: string) {
    try {
      await copyText(await this.#prompt(call));
      this.banner = { tone: 'ok', text: 'Copied. Paste it into a chat with Claude, then paste the whole answer into the box.' };
    } catch (e) {
      this.banner = { tone: 'error', text: errorText(e) };
    }
  }

  /** "Send to…": open the provider's new chat with the prompt filled in, or copy it and open the provider. */
  async sendPrompt(call: string, provider: SendProvider) {
    try {
      const prompt = await this.#prompt(call);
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

  /** "Apply to file", first step: work out what it would change, for the confirmation. */
  previewToFile = () =>
    this.#run('to-file', async () => {
      const preview = await previewApplyToFile(this.file);
      const { plan } = preview;
      if (!plan.changed && !plan.marked) {
        this.banner = {
          tone: plan.skipped.length ? 'warn' : 'ok',
          text: plan.skipped.length
            ? `Nothing can be written: ${plan.skipped.map((k) => k.reason).join('; ')}.`
            : 'Nothing to write: no accepted 5etools fields are waiting.',
        };
        return;
      }
      this.toFile = preview;
    });

  cancelToFile() {
    this.toFile = null;
  }

  /** "Apply to file", second step: write what the confirmation showed. */
  confirmToFile = () =>
    this.#run('to-file', async () => {
      const preview = this.toFile;
      this.toFile = null;
      if (!preview) return;
      const out = await applyToFile(this.file, preview);
      await this.load();
      // The file changed: read it again for the counts and the cards.
      await this.#context(true).catch(() => undefined);
      this.banner = out.written
        ? {
            tone: 'ok',
            text: `Wrote ${out.written} ${plural(out.written, 'record')} into ${this.file}. The file as it was is backed up in the app data${out.backup ? ` (${out.backup})` : ''}.`,
          }
        : { tone: 'ok', text: `The file already had ${out.marked === 1 ? 'that change' : 'those changes'}; marked as written.` };
    });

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
