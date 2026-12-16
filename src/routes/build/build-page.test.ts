/**
 * Build New Source page, rendered server-side over the state class with a
 * fake io (no app data, no network). Pins: the page is hidden from the nav
 * outside dev, a run can't start while the source has problems, a run's
 * waiting requests show with paste boxes (and reopening one resumes it), the
 * file name follows the source until the creator edits it, and a finished run
 * without a PDF says what wasn't checked.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { emptyIntakeState, emptyOverlay, type IntakeCallMeta, type IntakeFiles } from '#lib/engine/intake/index.ts';
import { outlineOf, type BuildCallState, type BuildSource, type BuildStage, type BuildState } from '#lib/engine/build/index.ts';
import type { BuildIo } from '#lib/build-run.ts';
import { BuildPage } from '#lib/state/build-page.svelte.ts';
import { NAV, visibleNav } from '#lib/nav.ts';
import { actionTag, hasAction, isDisabled } from '#lib/__tests__/actions.ts';
import BuildView from './BuildView.svelte';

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

const html = (page: BuildPage): string => render(BuildView, { props: { page } }).body.replace(/<!--[\s\S]*?-->/g, '');

const callMeta = (id: string, kind: string, label: string): IntakeCallMeta =>
  ({ id, kind, label, families: [], records: [], tokens: 100, promptTokens: 100 }) as unknown as IntakeCallMeta;

interface Disk {
  existing?: string[];
  stage?: BuildStage;
  calls?: BuildCallState[];
  replied?: string[];
  build?: Partial<BuildState>;
  brew?: Record<string, unknown>;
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
  const state = { ...emptyIntakeState(), ...(build ? { build } : {}) };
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
    files: async () => structuredClone(files),
    state: async () => structuredClone(state),
    loadSource: async () => ({ markdown: MARKDOWN }),
    read: async () => disk.brew ?? {},
  } as unknown as BuildIo;
}

const sent = (id: string, kind: BuildCallState['kind'], sections: string[]): BuildCallState => ({
  id,
  kind,
  sections,
  status: 'sent',
  attempts: 1,
});

describe('nav', () => {
  it('hides the page outside dev', () => {
    expect(visibleNav(NAV, false).some((i) => i.href === '/build')).toBe(false);
    const dev = visibleNav(NAV, true).map((i) => i.href);
    expect(dev).toContain('/build');
    expect(dev.indexOf('/build')).toBe(dev.indexOf('/parser') + 1);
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

    const fresh = new BuildPage(fakeIo());
    await fresh.load();
    fresh.input = MARKDOWN;
    fresh.guess();
    expect(isDisabled(actionTag(html(fresh), 'start-build'))).toBe(false);
  });

  it('is disabled with nothing to build from', async () => {
    const page = new BuildPage(fakeIo());
    await page.load();
    expect(hasAction(html(page), 'start-build')).toBe(true);
    expect(isDisabled(actionTag(html(page), 'start-build'))).toBe(true);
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
    expect(isDisabled(actionTag(body, 'open-markdown'))).toBe(true);
  });
});

describe('a finished run', () => {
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
          ],
        },
      }),
    );
    await page.open(SOURCE.file);
    const body = html(page);
    expect(body).toContain('2 creatures may be missing ability scores');
    expect(body).toContain("tables weren't checked against the page");
    expect(hasAction(body, 'save-again')).toBe(true);
    expect(body).toContain('Send to Foundry');
    expect(body).toContain('Make changes');
    expect(body).toContain('C:\\Data\\content\\foundry\\Tester; Ember Rods.json');
  });
});
