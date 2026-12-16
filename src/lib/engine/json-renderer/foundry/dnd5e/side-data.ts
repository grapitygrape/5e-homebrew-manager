// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/side-data.ts — a homebrew file's Foundry side data,
 * merged into the documents the export writes.
 *
 * INTENT
 *   Creators already wrote dnd5e data for their records, for the import
 *   tool: activities, effects, uses, art (`read/side-data.ts` finds it).
 *   It's plain dnd5e data, so the export applies it on top of what it
 *   reads from the record, and existing brews keep their work. It is also
 *   the shape the manager's LLM intake pass is to write, so each rule is
 *   one stated here and tested.
 *
 * WHERE
 *   One step after every writer has run (`applySideDataToExport`, called by
 *   `exportForFoundry`): each document says which record it came from
 *   (`ExportedDocument.origin`), and a creature's traits and actions are
 *   found among its actor's items by name. Doing it once, after the
 *   writers, keeps them free of it, lets a skipped feature's grants be
 *   removed from the documents that grant it, lets a summon find the
 *   export's own creature, and reports side data that matched nothing.
 *
 * RULES (the import tool's, unless marked)
 *   - `system`: merged over ours, side data winning. Dotted keys
 *     ("uses.max") are paths. Old-style uses (`per`, a recovery formula)
 *     become dnd5e 6's recovery list, as dnd5e migrates them. A weapon's
 *     old `damage.parts` (`[["1d8 + @mod", "slashing"], …]`) become its
 *     `damage.base` and `damage.versatile` (a string) its versatile damage,
 *     as dnd5e 6's `WeaponData` migration reads them (not when the side
 *     data gives `damage.base` itself), and the parts after the first go
 *     on its attack, as dnd5e's migration puts them on the attack it makes
 *     (2026-12-15: ours, since the item writer always writes a
 *     base, which stops dnd5e's own migration). An old item-level
 *     `activation`, `range` and `target` go on our activities, and
 *     `ability`, `actionType` ("mwak"…), `critical` and `attack` on our
 *     attack (`ability` on a check too), as dnd5e's migration puts them
 *     on the activity it makes (ours; not when the side data's
 *     activities replace ours). Other fields dnd5e 4 moved into
 *     activities (`save`, `formula`…), and those none of ours takes,
 *     stay, noted: dnd5e only reads them on an item with no activities.
 *   - `activities`: they are the document's activities, ours dropped (an
 *     empty list means none). With `_merge.activities` they're added to ours
 *     instead (ours: the import tool's last source, as its generated item
 *     effects are); one with our activity's id, or its type and name (or
 *     its type, when we have one of that type and it has no other name),
 *     replaces ours. Each gets an id (its `foundryId` padded with "x" to 16,
 *     as the import tool pads it, else stable from the document's id and
 *     its place), dnd5e's defaults where it leaves them out (`activity()`),
 *     its `description`/`descriptionEntries` as HTML, and links to effects,
 *     activities, summoned creatures and spells resolved.
 *     On a loot or container item, which dnd5e gives no activities, they
 *     are noted: Foundry drops them (ours).
 *   - `effects`: in Foundry 14's shape (decision 42): `changes` with a
 *     `mode` become `system.changes` with a `type` (0 custom, 1 multiply,
 *     2 add, 3 downgrade, 4 upgrade, 5 override; a name in any case) and
 *     phase "initial"; a key starting "data." is read as "system."
 *     (Foundry 10's rename; the import tool refuses it, marked: ours), and
 *     a key dnd5e has renamed since ("system.attributes.movement.walk",
 *     "system.bonuses.mwak.attack") as dnd5e's own `SHIM_FIELDS` renames
 *     it (ours: dnd5e only redirects them while it applies them). An old
 *     `duration` (`seconds`, `rounds`, `turns`, `startTime`…) is Foundry
 *     14's `{value, units}` and `start`, as Foundry migrates it (ours).
 *     Ids as activities'. They replace ours, or with
 *     `_merge.effects` join them. Effects only our dropped activities
 *     applied go with them; an activity's link to an effect the document
 *     doesn't have is dropped.
 *   - `img` replaces ours; `advancement` is added (stable ids), a
 *     ScaleValue replacing ours of the same identifier (ours), its dice in
 *     dnd5e 6's `{number, faces}` when written as `{n, die}`; `flags`
 *     and an actor's `prototypeToken` are merged, side data winning;
 *     `identifier` replaces ours, except on a class or subclass (their
 *     subclasses and scale values use it: noted).
 *   - `isIgnored` (a class or subclass feature): not exported, as the
 *     import tool leaves it out; grants of it are removed.
 *   - `entries` (features): the description.
 *   - `type` (an item's dnd5e type, "consumable"): the item writer reads
 *     it before writing (`ctx.sideDataType`), so the item is that type with
 *     that type's fields; elsewhere it's noted.
 *   - `subEntities` (more records to import with it: `{item: [...]}`,
 *     5etools item records with their own inline side data): each is
 *     written by the item writer into the export's Items compendium (made
 *     when the file has no items of its own), where its side data applies
 *     like any item's (`addSubEntities`, before the merge). A class or
 *     subclass feature, an optional feature or a feat grants them: an
 *     ItemGrant at the feature's level (0 for a feat or optional feature),
 *     as dnd5e's 2024 feats grant theirs (2026-12-15); dnd5e applies
 *     a granted feature's own advancement, so a class granting the feature
 *     grants its items too. An item's (one item's other forms) are only
 *     written; anything else's too, noted. An item the export already
 *     writes (same name and source) is granted, not written twice.
 *   - Noted, not read: `entryData` (5etools fields for the import tool to
 *     read), `subEntities` on a creature's trait or action, `advice`,
 *     `chooseSystem`, `actorTokenMod`. Nothing to do:
 *     `ignoreSrdActivities`/`ignoreSrdEffects` (the import tool's own copy
 *     of the SRD's data, which the export doesn't make), `migrationVersion`.
 *   - A consumption target naming another item (`{consumes: {name:
 *     "Sorcery Points"}}`) spends that feature's uses, as dnd5e 6 names
 *     one: "feat:sorcery-points", the identifier the export gives a
 *     feature of that name. A target no exported feature answers is
 *     noted (the character needs a feature with that identifier).
 *
 * REUSE NOTES
 *   - Mutates the documents it's given; otherwise pure.
 */
import { renderEntry } from '../../api/index.ts';
import {
  CREATURE_FEATURE_PROPS,
  SIDE_KEYS,
  matchKeys,
  type SideData,
  type SideDataIndex,
  type SideEntry,
} from '../read/side-data.ts';
import { untag } from '../read/text.ts';
import { slugify } from '../read/class.ts';
import type { Entity } from '../entity.ts';
import { activity, type ActivityType } from './activities.ts';
import { itemGrant } from './advancement.ts';
import { itemToFoundry } from './item.ts';
import { recordContext } from './rules.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import { findInCompendium } from './links.ts';
import { linkSpell } from './feature-spells.ts';
import type {
  ExportedDocument,
  ExportedPack,
  FoundryExport,
  FoundryExportContext,
  RecordKey,
} from './types.ts';

type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Dotted keys as paths: `{ "uses.max": 2 }` is `{ uses: { max: 2 } }`. */

/** A ScaleValue's dice written the old way (`{n: 1, die: 8}`, `die:
 * "d8"`) as dnd5e 6 has them (`{number: 1, faces: 8}`), in place. */
function migrateDiceScale(a: Raw): void {
  const c = isObject(a.configuration) ? a.configuration : undefined;
  if (!c || !isObject(c.scale)) return;
  for (const [level, v] of Object.entries(c.scale)) {
    if (!isObject(v) || !('die' in v || 'n' in v)) continue;
    const faces = Number(String(v.die ?? '').replace(/^d/i, ''));
    const { n, die: _die, ...rest } = v;
    (c.scale as Raw)[level] = {
      ...rest,
      number: n == null || n === '' ? null : Number(n),
      faces: Number.isFinite(faces) && faces > 0 ? faces : null,
    };
  }
}

