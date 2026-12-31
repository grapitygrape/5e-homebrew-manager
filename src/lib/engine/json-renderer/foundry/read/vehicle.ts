// Generated copy, edits will be replaced.
/**
 * src/foundry/read/vehicle.ts — a site vehicle's statistics and parts, as data.
 *
 * INTENT
 *   The site has six layouts for a vehicle (`vehicleType`), and each keeps the
 *   same things in other fields: a ship's Armor Class is its hull's, a war
 *   machine's hit points are an object, a mech is a creature. This reads them
 *   all into one shape: the numbers, and its parts (`VehiclePart`): what it
 *   does and what is mounted on it, each a named entry in a creature's lists.
 *
 *   Many books put a vehicle's traits, actions and weapons in sections of the
 *   text (`other`, or an object's `entries`) headed "Traits", "Actions" or
 *   "Weapons". Those headings are read like the fields they stand for. What
 *   any other section says is text (`text`): no numbers are read from it, so
 *   a ship whose Armor Class is only there has none here (`ac` is null).
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved vehicle (`_copy` applied).
 *   - `prop` and the entry's name are how side data finds a part, with the
 *     vehicle as its creature (`monsterName`), so the manager asks about the
 *     same parts (`vehicleParts`).
 */
import type { Entity } from '../entity.ts';
import { ABILITIES, readCreature, type CreatureReading } from './creature.ts';
import type { FeatureKind } from './creature-feature.ts';
import { untag } from './text.ts';

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objects = (v: unknown): Raw[] => listOf(v).filter(isObject);

/** The first number of "110 ft.", "1,000 lb." or "4½"; null when it starts with none. */
function leading(v: unknown): number | null {
  if (typeof v === 'number') return v;
  const m = /^\s*(\d[\d,]*(?:\.\d+)?)?\s*([¼½¾])?/.exec(String(v ?? ''));
  if (!m || (!m[1] && !m[2])) return null;
  return (
    Number((m[1] ?? '0').replace(/,/g, '')) +
    ({ '¼': 0.25, '½': 0.5, '¾': 0.75 }[m[2] ?? ''] ?? 0)
  );
}

export type VehicleMode = 'land' | 'water' | 'air';

/** What is mounted on a vehicle and has numbers of its own. */
export interface Mounted {
  ac: number | null;
  hp: number | null;
  dt: number | null;
  /** Who it takes to work it. */
  crew: number | null;
  /** The cover it gives them: 0.5, 0.75 or 1. */
  cover: number | null;
  /** How many of it there are. */
  count: number;
  /** In copper pieces. */
  cost: number | null;
  /** A means of moving: its speed in feet, and all its speed line says. */
  speed?: { value: number; conditions: string };
}

export interface VehiclePart {
  /** The creature's list it stands in for. */
  prop: Extract<
    FeatureKind,
    'trait' | 'action' | 'bonus' | 'reaction' | 'legendary'
  >;
  entry: { name: string; entries: unknown[] };
  mounted?: Mounted;
}

export interface VehicleReading {
  name: string;
  source: string;
  page?: number;
  /** dnd5e's kind of vehicle. */
  type: VehicleMode | 'space';
  /** Whether its fields say so: with none, `type` is the site's guess. */
  typeGiven: boolean;
  /** Its size, abilities, speeds and what it is immune to, read as a creature's. */
  base: CreatureReading;
  /** Whether it has ability scores of its own. */
  hasAbilities: boolean;
  /** A size that is no size ("Miscellaneous fighter"). */
  sizeText: string;
  /** Feet long and wide, where it says. */
  dimensions: { length: number | null; width: number | null; text: string };
  ac: number | null;
  hp: { max: number | null; dt: number | null; mt: number | null };
  crew: number | null;
  passengers: number | null;
  cargo: { value: number; units: 'tn' | 'lb' } | null;
  /** In pounds. */
  weight: number | null;
  /** In copper pieces. */
  cost: number | null;
  /** Miles an hour, by how it travels. */
  pace: Partial<Record<VehicleMode, number>>;
  /** The actions it has a turn, and the crew it needs for one, two and three. */
  actions: { max: number; crew: (number | null)[] } | null;
  /** Its text beside its parts, as entries. */
  text: unknown[];
  notes: string[];
}

