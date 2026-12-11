/**
 * services/drafts-service.ts — the prose behind each Builder conversion,
 * kept in the homebrew repo at `_drafts/<brew file name>/<time>.md`.
 *
 * The folder starts with `_`, so the pipeline's homebrew walk skips it, and
 * the index and deploys only read top-level `.json` files: nothing here
 * reaches the site or Foundry. Format: engine/drafts.ts.
 */
import { fs, path } from '#lib/fs/index.ts';
import {
  draftFileName,
  draftText,
  parseDraft,
  renameInDraft,
  type Draft,
  type DraftRecord,
  type DraftRename,
} from '#lib/engine/drafts.ts';
import { safeHomebrewFilename } from './homebrew-deploy.ts';
import { repoDir } from './homebrew-library.ts';

const draftsDir = (brewFile: string) => {
  const name = safeHomebrewFilename(brewFile);
  return path.join(repoDir(), '_drafts', name.replace(/\.json$/i, ''));
};

/** Write one conversion's prose; returns the draft's file name. */
export async function writeDraft(
  brewFile: string,
  records: DraftRecord[],
  prose: string,
  now: Date = new Date(),
): Promise<string> {
  const dir = draftsDir(brewFile);
  await fs().mkdir(dir);
  // Two conversions saved in the same second each keep their own file.
  const base = draftFileName(now).replace(/\.md$/, '');
  let file = `${base}.md`;
  for (let n = 2; await fs().exists(path.join(dir, file)); n++)
    file = `${base}-${n}.md`;
  await fs().writeText(path.join(dir, file), draftText(records, prose));
  return file;
}

/** This brew's drafts, newest first; none when there's no repo or folder. */
export async function listDrafts(brewFile: string): Promise<Draft[]> {
  let dir: string;
  try {
    dir = draftsDir(brewFile);
    if (!(await fs().exists(dir))) return [];
  } catch {
    return [];
  }
  const files = (await fs().readDir(dir))
    .filter((e) => e.isFile && e.name.toLowerCase().endsWith('.md'))
    .map((e) => e.name);
  const texts = await fs().readManyText(files.map((f) => path.join(dir, f)));
  const out: Draft[] = [];
  files.forEach((file, i) => {
    const parsed = texts[i] == null ? null : parseDraft(texts[i]);
    if (parsed) out.push({ file, ...parsed });
  });
  return out.sort((a, b) => b.file.localeCompare(a.file));
}

/** Update renamed records in this brew's drafts; returns files rewritten. */
export async function renameDraftRecords(
  brewFile: string,
  renames: DraftRename[],
): Promise<number> {
  if (!renames.length) return 0;
  const dir = draftsDir(brewFile);
  let rewritten = 0;
  for (const d of await listDrafts(brewFile)) {
    const target = path.join(dir, d.file);
    const next = renameInDraft(await fs().readText(target), renames);
    if (next == null) continue;
    await fs().writeText(target, next);
    rewritten++;
  }
  return rewritten;
}
