/**
 * lib/services/guide-service.ts — the guides folder as the Guides view sees it.
 *
 * `group` is 'guide' (schema-backed conversion guide) or 'doc' (reference
 * documentation). Files docGroupFor() hides are left out.
 */
import { fs, path, readManyTextChunked } from '#lib/fs/index.ts';
import { configProvider } from './config';
import { getDataSource } from './datasource';
import {
  GUIDE_MAP,
  DOC_MAP,
  docGroupFor,
  hashGuidesFiles,
  type GuideFileContent,
} from '#lib/engine/audit/index.ts';
import { guideTitle } from '#lib/util.ts';

export interface GuideEntry {
  file: string;
  label: string;
  group: 'guide' | 'doc';
  entityType: string | null;
  arrayProp: string | null;
}

export async function listGuideEntries(): Promise<GuideEntry[]> {
  const files = await getDataSource().listGuides();
  const out: GuideEntry[] = [];
  for (const file of files) {
    const group = docGroupFor(file);
    if (group === null) continue;
    out.push({
      file,
      label: GUIDE_MAP[file]?.label ?? DOC_MAP[file]?.label ?? guideTitle(file),
      group,
      entityType: GUIDE_MAP[file]?.entityType ?? null,
      arrayProp: GUIDE_MAP[file]?.arrayProp ?? null,
    });
  }
  return out;
}

/** Raw guide markdown. Rejects when the file can't be read. */
export function readGuide(file: string): Promise<string> {
  return getDataSource().getGuide(file);
}

/** Walk every non-hidden regular file under `dir`, returning forward-slash relative paths. */
async function walkAllNonHidden(
  dir: string,
  prefix = '',
): Promise<{ rel: string; abs: string }[]> {
  let entries;
  try {
    entries = await fs().readDir(dir);
  } catch {
    return [];
  }
  const out: { rel: string; abs: string }[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory) {
      out.push(...(await walkAllNonHidden(abs, rel)));
    } else if (entry.isFile) {
      out.push({ rel, abs });
    }
  }
  return out;
}

/**
 * Compute the FNV-1a 64-bit content hash of the configured local guides folder,
 * matching Rust `published_guides::hash_guides_dir`. Returns null when guides
 * aren't configured as a readable local directory.
 */
export async function localGuidesHash(): Promise<string | null> {
  const provider = configProvider();
  const guidesRef = provider.effectiveConfig().guides;
  if (!guidesRef.path) return null;
  const dir = path.isAbsolute(guidesRef.path)
    ? guidesRef.path
    : path.resolve(provider.root(), guidesRef.path);
  const files = await walkAllNonHidden(dir);
  if (!files.length) return null;
  const contents = await readManyTextChunked(files.map((f) => f.abs));
  const pairs: GuideFileContent[] = [];
  for (let i = 0; i < files.length; i++) {
    const content = contents[i];
    if (content !== null) {
      pairs.push({ path: files[i].rel, content });
    }
  }
  return pairs.length ? hashGuidesFiles(pairs) : null;
}