export function expandPaths(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(expandPaths);
  if (!isObject(v)) return v;
  const out: Raw = {};
  for (const [k, x] of Object.entries(v)) {
    const parts = k.split('.');
    let at = out;
    for (const p of parts.slice(0, -1)) {
      if (!isObject(at[p])) at[p] = {};
      at = at[p] as Raw;
    }
    const last = parts[parts.length - 1];
    const val = expandPaths(x);
    at[last] =
      isObject(at[last]) && isObject(val) ? deepMerge(at[last], val) : val;
  }
  return out;
}

/** `b` merged over `a` (b winning; lists replaced). Returns `a`. */
export function deepMerge(a: Raw, b: Raw): Raw {
  for (const [k, v] of Object.entries(b))
    a[k] = isObject(v) && isObject(a[k]) ? deepMerge(a[k], v) : clone(v);
  return a;
}

/** The import tool's id for a short `foundryId`: padded with "x" to 16. */
export const paddedId = (id: string): string => id.slice(0, 16).padEnd(16, 'x');

const ACTIVITY_TYPES = new Set<string>([
  'attack',
  'cast',
  'check',
  'damage',
  'enchant',
  'forward',
  'heal',
  'save',
  'summon',
  'teleport',
  'transform',
  'utility',
]);

const CHANGE_TYPES = [
  'custom',
  'multiply',
  'add',
  'downgrade',
  'upgrade',
  'override',
];

/** An old-shape change `mode` (a number, or a name in any case) as Foundry
 * 14's change `type`. */
export function changeType(mode: unknown): string {
  if (typeof mode === 'number' || /^\d+$/.test(String(mode))) {
    const n = Number(mode);
    return CHANGE_TYPES[n >= 10 ? n / 10 : n] ?? 'custom';
  }
  const s = String(mode ?? '')
    .trim()
    .toLowerCase();
  // dnd5e's own change types ("dnd5e.…") stay as they are.
  if (s.startsWith('dnd5e.')) return s;
  return [...CHANGE_TYPES, 'subtract'].includes(s) ? s : 'custom';
}

/** Fields dnd5e 4 moved from an item into its activities. */
const LEGACY_SYSTEM = [
  'actionType',
  'save',
  'formula',
  'ability',
  'consume',
  'critical',
  'attackBonus',
  'chatFlavor',
  'scaling',
];

/** Old-style uses (`per`, a recovery formula) as dnd5e 6's, as dnd5e's own
 * migration reads them. */
function migrateUses(uses: Raw): void {
  if (Array.isArray(uses.recovery)) return;
  const per = typeof uses.per === 'string' ? uses.per : '';
  const formula = typeof uses.recovery === 'string' ? uses.recovery : '';
  delete uses.per;
  delete uses.recovery;
  if (per === 'charges')
    uses.recovery = formula ? [{ period: 'lr', type: 'formula', formula }] : [];
  else if (per)
    uses.recovery =
      formula && (per === 'dawn' || per === 'dusk')
        ? [{ period: per, type: 'formula', formula }]
        : [{ period: per, type: 'recoverAll' }];
}

/** dnd5e's die sizes (`CONFIG.DND5E.dieSteps`). */
const DIE_STEPS = [4, 6, 8, 10, 12, 20, 100];

/**
 * An old damage part (`[formula, type]`) in dnd5e 6's shape, as dnd5e's
 * `BaseActivityData.transformDamagePartData` reads it: "NdM + B" as dice
 * and a bonus, any other formula as a custom one. `scaling` is the item's
 * old `scaling` (a weapon's base is read with none).
 */
export function damagePartData(
  part: unknown,
  scaling: { mode?: unknown; formula?: unknown } | null,
): Raw {
  const [formula, type] = (Array.isArray(part) ? part : []) as unknown[];
  const f = typeof formula === 'string' ? formula : '';
  const data = {
    number: null as number | null,
    denomination: null as number | null,
    bonus: '',
    types: type ? [String(type)] : [],
    custom: { enabled: false, formula: '' },
    scaling: {
      mode: scaling?.mode !== 'none' ? 'whole' : '',
      number: null as number | null,
      formula: typeof scaling?.formula === 'string' ? scaling.formula : '',
    },
  };
  const parsed = /^\s*(\d+)d(\d+)(?:\s*([+|-])\s*(@?[\w\d.-]+))?\s*$/i.exec(f);
  if (parsed && DIE_STEPS.includes(Number(parsed[2]))) {
    data.number = Number(parsed[1]);
    data.denomination = Number(parsed[2]);
    if (parsed[4]) data.bonus = parsed[3] === '-' ? `-${parsed[4]}` : parsed[4];
  } else if (f) data.custom = { enabled: true, formula: f };
  // A scaling die the size of the damage's scales by number.
  const s = /^\s*(\d+)d(\d+)\s*$/i.exec(data.scaling.formula);
  if (
    (s && Number(s[2]) === data.denomination) ||
    scaling?.mode === 'cantrip'
  ) {
    data.scaling.number = Number(s?.[1] || 1);
    data.scaling.formula = '';
  }
  return data;
}

/**
 * A weapon's old damage (`damage.parts`, a string `damage.versatile`) in
 * dnd5e 6's shape, in place, as `WeaponData`'s migration reads it: the
 * first part is the base (its "@mod" bonus dropped: the attack adds the
 * modifier), a string versatile the versatile damage. Returns the parts
 * after the first, for the weapon's attack (dnd5e puts them on the attack
 * its migration makes).
 */
function migrateWeaponDamage(damage: Raw): unknown[] {
  const parts = Array.isArray(damage.parts) ? [...damage.parts] : [];
  delete damage.parts;
  const none = { mode: 'none' };
  if (parts[0]) {
    const base = damagePartData(parts.shift(), none);
    if (base.bonus === '@mod') base.bonus = '';
    damage.base = base;
  }
  if (typeof damage.versatile === 'string') {
    const v = damagePartData([damage.versatile, ''], none);
    if (v.bonus === '@mod') v.bonus = '';
    damage.versatile = v;
  }
  return parts;
}

/** dnd5e's area target types (`CONFIG.DND5E.areaTargetTypes`). */
const AREA_TARGETS = [
  'circle',
  'cone',
  'cube',
  'cylinder',
  'line',
  'radius',
  'ring',
  'sphere',
  'square',
  'wall',
];

/**
 * Old item fields on our activities, as dnd5e's migration puts them on the
 * activity it makes (`createInitialActivity` and the activity types'
 * `transformTypeData`): `ability` on an attack (`attack.ability`) or a
 * check (`check.ability`); `actionType` ("mwak"…), `critical` and
 * `attack` (bonus, flat) on an attack; `range` and `target` on each (a
 * weapon's `range` is its own field). A field none of ours takes stays.
 * Removes what it moved from `patch`; returns their names.
 */
