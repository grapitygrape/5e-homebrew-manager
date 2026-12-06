/**
 * GET /api/guides/published → ManifestFetchResult
 *
 * Checks `${toolsUrl}/hbm-guides/manifest.json` from the server so the browser
 * never hits CORS and callers can never supply an arbitrary URL (SSRF-safe).
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { configProvider } from '#lib/services/config.ts';
import {
  isPublicSiteUrl,
  PUBLISHED_GUIDES_DIR,
  type ManifestFetchResult,
  type PublishedGuidesManifest,
} from '#lib/engine/audit/index.ts';

const FETCH_TIMEOUT_MS = 4000;

export const GET: RequestHandler = async () => {
  const rawUrl = configProvider().effectiveAppSettings().toolsUrl ?? '';
  const baseUrl = rawUrl.trim().replace(/\/+$/, '');

  if (!baseUrl) {
    const res: ManifestFetchResult = { state: 'skipped', reason: 'no-url' };
    return json(res);
  }

  if (!isPublicSiteUrl(baseUrl)) {
    const res: ManifestFetchResult = {
      state: 'skipped',
      reason: 'non-public',
      url: baseUrl,
    };
    return json(res);
  }

  const manifestUrl = `${baseUrl}/${PUBLISHED_GUIDES_DIR}/manifest.json`;
  try {
    const res = await fetch(manifestUrl, {
      cache: 'no-store',
      headers: { 'user-agent': '5e-homebrew-manager' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (res.status === 404 || res.status === 410) {
      const out: ManifestFetchResult = {
        state: 'missing',
        url: baseUrl,
        status: res.status,
      };
      return json(out);
    }

    if (!res.ok) {
      const out: ManifestFetchResult = {
        state: 'error',
        url: baseUrl,
        message: `HTTP ${res.status}`,
      };
      return json(out);
    }

    const parsed = (await res.json()) as Partial<PublishedGuidesManifest>;
    if (!parsed || typeof parsed.guidesHash !== 'string' || !parsed.guidesHash.trim()) {
      const out: ManifestFetchResult = {
        state: 'error',
        url: baseUrl,
        message: 'Published manifest is missing guidesHash',
      };
      return json(out);
    }

    const manifest: PublishedGuidesManifest = {
      appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : '',
      schemaVersion: parsed.schemaVersion ?? null,
      schemaFormat: parsed.schemaFormat ?? null,
      guidesHash: parsed.guidesHash,
      files: Array.isArray(parsed.files) ? parsed.files.map(String) : [],
      schemaTypes: Array.isArray(parsed.schemaTypes)
        ? parsed.schemaTypes.map(String)
        : [],
    };
    const out: ManifestFetchResult = { state: 'ok', url: baseUrl, manifest };
    return json(out);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Request failed';
    const out: ManifestFetchResult = { state: 'error', url: baseUrl, message };
    return json(out);
  }
};