/** The headings of a text's sections that stand for a list. */
const SECTIONS: [RegExp, VehiclePart['prop'], 'weapon'?][] = [
  [/^(?:special )?traits$/i, 'trait'],
  [/^actions$/i, 'action'],
  [/^bonus actions$/i, 'bonus'],
  [/^reactions$/i, 'reaction'],
  [/^legendary actions$/i, 'legendary'],
  [/^weapons$/i, 'action', 'weapon'],
];
/** "Weapon: Cannon Turret". */
const ONE_WEAPON = /^weapons?:\s*(.+)$/i;
/** "Helm (Requires 1 Crew and Grants Half Cover)", as the site names a war machine's stations. */
const STATION =
  /^(.*?)\s*\(requires (\d+) crew(?: and grants (half|three-quarters|total) cover)?\)$/i;
const COVER: Record<string, number> = {
  half: 0.5,
  'three-quarters': 0.75,
  total: 1,
};

const mountedOf = (o: Raw): Mounted => ({
  ac: leading(o.ac),
  hp: leading(o.hp),
  dt: leading(o.dt),
  crew: leading(o.crew),
  cover: null,
  count: leading(o.count) ?? 1,
  cost: objects(o.costs).map((c) => leading(c.cost))[0] ?? null,
});

/** "Move." as a name. */
const nameOf = (v: unknown) =>
  String(v ?? '')
    .trim()
    .replace(/\.$/, '');

const entryOf = (o: Raw): VehiclePart['entry'] => ({
  name: nameOf(o.name),
  entries: Array.isArray(o.entries)
    ? o.entries
    : o.entry != null
      ? [o.entry]
      : [],
});

/** The named entries in a list's or section's content, and the text around them. */
function named(content: unknown[]): { parts: Raw[]; text: unknown[] } {
  const parts: Raw[] = [];
  const text: unknown[] = [];
  for (const e of content) {
    if (!isObject(e)) text.push(e);
    else if (e.name) parts.push(e);
    else if (e.type === 'list' && objects(e.items).some((i) => i.name)) {
      const inside = named(listOf(e.items));
      parts.push(...inside.parts);
      if (inside.text.length) text.push({ ...e, items: inside.text });
    } else if (Array.isArray(e.entries)) {
      const inside = named(e.entries);
      parts.push(...inside.parts);
      if (inside.text.length) text.push({ ...e, entries: inside.text });
    } else text.push(e);
  }
  return { parts, text };
}

/** A weapon or station: with its one action's text, or its actions beside it. */
function mountedParts(o: Raw, prop: VehiclePart['prop']): VehiclePart[] {
  const own = entryOf(o);
  const actions = objects(o.action);
  const mounted = mountedOf(o);
  const only = actions.length === 1;
  return [
    {
      prop,
      entry: {
        name: own.name,
        entries: only
          ? [...own.entries, { type: 'entries', ...actions[0] }]
          : own.entries,
      },
      mounted,
    },
    ...(only
      ? []
      : actions.map((a): VehiclePart => ({
          prop: 'action',
          entry: entryOf(a),
        }))),
  ];
}

/** Oars, sails: a station that says how fast they take it. */
function movementPart(o: Raw): VehiclePart {
  const lines = [...objects(o.locomotion), ...objects(o.speed)].map((s) => ({
    type: 'item',
    name: `${o.speed && listOf(o.speed).includes(s) ? 'Speed' : 'Locomotion'} (${String(s.mode)})`,
    entries: listOf(s.entries),
  }));
  const said = objects(o.speed)
    .flatMap((s) => listOf(s.entries))
    .map((x) => untag(String(x)));
  const value = Math.max(0, ...said.map((s) => leading(s) ?? 0));
  return {
    prop: 'trait',
    entry: {
      name: nameOf(o.name),
      entries: [
        ...(o.hpNote ? [`Hit Points: ${String(o.hpNote)}`] : []),
        ...(lines.length
          ? [{ type: 'list', style: 'list-hang-notitle', items: lines }]
          : []),
        ...listOf(o.entries),
      ],
    },
    mounted: {
      ...mountedOf(o),
      ...(value && { speed: { value, conditions: said.join('; ') } }),
    },
  };
}

function stationPart(o: Raw): VehiclePart {
  const entry = entryOf(o);
  const m = STATION.exec(entry.name);
  return {
    prop: 'action',
    entry,
    mounted: {
      ...mountedOf(o),
      ...(m && {
        crew: Number(m[2]),
        cover: COVER[(m[3] ?? '').toLowerCase()] ?? null,
      }),
    },
  };
}

