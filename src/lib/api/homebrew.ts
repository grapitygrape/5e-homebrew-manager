/**
 * lib/api/homebrew.ts — working homebrew folder, library repo, and index reconciliation.
 *
 * Deploy, add, and remove report per folder; HTTP 502 responses carrying partial
 * per-folder results still resolve so callers can display every folder's outcome.
 */
import { fetchOk, getJson, postJson, putJson, rpc } from './transport';
import { getDataSource } from '#lib/services/datasource.ts';
import {
  listDrafts,
  renameDraftRecords,
  writeDraft,
} from '#lib/services/drafts-service.ts';
import type { Draft, DraftRecord, DraftRename } from '#lib/engine/drafts.ts';
import {
  listConversionRuns,
  saveConversionRun,
} from '#lib/services/conversion-runs-service.ts';
import type { ConversionRun } from '#lib/engine/conversion-runs.ts';
import {
  validateDocument,
  type DocumentValidation,
} from '#lib/services/validate-service.ts';
import type { SourceDisplay } from '#lib/data/source.ts';
import {
  resolveSources as resolveInWebview,
  type SourceDisplays,
} from '#lib/services/source-display.ts';
import {
  deployAllFromHomebrew,
  deployFromHomebrew,
  readHomebrewText as readTextInWebview,
  saveHomebrewText,
  type DeployAllResult,
  type DeployResult,
} from '#lib/services/homebrew-deploy.ts';
import {
  addToLiveFolders,
  listLibrary,
  readLibraryFile,
  repoFolderOf,
  retireFromLiveFolders,
  type LibraryEntry,
  type LibraryListing,
  type LibraryResult,
} from '#lib/services/homebrew-library.ts';
import {
  checkIndex,
  createHomebrewText,
  listHomebrewFiles as listInWebview,
  resolveMismatch,
  type HomebrewFiles,
  type IndexMismatch,
  type MismatchAction,
} from '#lib/services/homebrew-index.ts';

import {
  replaceWithRepoCopy,
  saveBrewUpdate,
  undoBrewUpdate,
} from '#lib/services/brew-update-service.ts';

export type {
  SourceDisplay,
  SourceDisplays,
  HomebrewFiles,
  DeployAllResult,
  DeployResult,
  LibraryEntry,
  LibraryListing,
  LibraryResult,
  IndexMismatch,
  MismatchAction,
};

export interface HomebrewScan {
  file: string;
  totals: DocumentValidation['totals'];
  types: DocumentValidation['types'];
}

const fileUrl = (file: string) =>
  `/api/homebrew/files/${encodeURIComponent(file)}`;

async function requestPerFolder<T>(
  url: string,
  init: RequestInit,
  resultKey: 'copied' | 'done' | 'errors',
): Promise<T> {
  const res = await fetch(url, init);
  const reply = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (res.ok || Array.isArray(reply?.[resultKey])) return reply as T;
  throw new Error(
    (reply?.message as string | undefined) ?? `HTTP ${res.status} from ${url}`,
  );
}

const postPerFolder = <T>(
  url: string,
  body: unknown,
  resultKey: 'copied' | 'done' | 'errors',
) =>
  requestPerFolder<T>(
    url,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
    resultKey,
  );

export const listHomebrewFiles = (): Promise<HomebrewFiles> =>
  rpc(listInWebview, () => getJson<HomebrewFiles>('/api/homebrew'));

export const resolveSources = (ids: string[]): Promise<SourceDisplays> =>
  rpc(
    () => resolveInWebview(ids),
    () => postJson('/api/source-display', { ids }),
  );

export const readHomebrewFile = (
  file: string,
): Promise<Record<string, unknown>> =>
  rpc(
    () => getDataSource().readHomebrew(file),
    () => getJson(fileUrl(file)),
  );

export const readHomebrewText = (file: string): Promise<string> =>
  rpc(
    () => readTextInWebview(file),
    async () => (await fetchOk(`${fileUrl(file)}?format=raw`)).text(),
  );

export const saveHomebrewFile = (
  file: string,
  text: string,
): Promise<{ path: string }> =>
  rpc(
    () => saveHomebrewText(file, text),
    () => putJson(fileUrl(file), { text }),
  );

/** Create a new working-folder brew and list it in index.json. */
export const createHomebrewFile = (
  file: string,
  text: string,
): Promise<{ path: string }> =>
  rpc(
    () => createHomebrewText(file, text),
    () => postJson(fileUrl(file), { text }),
  );

/** The homebrew-repo folder a working-folder brew came from, or null. */
export const homebrewRepoFolder = (file: string): Promise<string | null> =>
  rpc(
    () => repoFolderOf(file),
    async () =>
      (await getJson<{ folder: string | null }>(`${fileUrl(file)}/repo`))
        .folder,
  );

