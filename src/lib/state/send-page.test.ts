/**
 * state/send-page.svelte.ts — Send to Foundry from Start to ready, with fake
 * files and an agent that answers from a script: what it accepts by itself, what
 * it stops for, what a decision does, and picking up after Stop or an edit.
 * Made-up records; the synced exporter.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentAsk } from '#lib/agent-answer.ts';
import type { IntakeFiles, IntakeState } from '#lib/engine/intake/index.ts';

const disk = vi.hoisted(() => ({
  brew: {} as Record<string, unknown>,
  state: null as unknown,
  overlay: null as unknown,
  calls: [] as { id: string }[],
  prompts: {} as Record<string, string>,
  replies: {} as Record<string, string>,
  results: {} as Record<string, unknown>,
  backups: [] as [unknown, unknown][],
}));

vi.mock('#lib/api/index.ts', () => {
  const copy = <T>(x: T): T => structuredClone(x);
  return {
    isTauri: () => true,
    getCapabilities: async () => null,
    TAURI_CAPABILITIES: {},
    readHomebrewFile: async () => copy(disk.brew),
    getPreviewData: async () => ({ indexes: {} }),
    getPreviewSiteFiles: async () => ({}),
    getSchemaMap: async () => {
      throw new Error('no schema here');
    },
    getIntakeFiles: async () => ({
      state: copy(disk.state),
      problems: [],
      calls: copy(disk.calls),
      results: copy(disk.results),
      replied: Object.keys(disk.replies),
      overlay: copy(disk.overlay),
      canUndo: disk.backups.length > 0,
    }),
    getIntakeRun: async () => ({ state: copy(disk.state), calls: copy(disk.calls) }),
    getIntakeReplies: async (_f: string, ids: string[]) => Object.fromEntries(ids.map((id) => [id, disk.replies[id] ?? null])),
    getIntakeCallPrompt: async (_f: string, id: string) => disk.prompts[id] ?? null,
    saveIntakePlan: async (_f: string, calls: { meta: { id: string }; prompt: string }[], state: unknown) => {
      for (const c of calls) {
        disk.prompts[c.meta.id] = c.prompt;
        disk.calls = [...disk.calls.filter((x) => x.id !== c.meta.id), c.meta];
      }
      disk.state = state;
    },
    saveIntakeCheck: async (_f: string, results: { call: string }[], state: unknown) => {
      for (const r of results) disk.results[r.call] = r;
      disk.state = state;
    },
    saveIntakeFixes: async () => undefined,
    savePastedIntakeReply: async (_f: string, id: string, text: string) => {
      disk.replies[id] = text;
      return { path: '' };
    },
    retireIntakeCalls: async (_f: string, ids: string[]) => {
      disk.calls = disk.calls.filter((c) => !ids.includes(c.id));
    },
    setAsideIntakeReplies: async (_f: string, ids: string[]) => {
      for (const id of ids) {
        delete disk.replies[id];
        delete disk.results[id];
      }
    },
    applyIntakeDecisions: async (_f: string, overlay: unknown, state: unknown) => {
      disk.backups.push([copy(disk.overlay), copy(disk.state)]);
      disk.overlay = overlay;
      disk.state = state;
      return { backup: 'b' };
    },
    undoIntakeApply: async () => {
      const last = disk.backups.pop();
      if (last) [disk.overlay, disk.state] = last;
      return { restored: last ? 'b' : null };
    },
    askAgent: async () => null,
    stopAgentRun: async () => undefined,
    openExternalTarget: async () => undefined,
  };
});
// AgentPick names these when it loads; each test gives it its own.
vi.mock('#lib/api/intake.ts', () => ({
  askAgent: undefined,
  endAgentRun: undefined,
  getAgentOptions: undefined,
  getIntakeAgent: undefined,
  setIntakeAgent: undefined,
  stopAgentRun: undefined,
}));

const { SendPage } = await import('./send-page.svelte.ts');
const { AgentPick } = await import('./agent-pick.svelte.ts');
const { emptyIntakeState, emptyOverlay } = await import('#lib/engine/intake/index.ts');
const { getIntakeFiles } = await import('#lib/api/index.ts');
const { readIntakeContext } = await import('#lib/intake-run.ts');

const item = (name: string, text: string) => ({ name, source: 'TTR', rarity: 'uncommon', wondrous: true, entries: [text] });
const BOOTS = item('Fenwalker Boots', 'You have Resistance to poison damage while you wear these boots.');
const CANDLE = item('Cinderwax Candle', 'As a Bonus Action, you can light this candle. It sheds bright light for 1 hour.');

/** What the agent answers for each item, and what the second read says. */
let answers: Record<string, unknown>;
let verdicts: Record<string, { verdict: string; why: string }>;
let asked: string[];

const fenced = (v: unknown) => `\`\`\`json\n${JSON.stringify(v)}\n\`\`\``;

async function ask({ prompt }: AgentAsk) {
  if (prompt.includes('You check a finished translation')) {
    asked.push('read');
    const out: Record<string, unknown> = {};
    for (const [, n, name] of prompt.matchAll(/===== ENTRY (\d+): (.+)/g)) out[n] = verdicts[name] ?? { verdict: 'fine', why: '' };
    return { text: fenced(out), stopReason: 'end_turn' };
  }
  const names = (disk.brew.item as { name: string }[]).map((i) => i.name).filter((n) => prompt.includes(`"${n}"`));
  asked.push(names.join('+'));
  const records = names.map((name) => ({ key: { prop: 'item', name, source: 'TTR' }, ...(answers[name] as object) }));
  return { text: fenced({ records }), stopReason: 'end_turn' };
}

