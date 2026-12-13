// Generated copy, edits will be replaced.
/**
 * src/creature/fluff.ts — a creature's fluff, as upstream's bestiary page
 * builds it (Renderer.monster.pGetFluff): src/core/fluff.ts's `fluffOf`,
 * then its legendary group's lair actions, regional effects and mythic
 * encounter added to the text (Renderer.monster.postProcessFluff).
 */
import type { Rec } from '../core/copy.ts';
import { fluffOf, type Fluff, type FluffIndex } from '../core/fluff.ts';
import type { Entry, EntryObject } from '../core/types.ts';

type Group = {
  lairActions?: Entry[];
  regionalEffects?: Entry[];
  mythicEncounter?: Entry[];
};

/** Renderer.findEntry: the first named object with entries, depth first. */
function hasHeaded(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(hasHeaded);
  if (!v || typeof v !== 'object') return false;
  const o = v as EntryObject;
  if (o.name && Array.isArray(o.entries) && o.entries.length) return true;
  return Object.values(o).some(hasHeaded);
}

/** Every `entries` or `section` named "Lair"/"Lairs" with entries. */
function lairBlocks(v: unknown, out: EntryObject[] = []): EntryObject[] {
  if (Array.isArray(v)) v.forEach((x) => lairBlocks(x, out));
  else if (v && typeof v === 'object') {
    const o = v as EntryObject;
    if (
      (o.type === 'entries' || o.type === 'section') &&
      o.name &&
      o.entries &&
      /\bLairs?\b/i.test(String(o.name))
    )
      out.push(o);
    Object.values(o).forEach((x) => lairBlocks(x, out));
  }
  return out;
}

/** Renderer.monster.postProcessFluff. */
export function withLegendaryGroup(
  name: string,
  fluff: Fluff,
  group: Group | undefined,
): Fluff {
  if (!group) return fluff;
  const cpy = structuredClone(fluff);
  cpy.entries ||= [];
  const lairs = lairBlocks(cpy.entries);
  const target =
    lairs.length === 1 ? (lairs[0].entries as Entry[]) : cpy.entries;
  const isAddName =
    !!group.mythicEncounter ||
    [group.lairActions, group.regionalEffects].filter(Boolean).length !== 1;
  const add = (tgt: Entry[], part: Entry[] | undefined, title: string) => {
    if (!part) return;
    if (isAddName || !hasHeaded(tgt))
      return tgt.push({
        type: 'entries',
        entries: [
          { type: 'entries', name: title, entries: structuredClone(part) },
        ],
      } as Entry);
    tgt.push(...structuredClone(part));
  };
  add(target, group.lairActions, 'Lair Actions');
  add(target, group.regionalEffects, 'Regional Effects');
  add(cpy.entries, group.mythicEncounter, `${name} as a Mythic Encounter`);
  return cpy;
}

/** The creature's fluff, its group's text added. `legendaryGroup`: the
 * group a creature names (`resolveCreatures(…).legendaryGroup`). */
export function creatureFluff(
  mon: Rec,
  index: FluffIndex,
  legendaryGroup: (ref: { name: string; source: string }) => Rec | undefined,
): Fluff | null {
  return fluffOf(mon, 'monsterFluff', index, {
    postProcess: (f) =>
      withLegendaryGroup(
        String(mon.name),
        f,
        mon.legendaryGroup
          ? legendaryGroup(
              mon.legendaryGroup as { name: string; source: string },
            )
          : undefined,
      ),
  });
}
