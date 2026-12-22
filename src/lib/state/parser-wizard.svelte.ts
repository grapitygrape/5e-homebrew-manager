/**
 * lib/state/parser-wizard.svelte.ts - the Builder's conversion wizard: text →
 * a prompt for a model → its reply, for ParserController to merge in. JSON
 * pasted in goes straight to the merge. The step and pasted texts are kept, so
 * a reopened dialog still has them.
 *
 * Each run is logged (engine/conversion-runs.ts): when the agent answers, and
 * again when merged. History shows in place of the steps; a run opened from it
 * fills the three steps again.
 */
import {
  agentPrompt,
  reviewedPrompt,
  type AgentImage,
} from '#lib/agent-answer.ts';
import { listBrewConversions, saveBrewConversion } from '#lib/api/index.ts';
import {
  convertTypes,
  isJsonPaste,
  readTypesReply,
  repairJsonPaste,
  typesPrompt,
} from '#lib/engine/audit/index.ts';
import {
  conversionRunId,
  replyItemCount,
  type ConversionRun,
  type ConversionRunSource,
} from '#lib/engine/conversion-runs.ts';
import {
  makeConvertPrompt,
  type ConvertPromptResult,
} from '#lib/prompt-client.ts';
import type { ReplyCheck } from '#lib/reply-check.ts';
import { errorText } from '#lib/util.ts';
import {
  notesWithChange,
  type AgentRuns,
  type BuilderFile,
} from './parser-agent-runs.svelte.ts';

/** "Spell, Subclass": the types a conversion carries guides for. */
const typeLabels = (types: string[]): string => {
  const all = convertTypes();
  return types.map((t) => all.find((x) => x.type === t)?.label ?? t).join(', ');
};

/** The same types picked, in any order; null (the agent finds them) only matches null. */
const sameTypes = (a: string[] | null, b: string[] | null): boolean =>
  a === null || b === null
    ? a === b
    : a.length === b.length && a.every((t) => b.includes(t));

export class ConversionWizard {
  step = $state(0);
  /** The text pasted to convert. */
  text = $state('');
  /** Pictures of the content, sent to the agent beside the text (desktop). */
  images = $state.raw<AgentImage[]>([]);
  /** The types whose guides the prompt carries; null: the agent finds them first. */
  types = $state<string[] | null>(null);
  reply = $state('');
  /** What the agent wrote besides the JSON: shown, never merged. */
  notes = $state('');
  /** The paste was JSON, so it went straight to the merge. */
  fromJson = $state(false);
  /** The reply came from the agent (not pasted by hand). */
  fromAgent = $state(false);

  /** The run log shows in place of the steps. */
  history = $state(false);
  runs = $state.raw<ConversionRun[]>([]);
  runsLoading = $state(false);
  runsError = $state('');
  /** The past run the steps were filled from, until a new one starts. */
  viewedRun = $state.raw<ConversionRun | null>(null);

  readonly #file: BuilderFile;
  readonly #agents: AgentRuns;
  /** The text the last prompt shown converted, until merged. */
  #prose: string | null = null;
  /** The last prompt shown, for the run a pasted reply makes. */
  #lastPrompt = '';
  /** The run under way: logged when the agent answers, again when merged. */
  #run: ConversionRun | null = null;
  /** Runs of a new source with no file yet, logged once it's created. */
  #pendingRuns: ConversionRun[] = [];

  constructor(file: BuilderFile, agents: AgentRuns) {
    this.#file = file;
    this.#agents = agents;
  }

  // --- steps ----------------------------------------------------------------

  /**
   * Next from the paste: prose goes on to its prompt; JSON (isJsonPaste) has
   * nothing to convert, so it goes to the last step as the reply to merge. No
   * prose comes with it, so its merge keeps no draft.
   */
  next = (): void => {
    if (!this.text.trim() && !this.images.length) return;
    if (!isJsonPaste(this.text)) {
      // This text replaced a JSON paste, whose reply and run aren't its own.
      if (this.fromJson) {
        this.reply = '';
        this.#run = null;
        this.viewedRun = null;
      }
      this.fromJson = false;
      this.step = 1;
      return;
    }
    // A piece cut from a brew file goes in made whole, so the box holds what merges.
    this.reply = repairJsonPaste(this.text) ?? this.text;
    this.notes = '';
    this.fromAgent = false;
    this.#prose = null;
    this.fromJson = true;
    this.step = 2;
    this.#run = this.#newRun('json');
  };

