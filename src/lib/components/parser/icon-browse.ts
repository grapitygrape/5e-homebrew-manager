/**
 * components/parser/icon-browse.ts — browsing Foundry's icon index (a flat,
 * sorted list of `icons/…` paths) one folder at a time, or by search.
 */

/** The subfolder names and the files directly inside `folder`. */
export function folderView(
  icons: string[],
  folder: string,
): { folders: string[]; files: string[] } {
  const prefix = `${folder}/`;
  const folders = new Set<string>();
  const files: string[] = [];
  for (const path of icons) {
    if (!path.startsWith(prefix)) continue;
    const rest = path.slice(prefix.length);
    const slash = rest.indexOf('/');
    if (slash < 0) files.push(path);
    else folders.add(rest.slice(0, slash));
  }
  return { folders: [...folders].sort(), files };
}

/** Icons whose path holds every word of the query, in any order. */
export function searchIcons(
  icons: string[],
  query: string,
  limit = 200,
): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: string[] = [];
  for (const path of icons) {
    const hay = path.toLowerCase();
    if (words.every((w) => hay.includes(w)) && out.push(path) >= limit) break;
  }
  return out;
}

/** The folder one level up, or null at the top (`icons`). */
export function parentFolder(folder: string): string | null {
  const slash = folder.lastIndexOf('/');
  return slash < 0 ? null : folder.slice(0, slash);
}
