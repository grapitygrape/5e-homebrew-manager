/**
 * lib/prompt-client.ts — gather workspace paths, resolve published guide
 * locations, scan + lint, and copy AI fix or convert prompts
 * (engine/audit/fix-prompt.ts & convert-prompt.ts) to the clipboard.
 *
 * Shared by the Files cards and the Parser. The calls go through lib/api, so
 * they run in the desktop webview or against the dev server alike. Folder
 * paths come from Settings, resolved to absolute; the Homebrew wizard also checks
 * whether the live site's `/hbm-guides/manifest.json` matches the local guides
 * and falls back to GitHub release copies or ask-for-files.
 */
import {
  fetchPublishedGuidesManifest,
  getCapabilities,
  getGuide,
  getLocalGuidesHash,
  getReposOverview,
  getSettings,
  isTauri,
  lintFile,
  lintText,
  readHomebrewFile,
  validateFile,
  type SettingsStatus,
  type SettingsView,
} from '#lib/api/index.ts';
import {
  buildConvertPrompt,
  buildFixPrompt,
  guidesForTypes,
  META_DOC,
  resolveGuideSources,
  scopeFixIssues,
  type ConvertPromptPaths,
  type FixPrompt,
  type FixPromptInput,
  type FixScope,
  type ManifestFetchResult,
  type ResolvedGuideSources,
} from '#lib/engine/audit/index.ts';
import type { EntityIssues } from '#lib/services/validate-service.ts';
import { deployRun } from '#lib/state/deploy-run.svelte.ts';
import { copyText } from '#lib/clipboard.ts';

export interface FixPromptSource {
  file: string;
  /** Parsed document; read from the homebrew folder when omitted. */
  doc?: Record<string, unknown>;
  /** Editor text, so lint sees unsaved changes. */
  raw?: string;
  /** True when `file` is in the homebrew folder, so its path is known. */
  inHomebrew?: boolean;
  /** The full schema's errors, in place of the quick property checks, when the caller has them. */
  schema?: {
    entities: { type: string; entityIdx: number; name: string; message: string }[];
    /** Outside any entity. */
    file: string[];
  };
  /** Only this entity, or this one issue of it; file-level problems are left out. */
  only?: FixScope;
}

/** The full schema's errors laid over the quick checks'; the link issues stay. */
function withSchema(
  issues: EntityIssues[],
  schema: NonNullable<FixPromptSource['schema']>,
): EntityIssues[] {
  const out = new Map(
    issues.map((e) => [
      `${e.type}:${e.entityIdx}`,
      { ...e, schemaErrors: [], schemaWarnings: [] } as EntityIssues,
    ]),
  );
  for (const { type, entityIdx, name, message } of schema.entities) {
    const key = `${type}:${entityIdx}`;
    if (!out.has(key))
      out.set(key, {
        type,
        entityIdx,
        name,
        schemaErrors: [],
        schemaWarnings: [],
        linkErrors: [],
        linkWarnings: [],
      });
    out.get(key)!.schemaErrors.push({ message, html: message });
  }
  return [...out.values()];
}

export interface ConvertPromptSource {
  /** The text to convert. */
  source: string;
  file: string;
  /** True when `file` is in the homebrew folder, so its path is known. */
  inHomebrew: boolean;
  doc: Record<string, unknown> | null;
  /** Pictures of the content, sent beside the prompt. */
  images?: number;
}

export interface ConvertPromptResult {
  text: string;
  statusLabel: string;
  warnings: string[];
}

// Session cache for the live site's manifest.json, keyed by
// `(toolsUrl, deployRun.finishedId)`. Network errors expire quickly so a
// transient blip recovers on the next copy without restarting the app.
const ERROR_RETRY_TTL_MS = 30_000;
let manifestCache: {
  key: string;
  at: number;
  result: ManifestFetchResult;
} | null = null;

export function clearPublishedGuidesCache(): void {
  manifestCache = null;
}

async function cachedManifestFetch(
  toolsUrl: string,
): Promise<ManifestFetchResult> {
  const key = `${toolsUrl.trim().replace(/\/+$/, '')}\0${deployRun.finishedId}`;
  const now = Date.now();
  if (manifestCache && manifestCache.key === key) {
    const expired =
      manifestCache.result.state === 'error' &&
      now - manifestCache.at >= ERROR_RETRY_TTL_MS;
    if (!expired) return manifestCache.result;
  }
  let result: ManifestFetchResult;
  try {
    result = await fetchPublishedGuidesManifest();
  } catch (err) {
    result = {
      state: 'error',
      url: toolsUrl.trim().replace(/\/+$/, ''),
      message: err instanceof Error ? err.message : 'Request failed',
    };
  }
  manifestCache = { key, at: now, result };
  return result;
}

/** The schema version is a nice-to-have; the desktop shell or hm-backend knows it. */
export async function utilsVersion(): Promise<string | null> {
  if (!isTauri()) {
    const caps = await getCapabilities().catch(() => null);
    if (!caps?.repos) return null;
  }
  try {
    return (await getReposOverview()).schemaSync.actualUtilsVersion;
  } catch {
    return null;
  }
}

type Status = SettingsStatus[keyof SettingsStatus];
const where = (s: Status): string | undefined =>
  s.kind === 'path'
    ? (s.resolved ?? s.value)
    : s.kind === 'url'
      ? s.value
      : undefined;

function pathsFromSettings(settings: SettingsView | null): ConvertPromptPaths {
  if (!settings) return {};
  const { status } = settings;
  return {
    guides: where(status.guides),
    data: where(status.data),
    homebrew: where(status.homebrew),
    schema: where(status.schema),
  };
}

