/**
 * lib/services/settings-service.ts — the Settings view and its save.
 *
 * INTENT
 *   The view is the effective config, app settings, and a status per source
 *   (does that folder exist?). Save turns the form's text fields into a
 *   DataSourceConfig + AppSettings, persists them through the config provider
 *   (config-store on Node, hbm-config.json via lib/fs in the desktop shell),
 *   and drops the DataSource and its caches so the change applies at once.
 */
import { fs, path } from '#lib/fs/index.ts';
import {
  SOURCE_REPOS,
  cleanFoundryInstalls,
  foundryUrls,
  isAllUrls,
  isContainerEnv,
  parseSourceInput,
  parseUrlList,
  trimBaseUrl,
} from '#lib/data/index.ts';
import type {
  AppSettings,
  DataSourceConfig,
  FoundryInstall,
  SourceRef,
  SourceRepo,
  SourceRepoId,
  SourceRepos,
} from '#lib/data/index.ts';
import { configProvider } from './config';
import { resetDataSource } from './datasource';
import { setupCompleted, setupDraft } from './setup-service';

export interface SourceStatus {
  kind: 'path' | 'url' | 'unset';
  value: string;
  /** true/false for path sources (does it exist?), null for url/unset. */
  exists: boolean | null;
  /** Absolute resolved path, for display (path sources only). */
  resolved?: string;
}

export interface SettingsStatus {
  data: SourceStatus;
  schema: SourceStatus;
  guides: SourceStatus;
  homebrew: SourceStatus;
  partnered: SourceStatus;
}

export interface SettingsView {
  config: DataSourceConfig;
  app: AppSettings;
  status: SettingsStatus;
  storePath: string;
  /** The folder holding the config: fonts, deploy scripts and content files. */
  dataFolder: string;
  allUrls: boolean;
  /** Each repo's URL and folder, as setup would start from. */
  repos: Record<SourceRepoId, SourceRepo>;
  setupCompleted: boolean;
  /** Docker: homebrew is always the Tools checkout's homebrew/, so it isn't editable. */
  homebrewFixed: boolean;
}

/**
 * The form's fields, by input name. Missing ones read as empty. The deploy
 * lists come as arrays; repos as `repo.<id>.url` / `repo.<id>.path`, and the
 * image repos' `repo.<id>.download` checkbox (present only when ticked).
 * Foundry installs come as two parallel arrays, `foundryInstallUrl` (one
 * newline- or comma-separated URL list per install) and
 * `foundryInstallDataPath`, one entry per row.
 */
export type SettingsFields = Partial<Record<string, string | string[]>>;

/** Describe a source for the Settings UI, checking path existence. */
export async function sourceStatus(
  ref: SourceRef,
  root: string = configProvider().root(),
): Promise<SourceStatus> {
  if (ref.url) return { kind: 'url', value: ref.url, exists: null };
  if (ref.path) {
    const resolved = path.isAbsolute(ref.path)
      ? ref.path
      : path.resolve(root, ref.path);
    return {
      kind: 'path',
      value: ref.path,
      exists: await fs().exists(resolved),
      resolved,
    };
  }
  return { kind: 'unset', value: '', exists: null };
}

async function buildStatus(cfg: DataSourceConfig): Promise<SettingsStatus> {
  const [data, schema, guides, homebrew, partnered] = await Promise.all([
    sourceStatus(cfg.data),
    sourceStatus(cfg.schema),
    sourceStatus(cfg.guides),
    sourceStatus(cfg.homebrew),
    sourceStatus(cfg.partnered ?? {}),
  ]);
  return { data, schema, guides, homebrew, partnered };
}

export async function settingsView(): Promise<SettingsView> {
  const provider = configProvider();
  const config = provider.effectiveConfig();
  return {
    config,
    app: provider.effectiveAppSettings(),
    status: await buildStatus(config),
    storePath: provider.storePath(),
    dataFolder: provider.root(),
    allUrls: isAllUrls(config),
    repos: setupDraft().repos,
    setupCompleted: setupCompleted(),
    homebrewFixed: isContainerEnv(),
  };
}

const asList = (value: string | string[] | undefined): string[] =>
  (Array.isArray(value) ? value : [value ?? ''])
    .map((s) => s.trim())
    .filter(Boolean);

/** Repos from `repo.<id>.*` fields; undefined when the form has none. */
function reposFromFields(fields: SettingsFields): SourceRepos | undefined {
  if (!Object.keys(fields).some((k) => k.startsWith('repo.'))) return undefined;
  const out: SourceRepos = {};
  for (const { id, downloadable } of SOURCE_REPOS) {
    const url = String(fields[`repo.${id}.url`] ?? '').trim();
    const path = String(fields[`repo.${id}.path`] ?? '').trim();
    if (!url && !path) continue;
    out[id] = { url, path };
    // An unticked checkbox sends nothing, so a missing field means false.
    if (downloadable) out[id].download = !!fields[`repo.${id}.download`];
  }
  return out;
}

