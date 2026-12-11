// Generated copy of 5etools-rebuild src/core/join.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/join.ts — upstream's list joiner (js/utils.js
 * Array.prototype.joinConjunct): "a and b", "a, b, and c".
 */

/** Array.prototype.joinConjunct. */
export function joinConjunct(
  parts: string[],
  joiner: string,
  lastJoiner: string,
  nonOxford = false,
): string {
  if (parts.length <= 2) return parts.join(lastJoiner);
  return parts
    .map((p, i) =>
      i < parts.length - 2
        ? p + joiner
        : i === parts.length - 2
          ? `${p}${nonOxford ? '' : joiner.trim()}${lastJoiner}`
          : p,
    )
    .join('');
}
