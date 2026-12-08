/**
 * engine/audit/published-guides.ts — pure source-picking, URL classification,
 * and deterministic content hashing for published conversion guides.
 *
 * INTENT
 *   The Homebrew wizard prompt wants URLs a web chat model can fetch. Guides and
 *   Schema Reference pages resolve independently along the fallback chain:
 *     1. Live site copy (`${toolsUrl}/hbm-guides/`), verified via manifest.json
 *        against the local guides hash and active schema version.
 *     2. GitHub raw copies (Manager repo at `v${appVersion}` for unmodified
 *        bundled guides; 5etools-utils at `v${schemaVersion}` for raw brew
 *        schemas).
 *     3. Ask the manager to attach the needed files before converting.
 *
 *   Both Rust (`crates/hm-core/src/published_guides.rs`) and TypeScript share
 *   the FNV-1a 64-bit `hashGuidesFiles` algorithm and URL checks, verified via
 *   a shared fixture so hashes never drift.
 */

export const DEFAULT_MANAGER_REPO = 'grapitygrape/5e-homebrew-manager';
export const DEFAULT_UTILS_REPO = 'TheGiddyLimit/5etools-utils';
export const PUBLISHED_GUIDES_DIR = 'hbm-guides';

export interface GuideFileContent {
  /** Forward-slash relative path inside the guides folder (e.g. `spell-conversion.md`). */
  path: string;
  content: string;
}

export interface PublishedGuidesManifest {
  appVersion: string;
  schemaVersion?: string | null;
  schemaFormat?: string | null;
  guidesHash: string;
  files: string[];
  schemaTypes?: string[];
}

export type ManifestFetchResult =
  | {
      state: 'skipped';
      reason: 'no-url' | 'non-public' | 'local-only';
      url?: string;
    }
  | { state: 'ok'; url: string; manifest: PublishedGuidesManifest }
  | { state: 'missing'; url: string; status: number }
  | { state: 'error'; url: string; message: string };

export type GuideSource =
  | {
      kind: 'published';
      /** Base URL of the published guides folder, e.g. `https://site.example/hbm-guides`. */
      baseUrl: string;
      /** Raw GitHub base URL to use if the model cannot reach the published site. */
      fallbackBaseUrl?: string;
      /** Human label for the fallback (e.g. `GitHub v0.8.0`). */
      fallbackLabel?: string;
    }
  | {
      kind: 'github';
      /** Raw GitHub base URL, e.g. `https://raw.githubusercontent.com/.../v0.8.0/guides`. */
      baseUrl: string;
      version: string;
    }
  | { kind: 'ask' }
  | { kind: 'local' };

export type SchemaSource =
  | {
      kind: 'published-markdown';
      /** Base URL of published schema markdown folder, e.g. `https://site.example/hbm-guides/schema`. */
      baseUrl: string;
      types: string[];
      /** Raw GitHub brew schema base URL if the model cannot reach the published site. */
      fallbackBaseUrl?: string;
      /** Human label for the fallback (e.g. `5etools-utils v0.17.40`). */
      fallbackLabel?: string;
    }
  | {
      kind: 'github-raw';
      /** Raw GitHub brew schema base URL, e.g. `https://raw.githubusercontent.com/.../v0.17.40/schema/brew`. */
      baseUrl: string;
      version: string;
    }
  | { kind: 'ask' }
  | { kind: 'local' };

export interface ResolveSourcesInput {
  /** Configured `toolsUrl` (may be empty/null). */
  toolsUrl?: string | null;
  /**
   * Settings → "only on my network": a chat model can't reach the site even
   * when its URL looks public, so skip it for GitHub without warning.
   */
  siteLocalOnly?: boolean;
  /** Outcome of fetching `${toolsUrl}/hbm-guides/manifest.json`. */
  manifestResult: ManifestFetchResult;
  /** FNV-1a 64-bit hex hash of the local guides folder, or null if unavailable. */
  localGuidesHash: string | null;
  /** Build-time FNV-1a 64-bit hex hash of the bundled release guides. */
  bundledGuidesHash: string;
  /** Running Manager version (without leading `v`, e.g. `0.8.0`). */
  appVersion: string;
  /** Active 5etools-utils version (without leading `v`, e.g. `0.17.40`), or null. */
  schemaVersion?: string | null;
  /** Configured `sourceRepos.utils.url`; defaults to `TheGiddyLimit/5etools-utils` when unset. */
  utilsRepoUrl?: string | null;
  /** Override Manager GitHub `owner/repo` (defaults to `grapitygrape/5e-homebrew-manager`). */
  managerRepo?: string;
}

export interface ResolvedGuideSources {
  guideSource: GuideSource;
  schemaSource: SchemaSource;
  /** Short source description for the Builder status line (e.g. `Guides: live site`). */
  statusLabel: string;
  /** Empty when the live copy is current; one-line explanation(s) when falling back. */
  warnings: string[];
}

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x00000100000001b3n;
const FNV_MASK = 0xffffffffffffffffn;
const UTF8 = new TextEncoder();