function legacyToActivities(
  patch: Raw,
  acts: Raw[],
  itemType: unknown,
): string[] {
  const moved: string[] = [];
  const of = (t: string) => acts.filter((a) => a.type === t);
  const obj = (o: Raw, k: string): Raw =>
    (isObject(o[k]) ? o[k] : (o[k] = {})) as Raw;
  const attacks = of('attack');
  const take = (k: string, to: Raw[], put: (a: Raw) => void) => {
    if (!(k in patch) || !to.length) return;
    to.forEach(put);
    delete patch[k];
    moved.push(k);
  };
  const ability = patch.ability;
  if (typeof ability === 'string' && itemType !== 'tool') {
    take('ability', attacks, (a) => (obj(a, 'attack').ability = ability));
    if ('ability' in patch)
      take('ability', of('check'), (a) => (obj(a, 'check').ability = ability));
  }
  const action = String(patch.actionType ?? '');
  if (/^[mr][ws]ak$/.test(action))
    take('actionType', attacks, (a) => {
      obj(a, 'attack').type = {
        value: action.startsWith('m') ? 'melee' : 'ranged',
        classification: action.endsWith('wak') ? 'weapon' : 'spell',
      };
    });
  const crit = isObject(patch.critical) ? patch.critical : undefined;
  if (crit)
    take('critical', attacks, (a) => {
      if (crit.threshold != null)
        obj(obj(a, 'attack'), 'critical').threshold = crit.threshold;
      if (crit.damage != null)
        obj(obj(a, 'damage'), 'critical').bonus = String(crit.damage);
    });
  const atk = isObject(patch.attack) ? patch.attack : undefined;
  if (atk)
    take('attack', attacks, (a) => {
      const at = obj(a, 'attack');
      if (atk.bonus != null) at.bonus = String(atk.bonus);
      if (typeof atk.flat === 'boolean') at.flat = atk.flat;
    });
  const range = isObject(patch.range) ? patch.range : undefined;
  if (range && itemType !== 'weapon')
    take('range', acts, (a) => {
      a.range = {
        ...(isObject(a.range) && { override: a.range.override }),
        value: range.value ?? null,
        units: range.units ?? '',
        special: '',
      };
    });
  const target = isObject(patch.target) ? patch.target : undefined;
  if (target)
    take('target', acts, (a) => {
      const area = AREA_TARGETS.includes(String(target.type));
      a.target = {
        ...(isObject(a.target) && { override: a.target.override }),
        template: {
          count: '',
          contiguous: false,
          type: area ? String(target.type) : '',
          size: area ? (target.value ?? '') : '',
          width: area ? (target.width ?? '') : '',
          height: '',
          units: target.units ?? 'ft',
        },
        affects: {
          count: area ? '' : (target.value ?? ''),
          type: area ? '' : (target.type ?? ''),
          choice: false,
          special: '',
        },
        prompt: target.prompt ?? true,
      };
    });
  return moved;
}

/** How the merge went for one document, for its note and the counts. */
export interface SideDataResult {
  /** Not exported (`isIgnored`). */
  ignored: boolean;
  /** What it applied: "system", "img"… */
  applied: string[];
  notes: string[];
  /** Side data's added, ours replaced, side data's of no dnd5e type. */
  activities: { added: number; replaced: number; dropped: number };
  /** Side data's added, how many were old-shape, ours dropped. */
  effects: { added: number; converted: number; dropped: number };
}

export interface SideDataOptions {
  ctx: FoundryExportContext;
  /** The record's kind (`classFeature`, `action`…). */
  prop: string;
  /** A tag in a summon or cast ("@creature[Shade|SampleBook]") as a UUID. */
  resolve?: (tag: string, notes: string[]) => string | undefined;
}

const descriptionHtml = (v: unknown): string =>
  renderEntry((Array.isArray(v) ? v : [v]) as never, 'foundry');

const chatText = (v: unknown): string =>
  untag((Array.isArray(v) ? v : [v]).map(String).join(' '));

/** A side-data activity as dnd5e's, or null when dnd5e has no such type. */
function sideActivity(
  raw: Raw,
  ownerId: string,
  i: number,
  d: Raw,
  opts: SideDataOptions,
  notes: string[],
): Raw | null {
  const a = expandPaths(clone(raw)) as Raw;
  const type = String(a.type ?? '');
  if (!ACTIVITY_TYPES.has(type)) {
    notes.push(`side data: an activity of type "${type}" dnd5e doesn't have`);
    return null;
  }
  const id =
    typeof a.foundryId === 'string'
      ? paddedId(a.foundryId)
      : typeof a._id === 'string'
        ? a._id
        : stableId(`${ownerId}:side:activity:${i}`);
  delete a.foundryId;
  delete a.id;
  // The text, as the import tool renders it.
  const description: Raw = isObject(a.description) ? a.description : {};
  if (typeof a.description === 'string' || a.descriptionEntries)
    description.value = descriptionHtml(a.descriptionEntries ?? a.description);
  if (a.descriptionChat || a.descriptionEntriesChat)
    description.chatFlavor = chatText(
      a.descriptionEntriesChat ?? a.descriptionChat,
    );
  for (const k of [
    'description',
    'descriptionEntries',
    'descriptionChat',
    'descriptionEntriesChat',
  ])
    delete a[k];
  if (Object.keys(description).length) a.description = description;
  // Links by `foundryId` to the document's effects and activities.
  const ref = (r: unknown) =>
    isObject(r) && typeof r.foundryId === 'string' ? paddedId(r.foundryId) : r;
  if (Array.isArray(a.effects))
    a.effects = a.effects.filter(isObject).map((e) => {
      const { foundryId, id: eid, ...rest } = e;
      const _id =
        typeof foundryId === 'string' ? paddedId(foundryId) : (rest._id ?? eid);
      const riders = isObject(rest.riders) ? rest.riders : undefined;
      if (riders)
        for (const k of ['activity', 'effect'])
          if (Array.isArray(riders[k]))
            riders[k] = (riders[k] as unknown[]).map(ref);
      return { ...rest, _id };
    });
  if (type === 'forward' && isObject(a.activity)) {
    const target = a.activity;
    if (typeof target.foundryId === 'string')
      a.activity = { id: paddedId(target.foundryId) };
  }
  if (Array.isArray(a.behaviors))
    for (const b of a.behaviors.filter(isObject)) {
      const config = isObject(b.config) ? b.config : undefined;
      if (b.type === 'applyActiveEffect' && Array.isArray(config?.effects))
        config.effects = (config.effects as unknown[]).map((e) => ({
          id: ref(e),
        }));
    }
  // Summoned creatures and cast spells named by tag.
  const link = (holder: unknown) => {
    if (!isObject(holder) || typeof holder.uuid !== 'string') return;
    if (!holder.uuid.startsWith('@')) return;
    holder.uuid = opts.resolve?.(holder.uuid, notes) ?? null;
  };
  if (type === 'cast') link(a.spell);
  if (type === 'summon' || type === 'transform')
    for (const p of Array.isArray(a.profiles) ? a.profiles : []) link(p);
  // A consumption target that names another item spends that feature's
  // uses: dnd5e 6 names it by type and identifier ("feat:sorcery-points").
  const consumption = isObject(a.consumption) ? a.consumption : undefined;
  if (Array.isArray(consumption?.targets))
    consumption.targets = (consumption.targets as unknown[]).flatMap((t) => {
      if (!isObject(t) || !isObject(t.target)) return [t];
      const named = isObject(t.target.consumes)
        ? String(t.target.consumes.name ?? '')
        : String(t.target.uid ?? '').split('|')[0];
      const ident = slugify(named);
      if (!ident) {
        notes.push(
          "side data: an activity spends another item's uses but doesn't name it; left out",
        );
        return [];
      }
      return [{ ...t, type: t.type ?? 'itemUses', target: `feat:${ident}` }];
    });
  const base = activity(type as ActivityType, i, {
    ownerId,
    activation: { type: 'action', value: null },
    ...(d.type === 'spell' && { spell: { scaling: false } }),
  });
  return deepMerge(base, { ...a, _id: id });
}

/**
 * Effect keys dnd5e 6 has renamed, as its `ActiveEffect5e.SHIM_FIELDS`
 * lists them: dnd5e redirects them only while applying, so an effect that
 * keeps the old key shows it on the sheet and in every reader that isn't
 * dnd5e's own (checked against dnd5e 6.1.2).
 */
const SHIM_FIELDS: Readonly<
  Record<string, { key: string; type?: string; value?: string }>
