// Generated copy, edits will be replaced.
/**
 * src/monsterfeature/view.ts — a CR calculator feature (data/
 * monsterfeatures.json: "Aggressive", "Pack Tactics") as display data.
 *
 * Upstream lists them on the CR calculator page as a row each: the name,
 * an example creature, the effect, and (in a tooltip) what the feature
 * changes in the calculation. Here: the name, then those as lines. They
 * have no source; the card's source line is left empty. Printed by
 * src/core/simple-record.ts.
 */
import type { SimpleRecordView } from '../core/simple-record.ts';

export type MonsterFeatureStyle = 'classic' | 'one';
export type MonsterFeatureView = SimpleRecordView;

export interface MonsterFeatureData {
  name: string;
  example?: string;
  effect?: string;
  hp?: string;
  ac?: string;
  dpr?: string;
  attackBonus?: string;
  hasNumberParam?: boolean;
  [k: string]: unknown;
}

export function toMonsterFeatureView(
  ent: MonsterFeatureData,
  { style }: { style: MonsterFeatureStyle },
): MonsterFeatureView {
  // The calculator's tooltip: "HP: …, AC: …, DPR: …, AB: …".
  const onCr = [
    ent.hp && `hit points ${ent.hp}`,
    ent.ac && `Armor Class ${ent.ac}`,
    ent.dpr && `damage per round ${ent.dpr}`,
    ent.attackBonus && `attack bonus ${ent.attackBonus}`,
  ].filter(Boolean);
  return {
    tag: 'monsterfeatures',
    name: ent.name,
    source: String(ent.source ?? ''),
    style,
    entries: [
      ...(ent.example ? [`{@b Example:} {@creature ${ent.example}}`] : []),
      ...(ent.effect ? [ent.effect] : []),
      ...(onCr.length
        ? [`{@b Effect on the calculation:} ${onCr.join(', ')}`]
        : []),
      ...(ent.hasNumberParam
        ? ['{@i Applied with a number (how many times it counts).}']
        : []),
    ],
    depth: 1,
    sourceNotes: [],
  };
}
