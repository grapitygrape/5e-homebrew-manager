/**
 * engine/build/listing.ts — where a listed run stands, in words, for the
 * Build New Source page's run list and the Dashboard. Pure: the date's
 * wording is passed in.
 */
import type { BuildListing, BuildStage } from './types.ts';

/** A stage as the run list names it. */
export const STAGE_LABEL: Record<BuildStage, string> = {
  sort: 'Sorting',
  convert: 'Converting',
  land: 'Homebrew file',
  foundry: 'Foundry',
  save: 'Saving',
  done: 'Done',
};

export interface ListingState {
  /** A line on where it stands. */
  line: string;
  /** A word or two for its badge. */
  pill: string;
  tone: 'default' | 'positive' | 'warning';
  /** What its link does next. */
  action: 'Continue' | 'Review and send' | 'Open';
}

export function listingState(r: BuildListing, when: (iso: string | undefined) => string): ListingState {
  if (r.lossWaiting)
    return { line: `File written ${when(r.landedAt)} · waiting for you to check what it lost`, pill: 'Needs you', tone: 'warning', action: 'Review and send' };
  if (r.sentToFoundry)
    return { line: `Sent to ${r.sentToFoundry.world} ${when(r.sentToFoundry.at)}`, pill: 'In Foundry', tone: 'positive', action: 'Open' };
  if (r.savedAt) return { line: r.fromFile ? `Checked ${when(r.savedAt)}` : `Built ${when(r.landedAt)}`, pill: 'Not in Foundry yet', tone: 'default', action: 'Review and send' };
  if (r.landedAt)
    return { line: `${r.fromFile ? 'From your homebrew file' : `File written ${when(r.landedAt)}`} · filling in Foundry details`, pill: 'Converting', tone: 'default', action: 'Continue' };
  return { line: `Step 3 of 4 · ${STAGE_LABEL[r.stage]}`, pill: 'In progress', tone: 'default', action: 'Continue' };
}
