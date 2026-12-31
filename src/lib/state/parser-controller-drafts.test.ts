/**
 * The Builder keeps each conversion's prose: merged from the wizard, written
 * to the homebrew repo's _drafts on Save, dropped on Discard, and followed
 * through renames. And each wizard run, in the app data's run log. And saving
 * the file before something else reads it. Runs the
 * real controller, file and draft services on a temp folder; only the
 * CodeMirror view, the clipboard prompt and the browser globals are stood in
 * for.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setConfigProvider } from '#lib/services/config.ts';
import { createFileConfigProvider } from '#lib/services/file-config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';
import { parseDraft } from '#lib/engine/drafts.ts';
import { editors } from './fake-editor.ts';
import { ParserController } from './parser-controller.svelte.ts';

// In-process services, as in the desktop shell, so no HTTP server is needed.
vi.mock('#lib/api/desktop.ts', async (orig) => ({
  ...(await orig<object>()),
  desktopReady: async () => true,
}));

// The prompt goes to the clipboard and reads published guide locations.
vi.mock('#lib/prompt-client.ts', async (orig) => ({
  ...(await orig<object>()),
  makeConvertPrompt: async () => ({
    text: '',
    statusLabel: 'test',
    warnings: [],
  }),
}));

/** Stands in for a save of the open file; called with the real one. */
const saving = vi.hoisted(() => ({
  as: null as ((write: () => Promise<unknown>) => Promise<unknown>) | null,
}));
vi.mock('#lib/api/index.ts', async (orig) => {
  const real = await orig<typeof import('#lib/api/index.ts')>();
  return {
    ...real,
    saveHomebrewFile: (file: string, text: string) => {
      const write = () => real.saveHomebrewFile(file, text);
      return saving.as ? saving.as(write) : write();
    },
  };
});

vi.mock('#lib/schema-validator-client.ts', () => ({
  loadSchemaValidator: () => new Promise(() => {}),
}));

vi.mock(
  '#lib/components/parser/codemirror-host.ts',
  () => import('./fake-editor.ts'),
);

const BREW = 'Mossgrave; Lost Notes.json';
const EMPTY_BREW = JSON.stringify(
  { _meta: { sources: [{ json: 'XLNEE', full: 'Lost Notes' }] } },
  null,
  2,
);

// Cut down from Mossgrave's Lost Notes, p. 64.
const PROSE = `Fountain Pen
Wondrous item, uncommon
This pen writes in black ink with no need to dip the pen. As an action, the pen wielder can spray a jet of ink into the eyes of a creature within 10 feet.
Hornet Ring
Ring, common (requires attunement)
This gaudy brass ring allows its wearer to use an action to deliver a startling--but non-damaging--shock to a target creature.`;

const REPLY = JSON.stringify({
  item: [
    {
      name: 'Fountain Pen',
      source: 'XLNEE',
      page: 64,
      rarity: 'uncommon',
      wondrous: true,
      entries: ['This pen writes in black ink with no need to dip the pen.'],
    },
    {
      name: 'Hornet Ring',
      source: 'XLNEE',
      page: 64,
      type: 'RG',
      rarity: 'common',
      reqAttune: true,
      entries: ['This gaudy brass ring allows its wearer to use an action.'],
    },
  ],
});

let root: string;
let working: string;
let repo: string;
let teardown: (() => void) | null = null;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-ctl-drafts-'));
  working = path.join(root, 'working');
  repo = path.join(root, 'repo');
  await mkdir(working);
  await mkdir(repo);
  await writeFile(path.join(working, BREW), EMPTY_BREW);
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('document', {
    visibilityState: 'hidden',
    addEventListener() {},
    removeEventListener() {},
  });
});

afterEach(async () => {
  teardown?.();
  teardown = null;
  vi.unstubAllGlobals();
  setConfigProvider(nodeConfigProvider);
  await rm(root, { recursive: true, force: true });
});

async function useConfig(stored: unknown): Promise<void> {
  const configPath = path.join(root, 'hbm-config.json');
  await writeFile(configPath, JSON.stringify(stored));
  const provider = createFileConfigProvider(configPath);
  await provider.refresh();
  setConfigProvider(provider);
}

