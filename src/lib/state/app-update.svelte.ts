/**
 * state/app-update.svelte.ts - whether a newer version of the app is out,
 * for the update card at the bottom of the sidebar.
 *
 * The layout starts one loop: a check at launch, then one each local
 * midnight. In the desktop app a check also downloads the new version, so
 * when it finishes the card can offer "Restart to update".
 */
import { checkAppUpdate, type AppUpdateStatus } from '#lib/api/index.ts';

export const appUpdate = $state<{ status: AppUpdateStatus | null }>({
  status: null,
});

/** Milliseconds from `now` to the next local midnight. */
export function msUntilMidnight(now: Date): number {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return next.getTime() - now.getTime();
}

/** Check now. Offline or a GitHub hiccup keeps what the last check said. */
export async function refreshAppUpdate(): Promise<void> {
  const status = await checkAppUpdate().catch(() => null);
  if (status) appUpdate.status = status;
}

/** Check at launch, then at every midnight. Returns a stop function. */
export function startAppUpdates(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const atMidnight = () => {
    timer = setTimeout(() => {
      void refreshAppUpdate();
      atMidnight();
    }, msUntilMidnight(new Date()));
  };
  void refreshAppUpdate();
  atMidnight();
  return () => clearTimeout(timer);
}
