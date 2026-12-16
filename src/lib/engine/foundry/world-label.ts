/**
 * engine/foundry/world-label.ts — how Send to Foundry names a connected world.
 *
 * Two setups can run the same world name, so the label adds where it runs:
 * the host (with its port) of the install's first URL. A world that connects
 * from an install's second URL is still named by the first, so it reads the
 * same as the Settings list.
 */
import type { FoundryInstall } from '#lib/data/config.ts';

/** A URL's origin, or null when it isn't one. */
function originOf(url: string): string | null {
  try {
    const origin = new URL(url.trim()).origin;
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

/** A URL's host and port, or the text as given when it isn't a URL. */
function hostOf(url: string): string {
  try {
    return new URL(url.trim()).host || url;
  } catch {
    return url;
  }
}

export function worldLabel(
  client: { world: string; origin: string },
  installs: readonly FoundryInstall[],
): string {
  const origin = originOf(client.origin);
  const install =
    origin === null
      ? undefined
      : installs.find((i) => i.urls.some((u) => originOf(u) === origin));
  const where = install?.urls[0] ? hostOf(install.urls[0]) : hostOf(client.origin);
  return `${client.world} — ${where}`;
}
