// Generated copy, edits will be replaced.
/**
 * src/vehicle/view.ts — a vehicle (ship, spelljammer, elemental airship,
 * infernal war machine) or vehicle upgrade as plain display data.
 *
 * Every output builds from a VehicleView. Upstream's page
 * (js/render-vehicles.js) prints Renderer.vehicle.getRenderedString, which
 * picks a layout by `vehicleType` (SHIP when absent) and hands upgrades to
 * Renderer.vehicleUpgrade. Creature and object vehicles go to the
 * creature and object renderers, as upstream's do. Each layout here is a
 * port of upstream's `get…RenderableEntriesMeta` and section functions
 * (js/render.js); scripts/vehicle-parity.ts checks them.
 */
import { ABILITY_ABVS } from '../core/ability.ts';
import { auditRecord, type Audit } from '../core/audit.ts';
import { sizeName, sizeText } from '../core/creature-type.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { fullCondImm, fullImmRes, type ImmResValue } from '../core/immres.ts';
import { joinConjunct } from '../core/join.ts';
import { moneyToFull, moneyToFullMultiCurrency } from '../core/money.ts';
import { formatNumber, vulgarToNumber, weightToFull } from '../core/number.ts';
import { prerequisiteText } from '../core/prerequisite.ts';
import { monTraitSort } from '../core/sort.ts';
import { speedText } from '../core/speed.ts';
import type { Entry } from '../core/types.ts';
import {
  infwarCreatureCapacity,
  shipCargoCapacity,
  shipCreatureCapacity,
} from '../core/vehicle-capacity.ts';
import { toCreatureView, type CreatureView } from '../creature/view.ts';
import type { CreatureData } from '../creature/format.ts';
import {
  toObjectView,
  type ObjectData,
  type ObjectView,
} from '../object/view.ts';
import type { ResolvedVehicle } from './resolve.ts';

export type VehicleStyle = 'classic' | 'one';
type Obj = Record<string, unknown>;

/** A vehicle or upgrade record: the loose shape both upstream's loaded
 * records and our ResolvedVehicle fit. */
export interface VehicleData {
  name: string;
  source: string;
  page?: number;
  vehicleType?: string;
  upgradeType?: string[];
  entries?: Entry[];
  [k: string]: unknown;
}

/** "Armor Class 15" or, in the summary and stations, "Armor Class: 15";
 * the value may hold tags. */
export interface VehicleLine {
  /** Upstream's meta key without "entry": "ArmorClass", "Cost", …. */
  key: string;
  label: string;
  colon: boolean;
  value: string;
}

/** Entries and the depth upstream renders them at. */
export interface VehiclePart {
  entries: Entry[];
  depth: number;
}

/** A titled part of the stat block: "Hull", "Weapons: Ballistas (4)", a
 * station. An upgrade's text is one section with no title. */
export interface VehicleSection {
  /** The data prop it comes from: "hull", "weapon", "actionStation", …. */
  key: string;
  title: string;
  /** A station's "Medium Object", in italics. */
  size?: string;
  lines: VehicleLine[];
  parts: VehiclePart[];
}