/** Install rows from the parallel URL list and data folder arrays. */
function installsFromFields(fields: SettingsFields): FoundryInstall[] {
  const all = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v : v === undefined ? [] : [v];
  const urls = all(fields.foundryInstallUrl);
  const dataPaths = all(fields.foundryInstallDataPath);
  const rows = Math.max(urls.length, dataPaths.length);
  return cleanFoundryInstalls(
    Array.from({ length: rows }, (_, i) => ({
      urls: parseUrlList(urls[i] ?? ''),
      dataPath: dataPaths[i] ?? '',
    })),
  );
}

/** Parse the form. `current` supplies the fields the form no longer shows. */
export function settingsFromFields(
  fields: SettingsFields,
  current: AppSettings,
): {
  cfg: Omit<DataSourceConfig, 'guides' | 'homebrew'> & { homebrew?: SourceRef };
  app: AppSettings;
  sourceRepos?: SourceRepos;
} {
  const field = (name: string) => String(fields[name] ?? '');
  // No guides: they ship with the app rather than being a setting. In Docker
  // homebrew is fixed too, so the form has no field for it and a save skips it.
  const cfg: Omit<DataSourceConfig, 'guides' | 'homebrew'> & {
    homebrew?: SourceRef;
  } = {
    data: parseSourceInput(field('data')),
    schema: parseSourceInput(field('schema')),
    partnered: parseSourceInput(field('partnered')),
  };
  if (!isContainerEnv()) cfg.homebrew = parseSourceInput(field('homebrew'));
  const foundryEnabled = fields.foundryEnabled !== undefined;
  const app: AppSettings = {
    toolsUrl: trimBaseUrl(field('toolsUrl')),
    // Checkboxes: present ("on") when ticked, absent when not.
    siteLocalOnly: fields.siteLocalOnly !== undefined,
    foundryEnabled,
    // With Foundry off the form hides the installs, so keep the saved ones
    // for when it's turned back on.
    foundryInstalls: foundryEnabled
      ? installsFromFields(fields)
      : current.foundryInstalls,
    // Hidden with Foundry off, like the installs: keep what's saved.
    foundryParentFolder: foundryEnabled
      ? field('foundryParentFolder').trim()
      : current.foundryParentFolder,
    foundryFolderColors: foundryEnabled
      ? fields.foundryFolderColors !== undefined
      : current.foundryFolderColors,
    siteDeployFolders: asList(fields.siteDeployFolders),
    homebrewDeployFolders: asList(fields.homebrewDeployFolders),
    // The Shop view is retired, so its fields are no longer on the form; keep
    // whatever is stored rather than resetting to defaults on every save.
    shopBookSource: current.shopBookSource,
    shopBookName: current.shopBookName,
    convertedBy: field('convertedBy')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
  return { cfg, app, sourceRepos: reposFromFields(fields) };
}

/** Persist a Settings save and hot-reset the DataSource. */
export async function saveSettings(
  fields: SettingsFields,
): Promise<{ status: SettingsStatus }> {
  const provider = configProvider();
  const { cfg, app, sourceRepos } = settingsFromFields(
    fields,
    provider.effectiveAppSettings(),
  );
  await provider.save(cfg, app, sourceRepos ? { sourceRepos } : {});
  resetDataSource();
  return { status: await buildStatus(provider.effectiveConfig()) };
}

/** Turn Foundry integration on or off without touching the rest of Settings. */
export async function setFoundryEnabled(on: boolean): Promise<boolean> {
  const provider = configProvider();
  await provider.save(
    {},
    { ...provider.effectiveAppSettings(), foundryEnabled: on },
  );
  return provider.effectiveAppSettings().foundryEnabled;
}

/** Whether Foundry integration is on, without the Settings view's folder checks. */
export const foundryEnabled = (): boolean =>
  configProvider().effectiveAppSettings().foundryEnabled;

/**
 * Add a refused Foundry origin to Settings → Foundry installs, as an install
 * with no data folder: the Files view's Allow button. Only a bare http(s)
 * origin is accepted, so a junk or path-y value can't widen the allowlist.
 * Returns the saved URL list.
 */
export async function allowFoundryOrigin(value: string): Promise<string[]> {
  let origin: string;
  try {
    const url = new URL(value.trim());
    if (!/^https?:$/.test(url.protocol)) throw new Error();
    origin = url.origin;
  } catch {
    throw new Error(`Not a Foundry address: ${value}`);
  }
  const provider = configProvider();
  const app = provider.effectiveAppSettings();
  const urls = foundryUrls(app);
  const has = urls.some((u) => {
    try {
      return new URL(u).origin === origin;
    } catch {
      return false;
    }
  });
  if (has) return urls;
  const foundryInstalls = [
    ...app.foundryInstalls,
    { urls: [origin], dataPath: '' },
  ];
  await provider.save({}, { ...app, foundryInstalls });
  return foundryUrls({ foundryInstalls });
}
