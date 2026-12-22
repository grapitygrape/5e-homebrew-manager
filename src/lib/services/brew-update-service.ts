/**
 * services/brew-update-service.ts - save what "Update from repo" made of a
 * brew (engine/brew-update.ts), and put the previous version back.
 *
 * The previous versions sit beside the brew's conversion history, at
 * `<app data>/content/intake/<brew>/previous/1.json` (the newest) to `5.json`.
 */
import { fs, path } from '#lib/fs/index.ts';
import { readHomebrewText, saveHomebrewText } from './homebrew-deploy.ts';
import {
  addToLiveFolders,
  liveFolders,
  retireFromLiveFolders,
  type LibraryResult,
} from './homebrew-library.ts';
import { intakeDir, writeAtomic } from './intake-service.ts';

const KEPT = 5;

const previousFile = (brewFile: string, n: number) =>
  path.join(intakeDir(brewFile), 'previous', `${n}.json`);

/** Refuses when the file isn't what the caller last saw: something else changed it. */
async function requireText(file: string, expected: string): Promise<void> {
  if ((await readHomebrewText(file)) !== expected)
    throw new Error(
      'The file changed in the meantime, so nothing was written. Reload the page to see it as it is now.',
    );
}

/** Replace the brew's text, keeping the one it had. */
export async function saveBrewUpdate(
  file: string,
  expected: string,
  text: string,
): Promise<void> {
  await requireText(file, expected);
  for (let n = KEPT - 1; n >= 1; n--)
    if (await fs().exists(previousFile(file, n)))
      await fs().rename(previousFile(file, n), previousFile(file, n + 1));
  await writeAtomic(previousFile(file, 1), expected);
  await saveHomebrewText(file, text);
}

/** Put back the version the last update replaced, unless the file was edited since. */
export async function undoBrewUpdate(
  file: string,
  expected: string,
): Promise<void> {
  await requireText(file, expected);
  let previous: string;
  try {
    previous = await fs().readText(previousFile(file, 1));
  } catch {
    throw new Error("The previous version isn't there any more.");
  }
  await saveHomebrewText(file, previous);
}

/**
 * Swap an unedited brew for the repo's copy under the repo's own filename: the
 * new one is added to every live folder, then the old one moves to `unused/`.
 */
export async function replaceWithRepoCopy(
  file: string,
  folder: string,
  repoFile: string,
): Promise<LibraryResult> {
  for (const { label, path: dir } of liveFolders())
    if (await fs().exists(path.join(dir, repoFile)))
      throw new Error(
        `${label} already has ${repoFile}, so nothing was changed. Remove one of the two first.`,
      );
  const added = await addToLiveFolders(folder, repoFile);
  // The old file stays until its replacement is everywhere.
  return added.errors.length ? added : retireFromLiveFolders(file);
}
