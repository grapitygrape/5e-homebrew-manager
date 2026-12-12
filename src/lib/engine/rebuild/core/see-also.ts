// Generated copy of 5etools-rebuild src/core/see-also.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/see-also.ts — the "See also" note under a record's text:
 * "{@note See also: {@action Disarm|dmg}, {@action Grapple}.}".
 *
 * Ported from upstream's RenderPageImplBase._getRenderedSeeAlso
 * (js/render-page-base.js), which the items, actions, rewards and
 * homecrafts pages share: each uid's name is title-cased, the rest kept.
 */
import { toTitleCase } from './case.ts';

/** "" when there are no uids. `tag` links each one ("action", "deck"). */
export function seeAlsoNote(uids: string[] | undefined, tag: string): string {
  if (!uids?.length) return '';
  const links = uids.map(
    (uid) =>
      `{@${tag} ${uid
        .split('|')
        .map((p, i) => (i ? p : toTitleCase(p)))
        .join('|')}}`,
  );
  return `{@note See also: ${links.join(', ')}.}`;
}