/** Its parts, and what else its text says. */
function split(rec: Raw): { parts: VehiclePart[]; text: unknown[] } {
  const parts: VehiclePart[] = [];
  const text: unknown[] = [];
  const add = (prop: VehiclePart['prop'], content: unknown) => {
    const inside = named(listOf(content));
    for (const o of inside.parts) parts.push({ prop, entry: entryOf(o) });
    return inside.text;
  };
  /** A text's sections: those that stand for a list, and the others. */
  const sections = (content: unknown) => {
    for (const s of listOf(content)) {
      const name = isObject(s) ? nameOf(s.name) : '';
      const one = ONE_WEAPON.exec(name);
      const is = SECTIONS.find(([re]) => re.test(name));
      if (isObject(s) && one)
        parts.push(...mountedParts({ ...s, name: one[1] }, 'action'));
      else if (!isObject(s) || !is) text.push(s);
      else if (is[2]) {
        const inside = named(listOf(s.entries));
        for (const o of inside.parts) parts.push(...mountedParts(o, is[1]));
        text.push(...inside.text);
      } else {
        const left = add(is[1], s.entries);
        if (left.length) text.push({ type: 'entries', name, entries: left });
      }
    }
  };
  add('trait', rec.trait);
  for (const o of objects(rec.control)) parts.push(...mountedParts(o, 'trait'));
  for (const o of objects(rec.movement)) parts.push(movementPart(o));
  for (const o of objects(rec.actionStation)) parts.push(stationPart(o));
  for (const o of objects(rec.station))
    parts.push(...mountedParts(o, 'action'));
  for (const o of objects(rec.weapon)) parts.push(...mountedParts(o, 'action'));
  const intro = add('action', rec.action);
  if (intro.length)
    text.push({ type: 'entries', name: 'Actions', entries: intro });
  for (const prop of ['bonus', 'reaction', 'legendary'] as const)
    text.push(...add(prop, rec[prop]));
  sections(rec.entries);
  sections(objects(rec.other).map((o) => ({ type: 'entries', ...o })));
  return { parts, text };
}

/** What a vehicle does and has mounted, in stat block order. */
export const vehicleParts = (rec: Entity): VehiclePart[] => split(rec).parts;

/** A vehicle as a creature with its parts in a creature's lists: how side data finds them. */
export function vehicleAsCreature(rec: Entity): Entity {
  const out: Raw = { ...rec };
  for (const k of ['trait', 'action', 'bonus', 'reaction', 'legendary'])
    delete out[k];
  for (const p of vehicleParts(rec))
    out[p.prop] = [...listOf(out[p.prop]), p.entry];
  return out as Entity;
}

/** How it goes where it goes ("sea" is water). */
const TERRAIN: Record<string, VehicleReading['type']> = {
  land: 'land',
  sea: 'water',
  water: 'water',
  air: 'air',
  space: 'space',
};
const MODE: Record<string, VehicleMode> = {
  walk: 'land',
  burrow: 'land',
  climb: 'land',
  swim: 'water',
  fly: 'air',
};
/** A speed's kind for a way to travel. */
const SPEED: Record<VehicleMode, 'walk' | 'swim' | 'fly'> = {
  land: 'walk',
  water: 'swim',
  air: 'fly',
};

/** The kind its fields give: its terrain, else how it moves. */
function typeOf(
  rec: Raw,
  base: CreatureReading,
): VehicleReading['type'] | undefined {
  const first = listOf(rec.terrain)
    .map((t) => TERRAIN[String(t).toLowerCase()])
    .find(Boolean);
  if (first) return first;
  if (rec.vehicleType === 'SPELLJAMMER') return 'space';
  if (rec.vehicleType === 'ELEMENTAL_AIRSHIP') return 'air';
  for (const m of objects(rec.movement).flatMap((x) => objects(x.speed))) {
    const t = TERRAIN[String(m.mode).toLowerCase().split(' ')[0]];
    if (t) return t;
  }
  const { walk, fly, swim } = base.speed;
  if (walk) return 'land';
  if (fly) return 'air';
  if (swim) return 'water';
  return undefined;
}

const LARGEST: [number, string][] = [
  [20, 'G'],
  [15, 'H'],
  [10, 'L'],
  [5, 'M'],
];

