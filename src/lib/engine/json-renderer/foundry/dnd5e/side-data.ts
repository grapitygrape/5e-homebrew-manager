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
 *     base, which stops dnd5e's own migration). The other dnd5e 3
 *     fields dnd5e 4 moved into activities go on a feat's, spell's or
 *     item's activities as dnd5e's migration puts them on the activity it
 *     makes (decision 53, ours), once the side data's own activities are
 *     in: an item-level `activation`, `range`, `target` and
 *     `duration` on each (a spell keeps its own, its old `target` and
 *     `activation.cost` in dnd5e 4's shape); `ability`, `actionType`
 *     ("mwak"…), `critical` and `attack` on an attack (`ability` on a
 *     check or a summon too); `summons` on a summon; `damage.parts`
 *     (with the old `scaling`) on the
 *     activity of the old action type, `save` on a save, `formula` on a
 *     utility, `consume` and `chatFlavor` on the activity of its action
 *     type. A side-data activity wins wherever it sets something: the
 *     old fields only fill what it leaves empty (decision 60). Where no
 *     activity is that activity one is made, as dnd5e makes it
 *     (`legacyShells`; not when the side data's activities replace ours):
 *     with no activities, one of the old action type (a utility for an
 *     activation alone); a save for a save ability, a damage activity for
 *     an old `damage.versatile`, a utility for a `formula`. An enchant
 *     applies the document's enchantment effects, a summon the creatures
 *     its record names by tag or that name it (`summonedBySpell`), and
 *     on a class's only summoning feature the class's only summoned
 *     creature (`summonedByClass`, decision 67); nothing to fill them
 *     with is noted for the intake (decision 62).
 *     Old uses lose `value` (a document starts full) and `prompt`
 *     (noted). An old field left empty (`null`) is dropped. What no
 *     activity takes is left out and noted, also on a document with no
 *     activities: it isn't kept for dnd5e's own migration (decision 60:
 *     old Foundry versions aren't supported). A `system` field the
 *     document's type doesn't have in dnd5e 6 (a misspelling: "conusme")
 *     is left out and noted, with the field it likely meant; an
 *     activity's is noted and kept (a module may add it). A dnd5e field
 *     written as a flag (`foundryFlags` "activation.type") is read as
 *     system data (under it), noted (decision 59); on a document whose
 *     fields aren't known here (an actor) it stays a flag, noted.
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
 *     On a container, which dnd5e gives no activities, they are noted:
 *     Foundry drops them (ours). A loot item that has activities is
 *     written as a consumable or equipment (`retypeLoot`, decision 53).
 *     Where an item's activities spend its uses and neither the side data
 *     nor the record says how many it holds, the number they give back is
 *     it (`usesHeld`, ours); otherwise the document gets a `uses` gap.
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
 *   - A summon in a creature's own side data (`foundryMonster`): an actor
 *     holds no activities, so it is a feature's for a player, "Summon
 *     <creature>", written into the Feats compendium
 *     (`creature-summon.ts`; ours).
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
 *   - A generic magic variant's side data describes the item it enchants:
 *     `variant-side-data.ts` puts its activities and effects on the
 *     enchantment as riders and its fields as changes, and our enchant
 *     activity and enchantment stay.
 *
 * REUSE NOTES
 *   - Mutates the documents it's given; otherwise pure.
 */
import { renderEntry } from '../../api/index.ts';
import {
  CREATURE_FEATURE_PROPS,
  SIDE_KEYS,
  matchKeys,
  readSideData,
  type SideData,
  type SideDataIndex,
  type SideEntry,
} from '../read/side-data.ts';
import { untag } from '../read/text.ts';
import { slugify } from '../read/class.ts';
import type { Entity } from '../entity.ts';
import {
  ACTIVITY_REMOVED,
  activity,
  attackActivity,
  damageActivity,
  guardMagic,
  healActivity,
  saveActivity,
  utilityActivity,
  type ActivityType,
  type DamagePart,
} from './activities.ts';
import { itemGrant } from './advancement.ts';
import { itemToFoundry, retypeLoot } from './item.ts';
import { readItem } from '../read/item.ts';
import { objectAsCreature } from '../read/object.ts';
import { vehicleAsCreature } from '../read/vehicle.ts';
import { ownFeature, TRAP_PROPS } from './trap.ts';
import { recordContext } from './rules.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import {
  describeSummon,
  splitSummons,
  summonFeature,
} from './creature-summon.ts';
import { findInCompendium, renamed } from './links.ts';
import { type LinkedSpell, linkSpell, withoutSpell } from './feature-spells.ts';
import { flagRiders } from './magic-variant.ts';
import { followSubclassNames } from './subclass-names.ts';
import { applyVariantSideData } from './variant-side-data.ts';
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

/** `o[k]` as an object, made one when it isn't. */
const obj = (o: Raw, k: string): Raw =>
  (isObject(o[k]) ? o[k] : (o[k] = {})) as Raw;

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

/** A teleport's distance under `range`, as answers from before intake-19 wrote
 * it, where dnd5e reads it: without this it goes 0 feet. */
function migrateTeleport(a: Raw): void {
  if (!isObject(a.teleport) || !isObject(a.teleport.range)) return;
  const { range, ...rest } = a.teleport;
  a.teleport = { ...range, ...rest, override: true };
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

/** Old activity fields that are a type's own (a spell's activation). */
const OWN_FIELDS: Readonly<Record<string, readonly string[]>> = {
  spell: ['activation', 'range', 'target', 'duration', 'ability'],
  tool: ['ability', 'chatFlavor'],
  weapon: ['range', 'damage'],
  consumable: ['damage'],
};

/** An old field with nothing in it: null, "", or only such values. */
const emptyOld = (v: unknown): boolean =>
  v == null ||
  v === '' ||
  (Array.isArray(v) && !v.length) ||
  (isObject(v) && Object.values(v).every(emptyOld));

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
  'summons',
];

/** The dnd5e types whose `system.type` is an item type. */
const ITEM_TYPED = new Set([
  'weapon',
  'equipment',
  'consumable',
  'tool',
  'loot',
  'feat',
]);

/** Every old (dnd5e 3) item-level field dnd5e 4 moved into activities. */
const OLD_SYSTEM = [
  ...LEGACY_SYSTEM,
  'activation',
  'range',
  'target',
  'duration',
  'damage',
];

/** What a value sets: its parts that aren't empty (null, "", []), for the
 * creator's activity to win only where it says something. */
function setValues(v: Raw): Raw {
  const out: Raw = {};
  for (const [k, x] of Object.entries(v)) {
    if (x == null || x === '' || (Array.isArray(x) && !x.length)) continue;
    if (isObject(x)) {
      const inner = setValues(x);
      if (Object.keys(inner).length) out[k] = inner;
    } else out[k] = x;
  }
  return out;
}

/** Old-style uses (`per`, a recovery formula, `value`, `prompt`) as dnd5e
 * 6's, as dnd5e's own migration reads them. dnd5e 3's uses left (`value`)
 * aren't kept: a document starts with all its uses (dnd5e 4 counts
 * `spent`). `prompt` (asking before a use is spent) has no dnd5e 4 field:
 * noted. A period beside a new-style recovery list is dropped, unless
 * the list is empty (ours: then the period is its recovery). */
function migrateUses(uses: Raw, notes: string[]): void {
  delete uses.value;
  if ('prompt' in uses) {
    delete uses.prompt;
    notes.push(
      "side data: uses.prompt (dnd5e 3's asking before a use is spent) has no dnd5e 4 field; left out",
    );
  }
  if (Array.isArray(uses.recovery)) {
    if (uses.recovery.length || !uses.per) {
      delete uses.per;
      return;
    }
    delete uses.recovery;
  }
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

/** dnd5e 3's type fields, each read as dnd5e 6's `type.value` (or
 * `type.baseItem`), as `ItemTypeTemplate`'s migration reads them. */
const OLD_TYPE_FIELDS = ['consumableType', 'toolType', 'weaponType'];

/**
 * dnd5e 3's type fields in a side-data patch (`armor.type`,
 * `consumableType`, `toolType`, `weaponType`, `baseItem`) moved to
 * `type.value` and `type.baseItem`, as dnd5e's `ItemTypeTemplate`
 * migration reads them. dnd5e only migrates them when `type` isn't an
 * object, and ours always is, so left in place Foundry drops them. A
 * `type` the patch sets itself wins. Returns whether any was moved.
 */
function migrateOldType(patch: Raw): boolean {
  const armor = isObject(patch.armor) ? patch.armor : undefined;
  const olds: unknown[] = OLD_TYPE_FIELDS.map((k) => patch[k]);
  olds.push(armor?.type);
  const moved =
    olds.some((v) => v !== undefined) || patch.baseItem !== undefined;
  if (!moved) return false;
  const old = olds.find((v) => v !== null && v !== undefined);
  const type = isObject(patch.type) ? patch.type : {};
  if (old !== undefined && type.value === undefined) type.value = old;
  if (patch.baseItem != null && type.baseItem === undefined)
    type.baseItem = patch.baseItem;
  if (Object.keys(type).length) patch.type = type;
  for (const k of [...OLD_TYPE_FIELDS, 'baseItem']) delete patch[k];
  if (armor) {
    delete armor.type;
    if (!Object.keys(armor).length) delete patch.armor;
  }
  return true;
}

/**
 * dnd5e 3's `properties` object (`"properties.mgc": true`) on the
 * document's list of properties: one set true is added, one set false
 * taken away (ours: dnd5e's migration keeps only the true ones, dropping
 * the record's own, which the patch only meant to change). Returns
 * whether the patch had one.
 */
function migrateProperties(patch: Raw, system: Raw): boolean {
  if (!isObject(patch.properties)) return false;
  const list = new Set(
    (Array.isArray(system.properties) ? system.properties : []).map(String),
  );
  for (const [k, v] of Object.entries(patch.properties))
    if (v) list.add(k);
    else list.delete(k);
  delete patch.properties;
  system.properties = [...list];
  return true;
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

/** dnd5e's individual target types (`CONFIG.DND5E.individualTargetTypes`). */
const INDIVIDUAL_TARGETS = [
  'self',
  'ally',
  'enemy',
  'creature',
  'object',
  'space',
  'creatureOrObject',
  'any',
  'willing',
];

/** The activity dnd5e's migration makes for an old `actionType`
 * (`ActivitiesTemplate.#createInitialActivity`); any other makes a
 * utility, or a damage activity when the item has damage. */
const ACTION_ACTIVITY: Readonly<Record<string, string>> = {
  mwak: 'attack',
  rwak: 'attack',
  msak: 'attack',
  rsak: 'attack',
  abil: 'check',
  save: 'save',
  ench: 'enchant',
  summ: 'summon',
  heal: 'heal',
};

/** The item types dnd5e gives activities (its `ActivitiesTemplate`). */
const WITH_ACTIVITIES: ReadonlySet<string> = new Set([
  'feat',
  'spell',
  'weapon',
  'equipment',
  'consumable',
  'tool',
]);

/** Activity types that roll damage parts. */
const DAMAGE_TAKERS = ['attack', 'save', 'damage'];

/** An old consumption's type as a dnd5e 4 consumption target's. */
const CONSUME_TYPES: Readonly<Record<string, string>> = {
  attribute: 'attribute',
  hitDice: 'hitDice',
  material: 'material',
  charges: 'itemUses',
};

/** The old (dnd5e 3) fields of a side-data `system` patch that make or
 * fill activities, read once. */
interface OldFields {
  action: string;
  /** Damage parts that go on an activity (a weapon's and ammunition's
   * are their own damage). */
  parts: unknown[][];
  versatile: string;
  save: Raw | undefined;
  saveAbility: string;
  formula: string;
  scaling: Raw | null;
  /** A non-spell's old activation type (a spell keeps its activation). */
  activationType: string;
}

function oldFields(patch: Raw, system: Raw, itemType: unknown): OldFields {
  const dmg = isObject(patch.damage) ? patch.damage : undefined;
  const typeValue = (isObject(system.type) ? system.type.value : '') ?? '';
  const ownDamage =
    itemType === 'weapon' ||
    (itemType === 'consumable' && typeValue === 'ammo');
  const save = isObject(patch.save) ? patch.save : undefined;
  const act = isObject(patch.activation) ? patch.activation : undefined;
  return {
    action: typeof patch.actionType === 'string' ? patch.actionType : '',
    parts:
      !ownDamage && Array.isArray(dmg?.parts)
        ? (dmg.parts as unknown[]).filter(
            (p): p is unknown[] => Array.isArray(p) && !!p[0],
          )
        : [],
    versatile:
      !ownDamage && typeof dmg?.versatile === 'string'
        ? dmg.versatile.trim()
        : '',
    save,
    saveAbility: typeof save?.ability === 'string' ? save.ability : '',
    formula: typeof patch.formula === 'string' ? patch.formula.trim() : '',
    scaling: isObject(patch.scaling)
      ? patch.scaling
      : isObject(system.scaling)
        ? system.scaling
        : null,
    activationType:
      itemType !== 'spell' && typeof act?.type === 'string' ? act.type : '',
  };
}

/** The activity type the old item was, as dnd5e's migration picks it: its
 * action type's; with none, damage goes on the first activity that rolls
 * damage, else a damage activity. A tool's is a check. */
function primaryType(old: OldFields, acts: Raw[], itemType: unknown): string {
  if (itemType === 'tool') return 'check';
  const t = ACTION_ACTIVITY[old.action] ?? 'utility';
  if (t !== 'utility' || !old.parts.length) return t;
  return String(
    acts.find((a) => DAMAGE_TAKERS.includes(String(a.type)))?.type ?? 'damage',
  );
}

/**
 * The activities dnd5e's own migration would make from an old item's
 * fields (`ActivitiesTemplate.#createInitialActivity`), where none of ours
 * is one: with no activities, one of its action type's (a utility when
 * it has only an activation); with ours, one of its action type's when
 * none of ours is; a save for a save ability, a damage activity for an
 * old versatile damage, a utility for a formula, when none of ours takes
 * them. An enchant or summon is made empty here, filled from data once the
 * document's effects are in (`madeEnchantsAndSummons`, decision 62). Each
 * spends the item's uses when it has some, as dnd5e's do. Added to `system.activities`; returned. The fields
 * themselves go on by `legacyToActivities`.
 */
function legacyShells(
  patch: Raw,
  system: Raw,
  d: Raw & { _id: string },
): Raw[] {
  if (!WITH_ACTIVITIES.has(String(d.type))) return [];
  const old = oldFields(patch, system, d.type);
  const own = isObject(system.activities)
    ? (system.activities as Record<string, Raw>)
    : {};
  const acts = Object.values(own);
  const made: Raw[] = [];
  const has = (t: string) => [...acts, ...made].some((a) => a.type === t);
  const isSpell = d.type === 'spell';
  const base = {
    ownerId: d._id,
    activation: { type: '', value: null },
    ...(isSpell && { spell: { scaling: false } }),
  };
  const add = (a: Raw) => {
    a._id = stableId(`${d._id}:side:legacy:${made.length}`);
    a.sort = (acts.length + made.length) * 100000;
    made.push(a);
  };
  const onSave = isSpell && system.level === 0 ? 'none' : 'half';
  const primary = primaryType(old, acts, d.type);
  const wanted = acts.length
    ? (!!old.action || old.parts.length > 0) && primary !== 'utility'
    : !!old.action || !!old.activationType;
  if (wanted && !has(primary)) {
    if (primary === 'attack') add(attackActivity(0, base, '', '', []));
    else if (primary === 'save')
      add(saveActivity(0, base, [old.saveAbility || 'str'], onSave, [], []));
    else if (primary === 'damage') add(damageActivity(0, base, []));
    else if (primary === 'heal')
      add(
        healActivity(
          0,
          base,
          damagePartData(['', ''], old.scaling) as unknown as DamagePart,
        ),
      );
    else if (primary === 'utility') add(utilityActivity(0, base));
    else if (primary === 'enchant') {
      // dnd5e 3's enchantment settings, as `EnchantActivityData` reads them.
      const old = isObject(patch.enchantment) ? patch.enchantment : {};
      const r = isObject(old.restrictions) ? old.restrictions : {};
      add({
        ...activity('enchant', 0, base),
        enchant: { self: false },
        restrictions: {
          allowMagical: r.allowMagical === true,
          categories: Array.isArray(r.categories) ? r.categories : [],
          properties: Array.isArray(r.properties) ? r.properties : [],
          type: typeof r.type === 'string' ? r.type : '',
        },
        ...(typeof old.classIdentifier === 'string' &&
          old.classIdentifier && {
            visibility: { identifier: old.classIdentifier },
          }),
      });
    } else if (primary === 'summon')
      add({
        ...activity('summon', 0, base),
        bonuses: {
          ac: '',
          hd: '',
          hp: '',
          attackDamage: '',
          saveDamage: '',
          healing: '',
        },
        creatureSizes: [],
        creatureTypes: [],
        match: {
          ability: '',
          attacks: false,
          disposition: true,
          proficiency: false,
          saves: false,
        },
        profiles: [],
        summon: { mode: '', prompt: true },
        tempHP: '',
      });
    else if (primary === 'check')
      add({
        ...activity('check', 0, base),
        check: {
          ability:
            typeof patch.ability === 'string' && !isSpell
              ? patch.ability
              : 'str',
          associated: [],
          dc: { calculation: '', formula: '' },
        },
      });
  }
  if (old.saveAbility && !has('save'))
    add(saveActivity(0, base, [old.saveAbility], onSave, [], []));
  if (old.versatile) {
    const v = damageActivity(0, base, [
      damagePartData([old.versatile, ''], old.scaling) as unknown as DamagePart,
    ]);
    v.name = 'Versatile';
    add(v);
  }
  if (old.formula && !has('utility')) add(utilityActivity(0, base));
  if (!made.length) return made;
  // dnd5e's made activities spend the item's own uses when it has some.
  const uses = isObject(patch.uses)
    ? patch.uses
    : isObject(system.uses)
      ? system.uses
      : {};
  if (uses.max && !isObject(patch.consume))
    for (const a of made)
      (a.consumption as Raw).targets = [
        {
          type: 'itemUses',
          target: '',
          value: '1',
          scaling: { mode: '', formula: '' },
        },
      ];
  system.activities = {
    ...own,
    ...Object.fromEntries(made.map((a) => [a._id, a])),
  };
  return made;
}

/** A summon profile in dnd5e 6's shape, its id stable from the
 * activity's and its place. */
function summonProfile(a: Raw, i: number, p: Raw = {}): Raw {
  const level = isObject(p.level) ? p.level : {};
  return {
    _id: typeof p._id === 'string' ? p._id : stableId(`${a._id}:profile:${i}`),
    count: p.count == null ? '' : String(p.count),
    cr: p.cr == null ? '' : String(p.cr),
    level: { min: level.min ?? null, max: level.max ?? null },
    name: typeof p.name === 'string' ? p.name : '',
    types: Array.isArray(p.types) ? p.types : [],
    uuid: p.uuid ?? null,
  };
}

/** The creatures a record names by tag (`{@creature Name|Source}`), as
 * tags a summon links ("@creature[Name|Source]"), in order, once each. */
export function creatureTags(record: Raw): string[] {
  const text = JSON.stringify([record.entries, record.entriesHigherLevel]);
  const out = new Map<string, string>();
  for (const m of text.matchAll(/\{@creature ([^|}]+)(?:\|([^|}]*))?/g)) {
    const name = m[1].trim();
    const source = (m[2] ?? '').trim();
    const key = `${name}|${source}`.toLowerCase();
    if (name && !out.has(key)) out.set(key, `@creature[${name}|${source}]`);
  }
  return [...out.values()];
}

const EMPTY_SUMMON =
  'summon activity made from the old action type ("summ"): what it summons is only in its text';

/**
 * The enchant and summon activities an old action type made, filled from
 * data as dnd5e's migration would (decision 62): an enchant applies the
 * document's enchantment effects (`EnchantActivityData.transformEffectsData`:
 * an effect of type "enchantment", its `flags.dnd5e.enchantment` the
 * levels it applies at); a summon with no profiles from old fields
 * summons the creatures its record names by tag or that name it
 * (`summonedBySpell`), linked as any summon's. What only the text says
 * is noted, for the intake (the `activity-config` gap).
 */
function madeEnchantsAndSummons(
  d: Raw,
  made: Raw[],
  opts: SideDataOptions,
  notes: string[],
): void {
  for (const a of made) {
    if (a.type === 'enchant') {
      const effects = (Array.isArray(d.effects) ? d.effects : []).filter(
        (e): e is Raw =>
          isObject(e) &&
          (e.type === 'enchantment' ||
            (isObject(e.flags) &&
              isObject(e.flags.dnd5e) &&
              e.flags.dnd5e.type === 'enchantment')),
      );
      a.effects = effects.map((e) => {
        const dnd5e =
          isObject(e.flags) && isObject(e.flags.dnd5e) ? e.flags.dnd5e : {};
        const ench = isObject(dnd5e.enchantment) ? dnd5e.enchantment : {};
        delete dnd5e.enchantment;
        return { _id: e._id, ...clone(ench) };
      });
      if (!effects.length)
        notes.push(
          'enchant activity made from the old action type ("ench"): the enchantment it applies is only in its text',
        );
    }
    if (a.type === 'summon') {
      const have = Array.isArray(a.profiles) ? a.profiles : [];
      if (!have.length) {
        const tags = opts.summons?.() ?? [];
        a.profiles = tags
          .flatMap((tag) => {
            const uuid = opts.resolve?.(tag, notes);
            return uuid ? [{ uuid }] : [];
          })
          .map((p, i) => summonProfile(a, i, p));
      }
      if (!(a.profiles as unknown[]).length) notes.push(EMPTY_SUMMON);
      opts.madeSummon?.(a);
    }
  }
}

/**
 * Old item fields on our activities (and those `legacyShells` made), as
 * dnd5e's migration puts them on the activity it makes
 * (`createInitialActivity` and the activity types' `transformTypeData`):
 * `ability` on an attack (`attack.ability`) or a check (`check.ability`);
 * `actionType` ("mwak"…), `critical` and `attack` (bonus, flat) on an
 * attack; damage parts (`damage.parts`, read with the old `scaling`) on
 * the activity of its action type (a heal's first part as its healing);
 * `save` on a save, `formula` on a utility; `consume` and `chatFlavor`
 * on the activity of its action type and the ones made; `range`,
 * `target` and `duration` on each (a weapon's `range` and a spell's
 * `range`, `target`, `duration` and `ability` are their own fields).
 * Side data wins over what ours read from the text. A field none takes
 * stays. Removes what it moved from `patch`; returns their names.
 */
function legacyToActivities(
  patch: Raw,
  acts: Raw[],
  itemType: unknown,
  system: Raw,
  made: Raw[],
  notes: string[],
  opts: SideDataOptions,
): string[] {
  const moved: string[] = [];
  const isSpell = itemType === 'spell';
  const of = (t: string) => acts.filter((a) => a.type === t);
  const attacks = of('attack');
  const take = (k: string, to: Raw[], put: (a: Raw) => void) => {
    if (!(k in patch) || !to.length) return;
    to.forEach(put);
    delete patch[k];
    moved.push(k);
  };
  const old = oldFields(patch, system, itemType);
  const ability = patch.ability;
  if (typeof ability === 'string' && itemType !== 'tool' && !isSpell) {
    take('ability', attacks, (a) => (obj(a, 'attack').ability = ability));
    if ('ability' in patch)
      take('ability', of('check'), (a) => (obj(a, 'check').ability = ability));
    // A summon's creatures use it (dnd5e's `match.ability`).
    if ('ability' in patch)
      take('ability', of('summon'), (a) => (obj(a, 'match').ability = ability));
  }
  // dnd5e 3's summon settings, as `SummonActivityData` reads them.
  const summons = isObject(patch.summons) ? patch.summons : undefined;
  if (summons)
    take('summons', of('summon'), (a) => {
      for (const k of ['bonuses', 'match'])
        if (isObject(summons[k])) deepMerge(obj(a, k), summons[k]);
      for (const k of ['creatureSizes', 'creatureTypes'])
        if (Array.isArray(summons[k])) a[k] = clone(summons[k]);
      if (Array.isArray(summons.profiles))
        a.profiles = summons.profiles.filter(isObject).map((p, i) => {
          const uuid =
            typeof p.uuid === 'string' && p.uuid.startsWith('@')
              ? (opts.resolve?.(p.uuid, notes) ?? null)
              : (p.uuid ?? null);
          return summonProfile(a, i, { ...clone(p), uuid });
        });
      const s = obj(a, 'summon');
      if (typeof summons.mode === 'string') s.mode = summons.mode;
      if (typeof summons.prompt === 'boolean') s.prompt = summons.prompt;
      if (
        typeof summons.classIdentifier === 'string' &&
        summons.classIdentifier
      )
        obj(a, 'visibility').identifier = summons.classIdentifier;
    });
  const action = old.action;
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
  if (range && itemType !== 'weapon' && !isSpell)
    take('range', acts, (a) => {
      a.range = {
        ...(isObject(a.range) && { override: a.range.override }),
        value: range.value ?? null,
        units: range.units ?? '',
        special: '',
      };
    });
  const target = isObject(patch.target) ? patch.target : undefined;
  if (target && !isSpell)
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
  const duration = isObject(patch.duration) ? patch.duration : undefined;
  if (duration && !isSpell)
    take('duration', acts, (a) => {
      a.duration = {
        ...(isObject(a.duration) ? a.duration : {}),
        value: duration.value ?? null,
        units: duration.units || 'inst',
        special: '',
      };
    });

  // The activity of the old item's action type.
  const primary = primaryType(old, acts, itemType);
  const main = of(primary)[0];
  const dmg = isObject(patch.damage) ? patch.damage : undefined;
  let rolled = false;
  if (old.parts.length && main && DAMAGE_TAKERS.includes(primary)) {
    obj(main, 'damage').parts = old.parts.map((p) =>
      damagePartData(p, old.scaling),
    );
    if (primary === 'attack') obj(main, 'damage').includeBase = true;
    rolled = true;
  } else if (old.parts.length && main && primary === 'heal') {
    main.healing = damagePartData(old.parts[0], old.scaling);
    if (old.parts.length > 1)
      notes.push(
        `side data: ${plural(old.parts.length - 1, 'damage part')} after the first (damage.parts) not read: a heal rolls one`,
      );
    rolled = true;
  }
  if (rolled && dmg) {
    delete dmg.parts;
    moved.push('damage.parts');
  }
  if (old.versatile && dmg && made.some((a) => a.name === 'Versatile')) {
    delete dmg.versatile;
    moved.push('damage.versatile');
    rolled = true;
  } else if (dmg && !old.versatile && itemType !== 'weapon')
    delete dmg.versatile;
  // An activity holder's damage is its activities' (dnd5e keeps no other
  // but a weapon's and a consumable's own).
  if (
    dmg &&
    WITH_ACTIVITIES.has(String(itemType)) &&
    !Object.keys(dmg).some((k) => k !== 'bonus') &&
    itemType !== 'weapon' &&
    itemType !== 'consumable'
  )
    delete patch.damage;
  if (old.action && 'actionType' in patch) {
    if (main || (primary === 'utility' && acts.length)) {
      delete patch.actionType;
      moved.push('actionType');
    }
  }
  // The old scaling was read with the damage; alone it says nothing.
  const scaling = isObject(patch.scaling) ? patch.scaling : undefined;
  if (
    scaling &&
    (rolled || ((!scaling.mode || scaling.mode === 'none') && !scaling.formula))
  ) {
    delete patch.scaling;
    moved.push('scaling');
  }
  const save = old.save;
  const saveAct = of('save')[0];
  if (save && (saveAct || (!old.saveAbility && save.dc == null))) {
    if (saveAct) {
      const s = obj(saveAct, 'save');
      if (old.saveAbility) s.ability = [old.saveAbility];
      if (save.dc != null || typeof save.scaling === 'string') {
        let calculation = String(save.scaling ?? '');
        if (calculation === 'flat') calculation = '';
        else if (calculation === 'spell') calculation = 'spellcasting';
        s.dc = {
          ...(isObject(s.dc) ? s.dc : {}),
          calculation,
          formula: save.dc == null ? '' : String(save.dc),
        };
      }
    }
    delete patch.save;
    moved.push('save');
  }
  if (typeof patch.formula === 'string') {
    const utility = of('utility')[0];
    if (utility || !old.formula) {
      if (utility && old.formula)
        utility.roll = {
          ...(isObject(utility.roll) ? utility.roll : {}),
          formula: old.formula,
        };
      delete patch.formula;
      moved.push('formula');
    }
  }
  // The old consumption, on the activity of its action type and the made.
  const takers = [...new Set([...(main ? [main] : []), ...made])];
  const consume = isObject(patch.consume) ? patch.consume : undefined;
  if (consume) {
    const type = CONSUME_TYPES[String(consume.type ?? '')];
    if (!consume.type) {
      delete patch.consume;
      moved.push('consume');
    } else if (type === 'itemUses' && consume.target)
      notes.push(
        "side data: consume (another item's charges, by its id in the creator's world) not read: an activity's consumption names the feature whose uses it spends",
      );
    else if (type && takers.length) {
      for (const a of takers) {
        const c = obj(a, 'consumption');
        c.targets = [
          {
            type,
            target: String(consume.target ?? ''),
            value: String(consume.amount ?? '1'),
            scaling: { mode: consume.scale ? 'amount' : '', formula: '' },
          },
        ];
        obj(c, 'scaling').allowed = !!consume.scale;
      }
      delete patch.consume;
      moved.push('consume');
    }
  }
  if (typeof patch.chatFlavor === 'string' && acts.length) {
    const flavor = patch.chatFlavor;
    if (flavor)
      for (const a of takers.length ? takers : acts)
        obj(a, 'description').chatFlavor = flavor;
    delete patch.chatFlavor;
    moved.push('chatFlavor');
  }
  return moved;
}

/** An old spell target (`{value, units, type, width}`) in dnd5e 4's
 * shape, in place, as `SpellData`'s migration reads it. */
function migrateSpellTarget(target: Raw): void {
  if (!['type', 'value', 'units', 'width'].some((k) => k in target)) return;
  const affects = obj(target, 'affects');
  const template = obj(target, 'template');
  if ('units' in target) template.units = target.units;
  if ('width' in target) template.width = target.width;
  const type = String(target.type ?? template.type ?? affects.type ?? '');
  if (AREA_TARGETS.includes(type)) {
    if ('type' in target) template.type = type;
    if ('value' in target) template.size = target.value;
  } else if (INDIVIDUAL_TARGETS.includes(type)) {
    if ('type' in target) affects.type = type;
    if ('value' in target) affects.count = target.value;
  }
  for (const k of ['type', 'value', 'units', 'width']) delete target[k];
}

/**
 * Each item type's `system` fields in dnd5e 6.1.2's data models, with the
 * old ones its own migration still reads (a weapon's `weaponType`, a
 * spell's `preparation`…). A side-data field outside them is one Foundry
 * drops.
 */
const SYSTEM_FIELDS: Readonly<Record<string, ReadonlySet<string>>> = (() => {
  const item = ['description', 'identifier', 'source'];
  const acts = ['activities', 'uses', 'recharge'];
  const physical = [
    'container',
    'quantity',
    'weight',
    'price',
    'rarities',
    'rarity',
    'identified',
    'unidentified',
  ];
  const equip = ['attunement', 'attuned', 'equipped'];
  const typed = ['type', 'baseItem'];
  const mount = ['cover', 'crew', 'hp', 'speed'];
  const set = (...l: string[][]) => new Set(l.flat());
  return {
    feat: set(item, acts, [
      'advancement',
      'cover',
      'crewed',
      'enchant',
      'enchantment',
      'prerequisites',
      'properties',
      'requirements',
      'type',
    ]),
    spell: set(item, acts, [
      'ability',
      'activation',
      'duration',
      'level',
      'materials',
      'method',
      'prepared',
      'preparation',
      'components',
      'properties',
      'range',
      'school',
      'sourceItem',
      'target',
    ]),
    weapon: set(item, acts, physical, equip, mount, typed, [
      'ammunition',
      'armor',
      'damage',
      'magicalBonus',
      'mastery',
      'properties',
      'proficient',
      'range',
      'weaponType',
    ]),
    equipment: set(item, acts, physical, equip, mount, typed, [
      'armor',
      'proficient',
      'properties',
      'strength',
      'stealth',
    ]),
    consumable: set(item, acts, physical, equip, typed, [
      'damage',
      'magicalBonus',
      'properties',
      'consumableType',
    ]),
    tool: set(item, acts, physical, equip, typed, [
      'ability',
      'bonus',
      'chatFlavor',
      'proficient',
      'properties',
      'toolType',
    ]),
    loot: set(item, physical, typed, ['properties']),
    container: set(item, physical, equip, [
      'capacity',
      'properties',
      'currency',
    ]),
  };
})();

/** The fields every dnd5e 6.1.2 activity has. */
const ACTIVITY_COMMON = [
  '_id',
  'type',
  'name',
  'img',
  'sort',
  'activation',
  'behaviors',
  'consumption',
  'description',
  'duration',
  'effects',
  'flags',
  'range',
  'target',
  'uses',
  'visibility',
];

/** Each activity type's own fields in dnd5e 6.1.2. */
const ACTIVITY_FIELDS: Readonly<Record<string, readonly string[]>> = {
  attack: ['attack', 'damage'],
  cast: ['spell'],
  check: ['check'],
  damage: ['damage'],
  enchant: ['effects', 'enchant', 'restrictions'],
  forward: ['activity'],
  heal: ['healing'],
  save: ['damage', 'effects', 'save'],
  summon: [
    'bonuses',
    'creatureSizes',
    'creatureTypes',
    'flat',
    'match',
    'profiles',
    'summon',
    'tempHP',
  ],
  teleport: ['teleport'],
  transform: ['profiles', 'settings', 'transform'],
  utility: ['roll'],
};

/** Edit distance, for "did you mean". */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = cur;
    }
  }
  return row[b.length];
}

