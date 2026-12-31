// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/trap.ts — traps, hazards and objects as dnd5e actors.
 *
 * INTENT
 *   dnd5e has no actor of its own for them. Its 2024 books make each an NPC
 *   whose kind of creature is written in ("Trap", "Hazard", "Object"), with
 *   one feature that holds the whole text and every button. So the GM puts it
 *   on the map, and what it does rolls from its sheet with the players' own
 *   saves.
 *
 *   - A trap or hazard: that one feature, its kind ("Dangerous Complex Trap")
 *     in italics first, then its text in the site's order. No code reads the
 *     text; it is a gap (`unread-text`) until side data says what it does.
 *   - An object: its Armor Class, hit points, size, speeds and immunities; a
 *     feature of its text the same way; and its actions, read as a creature's.
 *
 * REUSE NOTES
 *   - Side data for the record itself (`foundryTrap`, `foundryHazard`,
 *     `foundryObject`) goes on that feature, except `system.attributes`, which
 *     goes on the actor (`side-data.ts`). `ownFeature` finds it.
 *   - Its numbers are the text's own: with no ability scores that mean
 *     anything, nothing is worked out from them (`featureItems`, `flat`).
 *   - Pure.
 */
import { renderEntry } from '../../api/index.ts';
import type { Entity } from '../entity.ts';
import { slugify } from '../read/class.ts';
import { ABILITIES, type CreatureReading } from '../read/creature.ts';
import { readFeature } from '../read/creature-feature.ts';
import { objectParts, readObject } from '../read/object.ts';
import {
  toTrapHazardView,
  type TrapHazardData,
} from '../../traphazard/view.ts';
import { conditionTraits, damage, SIZE, TOKEN } from './creature.ts';
import { featureItems } from './creature-items.ts';
import { stableId } from './ids.ts';
import { FLAG_SCOPE } from './spell.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

type Raw = Record<string, unknown>;

export type TrapProp = 'trap' | 'hazard' | 'object';
export const TRAP_PROPS: ReadonlySet<string> = new Set([
  'trap',
  'hazard',
  'object',
]);

/** Its actor's id (a journal's `{@trap}`, `{@hazard}` or `{@object}` link finds it). */
export const trapId = (source: string, name: string, prop: TrapProp): string =>
  stableId(`${prop}:${source.toLowerCase()}:${name.toLowerCase()}`);
const featureId = (actor: string) => stableId(`${actor}:item:text`);

/** The feature of its own text on its actor; an object may have none. */
export const ownFeature = (actor: Raw): (Raw & { _id: string }) | undefined =>
  (Array.isArray(actor.items)
    ? (actor.items as (Raw & { _id: string })[])
    : []
  ).find((i) => i._id === featureId(String(actor._id)));

/** Its text as the feature that does what it says. */
const textFeature = (
  actor: string,
  name: string,
  html: string,
  source: Raw,
) => ({
  _id: featureId(actor),
  name,
  type: 'feat',
  system: {
    description: { value: html, chat: '' },
    identifier: slugify(name),
    source,
    uses: { max: '', spent: 0, recovery: [] },
    activities: {},
    type: { value: 'monster', subtype: '' },
    properties: [],
  },
  effects: [],
});

const sourceOf = (rec: Entity, ctx: FoundryExportContext): Raw => ({
  book: ctx.source.abbreviation || ctx.source.json,
  page: rec.page != null ? String(rec.page) : '',
  custom: '',
  rules: ctx.rules,
  revision: 1,
  license: '',
});

/** What an actor of any of the three has. */
interface Body {
  prop: TrapProp;
  type: { value: string; custom: string; subtype: string };
  size: string;
  ac: number | null;
  hp: { max: number | null; formula: string };
  /** An object's other statistics. */
  base?: CreatureReading;
  /** dnd5e's attitudes for a token: 0 neutral, -2 secret. */
  disposition: number;
  items: Raw[];
}

