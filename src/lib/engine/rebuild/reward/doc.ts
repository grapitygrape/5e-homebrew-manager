// Generated copy of 5etools-rebuild src/reward/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/reward/doc.ts — a RewardView read into nodes, ready for any printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { RewardStyle, RewardView } from './view.ts';

export interface RewardDoc extends RecordDoc {
  style: RewardStyle;
  versionOf?: { name: string; source: string };
  /** The type line ("Charm, Rare"), in italics; "" when none. */
  type: string;
  /** The notes under the text: the optional-rule note, then "See also";
   * each one line. */
  notes: Inline[][];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toRewardDoc(view: RewardView): RewardDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'reward',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    type: view.type,
    // Depth 2: upstream renders `{entries}` at depth 1
    // (Renderer.reward.getRenderedString), so named parts run in.
    body: parseEntries(view.entries, 2, { style: view.style }),
    notes: [view.seeAlso].filter(Boolean).map(parse),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
