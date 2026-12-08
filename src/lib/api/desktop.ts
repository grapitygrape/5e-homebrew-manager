/**
 * lib/api/desktop.ts — boots lib/services inside the Tauri webview.
 *
 * Every API function checks `desktopReady()`. In a plain browser tab it returns
 * false and falls back to `/api/*` without eagerly loading desktop-only modules.
 * In the desktop shell the first call lazy-loads and wires the Tauri filesystem
 * and an `hbm-config.json` provider backed by Rust's atomic `read_config` /
 * `save_config` RPC commands, then throttles mtime checks.
 */
import type { StoredConfig } from '#lib/data/index.ts';
import type { FileConfigProvider } from '#lib/services/file-config.ts';
import { onDataSourceReset, resetDataSource } from '#lib/services/datasource.ts';
import { isTauri, tauriCall } from './tauri-core';

const CONFIG_CHECK_TTL_MS = 1500;

let booting: Promise<FileConfigProvider> | null = null;
let lastCheckedAt = 0;
let refreshInFlight: Promise<boolean> | null = null;

onDataSourceReset(() => {
  lastCheckedAt = 0;
});

async function boot(): Promise<FileConfigProvider> {
  const [
    { setFs },
    { tauriFsAdapter },
    { setConfigProvider },
    { createFileConfigProvider },
    { setBundledBridgeDir },
    { getBundledBridgeDir, getBundledGuidesDir },
  ] = await Promise.all([
    import('#lib/fs/index.ts'),
    import('#lib/fs/tauri-fs.ts'),
    import('#lib/services/config.ts'),
    import('#lib/services/file-config.ts'),
    import('#lib/services/bridge-deploy.ts'),
    import('./desktop-shell'),
  ]);
  setFs(tauriFsAdapter);
  const [configPath, guides, bridge] = await Promise.all([
    tauriCall<string>('rpc_call', { cmd: 'get_config_path', args: {} }),
    getBundledGuidesDir(),
    getBundledBridgeDir(),
  ]);
  setBundledBridgeDir(bridge);
  const provider = createFileConfigProvider(
    configPath,
    guides ? { guides: { path: guides } } : {},
    {
      read: () =>
        tauriCall<StoredConfig>('rpc_call', { cmd: 'read_config', args: {} }),
      save: (patch) =>
        tauriCall<StoredConfig>('rpc_call', {
          cmd: 'save_config',
          args: { patch },
        }),
    },
  );
  setConfigProvider(provider);
  return provider;
}

/**
 * True in the desktop shell once services are wired to `hbm-config.json`.
 * Config mtime checks are throttled (and deduplicated across concurrent calls)
 * so burst IPC calls don't each stat the file; `resetDataSource()` resets the
 * window immediately.
 */
export async function desktopReady(): Promise<boolean> {
  if (!isTauri()) return false;
  if (!booting) {
    booting = boot().catch((err) => {
      booting = null;
      throw err;
    });
  }
  const provider = await booting;
  const now = Date.now();
  if (lastCheckedAt > 0 && now - lastCheckedAt < CONFIG_CHECK_TTL_MS) {
    return true;
  }
  if (!refreshInFlight) {
    refreshInFlight = provider
      .refresh()
      .then((changed) => {
        lastCheckedAt = Date.now();
        if (changed) resetDataSource();
        return changed;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  await refreshInFlight;
  return true;
}

export { fetchOk, postJson } from './transport';
