// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/class.ts — a file's classes, subclasses and their features as dnd5e items.
 *
 * INTENT
 *   A class in Foundry is one `class` item whose advancement levels a
 *   character: hit points, proficiencies, the features each level grants (as
 *   `feat` items in the same compendium, linked by UUID), ability score
 *   improvements, the subclass pick, and the class table's numbers as scale
 *   values. A subclass is a `subclass` item granting its own features. The
 *   official dnd5e compendia keep a class, its subclasses and their features
 *   in one compendium; so does this writer, so links between them are
 *   compendium UUIDs built from stable ids.
 *
 * FLOW
 *   brew → `_copy` resolved (the class resolver's `merged`) → readClass /
 *   readSubclass → class, subclass and feature documents. A subclass of a
 *   class that isn't in the file (a subclass for an official class) still
 *   exports: dnd5e matches it to the class by `classIdentifier`.
 *
 * CHOICES
 *   As dnd5e's compendia write them, by the export's rules: the 2024
 *   compendium puts each choice on the feature that brings it ("Eldritch
 *   Invocations", "Fighting Style", "Divine Order"), the 2014 one on the
 *   class or subclass. A progression of optional features or feats is an
 *   ItemChoice restricted to dnd5e's subtype for them, offering the file's
 *   own (in the export's Optional Features and Feats compendia); "choose one
 *   of the following" features are an ItemChoice of exactly those, and so
 *   are "choose one of the following" optional features (an `options`
 *   entry with a count) unless a progression already offers them; a feature
 *   that only lists a progression's options ("… Options") isn't granted. A
 *   progression's choice sits on the feature named for it, else the one
 *   that links its optional features (`{@filter …|feature type=…}`). A
 *   choice its feature says can be replaced can be swapped at every later
 *   level (under either rules), and under the 2024 rules an option is named
 *   "<feature>: <option>".
 *
 * SPELLS
 *   A class's or subclass's `additionalSpells` (domain and oath spells) are
 *   ItemGrants by class level, always prepared, linked to the world's
 *   compendia (`featureSpellGrants`). Under the 2024 rules they sit on the
 *   feature named "… Spells", else on a feature of their level whose text
 *   names them ("You always have the Divine Smite spell prepared"), else on
 *   the class or subclass; under the 2014 rules on the class or subclass.
 *   Spells the player picks ("two spells from any class's list") are an
 *   ItemChoice of spells (`featureSpellChoices`): under the 2024 rules on
 *   the feature named for them or of their level that offers spells,
 *   replaceable when it says so. A choice of spell lists ("Arid Land",
 *   "Polar Land") is a feature per list and an ItemChoice of one, on the
 *   "… Spells" feature (2024) or the owner (2014), as dnd5e's Circle of the
 *   Land. Expanded lists are noted.
 *
 * WHAT FEATURES DO
 *   What a feature's own fields grant (`skillProficiencies`, `resist`…) as
 *   Trait advancements at its level, its text read only for what they lack.
 *   Each feature's uses, activity and lasting effect from its text, as a
 *   feat's (`readFeatureText`, `featureData`); uses "shown in the Rages
 *   column" are the table's scale (`@scale.<class>.rages`).
 *
 * REUSE NOTES
 *   - Pure. Links need `ctx.packs.class`, the compendium's collection id,
 *     which the caller knows once it has opened the compendium.
 */
import { resolveBrewClasses } from '../../class/resolve.ts';
import type { Entity } from '../entity.ts';
import {
  multiclassAbilities,
  readClass,
  readSubclass,
  readDefaultEquipment,
  readFeatureGrants,
  featureTraits,
  SAVE_PROFICIENCY,
  slugify,
  tableUses,
  type ChoiceReading,
  type ClassReading,
  type FeatureRef,
  type ScaleReading,
  type SlotOverride,
  type Spellcasting,
  type SubclassReading,
} from '../read/class.ts';
import type {
  ProficiencyKind,
  ProficiencyReading,
} from '../read/proficiency.ts';
import {
  abilityScoreImprovement,
  advancementMap,
  hitPoints,
  itemChoiceByLevel,
  itemGrant,
  scaleValue,
  subclass as subclassAdvancement,
  trait,
  type AdvancementData,
} from './advancement.ts';
import { renderEntry, resolveFile } from '../../api/index.ts';
import { copyProblem } from '../../core/copy.ts';
import {
  readFeatureText,
  type FeatureTextReading,
} from '../read/feature-text.ts';
import {
  readAdditionalSpells,
  readAdditionalSpellSets,
} from '../read/additional-spells.ts';
import { featureData } from './feature-activities.ts';
import {
  featureSpellChoices,
  textSpellChoices,
  featureSpellGrants,
  spellSetOptions,
} from './feature-spells.ts';
import {
  OPTIONAL_FEATURE_SUBTYPES,
  optionalFeatureId,
  optionalFeatureToFoundry,
} from './optionalfeature.ts';
import { filesFinder } from '../../core/page-records.ts';
import { FEAT_SUBTYPES, featId } from './feat.ts';
import { compendiumUuid, stableId } from './ids.ts';
import {
  readGoldAlternative,
  readStartingEquipment,
} from '../read/equipment.ts';
import { startingEquipment } from './equipment.ts';
import {
  featuresNotInFile,
  officialRecords,
  placeOfficial,
  type OfficialRecords,
} from './official-features.ts';
import { itemEffect } from './item-effects.ts';
import { recordContext, recordRules } from './rules.ts';
import { FLAG_SCOPE } from './spell.ts';
import { SKILLS, traitConfig, type TraitConfig } from './traits.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

/** The brew key the family's compendium is keyed by in `ctx.packs`. */
export const CLASS_PACK_KEY = 'class';

type Rules = FoundryExportContext['rules'];

// --- Ids ---------------------------------------------------------------------

export const classId = (r: { source: string; name: string }) =>
  stableId(`class:${r.source}:${r.name}`);

export const subclassId = (r: {
  classSource: string;
  className: string;
  source: string;
  shortName: string;
}) =>
  stableId(
    `subclass:${r.classSource}:${r.className}:${r.source}:${r.shortName}`,
  );

export function featureId(f: FeatureRef): string {
  const r = f.record;
  const parts = [
    f.kind,
    r.classSource,
    r.className,
    ...(f.kind === 'subclassFeature'
      ? [r.subclassShortName, r.subclassSource]
      : []),
    f.level,
    r.source,
    r.name,
  ];
  return stableId(parts.map((p) => String(p ?? '')).join(':'));
}

// --- Shared pieces -----------------------------------------------------------

function source(ctx: FoundryExportContext, rules: Rules, page?: number) {
  return {
    book: ctx.source.abbreviation || ctx.source.json,
    page: page != null ? String(page) : '',
    custom: '',
    rules,
    revision: 1,
    license: '',
  };
}

const flags = (exporter: string, r: { source?: unknown; name?: unknown }) => ({
  [FLAG_SCOPE]: {
    source: String(r.source ?? ''),
    name: String(r.name ?? ''),
    exporter,
  },
});

/**
 * dnd5e's slot progression. A half caster that rounds up is dnd5e's `half`
 * under the 2024 rules (which round half casters up) and `artificer` under
 * the 2014 rules (which round them down).
 */
const progressionOf = (sc: Spellcasting, rules: Rules): string =>
  sc.roundUp && rules === '2014' ? 'artificer' : sc.progression;

/**
 * A subclass's own spellcasting, or none when it only repeats its class's.
 * dnd5e reads a subclass's spellcasting before its class's whenever its
 * progression isn't "none", so a subclass that restates the class's
 * progression without the class's preparation would leave the character
 * nothing to prepare. A subclass of a class with another progression (a
 * third caster of a class without spells) keeps its own; so does one whose
 * class isn't known here.
 */
export function subclassSpellcasting(
  own: Spellcasting,
  ofClass: Spellcasting | undefined,
  rules: Rules,
): Spellcasting {
  if (
    own.progression !== 'none' &&
    ofClass &&
    !own.prepared &&
    progressionOf(own, rules) === progressionOf(ofClass, rules)
  )
    return { progression: 'none', ability: '' };
  return own;
}

/**
 * dnd5e's preparation formula from a reading: a scale or the site's own
 * formula. The scale is the item's own (`scaleOwner`: a subclass's
 * "@scale.eldritch-knight.max-prepared"); levels are its class's.
 */
function preparation(
  sc: Spellcasting,
  scaleOwner: string,
  identifier = scaleOwner,
): string {
  const p = sc.prepared;
  if (!p) return '';
  if ('scale' in p) return `@scale.${scaleOwner}.${p.scale}`;
  return p.formula
    .replace(/\blevel\b/g, `@classes.${identifier}.levels`)
    .replace(/\b(str|dex|con|int|wis|cha)_mod\b/g, '@abilities.$1.mod')
    .replace(/(@classes\.[\w-]+\.levels) ?\/ ?(\d+)/g, 'floor($1 / $2)');
}

/** Option refs (`refOptionalfeature`) as a list of their names; feature refs dropped (they're items). */
function describable(entries: unknown): unknown {
  if (Array.isArray(entries)) {
    const out: unknown[] = [];
    for (const e of entries) {
      const o =
        e && typeof e === 'object' ? (e as Record<string, unknown>) : null;
      if (o?.type === 'refClassFeature' || o?.type === 'refSubclassFeature')
        continue;
      if (o?.type === 'refOptionalfeature') {
        const item = `{@optfeature ${String(o.optionalfeature)}}`;
        const last = out.at(-1) as Record<string, unknown> | undefined;
        if (last?.type === 'list' && last._refs)
          (last.items as unknown[]).push(item);
        else out.push({ type: 'list', items: [item], _refs: true });
        continue;
      }
      out.push(describable(e));
    }
    return out;
  }
  if (entries && typeof entries === 'object') {
    const o = entries as Record<string, unknown>;
    if (Array.isArray(o.entries))
      return { ...o, entries: describable(o.entries) };
  }
  return entries;
}

// --- Documents ---------------------------------------------------------------

/** What a feature's document needs besides its record. */
interface FeatureContext {
  owner: string;
  rules: Rules;
  ctx: FoundryExportContext;
  /** The tables whose columns its text may count on (its own, then its
   * class's), by the identifier `@scale` names them under. */
  tables: { owner: string; scales: ScaleReading[] }[];
  /** Advancement other content adds to it (a choice, granted spells). */
  advancement?: AdvancementData[];
  /** Its name, when it isn't the record's ("Divine Order: Protector"). */
  name?: string;
}

/** Entries with every string changed by `f`. */
const mapStrings = (n: unknown, f: (s: string) => string): unknown =>
  typeof n === 'string'
    ? f(n)
    : Array.isArray(n)
      ? n.map((x) => mapStrings(x, f))
      : n && typeof n === 'object'
        ? Object.fromEntries(
            Object.entries(n).map(([k, v]) => [k, mapStrings(v, f)]),
          )
        : n;

/**
 * What a feature's own fields grant (`skillProficiencies`, `resist`…) as
 * Trait advancements at its level: one per kind, Expertise in dnd5e's
 * expertise mode.
 */
function featureFieldTraits(
  id: string,
  name: string,
  level: number,
  g: ReturnType<typeof readFeatureGrants>,
  notes: string[],
): AdvancementData[] {
  const out: AdvancementData[] = [];
  const has = (c: TraitConfig) => c.grants.length + c.choices.length > 0;
  for (const kind of [
    'skills',
    'weapons',
    'armor',
    'tools',
    'languages',
  ] as ProficiencyKind[]) {
    const c = traitConfig(kind, g.proficiencies[kind], notes);
    if (has(c)) out.push(trait(id, `field:${kind}`, level, name, c));
  }
  const saves: TraitConfig = {
    grants: g.saves.fixed.map((a) => `saves:${a}`),
    choices: g.saves.choose.map((c) => ({
      count: c.count,
      pool: c.from.map((a) => `saves:${a}`),
    })),
  };
  if (has(saves)) out.push(trait(id, 'field:saves', level, name, saves));
  const expertKeys = (n: string): string[] =>
    n === '*skill'
      ? ['skills:*']
      : n === '*tool'
        ? ['tool:*']
        : SKILLS[n]
          ? [`skills:${SKILLS[n]}`]
          : traitConfig('tools', { fixed: [n], choose: [] }, notes).grants;
  const expertise: TraitConfig = {
    grants: g.expertise.fixed.flatMap(expertKeys),
    choices: g.expertise.choose.map((c) => ({
      count: c.count,
      pool: c.from.flatMap(expertKeys),
    })),
  };
  if (has(expertise)) {
    const a = trait(id, 'field:expertise', level, name, expertise);
    out.push({
      ...a,
      configuration: { ...(a.configuration as object), mode: 'expertise' },
    });
  }
  if (g.upgrade.length) {
    const a = trait(id, 'field:upgrade', level, name, {
      grants: g.upgrade.flatMap(expertKeys),
      choices: [],
    });
    out.push({
      ...a,
      configuration: { ...(a.configuration as object), mode: 'upgrade' },
    });
  }
  if (has(g.defenses))
    out.push(trait(id, 'field:defenses', level, name, g.defenses));
  return out;
}

/** A feature's grants with nothing in them. */
const NO_GRANTS = {
  proficiencies: {
    skills: { fixed: [], choose: [] },
    weapons: { fixed: [], choose: [] },
    armor: { fixed: [], choose: [] },
    tools: { fixed: [], choose: [] },
    languages: { fixed: [], choose: [] },
    notes: [],
  },
  saves: { fixed: [], choose: [] },
  expertise: { fixed: [], choose: [] },
  upgrade: [],
  defenses: { grants: [], choices: [] },
  notes: [],
} satisfies ReturnType<typeof readFeatureGrants>;

/** The proficiencies a feature's text grants, as Trait advancements. */
function featureTraitAdvancement(
  id: string,
  name: string,
  f: FeatureRef,
  fc: FeatureContext,
  notes: string[],
): AdvancementData[] {
  const out: AdvancementData[] = [];
  const withMode = (a: AdvancementData, mode: string): AdvancementData => ({
    ...a,
    configuration: { ...(a.configuration as object), mode },
  });
  const scales = fc.tables.flatMap((t) => t.scales);
  const own = readFeatureGrants(f.record);
  notes.push(...own.notes);
  out.push(...featureFieldTraits(id, name, f.level, own, notes));
  // Expertise listed again ("two more at level 9") is granted again.
  for (const level of f.repeats ?? [])
    out.push(
      ...featureFieldTraits(
        id,
        name,
        level,
        { ...own, ...NO_GRANTS, expertise: own.expertise },
        notes,
      ),
    );
  // A field with an empty list says that there is none, whatever the text
  // seems to say.
  const none = (k: string) =>
    Array.isArray(f.record[k]) && !(f.record[k] as unknown[]).length;
  const hasSaves =
    own.saves.fixed.length + own.saves.choose.length > 0 ||
    none('savingThrowProficiencies');
  const hasExpertise =
    own.expertise.fixed.length + own.expertise.choose.length > 0 ||
    none('expertise');
  for (const t of featureTraits(f.record.entries, f.level, scales))
    if (
      (t.kind === 'saves' && hasSaves) ||
      (t.kind === 'expertise' && hasExpertise)
    )
      continue;
    else if (t.kind === 'saves') {
      const keys = t.abilities.map((a) => `saves:${a}`);
      out.push(
        trait(
          id,
          'saves',
          f.level,
          name,
          t.choose
            ? { grants: [], choices: [{ count: 1, pool: keys }] }
            : { grants: keys, choices: [] },
        ),
      );
    } else if (t.kind === 'expertise') {
      for (const level of [f.level, ...(f.repeats ?? [])])
        out.push(
          withMode(
            trait(id, 'expertise', level, name, {
              grants: [],
              choices: [{ count: t.count, pool: ['skills:*'] }],
            }),
            'expertise',
          ),
        );
    } else {
      const pool =
        t.weapons === 'simpleMartial'
          ? ['weapon:sim:*', 'weapon:mar:*']
          : ['weapon:*'];
      for (const [level, count] of Object.entries(t.counts))
        out.push(
          withMode(
            trait(id, 'mastery', Number(level), name, {
              grants: [],
              choices: [{ count, pool }],
            }),
            'mastery',
          ),
        );
    }
  return out;
}

/** A feature's uses and activity from its text, uses from the table first. */
function featureDoes(
  id: string,
  name: string,
  f: FeatureRef,
  fc: FeatureContext,
) {
  const entries = f.record.entries ?? [];
  // A saving throw proficiency it grants isn't a save it makes.
  const text: FeatureTextReading = readFeatureText(
    mapStrings(entries, (t) => t.replace(SAVE_PROFICIENCY, '')),
  );
  let table: ReturnType<typeof tableUses>;
  let owner = '';
  for (const t of fc.tables) {
    table = tableUses(JSON.stringify(entries), t.scales);
    owner = t.owner;
    if (table) break;
  }
  if (table && (table.recovery.length || text.uses))
    text.uses = {
      max: `@scale.${owner}.${table.scale}`,
      recovery: text.uses?.recovery.length
        ? text.uses.recovery
        : table.recovery,
      casting: false,
    };
  const does = featureData(id, name, text);
  // "Regain one expended use when you finish a Short Rest": a Short Rest
  // gives back one, a Long Rest all.
  if (table?.shortRestOne && text.uses)
    does.uses.recovery = [
      { period: 'lr', type: 'recoverAll' },
      { period: 'sr', type: 'formula', formula: '1' },
    ];
  return does;
}

/**
 * A feature's identifier: its name. A subclass's "Channel Divinity" only lists
 * what the class's own can be spent on, and has no uses. dnd5e finds a pool by
 * its identifier and takes the first it meets, so the list gets another one
 * ("channel-divinity-valor") and never stands in for the pool.
 */
function featureIdentifier(
  f: FeatureRef,
  name: string,
  hasUses: boolean,
): string {
  const own = slugify(f.title ?? String(f.record.name ?? name));
  return f.kind === 'subclassFeature' && own === 'channel-divinity' && !hasUses
    ? `${own}-${slugify(String(f.record.subclassShortName ?? 'options'))}`
    : own;
}

function featureDoc(f: FeatureRef, fc: FeatureContext): ExportedDocument {
  const r = f.record;
  const name = fc.name ?? f.title ?? String(r.name ?? '?');
  const id = featureId(f);
  const does = featureDoes(id, name, f, fc);
  const notes: string[] = [];
  const from = f.official ? String(r.source) : '';
  if (from)
    notes.push(
      `copied from ${from}: the ${fc.owner} lists it, and this world's modules don't have it`,
    );
  const data = {
    _id: id,
    name,
    type: 'feat',
    system: {
      description: {
        value: renderEntry(describable(r.entries ?? []), 'foundry'),
        chat: '',
      },
      source: source(
        from
          ? {
              ...fc.ctx,
              source: { json: from, abbreviation: from, full: from },
            }
          : fc.ctx,
        fc.rules,
        typeof r.page === 'number' ? r.page : undefined,
      ),
      type: { value: 'class', subtype: '' },
      requirements: fc.owner,
      prerequisites: { level: f.level, items: [], repeatable: false },
      identifier: featureIdentifier(f, name, !!does.uses.max),
      properties: [],
      uses: does.uses,
      activities: does.activities,
      advancement: advancementMap([
        ...featureTraitAdvancement(id, name, f, fc, notes),
        ...(fc.advancement ?? []),
      ]),
    },
    effects: does.effects,
    flags: flags(`${f.kind}@1`, r),
  };
  return {
    name,
    data,
    notes,
    ...(f.repeats && { repeats: f.repeats }),
    origin: { prop: f.kind, record: { ...r, level: f.level } },
  };
}

/** The file's own optional features and feats, which a choice offers. */
interface ChoicePools {
  optionalfeature: Entity[];
  feat: Entity[];
  /** An optional feature a feature's options name from another file (a
   * dependency, the site), copied into this compendium (`borrowed`). */
  borrow?: (ref: { name: string; source: string }) => Entity | undefined;
  /** Those copies' documents, by record. */
  borrowed?: Map<Entity, ExportedDocument>;
  /** The copies a choice offers: only those are written. */
  used?: Set<Entity>;
  /** The site's records of the official features the file lists. */
  official?: OfficialRecords;
  /** The classes that learn spells into a spellbook, by identifier. */
  spellbooks?: Set<string>;
}

/** The UUID a choice offers an optional feature by: the export's Optional
 * Features compendium, or this one for a copy from another file. */
function optionUuid(
  r: Entity,
  pools: ChoicePools,
  ctx: FoundryExportContext,
): string {
  const copy = pools.borrowed?.get(r);
  if (copy) {
    pools.used?.add(r);
    return compendiumUuid(ctx.packs?.[CLASS_PACK_KEY], copy.data._id);
  }
  return compendiumUuid(
    ctx.packs?.optionalfeature,
    optionalFeatureId(String(r.source), String(r.name)),
  );
}

const singular = (s: string) => norm(s).replace(/s$/, '');
const norm = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase();

/** Whether a feature's text links optional features of one of `types`
 * ("{@filter Discovery Options|optionalfeatures|feature type=do}"). */
function linksTypes(f: FeatureRef, types: string[]): boolean {
  const want = new Set(types.map(norm));
  const text = JSON.stringify(f.record.entries ?? []);
  for (const m of text.matchAll(
    /\{@filter [^}]*?\|optionalfeatures\|([^}]*)\}/gi,
  )) {
    const t = /feature ?type=([^|}]*)/i.exec(m[1])?.[1] ?? '';
    if (t.split(';').some((x) => want.has(norm(x)))) return true;
  }
  return false;
}