export function readVehicle(rec: Entity): VehicleReading {
  const raw = rec as Raw;
  const sizes = [raw.size ?? []].flat().map(String);
  const isSize = (s: string) => /^[TSMLHG]$/.test(s);
  const base = readCreature({
    ...rec,
    size: sizes.filter(isSize),
    // A war machine's is a number, a creature's or spelljammer's an object.
    speed: isObject(raw.speed) ? raw.speed : {},
    hp: isObject(raw.hp) && raw.vehicleType === 'CREATURE' ? raw.hp : {},
    action: undefined,
    trait: undefined,
    legendary: undefined,
  } as unknown as Entity);
  const notes = base.notes.filter((n) => !n.startsWith('initiative'));
  const given = typeOf(raw, base);
  // The site takes a vehicle with no type for a ship; the others go by land.
  const type =
    given ??
    (raw.vehicleType === 'SHIP' || raw.vehicleType == null ? 'water' : 'land');
  const mode: VehicleMode = type === 'space' ? 'air' : type;
  if (typeof raw.speed === 'number') base.speed[SPEED[mode]] = raw.speed;
  for (const o of objects(raw.movement))
    for (const s of objects(o.speed)) {
      const as = TERRAIN[String(s.mode).toLowerCase().split(' ')[0]];
      const n = Math.max(
        0,
        ...listOf(s.entries).map((x) => leading(untag(String(x))) ?? 0),
      );
      if (!as || !n) continue;
      const k = SPEED[as === 'space' ? 'air' : as];
      base.speed[k] = Math.max(base.speed[k] ?? 0, n);
    }

  const hull = isObject(raw.hull) ? raw.hull : {};
  const hp = isObject(raw.hp) ? raw.hp : { hp: raw.hp };
  const dims = listOf(raw.dimensions).map((d) => untag(String(d)));
  const [length = null, width = null] = dims.map(leading);
  if (!base.size.length && length != null)
    base.size.push(LARGEST.find(([n]) => length >= n)?.[1] ?? 'S');

  const pace: VehicleReading['pace'] = {};
  if (isObject(raw.pace))
    for (const [k, v] of Object.entries(raw.pace)) {
      const n = leading(v);
      if (MODE[k] && n != null) pace[MODE[k]] = Math.max(pace[MODE[k]] ?? 0, n);
    }
  else {
    const n = leading(raw.pace);
    if (n != null) pace[mode] = n;
  }

  const cargo = leading(raw.capCargo);
  const pounds =
    raw.vehicleType === 'INFWAR' ||
    (typeof raw.capCargo === 'string' && /\b(?:lb|pound)/i.test(raw.capCargo));
  const thresholds = isObject(raw.actionThresholds) ? raw.actionThresholds : {};
  const most = Math.min(
    3,
    Math.max(0, ...Object.keys(thresholds).map(Number).filter(Number.isFinite)),
  );
  const said = [
    ...(hull.hpNote ? [`Hit Points: ${String(hull.hpNote)}`] : []),
    ...(listOf(hull.acFrom).length
      ? [`Armor Class from ${listOf(hull.acFrom).join(', ')}.`]
      : []),
    ...(raw.capCrewNote ? [`Crew: ${String(raw.capCrewNote)}`] : []),
    ...(raw.capCreature != null
      ? [`Creature capacity: ${String(raw.capCreature)} Medium creatures.`]
      : []),
  ];
  const { text } = split(raw);
  return {
    name: base.name,
    source: base.source,
    ...(base.page != null && { page: base.page }),
    type,
    typeGiven: given != null,
    base,
    hasAbilities: ABILITIES.some((a) => raw[a] != null),
    sizeText: sizes.filter((s) => !isSize(s)).join(', '),
    dimensions: { length, width, text: dims.join(' by ') },
    ac: leading(hull.ac) ?? base.ac.value,
    hp: {
      max: leading(hull.hp) ?? leading(hp.hp) ?? base.hp.average,
      dt: leading(hull.dt) ?? leading(hp.dt),
      mt: leading(hp.mt),
    },
    crew: leading(raw.capCrew ?? raw.capCreature),
    passengers: leading(raw.capPassenger),
    cargo: cargo == null ? null : { value: cargo, units: pounds ? 'lb' : 'tn' },
    weight: leading(raw.weight),
    cost: leading(raw.cost),
    pace,
    actions: most
      ? {
          max: most,
          crew: [1, 2, 3].map((n) => leading(thresholds[n])),
        }
      : null,
    text: [...said, ...text],
    notes,
  };
}
