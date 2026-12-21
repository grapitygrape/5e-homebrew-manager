/**
 * Read, save, and deploy homebrew JSON files from the working folder.
 *
 * - Raw text read/save (for the Parser) preserves the file's own formatting
 *   (site brews are tab-indented) and refuses invalid JSON.
 * - Deploy copies one or every brew into each configured homebrew deploy
 *   folder (Foundry, a live site's homebrew/, …), overwriting.
 *
 * FOUNDRY'S index.json
 *   Neptunium's "Use index.json for Local Homebrew" loads only what the
 *   folder's index.json lists, and players without file browser rights can't
 *   load anything without one. So each deploy into a folder under Foundry's
 *   Data folder rewrites its index from the brews in it. content-blocklist.json
 *   is still copied there for reference but stays out of the index: Neptunium
 *   would only merge it in (never remove), and Deploy on the Blocklist page
 *   sets the world's blocklist directly. A site's homebrew/ index lists files
 *   the site should load and is managed elsewhere (homebrew-library.ts).
 */
import { fs, path } from '#lib/fs/index.ts';
import {
  IGNORED_HOMEBREW,
  siteHomebrewFolders,
  type AppSettings,
} from '#lib/data/index.ts';
import { foundryDataRelative } from '#lib/engine/foundry/neptunium-settings.ts';
import { configProvider } from './config';
import { priceDocument } from '#lib/engine/item-prices.ts';
import type { ItemPrice, RarityPricing } from '#lib/engine/item-prices.ts';
import { loadItemPrices } from './item-prices-service';
import { intakeOverlayFor, loadIntakeOverlay } from './intake-service';
import {
  applyIntakeOverlay,
  type IntakeOverlay,
} from '#lib/engine/intake/overlay.ts';

export interface DeployDestination {
  label: string;
  path: string;
  /**
   * A site folder's own homebrew/. Publish makes it, so before the first
   * Publish it may not exist yet; it's created as long as the site folder is.
   */
  create?: boolean;
}

export interface DeployResult {
  copied: string[];
  errors: { label: string; path: string; message: string }[];
  /** What the copies went without, one line each. None on a normal deploy. */
  warnings: string[];
}

/** A configured local folder path, or null if unset / an http(s) URL. */
export function localDeployPath(
  value: string | undefined | null,
): string | null {
  const v = (value ?? '').trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return null;
  return v;
}

/** Destinations the Files page can deploy to: each local homebrew deploy folder. */
export function deployTargets(
  app: Pick<AppSettings, 'homebrewDeployFolders'>,
): DeployDestination[] {
  return app.homebrewDeployFolders
    .map(localDeployPath)
    .filter((p): p is string => p !== null)
    .map((p) => ({ label: p, path: p }));
}

/** Resolve a possibly-relative local folder against the config root. */
export function resolveLocalDir(
  value: string,
  rootDir: string = configProvider().root(),
): string {
  return path.isAbsolute(value) ? value : path.resolve(rootDir, value);
}

/** Bare `.json` filename only — no directories, no traversal. */
export function safeHomebrewFilename(file: string): string {
  const name = (file ?? '').trim();
  if (!name || name !== path.basename(name)) {
    throw new Error('Invalid filename');
  }
  if (name.includes('..') || name.includes('/') || name.includes('\\')) {
    throw new Error('Invalid filename');
  }
  if (!name.toLowerCase().endsWith('.json')) {
    throw new Error('Invalid filename');
  }
  return name;
}

// --- raw text read/save (Parser) --------------------------------------------

export function workingBrewPath(file: string): string {
  const name = safeHomebrewFilename(file);
  if (IGNORED_HOMEBREW.has(name.toLowerCase()))
    throw new Error('Invalid filename');
  const hb = configProvider().effectiveConfig().homebrew;
  if (!hb.path) throw new Error('Homebrew source is not a local folder');
  return path.join(resolveLocalDir(hb.path), name);
}

/** One working-folder brew's text, exactly as it is on disk. */
export async function readHomebrewText(file: string): Promise<string> {
  const target = workingBrewPath(file);
  try {
    return await fs().readText(target);
  } catch {
    throw new Error(`Homebrew file not found: ${file}`);
  }
}

/** Throws unless `text` is a JSON object, the least a brew must be. */
export function assertBrewText(text: string): void {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    throw new Error(
      `Not saved: the text is not valid JSON (${(e as Error).message})`,
    );
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc))
    throw new Error('Not saved: a homebrew file must be a JSON object');
}

/**
 * Overwrite an existing working-folder brew with `text`. Refuses text that
 * isn't a JSON object, so a half-typed edit can't replace a good file.
 */