/** The feature a choice belongs on: the one named for it at its first
 * level (or before), else one that links its optional features ("You gain
 * one Discovery … from the Discovery Options"), else one whose name holds
 * it. */
function choiceFeature(
  all: FeatureRef[],
  c: ChoiceReading,
  level: number,
): FeatureRef | undefined {
  const want = singular(c.name);
  const by = all.filter((f) => f.level <= level);
  const linking =
    c.kind === 'optionalfeature'
      ? (by.find((f) => f.level === level && linksTypes(f, c.types)) ??
        by.find((f) => linksTypes(f, c.types)))
      : undefined;
  return (
    by.find((f) => singular(String(f.record.name)) === want) ??
    linking ??
    by.find((f) => singular(String(f.record.name)).includes(want))
  );
}

/** One of the file's optional features a feature's options name. */
function optionalRecord(
  pools: ChoicePools,
  ref: { name: string; source: string },
): Entity | undefined {
  return (
    pools.optionalfeature.find(
      (r) =>
        norm(r.name) === norm(ref.name) &&
        (!ref.source || norm(r.source) === norm(ref.source)),
    ) ?? pools.borrow?.(ref)
  );
}

const featureTypes = (r: Entity | undefined): string[] =>
  Array.isArray(r?.featureType) ? (r.featureType as unknown[]).map(String) : [];

