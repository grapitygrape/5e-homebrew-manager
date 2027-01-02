/**
 * Build New Source page, rendered server-side over the state class with a
 * fake io (no app data, no network). Pins: the page is hidden from the nav
 * outside dev, a run can't start while the source has problems, a run's
 * waiting requests show with paste boxes (and reopening one resumes it), the
 * file name follows the source until the creator edits it, a chosen PDF shows
 * and goes into the run (an unreadable one says why and doesn't stop a run),
 * a finished run without a PDF says what wasn't checked, and on the desktop
 * the creator's agent answers the waiting requests. Nothing starts until the
 * name is confirmed; review and send opens once the file is written and says
 * where the brew is; the agent's model and thinking level can be picked.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from 'svelte/server';
import { emptyIntakeState, emptyOverlay, type IntakeCallMeta, type IntakeFiles, type IntakeState } from '#lib/engine/intake/index.ts';
import { noteKey, outlineOf, type BuildCallState, type BuildListing, type BuildSource, type BuildStage, type BuildState } from '#lib/engine/build/index.ts';
import { ChangeStalledError, NothingChangedError, recordFoundrySend, type BuildIo, type ChangeOutcome } from '#lib/build-run.ts';
import { BuildPage, buildPageFor } from '#lib/state/build-page.svelte.ts';
import { NAV, visibleNav } from '#lib/nav.ts';
import { actionTag, actionTags, hasAction, isDisabled } from '#lib/__tests__/actions.ts';
import BuildView from './BuildView.svelte';

// The run's steps are the real ones unless a test swaps one to watch what the page passes.
const pdfRead = vi.hoisted(() => ({ readPdfFacts: vi.fn() }));
vi.mock('#lib/build-pdf.ts', () => pdfRead);
// A request's prompt and keeping a reply, for the agent; the rest of the api is the real one.
const api = vi.hoisted(() => ({ getIntakeCallPrompt: vi.fn(), savePastedIntakeReply: vi.fn() }));
vi.mock('#lib/api/index.ts', async (orig) => ({ ...(await orig<typeof import('#lib/api/index.ts')>()), ...api }));
const run = vi.hoisted(() => ({ startBuild: vi.fn(), checkBuild: vi.fn(), applyChange: vi.fn(), applyPassageChange: vi.fn(), applyRemoval: vi.fn(), leaveOut: vi.fn(), renameRun: vi.fn(), startFromFile: vi.fn() }));
vi.mock('#lib/build-run.ts', async (orig) => {
  const actual = await orig<typeof import('#lib/build-run.ts')>();
  run.startBuild.mockImplementation(actual.startBuild);
  run.checkBuild.mockImplementation(actual.checkBuild);
  run.applyChange.mockImplementation(actual.applyChange);
  run.applyPassageChange.mockImplementation(actual.applyPassageChange);
  run.applyRemoval.mockImplementation(actual.applyRemoval);
  run.leaveOut.mockImplementation(actual.leaveOut);
  run.renameRun.mockImplementation(actual.renameRun);
  run.startFromFile.mockImplementation(actual.startFromFile);
  return { ...actual, ...run };
});

const MARKDOWN = ['# Ember Rods', '', 'Rods of the deep.', '', '## Ember Rod', '', 'A rod.', '', '## Cinder Staff', '', 'A staff.'].join('\n');
const SOURCE: BuildSource = {
  json: 'EmberRods',
  abbreviation: 'ER',
  full: 'Ember Rods',
  author: 'Tester',
  rules: '2014',
  file: 'Tester; Ember Rods.json',
};
const SECTIONS = outlineOf(MARKDOWN, undefined, SOURCE.full).map((s) => s.id);

const html = (page: BuildPage, desktop = false): string =>
  render(BuildView, { props: { page, desktop } }).body.replace(/<!--[\s\S]*?-->/g, '');

/** One type's group in the Conversion summary, as rendered; '' when it isn't shown. */
const summaryGroup = (body: string, key: string): string => {
  const at = body.indexOf(`data-group="${key}"`);
  return at < 0 ? '' : body.slice(at, body.indexOf('</fieldset>', at));
};
const shownGroups = (body: string): string[] => [...body.matchAll(/data-group="([^"]+)"/g)].map((m) => m[1]);

const callMeta = (id: string, kind: string, label: string): IntakeCallMeta =>
  ({ id, kind, label, families: [], records: [], tokens: 100, promptTokens: 100 }) as unknown as IntakeCallMeta;

interface Disk {
  existing?: string[];
  stage?: BuildStage;
  calls?: BuildCallState[];
  replied?: string[];
  build?: Partial<BuildState>;
  brew?: Record<string, unknown>;
  /** The kept input can't be read (input.md is missing). */
  noSource?: boolean;
  /** The runs in the app data, as the empty page lists them. */
  runs?: BuildListing[];
  /** Intake records, by id (the Foundry pass's). */
  records?: IntakeState['records'];
}

/** A run kept on disk, as far as the page reads it. */
function fakeIo(disk: Disk = {}): BuildIo {
  const calls = disk.calls ?? [];
  const build: BuildState | undefined = disk.stage
    ? {
        stage: disk.stage,
        source: SOURCE,
        inputHash: 'h',
        types: {},
        calls: Object.fromEntries(calls.map((c) => [c.id, c])),
        failed: [],
        ...disk.build,
      }
    : undefined;
  const state = { ...emptyIntakeState(), ...(disk.records ? { records: disk.records } : {}), ...(build ? { build } : {}) };
  const files: IntakeFiles = {
    state,
    problems: [],
    calls: calls.map((c) => callMeta(c.id, c.kind, `Request ${c.id}`)),
    results: {},
    replied: disk.replied ?? [],
    overlay: emptyOverlay(),
    canUndo: false,
    dataRoot: 'C:\\Data',
    dir: 'C:\\Data\\content\\intake\\Tester; Ember Rods.json',
  };
  return {
    list: async () => disk.existing ?? [],
    listBuilds: async () => disk.runs ?? [],
    files: async () => structuredClone(files),
    state: async () => structuredClone(state),
    // A run step that writes the state (a send noted, what answered): the next read sees it.
    savePlan: async (_file: string, _calls: unknown[], next: IntakeState) => {
      state.build = next.build;
    },
    loadSource: async () => {
      if (disk.noSource) throw new Error('input.md is missing');
      return { markdown: MARKDOWN };
    },
    read: async () => disk.brew ?? {},
  } as unknown as BuildIo;
}

beforeEach(() => {
  pdfRead.readPdfFacts.mockReset();
  run.startBuild.mockClear();
  run.checkBuild.mockClear();
  run.applyChange.mockClear();
  run.applyPassageChange.mockClear();
  api.getIntakeCallPrompt.mockClear();
  api.savePastedIntakeReply.mockClear();
});

const sent = (id: string, kind: BuildCallState['kind'], sections: string[]): BuildCallState => ({
  id,
  kind,
  sections,
  status: 'sent',
  attempts: 1,
});

describe('nav', () => {
  it('lists the page first in its group, just above the file builder', () => {
    const hrefs = NAV.map((i) => i.href);
    expect(hrefs.indexOf('/parser')).toBe(hrefs.indexOf('/build') + 1);
    expect(NAV.find((i) => i.href === '/build')?.divider).toBe(true);
    expect(NAV.find((i) => i.href === '/parser')?.divider).toBeFalsy();
  });

  it('leaves the unreleased pages out of a release build, and keeps the group they started', () => {
    const release = visibleNav(NAV, () => false);
    const hrefs = release.map((i) => i.href);
    expect(hrefs).not.toContain('/build');
    expect(hrefs).not.toContain('/foundry');
    // The file builder now leads the group Build New Source led.
    expect(release.find((i) => i.href === '/parser')?.divider).toBe(true);
    expect(hrefs).toContain('/lists');
    expect(visibleNav(NAV, () => true)).toEqual(NAV);
    // One can show without the other.
    const browse = visibleNav(NAV, (f) => f === 'browse').map((i) => i.href);
    expect(browse).toContain('/foundry');
    expect(browse).not.toContain('/build');
  });
});

describe('start', () => {
  it('is disabled while the source has problems', async () => {
    const page = new BuildPage(fakeIo({ existing: [SOURCE.file] }));
    await page.load();
    page.input = MARKDOWN;
    page.guess();
    page.setField('author', 'Tester');
    // The guess names a file that already exists: a source is built once.
    expect(page.file).toBe(SOURCE.file);
    expect(isDisabled(actionTag(html(page), 'start-build'))).toBe(true);
    expect(html(page)).toContain('already exists');

    const fresh = new BuildPage(fakeIo());
    await fresh.load();
    fresh.input = MARKDOWN;
    fresh.guess();
    fresh.confirmDetails();
    expect(isDisabled(actionTag(html(fresh), 'start-build'))).toBe(false);
  });

  it('waits for the name to be confirmed, and a new guess asks again', async () => {
    const page = await ready();
    expect(page.step).toBe(1);
    expect(isDisabled(actionTag(html(page), 'start-build'))).toBe(true);
    expect(hasAction(html(page), 'confirm-details')).toBe(true);
    page.confirmDetails();
    expect(page.step).toBe(2);
    expect(isDisabled(actionTag(html(page), 'start-build'))).toBe(false);
    page.guess();
    expect(page.detailsConfirmed).toBe(false);
    expect(page.canStart).toBe(false);
  });

  it('a short id in use names the file that has it, and a free one is a press away', async () => {
    const io = { ...fakeIo(), sourceIds: async () => new Map([['emberrods', 'Other; Ember Rods.json']]) } as BuildIo;
    const page = new BuildPage(io);
    await page.load();
    page.input = MARKDOWN;
    page.guess();
    expect(html(page)).toContain('Other; Ember Rods.json already uses the short id EmberRods');
    expect(isDisabled(actionTag(html(page), 'confirm-details'))).toBe(true);
    expect(actionTag(html(page), 'use-free-id')).toBeTruthy();
    page.setField('json', page.freeId);
    expect(page.source?.json).toBe('EmberRods2');
    expect(hasAction(html(page), 'use-free-id')).toBe(false);
    page.confirmDetails();
    expect(page.canStart).toBe(true);
  });

  it('is disabled with nothing to build from', async () => {
    const page = new BuildPage(fakeIo());
    await page.load();
    expect(hasAction(html(page), 'start-build')).toBe(true);
    expect(isDisabled(actionTag(html(page), 'start-build'))).toBe(true);
  });
});

const PDF_FILE = { name: 'Ember Rods.pdf', arrayBuffer: async () => new ArrayBuffer(8) };
const PDF_FACTS = { name: 'Ember Rods.pdf', hash: 'abc', pages: 12, pdfText: 'one\ftwo', bookmarks: [] };

async function ready(): Promise<BuildPage> {
  const page = new BuildPage(fakeIo());
  await page.load();
  page.input = MARKDOWN;
  page.guess();
  return page;
}