function fnvUpdate(hash: bigint, bytes: Uint8Array): bigint {
  let h = hash;
  for (let i = 0; i < bytes.length; i++) {
    h ^= BigInt(bytes[i]);
    h = (h * FNV_PRIME) & FNV_MASK;
  }
  return h;
}

function fnvByte(hash: bigint, byte: number): bigint {
  return ((hash ^ BigInt(byte)) * FNV_PRIME) & FNV_MASK;
}

/** True when any slash-separated segment starts with `.` (hidden file/folder). */
export function isHiddenRelativePath(relPath: string): boolean {
  return relPath
    .replace(/\\/g, '/')
    .split('/')
    .some((seg) => seg.startsWith('.'));
}

/**
 * Deterministic 64-bit FNV-1a hash (16 lowercase hex chars) over a set of
 * guides files. Matches `crates/hm-core/src/published_guides.rs::hash_guides_dir`
 * byte-for-byte:
 * - Normalizes backslashes to `/` and skips hidden segments (`.*`).
 * - Sorts paths in UTF-8 / code-point order (not locale collation).
 * - Normalizes `\r\n` to `\n` in file content so Windows & Linux match.
 * - Feeds `path\0content\0` per file.
 */
export function hashGuidesFiles(entries: readonly GuideFileContent[]): string {
  const normalized = entries
    .map((e) => ({
      path: e.path.replace(/\\/g, '/').replace(/^\/+/, ''),
      content: e.content.replace(/\r\n/g, '\n'),
    }))
    .filter((e) => e.path.length > 0 && !isHiddenRelativePath(e.path))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  let h = FNV_OFFSET;
  for (const entry of normalized) {
    h = fnvUpdate(h, UTF8.encode(entry.path));
    h = fnvByte(h, 0);
    h = fnvUpdate(h, UTF8.encode(entry.content));
    h = fnvByte(h, 0);
  }
  return h.toString(16).padStart(16, '0');
}

const PRIVATE_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.lan',
  '.localdomain',
  '.corp',
  '.home',
];

function isPrivateIpv4(a: number, b: number): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT / Tailscale
  return false;
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isPrivateIpv6(rawHost: string): boolean {
  // Strip optional brackets and zone id (`%eth0`).
  const inner = rawHost
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split('%')[0]
    .toLowerCase();
  if (inner === '::' || inner === '::1') return true;
  // IPv4-mapped IPv6 in dotted (`::ffff:192.168.1.1`) or hex (`::ffff:c0a8:101`) form.
  if (inner.startsWith('::ffff:')) {
    const rest = inner.slice('::ffff:'.length);
    const v4 = parseIpv4(rest);
    if (v4) return isPrivateIpv4(v4[0], v4[1]);
    const hexParts = rest.split(':');
    if (
      hexParts.length === 2 &&
      /^[0-9a-f]{1,4}$/.test(hexParts[0]) &&
      /^[0-9a-f]{1,4}$/.test(hexParts[1])
    ) {
      const hi = parseInt(hexParts[0], 16);
      const a = (hi >> 8) & 0xff;
      const b = hi & 0xff;
      return isPrivateIpv4(a, b);
    }
  }
  // Check first hextet for ULA (fc00::/7) and link-local (fe80::/10).
  const first = inner.split(':')[0];
  if (first && /^[0-9a-f]{1,4}$/.test(first)) {
    const val = parseInt(first, 16);
    if ((val & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((val & 0xffc0) === 0xfe80) return true; // fe80::/10
  }
  return false;
}

/**
 * True when `url` is an `http(s)` URL with a publicly routable host (not
 * localhost, loopback, RFC1918/ULA/CGNAT/link-local IP, single-label LAN host,
 * or `*.local`/`*.lan`/`*.internal`/`*.home.arpa`).
 */
export function isPublicSiteUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return false;
  if (host === 'localhost') return false;
  if (PRIVATE_HOST_SUFFIXES.some((s) => host.endsWith(s))) return false;

  // IPv6 literal (`URL.hostname` keeps brackets `[...]` in Node/browsers).
  if (host.includes(':')) {
    return !isPrivateIpv6(host);
  }

  // IPv4 literal.
  const ipv4 = parseIpv4(host);
  if (ipv4) {
    return !isPrivateIpv4(ipv4[0], ipv4[1]);
  }

  // Single-label hostnames (e.g. `nas`, `homelab`, `docker-host`) are LAN-only.
  if (!host.includes('.')) return false;

  return true;
}

/**
 * Extract `owner/repo` from a GitHub repo URL (`https://github.com/o/r(.git)`
 * or `git@github.com:o/r(.git)`), or null if the URL isn't GitHub.
 */
export function githubOwnerRepo(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  const ssh = trimmed.match(
    /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?\/?$/i,
  );
  if (ssh) return `${ssh[1]}/${ssh[2]}`;
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() !== 'github.com') return null;
    const parts = parsed.pathname
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .filter(Boolean);
    if (parts.length < 2) return null;
    const repo = parts[1].replace(/\.git$/i, '');
    if (!repo) return null;
    return `${parts[0]}/${repo}`;
  } catch {
    return null;
  }
}

function trimSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * Resolve guide and schema sources independently for the Homebrew wizard prompt.
 * Never links a stale or unverified published copy, and only uses GitHub for
 * guides when the local guides folder matches the bundled release.
 */
export function resolveGuideSources(
  input: ResolveSourcesInput,
): ResolvedGuideSources {
  const appVersion = input.appVersion.trim().replace(/^v/i, '');
  const schemaVersion = input.schemaVersion?.trim().replace(/^v/i, '') || null;
  const managerRepo = input.managerRepo || DEFAULT_MANAGER_REPO;

  const isBundledGuides =
    input.localGuidesHash !== null &&
    input.bundledGuidesHash !== '' &&
    input.localGuidesHash === input.bundledGuidesHash;

  const githubGuidesBase =
    isBundledGuides && appVersion
      ? `https://raw.githubusercontent.com/${managerRepo}/v${appVersion}/guides`
      : undefined;

  const utilsOwnerRepo = input.utilsRepoUrl?.trim()
    ? githubOwnerRepo(input.utilsRepoUrl)
    : DEFAULT_UTILS_REPO;

  const githubSchemaBase =
    schemaVersion && utilsOwnerRepo
      ? `https://raw.githubusercontent.com/${utilsOwnerRepo}/v${schemaVersion}/schema/brew`
      : undefined;

  const warnings: string[] = [];
  // A local-only site is treated as absent; it was a choice, so no warning.
  const manifestResult: ManifestFetchResult = input.siteLocalOnly
    ? { state: 'skipped', reason: 'local-only' }
    : input.manifestResult;

  // --- 1. Guides ------------------------------------------------------------
  let guideSource: GuideSource;
  let statusLabel: string;

  const publishedGuidesMatch =
    manifestResult.state === 'ok' &&
    input.localGuidesHash !== null &&
    manifestResult.manifest.guidesHash === input.localGuidesHash;

  if (publishedGuidesMatch) {
    const siteBase = trimSlash(manifestResult.url);
    guideSource = {
      kind: 'published',
      baseUrl: `${siteBase}/${PUBLISHED_GUIDES_DIR}`,
      ...(githubGuidesBase
        ? {
            fallbackBaseUrl: githubGuidesBase,
            fallbackLabel: `GitHub v${appVersion}`,
          }
        : {}),
    };
    statusLabel = 'Guides: live site';
  } else {
    // Explain why we fell past step 1 (one concise line).
    if (manifestResult.state === 'ok') {
      warnings.push(
        'The live copy is older than these guides; publish to update it.',
      );
    } else if (manifestResult.state === 'missing') {
      warnings.push(
        'No published guides were found on the live site; publish to add them.',
      );
    } else if (manifestResult.state === 'error') {
      warnings.push(
        "Couldn't reach the live site to check its published guides.",
      );
    } else if (manifestResult.reason === 'non-public') {
      warnings.push(
        "Live site URL is local or private, so chat models can't fetch published guides from it.",
      );
    } else if (manifestResult.reason === 'no-url') {
      warnings.push(
        'No live site URL is set in Settings; publish to a public site to use live guides.',
      );
    }

    if (githubGuidesBase) {
      guideSource = {
        kind: 'github',
        baseUrl: githubGuidesBase,
        version: appVersion,
      };
      statusLabel = `Guides: GitHub v${appVersion}`;
    } else {
      guideSource = { kind: 'ask' };
      statusLabel = 'Guides: ask for files';
    }
  }

  // --- 2. Schemas (resolved independently) ----------------------------------
  let schemaSource: SchemaSource;
  if (manifestResult.state === 'ok') {
    const m = manifestResult.manifest;
    const hasMarkdownTypes =
      m.schemaFormat === 'markdown' &&
      Array.isArray(m.schemaTypes) &&
      m.schemaTypes.length > 0;
    const versionMatches =
      !schemaVersion ||
      (typeof m.schemaVersion === 'string' &&
        m.schemaVersion.trim().replace(/^v/i, '') === schemaVersion);

    if (hasMarkdownTypes && versionMatches) {
      const siteBase = trimSlash(manifestResult.url);
      schemaSource = {
        kind: 'published-markdown',
        baseUrl: `${siteBase}/${PUBLISHED_GUIDES_DIR}/schema`,
        types: [...(m.schemaTypes ?? [])],
        ...(githubSchemaBase
          ? {
              fallbackBaseUrl: githubSchemaBase,
              fallbackLabel: `5etools-utils v${schemaVersion}`,
            }
          : {}),
      };
    } else {
      if (publishedGuidesMatch) {
        warnings.push(
          "The live site's schema reference doesn't match the current schema version; publish to update it.",
        );
      }
      schemaSource = githubSchemaBase
        ? {
            kind: 'github-raw',
            baseUrl: githubSchemaBase,
            version: schemaVersion!,
          }
        : { kind: 'ask' };
    }
  } else {
    schemaSource = githubSchemaBase
      ? {
          kind: 'github-raw',
          baseUrl: githubSchemaBase,
          version: schemaVersion!,
        }
      : { kind: 'ask' };
  }

  return { guideSource, schemaSource, statusLabel, warnings };
}