/** The configured folders, absolute; empty when Settings can't be read. */
export async function folderPaths(): Promise<ConvertPromptPaths> {
  try {
    return pathsFromSettings(await getSettings());
  } catch {
    return {};
  }
}

/**
 * Resolve folder paths plus the published/GitHub/ask guide and schema sources
 * for the Homebrew wizard prompt.
 */
export async function publishedLocations(
  schemaVersion: string | null,
): Promise<{ paths: ConvertPromptPaths; resolved: ResolvedGuideSources }> {
  const settings = await getSettings().catch(() => null);
  const paths = pathsFromSettings(settings);
  const toolsUrl = settings?.app.toolsUrl ?? '';
  const siteLocalOnly = settings?.app.siteLocalOnly ?? false;
  const utilsRepoUrl = settings?.repos.utils?.url ?? null;

  const [localGuidesHash, manifestResult] = await Promise.all([
    getLocalGuidesHash().catch(() => null),
    // No point asking a site the model can't reach anyway.
    siteLocalOnly
      ? ({ state: 'skipped', reason: 'local-only' } as const)
      : cachedManifestFetch(toolsUrl),
  ]);

  const resolved = resolveGuideSources({
    toolsUrl,
    siteLocalOnly,
    manifestResult,
    localGuidesHash,
    bundledGuidesHash:
      typeof __BUNDLED_GUIDES_HASH__ === 'string'
        ? __BUNDLED_GUIDES_HASH__
        : '',
    appVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '',
    schemaVersion,
    utilsRepoUrl,
  });

  return {
    paths: {
      ...paths,
      guideSource: resolved.guideSource,
      schemaSource: resolved.schemaSource,
    },
    resolved,
  };
}

/** Where a homebrew-folder file lives on disk, when the folder is known. */
export function homebrewPath(
  paths: ConvertPromptPaths,
  file: string,
): string | undefined {
  const homebrew = paths.homebrew?.replace(/[\\/]+$/, '');
  return homebrew ? `${homebrew}/${file}` : undefined;
}

/** The guides' text by file name, for a prompt that carries them. */
export async function guideTexts(
  names: Iterable<string>,
): Promise<Record<string, string>> {
  const list = [...new Set(names)];
  const texts = await Promise.all(list.map((n) => getGuide(n)));
  return Object.fromEntries(list.map((n, i) => [n, texts[i]]));
}

/**
 * `attach`: put the guides the prompt names (and meta.md, which its link rule
 * cites) in the prompt itself, for an agent that can't open them.
 */
export async function makeFixPrompt(
  src: FixPromptSource,
  attach = false,
): Promise<FixPrompt> {
  const fromDisk = !src.doc;
  const doc = src.doc ?? (await readHomebrewFile(src.file));
  const [validation, check, schemaVersion, paths] = await Promise.all([
    validateFile(doc),
    (src.raw !== undefined ? lintText(src.file, src.raw) : lintFile(src.file))
      // Lint adds file-level problems; the entity problems stand without it.
      .catch(() => null),
    utilsVersion(),
    folderPaths(),
  ]);
  const issues = src.schema
    ? withSchema(validation.issues, src.schema)
    : validation.issues;
  const input: FixPromptInput = {
    file: src.file,
    filePath:
      fromDisk || src.inHomebrew ? homebrewPath(paths, src.file) : undefined,
    doc,
    issues: src.only ? scopeFixIssues(issues, src.only) : issues,
    // File-level schema errors and parse warnings (`_meta`) ride along with the lint issues.
    lint: src.only ? [] : [
      ...(src.schema?.file ?? []).map((message) => ({
        severity: 'error' as const,
        rule: 'schema',
        message,
      })),
      ...(validation.fileWarnings ?? []).map((w) => ({
        severity: 'warning' as const,
        rule: w.rule,
        message: w.message,
      })),
      ...(check?.lint.issues ?? []),
    ],
    collisions: src.only ? [] : check?.collisions,
    guidesPath: paths.guides,
    schemaVersion,
  };
  const prompt = buildFixPrompt(input);
  if (!attach || !prompt.problems) return prompt;
  // Built twice: the first pass says which guides the problems need.
  const guideText = await guideTexts([...prompt.guides, META_DOC]);
  return buildFixPrompt({ ...input, guideText });
}

/** Build the fix prompt and copy it. Resolves with the prompt for the status line. */
export async function copyFixPrompt(src: FixPromptSource): Promise<FixPrompt> {
  const prompt = await makeFixPrompt(src);
  if (prompt.problems) await copyText(prompt.text);
  return prompt;
}

/**
 * Build the convert prompt. With `types`, their guides (and meta.md) go in
 * the prompt itself, for an agent that can't open them; without, it points
 * at the guides' folder or URL.
 */
export async function makeConvertPrompt(
  src: ConvertPromptSource,
  types?: string[],
): Promise<ConvertPromptResult> {
  const schemaVersion = await utilsVersion();
  const [{ paths, resolved }, guideText] = await Promise.all([
    publishedLocations(schemaVersion),
    types ? guideTexts([...guidesForTypes(types), META_DOC]) : undefined,
  ]);
  const text = buildConvertPrompt({
    source: src.source,
    file: src.file,
    filePath: src.inHomebrew ? homebrewPath(paths, src.file) : undefined,
    doc: src.doc,
    images: src.images,
    paths,
    schemaVersion,
    guideText,
  });
  return {
    text,
    statusLabel: guideText ? 'guides in the prompt' : resolved.statusLabel,
    warnings: guideText ? [] : resolved.warnings,
  };
}

