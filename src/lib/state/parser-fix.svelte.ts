/**
 * lib/state/parser-fix.svelte.ts - the Builder's Fix issues dialog: the
 * prompt for the file, or for one object or issue of it, then the reply to
 * review. The step and the reply are kept, so a closed dialog reopens where it
 * was left.
 */
import { reviewedPrompt } from '#lib/agent-answer.ts';
import type { FixScope } from '#lib/engine/audit/index.ts';
import { makeFixPrompt } from '#lib/prompt-client.ts';
import type { ReplyCheck } from '#lib/reply-check.ts';
import {
  notesWithChange,
  type AgentRuns,
  type BuilderFile,
} from './parser-agent-runs.svelte.ts';

export class FixIssues {
  step = $state(0);
  /** The one object or issue it was opened for; null for the whole file. */
  scope = $state.raw<FixScope | null>(null);
  reply = $state('');
  /** What the agent wrote besides the JSON (Review, Couldn't fix…): shown, never merged. */
  notes = $state('');
  /** The reply came from the agent (not pasted by hand). */
  fromAgent = $state(false);

  readonly #file: BuilderFile;
  readonly #runs: AgentRuns;

  constructor(file: BuilderFile, runs: AgentRuns) {
    this.#file = file;
    this.#runs = runs;
  }

  /** Take up the whole file, or one object or issue of it. A run under way keeps the dialog. */
  open(scope: FixScope | null): void {
    const same = JSON.stringify(scope) === JSON.stringify(this.scope);
    if (same || this.#runs.current?.dialog === 'fix') return;
    this.#clear(scope);
    if (this.#runs.error?.dialog === 'fix') this.#runs.error = null;
  }

  /** Done with its reply. */
  reset = (): void => this.#clear(null);

  #clear(scope: FixScope | null): void {
    this.scope = scope;
    this.step = 0;
    this.reply = '';
    this.notes = '';
    this.fromAgent = false;
    this.#runs.end('fix');
  }

  /** The prompt for what's in the editor, its guides in it. Throws when there is nothing to fix. */
  prompt = async (): Promise<string> => {
    const file = this.#file;
    if (!file.docRecord) throw new Error('The file has not parsed yet.');
    const p = await makeFixPrompt(
      {
        file: file.fileName,
        doc: file.docRecord,
        raw: file.docText,
        inHomebrew: !!file.fileParam,
        // What Validate shows; without the full schema the prompt's own checks are the same ones.
        schema: file.schemaErrors(),
        only: this.scope ?? undefined,
      },
      true,
    );
    if (!p.problems)
      throw new Error(
        this.scope
          ? 'Nothing to fix here any more.'
          : 'Nothing to fix: no errors, warnings or lint failures.',
      );
    return p.text;
  };

  /** Try a reply on the file as it is now. */
  check = (reply: string): Promise<ReplyCheck> =>
    this.#file.checkReply(reply, this.scope?.issue);

  /**
   * Run the prompt with the agent: Review changes opens at once with the
   * run's banner, then gets the reply's JSON in its box and the notes beside.
   * Stopped, it goes back to the prompt.
   */
  run = async (prompt: string): Promise<void> => {
    const { pick } = this.#runs;
    this.step = 1;
    this.reply = '';
    this.notes = '';
    this.fromAgent = true;
    const session = this.#runs.start(
      'fix',
      reviewedPrompt(prompt, pick.takesTools),
    );
    const finished = await this.#runs.run(
      'fix',
      session,
      `${pick.label} is fixing the issues`,
      this.check,
      async () => {
        const got = await this.#runs.checked('fix', session, this.check);
        this.reply = got.json;
        this.notes = got.notes;
      },
    );
    if (!finished) this.step = 0;
  };

  /** The reply came from an agent that can be asked to change it. */
  get canAskAgain(): boolean {
    return this.#runs.canAskAgain('fix') && this.fromAgent;
  }

  /** Ask for a change to the reply under review; true when it was made. */
  askForChange = async (request: string): Promise<boolean> => {
    if (!this.canAskAgain) return false;
    return this.#runs.askForChange(
      'fix',
      this.reply,
      request,
      this.check,
      (got) => {
        this.reply = got.json;
        this.notes = notesWithChange(this.notes, request, got.notes);
      },
    );
  };
}