describe('the PDF', () => {
  it('can be chosen, shows its name and page count, and can be removed', async () => {
    pdfRead.readPdfFacts.mockResolvedValueOnce(PDF_FACTS);
    const page = await ready();
    expect(isDisabled(actionTag(html(page), 'pick-pdf'))).toBe(false);
    expect(hasAction(html(page), 'remove-pdf')).toBe(false);

    await page.readPdf(PDF_FILE);
    expect(pdfRead.readPdfFacts).toHaveBeenCalledWith(expect.any(Uint8Array), 'Ember Rods.pdf');
    expect(html(page)).toContain('Ember Rods.pdf · 12 pages');
    expect(hasAction(html(page), 'remove-pdf')).toBe(true);

    page.removePdf();
    expect(html(page)).not.toContain('Ember Rods.pdf');
    expect(hasAction(html(page), 'remove-pdf')).toBe(false);
  });

  it('says why a file could not be read, and the run can still start without it', async () => {
    pdfRead.readPdfFacts.mockRejectedValueOnce(new Error("notes.pdf isn't a PDF."));
    const page = await ready();
    await page.readPdf({ ...PDF_FILE, name: 'notes.pdf' });
    expect(page.pdf).toBeNull();
    expect(html(page)).toContain("isn't a PDF.");
    page.confirmDetails();
    expect(page.canStart).toBe(true);
    // A second, good choice clears the message.
    pdfRead.readPdfFacts.mockResolvedValueOnce(PDF_FACTS);
    await page.readPdf(PDF_FILE);
    expect(page.pdfError).toBe('');
  });

  it('turns the picker and Start off while it is being read', async () => {
    const page = await ready();
    page.confirmDetails();
    expect(isDisabled(actionTag(html(page), 'start-build'))).toBe(false);
    // Back to the form, where the picker is.
    page.editDetails();
    let finish!: () => void;
    pdfRead.readPdfFacts.mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve(PDF_FACTS))));
    const reading = page.readPdf(PDF_FILE);
    expect(page.busy).toBe('pdf');
    const body = html(page);
    expect(isDisabled(actionTag(body, 'pick-pdf'))).toBe(true);
    expect(body).toContain('Reading the PDF');
    // Confirmed while it reads, Start still waits for the PDF.
    page.confirmDetails();
    expect(isDisabled(actionTag(html(page), 'start-build'))).toBe(true);
    finish();
    await reading;
    expect(page.busy).toBe('');
  });

  it('goes into the run', async () => {
    pdfRead.readPdfFacts.mockResolvedValueOnce(PDF_FACTS);
    run.startBuild.mockResolvedValueOnce({ file: SOURCE.file, stage: 'sort' });
    const page = await ready();
    await page.readPdf(PDF_FILE);
    await page.start();
    expect(run.startBuild.mock.calls[0][0].pdf).toMatchObject({ name: 'Ember Rods.pdf', hash: 'abc', pdfText: 'one\ftwo' });
  });

  it('is left out of the run when none was chosen', async () => {
    run.startBuild.mockResolvedValueOnce({ file: SOURCE.file, stage: 'sort' });
    const page = await ready();
    await page.start();
    expect(run.startBuild.mock.calls[0][0]).not.toHaveProperty('pdf');
  });

  it('a finished run that had one does not say it was missing', async () => {
    const page = new BuildPage(
      fakeIo({
        stage: 'done',
        build: { landedAt: 't', appliedAt: 't', savedAt: 't', pdf: { name: 'Ember Rods.pdf', hash: 'abc' } },
        brew: { monster: [{ name: 'Bare' }] },
      }),
    );
    await page.open(SOURCE.file);
    const body = html(page);
    expect(body).not.toContain('No PDF was given');
    expect(body).toContain('PDF: Ember Rods.pdf');
  });
});

describe('file name', () => {
  it('follows the author and title until the creator edits it', async () => {
    const page = new BuildPage(fakeIo());
    page.input = MARKDOWN;
    page.guess();
    expect(page.file).toBe('Homebrew; Ember Rods.json');
    page.setField('author', 'Tester');
    expect(page.file).toBe('Tester; Ember Rods.json');
    page.setField('full', 'Ember Rods Two');
    expect(page.file).toBe('Tester; Ember Rods Two.json');

    page.setField('file', 'My Own Name.json');
    page.setField('author', 'Someone Else');
    page.setField('full', 'Another Title');
    expect(page.file).toBe('My Own Name.json');

    // A new guess starts the name over from the details.
    page.guess();
    page.setField('author', 'Tester');
    expect(page.file).toBe('Tester; Ember Rods.json');
  });
});

describe('a run waiting on requests', () => {
  it('shows each with a paste box', async () => {
    const page = new BuildPage(
      fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS), sent('sort-2', 'build-sort', SECTIONS)] }),
    );
    await page.open(SOURCE.file);
    const body = html(page);
    expect(body.match(/data-action="drop-reply"/g)).toHaveLength(2);
    expect(body).toContain('Request sort-1');
    expect(isDisabled(actionTag(body, 'check-replies'))).toBe(false);
    // The stage the run is at is marked for assistive tech.
    expect(body).toMatch(/aria-current="step"[^>]*>(?:(?!<\/li>)[\s\S])*Sort the book into sections/);
  });

  it('resumes from the stored state: a convert stage lists only the unanswered requests', async () => {
    const page = new BuildPage(
      fakeIo({
        stage: 'convert',
        calls: [
          sent('conv-1', 'build-convert', [SECTIONS[1]]),
          sent('conv-2', 'build-convert', [SECTIONS[2]]),
          { ...sent('sort-1', 'build-sort', SECTIONS), status: 'checked' },
        ],
        replied: ['conv-1'],
      }),
    );
    await page.open(SOURCE.file);
    expect(page.file).toBe(SOURCE.file);
    expect(page.stage).toBe('convert');
    const body = html(page);
    expect(body.match(/data-action="drop-reply"/g)).toHaveLength(1);
    expect(body).toContain('Request conv-2');
    expect(body).not.toContain('Request conv-1');
    // The sections are named by their headings, not their ids.
    expect(body).toContain('Cinder Staff');
  });

  it('a request can be left out, with a word on what the run goes on without', async () => {
    const calls = [sent('conv-1', 'build-convert', [SECTIONS[1]]), sent('conv-2', 'build-convert', [SECTIONS[2]])];
    const io = fakeIo({ stage: 'convert', calls });
    const page = new BuildPage(io);
    await page.open(SOURCE.file);
    expect(actionTags(html(page), 'leave-out')).toHaveLength(2);
    run.leaveOut.mockResolvedValueOnce({ stage: 'convert', did: [] });
    await page.leaveOut('conv-1');
    expect(run.leaveOut).toHaveBeenCalledWith(SOURCE.file, 'conv-1', expect.anything());
    expect(page.banner?.text).toMatch(/^Left out 1 section: Ember Rod\. The run goes on without it\./);

    // One that asks about records of the written file, not sections of the book.
    const files = await io.files(SOURCE.file);
    const asked = { key: { prop: 'item', name: 'Ember Rod', source: 'EmberRods' }, hash: 'h' };
    const foundry = new BuildPage({
      ...io,
      files: async () => ({
        ...files,
        state: { ...files.state, build: { ...files.state.build!, stage: 'foundry', landedAt: 't', calls: {} }, records: { r: { ...asked, status: 'sent', call: 'item-1', at: 't' } }, calls: { 'item-1': { id: 'item-1', records: ['r'], sentAt: 't' } } },
        calls: [{ ...callMeta('item-1', 'item', 'Item batch'), records: [{ id: 'r', ...asked, reasons: [], gaps: [] }] }],
      }),
    } as BuildIo);
    await foundry.open(SOURCE.file);
    expect(foundry.waiting).toHaveLength(1);
    expect(hasAction(html(foundry), 'leave-out')).toBe(true);
    run.leaveOut.mockResolvedValueOnce({ stage: 'done', did: [] });
    await foundry.leaveOut('item-1');
    expect(foundry.banner?.text).toBe("Left out the Foundry details of Ember Rod. It's in the file, and Send to Foundry can ask for them again.");
  });

  it('a run on a file name the folder refuses says so, and takes another', async () => {
    const bad = 'Tester; Ember... Rods.json';
    const disk = { stage: 'land' as const, build: { source: { ...SOURCE, file: bad } } };
    const page = new BuildPage(fakeIo(disk));
    await page.open(bad);
    expect(html(page)).toContain('two dots in a row');
    // The name the form would suggest now is filled in.
    expect(html(page)).toContain(`value="${SOURCE.file}"`);
    expect(hasAction(html(page), 'change-file-name')).toBe(true);
    expect(isDisabled(actionTag(html(page), 'change-file-name'))).toBe(false);

    run.renameRun.mockImplementationOnce(async () => {
      disk.build.source.file = SOURCE.file;
      return SOURCE.file;
    });
    run.checkBuild.mockResolvedValueOnce({ checked: 0, failed: 0, stage: 'foundry', did: [] });
    await page.changeFileName(SOURCE.file);
    expect(page.file).toBe(SOURCE.file);
    expect(run.checkBuild).toHaveBeenLastCalledWith(SOURCE.file, {}, expect.anything());

    const fine = new BuildPage(fakeIo({ stage: 'convert' }));
    await fine.open(SOURCE.file);
    expect(hasAction(html(fine), 'change-file-name')).toBe(false);
  });

  it('shows what failed, with the section heading', async () => {
    const page = new BuildPage(
      fakeIo({
        stage: 'convert',
        calls: [sent('conv-1', 'build-convert', [SECTIONS[1]])],
        build: { failed: [{ section: SECTIONS[2], name: 'Cinder Staff', reason: 'no records in the reply' }] },
      }),
    );
    await page.open(SOURCE.file);
    const body = html(page);
    expect(body).toContain('no records in the reply');
    expect(body).toContain('Cinder Staff');
  });

  it('disables every action while busy', async () => {
    const page = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }));
    await page.open(SOURCE.file);
    page.busy = 'check';
    const body = html(page);
    expect(isDisabled(actionTag(body, 'check-replies'))).toBe(true);
    // The book can't change once a run has it.
    expect(hasAction(body, 'open-markdown')).toBe(false);
  });
});