> = {
  'flags.dnd5e.initiativeAdv': {
    key: 'system.attributes.init.roll.mode',
    type: 'add',
    value: '1',
  },
  'system.attributes.concentration.bonuses.save': {
    key: 'system.attributes.concentration.roll.bonus',
  },
  'system.attributes.death.bonuses.save': {
    key: 'system.attributes.death.roll.bonus',
  },
  'system.attributes.init.bonus': { key: 'system.attributes.init.roll.bonus' },
  ...Object.fromEntries(
    ['burrow', 'climb', 'fly', 'jump', 'swim', 'walk'].map((m) => [
      `system.attributes.movement.${m}`,
      { key: `system.attributes.movement.speeds.${m}` },
    ]),
  ),
  'system.attributes.movement.speed': {
    key: 'system.attributes.movement.speeds.walk',
  },
  ...Object.fromEntries(
    ['darkvision', 'blindsight', 'tremorsense', 'truesight'].map((s) => [
      `system.attributes.senses.${s}`,
      { key: `system.attributes.senses.ranges.${s}` },
    ]),
  ),
  ...Object.fromEntries(
    ['mwak', 'msak', 'rwak', 'rsak'].flatMap((k) => [
      [`system.bonuses.${k}.attack`, { key: `system.rolls.attack.${k}.bonus` }],
      [`system.bonuses.${k}.damage`, { key: `system.rolls.damage.${k}.bonus` }],
    ]),
  ),
  'system.bonuses.abilities.check': {
    key: 'system.rolls.ability.check.bonus',
  },
  'system.bonuses.abilities.save': { key: 'system.rolls.ability.save.bonus' },
  'system.bonuses.abilities.skill': {
    key: 'system.rolls.ability.skill.bonus',
  },
  'system.rarity': { key: 'system.rarities' },
};

/** An old effect key's new name (and fixed type and value, where dnd5e's
 * shim has them), or undefined when it isn't an old one. */
export function shimKey(
  key: string,
): { key: string; type?: string; value?: string } | undefined {
  const own = SHIM_FIELDS[key];
  if (own) return own;
  // An activity's attack ability (`…attack.ability` → `…attack.abilities`).
  if (/^system\.activities\.\w+\.attack\.ability$/.test(key))
    return { key: key.replace(/\.ability$/, '.abilities') };
  // A check or save bonus on an ability, skill or tool.
  const m =
    /^system\.(abilities|skills|tools)\.(\w+)\.bonuses\.(check|save)$/.exec(
      key,
    );
  if (m)
    return {
      key: `system.${m[1]}.${m[2]}.${m[1] === 'abilities' ? `${m[3]}.` : ''}roll.bonus`,
    };
  return undefined;
}

/**
 * An effect's `duration` in Foundry 14's shape, as Foundry's own migration
 * reads the old one: the first of `seconds`, `turns`, `rounds` with a
 * number is `{value, units}`; `startTime` and the round, turn and combat it
 * started in are `start`.
 */
export function effectDuration(old: Raw): { duration: Raw; start?: Raw } {
  const d = clone(old);
  const start: Raw = {};
  if (typeof d.startTime === 'number') {
    start.time = d.startTime;
    if (d.startRound != null) start.round = d.startRound;
    if (d.startTurn != null) start.turn = d.startTurn;
    if (d.combat != null) start.combat = d.combat;
  }
  if (d.value === undefined)
    for (const unit of ['seconds', 'turns', 'rounds'])
      if (typeof d[unit] === 'number') {
        d.value = d[unit];
        d.units ??= unit;
        break;
      }
  for (const k of [
    'seconds',
    'turns',
    'rounds',
    'startTime',
    'startRound',
    'startTurn',
    'combat',
  ])
    delete d[k];
  return {
    duration: d,
    ...(Object.keys(start).length && { start }),
  };
}

/** A side-data effect in Foundry 14's shape, or null when it can't be. */
function sideEffect(
  raw: Raw,
  ownerId: string,
  i: number,
  d: Raw,
  notes: string[],
  old: { converted: number },
): Raw | null {
  const e = clone(raw);
  if (e.requires) {
    notes.push(
      `side data: effect "${String(e.name ?? d.name)}" needs modules, left out`,
    );
    return null;
  }
  const id =
    typeof e.foundryId === 'string'
      ? paddedId(e.foundryId)
      : typeof e._id === 'string'
        ? e._id
        : stableId(`${ownerId}:side:effect:${i}`);
  const system = isObject(e.system) ? (expandPaths(e.system) as Raw) : {};
  const list: unknown[] = Array.isArray(e.changes)
    ? e.changes
    : Array.isArray(system.changes)
      ? system.changes
      : [];
  if (Array.isArray(e.changes) && e.changes.length) old.converted++;
  // Foundry 10 renamed "data." to "system."; older side data still says it.
  let renamed = 0;
  const shimmed: string[] = [];
  const changes = list.filter(isObject).flatMap((c) => {
    let key = String(c.key ?? '');
    if (key.startsWith('data.')) {
      key = `system.${key.slice(5)}`;
      renamed++;
    }
    // A key dnd5e has renamed since, as dnd5e's own shim renames it.
    const shim = shimKey(key);
    if (shim) {
      shimmed.push(key);
      key = shim.key;
    }
    const value = shim?.value ?? c.value;
    const priority = c.priority == null ? null : Number(c.priority);
    return [
      {
        key,
        type: shim?.type ?? changeType(c.type ?? c.mode),
        value:
          typeof value === 'string'
            ? value
            : isObject(value) || Array.isArray(value)
              ? JSON.stringify(value)
              : String(value ?? ''),
        phase: typeof c.phase === 'string' ? c.phase : 'initial',
        priority: Number.isFinite(priority) ? priority : null,
        ...(c.conditions != null && {
          conditions:
            typeof c.conditions === 'string'
              ? c.conditions
              : JSON.stringify(c.conditions),
        }),
        ...(typeof c.replacement === 'string' && {
          replacement: c.replacement,
        }),
      },
    ];
  });
  if (renamed)
    notes.push(
      `side data: effect "${String(e.name ?? d.name)}" says "data." for "system." (Foundry 9's name) in ${plural(renamed, 'change')}, read as "system."`,
    );
  if (shimmed.length)
    notes.push(
      `side data: effect "${String(e.name ?? d.name)}" uses ${[...new Set(shimmed)].map((k) => `"${k}"`).join(', ')}, which dnd5e has renamed; written under the new ${shimmed.length === 1 ? 'key' : 'keys'}`,
    );
  // An enchantment's riders, by `foundryId`.
  const rider = isObject(system.rider) ? system.rider : undefined;
  if (rider)
    for (const k of ['activities', 'effects'])
      if (Array.isArray(rider[k]))
        rider[k] = (rider[k] as unknown[]).map((r) =>
          isObject(r) && typeof r.foundryId === 'string'
            ? paddedId(r.foundryId)
            : r,
        );
  const flags = isObject(e.flags) ? clone(e.flags) : {};
  for (const [k, at] of [
    ['enchantmentLevelMin', 'min'],
    ['enchantmentLevelMax', 'max'],
  ])
    if (typeof e[k] === 'number')
      deepMerge(flags, { dnd5e: { enchantment: { level: { [at]: e[k] } } } });
  const description =
    e.descriptionEntries ??
    (typeof e.description === 'string' ? e.description : null);
  return {
    _id: id,
    name: String(e.name ?? d.name ?? ''),
    ...(typeof e.img === 'string' && { img: e.img }),
    type: e.type === 'enchantment' ? 'enchantment' : 'base',
    system: { ...system, changes },
    statuses: Array.isArray(e.statuses) ? e.statuses : [],
    transfer: e.transfer === true,
    disabled: e.disabled === true,
    ...(isObject(e.duration) && effectDuration(e.duration)),
    ...(description != null && { description: descriptionHtml(description) }),
    ...(Object.keys(flags).length && { flags }),
  };
}

