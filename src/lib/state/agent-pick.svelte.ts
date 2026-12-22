/**
 * lib/state/agent-pick.svelte.ts - the agent the Builder's prompts go to
 * (Fix issues, the wizard's Check content step): the one saved in the intake
 * settings, so it is the same pick as Build New Source's, with its model and
 * thinking settings. Desktop only; the web app can't start an agent.
 */
import {
  agentLabel,
  agentMissing,
  readAgentChoice,
  type AgentAnswer,
  type AgentAsk,
  type AgentChoice,
  type AgentId,
  type AgentSettingCategory,
  type AgentSettingOption,
} from '#lib/agent-answer.ts';
import {
  askAgent,
  endAgentRun,
  getAgentOptions,
  getIntakeAgent,
  setIntakeAgent,
  stopAgentRun,
} from '#lib/api/intake.ts';
import { errorText } from '#lib/util.ts';

export interface AgentPickIo {
  agent(): Promise<AgentChoice | null>;
  setAgent(agent: AgentChoice | null): Promise<void>;
  options(): Promise<AgentSettingOption[]>;
  ask(ask: AgentAsk): Promise<AgentAnswer>;
  stop(run: string): Promise<void>;
  end(run: string): Promise<void>;
}

/** The creator pressed Stop. */
export class AgentStopped extends Error {
  constructor() {
    super('Stopped.');
  }
}

const appIo: AgentPickIo = {
  agent: getIntakeAgent,
  setAgent: setIntakeAgent,
  options: getAgentOptions,
  // The creator is watching these: what the agent asks permission for comes to them (AgentPermissionPrompt).
  ask: (ask) => askAgent({ ...ask, confirm: true }),
  stop: stopAgentRun,
  end: endAgentRun,
};

export class AgentPick {
  agent = $state.raw<AgentChoice | null>(null);
  /** The model and thinking settings the agent offers; null until read. */
  options = $state.raw<AgentSettingOption[] | null>(null);
  reading = $state(false);
  optionsError = $state('');
  /** Why the pick wasn't saved, else ''. */
  error = $state('');
  #loaded = false;
  readonly #io: AgentPickIo;

  constructor(io: AgentPickIo = appIo) {
    this.#io = io;
  }

  /** The agent can be asked: one is picked with what it needs. */
  get ready(): boolean {
    return !!this.agent && !agentMissing(this.agent);
  }

  get label(): string {
    return this.agent ? agentLabel(this.agent) : '';
  }

  /** It can be offered the app's tools; an API only answers. */
  get takesTools(): boolean {
    return !!this.agent && this.agent.id !== 'api';
  }

  /** Stop a run's answer under way (its `ask` then throws AgentStopped). */
  stop(run: string): Promise<void> {
    return this.#io.stop(run);
  }

  /** Done with a run: its session closes. */
  end(run: string): Promise<void> {
    return this.#io.end(run);
  }

  /** Read the saved pick once, and the agent's settings. */
  async load(): Promise<void> {
    if (this.#loaded) return;
    this.#loaded = true;
    try {
      this.agent = await this.#io.agent();
    } catch (e) {
      this.error = errorText(e);
    }
    await this.loadOptions();
  }

  /** It starts the agent for a moment, so once per agent picked. */
  async loadOptions(): Promise<void> {
    if (!this.agent || this.agent.id === 'api' || this.reading || this.options) return;
    this.reading = true;
    this.optionsError = '';
    try {
      this.options = await this.#io.options();
    } catch (e) {
      this.options = [];
      this.optionsError = errorText(e);
    } finally {
      this.reading = false;
    }
  }

  /** What was typed for the others is kept; a model picked for one agent isn't another's. */
  async choose(id: AgentId | ''): Promise<void> {
    if (id === (this.agent?.id ?? '')) return;
    const next: AgentChoice | null = id ? { ...this.agent, id } : null;
    if (next) delete next.config;
    this.options = null;
    this.optionsError = '';
    if (await this.#save(next)) await this.loadOptions();
  }

  /** '' leaves the setting to the agent. */
  async setSetting(category: AgentSettingCategory, value: string): Promise<void> {
    if (!this.agent) return;
    const config = { ...this.agent.config };
    if (value) config[category] = value;
    else delete config[category];
    const next: AgentChoice = { ...this.agent, config };
    if (!Object.keys(config).length) delete next.config;
    await this.#save(next);
  }

  /** The value picked for a setting, else the agent's own. */
  setting(category: AgentSettingCategory): string {
    return this.agent?.config?.[category] ?? this.options?.find((o) => o.category === category)?.current ?? '';
  }

  /** A custom agent's command, or the API's base URL, model or how many at once. */
  async setField(field: 'command' | 'baseUrl' | 'model' | 'concurrency', value: string): Promise<void> {
    if (!this.agent) return;
    const next = readAgentChoice({ ...this.agent, [field]: field === 'concurrency' ? Number(value) : value.trim() });
    if (!next || JSON.stringify(next) === JSON.stringify(this.agent)) return;
    await this.#save(next);
  }

  /** The agent's whole answer. Throws with why there is none; AgentStopped when it was stopped. */
  async ask(prompt: string, opts: Omit<AgentAsk, 'prompt' | 'confirm'> = {}): Promise<string> {
    const agent = this.agent;
    if (!agent || agentMissing(agent)) throw new Error(agent ? agentMissing(agent) : 'Pick an agent first.');
    let answer: AgentAnswer;
    try {
      answer = await this.#io.ask({ prompt, ...opts });
    } catch (e) {
      throw new Error(`${agentLabel(agent)} couldn't answer: ${errorText(e)}`);
    }
    if (answer.stopReason === 'cancelled') throw new AgentStopped();
    if (answer.stopReason !== 'end_turn')
      throw new Error(`${agentLabel(agent)} stopped before it finished (${answer.stopReason}).`);
    return answer.text;
  }

  async #save(agent: AgentChoice | null): Promise<boolean> {
    this.error = '';
    try {
      await this.#io.setAgent(agent);
      this.agent = agent;
      return true;
    } catch (e) {
      this.error = `The agent wasn't saved: ${errorText(e)}`;
      return false;
    }
  }
}