async function openBrew(): Promise<ParserController> {
  const ctl = new ParserController({ file: BREW, repo: '' });
  teardown = ctl.mount({} as HTMLElement);
  await vi.waitFor(() => expect(ctl.canSave).toBe(true));
  return ctl;
}

async function convert(ctl: ParserController): Promise<void> {
  ctl.wizard.text = PROSE;
  await ctl.wizard.prompt();
  await ctl.mergeReply(REPLY, true);
}

const draftDir = () => path.join(repo, '_drafts', 'Mossgrave; Lost Notes');
const draftFiles = () => readdir(draftDir()).catch(() => [] as string[]);
const onlyDraft = async () => {
  const files = await draftFiles();
  expect(files).toHaveLength(1);
  return parseDraft(await readFile(path.join(draftDir(), files[0]), 'utf8'))!;
};

describe('Builder conversion drafts', () => {
  beforeEach(() =>
    useConfig({
      homebrew: { path: './working' },
      partnered: { path: './repo' },
    }),
  );

  it('writes the converted prose on Save with every record it produced', async () => {
    const ctl = await openBrew();
    await convert(ctl);
    expect(await draftFiles()).toEqual([]);

    expect(await ctl.save()).toBe(true);
    const draft = await onlyDraft();
    expect(draft.prose).toBe(PROSE);
    expect(draft.records).toEqual([
      { prop: 'item', name: 'Fountain Pen', source: 'XLNEE' },
      { prop: 'item', name: 'Hornet Ring', source: 'XLNEE' },
    ]);
    // The list is reloaded, so Compare is offered without reopening.
    expect(ctl.drafts).toHaveLength(1);
    expect(ctl.note?.warnings).toBeUndefined();
  });

  it('keeps nothing for a merge that Discard threw away', async () => {
    const ctl = await openBrew();
    await convert(ctl);
    ctl.discard();
    await ctl.mergeReply(REPLY);
    await ctl.save();
    expect(await draftFiles()).toEqual([]);
  });

  it('keeps the prose for one merge only', async () => {
    const ctl = await openBrew();
    await convert(ctl);
    await ctl.save();
    // A second wizard merge with no new prompt has no prose of its own.
    await ctl.mergeReply(REPLY.replaceAll('Fountain Pen', 'Ink Pen'), true);
    await ctl.save();
    expect(await draftFiles()).toHaveLength(1);
  });

  it('follows a renamed record into its draft', async () => {
    const ctl = await openBrew();
    await convert(ctl);
    await ctl.save();
    const saved = JSON.parse(await readFile(path.join(working, BREW), 'utf8'));
    saved.item[0].name = 'Pen of Ink';
    (await typedEditor()).replaceAll(JSON.stringify(saved, null, 2));
    await ctl.save();
    const draft = await onlyDraft();
    expect(draft.records.map((r) => r.name)).toEqual([
      'Pen of Ink',
      'Hornet Ring',
    ]);
    expect(draft.prose).toBe(PROSE);
  });

  it('keeps no draft for a merge undone before Save', async () => {
    const ctl = await openBrew();
    await convert(ctl);
    // As Ctrl+Z leaves it: the text from before the merge.
    (await typedEditor()).replaceAll(EMPTY_BREW + '\n');
    await ctl.save();
    expect(await draftFiles()).toEqual([]);
  });

  it('names a record renamed before the first Save by its new name', async () => {
    const ctl = await openBrew();
    await convert(ctl);
    const editor = await typedEditor();
    const doc = JSON.parse((editor as unknown as { text(): string }).text());
    doc.item[1].name = 'Ring of Hornets';
    editor.replaceAll(JSON.stringify(doc, null, 2));
    await ctl.save();
    const draft = await onlyDraft();
    expect(draft.records.map((r) => r.name)).toEqual([
      'Fountain Pen',
      'Ring of Hornets',
    ]);
  });

  it('saves the brew and warns when the prose has nowhere to go', async () => {
    await useConfig({ homebrew: { path: './working' } });
    const ctl = await openBrew();
    await convert(ctl);
    expect(await ctl.save()).toBe(true);
    expect(await readFile(path.join(working, BREW), 'utf8')).toContain(
      'Hornet Ring',
    );
    expect(ctl.note?.ok).toBe(true);
    expect(ctl.note?.warnings?.join(' ')).toMatch(/converted text wasn't kept/);
  });
});

describe('Builder conversion history', () => {
  beforeEach(() => useConfig({ homebrew: { path: './working' } }));

  const runsDir = () =>
    path.join(root, 'content', 'intake', 'Mossgrave; Lost Notes', 'conversions');
  const runs = async () => {
    const files = await readdir(runsDir()).catch(() => [] as string[]);
    return Promise.all(
      files.map(async (f) =>
        JSON.parse(await readFile(path.join(runsDir(), f), 'utf8')),
      ),
    );
  };
  const NOTES = '## Review\n\n- Both are on p. 64.';

  async function agentRun(ctl: ParserController): Promise<void> {
    ctl.agentRuns.pick.agent = { id: 'claude-acp' };
    vi.spyOn(ctl.agentRuns.pick, 'ask').mockResolvedValue(
      `\`\`\`json\n${REPLY}\n\`\`\`\n\n${NOTES}`,
    );
    ctl.wizard.text = PROSE;
    ctl.wizard.types = ['item'];
    await ctl.wizard.run('Convert these items.');
  }

  it('logs an agent run when it answers, and the same run once merged', async () => {
    const ctl = await openBrew();
    await agentRun(ctl);
    let [run, ...more] = await runs();
    expect(more).toEqual([]);
    expect(run).toMatchObject({
      source: 'agent',
      pasted: PROSE,
      types: ['item'],
      prompt: 'Convert these items.',
      agent: 'Claude',
      json: REPLY,
      notes: NOTES,
      items: 2,
      merged: false,
    });
    expect(run.reply).toContain(NOTES);

    await ctl.mergeReply(ctl.wizard.reply, true);
    [run, ...more] = await runs();
    expect(more).toEqual([]);
    expect(run).toMatchObject({ source: 'agent', items: 2, merged: true });
  });

  it('opens a past run with each step filled from it', async () => {
    await agentRun(await openBrew());
    teardown?.();
    const ctl = await openBrew();
    await ctl.wizard.showHistory();
    expect(ctl.wizard.runs).toHaveLength(1);
    ctl.wizard.openRun(ctl.wizard.runs[0]);
    expect(ctl.wizard.step).toBe(2);
    expect(ctl.wizard.text).toBe(PROSE);
    expect(ctl.wizard.reply).toBe(REPLY);
    expect(ctl.wizard.notes).toBe(NOTES);
    expect(ctl.wizard.fromAgent).toBe(true);
    // Check content shows the prompt it sent, until the types change.
    expect((await ctl.wizard.prompt()).text).toBe('Convert these items.');
    ctl.wizard.types = ['item', 'spell'];
    expect((await ctl.wizard.prompt()).text).not.toBe('Convert these items.');
  });

  it('logs pasted JSON once it is merged, with its item count', async () => {
    const ctl = await openBrew();
    ctl.wizard.text = REPLY;
    ctl.wizard.next();
    expect(await runs()).toEqual([]);
    await ctl.mergeReply(ctl.wizard.reply, true);
    const [run] = await runs();
    expect(run).toMatchObject({
      source: 'json',
      prompt: '',
      items: 2,
      merged: true,
    });
  });

  it.each([
    ['Next', (ctl: ParserController) => ctl.wizard.next()],
    ['a step button', (ctl: ParserController) => ctl.wizard.go(2)],
  ])('drops a JSON paste once prose replaces it, by %s', async (_, leave) => {
    const ctl = await openBrew();
    ctl.wizard.text = REPLY;
    ctl.wizard.next();
    ctl.wizard.step = 0;
    ctl.wizard.text = PROSE;
    leave(ctl);
    expect(ctl.wizard.fromJson).toBe(false);
    expect(ctl.wizard.reply).toBe('');
    await ctl.mergeReply(REPLY, true);
    const logged = await runs();
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ source: 'pasted', pasted: PROSE });
  });

  it("warns when a new source's held runs can't be logged", async () => {
    // A file where the brew's folder would go.
    await mkdir(path.join(root, 'content', 'intake'), { recursive: true });
    await writeFile(path.join(root, 'content', 'intake', 'Your Name; My Brew'), '');
    const ctl = new ParserController({ file: '', repo: '' });
    teardown = ctl.mount({} as HTMLElement);
    await ctl.newSource();
    ctl.wizard.text = REPLY;
    ctl.wizard.next();
    await ctl.mergeReply(ctl.wizard.reply, true);
    expect(await ctl.save()).toBe(true);
    expect(ctl.note?.text).toMatch(/^Saved/);
    expect(ctl.note?.warnings).toEqual([
      expect.stringContaining("wasn't added to the conversion history"),
    ]);
  });
});

