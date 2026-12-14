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
 * NOT YET
 *   Choices from other content (optional features, feats by category,
 *   expanded spells) and features' own activities and uses. The readers note
 *   them, and the notes go in the export report.
 *
 * REUSE NOTES
 *   - Pure. Links need `ctx.packs.class`, the compendium's collection id,
 *     which the caller knows once it has opened the compendium.
 */
import { resolveBrewClasses } from '../../class/resolve.ts';
import type { Entity } from '../entity.ts';
import {
  readClass,
  readSubclass,
  slugify,
  type ClassReading,
  type FeatureRef,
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
  itemGrant,
  scaleValue,
  subclass as subclassAdvancement,
  trait,
  type AdvancementData,
} from './advancement.ts';
import { renderEntry } from '../../api/index.ts';
import { compendiumUuid, stableId } from './ids.ts';
import {
  readGoldAlternative,
  readStartingEquipment,
} from '../read/equipment.ts';
import { startingEquipment } from './equipment.ts';
import { FLAG_SCOPE } from './spell.ts';
import { traitConfig, type TraitConfig } from './traits.ts';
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

const rulesOf = (
  edition: string | undefined,
  ctx: FoundryExportContext,
): Rules =>
  edition === 'one' ? '2024' : edition === 'classic' ? '2014' : ctx.rules;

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

/** dnd5e's preparation formula from a reading: a scale or the site's own formula. */
function preparation(sc: Spellcasting, identifier: string): string {
  const p = sc.prepared;
  if (!p) return '';
  if ('scale' in p) return `@scale.${identifier}.${p.scale}`;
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

function featureDoc(
  f: FeatureRef,
  owner: string,
  rules: Rules,
  ctx: FoundryExportContext,
): ExportedDocument {
  const r = f.record;
  const name = String(r.name ?? '?');
  const data = {
    _id: featureId(f),
    name,
    type: 'feat',
    system: {
      description: {
        value: renderEntry(describable(r.entries ?? []), 'foundry'),
        chat: '',
      },
      source: source(
        ctx,
        rules,
        typeof r.page === 'number' ? r.page : undefined,
      ),
      type: { value: 'class', subtype: '' },
      requirements: owner,
      prerequisites: { level: f.level, items: [], repeatable: false },
      identifier: slugify(name),
      properties: [],
      uses: { max: '', spent: 0, recovery: [] },
      activities: {},
      advancement: {},
    },
    effects: [],
    flags: flags(`${f.kind}@1`, r),
  };
  return { name, data, notes: [] };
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
  return startingEquipment(
    id,
    readStartingEquipment(se.defaultData, notes),
    ctx,
    notes,
    readGoldAlternative(se.goldAlternative),
  );
}

function classDocs(
  rec: Entity,
  merged: { classFeature: Entity[] },
  ctx: FoundryExportContext,
): ExportedDocument[] {
  const r = readClass(rec, merged.classFeature);
  const rules = rulesOf(r.edition, ctx);
  const id = classId(r);
  const pack = ctx.packs?.[CLASS_PACK_KEY];
  const notes = [...r.notes];
  if (!pack)
    notes.push(
      'feature links point at no compendium (export through the app to link them)',
    );

  const features: ExportedDocument[] = [];
  const grantList = (list: FeatureRef[], owner: string) =>
    list.map((f) => {
      const doc = featureDoc(f, owner, rules, ctx);
      features.push(doc);
      return { uuid: compendiumUuid(pack, doc.data._id), optional: f.optional };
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
      adv.push(itemGrant(id, step.level, grantList(step.features, r.name)));
    }
  }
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
      primaryAbility: r.primaryAbility,
      spellcasting: {
        progression: progressionOf(r.spellcasting, rules),
        ability: r.spellcasting.ability,
        preparation: { formula: preparation(r.spellcasting, r.identifier) },
      },
      properties: [],
      ...classEquipment(rec, id, ctx, notes),
      advancement: advancementMap(adv),
    },
    effects: [],
    flags: flags('class@1', r),
  };
  return [{ name: r.name, data, notes }, ...features];
}

function subclassDocs(
  rec: Entity,
  merged: { subclassFeature: Entity[] },
  ctx: FoundryExportContext,
): ExportedDocument[] {
  const r: SubclassReading = readSubclass(rec, merged.subclassFeature);
  const rules = rulesOf(
    typeof rec.edition === 'string' ? rec.edition : undefined,
    ctx,
  );
  const id = subclassId(r);
  const pack = ctx.packs?.[CLASS_PACK_KEY];
  const notes = [...r.notes];
  const features: ExportedDocument[] = [];
  const grantList = (list: FeatureRef[], owner: string) =>
    list.map((f) => {
      const doc = featureDoc(f, owner, rules, ctx);
      features.push(doc);
      return { uuid: compendiumUuid(pack, doc.data._id), optional: f.optional };
    });
  const adv: AdvancementData[] = r.scales.map((s) => scaleValue(id, s));
  for (const { level, features: list } of r.levels) {
    adv.push(itemGrant(id, level, grantList(list, r.name)));
  }
  const data = {
    _id: id,
    name: r.name,
    type: 'subclass',
    system: {
      description: {
        value: renderEntry(describable(r.intro), 'foundry'),
        chat: '',
      },
      source: source(ctx, rules, r.page),
      identifier: r.identifier,
      classIdentifier: r.classIdentifier,
      spellcasting: {
        progression: progressionOf(r.spellcasting, rules),
        ability: r.spellcasting.ability,
        preparation: {
          formula: preparation(r.spellcasting, r.classIdentifier),
        },
      },
      advancement: advancementMap(adv),
    },
    effects: [],
    flags: flags('subclass@1', r),
  };
  return [{ name: r.name, data, notes }, ...features];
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
        if (rec._copy)
          throw new Error(
            `copies ${String((rec._copy as Entity).name)}, which isn't in this file or the files loaded with it`,
          );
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
  each('class', merged.class as Entity[], (rec) =>
    classDocs(rec, merged as never, ctx),
  );
  each('subclass', merged.subclass as Entity[], (rec) =>
    subclassDocs(rec, merged as never, ctx),
  );
  return { documents: [...owners, ...features.values()], failed };
}
