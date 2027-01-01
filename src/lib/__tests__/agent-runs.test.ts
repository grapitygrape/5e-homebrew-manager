/**
 * A watched agent run, in its pure parts: the line that says what it is doing
 * (agent-progress), its reply tried on the file (reply-check), what is found
 * sent back to it (checked-answer), and the app's own tools (agent-tools).
 */
import { describe, expect, it, vi } from 'vitest';
import { AgentProgress, entryNames } from '#lib/agent-progress.ts';
import { reviewedPrompt } from '#lib/agent-answer.ts';
import { runAgentTool, type AgentToolContext } from '#lib/agent-tools.ts';
import { checkedAnswer, type CheckedAnswerSteps } from '#lib/checked-answer.ts';
import { fitted } from '#lib/pictures.ts';
import { checkReply, combineReplies, replyChanges, type ReplyCheck, type ReplyCheckIo } from '#lib/reply-check.ts';
import { createLinkIndex, indexEntity, type LinkIssue, type SchemaIssue } from '#lib/engine/audit/index.ts';
import { findContent } from '#lib/services/content-lookup-service.ts';

vi.mock('#lib/api/index.ts', async (orig) => ({
  ...(await orig<object>()),
  listGuides: async () => [{ file: 'spell-conversion.md' }],
  getGuide: async (f: string) => `# ${f}`,
}));

type Entry = Record<string, unknown>;
const spell = (name: string, more: Entry = {}): Entry => ({ name, source: 'MeBrew', ...more });
const file = (...spells: Entry[]): string =>
  JSON.stringify({ _meta: { sources: [{ json: 'MeBrew' }] }, spell: spells });
const fenced = (json: string): string => `\`\`\`json\n${json}\n\`\`\``;

describe('agent progress', () => {
  it("names the entries written so far, not the names inside them", () => {
    const progress = new AgentProgress();
    expect(progress.read({ run: 'r', kind: 'think' })).toBe('Thinking');
    expect(progress.read({ run: 'r', kind: 'tool', title: 'mcp__homebrew-manager__check_entries' })).toBe('Checking its JSON');
    expect(progress.read({ run: 'r', kind: 'tool', title: 'Fetch https://example.com' })).toBe('Fetch https://example.com');
    progress.read({ run: 'r', kind: 'text', text: '```json\n{ "spell": [{ "name": "Ember ' });
    expect(progress.read({ run: 'r', kind: 'text', text: 'Lash", "entries": [{ "type": "entries", "name": "Burn" }] }' })).toBe(
      'Writing: 1 entry so far, now Ember Lash',
    );
    expect(progress.read({ run: 'r', kind: 'text', text: ', { "name": "Frost Lash" }] }' })).toContain('2 entries so far, now Frost Lash');
    expect(progress.read({ run: 'r', kind: 'text', text: '\n```\nReview: none' })).toBe('Writing its notes');
  });

  it('reads a name with an escaped quote or a brace in it', () => {
    expect(entryNames('```json\n{"spell":[{"name":"The \\"Big\\" {One}"},{"name":"Two"}]}')).toEqual(['The \\"Big\\" {One}', 'Two']);
  });

  it('handles fences and key colons split across arbitrary chunk boundaries', () => {
    const progress = new AgentProgress();
    expect(progress.read({ run: 'r', kind: 'text', text: 'Here:\n``' })).toBe('Writing its reply');
    expect(progress.read({ run: 'r', kind: 'text', text: '`json\n{"spell":[{"name"' })).toBe('Writing its reply');
    expect(progress.read({ run: 'r', kind: 'text', text: '  : "Split ' })).toBe('Writing its reply');
    expect(progress.read({ run: 'r', kind: 'text', text: 'Bolt", "level": 1}]}' })).toBe('Writing: 1 entry so far, now Split Bolt');
    expect(progress.read({ run: 'r', kind: 'text', text: '\n``' })).toBe('Writing: 1 entry so far, now Split Bolt');
    expect(progress.read({ run: 'r', kind: 'text', text: '`\nDone.' })).toBe('Writing its notes');
  });
});

