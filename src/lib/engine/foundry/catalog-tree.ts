/**
 * engine/foundry/catalog-tree.ts — Browse Foundry's list as a tree: the
 * sidebar's folders, the compendiums in them, each compendium's own folders,
 * and the documents. `treeLines` gives the lines to draw for what's open, so
 * a world of 20,000 documents draws only what is looked at. Pure.
 *
 * A module up to 1.20.0 doesn't say which folders a compendium is in: then
 * it's under its package's title, and its documents have no folders.
 */
import type { CatalogRow, CatalogSource } from './types.ts';

export interface TreeNode {
  /** Unique in the tree, and the same after a reload. */
  key: string;
  kind: 'folder' | 'pack';
  label: string;
  /** A compendium's package, when no folder above it says so. */
  note: string;
  children: TreeNode[];
  /** The documents directly in it. */
  rows: CatalogRow[];
  /** Every document in it and below. */
  all: CatalogRow[];
  /** How many documents it holds: known before they're read. */
  count: number;
}

export type TreeLine =
  | { kind: 'node'; key: string; depth: number; node: TreeNode; open: boolean }
  | { kind: 'row'; key: string; depth: number; row: CatalogRow }
  | { kind: 'more'; key: string; depth: number; node: TreeNode; left: number };

/** Documents drawn in one folder at first, and added by its Show more. */
export const PAGE_SIZE = 200;
/** Documents a filter opens by itself; what's past that stays closed, with its count. */
export const AUTO_OPEN = 400;

// "2nd Level" before "10th Level".
const { compare } = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

const newNode = (
  key: string,
  kind: TreeNode['kind'],
  label: string,
  note = '',
): TreeNode => ({
  key,
  kind,
  label,
  note,
  children: [],
  rows: [],
  all: [],
  count: 0,
});

/** The node at the end of a folder path under `into`, its folders made as needed. */
function folderAt(
  into: TreeNode,
  path: readonly string[],
  byKey: Map<string, TreeNode>,
): TreeNode {
  let at = into;
  for (const name of path) {
    const key = JSON.stringify([at.key, name]);
    let next = byKey.get(key);
    if (!next) {
      next = newNode(key, 'folder', name);
      byKey.set(key, next);
      at.children.push(next);
    }
    at = next;
  }
  return at;
}

/** Sort a node's contents, folders first, and total them. */
function settle(node: TreeNode): void {
  node.children.forEach(settle);
  node.children.sort(
    (a, b) =>
      Number(a.kind === 'pack') - Number(b.kind === 'pack') ||
      compare(a.label, b.label) ||
      compare(a.note, b.note),
  );
  node.rows.sort((a, b) => compare(a.name, b.name));
  node.all = [...node.children.flatMap((c) => c.all), ...node.rows];
  if (node.kind === 'folder')
    node.count =
      node.rows.length + node.children.reduce((n, c) => n + c.count, 0);
}

/**
 * The tree of `rows`. With `narrowed` (a filter is set) a compendium with no
 * rows is left out; without, every one is there, also before its rows are read.
 */
export function buildTree(
  sources: CatalogSource[],
  rows: CatalogRow[],
  narrowed: boolean,
): TreeNode[] {
  const bySource = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    const list = bySource.get(row.source);
    if (list) list.push(row);
    else bySource.set(row.source, [row]);
  }
  const root = newNode('', 'folder', '');
  const byKey = new Map<string, TreeNode>();
  for (const s of sources) {
    const own = bySource.get(s.collection) ?? [];
    if (narrowed && !own.length) continue;
    const world = s.collection.startsWith('world:');
    const path = s.path ?? (world ? [] : [s.packageTitle]);
    const said = path.some(
      (f) => f.toLowerCase() === s.packageTitle.toLowerCase(),
    );
    const pack = newNode(
      `pack:${s.collection}`,
      'pack',
      s.label,
      said || world ? '' : s.packageTitle,
    );
    folderAt(root, path, byKey).children.push(pack);
    for (const row of own) folderAt(pack, row.path ?? [], byKey).rows.push(row);
    pack.count = narrowed ? own.length : s.count;
  }
  settle(root);
  return root.children;
}

/**
 * The lines to draw. `open` holds what was opened or closed by hand, by key,
 * and `limits` how many documents each folder draws. With `auto`, what wasn't
 * set by hand is open until `AUTO_OPEN` documents are drawn.
 */
export function treeLines(
  roots: TreeNode[],
  {
    open,
    limits = {},
    auto = false,
  }: {
    open: Readonly<Record<string, boolean>>;
    limits?: Readonly<Record<string, number>>;
    auto?: boolean;
  },
): TreeLine[] {
  const lines: TreeLine[] = [];
  let left = AUTO_OPEN;
  const walk = (node: TreeNode, depth: number): void => {
    const isOpen = open[node.key] ?? (auto && left > 0);
    lines.push({ kind: 'node', key: node.key, depth, node, open: isOpen });
    if (!isOpen) return;
    for (const child of node.children) walk(child, depth + 1);
    const shown = node.rows.slice(0, limits[node.key] ?? PAGE_SIZE);
    left -= shown.length;
    for (const row of shown)
      lines.push({ kind: 'row', key: row.uuid, depth: depth + 1, row });
    if (node.rows.length > shown.length)
      lines.push({
        kind: 'more',
        key: `${node.key} more`,
        depth: depth + 1,
        node,
        left: node.rows.length - shown.length,
      });
  };
  for (const node of roots) walk(node, 0);
  return lines;
}

/** How many of each node's documents are ticked, by the node's key. */
export function countPicked(
  roots: TreeNode[],
  picked: ReadonlySet<string>,
): Map<string, number> {
  const counts = new Map<string, number>();
  const count = (node: TreeNode): number => {
    let n = 0;
    for (const row of node.rows) if (picked.has(row.uuid)) n++;
    for (const child of node.children) n += count(child);
    counts.set(node.key, n);
    return n;
  };
  roots.forEach(count);
  return counts;
}