const effectRefs = (a: Raw): string[] =>
  (Array.isArray(a.effects) ? a.effects : [])
    .filter(isObject)
    .map((r) => String(r._id ?? ''));

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** Side data merged into one document's data (an item or an actor). */
export function applySideData(
  d: Raw & { _id: string },
  side: SideData,
  opts: SideDataOptions,
): SideDataResult {
  const out: SideDataResult = {
    ignored: false,
    applied: [],
    notes: [],
    activities: { added: 0, replaced: 0, dropped: 0 },
    effects: { added: 0, converted: 0, dropped: 0 },
  };
  if (side.isIgnored === true) {
    out.ignored = true;
    return out;
  }
  const notes = out.notes;
  const merge = isObject(side._merge) ? side._merge : {};
  const system = (isObject(d.system) ? d.system : (d.system = {})) as Raw;
  let sideActivities = Array.isArray(side.activities)
    ? side.activities
    : undefined;

  if (isObject(side.system)) {
    const patch = expandPaths(clone(side.system)) as Raw;
    // Activities in `system` count as the activities (the import tool's
    // array form), unless the entry has its own.
    if (patch.activities !== undefined) {
      const list = Array.isArray(patch.activities)
        ? patch.activities
        : isObject(patch.activities)
          ? Object.values(patch.activities)
          : [];
      sideActivities ??= list;
      delete patch.activities;
    }
    if (isObject(patch.uses)) migrateUses(patch.uses);
    const legacy = LEGACY_SYSTEM.filter(
      (k) =>
        k in patch &&
        // A spell's and a tool's own field.
        !(k === 'ability' && (d.type === 'spell' || d.type === 'tool')),
    );
    // A weapon's old damage, as dnd5e's migration reads it.
    const dmg = isObject(patch.damage) ? patch.damage : undefined;
    if (
      d.type === 'weapon' &&
      dmg &&
      !('base' in dmg) &&
      (Array.isArray(dmg.parts) || typeof dmg.versatile === 'string')
    ) {
      const scaling = isObject(patch.scaling)
        ? patch.scaling
        : isObject(system.scaling)
          ? system.scaling
          : null;
      const rest = migrateWeaponDamage(dmg);
      out.applied.push('damage');
      if (rest.length) {
        // dnd5e puts them on the attack it makes; ours is that attack.
        const attack = Object.values(
          (isObject(system.activities) ? system.activities : {}) as Record<
            string,
            Raw
          >,
        ).find((a) => a.type === 'attack');
        if (attack && !(sideActivities && !merge.activities)) {
          const ad = (
            isObject(attack.damage) ? attack.damage : (attack.damage = {})
          ) as Raw;
          ad.parts = [
            ...(Array.isArray(ad.parts) ? ad.parts : []),
            ...rest.map((p) => damagePartData(p, scaling)),
          ];
          ad.includeBase = true;
        } else
          notes.push(
            `side data: ${plural(rest.length, 'damage part')} after the first (damage.parts) not read: ${sideActivities ? 'its side data gives the activities' : 'it has no attack to put them on'}`,
          );
      }
    } else if (dmg && 'parts' in dmg)
      legacy.push(
        d.type === 'weapon'
          ? 'damage.parts (beside a damage.base, which dnd5e reads instead)'
          : 'damage.parts',
      );
    if (d.type === 'weapon' && typeof patch.versatile === 'string')
      notes.push(
        'side data: versatile is no dnd5e field (dnd5e 3 had damage.versatile); not read',
      );
    if (d.type !== 'spell')
      for (const k of ['activation', 'target', 'duration'])
        if (k in patch) legacy.push(k);
    // An old-style activation goes on our activities, as dnd5e's own
    // migration puts it on the activity it makes (ours: the import tool
    // doesn't).
    const old = isObject(patch.activation) ? patch.activation : undefined;
    const ourActs = Object.values(
      (isObject(system.activities) ? system.activities : {}) as Record<
        string,
        Raw
      >,
    );
    if (old && d.type !== 'spell' && !sideActivities && ourActs.length) {
      for (const a of ourActs)
        a.activation = {
          ...(isObject(a.activation) ? a.activation : {}),
          ...(typeof old.type === 'string' && { type: old.type }),
          ...(typeof old.cost === 'number' && { value: old.cost }),
          ...(typeof old.value === 'number' && { value: old.value }),
          ...(typeof old.condition === 'string' && {
            condition: old.condition,
          }),
        };
      legacy.splice(legacy.indexOf('activation'), 1);
      delete patch.activation;
      out.applied.push('activation');
    }
    // The other old fields dnd5e's migration puts on the activity it makes
    // go on ours too, where one of ours takes them; not when the side
    // data's activities replace ours.
    if (d.type !== 'spell' && !(sideActivities && !merge.activities))
      for (const k of legacyToActivities(patch, ourActs, d.type)) {
        if (legacy.includes(k)) legacy.splice(legacy.indexOf(k), 1);
        out.applied.push(k);
      }
    if (legacy.length)
      notes.push(
        `side data: ${legacy.join(', ')} ${legacy.length === 1 ? 'is a field' : 'are fields'} dnd5e 4 moved into activities; dnd5e reads ${legacy.length === 1 ? 'it' : 'them'} only on an item with no activities`,
      );
    if (Object.keys(patch).length) {
      deepMerge(system, patch);
      out.applied.push('system');
    }
  }

  if (typeof side.identifier === 'string') {
    if (opts.prop === 'class' || opts.prop === 'subclass')
      notes.push(
        `side data: identifier "${side.identifier}" not used (its subclasses and scale values go by ours, "${String(system.identifier)}")`,
      );
    else {
      system.identifier = side.identifier;
      out.applied.push('identifier');
    }
  }

  // Activities.
  const ours = (isObject(system.activities) ? system.activities : {}) as Record<
    string,
    Raw
  >;
  const theirIds = new Set<string>();
  if (sideActivities) {
    const theirs = sideActivities
      .filter(isObject)
      .map((a, i) => sideActivity(a, d._id, i, d, opts, notes))
      .filter((a): a is Raw => !!a);
    const result: Record<string, Raw> = {};
    for (const a of theirs) theirIds.add(a._id as string);
    if (merge.activities) {
      const keptOurs = { ...ours };
      const norm = (v: unknown) => String(v ?? '').toLowerCase();
      for (const a of theirs) {
        const same =
          keptOurs[a._id as string] ??
          Object.values(keptOurs).find((o) => {
            if (o.type !== a.type) return false;
            if (norm(o.name) === norm(a.name)) return true;
            const sameType = Object.values(keptOurs).filter(
              (x) => x.type === a.type,
            );
            return sameType.length === 1 && (!a.name || !o.name);
          });
        if (same) {
          delete keptOurs[same._id as string];
          out.activities.replaced++;
        }
      }
      Object.assign(result, keptOurs);
    } else out.activities.replaced = Object.keys(ours).length;
    for (const a of theirs) result[a._id as string] = a;
    out.activities.added = theirs.length;
    // Of a type dnd5e doesn't have.
    out.activities.dropped = sideActivities.length - theirs.length;
    // Each in its place.
    Object.values(result).forEach((a, n) => {
      if (theirs.includes(a)) a.sort = n * 100000;
    });
    system.activities = result;
    // dnd5e gives loot and containers no activities: Foundry drops them.
    if (theirs.length && (d.type === 'loot' || d.type === 'container'))
      notes.push(
        `side data: activities on a ${d.type} item, which dnd5e gives none; Foundry drops them`,
      );
    out.applied.push(
      merge.activities
        ? `${plural(theirs.length, 'activity', 'activities')} added${out.activities.replaced ? ` (${out.activities.replaced} replacing ours)` : ''}`
        : `${plural(theirs.length, 'activity', 'activities')} in place of ours (${Object.keys(ours).length})`,
    );
  }

  // Effects.
  const ourEffects = (Array.isArray(d.effects) ? d.effects : []) as Raw[];
  if (Array.isArray(side.effects)) {
    const old = { converted: 0 };
    const theirs = side.effects
      .filter(isObject)
      .map((e, i) => sideEffect(e, d._id, i, d, notes, old))
      .filter((e): e is Raw => !!e);
    const ids = new Set(theirs.map((e) => e._id));
    const kept = merge.effects ? ourEffects.filter((e) => !ids.has(e._id)) : [];
    out.effects.dropped = ourEffects.length - kept.length;
    out.effects.added = theirs.length;
    out.effects.converted = old.converted;
    d.effects = [...kept, ...theirs];
    out.applied.push(
      `${plural(theirs.length, 'effect')}${old.converted ? ` (${old.converted} from the old shape)` : ''}${merge.effects ? ' added' : ourEffects.length ? ` in place of ours (${ourEffects.length})` : ''}`,
    );
  } else if (sideActivities && !merge.activities) {
    // Effects only our dropped activities applied go with them.
    const live = new Set(
      Object.values(system.activities as Record<string, Raw>).flatMap(
        effectRefs,
      ),
    );
    const gone = new Set(Object.values(ours).flatMap(effectRefs));
    const kept = ourEffects.filter(
      (e) =>
        e.transfer === true ||
        live.has(String(e._id)) ||
        !gone.has(String(e._id)),
    );
    out.effects.dropped = ourEffects.length - kept.length;
    if (Array.isArray(d.effects)) d.effects = kept;
  }
  // Every activity's effects must be on the document.
  if (sideActivities || Array.isArray(side.effects)) {
    const have = new Set(
      ((Array.isArray(d.effects) ? d.effects : []) as Raw[]).map((e) =>
        String(e._id),
      ),
    );
    for (const a of Object.values(
      (system.activities ?? {}) as Record<string, Raw>,
    ))
      if (Array.isArray(a.effects))
        a.effects = a.effects.filter((r) => {
          const id = isObject(r) ? String(r._id ?? '') : '';
          if (have.has(id)) return true;
          if (theirIds.has(a._id as string))
            notes.push(
              `side data: activity "${String(a.name ?? a.type)}" applies an effect the document doesn't have (${id})`,
            );
          return false;
        });
  }

  if (typeof side.img === 'string' && side.img) {
    d.img = side.img;
    out.applied.push('img');
  }

  if (Array.isArray(side.advancement) && side.advancement.length) {
    const adv = (
      isObject(system.advancement) ? system.advancement : {}
    ) as Record<string, Raw>;
    side.advancement.filter(isObject).forEach((raw, i) => {
      const a = expandPaths(clone(raw)) as Raw;
      const id =
        typeof a.foundryId === 'string'
          ? paddedId(a.foundryId)
          : typeof a._id === 'string'
            ? a._id
            : stableId(`${d._id}:side:advancement:${i}`);
      delete a.foundryId;
      // An old dice scale ({n, die}) in dnd5e 6's shape ({number, faces}).
      if (a.type === 'ScaleValue') migrateDiceScale(a);
      // A scale value of an identifier ours already has replaces ours: two
      // would answer one @scale (ours).
      const ident = isObject(a.configuration)
        ? a.configuration.identifier
        : undefined;
      if (a.type === 'ScaleValue' && ident)
        for (const [k, v] of Object.entries(adv))
          if (
            k !== id &&
            v.type === 'ScaleValue' &&
            isObject(v.configuration) &&
            v.configuration.identifier === ident
          )
            delete adv[k];
      adv[id] = { ...a, _id: id };
    });
    system.advancement = adv;
    out.applied.push(
      plural(side.advancement.length, 'advancement', 'advancements'),
    );
  }

  if (isObject(side.flags)) {
    d.flags = deepMerge(
      isObject(d.flags) ? d.flags : {},
      expandPaths(side.flags) as Raw,
    );
    out.applied.push('flags');
  }

  if (isObject(side.prototypeToken)) {
    if (isObject(d.prototypeToken) || d.type === 'npc') {
      d.prototypeToken = deepMerge(
        isObject(d.prototypeToken) ? d.prototypeToken : {},
        expandPaths(side.prototypeToken) as Raw,
      );
      out.applied.push('token');
    } else notes.push('side data: a token, on something that has none');
  }

  if (Array.isArray(side.entries)) {
    const description = (
      isObject(system.description) ? system.description : {}
    ) as Raw;
    description.value = descriptionHtml(side.entries);
    system.description = description;
    out.applied.push('description');
  }

  // An item's type is the item writer's to read (it writes that type's
  // fields); here it's only checked.
  if (typeof side.type === 'string' && side.type) {
    if (side.type === d.type) out.applied.push(`type ${side.type}`);
    else
      notes.push(
        ITEM_PROPS.has(opts.prop)
          ? `side data: type "${side.type}" isn't an item type the export writes (weapon, equipment, consumable, tool, container, loot)`
          : `side data: type "${side.type}" (a different item type) isn't read on a ${opts.prop}`,
      );
  }

  // A document's sub-items are written by `addSubEntities`; a creature's
  // trait or action has no document of its own to write them beside.
  if (side.subEntities != null && CREATURE_FEATURE_PROPS.includes(opts.prop))
    notes.push(
      "side data: subEntities (more records to import with it) isn't read on a creature's trait or action",
    );
  for (const [k, what] of [
    ['entryData', '5etools fields for the import tool to read'],
    ['advice', 'advice for whoever imports it'],
    ['chooseSystem', 'choices of system data'],
    ['actorTokenMod', 'token changes on the actor'],
  ] as const)
    if (side[k] != null) notes.push(`side data: ${k} (${what}) isn't read`);

  return out;
}

