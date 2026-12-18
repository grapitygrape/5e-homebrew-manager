/**
 * lib/agent-answer.ts — answering a run's requests with the creator's own
 * coding agent, desktop only (2026-12-17: the way Zed runs external
 * agents, so it works on their own sign-in and plan with no API key). The
 * app starts the agent and speaks the Agent Client Protocol to it
 * (crates/hm-core/src/acp_agent.rs); this side holds the agents to pick
 * from (the same ids), the note that goes before each request, and the loop
 * that asks for every waiting request, a few at a time, keeping each answer
 * as the request's reply.
 */
import { errorText } from './util.ts';

export type AgentId = 'claude-acp' | 'gemini' | 'codex-acp' | 'custom';

/** The agent saved in the intake settings: one from the ACP registry, or a typed command. */
export interface AgentChoice {
  id: AgentId;
  /** For `custom`: the command line that starts an ACP agent. */
  command?: string;
}

/** What the agent wrote back, and ACP's stop reason (`end_turn` when it finished). */
export interface AgentAnswer {
  text: string;
  stopReason: string;
}

export const AGENTS: readonly { id: AgentId; label: string }[] = [
  { id: 'claude-acp', label: 'Claude' },
  { id: 'gemini', label: 'Gemini CLI' },
  { id: 'codex-acp', label: 'Codex' },
  { id: 'custom', label: 'Another agent' },
];

export const agentLabel = (a: AgentChoice): string =>
  a.id === 'custom' ? a.command?.trim() || 'your agent' : (AGENTS.find((x) => x.id === a.id)?.label ?? a.id);

/** A saved choice as read from the settings file; anything else is no choice. */
export function readAgentChoice(raw: unknown): AgentChoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const { id, command } = raw as { id?: unknown; command?: unknown };
  if (!AGENTS.some((a) => a.id === id)) return null;
  if (id === 'custom') return { id, command: typeof command === 'string' ? command : '' };
  return { id: id as AgentId };
}

/** Requests asked at once: each is an agent process of its own. */
export const AGENT_AT_ONCE = 3;

/** The agent works in an empty folder with every permission refused; the request holds all it needs. */
const PREFACE = [
  'This is a request from the 5e Homebrew Manager, and a program reads your answer.',
  "Answer from this message alone: don't read files, run commands or search.",
  'Reply with one fenced json block in the shape the request names, and nothing else. Don\'t ask questions.',
].join('\n');

export const agentPrompt = (prompt: string): string => `${PREFACE}\n\n${prompt}`;

export interface AgentRunSteps {
  /** The requests waiting now; read again whenever one finishes, so the next stage's requests follow. */
  waiting(): string[];
  prompt(call: string): Promise<string>;
  ask(prompt: string): Promise<AgentAnswer>;
  /** Keep the answer as the request's reply and check it. Never runs two at once. */
  keep(call: string, text: string): Promise<void>;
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
      out.stoppedBy ??= errorText(e);
      return;
    }
    if (answer.stopReason !== 'end_turn') {
      out.notKept[call] = `The agent stopped before it finished (${answer.stopReason}).`;
      return;
    }
    const kept = keeping.then(() => steps.keep(call, answer.text));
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
