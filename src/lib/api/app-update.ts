/**
 * lib/api/app-update.ts — is there a newer release of the app, and putting
 * it in place (crates/hm-core/src/app_update.rs).
 *
 * The desktop app downloads a new version as soon as it sees one, so the
 * card can offer a restart. A container only reports it: its image is
 * updated by pulling, outside the app.
 */
import { tauriCall } from './tauri-core';
import { backendCall } from './transport';

export interface AppUpdateStatus {
  current: string;
  latest: string | null;
  releaseUrl: string | null;
  /** Supported 5etools version stamped in the GitHub release notes (e.g. `"v2.42.0"`). */
  supportedTools: string | null;
  /** The latest release is newer than this copy. */
  available: boolean;
  /** This copy can install it itself (a Windows release build). */
  canInstall: boolean;
  /** Downloaded and unzipped; a restart applies it. */
  ready: boolean;
  error: string | null;
}

export const checkAppUpdate = (): Promise<AppUpdateStatus> =>
  backendCall<AppUpdateStatus>('check_app_update');

/** Desktop only: swap in the downloaded version and restart into it. */
export const restartToUpdate = (): Promise<void> =>
  tauriCall<void>('restart_to_update');