/** The key of the record a document came from, as side data names it:
 * the record's own values of its prop's match keys. */
export function recordKey(
  origin: NonNullable<ExportedDocument['origin']>,
): RecordKey {
  const r = origin.record;
  const out: Record<string, unknown> = { prop: origin.prop };
  for (const k of ['name', 'source', ...matchKeys(origin.prop)]) {
    const v = r[k];
    if (k === 'level' ? typeof v === 'number' : typeof v === 'string')
      out[k] = v;
  }
  out.name ??= '';
  out.source ??= '';
  return out as unknown as RecordKey;
}

/** Record props written by the item writer, which reads side data's `type`. */
export const ITEM_PROPS: ReadonlySet<string> = new Set([
  'item',
  'baseitem',
  'magicvariant',
]);

/** The pack a record prop's documents are in. */
const PACK_OF: Readonly<Record<string, string>> = {
  spell: 'spell',
  item: 'item',
  baseitem: 'item',
  magicvariant: 'item',
  monster: 'monster',
  ...Object.fromEntries(CREATURE_FEATURE_PROPS.map((p) => [p, 'monster'])),
  class: 'class',
  subclass: 'class',
  classFeature: 'class',
  subclassFeature: 'class',
  feat: 'feat',
  optionalfeature: 'optionalfeature',
  race: 'race',
  raceFeature: 'race',
  background: 'background',
  backgroundFeature: 'background',
};

/** A side-data array's record prop ("foundryClassFeature" → classFeature). */
const PROP_OF: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(SIDE_KEYS).flatMap(([prop, keys]) =>
    keys.map((k) => [k, prop]),
  ),
);

/** A stat block entry's name, as a creature's item is named: without its
 * tags and the uses or costs in brackets ("Brine Spray {@recharge 5}"). */
const featureName = (s: unknown) =>
  String(s ?? '')
    .replace(/\{@[^}]*\}/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** Which of a creature's lists an item on its actor came from. */
