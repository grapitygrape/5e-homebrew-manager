/**
 * data/config.ts — where the app looks for site content, and how to set it.
 *
 * INTENT
 *   Bring-your-own-data. No copyrighted site content is bundled; the user
 *   points each source at their own checkout (a path) or a mirror (a URL). One
 *   config shape (DataSourceConfig) serves every adapter. Env vars override the
 *   defaults so deployment needs no code edits.
 *
 * PRECEDENCE  env var → DEFAULT_CONFIG
 *   HBM_DATA_PATH / HBM_DATA_URL          → site data dir
 *   HBM_SCHEMA_PATH / HBM_SCHEMA_URL      → brew schema root
 *   HBM_GUIDES_PATH / HBM_GUIDES_URL      → conversion guides
 *   HBM_HOMEBREW_PATH / HBM_HOMEBREW_URL  → homebrew .json folder
 *   HBM_PARTNERED_PATH                    → homebrew-repo checkout (partnered brews)
 *
 * DEFAULTS are placeholders only — they name no real checkout. Set the actual
 * locations in Settings (persisted to hbm-config.json) or via the env vars.
 */
import type { DataSourceConfig, SourceRef } from './source.ts';
import { dirname, join } from '../fs/path.ts';

export const DEFAULT_CONFIG: DataSourceConfig = {
  data: { path: './data-sources/data' },
  schema: { path: './data-sources/schema/brew' },
  guides: { path: './guides' },
  homebrew: { path: './data-sources/homebrew' },
  // Deliberately unset: partnered content is opt-in.
  partnered: {},
};

type EnvLike = Record<string, string | undefined>;

/** Build a SourceRef from a `*_PATH` / `*_URL` env pair, or fall back. */
function refFromEnv(env: EnvLike, key: string, fallback: SourceRef): SourceRef {
  const url = env[`HBM_${key}_URL`];
  const path = env[`HBM_${key}_PATH`];
  if (url) return { url };
  if (path) return { path };
  return fallback;
}

/** Resolve the active config from environment overrides layered on the defaults. */
export function loadConfig(
  env: EnvLike = typeof process !== 'undefined' ? process.env : {},
): DataSourceConfig {
  return {
    data: refFromEnv(env, 'DATA', DEFAULT_CONFIG.data),
    schema: refFromEnv(env, 'SCHEMA', DEFAULT_CONFIG.schema),
    guides: refFromEnv(env, 'GUIDES', DEFAULT_CONFIG.guides),
    homebrew: refFromEnv(env, 'HOMEBREW', DEFAULT_CONFIG.homebrew),
    partnered: refFromEnv(env, 'PARTNERED', DEFAULT_CONFIG.partnered ?? {}),
  };
}

/** The git repos setup clones. `siteImages` and `images` are optional. */
// 'bridge' is off while the module is bundled in this repo.
export type SourceRepoId =
  'tools' | 'siteImages' | 'homebrew' | 'images' | 'utils'; // | 'bridge'

export interface SourceRepo {
  url: string;
  path: string;
  /** Image repos only. False skips the download and the site loads them from GitHub. Missing means true. */
  download?: boolean;
}

export type SourceRepos = Partial<Record<SourceRepoId, SourceRepo>>;

/** Keys older configs used before the deploy lists and the Foundry install list. */
const LEGACY_APP_KEYS = [
  'foundryHomebrew',
  'deployedHomebrew',
  'deployTarget',
  'foundryUrls',
  'foundryDataPath',
] as const;
type LegacyAppKeys = Partial<
  Record<'foundryHomebrew' | 'deployedHomebrew' | 'deployTarget', string>
> & { foundryUrls?: string[]; foundryDataPath?: string };

/** Stored install shape: current (`urls`) or older single-URL (`url`). */
type StoredFoundryInstall = {
  urls?: string[];
  url?: string;
  dataPath?: string;
};

/** `hbm-config.json` as written: any subset of the config, plus keys the app doesn't own. */
export type StoredConfig = Partial<DataSourceConfig> & {
  app?: Partial<Omit<AppSettings, 'foundryInstalls'>> & {
    foundryInstalls?: StoredFoundryInstall[];
  } & LegacyAppKeys;
  repos?: Record<string, unknown>;
  sourceRepos?: SourceRepos;
  setup?: { completedAt?: string };
  [key: string]: unknown;
};

const processEnv = (): EnvLike =>
  typeof process !== 'undefined' ? process.env : {};

