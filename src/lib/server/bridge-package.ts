/**
 * src/lib/server/bridge-package.ts — builds the Foundry VTT manifest and
 * installable ZIP archive for the bundled `foundry-homebrew-bridge` module so
 * Foundry VTT (whether on the same LAN, in another Docker container, or on a
 * remote server) can install/update the bridge via Manifest URL:
 *   http://<manager-host>:5052/api/bridge/module.json
 */
import { fs, path } from '#lib/fs/index.ts';
import {
  BRIDGE_MODULE_ID,
  bridgeRepoDir,
  findModuleDir,
  moduleFiles,
} from '#lib/services/bridge-deploy.ts';
import { resolveLocalDir } from '#lib/services/homebrew-deploy.ts';
import { zipStore } from '#lib/zip-store.ts';

async function resolveBundledSourceDir(): Promise<string> {
  const repo = bridgeRepoDir();
  const candidate = repo || path.join(process.cwd(), BRIDGE_MODULE_ID);
  const sourceDir = await findModuleDir(resolveLocalDir(candidate));
  if (!sourceDir) {
    throw new Error(`Bundled ${BRIDGE_MODULE_ID} module directory not found.`);
  }
  return sourceDir;
}

/**
 * Returns the bridge `module.json` object with `manifest` and `download`
 * rewritten to point at the manager's `/api/bridge/*` endpoints for `origin`.
 */
export async function buildBridgeManifest(
  origin: string,
): Promise<Record<string, unknown>> {
  const sourceDir = await resolveBundledSourceDir();
  const raw = await fs().readText(path.join(sourceDir, 'module.json'));
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    ...parsed,
    manifest: `${cleanOrigin}/api/bridge/module.json`,
    download: `${cleanOrigin}/api/bridge/foundry-homebrew-bridge.zip`,
  };
}

/**
 * Packages the bundled `foundry-homebrew-bridge` directory into a zip Buffer with
 * all entries prefixed under `foundry-homebrew-bridge/` and `module.json` rewritten
 * for `origin`.
 */
export async function buildBridgeZipBuffer(origin: string): Promise<Buffer> {
  const sourceDir = await resolveBundledSourceDir();
  const files = await moduleFiles(sourceDir);
  const manifest = await buildBridgeManifest(origin);
  const entries = await Promise.all(
    files.map(async (rel) => ({
      name: `${BRIDGE_MODULE_ID}/${rel}`,
      text:
        rel === 'module.json'
          ? `${JSON.stringify(manifest, null, 2)}\n`
          : await fs().readText(path.join(sourceDir, rel)),
    })),
  );
  return Buffer.from(zipStore(entries));
}