  /** The step buttons: text changed since a JSON paste is taken up as Next would first. */
  go = (step: number): void => {
    if (step > 0 && this.fromJson && this.#run?.pasted !== this.text)
      this.next();
    this.step = step;
  };

  /** Check content's "I'll paste in the reply": the box takes a whole reply, so the agent's notes go. */
  pasteReply = (): void => {
    this.fromAgent = false;
    this.fromJson = false;
    this.notes = '';
    this.step = 2;
    this.#run = this.#newRun('pasted');
    this.#run.prompt = this.#lastPrompt;
  };

  // --- the prompt -----------------------------------------------------------

  /**
   * The convert prompt for the pasted text: with the picked types' guides in
   * it, or (no types picked) pointing at the guides, to copy.
   */
  prompt = async (): Promise<ConvertPromptResult> => {
    // A past run shows the prompt it sent, while its text and types stand.
    const seen = this.viewedRun;
    if (
      seen?.prompt &&
      seen.pasted === this.text &&
      seen.images === this.images.length &&
      sameTypes(seen.types, this.types)
    ) {
      this.#prose = this.text;
      return { text: seen.prompt, statusLabel: '', warnings: [] };
    }
    const result = await this.#makePrompt(this.types ?? undefined);
    this.#prose = this.text;
    this.#lastPrompt = result.text;
    return result;
  };

  #makePrompt(
    types?: string[],
    images = this.images.length,
  ): Promise<ConvertPromptResult> {
    return makeConvertPrompt(
      {
        source: this.text,
        file: this.#file.fileName,
        inHomebrew: !!this.#file.fileParam,
        doc: this.#file.docRecord,
        images,
      },
      types,
    );
  }

  // --- the agent ------------------------------------------------------------

  /** Try a reply on the file as it is now. */
  check = (reply: string): Promise<ReplyCheck> => this.#file.checkReply(reply);