/** Running in the Docker image, which sets HBM_CONTAINER=1. */
export const isContainerEnv = (env: EnvLike = processEnv()): boolean =>
  env.HBM_CONTAINER === '1';

/**
 * Docker's homebrew folder: the Tools checkout's homebrew/, which Prepare
 * builds from and Publish mirrors. A folder anywhere else never goes live.
 */
export function containerHomebrewPath(stored: StoredConfig): string {
  const tools = stored.sourceRepos?.tools?.path?.trim() || '/data/repos/5e';
  return join(tools, 'homebrew');
}

/**
 * Stored overrides on top of env/defaults. Node and the desktop shell share
 * this. In Docker the homebrew folder is fixed, so an older stored one
 * (/data/config/homebrew) is ignored.
 */
export function resolveStoredConfig(
  stored: StoredConfig,
  base: DataSourceConfig = loadConfig(),
  env: EnvLike = processEnv(),
): DataSourceConfig {
  return {
    data: stored.data ?? base.data,
    schema: stored.schema ?? base.schema,
    // The guides ship with the app, so a folder stored by older versions is ignored.
    guides: base.guides,
    homebrew: isContainerEnv(env)
      ? { path: containerHomebrewPath(stored) }
      : (stored.homebrew ?? base.homebrew),
    partnered: stored.partnered ?? base.partnered ?? {},
  };
}

/** Human-readable summary of a SourceRef, for Settings/diagnostics. */
export const describeRef = (ref: SourceRef): string =>
  ref.url ?? ref.path ?? '(unset)';

/** The sources the app cannot run without; `partnered` is opt-in. */
const REQUIRED_REFS = ['data', 'schema', 'guides', 'homebrew'] as const;

/**
 * True if every source is URL-based (⇒ a browser HttpDataSource can serve it).
 *
 * Checks the required refs by name rather than sweeping `Object.values`: the
 * optional `partnered` ref is normally unset, and an unset ref is not a path —
 * counting it as one would strand every all-URL config on the Fs adapter.
 */
export const isAllUrls = (cfg: DataSourceConfig): boolean =>
  REQUIRED_REFS.every((k) => !!cfg[k]?.url && !cfg[k]?.path) &&
  !cfg.partnered?.path;

/** Interpret a Settings text input as a SourceRef: `http(s)://…` → url, else path. Empty → {}. */
export function parseSourceInput(value: string): SourceRef {
  const v = value.trim();
  if (!v) return {};
  return /^https?:\/\//i.test(v) ? { url: v } : { path: v };
}

// --- app settings (link targets, not data sources) ---------------------------

/** One Foundry VTT install: a data folder (optional) and the URLs that reach it. */
export interface FoundryInstall {
  /** Base URLs (e.g. local + public, or main + test port). Linked from the Dashboard, and allowed to use the bridge. */
  urls: string[];
  /**
   * Its user data folder or Data folder; the bundled bridge module deploys
   * into its modules/ folder. Empty when the app can't reach it.
   */
  dataPath: string;
}

/** Non-data-source settings: outbound link targets and Foundry integration. */
export interface AppSettings {
  /** Base URL of a site instance — where content links (shop items, …) resolve. */
  toolsUrl: string;
  /**
   * The site is only reachable on your own network, so prompts for a chat
   * model link the guides on GitHub instead of on the site.
   */
  siteLocalOnly: boolean;
  /**
   * Foundry VTT integration is in use. Off hides every Foundry view and makes
   * the bridge refuse worlds; the saved installs stay for turning it back on.
   */
  foundryEnabled: boolean;
  /** Foundry VTT installs, each with its data folder and one or more URLs. */
  foundryInstalls: FoundryInstall[];
  /**
   * Export to Foundry: a Compendium sidebar folder every book's folder goes
   * in ("Homebrew Manager"). Empty: each book's folder at the top level.
   */
  foundryParentFolder: string;
  /** Export to Foundry: colour each book's sidebar folder and the spell-level folders. */
  foundryFolderColors: boolean;
  /** Folders that receive the whole site on deploy. */
  siteDeployFolders: string[];
  /** Folders that receive homebrew files on deploy (Foundry, a live site's homebrew/). */
  homebrewDeployFolders: string[];
  /** Brew source code for the exported shop book. Schema requires >= 6 chars. */
  shopBookSource: string;
  /** Title of the exported shop book, shown in the site nav. */
  shopBookName: string;
  /**
   * Who a book converted with Build New Source credits as its converters
   * (`_meta.sources[].convertedBy`). Empty: no one, the file names only its
   * authors.
   */
  convertedBy: string[];
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  toolsUrl: '',
  siteLocalOnly: false,
  foundryEnabled: true,
  foundryInstalls: [],
  foundryParentFolder: '',
  foundryFolderColors: true,
  siteDeployFolders: [],
  homebrewDeployFolders: [],
  shopBookSource: 'HBMShops',
  shopBookName: 'Shops',
  convertedBy: [],
};

