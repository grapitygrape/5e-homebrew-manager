// Generated copy of 5etools-rebuild src/race/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/race/view.ts — a race (species) as plain display data.
 *
 * Every output builds from a RaceView. Upstream's races page
 * (js/render-races.js, Renderer.race.getRaceRenderableEntriesMeta) shows
 * the name, a list of attributes (ability scores, creature type, size,
 * speed), the traits, a note on DMG NPC races, the height and weight table
 * and the source. Proficiencies, languages, resistances and the like are
 * list and filter data: the traits already say them.
 * scripts/race-parity.ts checks it.
 */
import { abilityDataText } from '../core/ability.ts';
import { mapStrings } from '../core/copy.ts';
import { joinConjunct } from '../core/join.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { Entry } from '../core/types.ts';
import { sizeText, typeText } from '../core/creature-type.ts';
import { ascSortLower } from '../core/sort.ts';
import { speedText } from '../core/speed.ts';
import { heightWeightEntries, type HeightWeight } from './height-weight.ts';
import type { ResolvedRace } from './resolve.ts';

export type RaceStyle = 'classic' | 'one';
type Obj = Record<string, unknown>;

/** A race record: the loose shape both upstream's loaded records and our
 * ResolvedRace fit. */
export interface RaceData {
  name: string;
  source: string;
  page?: number;
  _displayName?: string;
  entries?: Entry[];
  [k: string]: unknown;
}

export interface RaceView {
  name: string;
  source: string;
  page?: number;
  style: RaceStyle;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** A base race: its entries list its subraces, then its traits. */
  isBaseRace: boolean;
  /** "Ability Scores:", "Creature Type:", "Size:", "Speed:" items, in the
   * page's order; empty when none apply. */
  attributes: Entry[];
  /** The traits (a base race: its subraces list, then its traits). */
  entries: Entry[];
  /** The DMG's note that an NPC race isn't for players; "" when none. */
  npcNote: string;
  /** The Random Height and Weight paragraph and table; empty when none. */
  heightWeight: Entry[];
  /** The table's numbers, for a Roll button or a sample roll; absent
   * when there's no table (none given, or a base race). */
  heightWeightRoll?: HeightWeight;
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

const NPC_NOTE =
  "{@note Note: This race is listed in the {@i Dungeon Master's Guide} as an option for creating NPCs. It is not designed for use as a playable race.}";

/** `race`: one record from `resolveRaces` / `resolveBrewRaces` (or
 * upstream's loaded record). */
export function toRaceView(
  race: ResolvedRace | RaceData,
  { style }: { style: RaceStyle },
): RaceView {
  const r = race as RaceData;
  // None for a base race (Renderer.race.getHeightAndWeightPart).
  const hw = r._isBaseRace
    ? undefined
    : (r.heightAndWeight as HeightWeight | undefined);
  const base =
    r._versionBase_isVersion &&
    typeof r._versionBase_name === 'string' &&
    typeof r._versionBase_source === 'string'
      ? { name: r._versionBase_name, source: r._versionBase_source }
      : undefined;
  return {
    name: r._displayName || r.name,
    source: r.source,
    page: r.page,
    style,
    ...(base ? { versionOf: base } : {}),
    isBaseRace: !!r._isBaseRace,
    attributes: attributes(r, style),
    entries: r._isBaseRace
      ? baseRaceEntries(r._baseRaceEntries as Entry[] | undefined)
      : (r.entries ?? []),
    npcNote: (r.traitTags as string[] | undefined)?.includes('NPC Race')
      ? NPC_NOTE
      : '',
    heightWeight: hw ? heightWeightEntries(hw) : [],
    ...(hw ? { heightWeightRoll: hw } : {}),
    sourceNotes: sourceNotes(r as FooterProps, { tag: 'race' }),
  };
}

/** A base race's entries, without the `<span title="Full source name">`
 * upstream's loader puts in the display text of a subrace link whose name
 * repeats ("Elf (Eladrin) (DMG'14)"): the words stay, the markup is ours. */
function baseRaceEntries(entries: Entry[] | undefined): Entry[] {
  return mapStrings(entries ?? [], (s) =>
    s.replace(/<span title="[^"]*">([^<]*)<\/span>/g, '$1'),
  ) as Entry[];
}

const item = (name: string, entry: string): Entry =>
  ({ type: 'item', name, entry }) as Entry;

/** Renderer.race.getRaceRenderableEntriesMeta's attribute list items. A
 * record's own `abilityEntry`, `creatureTypesEntry`, `sizeEntry` or
 * `speedEntry` replaces the generated one. */
function attributes(r: RaceData, style: RaceStyle): Entry[] {
  const out = [
    (r.abilityEntry as Entry | undefined) ??
      (r.ability
        ? item('Ability Scores:', abilityDataText(r.ability as Obj[]))
        : null),
    (r.creatureTypesEntry as Entry | undefined) ?? creatureType(r, style),
    (r.sizeEntry as Entry | undefined) ??
      (r.size ? item('Size:', sizeText(r.size)) : null),
    (r.speedEntry as Entry | undefined) ??
      (r.speed != null
        ? item('Speed:', speedText(r, style, { isLongForm: true }))
        : null),
  ];
  return out.filter((e): e is Entry => !!e);
}

/** "one" always shows the creature type (humanoid by default); "classic"
 * only one that isn't humanoid. */
function creatureType(r: RaceData, style: RaceStyle): Entry | null {
  const own = r.creatureTypes as unknown[] | undefined;
  const types =
    style === 'classic'
      ? (own ?? []).filter((t) => `${t}`.toLowerCase() !== 'humanoid')
      : (own ?? ['humanoid']);
  if (!types.length) return null;
  return item('Creature Type:', creatureTypesText(types));
}

/** Parser.raceCreatureTypesToFull: "Humanoid", "Fey and Humanoid",
 * "Humanoid or Undead; Construct". */
export function creatureTypesText(types: unknown[]): string {
  const hasChoice = types.some((t) => (t as Obj)?.choose);
  return joinConjunct(
    types.map((t) =>
      (t as Obj)?.choose
        ? joinConjunct(
            [...((t as Obj).choose as string[])]
              .sort(ascSortLower)
              .map((x) => typeText(x).text),
            ', ',
            ' or ',
          )
        : typeText(t).text,
    ),
    hasChoice ? '; ' : ', ',
    ' and ',
  );
}