export async function saveHomebrewText(
  file: string,
  text: string,
): Promise<{ path: string }> {
  const target = workingBrewPath(file);
  assertBrewText(text);
  try {
    await fs().stat(target);
  } catch {
    throw new Error(`Homebrew file not found: ${file}`);
  }
  await fs().writeText(target, text);
  return { path: target };
}

// --- deploy -----------------------------------------------------------------

export async function deployHomebrewFile(opts: {
  sourceDir: string;
  file: string;
  destinations: DeployDestination[];
  /** Rewrite Foundry folders' index.json after the copy (default true). */
  indexFoundry?: boolean;
  /** Lists > Prices rows; matching items are priced in the copies, never the source. */
  prices?: ItemPrice[];
  /** Pricing magic items with no price by rarity (`content/item-prices.json`). */
  rarity?: RarityPricing;
  /** The LLM intake's accepted results for this file: their native 5etools
   * fields go into the copies, never the source (side data is Foundry's,
   * applied at Foundry export). */
  intake?: IntakeOverlay | null;
}): Promise<DeployResult> {
  const file = safeHomebrewFilename(opts.file);
  const src = path.join(opts.sourceDir, file);
  try {
    await fs().stat(src);
  } catch {
    throw new Error(`Homebrew file not found: ${file}`);
  }
  const priced =
    opts.prices?.length || opts.rarity?.enabled || opts.intake
      ? await pricedText(src, opts.prices ?? [], opts.rarity, opts.intake)
      : null;
  const copied: string[] = [];
  const errors: DeployResult['errors'] = [];
  for (const dest of opts.destinations) {
    try {
      await requireDeployFolder(dest);
      const to = path.join(dest.path, file);
      if (priced) await fs().writeText(to, priced);
      else await fs().copyFile(src, to);
      if (opts.indexFoundry !== false) await writeFoundryIndex(dest.path);
      copied.push(dest.path);
    } catch (e) {
      errors.push({
        label: dest.label,
        path: dest.path,
        message: (e as Error).message,
      });
    }
  }
  return { copied, errors, warnings: [] };
}

/**
 * The brew with prices and the intake's native fields applied, or null when
 * nothing in it matches (then the file is copied byte for byte). A brew that
 * isn't valid JSON is copied as is: pricing is never a reason to fail a
 * deploy.
 */
