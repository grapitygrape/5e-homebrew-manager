/**
 * Answering a run's requests with the creator's agent (lib/agent-answer.ts).
 * Pins: the requests a kept answer opens are asked in the same run, no more
 * than the limit at once and each only once, answers are kept one after
 * another; an agent that can't answer stops the asking, and an unfinished
 * answer isn't kept.
 */
import { describe, expect, it } from 'vitest';
import { answerWaiting, readAgentChoice, usedLabel, type AgentAnswer } from '#lib/agent-answer.ts';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('answerWaiting', () => {
  it('follows the run into the next stage, a few at a time, each request once', async () => {
    // The sort opens two convert requests; a failed convert stays waiting and isn't asked twice.
    let waiting = ['sort-1'];
    const opens: Record<string, string[]> = { 'sort-1': ['convert-1', 'convert-2', 'convert-3'] };
    let asking = 0;
    let most = 0;
    let keeping = 0;
    const kept: string[] = [];
    const out = await answerWaiting({
      waiting: () => waiting,
      prompt: async (call) => `request ${call}`,
      ask: async (prompt): Promise<AgentAnswer> => {
        asking++;
        most = Math.max(most, asking);
        await tick();
        asking--;
        return { text: `answer to ${prompt.split('\n').at(-1)}`, stopReason: 'end_turn' };
      },
      keep: async (call, text) => {
        expect(keeping).toBe(0);
        keeping++;
        await tick();
        keeping--;
        expect(text).toBe(`answer to request ${call}`);
        kept.push(call);
        waiting = [...waiting.filter((w) => w !== call || call === 'convert-2'), ...(opens[call] ?? [])];
      },
      stopped: () => false,
      atOnce: 2,
    });
    expect(out.answered.sort()).toEqual(['convert-1', 'convert-2', 'convert-3', 'sort-1']);
    expect(kept.filter((k) => k === 'convert-2')).toHaveLength(1);
    expect(most).toBe(2);
  });

  it('stops asking when the agent can not answer, and keeps no unfinished answer', async () => {
    const asked: string[] = [];
    const out = await answerWaiting({
      waiting: () => ['a', 'b', 'c', 'd'],
      prompt: async (call) => call,
      ask: async (prompt) => {
        const call = prompt.split('\n').at(-1)!;
        asked.push(call);
        if (call === 'a') return { text: '```json\n{', stopReason: 'max_tokens' };
        throw new Error('it needs you to sign in');
      },
      keep: async () => {
        throw new Error('nothing should be kept');
      },
      stopped: () => false,
      atOnce: 1,
    });
    expect(asked).toEqual(['a', 'b']);
    expect(out.answered).toEqual([]);
    expect(out.notKept.a).toMatch(/max_tokens/);
    expect(out.stoppedBy).toMatch(/sign in/);
  });

  it('keeps going past one isolated mid-stream stall, but stops on consecutive stalls', async () => {
    const asked: string[] = [];
    const out = await answerWaiting({
      waiting: () => ['a', 'b', 'c'],
      prompt: async (call) => call,
      ask: async (prompt) => {
        const call = prompt.split('\n').at(-1)!;
        asked.push(call);
        if (call === 'a') throw new Error('Claude: it stalled mid-stream (no output for 2m).');
        return { text: `ok ${call}`, stopReason: 'end_turn' };
      },
      keep: async () => undefined,
      stopped: () => false,
      atOnce: 1,
    });
    expect(asked).toEqual(['a', 'b', 'c']);
    expect(out.stoppedBy).toBeUndefined();
    expect(out.notKept.a).toMatch(/stalled mid-stream/);
    expect(out.answered).toEqual(['b', 'c']);

    const asked2: string[] = [];
    const out2 = await answerWaiting({
      waiting: () => ['x', 'y', 'z'],
      prompt: async (call) => call,
      ask: async (prompt) => {
        const call = prompt.split('\n').at(-1)!;
        asked2.push(call);
        throw new Error('Claude: it stalled mid-stream (no output for 2m).');
      },
      keep: async () => undefined,
      stopped: () => false,
      atOnce: 1,
    });
    expect(asked2).toEqual(['x', 'y']);
    expect(out2.notKept.x).toMatch(/stalled mid-stream/);
    expect(out2.stoppedBy).toMatch(/stalled mid-stream/);
  });
});

describe('readAgentChoice', () => {
  it('takes a known agent with what was typed for the others, and nothing else', () => {
    expect(readAgentChoice({ id: 'gemini', model: 'm', key: 'sk-never-saved' })).toEqual({ id: 'gemini', model: 'm' });
    expect(readAgentChoice({ id: 'api', baseUrl: 'http://localhost:1234/v1', model: 'local', concurrency: 40 })).toEqual({
      id: 'api',
      baseUrl: 'http://localhost:1234/v1',
      model: 'local',
      concurrency: 8,
    });
    expect(readAgentChoice({ id: 'rm -rf' })).toBeNull();
    expect(readAgentChoice('claude-acp')).toBeNull();
  });

  it("keeps the model and thinking level picked for an agent's sessions, and drops other settings", () => {
    expect(
      readAgentChoice({ id: 'claude-acp', config: { model: 'opus', thought_level: 'high', mode: 'bypassPermissions', speed: 7 } }),
    ).toEqual({ id: 'claude-acp', config: { model: 'opus', thought_level: 'high' } });
    expect(readAgentChoice({ id: 'claude-acp', config: { mode: 'x' } })).toEqual({ id: 'claude-acp' });
  });
});

describe('usedLabel', () => {
  it('names the model and the thinking level, whichever the agent reported', () => {
    expect(usedLabel({ model: 'Opus', thinking: 'High' })).toBe('Opus · Thinking: High');
    expect(usedLabel({ thinking: 'Low' })).toBe('Thinking: Low');
    expect(usedLabel(undefined)).toBe('');
  });
});
