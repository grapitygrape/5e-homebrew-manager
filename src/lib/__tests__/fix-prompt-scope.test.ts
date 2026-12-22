/**
 * What the Builder's Fix issues prompt holds: the full schema's errors in
 * place of the quick checks' (those only look at an entry's top level), and
 * for one object or issue, only that.
 */
import { describe, expect, it, vi } from 'vitest';
import type { LinkIssue } from '#lib/engine/audit/index.ts';
import { makeFixPrompt, type FixPromptSource } from '#lib/prompt-client.ts';

const link = (plain: string) => ({ severity: 'error', msg: plain, plain, raw: '{@item Nope}', at: 'entries' }) as LinkIssue;
vi.mock('#lib/api/index.ts', async (orig) => ({
  ...(await orig<object>()),
  validateFile: async () => ({
    issues: [
      {
        type: 'spell',
        entityIdx: 0,
        name: 'Ember Lash',
        schemaErrors: [{ message: 'quick check error', html: '' }],
        schemaWarnings: [],
        linkErrors: [link('No item named "Nope"')],
        linkWarnings: [],
      },
    ],
    fileWarnings: [{ rule: 'meta.color', message: 'no colorNight', html: '' }],
  }),
  lintText: async () => ({ lint: { issues: [] } }),
  getSettings: async () => Promise.reject(new Error('none')),
}));

const src: FixPromptSource = {
  file: 'Me; Brew.json',
  raw: '',
  doc: { spell: [{ name: 'Ember Lash', source: 'X' }, { name: 'Frost Lash', source: 'X' }] },
  schema: {
    entities: [
      { type: 'spell', entityIdx: 0, name: 'Ember Lash', message: 'range.distance: is missing' },
      { type: 'spell', entityIdx: 1, name: 'Frost Lash', message: 'time[0].unit: is wrong' },
    ],
    file: ['_meta.sources: is wrong'],
  },
};

describe('the Fix issues prompt', () => {
  it("lists the full schema's errors, inside an entry and outside any, in place of the quick checks'", async () => {
    const p = await makeFixPrompt(src);
    for (const text of ['range.distance: is missing', 'time[0].unit: is wrong', '_meta.sources: is wrong', 'No item named "Nope"', 'no colorNight'])
      expect(p.text).toContain(text);
    expect(p.text).not.toContain('quick check error');
    expect(p.problems).toBe(5);
    expect((await makeFixPrompt({ ...src, schema: undefined })).text).toContain('quick check error');
  });

  it('holds one object, or one issue of it, and no file-level problems', async () => {
    const only = { type: 'spell', entityIdx: 0, name: 'Ember Lash' };
    const one = await makeFixPrompt({ ...src, only });
    expect([one.problems, one.entities]).toEqual([2, 1]);
    expect(one.text).not.toContain('Frost Lash');
    const issue = await makeFixPrompt({ ...src, only: { ...only, issue: 'range.distance: is missing' } });
    expect(issue.problems).toBe(1);
    expect(issue.text).not.toContain('Nope');
  });
});