/** The `options` entries of optional features anywhere in a feature, as
 * refs ("Careful Spell|XPHB"). */
function optionRefsIn(f: FeatureRef): { name: string; source: string }[] {
  const out: { name: string; source: string }[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>;
      if (
        o.type === 'refOptionalfeature' &&
        typeof o.optionalfeature === 'string'
      ) {
        const [name, source = ''] = o.optionalfeature.split('|');
        out.push({ name: name.trim(), source: source.trim() });
      } else walk(o.entries);
    }
  };
  walk(f.record.entries);
  return out;
}

/** The optional features a class or subclass chooses through progressions:
 * their types, and the progressions' names ("Metamagic"). */
interface Progressions {
  types: Set<string>;
  names: string[];
}

/**
 * Whether a feature's options are a progression's list rather than a choice
 * of their own: every optional feature they name is of a type the class or
 * subclass already chooses, or, when the file doesn't hold them (a site
 * class), the feature is named for the progression ("Metamagic Options").
 */
function optionsChosenElsewhere(
  f: FeatureRef,
  refs: { name: string; source: string }[],
  pools: ChoicePools,
  p: Progressions,
): boolean {
  if (!refs.length) return false;
  const recs = refs.map((ref) => optionalRecord(pools, ref));
  if (recs.every(Boolean))
    return recs.every((r) => featureTypes(r).some((t) => p.types.has(norm(t))));
  const name = singular(String(f.record.name));
  return p.names.some((n) => name.includes(singular(n)));
}