describe('The merge note in the header', () => {
  beforeEach(() => useConfig({ homebrew: { path: './working' } }));

  it("drops a source warning when Validate reruns on a _meta that declares it", async () => {
    const ctl = await openBrew();
    await ctl.mergeReply(REPLY.replaceAll('XLNEE', 'Inkwell'));
    expect(ctl.note?.warnings).toHaveLength(2);
    const editor = await typedEditor();
    editor.replaceAll(
      ctl.docText.replace(
        '"sources": [',
        '"sources": [\n      { "json": "Inkwell", "full": "Inkwell" },',
      ),
    );
    await ctl.runParse();
    expect(ctl.note?.text).toMatch(/Added 2/);
    expect(ctl.note?.warnings).toBeUndefined();
  });
});

describe('Saving before something else reads the file', () => {
  beforeEach(() => useConfig({ homebrew: { path: './working' } }));
  const onDisk = () => readFile(path.join(working, BREW), 'utf8');
  const edited = EMPTY_BREW.replace('Lost Notes', 'Found Notes');

  it('writes unsaved edits, and counts it so a reader knows to read again', async () => {
    const ctl = await openBrew();
    const opened = ctl.diskVersion;
    expect(await ctl.saveFirst()).toBe('');
    expect(ctl.diskVersion).toBe(opened);
    (await typedEditor()).replaceAll(edited);
    expect(await ctl.saveFirst()).toBe('');
    expect(await onDisk()).toBe(edited);
    expect(ctl.diskVersion).toBeGreaterThan(opened);
  });

  it("says why when it can't: half-typed text, or a file that changed on disk", async () => {
    const ctl = await openBrew();
    (await typedEditor()).replaceAll('{ "item": [');
    expect(await ctl.saveFirst()).toContain('not valid JSON');
    (await typedEditor()).replaceAll(edited);
    // An edit made in another program isn't written over without asking.
    const theirs = EMPTY_BREW.replace('Lost', 'Their');
    await writeFile(path.join(working, BREW), theirs);
    await ctl.checkDisk();
    expect(await ctl.saveFirst()).toContain('changed on disk');
    expect(await onDisk()).toBe(theirs);
  });
});