function actor(rec: Entity, b: Body, source: Raw): Raw {
  const { name, source: book } = rec as { name: string; source: string };
  const { base } = b;
  const movement: Raw = { units: 'ft', hover: base?.speed.hover ?? false };
  const ranges: Raw = {};
  if (base) {
    for (const m of ['walk', 'fly', 'swim', 'climb', 'burrow'] as const)
      if (base.speed[m] != null) movement[m] = String(base.speed[m]);
    for (const s of [
      'darkvision',
      'blindsight',
      'tremorsense',
      'truesight',
    ] as const)
      if (base.senses[s] != null) ranges[s] = base.senses[s];
  }
  return {
    _id: trapId(book, name, b.prop),
    name,
    type: 'npc',
    system: {
      identifier: slugify(name),
      abilities: Object.fromEntries(
        ABILITIES.map((a) => [
          a,
          { value: base?.abilities[a] ?? 10, proficient: 0 },
        ]),
      ),
      attributes: {
        // "flat" would take no bonus, cover or other effect.
        ac:
          b.ac == null
            ? { calc: 'flat', flat: null }
            : { calc: 'natural', flat: b.ac },
        hp: { value: b.hp.max ?? 0, max: b.hp.max ?? 0, formula: b.hp.formula },
        movement,
        senses: {
          units: 'ft',
          ranges,
          special: base?.senses.special.join('; ') ?? '',
        },
      },
      details: {
        cr: null,
        type: { ...b.type, swarm: '' },
        biography: { value: '', public: '' },
      },
      traits: {
        size: b.size,
        ...(base && {
          di: damage(base.immune),
          dr: damage(base.resist),
          dv: damage(base.vulnerable),
          ci: conditionTraits(base),
        }),
      },
      source,
    },
    prototypeToken: {
      name,
      width: TOKEN[b.size] ?? 1,
      height: TOKEN[b.size] ?? 1,
      disposition: b.disposition,
    },
    items: b.items,
    effects: [],
    flags: { [FLAG_SCOPE]: { source: book, name, exporter: `${b.prop}@1` } },
  };
}

/** `prop`: which of the two it is. */
export function trapToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
  prop: string,
): ExportedDocument {
  const trap = prop === 'hazard' ? 'hazard' : 'trap';
  const { name, source: book } = rec as { name: string; source: string };
  const view = toTrapHazardView(
    { ...rec, __prop: trap } as unknown as TrapHazardData,
    { style: ctx.rules === '2024' ? 'one' : 'classic' },
  );
  const custom = trap === 'trap' ? 'Trap' : 'Hazard';
  const text = [
    ...(view.type && view.type !== custom ? [`{@i ${view.type}}`] : []),
    ...view.parts.flatMap((p) => p.entries),
  ];
  const source = sourceOf(rec, ctx);
  const data = actor(
    rec,
    {
      prop: trap,
      type: { value: 'custom', custom, subtype: '' },
      size: 'med',
      ac: null,
      hp: { max: null, formula: '' },
      disposition: -2,
      items: [
        textFeature(
          trapId(book, name, trap),
          name,
          renderEntry(text as never, 'foundry'),
          source,
        ),
      ],
    },
    source,
  );
  return { name, data: data as ExportedDocument['data'], notes: [] };
}

export function objectToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const o = readObject(rec);
  const id = trapId(o.source, o.name, 'object');
  const source = sourceOf(rec, ctx);
  const read = objectParts(rec).map((p) =>
    readFeature(p.entry, p.prop, o.name),
  );
  const { items, notes } = featureItems(id, o.base, read, source, ctx, {
    flat: true,
  });
  const siege = rec.objectType === 'SW';
  const made = rec.creatureType != null ? o.base.type.value : '';
  const sizes = o.base.size;
  const data = actor(
    rec,
    {
      prop: 'object',
      type: {
        value: made || 'custom',
        custom: made ? '' : 'Object',
        subtype: siege ? 'Siege Weapon' : '',
      },
      size: SIZE[sizes[sizes.length - 1]] ?? 'med',
      ac: o.ac,
      hp: o.hp,
      base: o.base,
      disposition: 0,
      items: [
        ...(o.text.length
          ? [
              textFeature(
                id,
                o.name,
                renderEntry(o.text as never, 'foundry'),
                source,
              ),
            ]
          : []),
        ...(items as Raw[]),
      ],
    },
    source,
  );
  return {
    name: o.name,
    data: data as ExportedDocument['data'],
    notes: [...o.notes, ...notes],
  };
}