/**
 * A feature that only lists a progression's options ("Metamagic Options":
 * a sentence and the options): dnd5e grants no item for it, the choice
 * offers them.
 */
function onlyListsOptions(
  f: FeatureRef,
  pools: ChoicePools,
  p: Progressions,
): boolean {
  // The feature named for the progression holds its choice ("Fighting
  // Style", "Metamagic"), whatever its text.
  const name = singular(String(f.record.name));
  if (p.names.some((n) => singular(n) === name)) return false;
  const entries = Array.isArray(f.record.entries) ? f.record.entries : [];
  const isOptions = (e: unknown) =>
    !!e && typeof e === 'object' && (e as Entity).type === 'options';
  return (
    entries.some(isOptions) &&
    entries.every((e) => typeof e === 'string' || isOptions(e)) &&
    optionsChosenElsewhere(f, optionRefsIn(f), pools, p)
  );
}

/** The class's own number of spell slots, in place of dnd5e's. */
const ownSlots = (id: string, identifier: string, slots: SlotOverride[]) => ({
  ...itemEffect(
    id,
    'Spell Slots',
    slots.flatMap(({ slot, scale, from }) => {
      const set = (value: string, conditions?: string) => ({
        key: `system.spells.${slot}.override`,
        type: 'override' as const,
        value,
        ...(conditions && { conditions }),
      });
      if (!scale) return [set('0')];
      const count = `@scale.${identifier}.${scale}`;
      if (!from) return [set(count)];
      // An error before the scale's first step: 0 until then.
      return [
        set('0'),
        set(
          count,
          JSON.stringify({
            k: `classes.${identifier}.levels`,
            o: 'gte',
            v: from,
          }),
        ),
      ];
    }),
    true,
  ),
  description:
    "<p>The spell slots of this class's own table. With levels in a second spellcasting class, turn this off and set the slots by hand.</p>",
});

/** Whether a feature's text lets the player swap what it chose ("replace
 * it with another"). */
const saysReplace = (f: FeatureRef): boolean =>
  /\breplace\b/i.test(JSON.stringify(f.record.entries));

/** One choice from other content as an ItemChoice. */
function choiceAdvancement(
  ownerId: string,
  c: ChoiceReading,
  replaceable: boolean,
  pools: ChoicePools,
  ctx: FoundryExportContext,
  notes: string[],
  nth = 0,
): AdvancementData {
  const subtypes =
    c.kind === 'feat' ? FEAT_SUBTYPES : OPTIONAL_FEATURE_SUBTYPES;
  const subtype = c.types.map((t) => subtypes[t]).find(Boolean) ?? '';
  const pool = (c.kind === 'feat' ? pools.feat : pools.optionalfeature).filter(
    (r) => {
      const has = (
        c.kind === 'feat'
          ? [r.category]
          : Array.isArray(r.featureType)
            ? r.featureType
            : []
      ).map((x) => String(x).toLowerCase());
      return c.types.some((t) => has.includes(t.toLowerCase()));
    },
  );
  const uuids = pool.map((r) =>
    c.kind === 'feat'
      ? compendiumUuid(
          ctx.packs?.feat,
          featId(String(r.source), String(r.name)),
        )
      : compendiumUuid(
          ctx.packs?.optionalfeature,
          optionalFeatureId(String(r.source), String(r.name)),
        ),
  );
  // No type named: any feat will do, and nothing is missing.
  if (!subtype && !uuids.length && c.types.length)
    notes.push(
      `"${c.name}": dnd5e has no subtype for ${c.types.join(', ')} and the file has none to offer, so the player drops them in`,
    );
  const purpose = `${c.kind}:${slugify(c.name)}${nth ? `:${nth}` : ''}`;
  return itemChoiceByLevel(ownerId, purpose, c.name, {
    counts: c.counts,
    uuids,
    restriction: { type: c.kind === 'feat' ? 'feat' : 'class', subtype },
    replaceable,
  });
}

/**
 * A class's or subclass's features as documents, with the choices and
 * spells it brings placed on them (2024) or returned for the owner (2014),
 * and one ItemGrant per level.
 */