describe('a finished run', () => {
  it("puts what didn't make it in under its type, and a failed Foundry answer on its record's row", async () => {
    const page = new BuildPage(
      fakeIo({
        stage: 'done',
        build: {
          landedAt: 't',
          appliedAt: 't',
          savedAt: 't',
          types: { [SECTIONS[2]]: 'item' },
          failed: [{ section: SECTIONS[2], name: 'Cinder Staff', reason: 'no rarity' }],
        },
        brew: { item: [{ name: 'Ember Rod' }], monster: [{ ...HULK }] },
        records: {
          'item|ember rod|emberrods': {
            key: { prop: 'item', name: 'Ember Rod', source: 'EmberRods' },
            hash: 'h',
            status: 'invalid',
            call: 'item-1',
            reason: "quote not in the record's text",
            at: 't',
          },
          // A creature's action: its row is the creature's.
          'action|slam|emberrods|mire hulk|emberrods': {
            key: { prop: 'action', name: 'Slam', source: 'EmberRods', monsterName: 'Mire Hulk', monsterSource: 'EmberRods' },
            hash: 'h',
            status: 'invalid',
            call: 'hulk-1',
            reason: 'Slam activity attack: no damage',
            at: 't',
          },
        },
      }),
    );
    await page.open(SOURCE.file);
    const body = html(page);
    const items = summaryGroup(body, 'item');
    expect(items).toMatch(/>Cinder Staff<\/span>.*data-slot="group-note"[^>]*><span[^>]*>This didn't make it into the file: no rarity\./);
    expect(items).toMatch(/data-slot="record-note"[^>]*><span[^>]*>Its Foundry details failed a check: quote not in the record's text\./);
    expect(summaryGroup(body, 'monster')).toMatch(/data-slot="record-note"[^>]*><span[^>]*>The Foundry details for “Slam” failed a check: activity attack: no damage\./);
    expect(summaryGroup(body, 'general')).not.toMatch(/didn't make it|Foundry details/);
  });

  it('without a PDF says what was not checked, and offers save again', async () => {
    const page = new BuildPage(
      fakeIo({
        stage: 'done',
        build: { landedAt: 't', appliedAt: 't', savedAt: 't' },
        brew: {
          monster: [
            { name: 'Whole', str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
            { name: 'No Wis', str: 10, dex: 10, con: 10, int: 10, cha: 10 },
            { name: 'Bare' },
            { name: 'Copy', _copy: { name: 'Whole', source: 'X' } },
          ],
        },
      }),
    );
    await page.open(SOURCE.file);
    const body = html(page);
    const general = summaryGroup(body, 'general');
    expect(general).toContain('2 creatures may be missing ability scores');
    expect(general).toContain("tables weren't checked against the page");
    expect(hasAction(body, 'save-again')).toBe(true);
    expect(hasAction(body, 'send-to-foundry')).toBe(true);
    expect(body).toContain('Conversion summary');
    expect(body).toContain('C:\\Data\\content\\foundry\\Tester; Ember Rods.json');
  });
});

/** A whole creature: nothing for the record checks to say. */
const HULK = { name: 'Mire Hulk', type: 'plant', speed: { walk: 20 }, cr: '5', str: 18, dex: 8, con: 16, int: 5, wis: 10, cha: 5 };

describe('make changes', () => {
  const doneIo = (): BuildIo =>
    fakeIo({
      stage: 'done',
      build: { landedAt: 't', appliedAt: 't', savedAt: 't' },
      brew: {
        _meta: { sources: [] },
        book: [{ name: 'Ember Rods', id: 'ER' }],
        item: [{ name: 'Ember Rod' }, { name: 'Cinder Staff' }],
        monster: [HULK],
      },
    });
  const done = (): BuildPage => new BuildPage(doneIo());
  const emberRod = (page: BuildPage) => page.pickable.find((g) => g.prop === 'item')!.records[0];
  /** A finished run on the desktop with Claude picked (or none); `askAgent` is what Claude answers. */
  const withAgent = (askAgent: BuildIo['askAgent'], picked = true): BuildPage => {
    const agent = async () => (picked ? { id: 'claude-acp' as const } : null);
    const page = new BuildPage({ ...doneIo(), agent, askAgent, guide: async () => '' } as BuildIo);
    page.desktop = true;
    return page;
  };

  it('lists the records to pick, with the change box always at the top', async () => {
    const page = done();
    await page.open(SOURCE.file);
    const body = html(page);
    expect(page.pickable.map((g) => [g.prop, g.records.map((r) => r.name)])).toEqual([
      ['book', ['Ember Rods']],
      ['item', ['Ember Rod', 'Cinder Staff']],
      ['monster', ['Mire Hulk']],
    ]);
    // Nothing has notes (the run had no PDF, which General says), so every record shows, under its type's name.
    expect(shownGroups(body)).toEqual(['general', 'book', 'item', 'monster']);
    expect(body).toMatch(/<legend[^>]*>\s*Items\s*<span[^>]*>2 in the file<\/span>/);
    expect(body).toContain('1 thing to check');
    expect(actionTags(body, 'pick-record')).toHaveLength(4);
    // Each record's name previews it, so the creator sees what the run made before asking for a change; the book
    // would draw all of itself, so its name stays plain, and the whole book opens above the types instead, beside
    // the choice of every record or only those with notes.
    expect(actionTags(body, 'peek-record')).toHaveLength(3);
    expect(body).toMatch(/data-action="show-book"[\s\S]*data-action="show-all-records"[\s\S]*data-action="show-only-issues"/);
    expect(body).toMatch(/data-action="show-all-records"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-action="show-all-records"/);
    // The agent makes the change: there is no prompt to copy and no reply to paste.
    for (const action of ['apply-change', 'copy-prompt', 'send-claude']) expect(hasAction(body, action)).toBe(false);
    // The change box is always there, at the top: with nothing picked it is a pass over the whole file.
    for (const action of ['change-note', 'make-change']) expect(hasAction(body, action)).toBe(true);
    expect(body).toContain('What to change in the whole file');
    expect(body.indexOf('data-action="change-note"')).toBeLessThan(body.indexOf('data-group="general"'));
  });

  it('a change asked for while another step runs waits in the queue, and says for what', async () => {
    const askAgent = vi.fn();
    const page = withAgent(askAgent);
    await page.open(SOURCE.file);
    page.busy = 'check';
    void page.queueChange([{ record: emberRod(page), note: 'make it very rare' }], '');
    const body = html(page, true);
    expect(body).toMatch(/data-slot="changes-waiting"[^>]*>\s*These start once this is done: Checking replies/);
    expect(body).toMatch(/data-slot="queued-change"[\s\S]*Ember Rod \(make it very rare\)/);
    expect(hasAction(body, 'unqueue-change')).toBe(true);
    expect(askAgent).not.toHaveBeenCalled();
  });

  it('notes sit on their records, follow the file, and go to the agent with the change', async () => {
    const differ = 'ability scores differ: markdown [18, 8, 16, 5, 10, 5], PDF page [19, 8, 16, 5, 10, 5]';
    const disk = {
      stage: 'done' as const,
      build: {
        landedAt: 't',
        appliedAt: 't',
        savedAt: 't',
        recordNotes: [
          { prop: 'monster' as const, name: 'Mire Hulk', text: differ, tone: 'issue' as const },
          { prop: 'spell' as const, name: 'Ember Bolt', text: "the converter couldn't read it", tone: 'info' as const, page: 3 },
          { prop: 'spell' as const, name: 'Lost Bolt', text: "the converter couldn't read it", tone: 'info' as const, page: 9 },
        ],
        converterNotes: ['The book has no table of contents.'],
      },
      brew: {
        _meta: { sources: [] },
        // No ability scores: a check, read off the record as it is.
        monster: [{ ...HULK, str: undefined, dex: undefined, con: undefined, int: undefined, wis: undefined, cha: undefined }],
        spell: [{ name: 'Ember Bolt' }],
        item: [{ name: 'Ember Rod' }],
      } as Record<string, unknown>,
    };
    const base = fakeIo(disk);
    const askAgent = vi.fn(async (_prompt: string) => ({ text: '```json\n{"monster": []}\n```', stopReason: 'end_turn' }));
    const io = { ...base, agent: async () => ({ id: 'claude-acp' as const }), askAgent, guide: async () => '' } as BuildIo;
    const page = new BuildPage(io);
    page.desktop = true;
    await page.open(SOURCE.file);

    const hulk = page.notesOf('monster', 'Mire Hulk')!.map((n) => n.text);
    expect(hulk).toEqual(['no ability scores', differ]);
    expect(page.notesOf('spell', 'Ember Bolt')).toEqual([
      { text: "written by your agent, because the converter couldn't read it", tone: 'info', from: 'converter' },
    ]);
    // A note about no one record goes under the type it names.
    expect(page.looseNotes).toEqual([
      {
        about: 'Page 9, under “Lost Bolt”',
        text: "There is a spell here that the converter couldn't read. Check that the file has it, under its real name.",
        prop: 'spell',
        tone: 'issue',
      },
      { text: 'The book has no table of contents.', prop: 'book' },
    ]);
    // Only the creature needs a look; the list starts with what has notes, so the item without any is left out.
    expect(page.needLook).toBe(1);
    const body = html(page, true);
    expect(body).toContain('data-slot="records-need-look"');
    expect(shownGroups(body)).toEqual(['general', 'book', 'monster', 'spell']);
    expect(summaryGroup(body, 'spell')).toContain('Page 9, under “Lost Bolt”');
    expect(summaryGroup(body, 'book')).toContain('The book has no table of contents.');
    expect(actionTags(body, 'pick-record')).toHaveLength(1);
    expect(body).toMatch(/data-slot="record-note"[^>]*><span[^>]*>No ability scores\./);

    // The creature's notes go with the change.
    run.applyChange.mockImplementationOnce(async () => {
      // The agent fixed the scores, and the run notes what was changed.
      disk.brew.monster = [HULK];
      const state = await base.state(SOURCE.file);
      await base.savePlan(SOURCE.file, [], { ...state, build: { ...state.build!, changed: ['monster:Mire Hulk'] } });
      return outcome({ changed: ['monster:Mire Hulk'], replaced: ['monster:Mire Hulk'], added: [] });
    });
    await page.queueChange([{ record: page.pickable.find((g) => g.prop === 'monster')!.records[0], note: 'take the scores from the page' }], '');
    expect(askAgent.mock.calls[0][0]).toMatch(
      /WHAT TO CHANGE IN EACH RECORD\r?\n- monster "Mire Hulk": take the scores from the page\r?\n {2}Known problems[^:]*: no ability scores; ability scores differ/,
    );

    // The check is gone with the fix; the converter's note stays, marked as changed since.
    expect(page.notesOf('monster', 'Mire Hulk')).toEqual([{ text: differ, tone: 'issue', from: 'converter', changed: true }]);
    expect(page.needLook).toBe(0);
    // Fixed, the creature keeps its row, so another change can be asked for on it.
    const after = html(page, true);
    expect(summaryGroup(after, 'monster')).toContain('You changed this record since. Before that: Ability scores differ');
    expect(actionTags(after, 'pick-record')).toHaveLength(1);
  });

  it("shows the agent's reason when it changed nothing, and not as an error", async () => {
    const said = 'The hulk already has no challenge rating, which suits a minion.';
    const page = withAgent(vi.fn(async () => ({ text: `${said}\n\n\`\`\`json\n{}\n\`\`\``, stopReason: 'end_turn' })));
    await page.open(SOURCE.file);
    run.applyChange.mockRejectedValueOnce(new NothingChangedError(said));
    await page.queueChange([{ record: emberRod(page), note: 'no CR, a minion' }], '');
    expect(page.changeError).toBe('');
    expect(page.asked).toEqual([{ change: expect.objectContaining({ kind: 'records' }), said }]);
    const body = html(page, true);
    expect(body).toContain(said);
    expect(body).not.toContain('Wrap entries');
  });

  it('keeps what was asked, whole, with its answer, and offers the whole file when records were picked', async () => {
    const long = 'Fix all the runes, spells and items: take the page labels off their names.\nSPELL Corpselight is "Corpselight".';
    const page = withAgent(vi.fn(async () => ({ text: 'x', stopReason: 'end_turn' })));
    await page.open(SOURCE.file);

    run.applyChange.mockResolvedValueOnce(outcome({ said: 'The other records were not included.' }));
    await page.queueChange([{ record: emberRod(page), note: '' }], long);
    let body = html(page, true);
    expect(body).toContain('What you asked for (Ember Rod only):');
    expect(body).toContain(long);
    expect(body).toContain('The other records were not included.');
    expect(body.match(/data-slot="last-change"/g)).toHaveLength(1);
    expect(hasAction(body, 'ask-again')).toBe(true);
    expect(hasAction(body, 'ask-whole-file')).toBe(true);

    // One that failed keeps it too; one for the whole file has nothing wider to offer.
    run.applyChange.mockRejectedValueOnce(new Error("The code block isn't valid JSON"));
    await page.queueChange([], long);
    body = html(page, true);
    expect(body).toContain('What you asked for (the whole file):');
    expect(body).toContain(long);
    expect(body.match(/isn't valid JSON/g)).toHaveLength(1);
    expect(hasAction(body, 'ask-whole-file')).toBe(false);
  });

  it('removes the old copies, or the picked records, with no agent, and says what went', async () => {
    const text = ['A faint radiance lights the corpse of a creature you can see.'];
    const page = new BuildPage(
      fakeIo({ stage: 'done', build: { landedAt: 't', appliedAt: 't', savedAt: 't' }, brew: { spell: [{ name: 'SPELL GlowGlow', entries: text }, { name: 'Glow', entries: text }] } }),
    );
    await page.open(SOURCE.file);
    let body = html(page);
    expect(body).toMatch(/Remove “SPELL GlowGlow”.*Keep “Glow”/);
    expect(hasAction(body, 'remove-old-copies')).toBe(true);
    run.applyRemoval.mockResolvedValueOnce(outcome({ replaced: [], added: [], warnings: [], removed: [{ prop: 'spell', name: 'SPELL GlowGlow', to: 'Glow' }] }));
    await page.removeRecords(page.oldCopies);
    expect(run.applyRemoval).toHaveBeenCalledWith(SOURCE.file, [expect.objectContaining({ prop: 'spell', index: 0, name: 'SPELL GlowGlow', to: 'Glow' })], expect.anything());
    body = html(page);
    expect(body).toContain('Removed 1 record');
    expect(body).toMatch(/Removed “SPELL GlowGlow”.*Kept “Glow”/);
  });

  it("can't ask again for the same records once one is renamed", async () => {
    const page = withAgent(vi.fn(async () => ({ text: 'x', stopReason: 'end_turn' })));
    await page.open(SOURCE.file);
    const change = (name: string) => ({ id: 1, kind: 'records' as const, records: [{ prop: 'item', name: 'Ember Rod', note: 'a' }, { prop: 'item', name, note: '' }], note: '' });
    expect(page.recordsOf(change('Cinder Staff'))?.map((r) => [r.record.name, r.note])).toEqual([['Ember Rod', 'a'], ['Cinder Staff', '']]);
    expect(page.recordsOf(change('Old Name'))).toBeNull();
  });

  it("a note the creator says is fine is kept as fine, leaves the count and the list, and can be taken back", async () => {
    const page = new BuildPage(
      fakeIo({
        stage: 'done',
        build: { landedAt: 't', appliedAt: 't', savedAt: 't', pdf: { name: 'a.pdf', hash: 'h' } },
        brew: { monster: [{ name: 'Minion', type: 'plant', speed: 30, str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }] },
      }),
    );
    await page.open(SOURCE.file);
    expect(page.needLook).toBe(1);
    expect(hasAction(html(page), 'settle-note')).toBe(true);
    const key = noteKey('monster', 'Minion', 'no challenge rating, which is normal for a minion or a summoned creature');
    await page.settleNote(key, true);
    expect(page.build?.settledNotes).toEqual([key]);
    expect(page.needLook).toBe(0);
    // Nothing else has a note, so every record shows, this one with the way back.
    expect(summaryGroup(html(page), 'monster')).toContain('Marked as fine: No challenge rating');
    await page.settleNote(key, false);
    expect(page.build?.settledNotes).toEqual([]);
    expect(page.needLook).toBe(1);
  });

  it('a change while another step runs is refused', async () => {
    const page = done();
    await page.open(SOURCE.file);
    page.busy = 'check';
    expect(await page.applyChange('{}')).toBe(false);
    expect(run.applyChange).not.toHaveBeenCalled();
    expect(page.banner?.text).toMatch(/still running/i);
  });

  const outcome = (over: Partial<ChangeOutcome> = {}): ChangeOutcome => ({
    changed: ['item:Ember Rod', 'item:Ember Wand'],
    replaced: ['item:Ember Rod'],
    added: ['item:Ember Wand'],
    warnings: ['item "Ember Wand" uses source "Other", which this file\'s _meta doesn\'t declare.'],
    backup: 'C:\\Data\\backups\\change-1.json',
    ...over,
  });

  it('the agent gets each picked record with its own change, the change for all, and its answer is applied', async () => {
    const reply = '```json\n{"item": [{"name": "Ember Rod", "rarity": "very rare"}]}\n```';
    const askAgent = vi.fn(async (_prompt: string) => ({ text: reply, stopReason: 'end_turn' }));
    const page = withAgent(askAgent);
    await page.open(SOURCE.file);
    run.applyChange.mockResolvedValueOnce(outcome());
    const staff = page.pickable.find((g) => g.prop === 'item')!.records[1];
    await page.queueChange(
      [
        { record: emberRod(page), note: 'make it very rare' },
        { record: staff, note: '' },
      ],
      'add a charge to each',
    );
    expect(page.changeError).toBe('');
    const prompt = askAgent.mock.calls[0][0];
    expect(prompt).toMatch(/WHAT TO CHANGE IN EACH RECORD\n- item "Ember Rod": make it very rare\n\n/);
    expect(prompt).toMatch(/WHAT TO CHANGE IN ALL OF THEM\nadd a charge to each\n/);
    // The staff has no change of its own, but it is in the records the change for all applies to.
    expect(prompt).toContain('"Cinder Staff"');
    expect(prompt).not.toMatch(/- item "Cinder Staff"/);
    expect(prompt).not.toContain('Mire Hulk');
    // Only a record's own change goes on to its Foundry request.
    expect(run.applyChange).toHaveBeenCalledWith(SOURCE.file, reply, expect.anything(), [
      { prop: 'item', name: 'Ember Rod', note: 'make it very rare' },
    ]);
    expect(page.banner?.text).toContain('Replaced 1 record');
  });

  it('a general pass with nothing picked sends every record but the book text', async () => {
    const askAgent = vi.fn(async (_prompt: string) => ({ text: '```json\n{"item": []}\n```', stopReason: 'end_turn' }));
    const page = withAgent(askAgent);
    await page.open(SOURCE.file);
    run.applyChange.mockResolvedValueOnce(outcome());
    await page.queueChange([], 'tidy every name');
    const prompt = askAgent.mock.calls[0][0];
    expect(prompt).toContain('"Ember Rod"');
    expect(prompt).toContain('"Mire Hulk"');
    expect(prompt).toMatch(/WHAT TO CHANGE IN ALL OF THEM\ntidy every name\n/);
    expect(prompt).not.toMatch(/"book":/);
    expect(run.applyChange).toHaveBeenCalled();
  });

  describe('a passage marked in the book', () => {
    const section = (name: string, text: string) => ({ type: 'entries', name, entries: [text] });
    const bookBrew = {
      _meta: { sources: [] },
      book: [{ name: 'Ember Rods', id: 'ER' }],
      bookData: [{ id: 'ER', source: 'EmberRods', data: [{ type: 'section', name: 'Ember Rods', entries: [section('Spells', 'cure wounds, bless'), section('Lore', 'The rods were forged deep below.')] }] }],
      item: [{ name: 'Ember Rod' }],
    };
    const bookPage = (askAgent: BuildIo['askAgent']): BuildPage => {
      const io = fakeIo({ stage: 'done', build: { landedAt: 't', appliedAt: 't', savedAt: 't' }, brew: bookBrew });
      const page = new BuildPage({ ...io, agent: async () => ({ id: 'claude-acp' as const }), askAgent, guide: async () => '' } as BuildIo);
      page.desktop = true;
      return page;
    };
    const spells = { anchor: { headings: ['Ember Rods', 'Spells'], quote: 'cure wounds, bless' }, heading: 'Ember Rods › Spells', note: 'make it a list' };

    it('sends only its section and applies the answer there', async () => {
      const reply = '```json\n{"type": "entries", "name": "Spells", "entries": []}\n```';
      const askAgent = vi.fn(async (_prompt: string) => ({ text: reply, stopReason: 'end_turn' }));
      const page = bookPage(askAgent);
      await page.open(SOURCE.file);
      run.applyPassageChange.mockResolvedValueOnce(outcome({ changed: ['bookData:Spells'], replaced: ['bookData:Spells'], added: [] }));
      await page.queueChange([], '', [spells]);
      const prompt = askAgent.mock.calls[0][0];
      expect(prompt).toContain('cure wounds, bless');
      expect(prompt).toContain('make it a list');
      expect(prompt).not.toContain('forged deep below');
      expect(prompt).not.toContain('"Ember Rod"');
      expect(run.applyPassageChange).toHaveBeenCalledWith(SOURCE.file, reply, ['bookData', 0, 'data', 0, 'entries', 0], expect.anything(), []);
      expect(page.changeError).toBe('');
    });

    it('fails without writing when the passage is gone by the time it runs', async () => {
      const askAgent = vi.fn();
      const page = bookPage(askAgent);
      await page.open(SOURCE.file);
      await page.queueChange([], '', [{ ...spells, anchor: { headings: ['Spells'], quote: 'a dragon sleeps here' } }]);
      expect(page.changeError).toMatch(/The passage is no longer in the file/);
      expect(askAgent).not.toHaveBeenCalled();
      expect(run.applyPassageChange).not.toHaveBeenCalled();
    });
  });

  it("changes nothing when the agent stops early or fails, and says why", async () => {
    const cut = withAgent(async () => ({ text: '```json\n{"item": [', stopReason: 'max_tokens' }));
    await cut.open(SOURCE.file);
    await cut.queueChange([{ record: emberRod(cut), note: 'more' }], '');
    expect(cut.changeError).toMatch(/^Ember Rod \(more\): Claude stopped before it finished \(max_tokens\)\. Nothing was changed/);

    const down = withAgent(async () => {
      throw new Error('not signed in');
    });
    await down.open(SOURCE.file);
    await down.queueChange([{ record: emberRod(down), note: 'more' }], '');
    expect(down.changeError).toMatch(/^Ember Rod \(more\): Claude couldn't answer: not signed in/);
    expect(run.applyChange).not.toHaveBeenCalled();
    expect(down.busy).toBe('');
  });

  it('without an agent nothing is asked', async () => {
    const askAgent = vi.fn();
    const page = withAgent(askAgent, false);
    await page.open(SOURCE.file);
    expect(page.canChange).toBe(false);
    await page.queueChange([{ record: emberRod(page), note: 'more' }], '');
    expect(askAgent).not.toHaveBeenCalled();
  });

  it('queued changes are made in turn, one failing does not stop the next, then the agent answers Foundry', async () => {
    const reply = '```json\n{"item": []}\n```';
    const askAgent = vi.fn(async (prompt: string) =>
      prompt.includes('first')
        ? { text: '', stopReason: 'refusal' }
        : { text: reply, stopReason: 'end_turn' },
    );
    const page = withAgent(askAgent);
    await page.open(SOURCE.file);
    run.applyChange.mockResolvedValueOnce(outcome()).mockResolvedValueOnce(outcome());
    const first = page.queueChange([{ record: emberRod(page), note: 'first' }], '');
    const second = page.queueChange([{ record: emberRod(page), note: 'second' }], '');
    const third = page.queueChange([{ record: emberRod(page), note: 'third' }], '');
    await Promise.all([first, second, third]);
    expect(askAgent.mock.calls.map(([p]) => /first|second|third/.exec(p)?.[0])).toEqual(['first', 'second', 'third']);
    expect(run.applyChange).toHaveBeenCalledTimes(2);
    expect(page.changeError).toMatch(/^Ember Rod \(first\): Claude stopped before it finished \(refusal\)/);
    expect(page.changeQueue).toEqual([]);
    // Making changes is the go-ahead for the Foundry requests they bring.
    expect((await page.io.state(SOURCE.file)).build?.agentRun).toBe('on');
  });

  it('a change asked for while the agent answers goes before the requests not yet started', async () => {
    agentApi();
    let page!: BuildPage;
    let queued = false;
    const asked: string[] = [];
    const askAgent = vi.fn(async (prompt: string) => {
      asked.push(prompt.includes('You are changing records') ? 'change' : 'request');
      if (!queued) {
        queued = true;
        void page.queueChange([{ record: emberRod(page), note: 'make it very rare' }], '');
      }
      return prompt.includes('You are changing records') ? { text: '```json\n{"item": []}\n```', stopReason: 'end_turn' } : answer;
    });
    const io = {
      ...fakeIo({
        stage: 'sort',
        build: { landedAt: 't' },
        calls: ['sort-1', 'sort-2', 'sort-3', 'sort-4'].map((id) => sent(id, 'build-sort', SECTIONS)),
        brew: { item: [{ name: 'Ember Rod' }] },
      }),
      agent: async () => ({ id: 'claude-acp' as const }),
      askAgent,
      guide: async () => '',
    };
    page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.open(SOURCE.file);
    run.applyChange.mockResolvedValueOnce(outcome());
    await page.resumeAgent();
    await vi.waitFor(() => expect(asked).toContain('change'));
    // The three asked at once finish, the change goes next, and the agent carries on after it.
    expect(asked.slice(0, 4)).toEqual(['request', 'request', 'request', 'change']);
    await vi.waitFor(() => expect(asked.length).toBeGreaterThan(4));
    expect((await io.state(SOURCE.file)).build?.agentRun).toBe('on');
  });

  it('says what was replaced and added, the warnings and where the old file is kept', async () => {
    const page = done();
    await page.open(SOURCE.file);
    run.applyChange.mockResolvedValueOnce(outcome());
    expect(await page.applyChange('reply')).toBe(true);
    const text = page.banner?.text ?? '';
    expect(text).toContain('Replaced 1 record: item:Ember Rod');
    expect(text).toContain('Added 1 record: item:Ember Wand');
    expect(text).toContain('change-1.json');
    expect(page.busy).toBe('');
    const body = html(page);
    expect(body).toContain('Replaced 1 record');
    expect(body).toContain('Added 1 record');
    expect(body).toContain("uses source");
  });

  it('claims the Foundry pass restarted only when the run is back at that stage', async () => {
    const saved = done();
    await saved.open(SOURCE.file);
    run.applyChange.mockResolvedValueOnce(outcome());
    await saved.applyChange('reply');
    expect(saved.banner?.text).not.toMatch(/asked again/);

    const waiting = new BuildPage(fakeIo({ stage: 'foundry', build: { landedAt: 't' }, brew: { item: [{ name: 'Ember Rod' }] } }));
    await waiting.open(SOURCE.file);
    run.applyChange.mockResolvedValueOnce(outcome());
    await waiting.applyChange('reply');
    expect(waiting.banner?.text).toMatch(/asked again/);
  });

  it('keeps the last change in view in the run section once the run is back at the Foundry stage', async () => {
    const page = new BuildPage(fakeIo({ stage: 'foundry', build: { landedAt: 't' }, brew: { item: [{ name: 'Ember Rod' }] } }));
    await page.open(SOURCE.file);
    expect(html(page)).not.toContain('Last change');
    run.applyChange.mockResolvedValueOnce(outcome());
    await page.applyChange('reply');
    const body = html(page);
    expect(body).toContain('Last change');
    expect(body).toContain('item:Ember Wand');
    expect(body).toContain('change-1.json');
  });

  it('a failed reply shows its reason and clears the last change; a stalled one still shows what was done', async () => {
    const page = done();
    await page.open(SOURCE.file);
    run.applyChange.mockResolvedValueOnce(outcome());
    await page.applyChange('reply');
    expect(page.lastChange).not.toBeNull();

    run.applyChange.mockRejectedValueOnce(new Error('The reply changes no records.'));
    expect(await page.applyChange('reply')).toBe(false);
    expect(page.changeError).toBe('The reply changes no records.');
    expect(page.lastChange).toBeNull();
    expect(html(page)).toContain('The reply changes no records.');

    // The file was written, then the Foundry pass could not restart: the page reads the run again.
    const reads = vi.spyOn(page.io, 'files');
    run.applyChange.mockRejectedValueOnce(new ChangeStalledError('The file was changed (the old one is kept at B), but it stopped.', outcome()));
    expect(await page.applyChange('reply')).toBe(false);
    expect(reads).toHaveBeenCalled();
    expect(page.changeError).toMatch(/file was changed/);
    expect(page.banner?.tone).toBe('error');
    expect(page.banner?.text).toMatch(/file was changed/);
    expect(page.lastChange?.replaced).toEqual(['item:Ember Rod']);
  });
});

describe('headings are cosmetic', () => {
  it('still shows the failures and waiting requests when the kept input can not be read', async () => {
    const page = new BuildPage(
      fakeIo({
        stage: 'convert',
        noSource: true,
        calls: [sent('conv-1', 'build-convert', [SECTIONS[1]])],
        build: { failed: [{ section: SECTIONS[2], reason: 'no records in the reply' }] },
      }),
    );
    await page.open(SOURCE.file);
    const body = html(page);
    expect(page.loadError).toBe('');
    expect(body).toContain('no records in the reply');
    expect(body.match(/data-action="drop-reply"/g)).toHaveLength(1);
    // Without headings a section shows by its id.
    expect(body).toContain(SECTIONS[2]);
  });
});

describe('call size', () => {
  it('a typed custom size is used by Start without pressing Set', async () => {
    const page = new BuildPage(fakeIo());
    page.input = MARKDOWN;
    page.guess();
    page.chooseSize('custom');
    page.setCustomText('64000');
    run.startBuild.mockResolvedValueOnce({ file: page.file, stage: 'sort' });
    await page.start();
    expect(run.startBuild).toHaveBeenCalledTimes(1);
    expect(run.startBuild.mock.calls[0][0]).toMatchObject({ callTokens: 64000 });
  });

  it('an invalid custom size says so and blocks Start', async () => {
    const page = new BuildPage(fakeIo());
    page.input = MARKDOWN;
    page.guess();
    page.confirmDetails();
    page.chooseSize('custom');
    for (const bad of ['999', 'abc', '']) {
      page.setCustomText(bad);
      const body = html(page);
      expect(body).toContain('at least 1000');
      expect(isDisabled(actionTag(body, 'start-build'))).toBe(true);
    }
    page.setCustomText('5000');
    expect(isDisabled(actionTag(html(page), 'start-build'))).toBe(false);
  });
});

describe('one operation at a time', () => {
  it('a second check while one runs does not start, and says so', async () => {
    let release!: () => void;
    run.checkBuild.mockImplementation(() => new Promise((r) => (release = () => r({ checked: 0, failed: 0, stage: 'sort', did: [] }))));
    const page = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }));
    await page.open(SOURCE.file);
    const first = page.check();
    const second = page.check();
    await second;
    expect(run.checkBuild).toHaveBeenCalledTimes(1);
    expect(page.banner?.text).toMatch(/still running|in progress/i);
    release();
    await first;
    expect(page.busy).toBe('');
  });

  it('a paste is saved and checked inside one operation', async () => {
    run.checkBuild.mockResolvedValue({ checked: 1, failed: 0, stage: 'sort', did: [] });
    const page = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }));
    await page.open(SOURCE.file);
    page.busy = 'check';
    await page.savePaste('sort-1', '{}');
    expect(run.checkBuild).not.toHaveBeenCalled();
    expect(page.banner?.text).toMatch(/still running|in progress/i);
  });
});

describe('start on a name that exists', () => {
  it('shows the error as a banner', async () => {
    const page = new BuildPage(fakeIo({ existing: [SOURCE.file] }));
    page.input = MARKDOWN;
    page.guess();
    page.setField('author', 'Tester');
    await page.start();
    expect(page.busy).toBe('');
    expect(html(page)).toContain('already exists');
    expect(page.banner?.tone).toBe('error');
  });
});

describe('a coding agent changes a file', () => {
  it('another brew\'s step does not take over a fresh page', async () => {
    const page = new BuildPage(fakeIo());
    await page.agentChanged('Other; Brew.json', 'check');
    expect(page.file).toBe('');
    await page.agentChanged('Other; Brew.json', 'plan');
    expect(page.file).toBe('');
  });

  it('a build the agent starts is adopted by a fresh page', async () => {
    const page = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }));
    await page.agentChanged(SOURCE.file, 'build');
    expect(page.file).toBe(SOURCE.file);
    expect(page.stage).toBe('sort');
  });

  it('a page with a run open follows only its own file', async () => {
    const page = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }));
    await page.open(SOURCE.file);
    await page.agentChanged('Other; Brew.json', 'build');
    expect(page.file).toBe(SOURCE.file);
  });
});

