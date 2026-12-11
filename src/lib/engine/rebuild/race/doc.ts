// Generated copy of 5etools-rebuild src/race/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/race/doc.ts — a RaceView read into nodes, ready for any printer.
 */
import type { Block, Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { Entry } from '../core/types.ts';
import type { RaceStyle, RaceView } from './view.ts';

export interface RaceDoc extends RecordDoc {
  style: RaceStyle;
  versionOf?: { name: string; source: string };
  isBaseRace: boolean;
  /** The attribute list ("Size: Medium"), as one list block; empty when
   * none. */
  attributes: Block[];
  /** The NPC note, the height and weight table; empty when none. */
  npcNote: Block[];
  heightWeight: Block[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toRaceDoc(view: RaceView): RaceDoc {
  const opts = { style: view.style };
  return {
    ...toRecordDoc(
      { name: view.name, source: view.source, page: view.page },
      'race',
    ),
    style: view.style,
    versionOf: view.versionOf,
    isBaseRace: view.isBaseRace,
    attributes: view.attributes.length
      ? parseEntries(
          [
            {
              type: 'list',
              style: 'list-hang-notitle',
              items: view.attributes,
            } as Entry,
          ],
          0,
          opts,
        )
      : [],
    // Depth 2: upstream renders the traits inside a nameless entries at
    // depth 1, so "Age." runs in, as on the page.
    body: parseEntries(view.entries, 2, opts),
    npcNote: view.npcNote ? parseEntries([view.npcNote], 2, opts) : [],
    heightWeight: parseEntries(view.heightWeight, 1, opts),
    sourceNotes: view.sourceNotes.map(parse),
  };
}

/** Every block of the race in page order: attributes, traits, NPC note,
 * height and weight. */
export const raceBlocks = (doc: RaceDoc): Block[] => [
  ...doc.attributes,
  ...doc.body,
  ...doc.npcNote,
  ...doc.heightWeight,
];