function ownerFeatures(o: {
  ownerId: string;
  ownerName: string;
  rec: Entity;
  levels: { level: number; features: FeatureRef[] }[];
  choices: ChoiceReading[];
  tables: FeatureContext['tables'];
  rules: Rules;
  ctx: FoundryExportContext;
  pools: ChoicePools;
  /** The optional feature progressions of the owner (and a subclass's
   * class). */
  progressions: ChoiceReading[];
  notes: string[];
}): {
  /** Level → the ItemGrant of that level's features. */
  grants: Map<number, AdvancementData>;
  /** Choices and spells that sit on the class or subclass itself. */
  own: AdvancementData[];
  features: ExportedDocument[];
} {
  const { ownerId, rules, ctx, notes } = o;
  const { links, left } = placeOfficial(
    o.levels.flatMap((l) => l.features),
    o.pools.official,
    ctx,
    notes,
  );
  /** Those that get a document here. */
  const written = (f: FeatureRef) => !links.has(f) && !left.has(f);
  const pack = ctx.packs?.[CLASS_PACK_KEY];
  const on2024 = rules === '2024';
  const progs = o.progressions.filter((c) => c.kind === 'optionalfeature');
  const progressions: Progressions = {
    types: new Set(progs.flatMap((c) => c.types).map(norm)),
    names: progs.map((c) => c.name),
  };
  // A feature that only lists a progression's options isn't an item.
  const lists = new Set(
    o.levels
      .flatMap((l) => l.features)
      .filter(written)
      .filter((f) => onlyListsOptions(f, o.pools, progressions)),
  );
  for (const f of lists)
    notes.push(
      `"${String(f.record.name)}" only lists the options of a choice, so it isn't granted`,
    );
  const all = o.levels
    .flatMap((l) => l.features)
    .filter((f) => written(f) && !lists.has(f));
  const attach = new Map<FeatureRef, AdvancementData[]>();
  const own: AdvancementData[] = [];
  const place = (f: FeatureRef | undefined, a: AdvancementData) => {
    if (f && on2024) attach.set(f, [...(attach.get(f) ?? []), a]);
    else own.push(a);
  };
  const holder = (f: FeatureRef | undefined) =>
    f && on2024 ? featureId(f) : ownerId;

  // A list that opens up with the level is a progression for each step, all
  // of one name: each is a choice of its own.
  const named = new Map<string, number>();
  for (const c of o.choices) {
    const same = `${c.kind}:${slugify(c.name)}`;
    const nth = named.get(same) ?? 0;
    named.set(same, nth + 1);
    const first = Math.min(...Object.keys(c.counts).map(Number));
    const f = choiceFeature(all, c, first);
    // Replaceable when its feature says so, under either rules ("you can
    // replace one of them with another").
    const replaceable = !!f && saysReplace(f);
    place(
      f,
      choiceAdvancement(holder(f), c, replaceable, o.pools, ctx, notes, nth),
    );
  }

  // Optional features a feature lists that nothing else gives: no count of
  // its own, no progression. All of them may come with it, or some, and only
  // its text says which, so each is the player's to take or leave.
  const offered = new Set(
    all.flatMap((f) => f.optionalOptions?.refs ?? []).map((r) => norm(r.name)),
  );
  for (const f of all) {
    const uuids: { uuid: string; optional: boolean }[] = [];
    for (const ref of optionRefsIn(f)) {
      if (offered.has(norm(ref.name))) continue;
      const r = optionalRecord(o.pools, ref);
      if (!r || optionsChosenElsewhere(f, [ref], o.pools, progressions))
        continue;
      offered.add(norm(ref.name));
      uuids.push({ uuid: optionUuid(r, o.pools, ctx), optional: true });
    }
    if (uuids.length)
      place(
        f,
        itemGrant(
          holder(f),
          f.level,
          uuids,
          String(f.record.name),
          `listed-options:${featureId(f)}`,
        ),
      );
  }

  // Domain and oath spells: always prepared, by class level.
  const blocks = Array.isArray(o.rec.additionalSpells)
    ? o.rec.additionalSpells
    : [];
  const setDocs: ExportedDocument[] = [];
  if (blocks.length > 1) {
    // A choice of lists ("Arid Land", "Polar Land"): a feature per list.
    const sets = readAdditionalSpellSets(o.rec);
    const levels = sets
      .flatMap((x) => [...x.spells, ...x.choices].map((sp) => sp.level))
      .filter((l) => l > 0);
    // Not before the owner's first feature (a subclass gained at 2).
    const start = Math.min(...all.map((x) => x.level), 20);
    const level = Math.max(levels.length ? Math.min(...levels) : start, start);
    const at = all.filter((x) => x.level === level);
    const f = on2024
      ? (at.find((x) => /\bspells$/i.test(String(x.record.name))) ??
        at.find((x) => /\bspells?\b/i.test(JSON.stringify(x.record.entries))))
      : undefined;
    const choiceName = f ? String(f.record.name) : `${o.ownerName} Spells`;
    const options = spellSetOptions(holder(f), sets, ctx, {
      name: `Choose ${choiceName}`,
      level,
      pack,
      restriction: { type: 'class', subtype: '' },
      inClass: true,
      option: (_set, name, i) => ({
        _id: stableId(`class-spells:${o.ownerId}:${i}`),
        // Untyped and with no level of its own, as dnd5e's 2024 lands.
        system: {
          source: source(ctx, rules),
          type: { value: '', subtype: '' },
          requirements: o.ownerName,
          prerequisites: { level: null, items: [], repeatable: false },
          identifier: slugify(name),
        },
        flags: flags('class-spells@1', { source: o.rec.source, name }),
      }),
    });
    notes.push(...options.notes);
    place(f, options.choice);
    setDocs.push(...options.documents);
  } else if (blocks.length) {
    const reading = readAdditionalSpells(o.rec);
    notes.push(...reading.notes);
    const firstLevel = Math.min(
      ...reading.spells.map((s) => s.level || 1),
      ...all.map((f) => f.level),
    );
    // The feature named "… Spells" by the first of them.
    const listFeature = on2024
      ? all.find(
          (x) =>
            x.level <= firstLevel && /\bspells$/i.test(String(x.record.name)),
        )
      : undefined;
    const byLevel = new Map<number, typeof reading.spells>();
    for (const s of reading.spells) {
      const level = s.level || firstLevel;
      byLevel.set(level, [...(byLevel.get(level) ?? []), { ...s, level }]);
    }
    for (const [level, spells] of byLevel) {
      // A feature of that level whose text names every one of them
      // ("You always have the Divine Smite spell prepared").
      const naming = on2024
        ? all.find((x) => {
            const text = JSON.stringify(x.record.entries ?? []).toLowerCase();
            return (
              x.level === level &&
              spells.every((s) => text.includes(`{@spell ${s.name}`))
            );
          })
        : undefined;
      const f = listFeature ?? naming;
      const g = featureSpellGrants(
        holder(f),
        { ...reading, spells, notes: [] },
        ctx,
        f ? String(f.record.name) : `${o.ownerName} Spells`,
        o.tables.some((t) => o.pools.spellbooks?.has(t.owner)),
      );
      notes.push(...g.notes);
      for (const a of g.advancement) place(f, a);
    }
    // Spells the player picks: on the feature named for them, else one of
    // their level that offers spells.
    if (reading.choices.length || reading.expanded) {
      const level = Math.min(
        ...reading.choices.map((c) => c.level || firstLevel),
      );
      const offers = (x: FeatureRef) =>
        /\b(?:spells?|cantrips?)\b/i.test(JSON.stringify(x.record.entries));
      // A filter part dnd5e can't hold ("subschool=hex") names the feature
      // that links those spells ("{@filter Hexes|spells|…subschool=hex}").
      const parts = reading.choices
        .flatMap((c) => c.filter?.other ?? [])
        .map(norm);
      const linksSpells = (x: FeatureRef) =>
        [
          ...JSON.stringify(x.record.entries ?? []).matchAll(
            /\{@filter [^}]*?\|spells\|([^}]*)\}/gi,
          ),
        ].some((m) => parts.some((p) => norm(m[1]).includes(p)));
      const f = on2024
        ? (reading.name &&
            all.find((x) => norm(x.record.name) === norm(reading.name))) ||
          (parts.length &&
            all.find((x) => x.level === level && linksSpells(x))) ||
          all.find((x) => x.level === level && offers(x))
        : undefined;
      const c = featureSpellChoices(holder(f), reading, ctx, {
        name: f ? String(f.record.name) : (reading.name ?? o.ownerName),
        inClass: true,
        replaceable: !!f && saysReplace(f),
        firstLevel,
      });
      notes.push(...c.notes);
      for (const a of c.advancement) place(f, a);
    }
  }

  const features: ExportedDocument[] = [];
  const fc = (extra: Partial<FeatureContext> = {}): FeatureContext => ({
    owner: o.ownerName,
    rules,
    ctx,
    tables: o.tables,
    ...extra,
  });
  // Features of one name ("Grand Tincture (7th level)", "Additional
  // Grand Tincture") share the first one's "cast it once without a slot".
  const baseName = (f: FeatureRef) =>
    norm(f.record.name)
      .replace(/\s*\([^)]*\)\s*$/, '')
      .replace(/^additional\s+/, '');
  const freeCast = new Set(
    all
      .filter((f) =>
        /\bonce without expending a spell slot\b/i.test(
          JSON.stringify(f.record.entries ?? []),
        ),
      )
      .map(baseName),
  );
  const dataChoosesSpells = /"choose"/.test(
    JSON.stringify(o.rec.additionalSpells ?? []),
  );
  const grants = new Map<number, AdvancementData>();
  const grantAll = (f: FeatureRef, uuids: string[], purpose: string) =>
    itemGrant(
      holder(f),
      f.level,
      uuids.map((uuid) => ({ uuid })),
      String(f.record.name),
      purpose,
    );
  for (const { level, features: listed } of o.levels) {
    const list = listed.filter((f) => !lists.has(f) && !left.has(f));
    const uuids = list.map((f) => {
      const link = links.get(f);
      if (link) return { uuid: link, optional: f.optional };
      // "Choose one of the following" optional features: a choice of
      // exactly those, unless a progression already offers them.
      const oo = f.optionalOptions;
      if (oo && !optionsChosenElsewhere(f, oo.refs, o.pools, progressions)) {
        const recs: Entity[] = [];
        for (const ref of oo.refs) {
          const r = optionalRecord(o.pools, ref);
          if (r) recs.push(r);
          else
            notes.push(
              `"${String(f.record.name)}": the optional feature "${ref.name}" isn't in the file or the files loaded with it, so its choice leaves it out`,
            );
        }
        const subtype =
          recs
            .flatMap(featureTypes)
            .map((t) => OPTIONAL_FEATURE_SUBTYPES[t])
            .find(Boolean) ?? '';
        const purpose = `optional-options:${featureId(f)}`;
        const uuids = recs.map((r) => optionUuid(r, o.pools, ctx));
        // As many as there are is no choice (only the file's are counted).
        if (oo.count >= oo.refs.length) {
          if (recs.length) place(f, grantAll(f, uuids, purpose));
        } else
          place(
            f,
            itemChoiceByLevel(holder(f), purpose, String(f.record.name), {
              counts: { [f.level]: oo.count },
              uuids,
              restriction: { type: 'class', subtype },
              // One in a book that isn't loaded can still be dropped in.
              fixed: recs.length === oo.refs.length,
              replaceable: saysReplace(f),
            }),
          );
      }
      if (f.options) {
        // "Choose one of the following": each option its own document.
        const pool = f.options.features.map((opt) => {
          const doc = featureDoc(
            opt,
            fc({
              name: on2024
                ? `${String(f.record.name)}: ${String(opt.record.name)}`
                : undefined,
            }),
          );
          features.push(doc);
          return compendiumUuid(pack, doc.data._id);
        });
        const purpose = `options:${featureId(f)}`;
        place(
          f,
          f.options.count >= pool.length
            ? grantAll(f, pool, purpose)
            : itemChoiceByLevel(holder(f), purpose, String(f.record.name), {
                counts: { [f.level]: f.options.count },
                uuids: pool,
                restriction: { type: 'class', subtype: '' },
                fixed: true,
              }),
        );
      }
      // "Choose one 6th-level spell from the X spell list", unless the
      // data already offers spell choices.
      const own = dataChoosesSpells
        ? []
        : textSpellChoices(
            featureId(f),
            JSON.stringify(f.record.entries ?? []),
            f.level,
            String(f.record.name),
            freeCast.has(baseName(f)),
          );
      const doc = featureDoc(
        f,
        fc({ advancement: [...(attach.get(f) ?? []), ...own] }),
      );
      features.push(doc);
      return { uuid: compendiumUuid(pack, doc.data._id), optional: f.optional };
    });
    if (uuids.length) grants.set(level, itemGrant(ownerId, level, uuids));
  }
  features.push(...setDocs);
  return { grants, own, features };
}

