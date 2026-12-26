/**
 * lib/services/foundry-module-export.ts — write a book's module.json into
 * Foundry's Data/modules, for "Export as module" (route (b),
 * docs/intake/COMPENDIUM-FOLDERS.md).
 *
 * INTENT
 *   Only module.json is written: the GM enables the module and reloads,
 *   Foundry makes the declared packs empty, and the bridge fills them live.
 *   The Data folder is the one the bridge deploys to (bridge-deploy.ts): the
 *   saved Foundry install whose URL is the connected world's origin, or the
 *   only saved one.
 *
 * SAFETY
 *   A request can only write `<Data>/modules/<id>/module.json`, for an id
 *   (and, in the packs an export writes, paths) of plain slugs, and never over a module.json the manager
 *   didn't make for the same book (`flags["foundry-homebrew-bridge"].book`).
 *   Pack folders are left to Foundry.
 */
import { fs, path } from '#lib/fs/index.ts';
import type { FoundryInstall } from '#lib/data/index.ts';
import { toOrigin } from '#lib/engine/foundry/connection-test.ts';
import {
  isSemver,
  MODULE_FLAG,
  moduleJsonText,
  packKey,
  type ModuleJson,
} from '#lib/engine/foundry/module-json.ts';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DOCUMENT_NAMES = new Set(['Item', 'Actor', 'JournalEntry', 'RollTable']);
/** Never a book module's id: Foundry's and the bridge's own folders. */
const RESERVED = new Set(['foundry-homebrew-bridge', 'dnd5e', 'world', 'core']);

/** This book's module, found by the manager's mark wherever its folder is. */
export interface BookModuleOwn {
  id: string;
  /** `<Data>/modules/<id>`. */
  target: string;
  /** Its module.json, parsed. */
  existing: Record<string, unknown>;
}

export interface BookModuleLookup {
  /** `<Data>/modules`. */
  modulesDir: string;
  /** The book's module from an earlier export, or null: its id is locked. */
  own: BookModuleOwn | null;
  /** With an `id` asked about: a folder of that id holds something else
   * (another module, or a module.json that won't parse). */
  taken: boolean;
}

export interface BookModuleWritten {
  target: string;
  file: string;
  /** The folder was new. */
  created: boolean;
  /** module.json changed: a world that already has the module must reload. */
  changed: boolean;
}

/** The saved install a world at `origin` runs in, else the only saved one. */
export function pickDataPath(
  installs: FoundryInstall[],
  origin?: string | null,
): string {
  const withData = installs.filter((i) => i.dataPath.trim());
  const wanted = origin ? toOrigin(origin) : null;
  const match = wanted
    ? withData.filter((i) => i.urls.some((u) => toOrigin(u) === wanted))
    : [];
  const paths = [
    ...new Set((match.length ? match : withData).map((i) => i.dataPath.trim())),
  ];
  if (paths.length === 1) return paths[0];
  throw new Error(
    paths.length
      ? `Several Foundry installs are saved and none has this world's URL (${origin ?? 'unknown'}). Add the URL to its install in Settings.`
      : 'No Foundry data folder is saved. Set one in Settings → Foundry installs.',
  );
}

/** The book module's problems: an id or pack Foundry or this writer won't
 * take. A pack the creator added (scenes, macros) is theirs, so it isn't
 * checked. */
export function moduleProblems(module: ModuleJson): string[] {
  const out: string[] = [];
  if (!SLUG.test(module?.id ?? '') || RESERVED.has(module.id))
    out.push(`"${module?.id}" can't be a module id.`);
  if (!isSemver(String(module?.version ?? '')))
    out.push(`"${module?.version}" isn't a version like 1.0.0.`);
  if (!module?.flags || !(module.flags as Record<string, unknown>)[MODULE_FLAG])
    out.push('The module.json has no Homebrew Manager mark.');
  for (const p of (module?.packs ?? []).filter((p) => packKey(p))) {
    if (!SLUG.test(p.name) || p.path !== `packs/${p.name}`)
      out.push(`Pack "${p.name}" needs a plain name and the path packs/<name>.`);
    if (!DOCUMENT_NAMES.has(p.type))
      out.push(`Pack "${p.name}" holds ${p.type}, which an export never writes.`);
  }
  return out;
}