describe('finding a run again', () => {
  const RUNS: BuildListing[] = [
    { file: 'A; Alpha.json', stage: 'foundry', full: 'Alpha' },
    { file: 'A; Zeta.json', stage: 'convert', full: 'Zeta' },
    { file: 'A; Done Book.json', stage: 'done', full: 'Done Book' },
  ];

  it('an empty page lists the runs, unfinished first with their stage, each a link to it', async () => {
    const page = new BuildPage(fakeIo({ runs: RUNS }));
    await page.load();
    const body = html(page);
    const links = actionTags(body, 'open-run');
    expect(links).toHaveLength(3);
    expect(links[0]).toContain('href="/build?file=A%3B%20Alpha.json"');
    expect(links[2]).toContain('href="/build?file=A%3B%20Done%20Book.json"');
    expect(body.indexOf('Zeta')).toBeLessThan(body.indexOf('Done Book'));
    expect(body).toContain('Foundry');
    expect(body).toContain('Converting');
  });

  it('a page with a run open does not list the others', async () => {
    const page = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)], runs: RUNS }));
    await page.open(SOURCE.file);
    expect(hasAction(html(page), 'open-run')).toBe(false);
  });

  it('a started run puts its file in the address', async () => {
    const page = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }));
    page.input = MARKDOWN;
    page.guess();
    page.setField('author', 'Tester');
    expect(page.address).toBe('');
    run.startBuild.mockResolvedValueOnce({ file: SOURCE.file, stage: 'sort' });
    await page.start();
    expect(page.address).toBe(SOURCE.file);
  });

  it('a page shows only the run its address names; another address gets a fresh page', async () => {
    const a = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }));
    await a.open(SOURCE.file);
    expect(a.shows(SOURCE.file)).toBe(true);
    expect(a.shows('Other; Run.json')).toBe(false);
    expect(a.shows('')).toBe(false);

    // A fresh page whose guessed name matches a run's still opens that run from its link.
    const fresh = new BuildPage(fakeIo());
    fresh.input = MARKDOWN;
    fresh.guess();
    fresh.setField('author', 'Tester');
    expect(fresh.shows('')).toBe(true);
    expect(fresh.shows(SOURCE.file)).toBe(false);
  });
});

