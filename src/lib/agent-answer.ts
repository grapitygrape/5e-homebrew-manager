/**
 * lib/agent-answer.ts — answering a run's requests with the creator's own
 * coding agent, desktop only (2026-12-17: the way Zed runs external
 * agents, so it works on their own sign-in and plan with no API key). The
 * app starts the agent and speaks the Agent Client Protocol to it
 * (crates/hm-core/src/acp_agent.rs); this side holds the agents to pick
 * from (the same ids), the note that goes before each request, and the loop
 * that asks for every waiting request, a few at a time, keeping each answer
 * as the request's reply. The backup for a creator with no agent is an
 * OpenAI-compatible API they enter, any provider (crates/hm-core/src/
 * model_api.rs); its key stays in their environment.
 */
import { errorText } from './util.ts';

export type AgentId = 'claude-acp' | 'gemini' | 'codex-acp' | 'custom' | 'api';

/**
 * The agent saved in the intake settings: one from the ACP registry, a typed
 * command, or an API. What was typed for the others is kept, so switching
 * back finds it.
 */
export interface AgentChoice {
  id: AgentId;
  /** For `custom`: the command line that starts an ACP agent. */
  command?: string;
  /** For `api`: the OpenAI-compatible base URL, e.g. `https://api.openai.com/v1`. */
  baseUrl?: string;
  /** For `api`: the model to ask, as the provider names it. */
  model?: string;
  /** For `api`: requests sent at once (a local server may take only one). */
  concurrency?: number;
  /**
   * For an ACP agent: the value picked for each of its session settings, by
   * ACP's category (`model`, `thought_level`). Set on every session it opens;
   * a value the agent no longer offers is left at the agent's own.
   */
  config?: Partial<Record<AgentSettingCategory, string>>;
}

/** The ACP session settings the page offers. */
export type AgentSettingCategory = 'model' | 'thought_level';
export const AGENT_SETTING_CATEGORIES: readonly AgentSettingCategory[] = ['model', 'thought_level'];

/** One setting an ACP agent reports in its new session (`configOptions`), flattened. */
export interface AgentSettingOption {
  category: AgentSettingCategory;
  /** Its name as the agent shows it ("Model"). */
  name: string;
  /** The value the agent uses unless told otherwise. */
  current: string;
  choices: { value: string; name: string }[];
}

/** A picture sent with a prompt. */
export interface AgentImage {
  mimeType: string;
  /** Base64. */
  data: string;
}

/** One request for the saved agent (crates/hm-core/src/acp_agent.rs, `Ask`). */
export interface AgentAsk {
  prompt: string;
  /** The same request for a session that still holds this run's earlier turns; `prompt` stands alone. */
  followUp?: string;
  /** The creator is watching: permission requests come to the window instead of being refused. */
  confirm?: boolean;
  /** An id for the run, to stop it, watch it or go on with it. */
  run?: string;
  images?: AgentImage[];
  /** Hold the session for a follow-up. */
  keep?: boolean;
  /** Offer the app's read-only tools (agent-tools.ts). */
  tools?: boolean;
}

/** What the agent wrote back, and ACP's stop reason (`end_turn` when it finished, `cancelled` when it was stopped). */
export interface AgentAnswer {
  text: string;
  stopReason: string;
  /** The model and thinking level the session ran with, by name, when the agent reported them. */
  used?: { model?: string; thinking?: string };
}

export const AGENTS: readonly { id: AgentId; label: string }[] = [
  { id: 'claude-acp', label: 'Claude' },
  { id: 'gemini', label: 'Gemini CLI' },
  { id: 'codex-acp', label: 'Codex' },
  { id: 'custom', label: 'Another agent' },
  { id: 'api', label: 'An API (backup)' },
];

export const agentLabel = (a: AgentChoice): string =>
  a.id === 'custom'
    ? a.command?.trim() || 'your agent'
    : a.id === 'api'
      ? a.model?.trim() || 'the API'
      : (AGENTS.find((x) => x.id === a.id)?.label ?? a.id);

/** What the choice still needs before it can answer; empty when ready. */
export function agentMissing(a: AgentChoice): string {
  if (a.id === 'custom' && !a.command?.trim()) return 'Enter the command that starts your agent.';
  if (a.id === 'api' && (!a.baseUrl?.trim() || !a.model?.trim())) return "Enter the API's base URL and the model to ask.";
  return '';
}

export const MAX_AT_ONCE = 8;

/** A saved choice as read from the settings file; anything else is no choice. */
export function readAgentChoice(raw: unknown): AgentChoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!AGENTS.some((a) => a.id === r.id)) return null;
  const out: AgentChoice = { id: r.id as AgentId };
  for (const k of ['command', 'baseUrl', 'model'] as const) if (typeof r[k] === 'string') out[k] = r[k];
  const n = r.concurrency;
  if (typeof n === 'number' && Number.isInteger(n) && n >= 1) out.concurrency = Math.min(n, MAX_AT_ONCE);
  if (r.config && typeof r.config === 'object') {
    const config: AgentChoice['config'] = {};
    for (const c of AGENT_SETTING_CATEGORIES) {
      const v = (r.config as Record<string, unknown>)[c];
      if (typeof v === 'string' && v) config[c] = v;
    }
    if (Object.keys(config).length) out.config = config;
  }
  return out;
}

/** "Opus · Thinking: high", from what an answer reported; empty when it said neither. */
export function usedLabel(used: AgentAnswer['used']): string {
  return [used?.model, used?.thinking ? `Thinking: ${used.thinking}` : ''].filter(Boolean).join(' · ');
}