const TRAIT_NAMES: Record<ProficiencyKind, string> = {
  skills: 'Skill Proficiencies',
  weapons: 'Weapon Proficiencies',
  armor: 'Armor Training',
  tools: 'Tool Proficiencies',
  languages: 'Languages',
};

/**
 * A class's proficiency advancements: one per kind for a new character
 * (`primary`) and one for a multiclass (`secondary`). When both grant the
 * same, one advancement with no restriction covers both, as the official
 * compendia write it.
 */
function traits(
  ownerId: string,
  primary: ProficiencyReading,
  multiclass: ProficiencyReading | null,
  rules: Rules,
  notes: string[],
): AdvancementData[] {
  const out: AdvancementData[] = [];
  const same = (a: TraitConfig, b: TraitConfig) =>
    JSON.stringify(a) === JSON.stringify(b);
  const has = (c: TraitConfig) => c.grants.length || c.choices.length;
  for (const kind of [
    'skills',
    'weapons',
    'armor',
    'tools',
    'languages',
  ] as ProficiencyKind[]) {
    const name =
      kind === 'armor' && rules === '2014'
        ? 'Armor Proficiencies'
        : TRAIT_NAMES[kind];
    const p = traitConfig(kind, primary[kind], notes);
    const m = multiclass ? traitConfig(kind, multiclass[kind], notes) : null;
    if (m && has(p) && same(p, m)) {
      out.push(trait(ownerId, `both:${kind}`, 1, name, p));
      continue;
    }
    if (has(p))
      out.push(trait(ownerId, `primary:${kind}`, 1, name, p, 'primary'));
    if (m && has(m))
      out.push(trait(ownerId, `secondary:${kind}`, 1, name, m, 'secondary'));
  }
  return out;
}