  /**
   * Run the conversion with the agent: the last step opens at once with the
   * run's banner, then gets the reply's JSON in its box and the notes beside.
   * With no types picked, the agent is asked which the text holds first, and
   * the prompt it then gets carries those types' guides. Stopped, it goes back
   * to the prompt.
   */
  run = async (prompt: string): Promise<void> => {
    const agents = this.#agents;
    const { pick } = agents;
    this.step = 2;
    this.fromJson = false;
    this.reply = '';
    this.notes = '';
    this.fromAgent = true;
    const run = this.#newRun('agent');
    run.agent = this.#agentName();
    run.prompt = prompt;
    this.#run = run;
    const images = this.images;
    const session = agents.start('wizard', '', images);
    const finished = await agents.run(
      'wizard',
      session,
      `${pick.label} is working on it`,
      this.check,
      async () => {
        const name = pick.label;
        let types = this.types ?? [];
        if (!this.types) {
          agents.say(
            `${name} is finding the types ${images.length ? 'it' : 'the text'} holds`,
          );
          types = readTypesReply(
            await pick.ask(agentPrompt(typesPrompt(this.text, images.length)), {
              run: session.run,
              images,
            }),
          );
          run.foundTypes = types;
          run.prompt = (await this.#makePrompt(types, images.length)).text;
        }
        agents.say(`${name} is converting: ${typeLabels(types)}`);
        this.#prose = this.text;
        session.prompt = reviewedPrompt(run.prompt, pick.takesTools);
        const got = await agents.checked('wizard', session, this.check);
        run.reply = got.replies.join('\n\n');
        this.reply = run.json = got.json;
        this.notes = run.notes = got.notes;
        run.items = replyItemCount(got.json);
      },
    );
    if (!finished) {
      // Stopped with nothing to show, so there is nothing to log.
      this.step = 1;
      this.#run = null;
      return;
    }
    if (agents.error?.dialog === 'wizard') run.error = agents.error.text;
    await this.#logRun(run);
  };

  /** The reply came from an agent that can be asked to change it. */
  get canAskAgain(): boolean {
    return this.#agents.canAskAgain('wizard') && this.fromAgent;
  }

  /** Ask for a change to the reply under review; true when it was made. */
  askForChange = async (request: string): Promise<boolean> => {
    if (!this.canAskAgain) return false;
    const changed = await this.#agents.askForChange(
      'wizard',
      this.reply,
      request,
      this.check,
      (got) => {
        this.reply = got.json;
        this.notes = notesWithChange(this.notes, request, got.notes);
        if (this.#run)
          this.#run = {
            ...this.#run,
            json: got.json,
            notes: this.notes,
            reply: [this.#run.reply, ...got.replies].join('\n\n'),
            items: replyItemCount(got.json),
          };
      },
    );
    if (changed && this.#run) await this.#logRun(this.#run);
    return changed;
  };

  /** "Claude Code (opus)": the agent and the model picked for it, if one was. */
  #agentName(): string {
    const { pick } = this.#agents;
    const model = pick.agent?.model || pick.setting('model');
    return model ? `${pick.label} (${model})` : pick.label;
  }

  // --- the merge (ParserController.mergeReply) ------------------------------

  /** The text the last prompt converted, once: a later merge with no new prompt keeps none. */
  takeProse(): string | null {
    const prose = this.#prose;
    if (!prose?.trim()) return null;
    this.#prose = null;
    return prose;
  }

  /** The reply is in the file: log its run. Returns why it wasn't logged, else null. */
  async merged(json: string, items: number): Promise<string | null> {
    let run = this.#run;
    // The text changed since that run, so this reply was pasted for another.
    if (!run || (run.source !== 'json' && run.pasted !== this.text)) {
      run = this.#newRun('pasted');
      run.prompt = this.#lastPrompt;
    }
    const notes = this.notes || run.notes;
    const warning = await this.#keepRun({
      ...run,
      json,
      notes,
      items,
      merged: true,
    });
    this.#run = null;
    this.viewedRun = null;
    this.#agents.end('wizard');
    return warning;
  }

  // --- the run log ----------------------------------------------------------

  /** Show the run log, read fresh. */
  showHistory = async (): Promise<void> => {
    this.history = true;
    this.runsError = '';
    if (!this.#file.fileParam) {
      this.runs = [...this.#pendingRuns].reverse();
      return;
    }
    this.runsLoading = true;
    try {
      this.runs = await listBrewConversions(this.#file.fileParam);
    } catch (e) {
      this.runsError = errorText(e);
    } finally {
      this.runsLoading = false;
    }
  };

  /**
   * Fill the three steps from a past run and show its last one: the pasted
   * text, the types and prompt, the JSON and notes. Merging it again updates
   * that run.
   */
  openRun = (run: ConversionRun): void => {
    const agents = this.#agents;
    this.viewedRun = run;
    this.text = run.pasted;
    this.images = [];
    this.types = run.types;
    this.reply = run.json;
    this.notes = run.notes;
    this.fromAgent = run.source === 'agent';
    this.fromJson = run.source === 'json';
    this.#prose = run.source === 'json' ? null : run.pasted;
    this.#lastPrompt = run.prompt;
    agents.error = run.error ? { dialog: 'wizard', text: run.error } : null;
    this.#run = { ...run };
    agents.end('wizard');
    if (run.source === 'agent' && run.prompt)
      agents.start(
        'wizard',
        reviewedPrompt(run.prompt, agents.pick.takesTools),
        [],
        run.json,
      );
    this.history = false;
    this.step = 2;
  };

  /** A new source has its file now: log the runs held for it. Returns warnings. */
  async logPendingRuns(): Promise<string[]> {
    const runs = this.#pendingRuns;
    this.#pendingRuns = [];
    const warnings: string[] = [];
    for (const run of runs) {
      const warning = await this.#keepRun(run);
      if (warning) warnings.push(warning);
    }
    return warnings;
  }

  #newRun(source: ConversionRunSource): ConversionRun {
    const now = new Date();
    this.viewedRun = null;
    return {
      id: conversionRunId(now),
      at: now.toISOString(),
      source,
      pasted: this.text,
      images: this.images.length,
      types: this.types ? [...this.types] : null,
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

  /** Log a run; returns why it wasn't, else null. A new source's wait for its file. */
  async #keepRun(run: ConversionRun): Promise<string | null> {
    const copy = { ...run };
    if (!this.#file.fileParam) {
      this.#pendingRuns = [
        ...this.#pendingRuns.filter((r) => r.id !== copy.id),
        copy,
      ];
      return null;
    }
    try {
      await saveBrewConversion(this.#file.fileParam, copy);
      return null;
    } catch (e) {
      return `The run wasn't added to the conversion history: ${errorText(e)}`;
    }
  }

  async #logRun(run: ConversionRun): Promise<void> {
    const warning = await this.#keepRun(run);
    if (warning) this.#file.note = { ok: false, text: warning };
  }
}
