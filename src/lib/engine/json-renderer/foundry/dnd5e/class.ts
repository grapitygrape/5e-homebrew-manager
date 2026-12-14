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
 *   of the following" features are an ItemChoice of exactly those. Under the
 *   2024 rules a choice its feature says can be replaced can be swapped at
 *   every later level, and an option is named "<feature>: <option>".
 *
 * SPELLS
 *   A class's or subclass's `additionalSpells` (domain and oath spells) are
 *   ItemGrants by class level, always prepared, linked to the world's
 *   compendia (`featureSpellGrants`). Under the 2024 rules they sit on the
 *   feature named "… Spells", else on a feature of their level whose text
 *   names them ("You always have the Divine Smite spell prepared"), else on
 *   the class or subclass; under the 2014 rules on the class or subclass. A
 *   choice of spell lists or of spells, and expanded lists, are noted.
 *
 * WHAT FEATURES DO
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
  readClass,
  readSubclass,
  featureTraits,
  SAVE_PROFICIENCY,
  slugify,
  tableUses,
  type ChoiceReading,
  type ClassReading,
  type FeatureRef,
  type ScaleReading,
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
import {
  readFeatureText,
  type FeatureTextReading,
} from '../read/feature-text.ts';
import { readAdditionalSpells } from '../read/additional-spells.ts';
import { featureData } from './feature-activities.ts';
import { featureSpellGrants } from './feature-spells.ts';
import {
  OPTIONAL_FEATURE_SUBTYPES,
  optionalFeatureId,
} from './optionalfeature.ts';
import { FEAT_SUBTYPES, featId } from './feat.ts';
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

/** The proficiencies a feature's text grants, as Trait advancements. */
function featureTraitAdvancement(
  id: string,
  name: string,
  f: FeatureRef,
  fc: FeatureContext,
): AdvancementData[] {
  const out: AdvancementData[] = [];
  const withMode = (a: AdvancementData, mode: string): AdvancementData => ({
    ...a,
    configuration: { ...(a.configuration as object), mode },
  });
  const scales = fc.tables.flatMap((t) => t.scales);
  for (const t of featureTraits(f.record.entries, f.level, scales))
    if (t.kind === 'saves') {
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

function featureDoc(f: FeatureRef, fc: FeatureContext): ExportedDocument {
  const r = f.record;
  const name = fc.name ?? String(r.name ?? '?');
  const id = featureId(f);
  const does = featureDoes(id, name, f, fc);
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
        fc.ctx,
        fc.rules,
        typeof r.page === 'number' ? r.page : undefined,
      ),
      type: { value: 'class', subtype: '' },
      requirements: fc.owner,
      prerequisites: { level: f.level, items: [], repeatable: false },
      identifier: slugify(String(r.name ?? name)),
      properties: [],
      uses: does.uses,
      activities: does.activities,
      advancement: advancementMap([
        ...featureTraitAdvancement(id, name, f, fc),
        ...(fc.advancement ?? []),
      ]),
    },
    effects: does.effects,
    flags: flags(`${f.kind}@1`, r),
  };
  return { name, data, notes: [] };
}

/** The file's own optional features and feats, which a choice offers. */
interface ChoicePools {
  optionalfeature: Entity[];
  feat: Entity[];
}

const singular = (s: string) => norm(s).replace(/s$/, '');
const norm = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase();

/** The feature a choice belongs on: the one named for it at its first
 * level (or before), else one whose name holds it. */
function choiceFeature(
  all: FeatureRef[],
  name: string,
  level: number,
): FeatureRef | undefined {
  const want = singular(name);
  const by = all.filter((f) => f.level <= level);
  return (
    by.find((f) => singular(String(f.record.name)) === want) ??
    by.find((f) => singular(String(f.record.name)).includes(want))
  );
}