describe('checking a reply', () => {
  /** A spell with no `level` fails the schema; each of its `links` is dead. */
  const io: ReplyCheckIo = {
    schema: (doc) =>
      ((doc.spell ?? []) as Entry[]).flatMap((s, i): SchemaIssue[] =>
        'level' in s ? [] : [{ pointer: `/spell/${i}/level`, atKey: false, message: 'is missing', keyword: 'required' }],
      ),
    validate: async (doc) => ({
      issues: ((doc.spell ?? []) as Entry[]).map((s, entityIdx) => ({
        type: 'spell',
        entityIdx,
        name: String(s.name),
        schemaErrors: [],
        schemaWarnings: [],
        linkErrors: ((s.links ?? []) as string[]).map((plain) => ({ plain }) as LinkIssue),
        linkWarnings: [],
      })),
    }),
  };
  const lines = (c: ReplyCheck) => c.problems.map((p) => [p.name, ...p.lines]);

  it('reports the errors of the entries it touches, and no others', async () => {
    const check = await checkReply(file(spell('Old One')), JSON.stringify({ spell: [spell('Ember Lash'), spell('Fine', { level: 1 })] }), io);
    expect(check.entries).toBe(2);
    expect(lines(check)).toEqual([['Ember Lash', 'level: is missing']]);
  });

  it("doesn't hold a dead link the file already had against it", async () => {
    const check = await checkReply(
      file(spell('Ember Lash', { links: ['gone'] })),
      JSON.stringify({ spell: [spell('Ember Lash', { level: 1, links: ['gone', 'made up'] })] }),
      io,
    );
    expect(lines(check)).toEqual([['Ember Lash', 'made up']]);
  });

  it('asked to fix one issue, leaves out what else the entry had', async () => {
    const reply = JSON.stringify({ spell: [spell('Ember Lash')] });
    const doc = file(spell('Ember Lash'));
    expect((await checkReply(doc, reply, io, 'range: is wrong')).problems).toEqual([]);
    // The one it was asked for still counts while it's there.
    expect(lines(await checkReply(doc, reply, io, 'level: is missing'))).toEqual([['Ember Lash', 'level: is missing']]);
  });

  it('says a source is undeclared only in a file that has one', async () => {
    const reply = JSON.stringify({ spell: [{ name: 'Ember Lash', source: 'UNKNOWN', level: 1 }] });
    expect((await checkReply('', reply, io)).problems).toEqual([]);
    expect(lines(await checkReply(file(), reply, io))[0][1]).toContain('UNKNOWN');
  });

  it("says why it couldn't check text that isn't JSON yet", async () => {
    const check = await checkReply(file(), '{ "spell": [', io);
    expect(check.unchecked).not.toBe('');
    expect(check.problems).toEqual([]);
  });

  it('sets each entry beside the one it replaces', () => {
    const changes = replyChanges(
      file(spell('Ember Lash', { level: 1 }), spell('Same')),
      JSON.stringify({ spell: [spell('Ember Lash', { level: 2 }), spell('Same'), spell('New')] }),
    );
    expect(changes.map((c) => [c.name, c.kind])).toEqual([['Ember Lash', 'changed'], ['Same', 'same'], ['New', 'new']]);
    expect(changes[0].diff.filter((l) => !l.startsWith(' '))).toEqual(['-   "level": 1', '+   "level": 2']);
  });

  it('lays a later reply over the first, entry by entry', () => {
    const first = JSON.stringify({ spell: [spell('A'), spell('B')] });
    const both = JSON.parse(combineReplies(first, fenced(JSON.stringify({ spell: [spell('B', { level: 3 })] })))) as { spell: Entry[] };
    expect(both.spell).toEqual([spell('A'), spell('B', { level: 3 })]);
    expect(combineReplies(first, 'Nothing to change.')).toBe(first);
  });
});