/** The prose drafts kept for a brew, newest first. */
export const listBrewDrafts = (file: string): Promise<Draft[]> =>
  rpc(
    () => listDrafts(file),
    async () =>
      (await getJson<{ drafts: Draft[] }>(`${fileUrl(file)}/drafts`)).drafts,
  );

/** Keep one conversion's prose; returns the draft's file name. */
export const saveBrewDraft = (
  file: string,
  records: DraftRecord[],
  prose: string,
): Promise<string> =>
  rpc(
    () => writeDraft(file, records, prose),
    async () =>
      (
        await postJson<{ file: string }>(`${fileUrl(file)}/drafts`, {
          records,
          prose,
        })
      ).file,
  );

/** Update renamed records in a brew's drafts; returns files rewritten. */
export const renameBrewDrafts = (
  file: string,
  renames: DraftRename[],
): Promise<number> =>
  rpc(
    () => renameDraftRecords(file, renames),
    async () =>
      (
        await putJson<{ rewritten: number }>(`${fileUrl(file)}/drafts`, {
          renames,
        })
      ).rewritten,
  );

/** The conversion wizard's past runs for a brew, newest first. */
export const listBrewConversions = (file: string): Promise<ConversionRun[]> =>
  rpc(
    () => listConversionRuns(file),
    async () =>
      (await getJson<{ runs: ConversionRun[] }>(`${fileUrl(file)}/conversions`))
        .runs,
  );

/** Keep one conversion wizard run, over its earlier copy. */
export const saveBrewConversion = (
  file: string,
  run: ConversionRun,
): Promise<void> =>
  rpc(
    () => saveConversionRun(file, run),
    async () => {
      await putJson(`${fileUrl(file)}/conversions`, { run });
    },
  );

export const scanHomebrewFile =(file: string): Promise<HomebrewScan> =>
  rpc(
    async () => {
      const { totals, types } = await validateDocument(
        await getDataSource().readHomebrew(file),
      );
      return { file, totals, types };
    },
    () => postJson(`${fileUrl(file)}/validate`, {}),
  );

export const deployHomebrew = (file: string): Promise<DeployResult> =>
  rpc(
    () => deployFromHomebrew(file),
    () => postPerFolder('/api/homebrew/deploy', { file }, 'copied'),
  );

export const deployAllHomebrew = (): Promise<DeployAllResult> =>
  rpc(deployAllFromHomebrew, () =>
    postPerFolder('/api/homebrew/deploy', { all: true }, 'errors'),
  );

export const listHomebrewLibrary = (): Promise<LibraryListing> =>
  rpc(listLibrary, () => getJson('/api/homebrew/library'));

export const readHomebrewLibraryFile = (
  folder: string,
  file: string,
): Promise<Record<string, unknown>> =>
  rpc(
    () => readLibraryFile(folder, file),
    () =>
      getJson(
        `/api/homebrew/library?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(file)}`,
      ),
  );

export const addHomebrewFromRepo = (
  folder: string,
  file: string,
): Promise<LibraryResult> =>
  rpc(
    () => addToLiveFolders(folder, file),
    () =>
      postPerFolder(
        '/api/homebrew/library',
        { action: 'add', folder, file },
        'done',
      ),
  );

export const retireHomebrew = (file: string): Promise<LibraryResult> =>
  rpc(
    () => retireFromLiveFolders(file),
    () => requestPerFolder(fileUrl(file), { method: 'DELETE' }, 'done'),
  );

/** Replace a brew's text with its update, keeping the version it had. */
export const saveHomebrewUpdate = (
  file: string,
  expected: string,
  text: string,
): Promise<void> =>
  rpc(
    () => saveBrewUpdate(file, expected, text),
    async () => {
      await postJson(`${fileUrl(file)}/update`, {
        action: 'save',
        expected,
        text,
      });
    },
  );

/** Put back the version the last update replaced. */
export const undoHomebrewUpdate = (
  file: string,
  expected: string,
): Promise<void> =>
  rpc(
    () => undoBrewUpdate(file, expected),
    async () => {
      await postJson(`${fileUrl(file)}/update`, { action: 'undo', expected });
    },
  );

/** Swap an unedited brew for the repo's copy, which has another filename. */
export const replaceHomebrewWithRepoCopy = (
  file: string,
  folder: string,
  repoFile: string,
): Promise<LibraryResult> =>
  rpc(
    () => replaceWithRepoCopy(file, folder, repoFile),
    () =>
      postPerFolder(
        `${fileUrl(file)}/update`,
        { action: 'replace', folder, repoFile },
        'done',
      ),
  );

export const getIndexMismatch = (): Promise<IndexMismatch> =>
  rpc(checkIndex, () => getJson('/api/homebrew/index'));

export const resolveIndexMismatch = (
  action: MismatchAction,
  file: string,
): Promise<void> =>
  rpc(
    () => resolveMismatch(action, file),
    async () => {
      await postJson('/api/homebrew/index', { action, file });
    },
  );
