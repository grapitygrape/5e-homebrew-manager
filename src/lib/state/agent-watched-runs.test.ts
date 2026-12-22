/**
 * The Builder's agent runs, from its controller: Stop, asking for a change,
 * and Fix issues for one object or issue. The agent and the checks are stood
 * in for; no editor is mounted, so the file is the controller's own text.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentAnswer, AgentAsk } from '#lib/agent-answer.ts';
import type { FixPromptSource } from '#lib/prompt-client.ts';
import { AgentPick, AgentStopped, type AgentPickIo } from './agent-pick.svelte.ts';
import { ParserController } from './parser-controller.svelte.ts';

const makeFixPrompt = vi.hoisted(() => vi.fn());
vi.mock('#lib/prompt-client.ts', async (orig) => ({ ...(await orig<object>()), makeFixPrompt }));
vi.mock('#lib/api/index.ts', async (orig) => ({ ...(await orig<object>()), validateFile: async () => ({ issues: [] }) }));

const entry = (name: string, more = {}) => ({ name, source: 'MeBrew', ...more });
const reply = (...spells: object[]) => `\`\`\`json\n${JSON.stringify({ spell: spells })}\n\`\`\`\n\nReview: none.`;

function controller(...answers: (string | Promise<string>)[]) {
  const ctl = new ParserController({ file: 'Me; Brew.json', repo: '' });
  const doc = { _meta: { sources: [{ json: 'MeBrew' }] }, spell: [entry('Alpha Bolt')] };
  ctl.docRecord = doc;
  ctl.docText = JSON.stringify(doc);
  ctl.agentRuns.pick.agent = { id: 'claude-acp' };
  const ask = vi.spyOn(ctl.agentRuns.pick, 'ask').mockImplementation(async () => answers.shift() ?? Promise.reject(new Error('asked too often')));
  const stop = vi.spyOn(ctl.agentRuns.pick, 'stop').mockResolvedValue();
  const end = vi.spyOn(ctl.agentRuns.pick, 'end').mockResolvedValue();
  return { ctl, ask, stop, end };
}

beforeEach(() => makeFixPrompt.mockReset());
afterEach(() => vi.restoreAllMocks());

describe('Stop', () => {
  it('ends the run by its id and goes back to the prompt, with no error', async () => {
    let fail!: (e: Error) => void;
    const { ctl, ask, stop } = controller(new Promise<string>((_done, no) => (fail = no)));
    const run = ctl.fix.run('Fix these.');
    await vi.waitFor(() => expect(ask).toHaveBeenCalled());
    ctl.agentRuns.stop();
    expect(ctl.agentRuns.current?.stopping).toBe(true);
    expect(stop).toHaveBeenCalledWith(ask.mock.calls[0][1]?.run);
    fail(new AgentStopped());
    await run;
    expect(ctl.agentRuns.current).toBeNull();
    expect(ctl.agentRuns.error).toBeNull();
    expect(ctl.fix.step).toBe(0);
  });

  it('an answer that was cancelled is a stop, not a failure', async () => {
    const io = { ask: async (): Promise<AgentAnswer> => ({ text: 'half', stopReason: 'cancelled' }) };
    const pick = new AgentPick(io as unknown as AgentPickIo);
    pick.agent = { id: 'claude-acp' };
    await expect(pick.ask('p')).rejects.toBeInstanceOf(AgentStopped);
  });
});

describe('Ask for a change', () => {
  it("goes on in the run's session, over the JSON as it was edited", async () => {
    const { ctl, ask } = controller(reply(entry('A'), entry('B')), reply(entry('B', { dc: 15 })));
    await ctl.fix.run('Fix these.');
    expect(ctl.fix.canAskAgain).toBe(true);
    ctl.fix.reply = JSON.stringify({ spell: [entry('A', { mine: true }), entry('B')] });
    expect(await ctl.fix.askForChange('Make the save DC 15.')).toBe(true);
    expect(JSON.parse(ctl.fix.reply)).toEqual({ spell: [entry('A', { mine: true }), entry('B', { dc: 15 })] });
    expect(ctl.fix.notes).toContain('Your change: Make the save DC 15.');
    const [first, second] = ask.mock.calls.map(([, opts]) => opts as Omit<AgentAsk, 'prompt'>);
    expect(second.run).toBe(first.run);
    expect(first).toMatchObject({ keep: true, tools: true });
    expect(first.followUp).toBeUndefined();
    expect(second.followUp).toContain('Make the save DC 15.');
  });

  it('leaves the reply alone when it fails', async () => {
    const { ctl } = controller(reply(entry('A')));
    await ctl.fix.run('Fix these.');
    const before = ctl.fix.reply;
    expect(await ctl.fix.askForChange('More.')).toBe(false);
    expect(ctl.fix.reply).toBe(before);
    expect(ctl.agentRuns.error?.text).toBe('asked too often');
  });

  it('is not offered for a pasted reply', async () => {
    const { ctl } = controller(reply(entry('A')));
    await ctl.fix.run('Fix these.');
    ctl.fix.fromAgent = false;
    expect(ctl.fix.canAskAgain).toBe(false);
  });
});

describe('Fix one thing', () => {
  const scope = { type: 'spell', entityIdx: 0, name: 'Alpha Bolt', issue: 'level: is missing' };

  it('asks for that alone, and starts over from another reply', async () => {
    const { ctl, end } = controller(reply(entry('A')));
    makeFixPrompt.mockResolvedValue({ problems: 1, text: 'one' });
    await ctl.fix.run('Fix these.');
    ctl.openFix(scope);
    expect(ctl.dialog).toBe('fix');
    expect([ctl.fix.step, ctl.fix.reply]).toEqual([0, '']);
    expect(end).toHaveBeenCalledTimes(1);
    expect(await ctl.fix.prompt()).toBe('one');
    expect((makeFixPrompt.mock.calls[0][0] as FixPromptSource).only).toEqual(scope);
    // Opened again for the same thing, it is as it was left.
    ctl.fix.step = 1;
    ctl.openFix({ ...scope });
    expect(ctl.fix.step).toBe(1);
  });
});

it('pictures go with the conversion, and a picture alone is enough to convert', async () => {
  const { ctl, ask } = controller(reply(entry('A')));
  const picture = { mimeType: 'image/png', data: 'AAAA' };
  ctl.wizard.next();
  expect(ctl.wizard.step).toBe(0);
  ctl.wizard.images = [picture];
  ctl.wizard.next();
  expect(ctl.wizard.step).toBe(1);
  ctl.wizard.types = ['spell'];
  vi.spyOn(ctl as unknown as { fileParam: string }, 'fileParam', 'get').mockReturnValue('');
  await ctl.wizard.run('Convert it.');
  expect(ask.mock.calls[0][1]?.images).toEqual([picture]);
  await ctl.wizard.showHistory();
  expect(ctl.wizard.runs[0].images).toBe(1);
  expect(JSON.stringify(ctl.wizard.runs[0])).not.toContain('AAAA');
});