describe('starting from a homebrew file', () => {
  const BREW = {
    _meta: { edition: 'one', sources: [{ json: 'EmberRods', abbreviation: 'ER', full: 'Ember Rods', authors: ['Tester'] }] },
    item: [{ name: 'Ember Rod', source: 'EmberRods', entries: ['A rod.'] }],
  };
  /** Two files in the folder, one with a run already. */
  const folder = (over: Partial<BuildIo> = {}): BuildIo => ({
    ...fakeIo({ existing: [SOURCE.file, 'Tester; Busy.json'], runs: [{ file: 'Tester; Busy.json', stage: 'foundry' }], brew: BREW }),
    ...over,
  });
  beforeEach(() => {
    run.startFromFile.mockClear();
  });

  it('offers the files that have no run, and one picked is ready to start: nothing to paste or name', async () => {
    const page = new BuildPage(folder());
    await page.load();
    expect(page.startable).toEqual([SOURCE.file]);
    await page.pickFile(SOURCE.file);
    expect(page.source).toMatchObject({ full: 'Ember Rods', author: 'Tester', rules: '2024', file: SOURCE.file });
    // The name is taken, by this very file.
    expect(page.problems).toEqual([]);
    expect(page.step).toBe(2);
    const body = html(page);
    expect(isDisabled(actionTag(body, 'start-build'))).toBe(false);
    expect(hasAction(body, 'edit-details')).toBe(false);
    expect(run.startFromFile).not.toHaveBeenCalled();
  });

  it('starts the run on that file, telling it whether an agent is there to read', async () => {
    run.startFromFile.mockResolvedValue({ file: SOURCE.file, stage: 'foundry' });
    for (const agent of [null, { id: 'claude-acp' as const }]) {
      const page = new BuildPage(folder({ agent: async () => agent, askAgent: vi.fn() } as Partial<BuildIo>));
      page.desktop = true;
      await page.load();
      await page.pickFile(SOURCE.file);
      await page.start();
      expect(run.startFromFile).toHaveBeenLastCalledWith(SOURCE.file, expect.objectContaining({ agent: !!agent }), expect.anything());
    }
    expect(run.startBuild).not.toHaveBeenCalled();
  });

  it('goes back to the empty form, and a text opened instead takes over', async () => {
    const page = new BuildPage(folder());
    await page.load();
    await page.pickFile(SOURCE.file);
    page.unpickFile();
    expect([page.picked, page.file, page.source, page.step]).toEqual(['', '', null, 0]);
    await page.pickFile(SOURCE.file);
    page.loadText(MARKDOWN);
    expect([page.picked, page.detailsConfirmed]).toEqual(['', false]);
  });

  it("an address naming a file with no run picks it, and says why one can't be read", async () => {
    const page = new BuildPage(folder());
    await page.open(SOURCE.file);
    expect(page.picked).toBe(SOURCE.file);
    const broken = new BuildPage(folder({ read: async () => Promise.reject(new Error('Unexpected token')) }));
    await broken.open(SOURCE.file);
    expect([broken.picked, broken.banner?.text]).toEqual(['', 'Unexpected token']);
  });

  it('a run from a file shows its two stages, and nothing about a text it never had', async () => {
    const io = folder(fakeIo({ existing: [SOURCE.file], stage: 'foundry', build: { fromFile: true, landedAt: '2026-12-20T00:00:00Z', recordNotes: [] }, brew: BREW, noSource: true }));
    const page = new BuildPage(io);
    await page.open(SOURCE.file);
    expect(page.strip.map((s) => s.key)).toEqual(['foundry', 'save']);
    expect(page.missingScores).toBeNull();
    expect(html(page)).not.toContain('No PDF was given');
  });

  it('a last save that failed shows what was done before it, and can be tried again', async () => {
    const io = folder(fakeIo({ existing: [SOURCE.file], stage: 'foundry', build: { fromFile: true, landedAt: 't', recordNotes: [] }, brew: BREW }));
    const move = async (to: Partial<BuildState>) => {
      const state = await io.state(SOURCE.file);
      await io.savePlan(SOURCE.file, [], { ...state, build: { ...state.build!, ...to } });
    };
    run.checkBuild.mockReset().mockImplementationOnce(async () => {
      await move({ stage: 'save' });
      throw new Error('The disk is full.');
    });
    const page = new BuildPage(io);
    await page.open(SOURCE.file);
    expect(html(page)).not.toContain('data-action="finish-save"');
    await page.check();
    expect([page.stage, page.banner?.text]).toEqual(['save', 'The disk is full.']);
    expect(html(page)).toContain('data-action="finish-save"');
    // The header offers the same, not a check of replies there aren't.
    expect(html(page)).toMatch(/data-action="step-action"[^>]*>\s*Save the Foundry version/);

    run.checkBuild.mockImplementationOnce(async () => {
      await move({ stage: 'done', savedAt: 't' });
      return { checked: 0, failed: 0, stage: 'done', did: ['save: saved the Foundry version'] };
    });
    await page.finishSave();
    expect([page.sendReady, page.banner?.tone]).toEqual([true, 'ok']);
    expect(html(page)).not.toContain('data-action="finish-save"');
  });

  it("says how many fixes the file could take, as the run doesn't write them", async () => {
    const io = folder(fakeIo({ existing: [SOURCE.file], stage: 'done', build: { fromFile: true, landedAt: 't', savedAt: 't', recordNotes: [] }, brew: BREW }));
    const files = io.files;
    io.files = async (f) => {
      const out = await files(f);
      const native = [{ field: 'x', value: 1 }];
      const key = { prop: 'item', name: 'A', source: 'X' };
      return { ...out, overlay: { ...out.overlay, records: { a: { key, native }, b: { key, native: [{ ...native[0], written: true }] } } } } as unknown as IntakeFiles;
    };
    const page = new BuildPage(io);
    await page.open(SOURCE.file);
    expect(page.fixesWaiting).toBe(1);
    expect(html(page)).toContain('data-slot="fixes-waiting"');
  });
});

