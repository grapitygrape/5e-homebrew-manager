// Generated copy of 5etools-rebuild src/object/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object/view.ts — an object (a statue, a siege weapon, a mechanical
 * construct) as plain display data.
 *
 * Every output builds from an ObjectView. Upstream's page
 * (js/render-objects.js, Renderer.object.getRenderedString) shows the
 * name, the size line in italics ("Large object"), the attribute lines
 * (Renderer.object.getObjectRenderableEntriesMeta, in its order), the
 * entries, the action entries and the source.
 * scripts/object-parity.ts checks it.
 */
import { ABILITY_ABVS } from '../core/ability.ts';
import { sizeText, typeText } from '../core/creature-type.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { fullCondImm, fullImmRes, type ImmResValue } from '../core/immres.ts';
import { sensesEntry } from '../core/senses.ts';
import { speedText } from '../core/speed.ts';
import type { Entry } from '../core/types.ts';
import {
  shipCargoCapacity,
  shipCreatureCapacity,
} from '../core/vehicle-capacity.ts';
import type { ResolvedObject } from './resolve.ts';

export type ObjectStyle = 'classic' | 'one';

/** An object record: the loose shape both upstream's loaded records and
 * our ResolvedObject fit. */
export interface ObjectData {
  name: string;
  source: string;
  page?: number;
  /** "GEN" (generic, any size), "SW" (siege weapon), "U" (unknown). */
  objectType?: string;
  size?: string | string[];
  creatureType?: unknown;
  ac?: number | string | { special: string };
  hp?: number | string | { special: string };
  entries?: Entry[];
  actionEntries?: Entry[];
  [k: string]: unknown;
}

/** One "Label: value" line; the value may hold tags. */
export interface ObjectAttribute {
  /** The meta's key without "entry": "ArmorClass", "Speed", …. */
  key: string;
  label: string;
  value: string;
}

export interface ObjectView {
  name: string;
  source: string;
  page?: number;
  style: ObjectStyle;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** "Large object", "Variable size object"; printed in italics. */
  size: string;
  attributes: ObjectAttribute[];
  entries: Entry[];
  actionEntries: Entry[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

const special = (v: unknown) =>
  v && typeof v === 'object' && 'special' in v
    ? String((v as { special: unknown }).special)
    : String(v);

/** Renderer.object.getObjectRenderableEntriesMeta's attribute lines, in
 * RENDERABLE_ENTRIES_PROP_ORDER__ATTRIBUTES order; absent ones left out. */
export function objectAttributes(
  o: ObjectData,
  style: ObjectStyle,
): ObjectAttribute[] {
  const out: (ObjectAttribute | null)[] = [
    o.capCrew != null || o.capPassenger != null
      ? {
          key: 'CreatureCapacity',
          label: 'Creature Capacity',
          value: shipCreatureCapacity(o),
        }
      : null,
    o.capCargo != null
      ? { key: 'CargoCapacity', label: 'Cargo Capacity', value: shipCargoCapacity(o) }
      : null,
    o.ac != null
      ? { key: 'ArmorClass', label: 'Armor Class', value: special(o.ac) }
      : null,
    o.hp != null
      ? { key: 'HitPoints', label: 'Hit Points', value: special(o.hp) }
      : null,
    o.speed != null
      ? { key: 'Speed', label: 'Speed', value: speedText(o, style) }
      : null,
    ABILITY_ABVS.some((ab) => o[ab] != null)
      ? {
          key: 'AbilityScores',
          label: 'Ability Scores',
          value: ABILITY_ABVS.filter((ab) => o[ab] != null)
            .map((ab) => `${ab.toUpperCase()} {@ability ${ab} ${o[ab]}}`)
            .join(', '),
        }
      : null,
    o.immune != null
      ? {
          key: 'DamageImmunities',
          label: 'Damage Immunities',
          value: fullImmRes(o.immune as ImmResValue[]),
        }
      : null,
    o.resist
      ? {
          key: 'DamageResistances',
          label: 'Damage Resistances',
          value: fullImmRes(o.resist as ImmResValue[]),
        }
      : null,
    o.vulnerable
      ? {
          key: 'DamageVulnerabilities',
          label: 'Damage Vulnerabilities',
          value: fullImmRes(o.vulnerable as ImmResValue[]),
        }
      : null,
    o.conditionImmune
      ? {
          key: 'ConditionImmunities',
          label: 'Condition Immunities',
          value: fullCondImm(o.conditionImmune as ImmResValue[]),
        }
      : null,
    o.senses
      ? { key: 'Senses', label: 'Senses', value: sensesEntry(o.senses, style, { titleCase: false }) }
      : null,
  ];
  return out.filter((a): a is ObjectAttribute => !!a);
}

/** The size line: "Large object", "Medium or Small construct",
 * "Variable size object" for a generic one. */
export const objectSizeLine = (o: ObjectData): string =>
  o.objectType !== 'GEN'
    ? `${sizeText(o.size)} ${o.creatureType ? typeText(o.creatureType).text : 'object'}`
    : 'Variable size object';

/** `ent`: one record from `resolveObjects` / `resolveBrewObjects` (or
 * upstream's loaded record). */
export function toObjectView(
  ent: ResolvedObject | ObjectData,
  { style }: { style: ObjectStyle },
): ObjectView {
  const o = ent as ObjectData;
  const base =
    o._versionBase_isVersion &&
    typeof o._versionBase_name === 'string' &&
    typeof o._versionBase_source === 'string'
      ? { name: o._versionBase_name, source: o._versionBase_source }
      : undefined;
  return {
    name: o.name,
    source: o.source,
    page: o.page,
    style,
    ...(base ? { versionOf: base } : {}),
    size: objectSizeLine(o),
    attributes: objectAttributes(o, style),
    entries: o.entries ?? [],
    actionEntries: o.actionEntries ?? [],
    sourceNotes: sourceNotes(o as FooterProps, { tag: 'object' }),
  };
}