/** Keys as a note lists them, each with the known field it's likely a
 * misspelling of: "conusme (consume?), damages (damage?)". */
function keyList(keys: string[], known: Iterable<string>): string {
  const near = (key: string) => {
    let best: string | undefined;
    let bestD = 3;
    for (const k of known) {
      const dist = distance(key.toLowerCase(), k.toLowerCase());
      if (dist < bestD && dist > 0 && Math.min(k.length, key.length) > 3) {
        best = k;
        bestD = dist;
      }
    }
    return best;
  };
  return keys
    .map((k) => {
      const n = near(k);
      return n ? `${k} (${n}?)` : k;
    })
    .join(', ');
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

type ResolveTag = (
  tag: string,
  notes: string[],
  linked?: (spell: LinkedSpell) => void,
) => string | undefined;

export interface SideDataOptions {
  ctx: FoundryExportContext;
  /** The record's kind (`classFeature`, `action`…). */
  prop: string;
  /** The document stands in for what a magic variant enchants. */
  variant?: boolean;
  /** The record itself. */
  record?: Raw;
  /** A tag in a summon or cast ("@creature[Shade|SampleBook]") as a UUID.
   * `linked` is told what a spell's tag landed on. */
  resolve?: ResolveTag;
  /** The creatures the record names or that name it, as tags, for a
   * summon an old action type makes (`madeEnchantsAndSummons`). */
  summons?: () => string[];
  /** Told of each summon an old action type made (decision 62), once its
   * profiles are filled. */
  madeSummon?: (activity: Raw) => void;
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
  asWritten?: Map<string, Raw>,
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
  const spell = isObject(a.spell) ? String(a.spell.uuid ?? '') : '';
  const link = (holder: unknown, linked?: (spell: LinkedSpell) => void) => {
    if (!isObject(holder) || typeof holder.uuid !== 'string') return;
    if (!holder.uuid.startsWith('@')) return;
    holder.uuid = opts.resolve?.(holder.uuid, notes, linked) ?? null;
  };
  // The button is named for what it casts, and casts it at its level or higher.
  if (type === 'cast')
    link(a.spell, ({ name, level, replaces }) => {
      if (!replaces || !name) return;
      if (typeof a.name === 'string') a.name = renamed(a.name, replaces, name);
      const at = a.spell as Raw;
      if (at.level && Number(at.level) < (level ?? 0)) at.level = String(level);
    });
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
  // Fields no dnd5e activity of its type has (a misspelling, a module's):
  // noted, and kept for a module that adds them.
  const removed: readonly string[] =
    ACTIVITY_REMOVED[type as ActivityType] ?? [];
  const own = [
    ...ACTIVITY_COMMON.filter((k) => !removed.includes(k)),
    ...(ACTIVITY_FIELDS[type] ?? []),
  ];
  const unknown = Object.keys(a).filter((k) => !own.includes(k));
  if (unknown.length)
    notes.push(
      `side data: activity "${String(a.name || type)}": ${keyList(unknown, own)} ${unknown.length === 1 ? "isn't a field" : "aren't fields"} of a dnd5e ${type} activity; Foundry keeps ${unknown.length === 1 ? 'it' : 'them'} only with a module that adds ${unknown.length === 1 ? 'it' : 'them'}`,
    );
  if (type === 'teleport') migrateTeleport(a);
  asWritten?.set(id, clone({ ...a, _id: id }));
  const made = deepMerge(base, { ...a, _id: id });
  // Named by tag, and the world doesn't have it: a plain button instead.
  const unlinked =
    type === 'cast' && !(isObject(a.spell) && a.spell.uuid)
      ? /^@spell\[([^|\]]+)/.exec(spell)?.[1]
      : undefined;
  return unlinked
    ? withoutSpell(made as Parameters<typeof withoutSpell>[0], unlinked)
    : made;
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

/** What an item's side data does about its activities, for the item writer:
 * gives them all in place of ours, or adds to them (`_merge.activities`). */
export function sideDataGives(
  side: SideData | undefined,
): Pick<FoundryExportContext, 'sideDataActivities' | 'sideDataAdds'> {
  const system = isObject(side?.system) ? side.system : undefined;
  const acts =
    side?.activities ?? system?.activities ?? side?.['system.activities'];
  // An action in dnd5e 3's fields becomes an activity too (a weapon's attack is
  // ours as well).
  const old = String(system?.actionType ?? side?.['system.actionType'] ?? '');
  if (old && !/wak$/.test(old)) return { sideDataActivities: true };
  if (!acts || typeof acts !== 'object' || !Object.keys(acts).length) return {};
  return isObject(side?._merge) && side._merge.activities
    ? { sideDataAdds: true }
    : { sideDataActivities: true };
}

/** The Challenge Rating a creature's side data gives, for its writer. */
export function sideDataCr(
  side: SideData | undefined,
): Pick<FoundryExportContext, 'sideDataCr'> {
  const system = isObject(side?.system) ? side.system : {};
  const details = isObject(system.details) ? system.details : {};
  const cr = details.cr ?? system['details.cr'];
  return typeof cr === 'number' ? { sideDataCr: cr } : {};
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
        // An object is one as a part of damage is: as text it would arrive
        // empty.
        value:
          typeof value === 'string' || isObject(value)
            ? value
            : Array.isArray(value)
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

/** What the record's own fields state of its bearer, as an effect of ours
 * holds it: a defense, by its trait ("dr"), or the light it sheds. */
const STATED_KEY =
  /^(?:system\.traits\.(dr|di|dv|ci)\.value|token\.light\.(bright|dim|angle))$/;
/** The record's field for each trait. */
const TRAIT_FIELD: Record<string, string> = {
  dr: 'resist',
  di: 'immune',
  dv: 'vulnerable',
  ci: 'conditionImmune',
};
const changesOf = (e: Raw): Raw[] =>
  (((e.system as Raw | undefined)?.changes ?? e.changes ?? []) as Raw[]).filter(
    isObject,
  );

/**
 * Our effects cut down to the defenses and light the record's own fields
 * state (`resist`, `immune`, `light`…) and the side data's effects say
 * nothing of: a file that adds an armor's power as an effect often forgets
 * the resistance it always gives. One trait their effects touch at all, or
 * the light, is theirs to say; so is what only the text gives (`record` has no
 * field for it), which a creator may drop.
 */
function leftOut(ours: Raw[], theirs: Raw[], record: Raw | undefined): Raw[] {
  const inherits = isObject(record?.inherits) ? record.inherits : {};
  const stated = (key: string): boolean => {
    const trait = STATED_KEY.exec(key)?.[1];
    const field = trait && TRAIT_FIELD[trait];
    return !field || !record || (record[field] ?? inherits[field]) != null;
  };
  const said = new Set(
    theirs.flatMap((e) =>
      changesOf(e).flatMap((c) =>
        String(c.key).startsWith('token.light.')
          ? ['token.light.bright', 'token.light.dim']
          : [c.key],
      ),
    ),
  );
  return ours
    .filter((e) => e.transfer === true)
    .map((e) => ({
      ...e,
      system: {
        ...(e.system as object),
        changes: changesOf(e).filter(
          (c) =>
            STATED_KEY.test(String(c.key)) &&
            !said.has(c.key) &&
            stated(String(c.key)),
        ),
      },
    }))
    .filter((e) => e.system.changes.length);
}

const STATED_WORDS: Record<string, string> = {
  dr: 'resistance to',
  di: 'immunity to',
  dv: 'vulnerability to',
  ci: 'immunity to',
  bright: 'bright light to',
  dim: 'dim light to',
  angle: 'light in a cone of',
};
/** What `leftOut` keeps, in words: "resistance to fire", "dim light to 30". */
const statedIn = (effects: Raw[]): string[] =>
  effects.flatMap(changesOf).map((c) => {
    const m = STATED_KEY.exec(String(c.key));
    return `${STATED_WORDS[m?.[1] ?? m?.[2] ?? '']} ${String(c.value)}`;
  });

/**
 * An effect that isn't always on and that no activity applies does nothing.
 * When there is one such, an activity that names an effect the document
 * doesn't have means it (the file gave the effect no `foundryId`); else the
 * only activity there is applies it. In place.
 */
function linkLooseEffect(d: Raw): void {
  const effects = (Array.isArray(d.effects) ? d.effects : []) as Raw[];
  const acts = Object.values(
    ((d.system as Raw | undefined)?.activities ?? {}) as Record<string, Raw>,
  );
  const have = new Set(effects.map((e) => String(e._id)));
  const used = new Set(acts.flatMap(effectRefs));
  const loose = effects.filter(
    (e) =>
      e.transfer !== true &&
      e.type !== 'enchantment' &&
      !used.has(String(e._id)),
  );
  if (loose.length !== 1) return;
  const id = loose[0]._id;
  const missing = new Set([...used].filter((r) => !have.has(r)));
  if (missing.size === 1) {
    for (const a of acts)
      if (Array.isArray(a.effects))
        a.effects = (a.effects as Raw[]).map((r) =>
          missing.has(String(r._id)) ? { ...r, _id: id } : r,
        );
  } else if (
    !missing.size &&
    acts.length === 1 &&
    acts[0].type !== 'enchant' &&
    !ACTIVITY_REMOVED[acts[0].type as ActivityType]?.includes('effects')
  )
    acts[0].effects = [
      ...((acts[0].effects ?? []) as Raw[]),
      { _id: id, ...(acts[0].type === 'save' && { onSave: false }) },
    ];
}

/**
 * An effect an activity applies isn't carried as well: dnd5e has a carried
 * one on its bearer for as long as the item is worn, button or not (boots
 * whose speed is always doubled). In place; returns the notes.
 */
function notAlwaysOn(d: Raw): string[] {
  const acts = Object.values(
    ((d.system as Raw | undefined)?.activities ?? {}) as Record<string, Raw>,
  );
  const applied = new Set(acts.flatMap(effectRefs));
  return ((Array.isArray(d.effects) ? d.effects : []) as Raw[])
    .filter(
      (e) =>
        e.transfer === true &&
        e.disabled !== true &&
        e.type !== 'enchantment' &&
        applied.has(String(e._id)),
    )
    .map((e) => {
      e.transfer = false;
      return `side data: effect "${String(e.name)}" is always on and also applied by an activity; only the activity applies it here`;
    });
}

/**
 * How many uses an item holds, as far as the activities that spend them say:
 * the most one gives back at once ("Reset Progress", -48), or the limit
 * that spending and giving back share ("Damage Rope" and "Repair Rope", up
 * to 20 each). One activity's own limit isn't it: a stone that takes spells
 * of up to level 4 can hold 20 levels.
 */
function usesHeld(activities: Raw[]): number | undefined {
  const targets = activities.flatMap((a) => {
    const c = isObject(a.consumption) ? a.consumption : {};
    const scaling = isObject(c.scaling) ? c.scaling : {};
    return (Array.isArray(c.targets) ? c.targets : [])
      .filter((t) => isObject(t) && t.type === 'itemUses' && !t.target)
      .map((t: Raw) => ({
        value: Number(t.value),
        limit: scaling.allowed ? Number(scaling.max || NaN) : NaN,
      }));
  });
  const back = Math.max(0, ...targets.map((t) => -t.value || 0));
  if (back > 1) return back;
  const limits = new Set(targets.map((t) => t.limit));
  const [limit] = limits;
  return limits.size === 1 &&
    limit > 1 &&
    targets.some((t) => t.value > 0) &&
    targets.some((t) => t.value < 0)
    ? limit
    : undefined;
}

/** Whether one of a file's own buttons counts the uses the item has, and
 * nothing spends the item's: those would never move. */
function countedByTheirs(uses: Raw, all: Raw[], theirs: Set<string>): boolean {
  const back = (u: Raw) =>
    (u.recovery as { period?: string }[] | undefined)?.[0]?.period;
  return (
    !all.some((a) =>
      (
        ((a.consumption as Raw | undefined)?.targets as Raw[] | undefined) ?? []
      ).some((t) => t.type === 'itemUses' && !t.target),
    ) &&
    all.some((a) => {
      const own = a.uses as Raw | undefined;
      return (
        theirs.has(String(a._id)) &&
        !!own?.max &&
        String(own.max) === String(uses.max) &&
        back(own) === back(uses)
      );
    })
  );
}

/** The item's own uses an activity spends, when that is a plain number. */
export function itemUsesSpent(a: Raw): number {
  const targets = (a.consumption as Raw | undefined)?.targets;
  return Math.max(
    0,
    ...(Array.isArray(targets) ? targets : [])
      .filter((t) => isObject(t) && t.type === 'itemUses' && !t.target)
      .map((t: Raw) => Number(t.value) || 0),
  );
}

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
  // A generic variant's describes the item it enchants.
  if (opts.prop === 'magicvariant') {
    const variant = applyVariantSideData(d, side, opts, applySideData);
    if (variant) return variant;
  }
  const notes = out.notes;
  const merge = isObject(side._merge) ? side._merge : {};
  const system = (isObject(d.system) ? d.system : (d.system = {})) as Raw;
  let sideActivities = Array.isArray(side.activities)
    ? side.activities
    : undefined;
  // The side data's activities with only what the creator set (before
  // dnd5e's defaults), by id: they win over old fields (decision 60).
  const theirOwn = new Map<string, Raw>();

  // dnd5e fields a creator wrote as flags (`foundryFlags` "activation.type"):
  // read as system data, so they reach the activities like any (decision
  // 59, ours); system data written as such wins over them.
  const known = SYSTEM_FIELDS[String(d.type)];
  const sideFlags = isObject(side.flags)
    ? (expandPaths(side.flags) as Raw)
    : undefined;
  let flagSystem: Raw | undefined;
  if (sideFlags && known) {
    const moved = Object.keys(sideFlags).filter(
      (k) => known.has(k) || OLD_SYSTEM.includes(k),
    );
    if (moved.length) {
      flagSystem = {};
      for (const k of moved) {
        flagSystem[k] = sideFlags[k];
        delete sideFlags[k];
      }
      notes.push(
        `side data: flags ${moved.join(', ')} ${moved.length === 1 ? 'is a dnd5e field' : 'are dnd5e fields'} written as ${moved.length === 1 ? 'a flag' : 'flags'} (foundryFlags, not foundrySystem); read as system data`,
      );
    }
  }

  // The old fields' work, done once the side data's activities are in.
  let finishOld: (() => Raw[]) | undefined;
  if (isObject(side.system) || flagSystem) {
    const written = expandPaths(clone(side.system ?? {})) as Raw;
    const patch = flagSystem ? deepMerge(clone(flagSystem), written) : written;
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
    if (isObject(patch.uses)) migrateUses(patch.uses, notes);
    // dnd5e 3's type fields and properties object, as dnd5e 6 reads them.
    if (known?.has('type') && migrateOldType(patch))
      out.applied.push('type (dnd5e 3 fields)');
    if (migrateProperties(patch, system))
      out.applied.push('properties (dnd5e 3 object)');
    // Old fields left empty (`"activation.type": null`) say nothing.
    const own = OWN_FIELDS[String(d.type)] ?? [];
    for (const k of OLD_SYSTEM)
      if (k in patch && !own.includes(k) && emptyOld(patch[k])) delete patch[k];
    // A spell's own old fields, as dnd5e's `SpellData` migration reads them.
    if (d.type === 'spell') {
      if (isObject(patch.target)) migrateSpellTarget(patch.target);
      const act = isObject(patch.activation) ? patch.activation : undefined;
      if (act && 'cost' in act) {
        if (act.cost != null && act.cost !== '' && !('value' in act))
          act.value = act.cost;
        delete act.cost;
      }
    }
    const legacy = LEGACY_SYSTEM.filter(
      (k) =>
        k in patch &&
        // A spell's and a tool's own field.
        !(k === 'ability' && (d.type === 'spell' || d.type === 'tool')),
    );
    // A weapon's old damage, as dnd5e's migration reads it; the parts after
    // the first go on its attack once the activities are in.
    const dmg = isObject(patch.damage) ? patch.damage : undefined;
    let rest: unknown[] = [];
    const weaponScaling = isObject(patch.scaling)
      ? patch.scaling
      : isObject(system.scaling)
        ? system.scaling
        : null;
    if (
      d.type === 'weapon' &&
      dmg &&
      !('base' in dmg) &&
      (Array.isArray(dmg.parts) || typeof dmg.versatile === 'string')
    ) {
      rest = migrateWeaponDamage(dmg);
      out.applied.push('damage');
    } else if (dmg && 'parts' in dmg)
      legacy.push(
        d.type === 'weapon'
          ? 'damage.parts (beside a damage.base, which dnd5e reads instead)'
          : 'damage.parts',
      );
    if (d.type === 'weapon' && typeof patch.versatile === 'string') {
      delete patch.versatile;
      notes.push(
        'side data: versatile is no dnd5e field (dnd5e 3 had damage.versatile); not read',
      );
    }
    // An item's type is these three in dnd5e; Foundry drops anything else. (A
    // species' or a creature's type has other fields.)
    if (ITEM_TYPED.has(String(d.type)) && isObject(patch.type)) {
      const extra = Object.keys(patch.type).filter(
        (k) => !['value', 'subtype', 'baseItem'].includes(k),
      );
      for (const k of extra) delete patch.type[k];
      if (extra.length)
        notes.push(
          `side data: type.${extra.join(', type.')} not in dnd5e's item type (value, subtype, baseItem); left out, as Foundry drops it`,
        );
    }
    if (d.type !== 'spell')
      for (const k of ['activation', 'target', 'duration', 'range'])
        if (k in patch && !(k === 'range' && d.type === 'weapon'))
          legacy.push(k);
    finishOld = () => {
      // Old fields make the activities dnd5e's own migration would have
      // made, where none is one; not when the side data's activities
      // replace ours (the creator's list is the list).
      const replacing = !!sideActivities && !merge.activities;
      const made = replacing ? [] : legacyShells(patch, system, d);
      if (made.length)
        out.applied.push(
          `${plural(made.length, 'activity', 'activities')} from old fields`,
        );
      const allActs = Object.values(
        (isObject(system.activities) ? system.activities : {}) as Record<
          string,
          Raw
        >,
      );
      // The parts after a weapon's first go on its attack, as dnd5e puts
      // them on the attack its migration makes.
      if (rest.length) {
        const attack = allActs.find((a) => a.type === 'attack');
        const ownParts = attack && theirOwn.get(String(attack._id))?.damage;
        if (
          attack &&
          !(
            isObject(ownParts) &&
            Array.isArray(ownParts.parts) &&
            ownParts.parts.length
          )
        ) {
          const ad = obj(attack, 'damage');
          ad.parts = [
            ...(Array.isArray(ad.parts) ? ad.parts : []),
            ...rest.map((p) => damagePartData(p, weaponScaling)),
          ];
          ad.includeBase = true;
        } else
          notes.push(
            `side data: ${plural(rest.length, 'damage part')} after the first (damage.parts) not read: ${attack ? "its side data's attack gives its own" : 'it has no attack to put them on'}`,
          );
      }
      // An old-style activation goes on the activities, as dnd5e's own
      // migration puts it on the activity it makes (ours: the import tool
      // doesn't); the creator's activities keep what they set.
      const old = isObject(patch.activation) ? patch.activation : undefined;
      const num = (v: unknown) =>
        typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v))
          ? Number(v)
          : undefined;
      if (old && d.type !== 'spell' && allActs.length) {
        const value = num(old.value) ?? num(old.cost);
        for (const a of allActs)
          a.activation = {
            ...(isObject(a.activation) ? a.activation : {}),
            ...(typeof old.type === 'string' && {
              type: old.type === 'none' ? '' : old.type,
            }),
            ...(value !== undefined && { value }),
            ...(typeof old.condition === 'string' && {
              condition: old.condition,
            }),
          };
        legacy.splice(legacy.indexOf('activation'), 1);
        delete patch.activation;
        out.applied.push('activation');
      }
      // The other old fields dnd5e's migration puts on the activity it
      // makes go on the activities (and the ones made), where one takes
      // them.
      for (const k of legacyToActivities(
        patch,
        allActs,
        d.type,
        system,
        made,
        notes,
        opts,
      )) {
        if (legacy.includes(k)) legacy.splice(legacy.indexOf(k), 1);
        out.applied.push(k);
      }
      // The creator's activities win wherever they set something: the old
      // fields only fill what they leave empty (decision 60).
      for (const a of allActs) {
        const own = theirOwn.get(String(a._id));
        // (Its place among the activities is already set.)
        const { sort: _sort, ...set } = own ? setValues(own) : {};
        if (own) deepMerge(a, set);
      }
      // What no activity took is left out: dnd5e 4+ never reads it beside
      // activities, and old Foundry versions aren't supported, so it isn't
      // kept for dnd5e's own migration either (decision 60).
      if (legacy.length) {
        for (const k of legacy) {
          const [top, sub] = k.split(' ')[0].split('.');
          const v = patch[top];
          if (sub && isObject(v)) {
            delete v[sub];
            if (emptyOld(v)) delete patch[top];
          } else delete patch[top];
        }
        const them = legacy.length === 1 ? 'it' : 'them';
        notes.push(
          `side data: ${legacy.join(', ')} ${legacy.length === 1 ? 'is a field' : 'are fields'} dnd5e 4 moved into activities; ${
            allActs.length
              ? `dnd5e reads ${them} only on an item with no activities, and this one has some: left out`
              : `no activity takes ${them}: left out, not kept for dnd5e's own migration`
          }`,
        );
      }
      // Fields the document's type doesn't have in dnd5e (a misspelling,
      // another type's field): Foundry drops them, so they're left out.
      if (known) {
        const noted = new Set(legacy.map((k) => k.split(/[ .]/)[0]));
        if (d.type === 'weapon') noted.add('versatile');
        // Loot that has activities is written as a consumable or equipment
        // (`retypeLoot`), which keep its uses.
        if (d.type === 'loot' && allActs.length)
          for (const k of ['uses', 'recharge']) noted.add(k);
        const unknown = Object.keys(patch).filter(
          (k) => !known.has(k) && !noted.has(k),
        );
        if (unknown.length) {
          for (const k of unknown) delete patch[k];
          notes.push(
            `side data: system ${keyList(unknown, [...known, ...LEGACY_SYSTEM, 'damage'])} ${unknown.length === 1 ? "isn't a field" : "aren't fields"} of a dnd5e ${String(d.type)}; left out, as Foundry drops ${unknown.length === 1 ? 'it' : 'them'}`,
          );
        }
      }
      if (Object.keys(patch).length) {
        deepMerge(system, patch);
        out.applied.push('system');
      }
      return made;
    };
  }
  // Where the old fields' applied list and notes go, as before.
  const oldAt = { applied: out.applied.length, notes: notes.length };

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
      .map((a, i) => sideActivity(a, d._id, i, d, opts, notes, theirOwn))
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
    // dnd5e gives containers no activities: Foundry drops them. (A loot
    // item with activities is written as another type: `retypeLoot`.)
    if (theirs.length && d.type === 'container')
      notes.push(
        `side data: activities on a ${d.type} item, which dnd5e gives none; Foundry drops them`,
      );
    out.applied.push(
      merge.activities
        ? `${plural(theirs.length, 'activity', 'activities')} added${out.activities.replaced ? ` (${out.activities.replaced} replacing ours)` : ''}`
        : `${plural(theirs.length, 'activity', 'activities')} in place of ours (${Object.keys(ours).length})`,
    );
  }
  // The old fields, on the activities as they now are.
  let made: Raw[] = [];
  if (finishOld) {
    const at = { applied: out.applied.length, notes: notes.length };
    made = finishOld();
    out.applied.splice(oldAt.applied, 0, ...out.applied.splice(at.applied));
    notes.splice(oldAt.notes, 0, ...notes.splice(at.notes));
  }

  // Buttons of theirs that spend uses the item isn't given: dnd5e would
  // count 0 left and refuse them.
  if (
    theirIds.size &&
    ITEM_PROPS.has(opts.prop) &&
    !(system.uses as Raw | undefined)?.max
  ) {
    const theirs = Object.values(system.activities as Record<string, Raw>);
    const held = usesHeld(theirs);
    if (held) {
      system.uses = {
        spent: 0,
        recovery: [],
        ...(isObject(system.uses) ? system.uses : {}),
        max: String(held),
      };
      notes.push(
        `side data: its activities spend uses the item isn't given; it holds ${held} uses, the number they give back`,
      );
    }
  }

  // Something used up is destroyed with its last use, but not when side data
  // gives those uses back and doesn't ask for it.
  const given = isObject(side.system)
    ? (expandPaths(clone(side.system)) as Raw).uses
    : undefined;
  const now = system.uses as Raw | undefined;
  if (
    isObject(given) &&
    !('autoDestroy' in given) &&
    now?.autoDestroy === true &&
    Array.isArray(now.recovery) &&
    now.recovery.length
  )
    now.autoDestroy = false;

  // Uses ours gives it for the spells it casts, which their button already
  // counts (a magic variant's is settled in `variant-side-data.ts`).
  const stated = system.uses as Raw | undefined;
  if (
    theirIds.size &&
    ITEM_PROPS.has(opts.prop) &&
    !opts.variant &&
    stated?.max &&
    opts.record &&
    opts.record.charges == null &&
    !(isObject(side.system) && isObject(side.system.uses)) &&
    countedByTheirs(
      stated,
      Object.values(system.activities as Record<string, Raw>),
      theirIds,
    )
  ) {
    system.uses = { max: '', spent: 0, recovery: [] };
    notes.push(
      "side data: its activity counts its uses itself; the item doesn't count them again",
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
    const stated = merge.effects
      ? []
      : leftOut(ourEffects, theirs, opts.record);
    d.effects = [...kept, ...stated, ...theirs];
    if (stated.length)
      notes.push(
        `side data: its effects leave out ${statedIn(stated).join(', ')}, which the record states; ours is kept beside them`,
      );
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
    if (ITEM_PROPS.has(opts.prop)) {
      linkLooseEffect(d);
      notes.push(...notAlwaysOn(d));
    }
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

  // What an enchantment adds to the item it is put on isn't this one's own.
  // Foundry only works that out when an item changes, not when it arrives.
  if (
    sideActivities &&
    Object.values(system.activities as Record<string, Raw>).some(
      (a) =>
        a.type === 'enchant' &&
        Array.isArray(a.effects) &&
        a.effects.some((e) => isObject(e) && isObject(e.riders)),
    )
  )
    flagRiders(d);

  if (made.length) madeEnchantsAndSummons(d, made, opts, notes);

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
      // One with no identifier goes by its title in dnd5e. When that is ours,
      // it repeats a column of the table, and the table's own stays.
      const titled = slugify(String(a.name ?? a.title ?? ''));
      if (
        a.type === 'ScaleValue' &&
        !ident &&
        Object.values(adv).some(
          (v) =>
            v.type === 'ScaleValue' &&
            isObject(v.configuration) &&
            v.configuration.identifier === titled,
        )
      )
        return;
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

  // The flags left once dnd5e fields written as flags were read as system.
  if (sideFlags && Object.keys(sideFlags).length) {
    const flags = sideFlags;
    d.flags = deepMerge(isObject(d.flags) ? d.flags : {}, flags);
    out.applied.push('flags');
    // A dnd5e field written as a flag on a document whose dnd5e fields
    // aren't known here (an actor's): kept as the side data says, but
    // dnd5e reads none.
    const misplaced = Object.keys(flags).filter((k) => OLD_SYSTEM.includes(k));
    if (misplaced.length)
      notes.push(
        `side data: flags ${misplaced.join(', ')} ${misplaced.length === 1 ? 'is a dnd5e field' : 'are dnd5e fields'} written as ${misplaced.length === 1 ? 'a flag' : 'flags'} (foundryFlags, not foundrySystem); dnd5e doesn't read ${misplaced.length === 1 ? 'it' : 'them'} there`,
      );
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
  'vehicleUpgrade',
]);

/** The pack a record prop's documents are in. */
const PACK_OF: Readonly<Record<string, string>> = {
  spell: 'spell',
  item: 'item',
  baseitem: 'item',
  magicvariant: 'item',
  monster: 'monster',
  vehicle: 'vehicle',
  vehicleUpgrade: 'vehicleUpgrade',
  trap: 'trap',
  hazard: 'trap',
  object: 'object',
  ...Object.fromEntries(CREATURE_FEATURE_PROPS.map((p) => [p, 'monster'])),
  class: 'class',
  subclass: 'class',
  classFeature: 'class',
  subclassFeature: 'class',
  feat: 'feat',
  optionalfeature: 'optionalfeature',
  charoption: 'charoption',
  facility: 'facility',
  reward: 'reward',
  boon: 'boon',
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
  'charoption',
  'reward',
  'boon',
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
      let written: ExportedDocument;
      try {
        written = itemToFoundry(rec, {
          ...recordContext(ctx, rec),
          ...(typeof peeked?.type === 'string' && {
            sideDataType: peeked.type,
          }),
          ...sideDataGives(peeked),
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

/** Records written inside another one's documents: a file has no array of
 * them, so their side data is counted as it stands. */
const INSIDE_PROPS = ['raceFeature', 'backgroundFeature'];

/**
 * How many items a file's side data brings along (`subEntities`), so that a
 * file with no items of its own still gets an Items compendium. Each counts
 * once, and one the file holds itself not at all.
 */
export function subItemCount(brew: Record<string, unknown>): number {
  const index = readSideData(brew);
  const records = (prop: string) =>
    (Array.isArray(brew[prop]) ? (brew[prop] as unknown[]) : []).filter(
      isObject,
    );
  const keyOf = (r: Raw) => key3('item', r.name, r.source);
  const own = new Set([...ITEM_PROPS].flatMap(records).map(keyOf));
  const found = new Set<string>();
  for (const [prop, keys] of Object.entries(SIDE_KEYS)) {
    if (CREATURE_FEATURE_PROPS.includes(prop)) continue;
    const sides = INSIDE_PROPS.includes(prop)
      ? index.entries.filter((e) => keys.includes(e.key)).map((e) => e.entry)
      : records(prop).map((r) => index.peek(prop, r)?.data);
    for (const side of sides) {
      if (!side || side.isIgnored === true || !isObject(side.subEntities))
        continue;
      const items = side.subEntities.item;
      for (const item of Array.isArray(items) ? items.filter(isObject) : [])
        if (!item._copy && !own.has(keyOf(item))) found.add(keyOf(item));
    }
  }
  return found.size;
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
  // The export's creatures by the spell that summons them (5etools'
  // `summonedBySpell`, "Name|Source"), as tags.
  const summonedBy = new Map<string, string[]>();
  for (const pack of packs)
    for (const doc of pack.documents)
      if (doc.origin) {
        const r = doc.origin.record;
        docs.set(key3(doc.origin.prop, r.name, r.source), doc);
        if (
          doc.origin.prop === 'monster' &&
          typeof r.summonedBySpell === 'string'
        ) {
          const [name, source = ''] = r.summonedBySpell.split('|');
          const k = key3('spell', name.trim(), source.trim());
          const list = summonedBy.get(k) ?? [];
          list.push(`@creature[${String(r.name)}|${String(r.source ?? '')}]`);
          summonedBy.set(k, list);
        }
      }
  const summonsOf = (prop: string, r: Raw) => () => {
    const tags = creatureTags(r);
    const seen = new Set(tags.map((t) => t.toLowerCase()));
    for (const t of summonedBy.get(key3(prop, r.name, r.source)) ?? [])
      if (!seen.has(t.toLowerCase())) tags.push(t);
    return tags;
  };
  const resolve: ResolveTag = (tag, notes, linked) => {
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
      if (found) {
        linked?.(found);
        return found.uuid;
      }
      const own = docs.get(key3('spell', name, src));
      if (own) return compendiumUuid(ctx.packs?.spell, own.data._id);
    }
    notes.push(
      `side data: ${kind} "${name}" isn't in this export or the world's compendia`,
    );
    return undefined;
  };

  const ignored = new Map<ExportedPack, Set<string>>();
  // Summons the old action type made, with their documents.
  const made = new Map<Raw, ExportedDocument>();
  // Features that summon a creature of the file (`creature-summon.ts`).
  const features: ExportedDocument[] = [];
  for (const pack of packs)
    for (const doc of pack.documents) {
      const origin = doc.origin;
      if (!origin) continue;
      const found = index.find(origin.prop, origin.record, origin.also);
      if (found) {
        // On a copy, so side data that can't be read leaves the document
        // as the writer made it.
        const data = clone(doc.data);
        const { summons, rest: all } =
          origin.prop === 'monster'
            ? splitSummons(found.data)
            : { summons: [], rest: found.data };
        // A trap's, hazard's or object's goes on the feature of its text.
        const trap = TRAP_PROPS.has(origin.prop);
        const { target, rest } = trap
          ? trapTarget(data, all)
          : { target: data, rest: all };
        let res: SideDataResult;
        try {
          res = applySideData(target, rest, {
            ctx,
            prop: origin.prop,
            record: origin.record,
            resolve,
            summons: summonsOf(origin.prop, origin.record),
            madeSummon: (a) => made.set(a, doc),
          });
          if (summons.length && !res.ignored) {
            const feature = summonFeature(doc, origin.record, ctx);
            const got = applySideData(
              feature.data,
              { activities: summons } as SideData,
              { ctx, prop: 'feat', record: origin.record, resolve },
            );
            feature.notes.push(...got.notes);
            feature.record = recordKey(origin);
            describeSummon(feature, doc, ctx);
            features.push(feature);
          }
        } catch (err) {
          doc.notes.push(
            `side data not applied: ${err instanceof Error ? err.message : String(err)}`,
          );
          continue;
        }
        doc.data = data;
        if (doc.repeats && !res.ignored) grantAgain(doc, pack);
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
        const at = trap ? `${String(target.name)}: ` : '';
        doc.notes.push(
          ...[...sideNote(found, res), ...res.notes].map((n) => at + n),
        );
        // Loot that now does something is written as another type.
        if (data.type === 'loot' && ITEM_PROPS.has(origin.prop)) {
          const note = retypeLoot(
            data as unknown as { type: string; system: Raw },
            readItem(origin.record),
          );
          if (note) doc.notes.push(note);
        }
        if (ITEM_PROPS.has(origin.prop))
          guardMagic(data as unknown as Parameters<typeof guardMagic>[0]);
      }
      // A creature's traits and actions, found on its actor by name.
      if (origin.prop === 'monster')
        creatureItems(doc, origin.record, ctx, index, resolve);
      if (origin.prop === 'vehicle')
        creatureItems(
          doc,
          vehicleAsCreature(origin.record),
          ctx,
          index,
          resolve,
        );
      if (origin.prop === 'object')
        creatureItems(
          doc,
          objectAsCreature(origin.record),
          ctx,
          index,
          resolve,
        );
    }

  if (features.length) {
    let pack = packs.find((p) => p.key === 'feat');
    if (!pack) {
      // The feat writer's compendium, as `FOUNDRY_TYPES` names it.
      pack = {
        key: 'feat',
        label: 'Feats',
        documentName: 'Item',
        documents: [],
      };
      packs.push(pack);
    }
    pack.documents.push(...features);
  }

  // Ignored features leave their pack, and whatever granted them lets go.
  for (const [pack, ids] of ignored) {
    pack.documents = pack.documents.filter((d) => !ids.has(d.data._id));
    for (const doc of pack.documents) dropGrants(doc, ids);
  }

  summonsByClass(packs, made, resolve);

  // Side data that matched nothing in a pack the export wrote.
  const written = new Set(packs.map((p) => p.key));
  for (const e of index.unused()) {
    const prop = PROP_OF[e.key];
    if (
      !written.has(PACK_OF[prop]) &&
      !(
        CREATURE_FEATURE_PROPS.includes(prop) &&
        (written.has('vehicle') || written.has('object'))
      )
    )
      continue;
    failed.push({
      key: e.key,
      name: String(e.entry.name ?? '?'),
      error: `${e.file < 0 ? 'side data passed with the export: ' : ''}${unmatchedReason(e, prop, packs, ctx)}${isObject(e.entry.subEntities) ? "; the items it imports with it (subEntities) aren't written either" : ''}`,
    });
  }
  noteFeatTargets(packs);
  followSubclassNames(packs);
  return { failed, unsupported: index.unsupported() };
}

/**
 * A class's only summoned creature (5etools' `summonedByClass`, "Class|
 * Source") on its only summoning feature (decision 67): when the class's
 * features (and its subclasses') hold exactly one summon activity, one an
 * old action type made (decision 62), and exactly one of the export's
 * creatures names the class, that creature is one of its profiles. The
 * field names no feature, so any other case is left as it is.
 */
function summonsByClass(
  packs: ExportedPack[],
  made: Map<Raw, ExportedDocument>,
  resolve: (tag: string, notes: string[]) => string | undefined,
): void {
  const low = (v: unknown) =>
    String(v ?? '')
      .trim()
      .toLowerCase();
  // A class named without its source is the PHB's, as `{@class}` reads it.
  const classKey = (name: unknown, source: unknown) =>
    `${low(name)}|${low(source) || 'phb'}`;
  // Each class's creatures: tag → name.
  const creatures = new Map<string, Map<string, string>>();
  const summons = new Map<string, Raw[]>();
  for (const pack of packs)
    for (const doc of pack.documents) {
      const o = doc.origin;
      if (!o) continue;
      const r = o.record;
      if (o.prop === 'monster' && typeof r.summonedByClass === 'string') {
        const [name, source] = r.summonedByClass.split('|');
        const k = classKey(name, source);
        const map = creatures.get(k) ?? new Map<string, string>();
        map.set(
          `@creature[${String(r.name)}|${String(r.source ?? '')}]`,
          String(r.name),
        );
        creatures.set(k, map);
      }
      if (
        (o.prop === 'classFeature' || o.prop === 'subclassFeature') &&
        typeof r.className === 'string'
      ) {
        const k = classKey(r.className, r.classSource);
        const acts = (doc.data.system as Raw | undefined)?.activities;
        for (const a of Object.values(isObject(acts) ? acts : {}))
          if (isObject(a) && a.type === 'summon')
            summons.set(k, [...(summons.get(k) ?? []), a]);
      }
    }
  for (const [k, acts] of summons) {
    const tags = [...(creatures.get(k) ?? new Map<string, string>())];
    const doc = made.get(acts[0]);
    if (acts.length !== 1 || tags.length !== 1 || !doc) continue;
    const a = acts[0];
    const [tag, name] = tags[0];
    const uuid = resolve(tag, doc.notes);
    if (!uuid) continue;
    const profiles = (Array.isArray(a.profiles) ? a.profiles : []) as Raw[];
    if (profiles.some((p) => p.uuid === uuid)) continue;
    a.profiles = [...profiles, summonProfile(a, profiles.length, { uuid })];
    doc.notes = doc.notes.filter((n) => n !== EMPTY_SUMMON);
    doc.notes.push(
      `side data: the summon made from the old action type summons ${name}, the one creature its class summons (summonedByClass), on the class's one summoning feature`,
    );
  }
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

/**
 * What of a trap's, hazard's or object's side data goes on which: its Armor
 * Class and hit points (`system.attributes`) on the actor, everything else on
 * the feature of its text. An object with no text has no such feature, so
 * there the rest goes on the actor, as a creature's does.
 */
function trapTarget(
  actor: ExportedDocument['data'],
  side: SideData,
): { target: Raw & { _id: string }; rest: SideData } {
  const system = isObject(side.system) ? side.system : {};
  const { attributes, ...others } = system;
  if (isObject(attributes)) {
    const at = (actor.system as Raw).attributes as Raw;
    for (const [k, v] of Object.entries(attributes))
      at[k] = isObject(v) ? { ...(isObject(at[k]) ? at[k] : {}), ...v } : v;
  }
  return {
    target: ownFeature(actor) ?? actor,
    rest: { ...side, ...(side.system != null && { system: others }) },
  };
}

/** Side data for each of a creature's traits and actions, on its items. */
function creatureItems(
  doc: ExportedDocument,
  rec: Entity,
  ctx: FoundryExportContext,
  index: SideDataIndex,
  resolve: SideDataOptions['resolve'],
): void {
  const items = (
    Array.isArray(doc.data.items) ? doc.data.items : []
  ) as (Raw & {
    _id: string;
  })[];
  // An object's text may go by the name of its one attack.
  const own = ownFeature(doc.data);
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
          i !== own &&
          (String(i.name).toLowerCase() === String(e.name).toLowerCase() ||
            featureName(i.name) === want),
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
        res = applySideData(copy, found.data, {
          ctx,
          prop,
          resolve,
          summons: () => creatureTags(e),
        });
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

/**
 * A feature its class lists again at later levels with the same words is
 * granted once: mostly the text only says that it goes on. One that side data
 * calls repeatable, dnd5e's word for what may be had more than once ("your
 * Strength increases by 2", at 5, 9 and 13), comes again at each of them.
 */
function grantAgain(doc: ExportedDocument, pack: ExportedPack): void {
  const system = doc.data.system as Raw;
  const levels = doc.repeats ?? [];
  if (
    !isObject(system.prerequisites) ||
    system.prerequisites.repeatable !== true
  )
    return;
  const holds = (a: Raw): Raw | undefined => {
    const items = isObject(a.configuration) ? a.configuration.items : undefined;
    if (a.type !== 'ItemGrant' || !Array.isArray(items)) return undefined;
    return items
      .filter(isObject)
      .find((i) => String(i.uuid).split('.').pop() === doc.data._id);
  };
  for (const owner of pack.documents) {
    if (owner.data.type !== 'class' && owner.data.type !== 'subclass') continue;
    const adv = (owner.data.system as Raw).advancement as Record<string, Raw>;
    const item = Object.values(adv).map(holds).find(Boolean);
    if (!item) continue;
    for (const level of levels) {
      const grant = itemGrant(owner.data._id, level, [
        { uuid: String(item.uuid), optional: item.optional === true },
      ]) as unknown as Raw & { _id: string };
      const there = adv[grant._id];
      if (!there) adv[grant._id] = grant;
      else if (!holds(there))
        ((there.configuration as Raw).items as unknown[]).push(
          ...((grant.configuration as Raw).items as unknown[]),
        );
    }
  }
  // Each copy brings its own Expertise.
  const own = (
    isObject(system.advancement) ? system.advancement : {}
  ) as Record<string, Raw>;
  for (const [id, a] of Object.entries(own))
    if (a.type === 'Trait' && levels.includes(Number(a.level))) delete own[id];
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
        ['monster', 'vehicle', 'object'].includes(o.prop) &&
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