describe('the header', () => {
  /** The step's action as the header shows it: its tag and the label after it. */
  const headerAction = (page: BuildPage, desktop = false): string =>
    /<(?:a|button)\b[^>]*data-action="step-action"[^>]*>[^<]*/.exec(html(page, desktop))?.[0] ?? '';

  it('offers what the step in hand needs, and no discard before there is a build', () => {
    const page = new BuildPage(fakeIo());
    expect(headerAction(page)).toContain('Open a .md file');
    expect(hasAction(html(page), 'discard-build')).toBe(false);
    page.input = MARKDOWN;
    page.guess();
    page.setField('author', 'Tester');
    expect(headerAction(page)).toContain('Use these details');
    page.confirmDetails();
    expect(headerAction(page)).toContain('Start');
    expect(isDisabled(headerAction(page))).toBe(false);
  });

  it('a build under way: check replies by hand, or stop the agent', async () => {
    const page = new BuildPage(fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }));
    await page.open(SOURCE.file);
    expect(headerAction(page)).toContain('Check replies');
    page.busy = 'agent';
    expect(headerAction(page)).toContain('Stop');
    page.busy = '';
  });

  it('a saved build can be sent, also while it waits on lost text', async () => {
    const saved = { landedAt: '2026-12-20T00:00:00Z', savedAt: '2026-12-20T00:00:00Z' };
    for (const stage of ['save', 'done'] as const) {
      const page = new BuildPage(fakeIo({ stage, build: saved }));
      await page.open(SOURCE.file);
      expect(headerAction(page)).toContain('href="/files/foundry?file=Tester%3B%20Ember%20Rods.json"');
    }
  });
});

describe('discarding a build', () => {
  const RUNS: BuildListing[] = [{ file: SOURCE.file, stage: 'foundry', full: SOURCE.full, landedAt: '2026-12-20T00:00:00Z' }];
  const ask = vi.fn();
  beforeEach(() => {
    ask.mockReset().mockReturnValue(true);
    vi.stubGlobal('confirm', ask);
  });
  afterEach(() => vi.unstubAllGlobals());

  /** A fake app data whose run leaves the list when its folder is set aside. */
  function withSetAside(disk: Disk): { io: BuildIo; moved: string[] } {
    const moved: string[] = [];
    const io = fakeIo(disk);
    io.setAside = async (file) => {
      moved.push(file);
      disk.runs = (disk.runs ?? []).filter((r) => r.file !== file);
      return `C:\\Data\\${file} (set aside)`;
    };
    return { io, moved };
  }

  it('takes it off the list once confirmed, and leaves it when not', async () => {
    const { io, moved } = withSetAside({ runs: RUNS });
    const page = new BuildPage(io);
    await page.load();
    expect(hasAction(html(page), 'discard-build')).toBe(true);

    ask.mockReturnValueOnce(false);
    expect(await page.discardBuild(SOURCE.file)).toBe(false);
    expect(moved).toEqual([]);

    expect(await page.discardBuild(SOURCE.file)).toBe(true);
    expect(moved).toEqual([SOURCE.file]);
    expect(hasAction(html(page), 'open-run')).toBe(false);
  });

  it('an open run can be discarded, and its address then gets a fresh page', async () => {
    const { io } = withSetAside({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)], runs: RUNS });
    const page = new BuildPage(io);
    await page.open(SOURCE.file);
    expect(isDisabled(actionTag(html(page), 'discard-build'))).toBe(false);
    expect(await page.discardBuild(page.file)).toBe(true);
    expect(page.address).toBe('');
    expect(buildPageFor(SOURCE.file, fakeIo())).not.toBe(page);
  });

  it('a run at work is not moved: its next save would bring half of it back', async () => {
    const { io, moved } = withSetAside({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)], runs: RUNS });
    const open = new BuildPage(io);
    await open.open(SOURCE.file);
    open.busy = 'agent';
    expect(isDisabled(actionTag(html(open), 'discard-build'))).toBe(true);

    const list = new BuildPage(io);
    await list.load();
    expect(await list.discardBuild(SOURCE.file)).toBe(false);
    expect(list.banner?.tone).toBe('warn');
    expect(ask).not.toHaveBeenCalled();
    expect(moved).toEqual([]);
    open.busy = '';
  });
});

/** The page's own agent calls: a prompt for each request, every answer kept, each check fine. */
function agentApi(): void {
  api.getIntakeCallPrompt.mockImplementation(async (_file: string, call: string) => `Sort these (${call}).`);
  api.savePastedIntakeReply.mockResolvedValue(undefined);
  run.checkBuild.mockResolvedValue({ checked: 1, failed: 0, stage: 'sort', did: [] });
}
const answer = { text: '```json\n{"sections": {}}\n```', stopReason: 'end_turn' };

