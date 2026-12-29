// Generated copy, edits will be replaced.
/**
 * src/foundry/read/text.ts — the plain sentences inside site entries.
 *
 * INTENT
 *   The readers look for mechanics in an entity's prose ("takes {@damage 8d6}
 *   fire damage", "regains hit points equal to …"). They need every string an
 *   entity prints, in reading order, with its `{@tag}`s still in place so a
 *   dice tag can be told apart from a number in a sentence.
 *
 * REUSE NOTES
 *   - Pure. `sentences()` splits on sentence ends outside tags, so a reader can
 *     keep a damage roll and its "half as much" together.
 *   - `untag()` is the display text of a string: what a reader quotes back
 *     ("Hold Person") rather than the markup ("{@spell hold person}").
 */
import { LINK_TAGS, splitLinkTag } from '../../core/tag-registry.ts';

/**
 * Every string in an entries tree, in reading order, list items included. Not a
 * table's cells: each row is a result or a level of its own, so read together
 * they gave one button that rolls every row's damage.
 */
export function strings(node: unknown): string[] {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (typeof n === 'string') out.push(n);
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>;
      for (const key of ['entries', 'items', 'entry'])
        if (key in o) walk(o[key]);
    }
  };
  walk(node);
  return out;
}

/** Sentences of a string, split on . ! ? outside `{@…}` tags. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '{') depth++;
    else if (c === '}') depth = Math.max(0, depth - 1);
    else if (
      depth === 0 &&
      (c === '.' || c === '!' || c === '?') &&
      (i + 1 === text.length || text[i + 1] === ' ')
    ) {
      out.push(text.slice(start, i + 1).trim());
      start = i + 1;
    }
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

const INNER_TAG = /\{@([a-zA-Z][a-zA-Z0-9]*)(?: ([^{}]*))?\}/g;

/** The display text of one tag: a link's name or display, a dice tag's formula. */
export function tagText(tag: string, inner: string): string {
  const link = LINK_TAGS[tag];
  if (link) return splitLinkTag(link, inner).display;
  const parts = inner.split('|');
  // {@scaledamage 8d6|3-9|1d6}: what the text reads is the per-level step.
  if (tag === 'scaledamage' || tag === 'scaledice')
    return parts[2] ?? parts[0] ?? '';
  // {@dc 15}, {@hit 5}, {@damage 2d6}: the value.
  if (tag === 'hit')
    return /^-/.test(parts[0] ?? '') ? parts[0] : `+${parts[0]}`;
  if (tag === 'dc') return `DC ${parts[0]}`;
  if (tag === 'chance') return parts[1] || `${parts[0]} percent`;
  // Everything else ({@b …}, {@dice …}, {@filter Display|…}, {@book Display|…}) reads its first part.
  return parts[0] ?? '';
}

/** A string with every tag replaced by its display text. */
export function untag(text: string): string {
  let out = text;
  for (let i = 0; i < 10 && out.includes('{@'); i++) {
    const next = out.replace(INNER_TAG, (_m, tag: string, inner?: string) =>
      tagText(tag, inner ?? ''),
    );
    if (next === out) break;
    out = next;
  }
  return out;
}