/** Split a comma- or newline-separated URL list into trimmed, non-empty entries. */
export const parseUrlList = (value: string): string[] =>
  value
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Strip a trailing slash so `${base}/items.html#…` composes cleanly. */
export const trimBaseUrl = (url: string): string =>
  url.trim().replace(/\/+$/, '');

/** The URLs of every install that has any: the bridge allowlist and Dashboard links. */
export const foundryUrls = (
  app: Pick<AppSettings, 'foundryInstalls'>,
): string[] => [
  ...new Set(
    app.foundryInstalls
      .flatMap((i) => i.urls.map((u) => u.trim()))
      .filter(Boolean),
  ),
];

/**
 * Installs from the older URL list and single data folder. The folder can't
 * be matched to a URL, so it goes on the first one, or on an install of its
 * own when there are no URLs.
 */
export function legacyFoundryInstalls(
  urls: string[] = [],
  dataPath = '',
): FoundryInstall[] {
  const installs: FoundryInstall[] = urls
    .map((u) => u.trim())
    .filter(Boolean)
    .map((url) => ({ urls: [url], dataPath: '' }));
  const data = dataPath.trim();
  if (data) {
    if (installs.length) installs[0].dataPath = data;
    else installs.push({ urls: [], dataPath: data });
  }
  return installs;
}

/**
 * Normalize installs: accept either `urls` or the older single `url`, trim and
 * deduplicate URLs, drop blank rows, and merge rows sharing a data folder into
 * a single install (combining their URLs in order).
 */
export function cleanFoundryInstalls(
  installs: StoredFoundryInstall[],
): FoundryInstall[] {
  const out: FoundryInstall[] = [];
  const byDataPath = new Map<string, FoundryInstall>();
  for (const raw of installs) {
    const rawUrls = Array.isArray(raw.urls)
      ? raw.urls.flatMap(parseUrlList)
      : parseUrlList(raw.url ?? '');
    const urls = [...new Set(rawUrls.map(trimBaseUrl).filter(Boolean))];
    const dataPath = (raw.dataPath ?? '').trim();
    if (!urls.length && !dataPath) continue;
    const existing = dataPath ? byDataPath.get(dataPath) : undefined;
    if (existing) {
      for (const u of urls) {
        if (!existing.urls.includes(u)) existing.urls.push(u);
      }
    } else {
      const entry: FoundryInstall = { urls, dataPath };
      out.push(entry);
      if (dataPath) byDataPath.set(dataPath, entry);
    }
  }
  return out;
}

/**
 * Resolve app settings from environment overrides layered on the defaults.
 *   HBM_TOOLS_URL          → toolsUrl
 *   HBM_FOUNDRY_URLS       → foundryInstalls (comma-separated URLs)
 *   HBM_FOUNDRY_DATA       → foundryInstalls (the first one's data folder)
 *   HBM_FOUNDRY_HOMEBREW   → homebrewDeployFolders (with the next one)
 *   HBM_DEPLOYED_HOMEBREW  → homebrewDeployFolders
 *   HBM_SHOP_BOOK_SOURCE   → shopBookSource
 *   HBM_SHOP_BOOK_NAME     → shopBookName
 */
export function loadAppSettings(
  env: EnvLike = typeof process !== 'undefined' ? process.env : {},
): AppSettings {
  return {
    toolsUrl: env.HBM_TOOLS_URL ?? DEFAULT_APP_SETTINGS.toolsUrl,
    siteLocalOnly: DEFAULT_APP_SETTINGS.siteLocalOnly,
    foundryEnabled: DEFAULT_APP_SETTINGS.foundryEnabled,
    foundryInstalls: legacyFoundryInstalls(
      parseUrlList(env.HBM_FOUNDRY_URLS ?? ''),
      env.HBM_FOUNDRY_DATA ?? '',
    ),
    foundryParentFolder: DEFAULT_APP_SETTINGS.foundryParentFolder,
    foundryFolderColors: DEFAULT_APP_SETTINGS.foundryFolderColors,
    siteDeployFolders: DEFAULT_APP_SETTINGS.siteDeployFolders,
    homebrewDeployFolders: nonEmpty([
      env.HBM_FOUNDRY_HOMEBREW,
      env.HBM_DEPLOYED_HOMEBREW,
    ]),
    shopBookSource:
      env.HBM_SHOP_BOOK_SOURCE ?? DEFAULT_APP_SETTINGS.shopBookSource,
    shopBookName: env.HBM_SHOP_BOOK_NAME ?? DEFAULT_APP_SETTINGS.shopBookName,
    convertedBy: DEFAULT_APP_SETTINGS.convertedBy,
  };
}