function itemKind(item: Raw): string {
  const s = (item.system ?? {}) as Raw;
  if (Array.isArray(s.properties) && s.properties.includes('trait'))
    return 'trait';
  const first = Object.values((s.activities ?? {}) as Record<string, Raw>)[0];
  const t = String((first?.activation as Raw | undefined)?.type ?? '');
  return t === 'bonus' || t === 'reaction' || t === 'legendary'
    ? t
    : t === 'mythic'
      ? 'mythic'
      : 'action';
}

/** Record kinds whose sub-items they grant, by an ItemGrant at their level. */
const GRANTING_PROPS: ReadonlySet<string> = new Set([
  'classFeature',
  'subclassFeature',
  'optionalfeature',
  'feat',
]);

/**
 * Every document's side-data `subEntities` written: its items by the item
 * writer into the Items compendium (made when there is none), each keeping
 * its own side data for `applySideDataToExport` to apply, and granted by
 * the feature they came with. Runs before the merge, so their side data
 * and their text's links are handled as any item's.
 */
export function addSubEntities(
  packs: ExportedPack[],
  index: SideDataIndex,
  ctx: FoundryExportContext,
): void {
  let itemPack = packs.find((p) => p.key === 'item');
  const queue = packs.flatMap((p) => p.documents);
  for (let n = 0; n < queue.length; n++) {
    const doc = queue[n];
    const origin = doc.origin;
    if (!origin) continue;
    const side = index.peek(origin.prop, origin.record, origin.also)?.data;
    if (!side || side.isIgnored === true || !isObject(side.subEntities))
      continue;
    const subs = side.subEntities;
    for (const k of Object.keys(subs))
      if (k !== 'item')
        doc.notes.push(
          `side data: subEntities of kind "${k}" aren't read (only items)`,
        );
    const list = (Array.isArray(subs.item) ? subs.item : []).filter(isObject);
    if (!list.length) continue;
    if (!itemPack) {
      // The item writer's compendium, as `FOUNDRY_TYPES` names it.
      itemPack = {
        key: 'item',
        label: 'Items',
        documentName: 'Item',
        documents: [],
      };
      packs.push(itemPack);
    }
    const uuids: string[] = [];
    for (const raw of list) {
      const rec = clone(raw) as Entity;
      const name = String(rec.name ?? '?');
      if (rec._copy) {
        doc.notes.push(
          `side data: sub-item "${name}" copies another record, which subEntities can't; left out`,
        );
        continue;
      }
      // The item type its own side data asks for, as for any item.
      const peeked = index.peek('item', rec)?.data;
      const acts = peeked?.activities;
      const withActs =
        !!acts && typeof acts === 'object' && Object.keys(acts).length > 0;
      let written: ExportedDocument;
      try {
        written = itemToFoundry(rec, {
          ...recordContext(ctx, rec),
          ...(typeof peeked?.type === 'string' && {
            sideDataType: peeked.type,
          }),
          ...(withActs && { sideDataActivities: true }),
        });
      } catch (err) {
        doc.notes.push(
          `side data: sub-item "${name}" not written: ${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }
      const id = written.data._id;
      if (!itemPack.documents.some((d) => d.data._id === id)) {
        written.origin = { prop: 'item', record: rec };
        written.notes.push(
          `written from the side data of "${doc.name}" (subEntities)`,
        );
        itemPack.documents.push(written);
        queue.push(written);
      }
      uuids.push(compendiumUuid(ctx.packs?.item, id));
    }
    if (!uuids.length) continue;
    const what = plural(uuids.length, 'sub-item');
    if (!GRANTING_PROPS.has(origin.prop)) {
      doc.notes.push(
        ITEM_PROPS.has(origin.prop)
          ? `side data: ${what} (subEntities) written to the Items compendium beside it`
          : `side data: ${what} (subEntities) written to the Items compendium, not granted (a ${origin.prop} doesn't grant them)`,
      );
      continue;
    }
    const level =
      typeof origin.record.level === 'number' &&
      (origin.prop === 'classFeature' || origin.prop === 'subclassFeature')
        ? origin.record.level
        : 0;
    const system = (
      isObject(doc.data.system) ? doc.data.system : (doc.data.system = {})
    ) as Raw;
    const adv = (
      isObject(system.advancement) ? system.advancement : {}
    ) as Record<string, Raw>;
    const grant = itemGrant(
      doc.data._id,
      level,
      uuids.map((uuid) => ({ uuid })),
      doc.name,
      'subEntities',
    );
    adv[grant._id] = grant;
    system.advancement = adv;
    doc.notes.push(
      `side data: ${what} (subEntities) written to the Items compendium and granted at level ${level}`,
    );
    if (!ctx.packs?.item)
      doc.notes.push(
        `side data: the export's Items compendium isn't known, so the grant points at ${UNLINKED_PACK}`,
      );
  }
}

export interface SideDataExport {
  failed: FoundryExport['failed'];
  unsupported: FoundryExport['unsupported'];
}

const key3 = (prop: string, name: unknown, source: unknown) =>
  `${prop}|${String(name ?? '').toLowerCase()}|${String(source ?? '').toLowerCase()}`;

/**
 * Every exported document's side data merged in. Side data that matched
 * nothing in a pack the export wrote goes to `failed`, with why, so a
 * creator can fix a misspelt name or level; arrays of a kind the exporter
 * doesn't write go to `unsupported`.
 */
export function applySideDataToExport(
  packs: ExportedPack[],
  index: SideDataIndex,
  ctx: FoundryExportContext,
): SideDataExport {
  const failed: FoundryExport['failed'] = [];
  // The export's own documents by record, for summons and casts by tag.
  const docs = new Map<string, ExportedDocument>();
  for (const pack of packs)
    for (const doc of pack.documents)
      if (doc.origin) {
        const r = doc.origin.record;
        docs.set(key3(doc.origin.prop, r.name, r.source), doc);
      }
  const resolve = (tag: string, notes: string[]): string | undefined => {
    const m = /^@(\w+)\[([^|\]]+)(?:\|([^|\]]*))?/.exec(tag);
    if (!m) return undefined;
    const [, kind, name, src = ''] = m;
    if (kind === 'creature') {
      const own = docs.get(key3('monster', name, src));
      if (own) {
        if (!ctx.packs?.monster)
          notes.push(
            `side data: the export's creature compendium isn't known, so "${name}" points at ${UNLINKED_PACK}`,
          );
        return compendiumUuid(ctx.packs?.monster, own.data._id, 'Actor');
      }
      const found = findInCompendium(ctx, 'npc', name);
      if (found) return found.uuid;
    }
    if (kind === 'spell') {
      const found = linkSpell(ctx, { name, source: src });
      if (found) return found.uuid;
      const own = docs.get(key3('spell', name, src));
      if (own) return compendiumUuid(ctx.packs?.spell, own.data._id);
    }
    notes.push(
      `side data: ${kind} "${name}" isn't in this export or the world's compendia`,
    );
    return undefined;
  };

  const ignored = new Map<ExportedPack, Set<string>>();
  for (const pack of packs)
    for (const doc of pack.documents) {
      const origin = doc.origin;
      if (!origin) continue;
      const found = index.find(origin.prop, origin.record, origin.also);
      if (found) {
        // On a copy, so side data that can't be read leaves the document
        // as the writer made it.
        const data = clone(doc.data);
        let res: SideDataResult;
        try {
          res = applySideData(data, found.data, {
            ctx,
            prop: origin.prop,
            resolve,
          });
        } catch (err) {
          doc.notes.push(
            `side data not applied: ${err instanceof Error ? err.message : String(err)}`,
          );
          continue;
        }
        doc.data = data;
        if (res.ignored) {
          const set = ignored.get(pack) ?? new Set();
          set.add(doc.data._id);
          ignored.set(pack, set);
          failed.push({
            key: origin.prop,
            name: doc.name,
            error: 'not exported: its side data marks it ignored (isIgnored)',
          });
          continue;
        }
        // Damage from side data answers the writer's "no damage roll".
        const base = (
          (data.system as Raw | undefined)?.damage as Raw | undefined
        )?.base as Raw | undefined;
        if (
          data.type === 'weapon' &&
          (base?.denomination ||
            (isObject(base?.custom) && base.custom.enabled === true))
        )
          doc.notes = doc.notes.filter((n) => n !== 'no damage roll');
        doc.notes.push(...sideNote(found, res), ...res.notes);
      }
      // A creature's traits and actions, found on its actor by name.
      if (origin.prop === 'monster') creatureItems(doc, ctx, index, resolve);
    }

  // Ignored features leave their pack, and whatever granted them lets go.
  for (const [pack, ids] of ignored) {
    pack.documents = pack.documents.filter((d) => !ids.has(d.data._id));
    for (const doc of pack.documents) dropGrants(doc, ids);
  }

  // Side data that matched nothing in a pack the export wrote.
  const written = new Set(packs.map((p) => p.key));
  for (const e of index.unused()) {
    const prop = PROP_OF[e.key];
    if (!written.has(PACK_OF[prop])) continue;
    failed.push({
      key: e.key,
      name: String(e.entry.name ?? '?'),
      error: `${e.file < 0 ? 'side data passed with the export: ' : ''}${unmatchedReason(e, prop, packs, ctx)}${isObject(e.entry.subEntities) ? "; the items it imports with it (subEntities) aren't written either" : ''}`,
    });
  }
  noteFeatTargets(packs);
  return { failed, unsupported: index.unsupported() };
}

/**
 * Activities that spend another feature's uses ("feat:sorcery-points") when
 * no feature the export writes has that identifier: the character needs
 * one from elsewhere (a class in the world), or the name is misspelt.
 */
function noteFeatTargets(packs: ExportedPack[]): void {
  const have = new Set<string>();
  for (const pack of packs)
    for (const doc of pack.documents)
      if (doc.data.type === 'feat')
        have.add(String((doc.data.system as Raw | undefined)?.identifier));
  for (const pack of packs)
    for (const doc of pack.documents) {
      const acts = (doc.data.system as Raw | undefined)?.activities;
      const wanted = new Set<string>();
      for (const a of Object.values(isObject(acts) ? acts : {}))
        for (const t of (((a as Raw).consumption as Raw | undefined)
          ?.targets as unknown[] | undefined) ?? [])
          if (isObject(t) && typeof t.target === 'string') {
            const m = /^feat:(.+)$/.exec(t.target);
            if (m && !have.has(m[1])) wanted.add(m[1]);
          }
      for (const ident of wanted)
        doc.notes.push(
          `it spends the uses of a feature identified as "${ident}", which this export doesn't write: the character needs one from elsewhere`,
        );
    }
}

function sideNote(
  found: { entries: SideEntry[]; inline: boolean },
  res: SideDataResult,
): string[] {
  const from = [
    ...(found.inline ? ['its own foundry fields'] : []),
    ...new Set(found.entries.map((e) => e.key)),
  ].join(', ');
  return res.applied.length
    ? [`side data (${from}): ${res.applied.join(', ')}`]
    : [];
}

/** Side data for each of a creature's traits and actions, on its items. */
function creatureItems(
  doc: ExportedDocument,
  ctx: FoundryExportContext,
  index: SideDataIndex,
  resolve: SideDataOptions['resolve'],
): void {
  const rec = doc.origin!.record;
  const items = (
    Array.isArray(doc.data.items) ? doc.data.items : []
  ) as (Raw & {
    _id: string;
  })[];
  for (const prop of CREATURE_FEATURE_PROPS)
    for (const e of Array.isArray(rec[prop]) ? (rec[prop] as Raw[]) : []) {
      if (!isObject(e) || !e.name) continue;
      const found = index.find(prop, {
        ...e,
        source: rec.source,
        monsterName: rec.name,
        monsterSource: rec.source,
      });
      if (!found) continue;
      const want = featureName(e.name);
      const named = items.filter(
        (i) =>
          String(i.name).toLowerCase() === String(e.name).toLowerCase() ||
          featureName(i.name) === want,
      );
      const item = named.find((i) => itemKind(i) === prop) ?? named[0];
      if (!item) {
        doc.notes.push(
          `side data: ${String(e.name)} has no item on the creature to apply it to`,
        );
        continue;
      }
      const copy = clone(item);
      let res: SideDataResult;
      try {
        res = applySideData(copy, found.data, { ctx, prop, resolve });
      } catch (err) {
        doc.notes.push(
          `${String(item.name)}: side data not applied: ${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }
      Object.assign(item, copy);
      if (res.ignored) {
        items.splice(items.indexOf(item), 1);
        doc.notes.push(`side data: ${String(e.name)} left out (isIgnored)`);
        continue;
      }
      doc.notes.push(
        ...sideNote(found, res).map((n) => `${String(item.name)}: ${n}`),
        ...res.notes.map((n) => `${String(item.name)}: ${n}`),
      );
    }
}

/** Grants and choices of documents that aren't exported, removed. */
function dropGrants(doc: ExportedDocument, ids: Set<string>): void {
  const system = doc.data.system as Raw | undefined;
  const adv = (
    isObject(system?.advancement) ? system.advancement : {}
  ) as Record<string, Raw>;
  const gone = (v: unknown) =>
    isObject(v) &&
    typeof v.uuid === 'string' &&
    ids.has(v.uuid.split('.').pop() ?? '');
  for (const [id, a] of Object.entries(adv)) {
    const config = isObject(a.configuration) ? a.configuration : undefined;
    if (!config) continue;
    let changed = false;
    for (const k of ['items', 'pool'])
      if (Array.isArray(config[k]) && config[k].some(gone)) {
        config[k] = config[k].filter((v) => !gone(v));
        changed = true;
      }
    if (
      changed &&
      a.type === 'ItemGrant' &&
      !(config.items as unknown[]).length
    )
      delete adv[id];
    if (changed)
      doc.notes.push(
        `side data: a grant of an ignored feature removed from "${String(a.title ?? a.type)}"`,
      );
  }
}

/** Why a side-data entry matched no exported document. */
function unmatchedReason(
  e: SideEntry,
  prop: string,
  packs: ExportedPack[],
  ctx: FoundryExportContext,
): string {
  const name = String(e.entry.name ?? '').toLowerCase();
  const origins = packs.flatMap((p) =>
    p.documents.flatMap((d) => (d.origin ? [d.origin] : [])),
  );
  if (CREATURE_FEATURE_PROPS.includes(prop)) {
    const monster = origins.find(
      (o) =>
        o.prop === 'monster' &&
        String(o.record.name).toLowerCase() ===
          String(e.entry.monsterName ?? '').toLowerCase(),
    );
    if (!monster)
      return `side data for a creature this export doesn't write ("${String(e.entry.monsterName)}")`;
    return `side data matches nothing on "${String(monster.record.name)}" (by name and source, in its ${prop} list)`;
  }
  const same = origins.filter(
    (o) => o.prop === prop && String(o.record.name).toLowerCase() === name,
  );
  if (!same.length)
    return ctx.hasRecord?.(
      prop,
      String(e.entry.name ?? ''),
      String(e.entry.source ?? ''),
    )
      ? `side data for a ${prop} the export writes into another feature's text, not as a document of its own`
      : `side data for a ${prop} this export doesn't write (no record of that name)`;
  // The first key the nearest record disagrees on.
  const keys = matchKeys(prop).filter((k) => k !== 'name');
  const differs = keys.find((k) =>
    same.every(
      (o) =>
        String(o.record[k] ?? '').toLowerCase() !==
        String(e.entry[k] ?? '').toLowerCase(),
    ),
  );
  const got = same[0].record;
  return differs
    ? `side data names ${differs} "${String(e.entry[differs])}", the ${prop} has "${String(got[differs] ?? '')}"`
    : `side data matches no ${prop} (by ${keys.join(', ')})`;
}