/** Core traits, the way a class's opening table prints them. */
function coreTraits(r: ClassReading): string {
  const rows: string[] = [];
  const abilities = r.primaryAbility.value.map((a) => a.toUpperCase());
  if (abilities.length)
    rows.push(
      `<strong>Primary Ability.</strong> ${abilities.join(r.primaryAbility.all ? ' and ' : ' or ')}`,
    );
  if (r.hitDie)
    rows.push(
      `<strong>Hit Point Die.</strong> d${r.hitDie} per ${r.name} level`,
    );
  if (r.saves.length)
    rows.push(
      `<strong>Saving Throw Proficiencies.</strong> ${r.saves.map((a) => a.toUpperCase()).join(', ')}`,
    );
  return rows.map((x) => `<p>${x}</p>`).join('');
}

/** A class's starting equipment, and the gold offered instead. */
function classEquipment(
  rec: Entity,
  id: string,
  ctx: FoundryExportContext,
  notes: string[],
) {
  const se = (rec.startingEquipment ?? {}) as Record<string, unknown>;
  // A 2014 class may print its equipment only ("(a) a … or (b) …").
  const printed = !Array.isArray(se.defaultData) && Array.isArray(se.default);
  if (printed)
    notes.push('starting equipment: read from its printed lines (`default`)');
  return startingEquipment(
    id,
    readStartingEquipment(
      printed ? readDefaultEquipment(se.default) : se.defaultData,
      notes,
    ),
    ctx,
    notes,
    readGoldAlternative(se.goldAlternative),
  );
}

function classDocs(
  rec: Entity,
  merged: { classFeature: Entity[] },
  subclasses: Entity[],
  ctx: FoundryExportContext,
  pools: ChoicePools,
): ExportedDocument[] {
  // The record's own edition, else the file's (`rules.ts`).
  const rules = recordRules(rec, ctx.rules);
  const r = readClass(
    rec,
    merged.classFeature,
    subclasses,
    rules,
    pools.official?.classFeature,
  );
  const id = classId(r);
  const pack = ctx.packs?.[CLASS_PACK_KEY];
  const notes = [...r.notes];
  if (!pack)
    notes.push(
      'feature links point at no compendium (export through the app to link them)',
    );

  // A spell system dnd5e lacks (no slots: rituals, cantrips only, spell
  // points): the ability and table scales are set, the rest is the
  // creator's to code.
  if (r.spellcasting.progression === 'none' && r.spellcasting.ability)
    notes.push(
      `spellcasting: dnd5e has no spell progression for how this class casts (a spellcasting ability, no slot progression). The class has its ability${r.scales.length ? ' and its table columns as scales' : ''} but no spell slots; its rules for casting stay in its text, for the creator to code (a module or world script)`,
    );
  const levels = r.steps.flatMap((s) =>
    s.type === 'features' ? [{ level: s.level, features: s.features }] : [],
  );
  const { grants, own, features } = ownerFeatures({
    ownerId: id,
    ownerName: r.name,
    rec,
    levels,
    choices: r.choices,
    tables: [{ owner: r.identifier, scales: r.scales }],
    rules,
    ctx,
    pools,
    progressions: r.choices,
    notes,
  });
  const adv: AdvancementData[] = [];
  if (r.hitDie) adv.push(hitPoints(id));
  adv.push(...r.scales.map((s) => scaleValue(id, s)));
  if (r.saves.length)
    adv.push(
      trait(
        id,
        'primary:saves',
        1,
        'Saving Throw Proficiencies',
        {
          grants: r.saves.map((a) => `saves:${a}`),
          choices: [],
        },
        'primary',
      ),
    );
  adv.push(...traits(id, r.proficiencies, r.multiclass, rules, notes));
  for (const step of r.steps) {
    if (step.type === 'asi')
      adv.push(abilityScoreImprovement(id, step.level, step.name));
    else if (step.type === 'subclass')
      adv.push(subclassAdvancement(id, step.level));
    else {
      const g = grants.get(step.level);
      if (g) adv.push(g);
    }
  }
  adv.push(...own);
  const data = {
    _id: id,
    name: r.name,
    type: 'class',
    system: {
      description: { value: coreTraits(r), chat: '' },
      source: source(ctx, rules, r.page),
      identifier: r.identifier,
      levels: 1,
      hd: {
        denomination: r.hitDie ? `d${r.hitDie}` : '',
        spent: 0,
        additional: '',
      },
      primaryAbility: r.primaryAbility.value.length
        ? r.primaryAbility
        : multiclassAbilities(rec),
      spellcasting: {
        progression: progressionOf(r.spellcasting, rules),
        ability: r.spellcasting.ability,
        preparation: { formula: preparation(r.spellcasting, r.identifier) },
      },
      properties: [],
      ...classEquipment(rec, id, ctx, notes),
      advancement: advancementMap(adv),
    },
    effects: r.slots ? [ownSlots(id, r.identifier, r.slots)] : [],
    flags: flags('class@1', r),
  };
  return [
    { name: r.name, data, notes, origin: { prop: 'class', record: rec } },
    ...features,
  ];
}

function subclassDocs(
  rec: Entity,
  merged: { subclassFeature: Entity[] },
  ctx: FoundryExportContext,
  pools: ChoicePools,
  classTables: Map<string, ScaleReading[]>,
  classChoices: Map<string, ChoiceReading[]> = new Map(),
  classCasting: Map<string, Spellcasting> = new Map(),
): ExportedDocument[] {
  const r: SubclassReading = readSubclass(
    rec,
    merged.subclassFeature,
    pools.official?.subclassFeature,
  );
  const rules = recordRules(rec, ctx.rules);
  const id = subclassId(r);
  const pack = ctx.packs?.[CLASS_PACK_KEY];
  const notes = [...r.notes];
  const casting = subclassSpellcasting(
    r.spellcasting,
    classCasting.get(`${r.classIdentifier}|${norm(r.classSource)}`),
    rules,
  );
  if (casting !== r.spellcasting)
    notes.push(
      `spellcasting: the subclass repeats its class's (${r.spellcasting.progression}), so it's left to the class`,
    );
  const { grants, own, features } = ownerFeatures({
    ownerId: id,
    ownerName: r.name,
    rec,
    levels: r.levels,
    choices: r.choices,
    tables: [
      { owner: r.identifier, scales: r.scales },
      {
        owner: r.classIdentifier,
        scales:
          classTables.get(`${r.classIdentifier}|${norm(r.classSource)}`) ?? [],
      },
    ],
    rules,
    ctx,
    pools,
    progressions: [
      ...r.choices,
      ...(classChoices.get(`${r.classIdentifier}|${norm(r.classSource)}`) ??
        []),
    ],
    notes,
  });
  const adv: AdvancementData[] = [
    ...r.scales.map((s) => scaleValue(id, s)),
    ...grants.values(),
    ...own,
  ];
  const data = {
    _id: id,
    name: r.name,
    type: 'subclass',
    system: {
      description: {
        value: renderEntry(
          describable(r.officialIntro && !ctx.copyOfficial ? [] : r.intro),
          'foundry',
        ),
        chat: '',
      },
      source: source(ctx, rules, r.page),
      identifier: r.identifier,
      classIdentifier: r.classIdentifier,
      spellcasting: {
        progression: progressionOf(casting, rules),
        ability: casting.ability,
        preparation: {
          formula: preparation(casting, r.identifier, r.classIdentifier),
        },
      },
      advancement: advancementMap(adv),
    },
    effects: [],
    flags: flags('subclass@1', r),
  };
  return [
    { name: r.name, data, notes, origin: { prop: 'subclass', record: rec } },
    ...features,
  ];
}

