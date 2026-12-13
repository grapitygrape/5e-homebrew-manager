// Generated copy, edits will be replaced.
/**
 * src/core/words.ts — the words several strings share at their start or
 * end, as upstream's MiscUtil.findCommonPrefix / findCommonSuffix with
 * `isRespectWordBoundaries` ("Fighting Style; Bard" and "Fighting Style;
 * Fighter" share "Fighting Style; "). For optional feature types and
 * recipe times.
 */

function commonWords(strs: string[], isSuffix: boolean): string {
  if (!strs.length) return '';
  const lenMax = Math.max(...strs.map((s) => s.length));
  let shared: string[] | null = null;
  for (const s of strs) {
    const tks = s.split(' ');
    if (isSuffix) tks.reverse();
    if (!shared) {
      shared = tks;
      continue;
    }
    shared = shared.slice(0, Math.min(tks.length, shared.length));
    const at = shared.findIndex((t, i) => t !== tks[i]);
    if (at >= 0) shared = shared.slice(0, at);
  }
  if (!shared?.length) return '';
  if (isSuffix) shared.reverse();
  const out = shared.join(' ');
  if (out.length === lenMax) return out;
  return isSuffix ? ` ${out}` : `${out} `;
}

/** MiscUtil.findCommonPrefix: "Fighting Style; ", or "" when none. */
export const commonPrefixWords = (strs: string[]) => commonWords(strs, false);

/** MiscUtil.findCommonSuffix: " minutes", or "" when none. */
export const commonSuffixWords = (strs: string[]) => commonWords(strs, true);
