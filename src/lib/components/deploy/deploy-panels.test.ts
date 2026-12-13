/**
 * The Deploy view's Review, Publish, and Other deployment options panels,
 * rendered server-side from a DeployPage - no desktop app. Pins each check
 * state to its glyph, what holds back an automatic publish, and how the
 * Foundry bridge module option behaves with and without configured data folders.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render } from 'svelte/server';
import { DeployPage } from '#lib/state/deploy-page.svelte.ts';
import type { ReleaseCheck } from '#lib/services/release-checks.ts';
import type { InstallBridgeStatus } from '#lib/api/settings.ts';
import ReviewPanel from './ReviewPanel.svelte';
import PublishPanel from './PublishPanel.svelte';
import DeployScriptsPanel from './DeployScriptsPanel.svelte';
import { RELEASE_BRIDGE_MANIFEST_URL } from '#lib/services/bridge-deploy.ts';
import { deployRun, logPlaceFor } from '#lib/state/deploy-run.svelte.ts';
import PreparePanel from './PreparePanel.svelte';
import { actionTag, hasAction, isDisabled } from '#lib/__tests__/actions.ts';

const check = (
  id: string,
  state: ReleaseCheck['state'],
  blocking = false,
): ReleaseCheck => ({
  id,
  title: `Check ${id}`,
  state,
  text: `About ${id}`,
  details: [],
  blocking,
});

function preparedPage(checks: ReleaseCheck[]): DeployPage {
  const page = new DeployPage();
  page.review = {
    prepare: { at: 1_700_000_000, siteVersion: '2.10.0' } as never,
    published: null,
    unpublished: true,
    checks,
  };
  return page;
}

const bridgeInstall = (
  overrides: Partial<InstallBridgeStatus> = {},
): InstallBridgeStatus => ({
  urls: ['http://localhost:30000'],
  dataPath: 'D:/FoundryVTT',
  state: 'current',
  sourceDir: 'D:/app/foundry-homebrew-bridge',
  target: 'D:/FoundryVTT/Data/modules/foundry-homebrew-bridge',
  sourceVersion: '1.4.0',
  installedVersion: '1.4.0',
  changed: [],
  message: 'Installed and identical to the bundled module.',
  ...overrides,
});

const stripComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');

/** The glyph class each check row draws, keyed by the check's title. */
function glyphs(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re =
    /class="step-status (step-status-\w+|review-state-info)[^"]*"[\s\S]*?<strong[^>]*>(Check [^<]+)<\/strong>/g;
  for (const m of body.matchAll(re)) out[m[2]] = m[1];
  return out;
}

describe('ReviewPanel', () => {
  it('draws each check state with its step glyph', () => {
    const body = render(ReviewPanel, {
      props: {
        page: preparedPage([
          check('a', 'ok'),
          check('b', 'warn'),
          check('c', 'fail'),
          check('d', 'info'),
        ]),
      },
    }).body;
    expect(glyphs(body)).toEqual({
      'Check a': 'step-status-done',
      'Check b': 'step-status-warn',
      'Check c': 'step-status-failed',
      'Check d': 'review-state-info',
    });
    expect(body).toContain('Not published yet');
  });

  it('says how many blocking checks hold back an automatic publish', () => {
    const body = render(ReviewPanel, {
      props: {
        page: preparedPage([
          check('a', 'warn', true),
          check('b', 'fail', true),
          check('c', 'warn'),
        ]),
      },
    }).body;
    expect(body).toContain('2 checks');
    expect(body).toContain('hold back an automatic publish');
  });
});

describe('PublishPanel', () => {
  it('offers Publish anyway while a blocking check is not ok', () => {
    const page = preparedPage([check('a', 'fail', true)]);
    page.overview = { siteDeployFolders: ['D:/site'], repos: [] } as never;
    const body = render(PublishPanel, { props: { page } }).body;
    expect(body).toContain('Copies the site to D:/site');
    expect(hasAction(body, 'publish')).toBe(true);
    // The label is the state here: it says blocking checks get overridden.
    expect(body).toContain('Publish anyway');
  });

  it('explains there is nowhere to publish without folders or scripts', () => {
    const page = preparedPage([]);
    page.overview = { siteDeployFolders: [], repos: [] } as never;
    const body = render(PublishPanel, { props: { page } }).body;
    expect(body).toContain("There's nowhere to publish to yet");
  });
});

