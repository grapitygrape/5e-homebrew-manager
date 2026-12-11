import { getJson, postJson, putJson, rpc } from './transport';
import {
  allowFoundryOrigin as allowInWebview,
  foundryEnabled as foundryEnabledInWebview,
  saveSettings as saveInWebview,
  setFoundryEnabled as setFoundryEnabledInWebview,
  settingsView,
  type SettingsFields,
  type SettingsStatus,
  type SettingsView,
} from '#lib/services/settings-service.ts';
import {
  bridgeDeployStatuses,
  deployBridge,
  redeployBridge,
  syncBridge,
  type BridgeDeployResult,
  type BridgeDeployStatus,
  type BridgeSyncResult,
  type InstallBridgeStatus,
} from '#lib/services/bridge-deploy.ts';

export type {
  BridgeDeployResult,
  BridgeDeployStatus,
  BridgeSyncResult,
  InstallBridgeStatus,
  SettingsFields,
  SettingsStatus,
  SettingsView,
};

export const getSettings = (): Promise<SettingsView> =>
  rpc(settingsView, () => getJson<SettingsView>('/api/settings'));

export const saveSettings = (
  fields: SettingsFields,
): Promise<{ status: SettingsStatus }> =>
  rpc(
    () => saveInWebview(fields),
    () => putJson('/api/settings', fields),
  );

/** Whether Foundry integration is on (Settings → Foundry). */
export const getFoundryEnabled = (): Promise<boolean> =>
  rpc(
    foundryEnabledInWebview,
    async () =>
      (await getJson<{ enabled: boolean }>('/api/settings/foundry-enabled'))
        .enabled,
  );

/** Turn Foundry integration on or off; resolves to the saved value. */
export const saveFoundryEnabled = (enabled: boolean): Promise<boolean> =>
  rpc(
    () => setFoundryEnabledInWebview(enabled),
    async () =>
      (
        await putJson<{ enabled: boolean }>('/api/settings/foundry-enabled', {
          enabled,
        })
      ).enabled,
  );

export const allowFoundryOrigin =(origin: string): Promise<string[]> =>
  rpc(
    () => allowInWebview(origin),
    async () =>
      (
        await postJson<{ foundryUrls: string[] }>(
          '/api/settings/foundry-origins',
          { origin },
        )
      ).foundryUrls,
  );

/** The bridge module's status in each saved Foundry install. */
export const getBridgeDeployStatuses = (): Promise<InstallBridgeStatus[]> =>
  rpc(bridgeDeployStatuses, () =>
    getJson<InstallBridgeStatus[]>('/api/bridge-deploy'),
  );

export const deployBridgeModule = (
  dataPath: string,
): Promise<BridgeDeployResult> =>
  rpc(
    () => deployBridge(dataPath),
    () => postJson('/api/bridge-deploy', { dataPath }),
  );

export const syncBridgeModule = (): Promise<BridgeSyncResult[]> =>
  rpc(syncBridge, () => postJson('/api/bridge-deploy', { sync: true }));

export const redeployBridgeModules = (): Promise<BridgeSyncResult[]> =>
  rpc(redeployBridge, () => postJson('/api/bridge-deploy', { all: true }));
