/**
 * lib/state/parser-agent-runs.svelte.ts - the agent the Builder's dialogs
 * ask, and the run under way: its session, progress, Stop, and trying a reply
 * on the file before the creator sees it (lib/checked-answer.ts). One run at
 * a time, for whichever dialog started it. What each dialog asks and does
 * with the answer is in parser-fix.svelte.ts and parser-wizard.svelte.ts.
 */
import type { AgentImage } from '#lib/agent-answer.ts';
import { AgentProgress } from '#lib/agent-progress.ts';
import { watchAgentRun } from '#lib/agent-tools.ts';
import { checkedAnswer, type CheckedAnswer } from '#lib/checked-answer.ts';
import type { FixPromptSource } from '#lib/prompt-client.ts';
import type { ReplyCheck } from '#lib/reply-check.ts';
import { errorText } from '#lib/util.ts';
import { AgentPick, AgentStopped } from './agent-pick.svelte.ts';
import type { ParserNote } from './parser-llm.ts';

/** The open file, as the dialogs see it. ParserController is one. */
export interface BuilderFile {
  readonly fileName: string;
  /** Its name in the homebrew folder; '' when it isn't there. */
  readonly fileParam: string;
  /** The last successfully parsed document, and its text. */
  readonly docRecord: Record<string, unknown> | null;
  readonly docText: string;
  /** What the header shows of the last action. */
  note: ParserNote | null;
  /** The full schema's errors; undefined until the schema has loaded. */
  schemaErrors(): FixPromptSource['schema'];
  /** Try a reply on the file as it is now, against one issue when given. */
  checkReply(reply: string, issue?: string): Promise<ReplyCheck>;
}

export type AgentDialog = 'fix' | 'wizard';

/** An agent run from a Builder dialog: which one, and what it is doing now. */
export interface AgentRun {
  dialog: AgentDialog;
  phase: string;
  /** The step it is on, from its own progress ("Thinking"); '' until it says. */
  doing: string;
  /** Stop was pressed. */
  stopping: boolean;
}

/** What a dialog's agent has been asked, so it can be asked for more. */
export interface AgentSession {
  /** The run's id: names the open session while there is one. */
  run: string;
  /** What it first answered, whole: with no open session, a follow-up carries it again. */
  prompt: string;
  /** Its JSON as it last stood. */
  json: string;
  images: AgentImage[];
  stopped: boolean;
}

type CheckReply = (json: string) => Promise<ReplyCheck>;

/** A dialog's notes with a change it asked for, and what the agent said of it. */
export const notesWithChange = (
  notes: string,
  request: string,
  answer: string,
): string =>
  [notes, `Your change: ${request.trim()}\n${answer}`.trim()]
    .filter(Boolean)
    .join('\n\n');

export class AgentRuns {
  /** The agent Fix issues and the wizard's prompts go to (desktop only). */
  readonly pick = new AgentPick();
  /** The run under way, for the dialog it is for, and what it is doing now. */
  current = $state<AgentRun | null>(null);
  error = $state<{ dialog: AgentDialog; text: string } | null>(null);

  readonly #file: BuilderFile;
  #sessions: Partial<Record<AgentDialog, AgentSession>> = {};
  /** The session answering now. */
  #asking: AgentSession | null = null;
  #progress = new AgentProgress();
  /** The page was left while the agent worked: its session closes when it's done. */
  #left = false;

  constructor(file: BuilderFile) {
    this.#file = file;
  }

  // --- sessions -------------------------------------------------------------