describe('A value from Foundry written into the file', () => {
  beforeEach(() => useConfig({ homebrew: { path: './working' } }));
  const PEN = { prop: 'item', name: 'Fountain Pen', source: 'XLNEE' };
  const weight = [{ path: 'weight', was: 1, now: 2 }];
  // Its own layout: a list on one line, and a tab where the rest has spaces.
  const text = `{
  "_meta": { "sources": [{ "json": "XLNEE", "full": "Lost Notes" }] },
  "item": [
\t{ "name": "Fountain Pen", "source": "XLNEE", "weight": 1, "entries": ["Ink."] }
  ]
}
`;
  const file = () => path.join(working, BREW);
  const onDisk = () => readFile(file(), 'utf8');
  const editorText = async () =>
    (await typedEditor()).text();
  beforeEach(() => writeFile(file(), text));

  it('changes that value and saves, with every other character as it was', async () => {
    const ctl = await openBrew();
    const got = await ctl.changeFields(BREW, PEN, weight);
    expect(got).toMatchObject({ before: { weight: 1 }, after: { weight: 2 } });
    expect(await onDisk()).toBe(text.replace('"weight": 1', '"weight": 2'));
    expect(await editorText()).toBe(await onDisk());
    expect(ctl.dirty).toBe(false);
  });

  it('writes nothing when the editor has another file by then', async () => {
    const ctl = await openBrew();
    expect(await ctl.changeFields('Other.json', PEN, weight)).toHaveProperty(
      'no',
    );
    expect(await onDisk()).toBe(text);
  });

  it("writes nothing over a file that changed on disk, though the poll hasn't seen it", async () => {
    const ctl = await openBrew();
    const theirs = text.replace('Ink.', 'Blue ink.');
    await writeFile(file(), theirs);
    expect(await ctl.changeFields(BREW, PEN, weight)).toEqual({
      no: expect.stringContaining('changed on disk'),
    });
    expect(await onDisk()).toBe(theirs);
    // It's shown, so the next try is about what's there.
    expect(await editorText()).toBe(theirs);
  });

  it('writes nothing over what was typed since', async () => {
    const ctl = await openBrew();
    const typed = text.replace('Ink.', 'Red ink.');
    (await typedEditor()).replaceAll(typed);
    expect(await ctl.changeFields(BREW, PEN, weight)).toEqual({
      no: expect.stringContaining('changed meanwhile'),
    });
    expect(await onDisk()).toBe(text);
    expect(await editorText()).toBe(typed);
  });

  it("leaves nothing behind in the editor when it can't be saved", async () => {
    const ctl = await openBrew();
    const save = vi.spyOn(ctl, 'save').mockResolvedValue(false);
    expect(await ctl.changeFields(BREW, PEN, weight)).toHaveProperty('no');
    save.mockRestore();
    expect(await editorText()).toBe(text);
    expect(ctl.dirty).toBe(false);
  });

  describe('and the save fails', () => {
    afterEach(() => {
      saving.as = null;
    });
    const heavy = text.replace('"weight": 1', '"weight": 2');
    /** Type at the end of a text that's in the editor. */
    const type = async (after: string, insert: string) => {
      const from = (await editorText()).indexOf(after) + after.length;
      (await typedEditor()).change({ from, insert });
    };

    it('counts as saved when it was written and only the answer was lost', async () => {
      const ctl = await openBrew();
      const { diskVersion } = ctl;
      saving.as = async (write) => {
        await write();
        throw new Error('The server went away.');
      };
      expect(await ctl.changeFields(BREW, PEN, weight)).toMatchObject({
        after: { weight: 2 },
      });
      expect(await onDisk()).toBe(heavy);
      expect(await editorText()).toBe(heavy);
      expect(ctl.dirty).toBe(false);
      expect(ctl.note).toMatchObject({ ok: true });
      expect(ctl.diskVersion).toBeGreaterThan(diskVersion);
    });

    it('takes the change back from beside a line that is only half typed', async () => {
      const ctl = await openBrew();
      saving.as = async () => {
        await type('"entries": ["Ink."', ', "Blu');
        throw new Error('The disk is full.');
      };
      const got = await ctl.changeFields(BREW, PEN, weight);
      expect(got).toEqual({
        no: `${BREW} couldn't be saved. The disk is full.`,
      });
      expect(await editorText()).toBe(
        text.replace('["Ink."', '["Ink.", "Blu'),
      );
      expect(await onDisk()).toBe(text);
      expect(ctl.dirty).toBe(true);
    });

    it.each([
      ['', text],
      ['Red', text.replace('["Ink."', '["Ink.Red"')],
    ])('says nothing is left in the editor once Ctrl+Z took it back (typed: "%s")', async (more, left) => {
      const ctl = await openBrew();
      saving.as = async () => {
        const from = heavy.indexOf('"weight": 2') + 10;
        (await typedEditor()).change({ from, to: from + 1, insert: '1' });
        if (more) await type('"Ink.', more);
        throw new Error('The disk is full.');
      };
      expect(await ctl.changeFields(BREW, PEN, weight)).toEqual({
        no: `${BREW} couldn't be saved. The disk is full.`,
      });
      expect(await editorText()).toBe(left);
      expect(ctl.dirty).toBe(!!more);
    });

    describe('halfway', () => {
      const half = text.slice(0, 60);
      const breakOff = async () => {
        await writeFile(file(), half);
        throw new Error('The disk is full.');
      };

      it('asks before it takes what was left of the file, and can save the whole book again', async () => {
        const ctl = await openBrew();
        saving.as = breakOff;
        expect(await ctl.changeFields(BREW, PEN, weight)).toMatchObject({
          no: expect.stringContaining('Keep my edits'),
          unsure: true,
        });
        expect([ctl.dirty, ctl.diskChanged]).toEqual([true, true]);
        await ctl.checkDisk();
        expect(await editorText()).toBe(text);
        expect([ctl.dirty, ctl.diskChanged]).toEqual([true, true]);

        // Discard isn't a yes to it either.
        ctl.discard();
        await vi.waitFor(() => expect(ctl.diskChanged).toBe(true));
        expect(await editorText()).toBe(text);

        ctl.keepEdits();
        await ctl.checkDisk();
        // Typed and taken back: it still has to be saved.
        const editor = await typedEditor();
        editor.change({ from: 0, insert: ' ' });
        editor.change({ from: 0, to: 1 });
        expect([ctl.dirty, ctl.diskChanged]).toEqual([true, false]);
        saving.as = null;
        expect(await ctl.save()).toBe(true);
        expect(await onDisk()).toBe(text);
        expect(ctl.fields.isWhole()).toBe(true);
        await ctl.checkDisk();
        expect([ctl.dirty, ctl.diskChanged]).toEqual([false, false]);
      });

      it('asks too when Ctrl+Z took the change back meanwhile', async () => {
        const ctl = await openBrew();
        saving.as = async () => {
          (await typedEditor()).replaceAll(text);
          await breakOff();
        };
        await ctl.changeFields(BREW, PEN, weight);
        expect([ctl.dirty, ctl.diskChanged]).toEqual([true, true]);
        expect(await editorText()).toBe(text);
      });

      it.each([
        ['half of it, and is asked about', half, text, [true, true]],
        ['what it had', text, text, [false, false]],
        ['all of it', heavy, heavy, [false, false]],
      ])("looks again at a file it couldn't read then: it has %s", async (_what, then, shown, state) => {
        const ctl = await openBrew();
        saving.as = async () => {
          await rm(file());
          throw new Error('The share is gone.');
        };
        await ctl.changeFields(BREW, PEN, weight);
        await writeFile(file(), then);
        await ctl.checkDisk();
        expect(await editorText()).toBe(shown);
        expect([ctl.dirty, ctl.diskChanged]).toEqual(state);
      });

      it('takes the file as it is when told to', async () => {
        const ctl = await openBrew();
        saving.as = breakOff;
        await ctl.changeFields(BREW, PEN, weight);
        await ctl.checkDisk();
        ctl.reloadFromDisk();
        expect(await editorText()).toBe(half);
        expect([ctl.dirty, ctl.diskChanged]).toEqual([false, false]);
        expect(ctl.fields.isWhole()).toBe(true);
      });
    });

    it('leaves what was typed in the change itself, and says so', async () => {
      const ctl = await openBrew();
      saving.as = async () => {
        await type('"weight": 2', '5');
        throw new Error('The disk is full.');
      };
      expect(await ctl.changeFields(BREW, PEN, weight)).toEqual({
        no: expect.stringContaining('The editor still has the change'),
      });
      expect(await editorText()).toContain('"weight": 25,');
    });

    it.each([
      ['has it, in another text', () => writeFile(file(), `${heavy}\n`)],
      ["can't be read", () => rm(file())],
    ])("says it isn't sure when the file %s", async (_what, then) => {
      const ctl = await openBrew();
      saving.as = async () => {
        await then();
        throw new Error('The server went away.');
      };
      expect(await ctl.changeFields(BREW, PEN, weight)).toMatchObject({
        no: expect.stringContaining('The server went away.'),
        unsure: true,
      });
      expect(await editorText()).toBe(text);
    });
  });
});

// The editor the controller last mounted, to type into.
const typedEditor = async () => editors.at(-1)!;
