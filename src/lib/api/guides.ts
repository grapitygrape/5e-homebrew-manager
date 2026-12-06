import { backendCall, fetchOk, getJson, rpc } from './transport';
import {
  listGuideEntries,
  localGuidesHash,
  readGuide,
  type GuideEntry,
} from '#lib/services/guide-service.ts';
import type { ManifestFetchResult } from '#lib/engine/audit/index.ts';

export type { GuideEntry };

export const listGuides = (): Promise<GuideEntry[]> =>
  rpc(
    listGuideEntries,
    async () => (await getJson<{ guides: GuideEntry[] }>('/api/guides')).guides,
  );

export const getGuide = (file: string): Promise<string> =>
  rpc(
    () =>
      readGuide(file).catch(() => {
        throw new Error(`Guide not found: ${file}`);
      }),
    async () =>
      (await fetchOk(`/api/guides?file=${encodeURIComponent(file)}`)).text(),
  );

export const getLocalGuidesHash = (): Promise<string | null> =>
  rpc(
    localGuidesHash,
    async () =>
      (await getJson<{ hash: string | null }>('/api/guides?hash=1')).hash,
  );

export const fetchPublishedGuidesManifest = (): Promise<ManifestFetchResult> =>
  backendCall<ManifestFetchResult>('fetch_published_guides_manifest', {}, () =>
    getJson<ManifestFetchResult>('/api/guides/published'),
  );
