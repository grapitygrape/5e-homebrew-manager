/** Browse Foundry's comparisons: which documents are asked about, what's kept, and what's written in Foundry. */
import { describe, expect, it, vi } from 'vitest';
import type { AgentAnswer } from '#lib/agent-answer.ts';
import type { LocalCopy } from '#lib/engine/foundry/site-check.ts';
import type { CatalogRow } from '#lib/engine/foundry/types.ts';
import { AgentPick, type AgentPickIo } from './agent-pick.svelte.ts';
import {
  latestCheck,
  SiteCheck,
  type SiteCheckIo,
} from './site-check.svelte.ts';

const row = (name: string): CatalogRow => ({
  uuid: `Compendium.a.b.Item.${name}`,
  name,
  doc: 'Item',
  type: 'spell',
  source: 'a.b',
});
const local = (name: string): LocalCopy => ({
  type: 'spell',
  name,
  source: 'PHB',
  sourceNames: ['PHB'],
  entity: { name, source: 'PHB' } as LocalCopy['entity'],
});
const right = (name: string): AgentAnswer => ({
  text: JSON.stringify({
    local: `${name}|PHB`,
    verdict: 'right',
    summary: 'Same.',
    differences: [],
  }),
  stopReason: 'end_turn',
});
const nameIn = (prompt: string) => /## Local spell: (\w+)\|/.exec(prompt)![1];

/** A check whose local content has every name but "Gone". */
async function opened(
  rows: CatalogRow[],
  io: Partial<SiteCheckIo> = {},
  basis: 'site' | 'text' = 'site',
) {
  const pick = new AgentPick({
    agent: async () => ({ id: 'api', baseUrl: 'http://x', model: 'm' }),
  } as unknown as AgentPickIo);
  await pick.load();
  const ask = vi.fn(async ({ prompt }: { prompt: string }) =>
    right(nameIn(prompt)),
  );
  const check = new SiteCheck(
    {
      find: async (asked) =>
        Object.fromEntries(
          asked.map(({ row: r }) => [
            r.uuid,
            r.name === 'Gone' ? [] : [local(r.name)],
          ]),
        ),
      resolve: async (c) => c,
      read: async (_, r) => ({ name: r.name }),
      versions: async () => ({ foundry: '14.367', dnd5e: '6.1.2' }),
      writable: async () => undefined,
      form: async (_, __, doc) => doc,
      backUp: async () => 'backup.json',
      write: async () => undefined,
      ask,
      stop: async () => undefined,
      ...io,
    },
    pick,
    basis,
  );
  await check.open('c1', rows, () => 'mod');
  const state = (name: string) => check.results[row(name).uuid]?.state;
  return { check, ask, state };
}

