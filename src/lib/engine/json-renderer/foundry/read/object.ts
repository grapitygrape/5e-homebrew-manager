// Generated copy, edits will be replaced.
/**
 * src/foundry/read/object.ts — a site object's statistics and actions, as data.
 *
 * INTENT
 *   An object (a ballista, a barrel, a door) has an Armor Class, hit points,
 *   text of its own and named actions. The actions are read as a creature's
 *   are; an attack the site keeps in fields (`attackEntries`, `hitEntries`)
 *   is put in the words a stat block has them in first.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved object (`_copy` applied).
 *   - An action's `prop` and name are how side data finds it, with the object
 *     as its creature (`monsterName`), so the manager asks about the same
 *     ones (`objectParts`).
 */
import type { Entity } from '../entity.ts';
import { readCreature, type CreatureReading } from './creature.ts';
import { untag } from './text.ts';

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export interface ObjectPart {
  prop: 'action';
  entry: { name: string; entries: unknown[] };
}

export interface ObjectReading {
  name: string;
  source: string;
  page?: number;
  /** Its size, abilities, speeds, senses and what it is immune to. */
  base: CreatureReading;
  ac: number | null;
  hp: { max: number | null; formula: string };
  /** Its text, beside its actions. */
  text: unknown[];
  notes: string[];
}

/** An attack in fields as a stat block words it. */
function attackLine(e: unknown): unknown {
  if (!isObject(e) || e.type !== 'attack') return e;
  const line = (v: unknown) => listOf(v).filter((x) => typeof x === 'string');
  const attack = line(e.attackEntries);
  const hit = line(e.hitEntries);
  if (
    attack.length !== listOf(e.attackEntries).length ||
    hit.length !== listOf(e.hitEntries).length
  )
    return e;
  const kind = String(e.attackType ?? '').toLowerCase();
  return `${kind ? `{@atk ${kind}} ` : ''}${attack.join(' ')} {@h}${hit.join(' ')}`;
}

/** Its actions, and what of them has no name. */
function split(rec: Raw): { parts: ObjectPart[]; rest: unknown[] } {
  const parts: ObjectPart[] = [];
  const rest: unknown[] = [];
  for (const e of listOf(rec.actionEntries)) {
    const own = isObject(e) ? String(e.name ?? '').trim() : '';
    if (isObject(e) && e.type === 'attack')
      parts.push({
        prop: 'action',
        entry: {
          name: own || String(rec.name ?? ''),
          entries: [attackLine(e)],
        },
      });
    else if (own)
      parts.push({
        prop: 'action',
        entry: {
          name: own,
          entries: listOf((e as Raw).entries).map(attackLine),
        },
      });
    else rest.push(e);
  }
  return { parts, rest };
}

/** An object's actions, each a named entry in a creature's list. */
export const objectParts = (rec: Entity): ObjectPart[] => split(rec).parts;

/** The object as a creature with those lists, for its side data. */
export const objectAsCreature = (rec: Entity): Entity =>
  ({ ...rec, action: objectParts(rec).map((p) => p.entry) }) as Entity;

/** "22 (5d8)": all of it a number, with the dice it is rolled with. */
const PLAIN = /^\s*(\d[\d,]*)\s*(?:\(\s*(\d+d\d+(?:\s*[+-]\s*\d+)?)\s*\))?\s*$/;
const special = (v: unknown): string =>
  untag(String(isObject(v) ? v.special : (v ?? ''))).trim();

export function readObject(rec: Entity): ObjectReading {
  const raw = rec as Raw;
  const base = readCreature({
    ...rec,
    type: raw.creatureType ?? 'object',
    ac: undefined,
    hp: {},
  } as unknown as Entity);
  const notes = [...base.notes];
  const number = (v: unknown, what: string) => {
    const text = special(v);
    const m = PLAIN.exec(text);
    if (m) return { value: Number(m[1].replace(/,/g, '')), dice: m[2] ?? '' };
    // "--" and "N/A" say it has none.
    if (/\w/.test(text) && !/^n\/?a$/i.test(text))
      notes.push(`${what}: ${text}`);
    return { value: null, dice: '' };
  };
  const ac = number(raw.ac, 'Armor Class');
  const hp = number(raw.hp, 'Hit Points');
  return {
    name: base.name,
    source: base.source,
    ...(base.page != null && { page: base.page }),
    base,
    ac: ac.value,
    hp: { max: hp.value, formula: hp.dice },
    text: [...listOf(raw.entries), ...split(raw).rest],
    notes,
  };
}