describe('answering with the agent', () => {
  it('starts answering when the run starts with an agent picked', async () => {
    agentApi();
    const askAgent = vi.fn(async () => answer);
    const io = { ...fakeIo({ calls: [sent('sort-1', 'build-sort', SECTIONS)] }), agent: async () => ({ id: 'claude-acp' as const }), askAgent };
    run.startBuild.mockImplementationOnce(async (_input: unknown, given: BuildIo) => {
      const build = { stage: 'sort', source: SOURCE, inputHash: 'h', types: {}, failed: [], calls: { 'sort-1': sent('sort-1', 'build-sort', SECTIONS) } };
      await given.savePlan(SOURCE.file, [], { ...emptyIntakeState(), build } as IntakeState);
      return { file: SOURCE.file, stage: 'sort' };
    });
    const page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.load();
    page.input = MARKDOWN;
    page.guess();
    page.confirmDetails();
    await page.start();
    expect(askAgent).toHaveBeenCalledTimes(1);
    expect((await io.state(SOURCE.file)).build?.agentRun).toBe('on');
  });

  it('picking an agent during a run sets it answering; None and Stop leave the run waiting for Resume', async () => {
    agentApi();
    const setAgent = vi.fn(async () => undefined);
    const askAgent = vi.fn(async () => answer);
    const io = { ...fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }), setAgent, askAgent };
    const page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.open(SOURCE.file);
    // No button to confirm the pick: picking is the go-ahead.
    expect(hasAction(html(page, true), 'resume-agent')).toBe(false);
    await page.chooseAgent('gemini');
    expect(setAgent).toHaveBeenCalledWith({ id: 'gemini' });
    expect(askAgent).toHaveBeenCalledTimes(1);

    await page.chooseAgent('');
    expect((await io.state(SOURCE.file)).build?.agentRun).toBe('stopped');
    // The web app can't start a program.
    expect(hasAction(html(page), 'agent-pick')).toBe(false);
  });

  it('Stop while the agent answers lets the answer under way finish, and the run then waits for Resume', async () => {
    agentApi();
    let page!: BuildPage;
    const askAgent = vi.fn(async () => {
      await page.stopAgent();
      return answer;
    });
    const io = {
      ...fakeIo({ stage: 'sort', calls: ['sort-1', 'sort-2', 'sort-3', 'sort-4'].map((id) => sent(id, 'build-sort', SECTIONS)) }),
      agent: async () => ({ id: 'claude-acp' as const }),
      askAgent,
    };
    page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.open(SOURCE.file);
    await page.resumeAgent();
    // The three asked at once finish; no fourth starts.
    expect(askAgent).toHaveBeenCalledTimes(3);
    expect(api.savePastedIntakeReply).toHaveBeenCalledTimes(3);
    expect((await io.state(SOURCE.file)).build?.agentRun).toBe('stopped');
    expect(page.banner?.text).toMatch(/Stopped\.$/);
  });

  it('Stop pressed again drops the answers under way, and their requests wait for Resume', async () => {
    agentApi();
    const cancel = new Map<string, () => void>();
    const askAgent = vi.fn(
      (_prompt: string, run?: string) =>
        new Promise<typeof answer>((done) => cancel.set(run!, () => done({ text: '', stopReason: 'cancelled' }))),
    );
    const stopAgentRun = vi.fn(async (run: string) => cancel.get(run)?.());
    const io = {
      ...fakeIo({ stage: 'sort', calls: ['sort-1', 'sort-2'].map((id) => sent(id, 'build-sort', SECTIONS)) }),
      agent: async () => ({ id: 'claude-acp' as const }),
      askAgent,
      stopAgentRun,
    };
    const page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.open(SOURCE.file);
    const run = page.resumeAgent();
    await vi.waitFor(() => expect(askAgent).toHaveBeenCalledTimes(2));
    await page.stopAgent();
    expect(stopAgentRun).not.toHaveBeenCalled();
    await page.stopAgent();
    await run;
    expect(stopAgentRun).toHaveBeenCalledTimes(2);
    expect(api.savePastedIntakeReply).not.toHaveBeenCalled();
    // Stopped, not failed: nothing is marked wrong.
    expect(Object.keys(page.pasteError)).toEqual([]);
    expect(page.waiting).toHaveLength(2);
    expect([page.stopping, page.dropping]).toEqual([false, false]);
  });

  it('a reopened run carries on when its agent was answering, and waits for Resume when it was stopped', async () => {
    agentApi();
    const askAgent = vi.fn(async () => answer);
    const withRun = (agentRun: 'on' | 'stopped') => ({
      ...fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)], build: { agentRun } }),
      agent: async () => ({ id: 'claude-acp' as const }),
      askAgent,
    });
    const going = new BuildPage(withRun('on') as BuildIo);
    going.desktop = true;
    await going.open(SOURCE.file);
    expect(askAgent).toHaveBeenCalledTimes(1);

    askAgent.mockClear();
    const stopped = new BuildPage(withRun('stopped') as BuildIo);
    stopped.desktop = true;
    await stopped.open(SOURCE.file);
    expect(askAgent).not.toHaveBeenCalled();
    const body = html(stopped, true);
    expect(body).toMatch(/data-action="resume-agent"[^>]*>\s*Resume/);
    await stopped.resumeAgent();
    expect(askAgent).toHaveBeenCalledTimes(1);
    expect((await stopped.io.state(SOURCE.file)).build?.agentRun).toBe('on');
  });

  it('leaving a run and coming back finds it at work: nothing is asked twice, and Stop there stops it', async () => {
    agentApi();
    const file = 'Tester; Left And Back.json';
    const waiting: (() => void)[] = [];
    const askAgent = vi.fn(() => new Promise<typeof answer>((done) => waiting.push(() => done(answer))));
    const io = {
      ...fakeIo({ stage: 'sort', calls: ['sort-1', 'sort-2', 'sort-3', 'sort-4'].map((id) => sent(id, 'build-sort', SECTIONS)), build: { agentRun: 'on' } }),
      agent: async () => ({ id: 'claude-acp' as const }),
      askAgent,
    } as BuildIo;
    const page = buildPageFor(file, io);
    page.desktop = true;
    await vi.waitFor(() => expect(askAgent).toHaveBeenCalledTimes(3));

    const back = buildPageFor(file, io);
    expect(back).toBe(page);
    await new Promise((r) => setTimeout(r, 0));
    expect(askAgent).toHaveBeenCalledTimes(3);
    await back.stopAgent();
    for (const done of waiting) done();
    await vi.waitFor(() => expect(back.busy).toBe(''));
    expect(askAgent).toHaveBeenCalledTimes(3);

    // At rest, coming back reads the files again: they may have changed.
    const read = vi.spyOn(io, 'files');
    const again = buildPageFor(file, io);
    expect(again).toBe(page);
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
  });

  it('a run started on a page is found there again, and one that did not start is not', async () => {
    const io = fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] });
    const page = new BuildPage(io);
    page.input = MARKDOWN;
    page.guess();
    page.setField('file', 'Tester; Started Here.json');
    run.startBuild.mockRejectedValueOnce(new Error('disk full'));
    await page.start();
    const other = buildPageFor('Tester; Started Here.json', io);
    expect(other).not.toBe(page);

    page.setField('file', 'Tester; Started Then.json');
    run.startBuild.mockResolvedValueOnce({ file: 'Tester; Started Then.json', stage: 'sort' });
    await page.start();
    expect(buildPageFor('Tester; Started Then.json', io)).toBe(page);
  });

  it('Stop ends the second read too, and Resume goes on with it', async () => {
    agentApi();
    const cancel = new Map<string, () => void>();
    const askAgent = vi.fn((_prompt: string, id?: string) => new Promise<typeof answer>((done) => cancel.set(id!, () => done({ text: '', stopReason: 'cancelled' }))));
    const stopAgentRun = vi.fn(async (id: string) => cancel.get(id)?.());
    const io = { ...fakeIo({ stage: 'save', build: { landedAt: 't', agentRun: 'stopped' }, brew: { item: [{ name: 'Ember Rod' }] } }), agent: async () => ({ id: 'claude-acp' as const }), askAgent, stopAgentRun } as BuildIo;
    // The save step as it is: it reads until it is stopped, and is through once nothing is left to read.
    let left = 5;
    run.checkBuild.mockImplementation(async (_file: string, _opts: unknown, given: BuildIo) => {
      while (left && !given.stopped!()) {
        const got = await given.askAgent!('compare');
        if (got.stopReason === 'end_turn') left--;
      }
      if (!left) {
        const state = await io.state(SOURCE.file);
        await io.savePlan(SOURCE.file, [], { ...state, build: { ...state.build!, stage: 'done', savedAt: 't' } });
      }
      return { checked: 0, failed: 0, stage: left ? 'save' : 'done', did: left ? [] : ['save: read 5 again against the book, 0 wrong'] };
    });
    const page = new BuildPage(io);
    page.desktop = true;
    await page.open(SOURCE.file);
    // Nothing waits for an answer, but the read isn't through.
    expect(page.waiting).toEqual([]);
    expect(html(page, true)).toMatch(/data-action="resume-agent"[^>]*>\s*Resume/);
    expect(html(page, true)).toContain('data-slot="read-left"');

    const going = page.resumeAgent();
    await vi.waitFor(() => expect(askAgent).toHaveBeenCalledTimes(1));
    await page.stopAgent();
    await page.stopAgent();
    await going;
    expect(stopAgentRun).toHaveBeenCalledTimes(1);
    expect(askAgent).toHaveBeenCalledTimes(1);
    expect((await io.state(SOURCE.file)).build).toMatchObject({ stage: 'save', agentRun: 'stopped' });
    expect(page.banner?.text).toBe('Stopped.');

    askAgent.mockImplementation(async () => answer);
    await page.resumeAgent();
    expect(askAgent).toHaveBeenCalledTimes(6);
    expect(page.stage).toBe('done');
    expect(page.banner?.text).toContain('read 5 again');
  });

  it('picking None after that read was stopped finishes the run without it', async () => {
    const io = { ...fakeIo({ stage: 'save', build: { landedAt: 't', agentRun: 'stopped' } }), agent: async () => ({ id: 'claude-acp' as const }), setAgent: async () => undefined, askAgent: vi.fn() } as BuildIo;
    run.checkBuild.mockReset().mockResolvedValue({ checked: 0, failed: 0, stage: 'done', did: [] });
    const page = new BuildPage(io);
    page.desktop = true;
    await page.open(SOURCE.file);
    expect(run.checkBuild).not.toHaveBeenCalled();
    await page.chooseAgent('');
    expect(run.checkBuild).toHaveBeenCalledTimes(1);
    expect(io.askAgent).not.toHaveBeenCalled();
  });

  it('with an agent, shows only the requests it couldn\'t finish, not the by-hand list', async () => {
    agentApi();
    const askAgent = vi.fn(async (prompt: string) => (prompt.includes('(sort-1)') ? { text: '', stopReason: 'refusal' } : answer));
    const io = {
      ...fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS), sent('sort-2', 'build-sort', SECTIONS)] }),
      agent: async () => ({ id: 'claude-acp' as const }),
      askAgent,
    };
    const page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.open(SOURCE.file);
    expect(html(page, true)).not.toContain('Answer by hand');
    await page.answerWithAgent();
    const body = html(page, true);
    expect(body).toMatch(/1 request\s+Claude couldn't finish/);
    expect(body).not.toContain('Answer by hand');
    // Without an agent the creator answers them all.
    await page.chooseAgent('');
    expect(html(page, true)).toContain('Answer by hand');
  });

  it('keeps and checks each finished answer; an unfinished one says why on its request', async () => {
    api.getIntakeCallPrompt.mockImplementation(async (_file: string, call: string) => `Sort these (${call}).`);
    api.savePastedIntakeReply.mockResolvedValue(undefined);
    run.checkBuild.mockResolvedValue({ checked: 1, failed: 0, stage: 'sort', did: [] });
    const askAgent = vi.fn(async (prompt: string) =>
      prompt.includes('(sort-1)')
        ? { text: '```json\n{"sections": {}}\n```', stopReason: 'end_turn' }
        : { text: '', stopReason: 'refusal' },
    );
    const io = {
      ...fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS), sent('sort-2', 'build-sort', SECTIONS)] }),
      agent: async () => ({ id: 'claude-acp' as const }),
      askAgent,
    };
    const page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.open(SOURCE.file);
    await page.answerWithAgent();
    expect(askAgent).toHaveBeenCalledTimes(2);
    expect(askAgent.mock.calls[0][0]).toMatch(/one fenced json block[\s\S]*Sort these \(sort-1\)/);
    expect(api.savePastedIntakeReply).toHaveBeenCalledTimes(1);
    expect(api.savePastedIntakeReply).toHaveBeenCalledWith(SOURCE.file, 'sort-1', '```json\n{"sections": {}}\n```');
    expect(run.checkBuild).toHaveBeenCalledWith(SOURCE.file, { call: 'sort-1' }, expect.objectContaining({ files: io.files }));
    expect(page.pasteError['sort-2']).toMatch(/refusal/);
    expect(page.banner).toEqual({ tone: 'warn', text: expect.stringMatching(/^Claude answered 1 request\. 1 answer not kept/) });
    expect(page.busy).toBe('');
  });

  it('an API asks only as many at once as the creator set, and needs its URL and model first', async () => {
    api.getIntakeCallPrompt.mockImplementation(async (_file: string, call: string) => `Sort these (${call}).`);
    api.savePastedIntakeReply.mockResolvedValue(undefined);
    run.checkBuild.mockResolvedValue({ checked: 1, failed: 0, stage: 'sort', did: [] });
    let asking = 0;
    let most = 0;
    const askAgent = vi.fn(async () => {
      most = Math.max(most, ++asking);
      await new Promise((r) => setTimeout(r, 0));
      asking--;
      return { text: '```json\n{}\n```', stopReason: 'end_turn' };
    });
    const io = {
      ...fakeIo({ stage: 'sort', calls: ['sort-1', 'sort-2', 'sort-3'].map((id) => sent(id, 'build-sort', SECTIONS)) }),
      agent: async () => ({ id: 'api' as const, baseUrl: 'http://localhost:1234/v1' }),
      setAgent: vi.fn(async () => undefined),
      askAgent,
    };
    const page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.open(SOURCE.file);
    expect(page.canAnswer).toBe(false);
    expect(html(page, true)).toContain('model to ask');
    await page.setAgentField('model', ' local-model ');
    expect(io.setAgent).toHaveBeenLastCalledWith({ id: 'api', baseUrl: 'http://localhost:1234/v1', model: 'local-model' });
    expect(page.canAnswer).toBe(true);
    // Filling in the API is no go-ahead by itself: it says so with a button.
    expect(html(page, true)).toMatch(/data-action="resume-agent"[^>]*>\s*Answer the 3 waiting/);
    await page.resumeAgent();
    expect(askAgent).toHaveBeenCalledTimes(3);
    expect(most).toBe(1);
    expect(page.banner?.text).toMatch(/^local-model answered 3 requests\./);
  });
});