describe('asking again about what the check found', () => {
  /** Each `bad` in the JSON is one error. */
  const check = async (json: string): Promise<ReplyCheck> => {
    const errors = json.match(/"bad\d"/g) ?? [];
    return { entries: 1, unchecked: '', problems: errors.length ? [{ prop: 'spell', name: 'A', source: 'MeBrew', lines: errors }] : [] };
  };
  const reply = (...bad: string[]) => fenced(JSON.stringify({ spell: [spell('A', { bad })] }));
  function steps(...answers: (string | Error)[]) {
    const ask = vi.fn<CheckedAnswerSteps['ask']>(async () => {
      const next = answers.shift();
      if (next === undefined || next instanceof Error) throw next ?? new Error('asked too often');
      return next;
    });
    return { ask, check, fixing: vi.fn<CheckedAnswerSteps['fixing']>() };
  }

  it('sends the errors back until there are none', async () => {
    const s = steps(reply('bad1', 'bad2'), reply('bad2'), reply());
    const got = await checkedAnswer('Convert it.', s);
    expect(s.fixing.mock.calls).toEqual([[2], [1]]);
    expect(got.check.problems).toEqual([]);
    expect(got.json).not.toContain('bad2');
    const [prompt, followUp] = s.ask.mock.calls[1];
    expect(followUp).toContain('"bad1"');
    expect(followUp).not.toContain('Convert it.');
    // With no session to go on with, the request stands alone.
    expect(prompt).toContain('Convert it.');
    expect(prompt).toContain(followUp);
  });

  it('gives up on a round that fixes nothing, and keeps the reply before it', async () => {
    const s = steps(reply('bad1'), reply('bad3'));
    const got = await checkedAnswer('Convert it.', s);
    expect(s.ask).toHaveBeenCalledTimes(2);
    expect(got.json).toContain('bad1');
    expect(got.warning).toBe('');
  });

  it('keeps the reply it has when a later round fails', async () => {
    const got = await checkedAnswer('Convert it.', steps(reply('bad1'), new Error('it was closed')));
    expect(got.json).toContain('bad1');
    expect(got.warning).toContain('it was closed');
  });

  it("changes the JSON as it stands, with the creator's edits", async () => {
    const s = steps(fenced(JSON.stringify({ spell: [spell('B', { dc: 15 })] })));
    const json = JSON.stringify({ spell: [spell('A', { mine: true }), spell('B')] });
    const got = await checkedAnswer('Convert it.', s, { json, request: 'Make the save DC 15.', edited: true });
    expect((JSON.parse(got.json) as { spell: Entry[] }).spell).toEqual([spell('A', { mine: true }), spell('B', { dc: 15 })]);
    const [prompt, followUp] = s.ask.mock.calls[0];
    for (const text of [prompt, followUp]) {
      expect(text).toContain('Make the save DC 15.');
      expect(text).toContain('"mine":true');
    }
  });
});

describe("the app's own tools", () => {
  const ctx = (found: Partial<ReplyCheck> = {}): AgentToolContext => ({
    doc: () => null,
    check: async () => ({ entries: 1, problems: [], unchecked: '', ...found }),
  });

  it('reads only a guide that is one', async () => {
    expect(await runAgentTool('read_guide', { name: 'spell-conversion.md' }, ctx())).toBe('# spell-conversion.md');
    await expect(runAgentTool('read_guide', { name: '../secrets.md' }, ctx())).rejects.toThrow('spell-conversion.md');
  });

  it('checks JSON against the open file', async () => {
    expect(await runAgentTool('check_entries', { json: '{}' }, ctx())).toContain('no errors');
    const bad = ctx({ problems: [{ prop: 'spell', name: 'A', source: 'MeBrew', lines: ['level: is missing'] }] });
    expect(await runAgentTool('check_entries', { json: '{}' }, bad)).toContain('level: is missing');
    await expect(runAgentTool('check_entries', {}, ctx({ unchecked: 'not JSON' }))).rejects.toThrow('not JSON');
    await expect(runAgentTool('write_file', {}, ctx())).rejects.toThrow('Unknown tool');
  });

  it('finds content in the open file and the rest, the exact name first', async () => {
    const index = createLinkIndex();
    indexEntity(index, 'spell', { name: 'Delayed Blast Fireball', source: 'PHB' });
    indexEntity(index, 'spell', { name: 'Fireball', source: 'PHB' });
    indexEntity(index, 'item', { name: 'Necklace of Fireballs', source: 'DMG' });
    const doc = { spell: [spell('Fireball Swarm')] };
    const names = async (type?: string) => (await findContent('FIREBALL', type, doc, index)).matches.map((m) => m.name);
    expect(await names('spell')).toEqual(['fireball', 'fireball swarm', 'delayed blast fireball']);
    expect(await names()).toContain('necklace of fireballs');
  });

  it('are named in the prompt only for an agent that gets them', () => {
    expect(reviewedPrompt('Fix it.', true)).toContain('check_entries');
    expect(reviewedPrompt('Fix it.')).not.toContain('check_entries');
  });
});

it('a large picture is scaled to fit, a small one is left', () => {
  expect(fitted(4000, 1000)).toEqual({ width: 2000, height: 500 });
  expect(fitted(800, 600)).toEqual({ width: 800, height: 600 });
});
