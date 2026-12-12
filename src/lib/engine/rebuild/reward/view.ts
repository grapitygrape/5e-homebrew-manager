// Generated copy of 5etools-rebuild src/reward/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/reward/view.ts — a reward (a blessing, charm, boon, piety trait) as
 * plain display data.
 *
 * Every output builds from a RewardView. Upstream's page
 * (js/render-rewards.js, Renderer.reward.getRenderedString) shows the
 * name, the type and rarity line in italics, the entries, a "See also"
 * note for facilities and the source. scripts/reward-parity.ts checks it.
 */
import { toTitleCase } from '../core/case.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { seeAlsoNote } from '../core/see-also.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedReward } from './resolve.ts';

export type RewardStyle = 'classic' | 'one';

/** A reward record: the loose shape both upstream's loaded records and our
 * ResolvedReward fit. */
export interface RewardData {
  name: string;
  source: string;
  page?: number;
  type?: string;
  rarity?: string;
  entries?: Entry[];
  seeAlsoFacility?: string[];
  [k: string]: unknown;
}

export interface RewardView {
  name: string;
  source: string;
  page?: number;
  style: RewardStyle;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** "Charm", "Blessing, Rare"; "" when neither. */
  type: string;
  entries: Entry[];
  /** "{@note See also: {@facility …}, ….}"; "" when none. */
  seeAlso: string;
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** Renderer.reward.getRewardRenderableEntriesMeta's subtitle. */
export const rewardTypeLine = (r: RewardData): string =>
  [toTitleCase(r.type ?? ''), r.rarity ? toTitleCase(r.rarity) : '']
    .filter(Boolean)
    .join(', ');

/** `ent`: one record from `resolveRewards` / `resolveBrewRewards` (or
 * upstream's loaded record). */
export function toRewardView(
  ent: ResolvedReward | RewardData,
  { style }: { style: RewardStyle },
): RewardView {
  const r = ent as RewardData;
  const base =
    r._versionBase_isVersion &&
    typeof r._versionBase_name === 'string' &&
    typeof r._versionBase_source === 'string'
      ? { name: r._versionBase_name, source: r._versionBase_source }
      : undefined;
  return {
    name: r.name,
    source: r.source,
    page: r.page,
    style,
    ...(base ? { versionOf: base } : {}),
    type: rewardTypeLine(r),
    entries: r.entries ?? [],
    seeAlso: seeAlsoNote(r.seeAlsoFacility, 'facility'),
    sourceNotes: sourceNotes(r as FooterProps, { tag: 'reward' }),
  };
}