  /** Open a dialog's session, closing its last. `json`: a past run's answer, to go on from. */
  start(
    dialog: AgentDialog,
    prompt: string,
    images: AgentImage[] = [],
    json = '',
  ): AgentSession {
    this.end(dialog);
    return (this.#sessions[dialog] = {
      run: crypto.randomUUID(),
      prompt,
      json,
      images,
      stopped: false,
    });
  }

  end(dialog: AgentDialog): void {
    const session = this.#sessions[dialog];
    if (!session) return;
    delete this.#sessions[dialog];
    // One left open closes by itself after a while.
    void this.pick.end(session.run).catch(() => undefined);
  }

  /** The page is going away. */
  leave(): void {
    this.#left = true;
    if (!this.current) this.#endAll();
  }

  #endAll(): void {
    this.end('fix');
    this.end('wizard');
  }

  // --- a run ----------------------------------------------------------------

  /**
   * One agent run for a dialog, with what it's doing now; an error stays for
   * the dialog to show. Resolves false when it was stopped.
   */
  async run(
    dialog: AgentDialog,
    session: AgentSession,
    phase: string,
    check: CheckReply,
    work: () => Promise<void>,
  ): Promise<boolean> {
    this.error = null;
    this.current = { dialog, phase, doing: '', stopping: false };
    this.#progress = new AgentProgress();
    this.#asking = session;
    let unwatch = () => {};
    try {
      unwatch = await watchAgentRun(session.run, {
        progress: (e) => {
          if (this.current) this.current.doing = this.#progress.read(e);
        },
        tools: { doc: () => this.#file.docRecord, check },
      });
      await work();
      return true;
    } catch (e) {
      if (session.stopped) return false;
      this.error = { dialog, text: errorText(e) };
      return true;
    } finally {
      unwatch();
      this.#asking = null;
      this.current = null;
      if (this.#left) this.#endAll();
    }
  }

  /** The run moved on to another part of its work. */
  say(phase: string): void {
    if (!this.current) return;
    this.#progress = new AgentProgress();
    this.current = { ...this.current, phase, doing: '' };
  }

  /** One checked answer from a dialog's session; why its fixing ended early shows as the dialog's error. */
  async checked(
    dialog: AgentDialog,
    session: AgentSession,
    check: CheckReply,
    change?: Parameters<typeof checkedAnswer>[2],
  ): Promise<CheckedAnswer> {
    const got = await checkedAnswer(
      session.prompt,
      {
        ask: async (prompt, followUp) => {
          if (session.stopped) throw new AgentStopped();
          return this.pick.ask(prompt, {
            run: session.run,
            followUp,
            images: session.images,
            keep: true,
            tools: this.pick.takesTools,
          });
        },
        check,
        fixing: (n) =>
          this.say(
            `${this.pick.label} is fixing ${n === 1 ? 'an error' : `${n} errors`} the check found`,
          ),
      },
      change,
    );
    session.json = got.json;
    if (got.warning) this.error = { dialog, text: got.warning };
    return got;
  }

  /** Stop the agent. What it had finished stays. */
  stop = (): void => {
    const session = this.#asking;
    if (!session || !this.current) return;
    session.stopped = true;
    this.current.stopping = true;
    // Between two answers there is nothing to stop; the next one isn't asked.
    void this.pick.stop(session.run).catch(() => undefined);
  };

  // --- asking for a change --------------------------------------------------

  /** The dialog has a session that can be asked for more now. */
  canAskAgain(dialog: AgentDialog): boolean {
    return this.pick.ready && !this.current && !!this.#sessions[dialog];
  }

  /**
   * Ask for a change to `json`, the reply as the creator left it. The agent
   * answers with the entries it changed, laid over that; `apply` takes the
   * result. Resolves true when it did; a failed or stopped one applies nothing.
   */
  async askForChange(
    dialog: AgentDialog,
    json: string,
    request: string,
    check: CheckReply,
    apply: (got: CheckedAnswer) => void,
  ): Promise<boolean> {
    const session = this.#sessions[dialog];
    if (!session || !request.trim() || !this.canAskAgain(dialog)) return false;
    session.stopped = false;
    let changed = false;
    await this.run(
      dialog,
      session,
      `${this.pick.label} is making your change`,
      check,
      async () => {
        apply(
          await this.checked(dialog, session, check, {
            json,
            request,
            edited: json !== session.json,
          }),
        );
        changed = true;
      },
    );
    return changed;
  }
}