describe('name it', () => {
  it('flags a title taken from front matter and offers the one in the PDF\'s name', async () => {
    pdfRead.readPdfFacts.mockResolvedValueOnce({ ...PDF_FACTS, name: '[Ember Press] The Ember Rods v2.pdf' });
    const page = new BuildPage(fakeIo());
    page.loadText(['# Cover & Credits', '', 'Art by someone.', '', '## Ember Rod', '', 'A rod.'].join('\n'));
    expect(page.titleDoubt).toMatch(/looks like a page of the book/);
    expect(html(page)).toContain('looks like a page of the book');
    await page.readPdf({ ...PDF_FILE, name: '[Ember Press] The Ember Rods v2.pdf' });
    expect(hasAction(html(page), 'use-pdf-details')).toBe(true);
    page.usePdfDetails();
    expect(page.source).toMatchObject({ full: 'The Ember Rods', author: 'Ember Press' });
    expect(page.file).toBe('Ember Press; The Ember Rods.json');
    expect(page.titleDoubt).toBe('');
    expect(hasAction(html(page), 'use-pdf-details')).toBe(false);
  });

  it('keeps the confirmed details fixed until Change opens them again', async () => {
    const page = await ready();
    page.confirmDetails();
    page.setField('full', 'Something Else');
    expect(page.source?.full).toBe('Ember Rods');
    expect(hasAction(html(page), 'confirm-details')).toBe(false);
    expect(hasAction(html(page), 'edit-details')).toBe(true);
    page.editDetails();
    page.setField('full', 'Something Else');
    expect(page.source?.full).toBe('Something Else');
  });
});

describe('review conversion, then send to Foundry', () => {
  it('opens once the file is written, and says Foundry is not ready while its details are filled in', async () => {
    const page = new BuildPage(fakeIo({ stage: 'foundry', build: { landedAt: 't' } }));
    await page.open(SOURCE.file);
    expect(page.step).toBe(2);
    const body = html(page);
    expect(hasAction(body, 'open-in-files')).toBe(true);
    expect(body).toContain('Send opens once the Foundry details are filled in');
    expect(hasAction(body, 'send-to-foundry')).toBe(false);
  });

  it('reviews in step 4 and sends from its own step 5, current once the Foundry version is saved', async () => {
    const page = new BuildPage(fakeIo({ stage: 'done', build: { landedAt: 't', appliedAt: 't', savedAt: 't' } }));
    await page.open(SOURCE.file);
    expect(page.step).toBe(4);
    const body = html(page);
    const review = body.slice(body.indexOf('id="build-step-4"'), body.indexOf('id="build-step-5"'));
    const send = body.slice(body.indexOf('id="build-step-5"'));
    expect(review).toContain('Conversion summary');
    expect(hasAction(review, 'send-to-foundry')).toBe(false);
    expect(actionTag(send, 'send-to-foundry')).toContain(`href="/files/foundry?file=${encodeURIComponent(SOURCE.file)}"`);
    expect(send).toContain('Everything is ready to');
    expect(hasAction(send, 'save-again')).toBe(true);
    expect(hasAction(send, 'open-in-files')).toBe(true);
  });

  it('a run held for a loss still offers the send, and Accept the loss under the book', async () => {
    const lost = { percent: 72, words: 1000, lost: 280, passages: [{ words: 280, page: 3, lastPage: 4, first: 'Lost words' }] };
    const page = new BuildPage(
      fakeIo({ stage: 'save', build: { landedAt: 't', appliedAt: 't', savedAt: 't', coverage: { markdown: lost } } }),
    );
    await page.open(SOURCE.file);
    expect(page.step).toBe(3);
    expect(page.lossWaiting).toBe(true);
    const body = html(page);
    expect(hasAction(body, 'send-to-foundry')).toBe(true);
    expect(body).toContain("isn't in Foundry yet");
    expect(body).toContain('data-slot="loss-waiting"');
    const book = summaryGroup(body, 'book');
    expect(hasAction(book, 'accept-loss')).toBe(true);
    expect(book).toContain('Lost words');
  });

  it('says where the book went once a send is noted on its run', async () => {
    const io = fakeIo({ stage: 'done', build: { landedAt: 't', appliedAt: 't', savedAt: 't' } });
    const page = new BuildPage(io);
    await page.open(SOURCE.file);
    expect(html(page)).toContain('Not sent');
    // The Send to Foundry page notes it (lib/state/send-page.svelte.ts).
    await recordFoundrySend(SOURCE.file, 'Greyhollow', io);
    await page.refresh();
    expect(page.sent?.world).toBe('Greyhollow');
    const body = html(page);
    expect(body).toContain('is in Foundry (Greyhollow)');
    expect(body).not.toContain('Not sent');
  });
});

describe("the agent's model and thinking level", () => {
  const OPTIONS = [
    { category: 'model' as const, name: 'Model', current: 'sonnet', choices: [{ value: 'opus', name: 'Opus' }, { value: 'sonnet', name: 'Sonnet' }] },
    { category: 'thought_level' as const, name: 'Thinking', current: 'low', choices: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }] },
  ];

  it('shows what the agent offers, saves a pick, and a new agent drops the old pick', async () => {
    const setAgent = vi.fn(async () => undefined);
    const io = {
      ...fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }),
      agent: async () => ({ id: 'claude-acp' as const }),
      setAgent,
      askAgent: vi.fn(),
      agentOptions: vi.fn(async () => OPTIONS),
    };
    const page = new BuildPage(io as BuildIo);
    await page.open(SOURCE.file);
    await page.loadAgentOptions();
    let body = html(page, true);
    expect(hasAction(body, 'agent-model')).toBe(true);
    expect(hasAction(body, 'agent-thinking')).toBe(true);
    // Until picked, the agent's own value shows.
    expect(page.agentSetting('model')).toBe('sonnet');

    await page.setAgentSetting('model', 'opus');
    expect(setAgent).toHaveBeenLastCalledWith({ id: 'claude-acp', config: { model: 'opus' } });
    expect(page.agentSetting('model')).toBe('opus');
    await page.setAgentSetting('model', '');
    expect(setAgent).toHaveBeenLastCalledWith({ id: 'claude-acp' });

    await page.setAgentSetting('thought_level', 'high');
    await page.chooseAgent('gemini');
    expect(setAgent).toHaveBeenLastCalledWith({ id: 'gemini' });
    expect(page.agentOptions).toBeNull();
    body = html(page, true);
    expect(hasAction(body, 'agent-model')).toBe(false);
  });

  it("says when the agent doesn't report its models", async () => {
    const io = {
      ...fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS)] }),
      agent: async () => ({ id: 'codex-acp' as const }),
      agentOptions: vi.fn(async () => []),
    };
    const page = new BuildPage(io as BuildIo);
    await page.open(SOURCE.file);
    await page.loadAgentOptions();
    expect(html(page, true)).toContain("doesn't say which model it uses");
  });

  it('keeps what answered each request, and each stage says so', async () => {
    agentApi();
    const used = [{ model: 'Sonnet', thinking: 'High' }, { model: 'Opus', thinking: 'Medium' }];
    const askAgent = vi.fn(async (prompt: string) => ({ ...answer, used: used[prompt.includes('(sort-1)') ? 0 : 1] }));
    const io = {
      ...fakeIo({ stage: 'sort', calls: [sent('sort-1', 'build-sort', SECTIONS), sent('convert-1', 'build-convert', SECTIONS)] }),
      agent: async () => ({ id: 'claude-acp' as const }),
      askAgent,
    };
    const page = new BuildPage(io as BuildIo);
    page.desktop = true;
    await page.open(SOURCE.file);
    await page.answerWithAgent();
    expect((await io.state(SOURCE.file)).build?.answeredBy).toEqual({
      'sort-1': { agent: 'Claude', model: 'Sonnet', thinking: 'High' },
      'convert-1': { agent: 'Claude', model: 'Opus', thinking: 'Medium' },
    });
    const stage = (key: string) => page.strip.find((s) => s.key === key)?.answeredBy;
    expect(stage('sort')).toBe('Claude · Sonnet · Thinking: High');
    expect(stage('convert')).toBe('Claude · Opus · Thinking: Medium');
    expect(html(page, true)).not.toContain('So far answered by');
  });
});
