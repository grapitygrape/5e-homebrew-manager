/**
 * lib/api/foundry-snapshot.ts — the saved Foundry version of a built source
 * (services/foundry-snapshot.ts). Desktop runs the service in the webview
 * through lib/fs; the web app goes through
 * /api/homebrew/files/[file]/foundry-snapshot. The files are JSON text.
 */
import { postJson, rpc } from './transport';
import { writeFoundrySnapshot, type SnapshotFileText } from '#lib/services/foundry-snapshot.ts';

export type { SnapshotFileText };

/** Replace the brew's saved Foundry version with these files. */
export const saveFoundrySnapshot = (file: string, files: SnapshotFileText[]): Promise<{ dir: string }> =>
  rpc(
    () => writeFoundrySnapshot(file, files),
    () => postJson(`/api/homebrew/files/${encodeURIComponent(file)}/foundry-snapshot`, { files }),
  );