const bookOf = (json: unknown): unknown => {
  const flags = (json as { flags?: Record<string, unknown> })?.flags;
  return (flags?.[MODULE_FLAG] as { book?: unknown } | undefined)?.book;
};

/** A module.json, parsed; null when there is none, 'unreadable' when it
 * won't parse. */
async function readModuleJson(
  dir: string,
): Promise<Record<string, unknown> | 'unreadable' | null> {
  const file = path.join(dir, 'module.json');
  if (!(await fs().exists(file))) return null;
  try {
    const json = JSON.parse(await fs().readText(file));
    return json && typeof json === 'object' ? json : 'unreadable';
  } catch {
    return 'unreadable';
  }
}

/**
 * The book's module in `modulesDir` (the folder whose module.json carries
 * the manager's mark for `book`), and, with `id`, whether that folder name
 * is taken by something else.
 */
export async function lookupBookModuleIn(
  modulesDir: string,
  book: string,
  id?: string,
): Promise<BookModuleLookup> {
  if (id !== undefined && (!SLUG.test(id) || RESERVED.has(id)))
    throw new Error(`"${id}" can't be a module id.`);
  let own: BookModuleOwn | null = null;
  // The id asked about first: the common case is the default id.
  const names = (await fs().readDir(modulesDir))
    .filter((e) => e.isDirectory && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort((a, b) => Number(b === id) - Number(a === id));
  let taken = false;
  for (const name of names) {
    const json = await readModuleJson(path.join(modulesDir, name));
    const mine = json !== null && json !== 'unreadable' && bookOf(json) === book;
    if (mine && !own)
      own = { id: name, target: path.join(modulesDir, name), existing: json };
    if (name === id && !mine) taken = true;
  }
  return { modulesDir, own, taken };
}

/** Write `module` into `<modulesDir>/<id>/module.json`. Refused: a folder
 * holding something else, and a new id for a book that has a module. Unchanged
 * text isn't rewritten. */
export async function writeBookModuleIn(
  modulesDir: string,
  module: ModuleJson,
): Promise<BookModuleWritten> {
  const problems = moduleProblems(module);
  if (problems.length) throw new Error(problems.join(' '));
  const book = String(bookOf(module) ?? '');
  const found = await lookupBookModuleIn(modulesDir, book, module.id);
  const target = path.join(modulesDir, module.id);
  if (found.own && found.own.id !== module.id)
    throw new Error(
      `This book's module is ${found.own.id} (${found.own.target}); its id can't change.`,
    );
  if (found.taken)
    throw new Error(
      `${target} holds a module the Homebrew Manager didn't make for this book, so it won't be overwritten.`,
    );
  const file = path.join(target, 'module.json');
  const text = moduleJsonText(module);
  const created = !(await fs().exists(target));
  const before = found.own ? await fs().readText(file).catch(() => '') : '';
  if (before === text) return { target, file, created: false, changed: false };
  await fs().mkdir(target);
  await fs().writeText(file, text);
  return { target, file, created, changed: true };
}

/** `<Data>/modules` of the install a world at `origin` runs in. */
export async function bookModulesDir(origin?: string | null): Promise<string> {
  const { configProvider } = await import('./config.ts');
  const { findModulesDir } = await import('./bridge-deploy.ts');
  const { resolveLocalDir } = await import('./homebrew-deploy.ts');
  const installs = configProvider()
    .effectiveAppSettings()
    .foundryInstalls.map((i) => ({
      urls: i.urls.map((u) => u.trim()).filter(Boolean),
      dataPath: i.dataPath.trim(),
    }));
  const data = pickDataPath(installs, origin);
  const dir = await findModulesDir(resolveLocalDir(data));
  if (!dir)
    throw new Error(
      `No modules folder in ${data}. Point the install at Foundry's user data folder or its Data folder.`,
    );
  return dir;
}

/** The book's module, in the world's install (`lookupBookModuleIn`). */
export async function lookupBookModule(
  origin: string | null | undefined,
  book: string,
  id?: string,
): Promise<BookModuleLookup> {
  return lookupBookModuleIn(await bookModulesDir(origin), book, id);
}

/** Write the book module's module.json into the world's install. */
export async function writeBookModule(
  origin: string | null | undefined,
  module: ModuleJson,
): Promise<BookModuleWritten> {
  return writeBookModuleIn(await bookModulesDir(origin), module);
}