const pick = () =>
  new AgentPick({
    agent: async () => ({ id: 'claude-acp' }),
    setAgent: async () => undefined,
    options: async () => [],
    ask: async () => ({ text: '', stopReason: 'end_turn' }),
    stop: async () => undefined,
    end: async () => undefined,
  });

async function opened() {
  const agent = pick();
  await agent.load();
  const page = new SendPage('Tallow.json', { files: getIntakeFiles as () => Promise<IntakeFiles>, context: (f) => readIntakeContext(f), ask, stop: async () => undefined }, agent);
  await page.open();
  return page;
}

beforeEach(() => {
  Object.assign(disk, { brew: { _meta: { sources: [{ json: 'TTR', abbreviation: 'TTR', full: 'The Tallow Road' }] }, item: [BOOTS, CANDLE] }, state: emptyIntakeState(), overlay: emptyOverlay(), calls: [], prompts: {}, replies: {}, results: {}, backups: [] });
  answers = {
    'Fenwalker Boots': { verdict: 'change', why: 'Worn.', effects: [{ foundryId: 'fenwalker', quote: 'Resistance to poison damage', name: 'Fenwalker', transfer: true, changes: [{ key: 'system.traits.dr.value', mode: 'add', value: 'poison' }] }] },
    'Cinderwax Candle': { verdict: 'change', why: 'Lit.', activities: [{ new: true, quote: 'As a Bonus Action, you can light this candle', type: 'utility', name: 'Light', activation: { type: 'bonus' } }], leftOut: [{ quote: 'sheds bright light', reason: 'Turn on its light by hand.' }] },
  };
  verdicts = {};
  asked = [];
});

const status = () => Object.fromEntries(Object.values((disk.state as IntakeState).records).map((r) => [r.key.name, r.status]));

describe('Send to Foundry', () => {
  it('translates, reads again, accepts what passes and goes on to Send', async () => {
    const page = await opened();
    expect(page.title).toBe('The Tallow Road');
    expect(page.kinds).toMatchObject([{ kind: 'item', total: 2, done: 0, on: true }]);
    expect(page.step).toBe(0);

    await page.start();
    expect(page.problem).toBe('');
    expect(asked.at(-1)).toBe('read');
    expect(status()).toEqual({ 'Fenwalker Boots': 'accepted', 'Cinderwax Candle': 'accepted' });
    expect(page.step).toBe(2);
    expect(page.manual).toEqual([{ name: 'Cinderwax Candle', notes: ['Turn on its light by hand.'] }]);
    expect(page.parts(page.list.find((e) => e.name === 'Fenwalker Boots')!.id)).toContainEqual({ label: 'Fenwalker', value: 'Resistance to poison, always on' });
  });

  it('asks again what the second read calls wrong, and stops for it only when it stays wrong', async () => {
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    const page = await opened();
    await page.start();
    expect(asked.filter((a) => a.includes('Fenwalker Boots'))).toHaveLength(2);
    expect(page.step).toBe(1);
    expect(page.look.map((e) => [e.name, e.why])).toEqual([['Fenwalker Boots', 'It gives acid resistance.']]);
    expect(status()['Fenwalker Boots']).toBe('proposed');

    const { id } = page.look[0];
    await page.looksRight(id);
    expect(status()['Fenwalker Boots']).toBe('accepted');
    expect(page.look).toHaveLength(0);
    await page.undo();
    expect(page.look).toHaveLength(1);
    await page.asTextOnly(id);
    expect(page.textOnly.map((e) => e.name)).toEqual(['Fenwalker Boots']);
  });

  it("asks for one again with the creator's note", async () => {
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    const page = await opened();
    await page.start();
    verdicts = {};
    await page.askAgain(page.look[0].id, 'It is poison, not acid');
    const last = disk.calls.at(-1)!;
    expect(disk.prompts[last.id]).toContain('It is poison, not acid');
    expect(status()['Fenwalker Boots']).toBe('accepted');
  });

  it('says why it stopped, keeps what was answered, and goes on from there', async () => {
    const agent = pick();
    await agent.load();
    let signedIn = false;
    const page = new SendPage(
      'Tallow.json',
      {
        files: getIntakeFiles as () => Promise<IntakeFiles>,
        context: (f) => readIntakeContext(f),
        ask: async (a) => {
          if (!signedIn) throw new Error('Not signed in.');
          return ask(a);
        },
        stop: async () => undefined,
      },
      agent,
    );
    await page.open();
    await page.start();
    expect(page.problem).toBe('Not signed in.');
    expect(page.step).toBe(0);
    signedIn = true;
    await page.start();
    expect(page.problem).toBe('');
    expect(page.step).toBe(2);
  });

  it('asks only about an entry edited since', async () => {
    await (await opened()).start();
    (disk.brew.item as unknown[])[0] = item('Fenwalker Boots', 'You have Resistance to poison damage while you wear these fine boots.');
    asked = [];
    const page = await opened();
    expect(page.step).toBe(0);
    expect(page.todo).toMatchObject([{ name: 'Fenwalker Boots', is: 'changed' }]);
    await page.start();
    expect(asked[0]).toBe('Fenwalker Boots');
  });

  it('leaves out the kinds turned off', async () => {
    const page = await opened();
    page.toggle('item');
    expect(page.total).toBe(0);
    expect(page.todo).toEqual([]);
  });
});