async function pricedText(
  src: string,
  prices: ItemPrice[],
  rarity?: RarityPricing,
  intake?: IntakeOverlay | null,
): Promise<string | null> {
  let doc: unknown;
  try {
    doc = JSON.parse((await fs().readText(src)).replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  let changed = priceDocument(doc as Record<string, unknown>, prices, rarity);
  if (intake) {
    const applied = applyIntakeOverlay(doc as Record<string, unknown>, intake, {
      side: false,
    });
    if (applied.report.native) {
      doc = applied.brew;
      changed += applied.report.native;
    }
  }
  if (!changed) return null;
  return JSON.stringify(doc, null, '\t') + '\n';
}

/**
 * Throws unless `dest` is a folder. A missing site homebrew/ is made first,
 * but only inside an existing site folder, so a mistyped path still fails.
 */
export async function requireDeployFolder(
  dest: DeployDestination,
): Promise<void> {
  if (dest.create && !(await fs().exists(dest.path))) {
    const site = path.dirname(dest.path);
    if (!(await fs().exists(site)))
      throw new Error(`Site folder not found: ${site}`);
    await fs().mkdir(dest.path);
  }
  const st = await fs().stat(dest.path);
  if (!st.isDirectory) throw new Error('Not a folder');
}

/** Settings' deploy destinations, resolved to absolute folders. */
export function configuredDeployTargets(): DeployDestination[] {
  const app = configProvider().effectiveAppSettings();
  const siteHomebrew = new Set(
    siteHomebrewFolders(
      app.siteDeployFolders
        .map(localDeployPath)
        .filter((p): p is string => p !== null)
        .map((p) => resolveLocalDir(p)),
    ).map(folderKey),
  );
  return deployTargets(app).map((d) => {
    const resolved = resolveLocalDir(d.path);
    return siteHomebrew.has(folderKey(resolved))
      ? { ...d, path: resolved, create: true }
      : { ...d, path: resolved };
  });
}

/** Windows paths match regardless of case or slash direction. */
const folderKey = (p: string) => path.normalize(p).toLowerCase();

async function deploySetup(): Promise<{
  sourceDir: string;
  destinations: DeployDestination[];
  prices: ItemPrice[];
  rarity?: RarityPricing;
}> {
  const destinations = configuredDeployTargets();
  if (!destinations.length)
    throw new Error('No deploy destinations configured');
  const hb = configProvider().effectiveConfig().homebrew;
  if (!hb.path) throw new Error('Homebrew source is not a local folder');
  // A broken price file shouldn't block a deploy; the brews just go unpriced.
  const loaded = await loadItemPrices().catch(() => null);
  return {
    sourceDir: resolveLocalDir(hb.path),
    destinations,
    prices: loaded?.rows ?? [],
    rarity: loaded?.rarity,
  };
}

/**
 * The intake's accepted results. A deploy goes on without the ones it
 * can't read, and says so: the export's own read (`intakeOverlayFor`)
 * names what's wrong, then whatever did parse is used.
 */
async function overlayForDeploy(
  file: string,
): Promise<{ overlay: IntakeOverlay | null; warning?: string }> {
  try {
    return { overlay: await intakeOverlayFor(file) };
  } catch (e) {
    const overlay = await loadIntakeOverlay(file).then(
      (r) => r.overlay,
      () => null,
    );
    return {
      overlay,
      warning: `${file}: ${(e as Error).message.replace(/\.?$/, '.')} The deployed copies went without them.`,
    };
  }
}

/** Deploy one file from the working homebrew folder to Settings' destinations. */
export async function deployFromHomebrew(file: string): Promise<DeployResult> {
  const setup = await deploySetup();
  const { overlay, warning } = await overlayForDeploy(file);
  const result = await deployHomebrewFile({ ...setup, file, intake: overlay });
  return { ...result, warnings: warning ? [warning] : [] };
}

export interface DeployAllResult {
  files: number;
  /** Destinations that took every file. */
  copied: string[];
  errors: { label: string; path: string; file: string; message: string }[];
  /** What the copies went without, one line each. */
  warnings: string[];
}

/** Deploy every brew in the working homebrew folder, one file at a time. */
export async function deployAllFromHomebrew(): Promise<DeployAllResult> {
  const setup = await deploySetup();
  const files = (await fs().readDir(setup.sourceDir))
    .filter(
      (e) =>
        e.isFile &&
        e.name.endsWith('.json') &&
        !IGNORED_HOMEBREW.has(e.name.toLowerCase()),
    )
    .map((e) => e.name);
  const errors: DeployAllResult['errors'] = [];
  const warnings: string[] = [];
  for (const file of files) {
    const { overlay, warning } = await overlayForDeploy(file);
    if (warning) warnings.push(warning);
    const result = await deployHomebrewFile({
      ...setup,
      file,
      indexFoundry: false,
      intake: overlay,
    });
    for (const e of result.errors) errors.push({ ...e, file });
  }
  // Once per folder rather than once per file.
  for (const dest of setup.destinations) {
    try {
      await writeFoundryIndex(dest.path);
    } catch (e) {
      errors.push({
        label: dest.label,
        path: dest.path,
        file: 'index.json',
        message: (e as Error).message,
      });
    }
  }
  const failed = new Set(errors.map((e) => e.path));
  return {
    files: files.length,
    copied: setup.destinations.map((d) => d.path).filter((p) => !failed.has(p)),
    errors,
    warnings,
  };
}

/**
 * The index.json a Foundry homebrew folder should hold: every brew in it,
 * sorted, keeping any other keys the old index had. Null when it already
 * matches, so an unchanged folder isn't rewritten.
 */
export function foundryIndex(
  existing: unknown,
  files: string[],
): Record<string, unknown> | null {
  const toImport = files
    .filter(
      (f) =>
        f.toLowerCase().endsWith('.json') &&
        !IGNORED_HOMEBREW.has(f.toLowerCase()),
    )
    .sort((a, b) => a.localeCompare(b));
  const base =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? (existing as Record<string, unknown>)
      : {};
  if (JSON.stringify(base.toImport) === JSON.stringify(toImport)) return null;
  return { ...base, toImport };
}

/** Rewrite index.json in a folder under Foundry's Data folder; others are left alone. */
export async function writeFoundryIndex(dir: string): Promise<void> {
  if (foundryDataRelative(dir) === null) return;
  const files = (await fs().readDir(dir))
    .filter((e) => e.isFile)
    .map((e) => e.name);
  const target = path.join(dir, 'index.json');
  let existing: unknown = null;
  try {
    existing = JSON.parse(await fs().readText(target));
  } catch {
    // Missing or unreadable: write a fresh one.
  }
  const next = foundryIndex(existing, files);
  // Tabs, like the site's own homebrew/index.json.
  if (next)
    await fs().writeText(target, JSON.stringify(next, null, '\t') + '\n');
}