describe('run output placement', () => {
  afterEach(() => {
    deployRun.logs = [];
    deployRun.logPlace = 'prepare';
  });

  it('sends each run to the section whose button starts it', () => {
    expect(logPlaceFor('prepare')).toBe('prepare');
    expect(logPlaceFor('full')).toBe('prepare');
    expect(logPlaceFor('publish')).toBe('publish');
    expect(logPlaceFor('full', true)).toBe('dry-run');
    expect(logPlaceFor('local')).toBe('local');
    expect(logPlaceFor('script:purge')).toBe('script:purge');
    expect(logPlaceFor('images:img')).toBe('images:img');
  });

  it("shows a publish run's log in the Publish card, not under Prepare", () => {
    deployRun.logs = [{ level: 'info', message: 'Copied the site' } as never];
    deployRun.logPlace = 'publish';
    const page = preparedPage([]);
    page.overview = { siteDeployFolders: ['D:/site'], repos: [] } as never;
    expect(render(PublishPanel, { props: { page } }).body).toContain(
      'Copied the site',
    );
    expect(render(PreparePanel, { props: { page } }).body).not.toContain(
      'Copied the site',
    );
  });

  it("shows Apply customizations' log inside its own card", () => {
    deployRun.logs = [{ level: 'info', message: 'Exporting the package' } as never];
    deployRun.logPlace = logPlaceFor('local');
    const body = stripComments(
      render(DeployScriptsPanel, { props: { page: new DeployPage() } }).body,
    );
    const card = body.indexOf('Apply customizations</h3>');
    const nextCard = body.indexOf('class="row-card', card);
    const log = body.indexOf('Exporting the package');
    expect(log).toBeGreaterThan(card);
    if (nextCard !== -1) expect(log).toBeLessThan(nextCard);
    // Only the card that started the run shows it.
    expect(body.indexOf('Exporting the package', log + 1)).toBe(-1);
  });
});

describe('DeployScriptsPanel', () => {
  it('offers Deploy Foundry bridge module when Foundry data folders are configured', () => {
    const page = new DeployPage();
    page.bridgeStatuses = [
      bridgeInstall({ dataPath: 'D:/FoundryLive', state: 'current' }),
      bridgeInstall({
        urls: ['http://localhost:30001'],
        dataPath: 'D:/FoundryDev',
        target: 'D:/FoundryDev/Data/modules/foundry-homebrew-bridge',
        state: 'outdated',
      }),
    ];
    const body = stripComments(
      render(DeployScriptsPanel, { props: { page } }).body,
    );
    expect(body).toContain('Deploy Foundry bridge module');
    expect(body).toContain('Out of date');
    expect(body).toContain('D:/FoundryLive, D:/FoundryDev');
    expect(hasAction(body, 'deploy-bridge')).toBe(true);
  });

  it('lists the manifest json link when no Foundry data folder is configured', () => {
    const page = new DeployPage();
    page.bridgeManifestUrl = 'http://nas.local:5052/api/bridge/module.json';
    page.bridgeStatuses = [
      bridgeInstall({
        urls: ['https://foundry.example.com'],
        dataPath: '',
        state: 'unset',
        target: null,
      }),
    ];
    const body = stripComments(
      render(DeployScriptsPanel, { props: { page } }).body,
    );
    expect(body).toContain('Deploy Foundry bridge module');
    expect(body).toContain('No Foundry data folder is configured');
    expect(body).toContain(
      'href="http://nas.local:5052/api/bridge/module.json"',
    );
    // Remote servers can't reach this app, so they get the release manifest.
    expect(body).toContain('href="https://github.com/grapitygrape/5e-homebrew-manager/releases/latest/download/foundry-homebrew-bridge.json"');
    expect(body).toContain('Any other Foundry server');
    expect(hasAction(body, 'deploy-bridge')).toBe(false);
  });

  it('lists only the release manifest in the desktop app', () => {
    const page = new DeployPage();
    page.bridgeManifestUrl = RELEASE_BRIDGE_MANIFEST_URL;
    page.bridgeStatuses = [];
    const body = stripComments(
      render(DeployScriptsPanel, { props: { page } }).body,
    );
    expect(body).toContain('href="https://github.com/grapitygrape/5e-homebrew-manager/releases/latest/download/foundry-homebrew-bridge.json"');
    expect(body).not.toContain('Any other Foundry server');
  });

  it('lists the manifest json link when no Foundry installs are configured at all', () => {
    const page = new DeployPage();
    page.bridgeManifestUrl = 'http://localhost:5052/api/bridge/module.json';
    page.bridgeStatuses = [];
    const body = stripComments(
      render(DeployScriptsPanel, { props: { page } }).body,
    );
    expect(body).toContain(
      'href="http://localhost:5052/api/bridge/module.json"',
    );
    expect(hasAction(body, 'deploy-bridge')).toBe(false);
  });

  it('shows both Deploy and manifest link when some sites have a data folder and others do not', () => {
    const page = new DeployPage();
    page.bridgeManifestUrl = 'http://nas.local:5052/api/bridge/module.json';
    page.bridgeStatuses = [
      bridgeInstall({ dataPath: 'D:/FoundryLocal', state: 'current' }),
      bridgeInstall({
        urls: ['https://remote.foundry.example'],
        dataPath: '',
        state: 'unset',
        target: null,
      }),
    ];
    const body = stripComments(
      render(DeployScriptsPanel, { props: { page } }).body,
    );
    expect(body).toContain('D:/FoundryLocal');
    expect(hasAction(body, 'deploy-bridge')).toBe(true);
    expect(body).toContain('https://remote.foundry.example');
    expect(body).toContain(
      'href="http://nas.local:5052/api/bridge/module.json"',
    );
  });

  it('notes linked installs and disables Deploy when every data folder is linked', () => {
    const page = new DeployPage();
    page.bridgeStatuses = [
      bridgeInstall({ dataPath: 'D:/FoundryLinked', state: 'linked' }),
    ];
    const body = stripComments(
      render(DeployScriptsPanel, { props: { page } }).body,
    );
    expect(body).toContain('Linked');
    expect(body).toContain('through a link');
    expect(isDisabled(actionTag(body, 'deploy-bridge'))).toBe(true);
  });
});