interface Common {
  name: string;
  source: string;
  page?: number;
  style: VehicleStyle;
  /** "vehicle" or "vehicleUpgrade". */
  prop: string;
  versionOf?: { name: string; source: string };
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

export type VehicleKind =
  'ship' | 'spelljammer' | 'elementalAirship' | 'infwar' | 'upgrade';

export interface VehicleStatsView extends Common {
  kind: VehicleKind;
  /** Printed in italics: "Gargantuan vehicle (sea; 130 ft. by 20 ft.)",
   * an upgrade's type and prerequisite; "" when none. */
  subtitle: string;
  lines: VehicleLine[];
  /** "[Speed 40 ft.]" under the lines, muted; `title` explains it. */
  note?: { value: string; title: string };
  /** Spelljammers and elemental airships: rows of two cells. */
  summary: VehicleLine[][];
  /** STR to CHA: "{@ability str 24}" or "—"; empty when none is set. */
  abilities: { abv: string; value: string }[];
  /** Damage vulnerabilities, resistances, immunities, condition
   * immunities. */
  defenses: VehicleLine[];
  sections: VehicleSection[];
}

export type VehicleView =
  | VehicleStatsView
  | (Common & { kind: 'creature'; creature: CreatureView })
  | (Common & { kind: 'object'; object: ObjectView });

// --- shared pieces -------------------------------------------------------------

const line = (
  key: string,
  label: string,
  value: string,
  colon = false,
): VehicleLine => ({ key, label, colon, value });

const some = <T>(xs: (T | null | false | undefined)[]) =>
  xs.filter((x): x is T => !!x);

/** Renderer.vehicle._getAbilitySection: all six, or none. */
function abilities(v: Obj): VehicleStatsView['abilities'] {
  if (!ABILITY_ABVS.some((ab) => v[ab] != null)) return [];
  return ABILITY_ABVS.map((abv) => ({
    abv,
    value: v[abv] == null ? '—' : `{@ability ${abv} ${v[abv]}}`,
  }));
}

/** Renderer.vehicle.getVehicleRenderableEntriesMeta, in
 * _getResImmVulnSection's order. */
const defenses = (v: Obj): VehicleLine[] =>
  some([
    !!v.vulnerable &&
      line(
        'DamageVulnerabilities',
        'Damage Vulnerabilities',
        fullImmRes(v.vulnerable as ImmResValue[]),
      ),
    !!v.resist &&
      line(
        'DamageResistances',
        'Damage Resistances',
        fullImmRes(v.resist as ImmResValue[]),
      ),
    !!v.immune &&
      line(
        'DamageImmunities',
        'Damage Immunities',
        fullImmRes(v.immune as ImmResValue[]),
      ),
    !!v.conditionImmune &&
      line(
        'ConditionImmunities',
        'Condition Immunities',
        fullCondImm(v.conditionImmune as ImmResValue[]),
      ),
  ]);

/** Renderer.vehicle._getTraitSection: traits sorted, at depth 2. Upstream
 * passes its renderer where getOrderedTraits wants options, so spell
 * traits never join. */
function traitSection(v: Obj): VehicleSection[] {
  const traits = v.trait as Obj[] | undefined;
  if (!traits) return [];
  return [
    {
      key: 'trait',
      title: 'Traits',
      lines: [],
      parts: [{ entries: [...traits].sort(monTraitSort) as Entry[], depth: 2 }],
    },
  ];
}

/** "Based on …", the travel-pace note's hover. */
const paceNoteTitle = (style: VehicleStyle) =>
  style === 'classic'
    ? 'Based on "Special Travel Pace," DMG p242'
    : 'Based on "Travel Pace," XDMG p39';

// --- ships ---------------------------------------------------------------------

/** Renderer.vehicle.ship.getSectionHpEntriesMeta_. */
const hpLines = (e: Obj, isEach = false): VehicleLine[] =>
  some([
    !!e.ac && line('ArmorClass', 'Armor Class', String(e.ac)),
    !!e.hp &&
      line(
        'HitPoints',
        'Hit Points',
        `${e.hp}${isEach ? ' each' : ''}${e.dt ? ` (damage threshold ${e.dt})` : ''}${e.hpNote ? `; ${e.hpNote}` : ''}`,
      ),
  ]);

const hangList = (label: string, x: Obj): VehiclePart => ({
  // getLocomotionEntries / getSpeedEntries, rendered at depth 0.
  entries: [
    {
      type: 'list',
      style: 'list-hang-notitle',
      items: [
        { type: 'item', name: `${label} (${x.mode})`, entries: x.entries },
      ],
    } as Entry,
  ],
  depth: 0,
});

/** getOtherSection_ (and control's, without its prefix). */
const otherSection = (key: string, title: string, o: Obj): VehicleSection => ({
  key,
  title,
  lines: hpLines(o),
  parts: [{ entries: (o.entries as Entry[]) ?? [], depth: 1 }],
});

function ship(v: Obj, style: VehicleStyle) {
  const others = (v.other as Obj[] | undefined) ?? [];
  const dims = [
    v.terrain ? joinConjunct(v.terrain as string[], ', ', ' and ') : null,
    v.dimensions ? (v.dimensions as string[]).join(' by ') : null,
  ]
    .filter(Boolean)
    .join('; ');
  const pace = v.pace as number | undefined;
  // getCrewCargoPaceSection_ shows nothing unless one of these is set
  // (initiative isn't among them).
  const shown =
    v.capCrew != null ||
    v.capPassenger != null ||
    v.capCargo != null ||
    pace != null;
  const lines = shown
    ? some([
        (v.capCrew != null || v.capPassenger != null) &&
          line(
            'CreatureCapacity',
            'Creature Capacity',
            shipCreatureCapacity(v),
          ),
        v.capCargo != null &&
          line('CargoCapacity', 'Cargo Capacity', shipCargoCapacity(v)),
        !!v.initiative &&
          line('Initiative', 'Initiative', `{@initiative ${v.initiative}}`),
        pace != null &&
          line(
            'TravelPace',
            'Travel Pace',
            `${pace} miles per hour (${pace * 24} miles per day)`,
          ),
      ])
    : [];
  const sections: VehicleSection[] = [
    ...(v.action
      ? [
          {
            key: 'action',
            title: 'Actions',
            lines: [],
            parts: [{ entries: v.action as Entry[], depth: 1 }],
          },
        ]
      : []),
    // UA ships' "Actions" go first, to match the later printed layout.
    ...others
      .filter((o) => o.name === 'Actions')
      .map((o) => otherSection('other', String(o.name), o)),
    ...(v.hull
      ? [
          {
            key: 'hull',
            title: 'Hull',
            lines: hpLines(v.hull as Obj),
            parts: [],
          },
        ]
      : []),
    ...traitSection(v),
    ...((v.control as Obj[] | undefined) ?? []).map((c) =>
      otherSection('control', `Control: ${c.name}`, c),
    ),
    ...((v.movement as Obj[] | undefined) ?? []).map((m) => ({
      key: 'movement',
      title: `${m.isControl ? 'Control and ' : ''}Movement: ${m.name}`,
      lines: hpLines(m),
      parts: [
        ...((m.locomotion as Obj[] | undefined) ?? []).map((x) =>
          hangList('Locomotion', x),
        ),
        ...((m.speed as Obj[] | undefined) ?? []).map((x) =>
          hangList('Speed', x),
        ),
      ],
    })),
    ...((v.weapon as Obj[] | undefined) ?? []).map((w) => ({
      key: 'weapon',
      title: `Weapons: ${w.name}${w.count ? ` (${w.count})` : ''}`,
      lines: hpLines(w, !!w.count),
      parts: [{ entries: (w.entries as Entry[]) ?? [], depth: 1 }],
    })),
    ...others
      .filter((o) => o.name !== 'Actions')
      .map((o) => otherSection('other', String(o.name), o)),
  ];
  return {
    subtitle: `${sizeName(String(v.size))} vehicle${dims ? ` (${dims})` : ''}`,
    lines,
    ...(pace != null
      ? {
          note: {
            value: `[{@b Speed} ${pace * 10} ft.]`,
            title: paceNoteTitle(style),
          },
        }
      : {}),
    sections,
  };
}

// --- spelljammers and elemental airships ---------------------------------------

/** spelljammerElementalAirship._getRenderableEntriesMeta_getPtPace. */
function pacePart(v: Obj): string {
  const pace = v.pace as Record<string, string | number> | undefined;
  if (!pace) return '';
  const isMulti = Object.keys(pace).length > 1;
  return ['walk', 'burrow', 'climb', 'fly', 'swim']
    .filter((mode) => pace[mode])
    .map(
      (mode) =>
        `{@tip ${isMulti && mode !== 'walk' ? `${mode} ` : ''}${pace[mode]} mph|${vulgarToNumber(pace[mode]) * 24} miles per day}`,
    )
    .join(', ');
}

/** spelljammerElementalAirship.getRenderableEntriesMeta: the summary
 * cells both layouts share. */
function airCells(v: Obj) {
  const hull = v.hull as Obj | undefined;
  const cargo = v.capCargo as number | undefined;
  const c = (key: string, label: string, value: unknown) =>
    line(key, label, String(value), true);
  return {
    ac: c(
      'Ac',
      'Armor Class',
      hull?.ac
        ? `${hull.ac}${hull.acFrom ? ` (${(hull.acFrom as string[]).join(', ')})` : ''}`
        : '—',
    ),
    cargo: c(
      'Cargo',
      'Cargo',
      cargo ? `${cargo} ton${cargo === 1 ? '' : 's'}` : '—',
    ),
    hp: c('HitPoints', 'Hit Points', hull?.hp ?? '—'),
    crew: c(
      'Crew',
      'Crew',
      `${v.capCrew ?? '—'}${v.capCrewNote ? ` ${v.capCrewNote}` : ''}`,
    ),
    dt: c('DamageThreshold', 'Damage Threshold', hull?.dt ?? '—'),
    cost: c(
      'Cost',
      'Cost',
      v.cost != null ? moneyToFull(v, 'cost', 'costMult') : '—',
    ),
  };
}

/** spelljammerElementalAirship.getStationSection_. */
function station(
  key: string,
  title: string,
  e: Obj,
  isDisplayEmptyCost: boolean,
): VehicleSection {
  const costs = e.costs as Obj[] | undefined;
  const cost = costs?.length
    ? costs
        .map(
          (c) =>
            `${moneyToFull(c, 'cost', 'costMult') || '—'}${c.note ? ` (${c.note})` : ''}`,
        )
        .join(', ')
    : '—';
  const entries = e.entries as Entry[] | undefined;
  return {
    key,
    title,
    ...(e.size ? { size: `${sizeText(e.size)} Object` } : {}),
    lines: some([
      line(
        'ArmorClass',
        'Armor Class',
        e.ac == null ? '—' : String(e.ac),
        true,
      ),
      line('HitPoints', 'Hit Points', e.hp == null ? '—' : String(e.hp), true),
      (isDisplayEmptyCost || !!costs?.length) &&
        line('Cost', 'Cost', cost, true),
    ]),
    parts: [
      ...(entries?.length ? [{ entries, depth: 1 }] : []),
      ...((e.action as Entry[] | undefined) ?? []).map((a) => ({
        entries: [a],
        depth: 2,
      })),
    ],
  };
}

const many = (e: Obj) => e.count != null && (e.count as number) > 1;

function spelljammer(v: Obj, style: VehicleStyle) {
  const c = airCells(v);
  const speed =
    v.speed != null ? speedText(v, style, { isSkipZeroWalk: true }) : '';
  const pace = pacePart(v);
  const speedPace = [speed, speed ? `(${pace})` : pace]
    .filter(Boolean)
    .join(' ');
  return {
    summary: [
      [c.ac, c.cargo],
      [c.hp, c.crew],
      [
        c.dt,
        line(
          'KeelBeam',
          'Keel/Beam',
          ((v.dimensions as string[]) ?? ['—']).join('/'),
          true,
        ),
      ],
      [line('Speed', 'Speed', speedPace, true), c.cost],
    ],
    sections: ((v.weapon as Obj[] | undefined) ?? []).map((w) =>
      station(
        'weapon',
        `${many(w) ? `${w.count} ` : ''}${w.name}${w.crew ? ` (Crew: ${w.crew}${many(w) ? ' each' : ''})` : ''}`,
        w,
        true,
      ),
    ),
  };
}

function elementalAirship(v: Obj, style: VehicleStyle) {
  const c = airCells(v);
  const speed =
    v.speed != null ? speedText(v, style, { isSkipZeroWalk: true }) : '';
  const pacePt = [pacePart(v), speed ? `(${speed})` : null]
    .filter(Boolean)
    .join(' ');
  const st = (key: string) => (e: Obj) =>
    station(key, `${e.name}${many(e) ? ` (${e.count})` : ''}`, e, false);
  return {
    summary: [
      [c.ac, c.crew],
      [
        c.hp,
        line('Passengers', 'Passengers', String(v.capPassenger || '—'), true),
      ],
      [c.dt, c.cargo],
      [line('Speed', 'Speed', pacePt, true), c.cost],
    ],
    sections: [
      ...((v.weapon as Obj[] | undefined) ?? []).map(st('weapon')),
      ...((v.station as Obj[] | undefined) ?? []).map(st('station')),
    ],
  };
}

// --- infernal war machines -----------------------------------------------------

/** Renderer.monster.getCompactRenderedStringSection at depth 2: the title
 * with any `${key}Note`, the `${key}Header` intro, the entries. */
function monsterSection(v: Obj, key: string, title: string): VehicleSection[] {
  if (!v[key]) return [];
  const note = v[`${key}Note`];
  const intro = v[`${key}Header`] as Entry[] | undefined;
  return [
    {
      key,
      title: `${title}${note ? ` (${note})` : ''}`,
      lines: [],
      parts: [
        ...(intro ? [{ entries: intro, depth: 1 }] : []),
        { entries: v[key] as Entry[], depth: 2 },
      ],
    },
  ];
}

/** " (12,000 lb.)"; upstream throws without a weight, we leave it out. */
function weight(v: Obj, audit?: Audit): string {
  if (v.weight != null) return ` (${formatNumber(v.weight as number)} lb.)`;
  audit?.note({
    kind: 'vehicle-field-missing',
    record: auditRecord(v),
    where: 'weight',
    detail: 'no weight',
  });
  return '';
}

function infwar(v: Obj, audit?: Audit) {
  const hp = v.hp as Obj;
  const dexMod = Math.floor(((v.dex as number) - 10) / 2);
  const dtMt = [
    hp.dt != null ? `damage threshold ${hp.dt}` : null,
    hp.mt != null ? `mishap threshold ${hp.mt}` : null,
  ]
    .filter(Boolean)
    .join(', ');
  // An `ac` as written. Upstream's `ent.ac ?? dexMod === 0 ? …` prints
  // "19" for any `ac`; the call (decision 21) is the value, noted where
  // it differs.
  if (v.ac != null && String(v.ac) !== '19')
    audit?.note({
      kind: 'vehicle-ac-upstream-19',
      record: auditRecord(v),
      where: 'ac',
      detail: String(v.ac),
    });
  const ac =
    v.ac != null
      ? String(v.ac)
      : dexMod === 0
        ? '19'
        : `${19 + dexMod} (19 while motionless)`;
  const speed = v.speed as number;
  return {
    subtitle: `${sizeName(String(v.size))} vehicle${weight(v, audit)}`,
    lines: [
      line('CreatureCapacity', 'Creature Capacity', infwarCreatureCapacity(v)),
      line(
        'CargoCapacity',
        'Cargo Capacity',
        weightToFull(v.capCargo as number),
      ),
      line('ArmorClass', 'Armor Class', ac),
      line('HitPoints', 'Hit Points', `${hp.hp}${dtMt ? ` (${dtMt})` : ''}`),
      line('Speed', 'Speed', `${speed} ft.`),
    ],
    sections: [
      ...traitSection(v),
      ...monsterSection(v, 'actionStation', 'Action Stations'),
      ...monsterSection(v, 'reaction', 'Reactions'),
    ],
  };
}

// --- upgrades ------------------------------------------------------------------

/** Parser.vehicleUpgradeTypeToFull's table. */
export const VEHICLE_UPGRADE_TYPE_TO_FULL: Record<string, string> = {
  'SHP:H': 'Ship Upgrade, Hull',
  'SHP:M': 'Ship Upgrade, Movement',
  'SHP:W': 'Ship Upgrade, Weapon',
  'SHP:F': 'Ship Upgrade, Figurehead',
  'SHP:O': 'Ship Upgrade, Miscellaneous',
  'IWM:W': 'Infernal War Machine Variant, Weapon',
  'IWM:A': 'Infernal War Machine Upgrade, Armor',
  'IWM:G': 'Infernal War Machine Upgrade, Gadget',
};

/** Parser.vehicleTypeToFull, the type column of upstream's list. */
export const VEHICLE_TYPE_TO_FULL: Record<string, string> = {
  SHIP: 'Ship',
  SPELLJAMMER: 'Spelljammer Ship',
  ELEMENTAL_AIRSHIP: 'Elemental Airship',
  INFWAR: 'Infernal War Machine',
  CREATURE: 'Creature',
  OBJECT: 'Object',
};

function upgrade(
  v: Obj,
  style: VehicleStyle,
  brewTypes: Record<string, string>,
) {
  const types = v.upgradeType as string[] | undefined;
  // Upstream joins the type names inside a template, so they read "a,b".
  const summary = [
    types
      ? types
          .map((t) => VEHICLE_UPGRADE_TYPE_TO_FULL[t] ?? brewTypes[t] ?? t)
          .join(',')
      : null,
    v.prerequisite
      ? prerequisiteText(v.prerequisite as Obj[], { style })
      : null,
  ]
    .filter(Boolean)
    .join(', ');
  return {
    subtitle: summary,
    lines: some([
      v.cost != null &&
        line(
          'Cost',
          'Cost',
          moneyToFullMultiCurrency(v.cost as number, undefined, style),
          true,
        ),
    ]),
    sections: [
      {
        key: 'entries',
        title: '',
        lines: [],
        parts: [{ entries: (v.entries as Entry[]) ?? [], depth: 2 }],
      },
    ],
  };
}

// --- the view ------------------------------------------------------------------

export interface VehicleViewOptions {
  style: VehicleStyle;
  /** A homebrew file's `_meta.vehicleUpgradeTypes`, for its upgrades'
   * type names. */
  upgradeTypes?: Record<string, string>;
  /** Notes where we keep going and upstream throws (src/core/audit.ts). */
  audit?: Audit;
}

/** `ent`: one record from `resolveVehicles` / `resolveBrewVehicles` (or
 * upstream's loaded record). */
export function toVehicleView(
  ent: ResolvedVehicle | VehicleData,
  { style, upgradeTypes = {}, audit }: VehicleViewOptions,
): VehicleView {
  const v = ent as Obj & VehicleData;
  const prop = v.upgradeType ? 'vehicleUpgrade' : 'vehicle';
  const base =
    v._versionBase_isVersion &&
    typeof v._versionBase_name === 'string' &&
    typeof v._versionBase_source === 'string'
      ? { name: v._versionBase_name, source: v._versionBase_source }
      : undefined;
  const common: Common = {
    name: v.name,
    source: v.source,
    page: v.page,
    style,
    prop,
    ...(base ? { versionOf: base } : {}),
    sourceNotes: sourceNotes(v as FooterProps, {
      tag: prop === 'vehicle' ? 'vehicle' : 'vehupgrade',
    }),
  };
  const stats = (
    kind: VehicleKind,
    parts: Partial<VehicleStatsView>,
  ): VehicleStatsView => ({
    ...common,
    kind,
    subtitle: '',
    lines: [],
    summary: [],
    abilities: [],
    defenses: [],
    sections: [],
    ...parts,
  });

  if (v.upgradeType) return stats('upgrade', upgrade(v, style, upgradeTypes));
  switch (v.vehicleType ?? 'SHIP') {
    case 'SHIP':
      return stats('ship', {
        ...ship(v, style),
        abilities: abilities(v),
        defenses: defenses(v),
      });
    case 'SPELLJAMMER':
      return stats('spelljammer', spelljammer(v, style));
    case 'ELEMENTAL_AIRSHIP':
      return stats('elementalAirship', elementalAirship(v, style));
    case 'INFWAR': {
      const { subtitle, lines, sections } = infwar(v, audit);
      const speed = v.speed as number;
      return stats('infwar', {
        subtitle,
        lines,
        note: {
          value: `[{@b Travel Pace} ${Math.floor(speed / 10)} miles per hour (${Math.floor((speed * 24) / 10)} miles per day)]`,
          title: paceNoteTitle(style),
        },
        abilities: abilities(v),
        defenses: defenses(v),
        sections,
      });
    }
    case 'CREATURE':
      return {
        ...common,
        kind: 'creature',
        creature: toCreatureView(v as unknown as CreatureData, { style }),
      };
    case 'OBJECT':
      return {
        ...common,
        kind: 'object',
        object: {
          ...toObjectView(v as ObjectData, { style }),
          sourceNotes: common.sourceNotes,
        },
      };
    default:
      throw new Error(`Unhandled vehicle type "${v.vehicleType}"`);
  }
}