const nonEmpty = (values: (string | undefined)[]): string[] =>
  values.map((v) => (v ?? '').trim()).filter(Boolean);

/** The site list an older config implies: its deploy target, else the deployed homebrew's parent. */
function legacySiteFolders(stored: LegacyAppKeys): string[] | undefined {
  if (stored.deployTarget?.trim()) return [stored.deployTarget.trim()];
  if (stored.deployedHomebrew?.trim())
    return [dirname(stored.deployedHomebrew.trim())];
  return undefined;
}

function legacyHomebrewFolders(stored: LegacyAppKeys): string[] | undefined {
  const list = nonEmpty([stored.foundryHomebrew, stored.deployedHomebrew]);
  return list.length ? list : undefined;
}

/** The installs an older config's URL list and data folder imply; each falls back to `base`. */
function storedLegacyInstalls(
  stored: LegacyAppKeys,
  base: AppSettings,
): FoundryInstall[] | undefined {
  if (stored.foundryUrls === undefined && stored.foundryDataPath === undefined)
    return undefined;
  return legacyFoundryInstalls(
    stored.foundryUrls ?? foundryUrls(base),
    stored.foundryDataPath ??
      base.foundryInstalls.find((i) => i.dataPath)?.dataPath ??
      '',
  );
}

/** Stored `app` overrides on top of env/defaults. Older keys fill the lists. */
export function resolveStoredAppSettings(
  stored: Partial<Omit<AppSettings, 'foundryInstalls'>> & {
    foundryInstalls?: StoredFoundryInstall[];
  } & LegacyAppKeys = {},
  base: AppSettings = loadAppSettings(),
): AppSettings {
  return {
    toolsUrl: stored.toolsUrl ?? base.toolsUrl,
    siteLocalOnly: stored.siteLocalOnly ?? base.siteLocalOnly,
    foundryEnabled: stored.foundryEnabled ?? base.foundryEnabled,
    foundryInstalls: stored.foundryInstalls
      ? cleanFoundryInstalls(stored.foundryInstalls)
      : (storedLegacyInstalls(stored, base) ?? base.foundryInstalls),
    foundryParentFolder: stored.foundryParentFolder ?? base.foundryParentFolder,
    foundryFolderColors: stored.foundryFolderColors ?? base.foundryFolderColors,
    siteDeployFolders:
      stored.siteDeployFolders ??
      legacySiteFolders(stored) ??
      base.siteDeployFolders,
    homebrewDeployFolders:
      stored.homebrewDeployFolders ??
      legacyHomebrewFolders(stored) ??
      base.homebrewDeployFolders,
    shopBookSource: stored.shopBookSource ?? base.shopBookSource,
    shopBookName: stored.shopBookName ?? base.shopBookName,
    convertedBy: stored.convertedBy ?? base.convertedBy,
  };
}

/**
 * A Settings save over what's stored. Keys Settings doesn't own (`repos`, which
 * the Rust side writes) survive, and so do app fields the form leaves out.
 * Saving app settings drops the older keys the lists replaced.
 */
export function mergeStoredConfig(
  current: StoredConfig,
  cfg: Partial<DataSourceConfig>,
  app?: AppSettings,
  extra: Pick<StoredConfig, 'sourceRepos' | 'setup'> = {},
): StoredConfig {
  let nextApp = current.app;
  if (app) {
    const kept: Record<string, unknown> = { ...(current.app ?? {}) };
    for (const key of LEGACY_APP_KEYS) delete kept[key];
    nextApp = { ...kept, ...app };
  }
  // Drop the guides folder older versions stored; the app supplies it now.
  const { guides: _old, ...kept } = current;
  const { guides: _new, ...rest } = cfg;
  return { ...kept, ...rest, ...extra, app: nextApp };
}

/** hbm-config.json as written to disk: 2-space JSON and a final newline. */
export const serializeStoredConfig = (stored: StoredConfig): string =>
  `${JSON.stringify(stored, null, 2)}\n`;
