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
  ctl.agent.agent = { id: 'claude-acp' };
  const ask = vi.spyOn(ctl.agent, 'ask').mockImplementation(async () => answers.shift() ?? Promise.reject(new Error('asked too often')));
  const stop = vi.spyOn(ctl.agent, 'stop').mockResolvedValue();
  const end = vi.spyOn(ctl.agent, 'end').mockResolvedValue();
  return { ctl, ask, stop, end };
}

beforeEach(() => makeFixPrompt.mockReset());
afterEach(() => vi.restoreAllMocks());

describe('Stop', () => {
  it('ends the run by its id and goes back to the prompt, with no error', async () => {
    let fail!: (e: Error) => void;
    const { ctl, ask, stop } = controller(new Promise<string>((_done, no) => (fail = no)));
    const run = ctl.runFix('Fix these.');
    await vi.waitFor(() => expect(ask).toHaveBeenCalled());
    ctl.stopAgent();
    expect(ctl.agentRun?.stopping).toBe(true);
    expect(stop).toHaveBeenCalledWith(ask.mock.calls[0][1]?.run);
    fail(new AgentStopped());
    await run;
    expect(ctl.agentRun).toBeNull();
    expect(ctl.agentError).toBeNull();
    expect(ctl.fixStep).toBe(0);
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
    await ctl.runFix('Fix these.');
    expect(ctl.canAskAgain('fix')).toBe(true);
    ctl.fixReply = JSON.stringify({ spell: [entry('A', { mine: true }), entry('B')] });
    expect(await ctl.askForChange('fix', 'Make the save DC 15.')).toBe(true);
    expect(JSON.parse(ctl.fixReply)).toEqual({ spell: [entry('A', { mine: true }), entry('B', { dc: 15 })] });
    expect(ctl.fixNotes).toContain('Your change: Make the save DC 15.');
    const [first, second] = ask.mock.calls.map(([, opts]) => opts as Omit<AgentAsk, 'prompt'>);
    expect(second.run).toBe(first.run);
    expect(first).toMatchObject({ keep: true, tools: true });
    expect(first.followUp).toBeUndefined();
    expect(second.followUp).toContain('Make the save DC 15.');
  });

  it('leaves the reply alone when it fails', async () => {
    const { ctl } = controller(reply(entry('A')));
    await ctl.runFix('Fix these.');
    const before = ctl.fixReply;
    expect(await ctl.askForChange('fix', 'More.')).toBe(false);
    expect(ctl.fixReply).toBe(before);
    expect(ctl.agentError?.text).toBe('asked too often');
  });

  it('is not offered for a pasted reply', async () => {
    const { ctl } = controller(reply(entry('A')));
    await ctl.runFix('Fix these.');
    ctl.fixFromAgent = false;
    expect(ctl.canAskAgain('fix')).toBe(false);
  });
});

describe('Fix one thing', () => {
  const scope = { type: 'spell', entityIdx: 0, name: 'Alpha Bolt', issue: 'level: is missing' };

  it('asks for that alone, and starts over from another reply', async () => {
    const { ctl, end } = controller(reply(entry('A')));
    makeFixPrompt.mockResolvedValue({ problems: 1, text: 'one' });
    await ctl.runFix('Fix these.');
    ctl.openFix(scope);
    expect(ctl.dialog).toBe('fix');
    expect([ctl.fixStep, ctl.fixReply]).toEqual([0, '']);
    expect(end).toHaveBeenCalledTimes(1);
    expect(await ctl.fixPrompt()).toBe('one');
    expect((makeFixPrompt.mock.calls[0][0] as FixPromptSource).only).toEqual(scope);
    // Opened again for the same thing, it is as it was left.
    ctl.fixStep = 1;
    ctl.openFix({ ...scope });
    expect(ctl.fixStep).toBe(1);
  });
});

it('pictures go with the conversion, and a picture alone is enough to convert', async () => {
  const { ctl, ask } = controller(reply(entry('A')));
  const picture = { mimeType: 'image/png', data: 'AAAA' };
  ctl.wizardNext();
  expect(ctl.wizardStep).toBe(0);
  ctl.convertImages = [picture];
  ctl.wizardNext();
  expect(ctl.wizardStep).toBe(1);
  ctl.convertTypes = ['spell'];
  vi.spyOn(ctl as unknown as { fileParam: string }, 'fileParam', 'get').mockReturnValue('');
  await ctl.runConvert('Convert it.');
  expect(ask.mock.calls[0][1]?.images).toEqual([picture]);
  await ctl.showWizardHistory();
  expect(ctl.wizardRuns[0].images).toBe(1);
  expect(JSON.stringify(ctl.wizardRuns[0])).not.toContain('AAAA');
});