/** One choice from other content as an ItemChoice. */
function choiceAdvancement(
  ownerId: string,
  c: ChoiceReading,
  replaceable: boolean,
  pools: ChoicePools,
  ctx: FoundryExportContext,
  notes: string[],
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
      ).map(String);
      return c.types.some((t) => has.includes(t));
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
  if (!subtype && !uuids.length)
    notes.push(
      `"${c.name}": dnd5e has no subtype for ${c.types.join(', ')} and the file has none to offer, so the player drops them in`,
    );
  return itemChoiceByLevel(ownerId, `${c.kind}:${slugify(c.name)}`, c.name, {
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
  notes: string[];
}): {
  /** Level → the ItemGrant of that level's features. */
  grants: Map<number, AdvancementData>;
  /** Choices and spells that sit on the class or subclass itself. */
  own: AdvancementData[];
  features: ExportedDocument[];
} {
  const { ownerId, rules, ctx, notes } = o;
  const pack = ctx.packs?.[CLASS_PACK_KEY];
  const on2024 = rules === '2024';
  const all = o.levels.flatMap((l) => l.features);
  const attach = new Map<FeatureRef, AdvancementData[]>();
  const own: AdvancementData[] = [];
  const place = (f: FeatureRef | undefined, a: AdvancementData) => {
    if (f && on2024) attach.set(f, [...(attach.get(f) ?? []), a]);
    else own.push(a);
  };
  const holder = (f: FeatureRef | undefined) =>
    f && on2024 ? featureId(f) : ownerId;

  for (const c of o.choices) {
    const first = Math.min(...Object.keys(c.counts).map(Number));
    const f = choiceFeature(all, c.name, first);
    const replaceable =
      on2024 && !!f && /\breplace\b/i.test(JSON.stringify(f.record.entries));
    place(f, choiceAdvancement(holder(f), c, replaceable, o.pools, ctx, notes));
  }

  // Domain and oath spells: always prepared, by class level.
  const blocks = Array.isArray(o.rec.additionalSpells)
    ? o.rec.additionalSpells
    : [];
  if (blocks.length > 1)
    notes.push(
      `additionalSpells: a choice of ${blocks.length} spell lists isn't carried over`,
    );
  else if (blocks.length) {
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
      );
      notes.push(...g.notes);
      for (const a of g.advancement) place(f, a);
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
  const grants = new Map<number, AdvancementData>();
  for (const { level, features: list } of o.levels) {
    const uuids = list.map((f) => {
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
        place(
          f,
          itemChoiceByLevel(
            holder(f),
            `options:${featureId(f)}`,
            String(f.record.name),
            {
              counts: { [f.level]: f.options.count },
              uuids: pool,
              restriction: { type: 'class', subtype: '' },
              fixed: true,
            },
          ),
        );
      }
      const doc = featureDoc(f, fc({ advancement: attach.get(f) }));
      features.push(doc);
      return { uuid: compendiumUuid(pack, doc.data._id), optional: f.optional };
    });
    grants.set(level, itemGrant(ownerId, level, uuids));
  }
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
  pools: ChoicePools,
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
  pools: ChoicePools,
  classTables: Map<string, ScaleReading[]>,
): ExportedDocument[] {
  const r: SubclassReading = readSubclass(rec, merged.subclassFeature);
  const rules = rulesOf(
    typeof rec.edition === 'string' ? rec.edition : undefined,
    ctx,
  );
  const id = subclassId(r);
  const pack = ctx.packs?.[CLASS_PACK_KEY];
  const notes = [...r.notes];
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
  // What the file offers its choices: its own optional features and feats.
  const classes = merged.class as Entity[];
  const subclasses = merged.subclass as Entity[];
  const chooses = [...classes, ...subclasses].some(
    (r) => r.optionalfeatureProgression || r.featProgression,
  );
  const lib = chooses
    ? resolveFile(brew, files as Parameters<typeof resolveFile>[1])
    : undefined;
  const pools: ChoicePools = {
    optionalfeature: (lib?.records('optionalfeature') ?? []) as Entity[],
    feat: (lib?.records('feat') ?? []) as Entity[],
  };
  // A subclass's features may count on its class's table.
  const classTables = new Map(
    classes.map((c) => [
      `${slugify(String(c.name))}|${norm(c.source)}`,
      readClass(c, []).scales,
    ]),
  );
  each('class', classes, (rec) => classDocs(rec, merged as never, ctx, pools));
  each('subclass', subclasses, (rec) =>
    subclassDocs(rec, merged as never, ctx, pools, classTables),
  );
  return { documents: [...owners, ...features.values()], failed };
}