describe('SiteCheck', () => {
  it('says none found without asking, and asks about the rest', async () => {
    const { check, ask, state } = await opened([row('Alarm'), row('Gone')]);
    expect(state('Gone')).toBe('none');
    expect(ask).not.toHaveBeenCalled();
    await check.check();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(state('Alarm')).toBe('checked');
    expect(check.progress).toEqual({ done: 1, total: 1 });
    expect(check.toAsk).toEqual([]);
    expect(check.toRerun.map((r) => r.name)).toEqual(['Alarm']);
  });

  it('keeps the others when one answer or one document is no good, and asks only those again', async () => {
    let bad = true;
    const { check, state } = await opened(
      [row('Alarm'), row('Bless'), row('Cure')],
      {
        ask: async ({ prompt }) =>
          bad && nameIn(prompt) === 'Bless'
            ? { text: 'Looks fine.', stopReason: 'end_turn' }
            : right(nameIn(prompt)),
        read: async (_, r) => {
          if (bad && r.name === 'Cure') throw new Error('unreadable');
          return { name: r.name };
        },
      },
    );
    await check.check();
    expect(['Alarm', 'Bless', 'Cure'].map(state)).toEqual([
      'checked',
      'failed',
      'failed',
    ]);
    expect(check.toAsk.map((r) => r.name)).toEqual(['Bless', 'Cure']);
    expect(check.progress.done).toBe(3);
    bad = false;
    await check.check();
    expect(['Bless', 'Cure'].map(state)).toEqual(['checked', 'checked']);
  });

  it('stops the request under way, and keeps what was answered', async () => {
    let cancel = () => {};
    const stop = vi.fn(async () => cancel());
    const { check, state } = await opened(
      [row('Alarm'), row('Bless'), row('Cure')],
      {
        ask: ({ prompt }) =>
          nameIn(prompt) === 'Alarm'
            ? Promise.resolve(right('Alarm'))
            : new Promise(
                (resolve) =>
                  (cancel = () =>
                    resolve({ text: '', stopReason: 'cancelled' })),
              ),
        stop,
      },
    );
    const run = check.check();
    await vi.waitFor(() => expect(state('Alarm')).toBe('checked'));
    await new Promise((r) => setTimeout(r));
    await check.stop();
    await run;
    expect(stop).toHaveBeenCalledTimes(1);
    expect(check.running).toBe(false);
    expect([state('Bless'), state('Cure')]).toEqual([undefined, undefined]);
    expect(check.error).toBe('');
  });

  it("says why when the agent can't answer at all", async () => {
    const { check } = await opened([row('Alarm')], {
      ask: async () => {
        throw new Error('not signed in');
      },
    });
    await check.check();
    expect(check.error).toContain('not signed in');
  });
});

/** A world of spells with a range, a model that calls each too short, and one that lengthens it. */
async function world(
  names: string[],
  { io = {}, fixes }: { io?: Partial<SiteCheckIo>; fixes?: string[] } = {},
) {
  const stored: Record<string, { name: string; system: { range: string } }> =
    Object.fromEntries(
      names.map((name) => [name, { name, system: { range: '60' } }]),
    );
  const prompts: string[] = [];
  const write = vi.fn(
    async (_: string, r: CatalogRow, doc: Record<string, unknown>) => {
      stored[r.name] = structuredClone(doc) as (typeof stored)[string];
    },
  );
  const made = await opened(names.map(row), {
    read: async (_, r) => structuredClone(stored[r.name]),
    write,
    ask: async ({ prompt }) => {
      prompts.push(prompt);
      const fixing = prompt.includes('## To correct');
      return {
        text: fixing
          ? (fixes?.shift() ?? '{"set": {"system.range": "120"}}')
          : JSON.stringify({
              local: `${nameIn(prompt)}|PHB`,
              verdict: 'wrong',
              summary: 'Too short.',
              differences: [
                { what: 'Range', foundry: '60', local: '120' },
                { what: 'School', foundry: 'Evocation', local: 'Abjuration' },
              ],
            }),
        stopReason: 'end_turn',
      };
    },
    ...io,
  });
  await made.check.check();
  const range = (name: string) => stored[name].system.range;
  return { ...made, stored, prompts, write, range };
}
const uuid = (name: string) => row(name).uuid;