/** Requests asked at once: each agent request is a process of its own; an API takes what the creator set. */
export const AGENT_AT_ONCE = 3;
export const atOnceFor = (a: AgentChoice): number => (a.id === 'api' ? (a.concurrency ?? 1) : AGENT_AT_ONCE);

/** The agent works in an empty folder with every permission refused; the request holds all it needs. */
const PREFACE = [
  'This is a request from the 5e Homebrew Manager, and a program reads your answer.',
  "Answer from this message alone: don't read files, run commands or search.",
  'Reply with one fenced json block in the shape the request names, and nothing else. Don\'t ask questions.',
].join('\n');

export const agentPrompt = (prompt: string): string => `${PREFACE}\n\n${prompt}`;

/**
 * The Builder's prompts (Fix issues, Check content): the creator reads the
 * whole reply before it goes in, so the notes the prompt asks for after the
 * JSON are wanted. They also watch the run and confirm each permission the
 * agent asks for, so it may ask.
 */
const REVIEWED_PREFACE = [
  'This is a request from the 5e Homebrew Manager. The creator reads your reply before its JSON goes into their file.',
  'The guides it needs are in this message. If you still need a file or a web page, you may ask for it: the creator allows or refuses each request, so ask only for what you need.',
  "Reply in the format the request names. Don't ask the creator questions.",
].join('\n');

/** For an agent offered the app's tools: they need no permission, so they replace what the request says to skip. */
const TOOLS_PREFACE = [
  "The `homebrew-manager` tools are the manager's own. They only read, and need no permission:",
  '- `find_content` and `read_entry`: use them for a link target or an existing entry to build on, instead of leaving it unsure. This replaces anything below about not looking content up.',
  "- `read_guide`: a guide or reference doc this message doesn't hold.",
  '- `check_entries`: run your finished JSON through it once and fix the errors it finds before you reply. This replaces anything below about not running checks.',
  "If you don't have them, go by the message alone.",
].join('\n');

export const reviewedPrompt = (prompt: string, tools = false): string =>
  [REVIEWED_PREFACE, ...(tools ? [TOOLS_PREFACE] : []), prompt].join('\n\n');

export interface AgentRunSteps {
  /** The requests waiting now; read again whenever one finishes, so the next stage's requests follow. */
  waiting(): string[];
  prompt(call: string): Promise<string>;
  ask(prompt: string): Promise<AgentAnswer>;
  /** Keep the answer as the request's reply and check it. Never runs two at once. */
  keep(call: string, text: string, answer: AgentAnswer): Promise<void>;
  /** Stop was pressed: start no more. */
  stopped(): boolean;
  atOnce?: number;
}

export interface AgentRunOutcome {
  /** The requests whose answers were kept. */
  answered: string[];
  /** Why an answer wasn't kept, by request. */
  notKept: Record<string, string>;
  /** The agent couldn't answer at all (not signed in, couldn't start): nothing more was asked. */
  stoppedBy?: string;
}

/** Whether a request failure looks like an isolated stream stall/timeout rather than an agent-wide failure. */
const isTransientAskError = (message: string): boolean =>
  /\b(stalled|took too long|timed out|stopped before answering)\b/i.test(message);

/**
 * Ask the agent for every waiting request, each once: a request asked again
 * after a failed check has an id of its own, and the run gives up on a
 * request after its second try, so this ends.
 */
export async function answerWaiting(steps: AgentRunSteps): Promise<AgentRunOutcome> {
  const out: AgentRunOutcome = { answered: [], notKept: {} };
  const asked = new Set<string>();
  const running = new Set<Promise<void>>();
  // Keeping writes the run's state, so answers are kept one after another.
  let keeping: Promise<unknown> = Promise.resolve();
  // An isolated stall on one call shouldn't abort the rest of the batch,
  // but back-to-back stalls mean the agent/network is down and we stop cleanly.
  let consecutiveTransient = 0;

  const one = async (call: string): Promise<void> => {
    let prompt: string;
    try {
      prompt = agentPrompt(await steps.prompt(call));
    } catch (e) {
      out.notKept[call] = errorText(e);
      return;
    }
    let answer: AgentAnswer;
    try {
      answer = await steps.ask(prompt);
    } catch (e) {
      const msg = errorText(e);
      if (isTransientAskError(msg) && consecutiveTransient < 1) {
        consecutiveTransient++;
        out.notKept[call] = msg;
      } else {
        out.stoppedBy ??= msg;
      }
      return;
    }
    consecutiveTransient = 0;
    // Stopped by the creator: it still waits.
    if (answer.stopReason === 'cancelled' && steps.stopped()) return;
    if (answer.stopReason !== 'end_turn') {
      out.notKept[call] = `The agent stopped before it finished (${answer.stopReason}).`;
      return;
    }
    const kept = keeping.then(() => steps.keep(call, answer.text, answer));
    keeping = kept.catch(() => undefined);
    try {
      await kept;
      out.answered.push(call);
    } catch (e) {
      out.notKept[call] = errorText(e);
    }
  };

  for (;;) {
    while (!out.stoppedBy && !steps.stopped() && running.size < (steps.atOnce ?? AGENT_AT_ONCE)) {
      const next = steps.waiting().find((id) => !asked.has(id));
      if (!next) break;
      asked.add(next);
      const p: Promise<void> = one(next).finally(() => running.delete(p));
      running.add(p);
    }
    if (!running.size) return out;
    await Promise.race(running);
  }
}