/** The brew keys this writer's compendium holds. */
export const CLASS_KEYS = [
  'class',
  'subclass',
  'classFeature',
  'subclassFeature',
];

/**
 * Every class and subclass in a file, with the features they grant, as one
 * compendium's documents: classes, then subclasses, then features. A feature
 * two of them grant is written once.
 */
export function classesToFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: { dependencies?: unknown[]; siteFiles?: unknown[] } = {},
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  const failed: FoundryExport['failed'] = [];
  // A `_copy` finds its base in the file, then the files with classes among
  // its dependencies and the site files, as resolveFile's classes do.
  const dependencies = [
    ...(files.dependencies ?? []),
    ...(files.siteFiles ?? []),
  ].filter((f) =>
    CLASS_KEYS.some((k) => Array.isArray((f as Record<string, unknown>)?.[k])),
  );
  const { merged } = resolveBrewClasses(brew as never, {
    dependencies: dependencies as never,
  });
  // A feature whose text couldn't be copied is written without it.
  for (const prop of ['classFeature', 'subclassFeature'] as const)
    for (const f of merged[prop] as Entity[])
      if (f._copy)
        failed.push({
          key: prop,
          name: String(f.name ?? '?'),
          error: copyProblem(f),
        });
  const owners: ExportedDocument[] = [];
  const features = new Map<string, ExportedDocument>();
  const each = (
    key: 'class' | 'subclass',
    list: Entity[],
    write: (rec: Entity) => ExportedDocument[],
  ) => {
    for (const rec of list) {
      const name = String(rec.name ?? '?');
      try {
        if (rec._copy) throw new Error(copyProblem(rec));
        const [owner, ...granted] = write(rec);
        owners.push(owner);
        for (const f of granted)
          if (!features.has(f.data._id)) features.set(f.data._id, f);
      } catch (err) {
        failed.push({
          key,
          name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };
  // What the file offers its choices: its own optional features and feats.
  const classes = merged.class as Entity[];
  const subclasses = merged.subclass as Entity[];
  const chooses =
    [...classes, ...subclasses].some(
      (r) => r.optionalfeatureProgression || r.featProgression,
    ) ||
    JSON.stringify([
      merged.classFeature ?? [],
      merged.subclassFeature ?? [],
    ]).includes('"refOptionalfeature"') ||
    // A table column counting optional features ("Recipes Known").
    JSON.stringify(
      [...classes, ...subclasses].map((r) => [
        r.classTableGroups,
        r.subclassTableGroups,
      ]),
    ).includes('|optionalfeatures|');
  const lib = chooses
    ? resolveFile(brew, files as Parameters<typeof resolveFile>[1])
    : undefined;
  // Optional features a feature's options name from a file this one builds
  // on, or the site's, are copied into this compendium so the choice can
  // offer them.
  const others = [...(files.dependencies ?? []), ...(files.siteFiles ?? [])];
  let findOther: ReturnType<typeof filesFinder> | undefined;
  const borrowed = new Map<Entity, ExportedDocument>();
  const byKey = new Map<string, Entity>();
  const pools: ChoicePools = {
    optionalfeature: (lib?.records('optionalfeature') ?? []) as Entity[],
    feat: (lib?.records('feat') ?? []) as Entity[],
    borrowed,
    used: new Set(),
    spellbooks: new Set([
      'wizard',
      ...classes
        .filter((c) => c.spellsKnownProgressionFixed)
        .map((c) => slugify(String(c.name))),
    ]),
    borrow: (ref) => {
      if (!others.length) return undefined;
      // A ref without a source is the site's default for the tag.
      const source = ref.source || 'PHB';
      const k = `${norm(ref.name)}|${norm(source)}`;
      if (byKey.has(k)) return byKey.get(k);
      findOther ??= filesFinder('optionalfeature', others as object[]);
      const hit = findOther(ref.name, source, 'optionalfeature');
      if (!hit || hit._copy) return undefined;
      const { __prop: _, ...rec } = hit as Entity;
      const src = String(rec.source ?? '');
      const doc = optionalFeatureToFoundry(rec, {
        ...recordContext(ctx, rec),
        source: { json: src, abbreviation: src, full: src },
      });
      doc.notes.push(
        `copied from ${src}, a file this one builds on (or the site's), so a choice here can offer it`,
      );
      doc.origin ??= { prop: 'optionalfeature', record: rec };
      byKey.set(k, rec);
      borrowed.set(rec, doc);
      return rec;
    },
  };
  if (featuresNotInFile(brew).length)
    pools.official = officialRecords(
      (files.siteFiles ?? [])
        .filter((f) =>
          CLASS_KEYS.some((k) =>
            Array.isArray((f as Record<string, unknown>)?.[k]),
          ),
        )
        .map((f) => ({ ...resolveBrewClasses(f as never).merged })),
    );
  // A subclass's features may count on its class's table.
  const classReadings = classes.map(
    (c) =>
      [
        `${slugify(String(c.name))}|${norm(c.source)}`,
        readClass(c, []),
      ] as const,
  );
  const classTables = new Map(classReadings.map(([k, r]) => [k, r.scales]));
  const classChoices = new Map(classReadings.map(([k, r]) => [k, r.choices]));
  // A subclass's spellcasting is compared with its class's: the file's, or
  // one in the files loaded with it (a subclass of a site class).
  const classCasting = new Map<string, Spellcasting>(
    classReadings.map(([k, r]) => [k, r.spellcasting] as const),
  );
  for (const f of dependencies)
    for (const c of ((f as Record<string, unknown>).class as Entity[]) ?? []) {
      const k = `${slugify(String(c.name))}|${norm(c.source)}`;
      if (!classCasting.has(k) && !c._copy)
        classCasting.set(k, readClass(c, []).spellcasting);
    }
  each('class', classes, (rec) =>
    classDocs(rec, merged as never, subclasses, ctx, pools),
  );
  each('subclass', subclasses, (rec) =>
    subclassDocs(
      rec,
      merged as never,
      ctx,
      pools,
      classTables,
      classChoices,
      classCasting,
    ),
  );
  const copies = [...borrowed]
    .filter(([r]) => pools.used?.has(r))
    .map(([, d]) => d);
  return { documents: [...owners, ...features.values(), ...copies], failed };
}