describe('Update Foundry', () => {
  it('sends the ticked differences with their notes, and corrects only what is ticked', async () => {
    const { check, prompts, range } = await world(['Alarm', 'Bless']);
    check.want(uuid('Alarm'), 'School', false);
    check.setNote(uuid('Alarm'), 'Range', 'Errata made it 120.');
    check.tick([row('Bless')], false);
    expect(check.toFix.map((r) => r.name)).toEqual(['Alarm']);
    await check.fix();
    const asked = prompts.at(-1)!;
    expect(asked).toContain('Errata made it 120.');
    expect(asked).not.toContain('- School:');
    expect([range('Alarm'), range('Bless')]).toEqual(['120', '60']);
    // It has to be compared again before it's corrected again.
    expect(check.fixable(uuid('Alarm'))).toBe(false);
    await check.check([row('Alarm')]);
    expect(check.fixes[uuid('Alarm')]).toBeUndefined();
  });

  it('asks once more when Foundry would drop a change, and writes nothing until it takes it', async () => {
    const { check, prompts, write, range } = await world(['Alarm'], {
      fixes: ['{"set": {"system.reach": "120"}}'],
      io: {
        form: async (_, __, doc) => {
          const { range: kept } = doc.system as { range: string };
          return { ...doc, system: { range: kept } };
        },
      },
    });
    await check.fix();
    expect(prompts.at(-1)).toContain('dropped it: system.reach');
    expect(write).toHaveBeenCalledTimes(1);
    expect(range('Alarm')).toBe('120');
  });

  it('leaves a document that was changed in Foundry meanwhile, and the others go on', async () => {
    let asked = false;
    const made = await world(['Alarm', 'Bless'], {
      io: {
        // The GM edits Alarm while the agent works on it.
        form: async (_, r, doc) => {
          if (r.name === 'Alarm' && !asked) {
            asked = true;
            made.stored.Alarm = { name: 'Alarm', system: { range: '30' } };
          }
          return doc;
        },
      },
    });
    const { check, stored, write } = made;
    await check.fix();
    expect(stored.Alarm.system.range).toBe('30');
    expect(check.fixes[uuid('Alarm')]?.state).toBe('failed');
    expect(check.fixes[uuid('Bless')]?.state).toBe('done');
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('puts it back on Undo, unless it was changed since', async () => {
    const { check, stored, range } = await world(['Alarm']);
    await check.fix();
    await check.undo(row('Alarm'));
    expect(range('Alarm')).toBe('60');
    expect(check.fixable(uuid('Alarm'))).toBe(true);
    await check.fix();
    stored.Alarm.system.range = '500';
    await check.undo(row('Alarm'));
    expect(range('Alarm')).toBe('500');
    expect(check.error).toContain('backup.json');
  });

  it("writes nothing when the copy of it can't be saved", async () => {
    const { check, write } = await world(['Alarm'], {
      io: {
        backUp: async () => {
          throw new Error('disk full');
        },
      },
    });
    await check.fix();
    expect(write).not.toHaveBeenCalled();
    expect(check.fixes[uuid('Alarm')]).toEqual({
      state: 'failed',
      why: 'disk full',
    });
  });
});

describe('Paste text to verify', () => {
  it('compares each document with its own part, and one corrected by hand with that', async () => {
    const prompts: string[] = [];
    const { check, state } = await opened(
      [row('Alarm'), row('Bless'), row('Cure')],
      {
        ask: async ({ prompt }) => {
          prompts.push(prompt);
          return {
            text: '{"local": "Pasted text", "verdict": "right", "differences": []}',
            stopReason: 'end_turn',
          };
        },
      },
      'text',
    );
    check.pasted = 'Alarm\nIt rings.\nBless\nIt blesses.';
    expect(check.missing.map((r) => r.name)).toEqual(['Cure']);
    check.setText(uuid('Bless'), 'It blesses three creatures.');
    await check.check();
    expect([state('Alarm'), state('Bless'), state('Cure')]).toEqual([
      'checked',
      'checked',
      undefined,
    ]);
    expect(prompts[0]).toContain('It rings.');
    expect(prompts[0]).not.toContain('It blesses');
    expect(prompts[1]).toContain('three creatures');
    // Another text makes it one to compare again.
    check.setText(uuid('Alarm'), 'It rings twice.');
    expect(check.toAsk.map((r) => r.name)).toEqual(['Alarm']);
  });
});

it('shows the latest comparison of a document, and "none found" only when there is no other', async () => {
  const { check: site } = await opened([row('Gone')]);
  const { check: text } = await opened([row('Gone')], {}, 'text');
  expect(latestCheck(uuid('Gone'), [site, text])).toBe(site);
  text.results = { [uuid('Gone')]: { state: 'failed', why: '' } };
  text.times = { [uuid('Gone')]: 1 };
  expect(latestCheck(uuid('Gone'), [site, text])).toBe(text);
});
