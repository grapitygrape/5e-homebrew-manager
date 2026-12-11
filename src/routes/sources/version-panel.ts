/**
 * Source Data's top panel: which 5etools the site is on, against the version
 * this app supports, and the one thing that moves it forward.
 */
import type {
  AppUpdateStatus,
  RepoUpdateMode,
  SiteCompatibility,
  SupportedSite,
  UpstreamCheckReport,
} from '#lib/api/index.ts';

export interface VersionPanelInput {
  mode: RepoUpdateMode;
  /** The last publish's siteVersion. */
  liveVersion: string | null;
  checkoutVersion: string | null;
  targetVersion: string | null;
  supported: SupportedSite | null;
  /** The checkout against the supported version. */
  compatibility: SiteCompatibility;
  upstream: UpstreamCheckReport | null;
  appUpdate: AppUpdateStatus | null;
  checkError: string | null;
}

export type PanelAction =
  | 'restart-update'
  | 'release-page'
  | 'pull-image'
  | 'track-supported'
  | 'switch-supported'
  | 'deploy';

export interface VersionPanelState {
  tone: 'ok' | 'info' | 'warn';
  headline: string;
  lines: string[];
  actions: PanelAction[];
  showFit: boolean;
}

const v = (version: string | null | undefined): string =>
  version ? `v${version.replace(/^v/, '')}` : 'an unknown version';

const same = (a: string | null, b: string | null): boolean =>
  !!a && !!b && a.replace(/^v/, '') === b.replace(/^v/, '');

function appUpdateAction(update: AppUpdateStatus | null): PanelAction[] {
  if (!update?.available) return [];
  if (update.ready) return ['restart-update'];
  return [update.canInstall ? 'release-page' : 'pull-image'];
}

// News, not a warning: the next app update brings support.
function upstreamLine(input: VersionPanelInput): string | null {
  const { upstream, appUpdate } = input;
  if (upstream?.upstreamCompatibility !== 'ahead') return null;
  const out = `5etools ${v(upstream.site.targetVersion)} is out.`;
  if (!appUpdate?.available)
    return `${out} This app doesn't support it yet; the next Homebrew Manager update will.`;
  return appUpdate.supportedTools
    ? `${out} Homebrew Manager ${v(appUpdate.latest)} supports 5etools ${v(appUpdate.supportedTools)}.`
    : `${out} Homebrew Manager ${v(appUpdate.latest)} is out.`;
}

function baseState(input: VersionPanelInput): VersionPanelState {
  const site = input.liveVersion ?? input.checkoutVersion;
  const quiet = (headline: string): VersionPanelState => ({
    tone: 'ok',
    headline,
    lines: [],
    actions: [],
    showFit: false,
  });
  if (!input.supported) return quiet(`Your site is on 5etools ${v(site)}.`);

  const sup = v(input.supported.version);
  const up = input.upstream?.site.targetVersion ?? input.checkoutVersion;

  if (input.mode === 'pinned')
    return {
      tone: input.compatibility === 'ahead' ? 'warn' : 'info',
      headline: `Your site is pinned to ${v(input.targetVersion ?? input.checkoutVersion)}. This app supports ${sup}.`,
      lines: [],
      actions: ['track-supported'],
      showFit: false,
    };

  if (input.mode === 'latest') {
    const ahead =
      (input.upstream?.upstreamCompatibility ?? input.compatibility) ===
      'ahead';
    return ahead
      ? {
          tone: 'warn',
          headline: `Your site takes the newest 5etools (${v(up)}), newer than this app supports (${sup}). Customizations may break.`,
          lines: [],
          actions: ['switch-supported'],
          showFit: true,
        }
      : {
          ...quiet(
            `Your site takes the newest 5etools: ${v(up)}, which this app supports.`,
          ),
          showFit: true,
        };
  }

  if (input.compatibility === 'behind')
    return {
      tone: 'info',
      headline: `This app supports ${sup}. The next Prepare updates your site to it.`,
      lines: [],
      actions: ['deploy'],
      showFit: false,
    };
  if (input.compatibility === 'ahead')
    return {
      ...quiet(
        `Your preview is on ${v(input.checkoutVersion)}, newer than this app supports. The next Prepare moves it back to ${sup}.`,
      ),
      tone: 'info',
    };

  const line = upstreamLine(input);
  return {
    tone: line ? 'info' : 'ok',
    headline: same(site, input.supported.version)
      ? `Your site is on 5etools ${v(site)}, the version this app supports.`
      : `Your site is on 5etools ${v(site)}.`,
    lines: line ? [line] : [],
    actions: appUpdateAction(input.appUpdate),
    showFit: false,
  };
}

export function versionPanel(input: VersionPanelInput): VersionPanelState {
  const state = baseState(input);
  const { liveVersion, checkoutVersion, checkError } = input;
  if (liveVersion && checkoutVersion && !same(liveVersion, checkoutVersion))
    state.lines.push(
      `${v(checkoutVersion)} is prepared and waiting to be published on Deploy.`,
    );
  if (checkError)
    state.lines.push(`Couldn't check for updates: ${checkError}.`);
  return state;
}
