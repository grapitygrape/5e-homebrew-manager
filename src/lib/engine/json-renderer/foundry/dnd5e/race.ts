// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/race.ts — a species (race) as a dnd5e race item and
 * its traits as feats.
 *
 * INTENT
 *   The way dnd5e's 2024 compendium writes a species: the race item holds
 *   its size (a Size advancement), speeds, senses and creature type, its
 *   ability scores and proficiencies as advancement, and an ItemGrant of
 *   its traits, each a feat of type "race" in the same compendium
 *   ("Stonecunning", requirements "Dwarf").
 *
 * SUBRACES
 *   Each subrace is a species with its race merged in, named as dnd5e
 *   names them ("Hill Dwarf", where the site has "Dwarf (Hill)");
 *   the race itself, the site's overview of its subraces, isn't written.
 *   A trait only the subrace has requires the subrace by its name; one
 *   several species share ("Fey Ancestry") requires any of them.
 *
 * LINKS
 *   A trait shared by a race and its subraces is one document. The traits
 *   link by UUID into the export's species compendium
 *   (`ctx.packs.race`); without it they point at `world.unlinked` and the
 *   race says so.
 *
 * LINEAGES
 *   A species' versions (the site's "Elf; Drow Lineage") are lineage feats
 *   (type "race", subtype "lineage") in the same compendium, each holding
 *   what its version changes (its trait text, a longer darkvision, a faster
 *   walk, its spells), offered by an ItemChoice on the trait the versions
 *   change ("Elven Lineage"), as dnd5e's 2024 compendium has them. A trait
 *   the versions change only in its damage type ("Breath Weapon" dealing
 *   acid) stays the species'; each lineage changes it with a ModifyItem
 *   and an enchantment of its own, as dnd5e's dragon ancestors do. A trait
 *   they rewrite otherwise is granted only through the lineages: each
 *   carries its own version, or grants the species' unchanged one
 *   (2026-12-15).
 *
 * OPTIONS
 *   A trait of a species without versions that offers a choice in so many
 *   words ("Choose one of the following", or "(Choose Two)" in its name)
 *   among named entries: an option feat per entry (type "race", subtype
 *   "lineage") and an ItemChoice of that many on the trait, as dnd5e's
 *   Goliath has its Giant Ancestry; uses the trait's own text gives ("you
 *   can use the chosen benefit …") go on each option that states none.
 *   Looser wording is the intake's (2026-12-15).
 *
 * WHAT TRAITS DO
 *   A trait's uses, activity and lasting effect come from its text
 *   (`feature-activities.ts`). A 2024 species' proficiencies and
 *   resistances sit on the trait that gives them, a 2014 one's on the
 *   species; resistances the 2024 species' fields give and no trait's
 *   text is read as granting go on the trait that speaks of them, else on
 *   the species. A trait whose first sentence names the level it starts
 *   at ("When you reach character level 5") is granted at that level, as
 *   dnd5e's Draconic Flight. Every named trait is its own feat, except, under the 2014
 *   rules, one whose every sentence grants a proficiency or language the
 *   species' fields already give ("You have proficiency in the Perception
 *   skill."): dnd5e's 2014 compendium folds those into the species' Trait.
 *
 * SPELLS
 *   A species' own spells are ItemGrants by character level, always
 *   prepared, and the spells the player picks ItemChoices of spells
 *   (`feature-spells.ts`): a 2014 species' on the species, under the name
 *   of the trait that names them (as `dnd5e.races` has them); a 2024
 *   species' on that trait (as dnd5e's 2024 species without lineages have
 *   them: the trait that grants a cantrip holds its ItemGrant); a
 *   lineage's on the lineage. A choice of several sets is a feat per set (type "race") and
 *   an ItemChoice of one, on the same holder. With versions, the base's
 *   `additionalSpells` are its versions' in the site's data, so each
 *   lineage carries its own.
 *
 * FEATS
 *   `feats` it grants are an ItemGrant, a feat to pick an ItemChoice
 *   (`featChoices`): a 2024 species' on the trait that says "feat" (as
 *   dnd5e's Human has Versatile), else on the species.
 *
 * REUSE NOTES
 *   - Pure. Records come through `resolveFile` (subraces merged in, as the
 *     site lists them); descriptions through the renderer.
 */
import { renderEntry, resolveFile } from '../../api/index.ts';
import { copyProblem } from '../../core/copy.ts';
import type { Entity } from '../entity.ts';
import type { ProficiencyKind } from '../read/proficiency.ts';
import {
  mergeChanges,
  readFeatureText,
  withoutCastingUses,
  type FeatureChange,
  type FeatureTextReading,
} from '../read/feature-text.ts';
import {
  readAdditionalSpells,
  readAdditionalSpellSets,
  type AdditionalSpellsReading,
} from '../read/additional-spells.ts';
import {
  featureSpellChoices,
  featureSpellGrants,
  spellSetOptions,
} from './feature-spells.ts';
import { sentences, strings, untag } from '../read/text.ts';
import { filesFinder } from '../../core/page-records.ts';
import { readRace, type RaceReading, type RaceTrait } from '../read/race.ts';
import { featureData } from './feature-activities.ts';
import { featChoices, featUuid } from './background.ts';
import {
  abilityImprovement,
  advancementMap,
  advId,
  itemChoice,
  itemGrant,
  modifyItem,
  trait,
  type AdvancementData,
} from './advancement.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import { gearEffects } from './own-gear.ts';
import { FLAG_SCOPE } from './spell.ts';
import { recordContext } from './rules.ts';
import { languageGrants, traitConfig, type TraitConfig } from './traits.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

/** The brew key the species compendium is keyed by in `ctx.packs`. */
export const RACE_PACK_KEY = 'race';

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const raceId = (r: { source: string; name: string }) =>
  stableId(`race:${r.source}:${r.name}`);

/** A lineage's id, from its species' source and the version's name. */
export const lineageId = (source: string, versionName: string): string =>
  stableId(`race-lineage:${source}:${versionName}`);

/** The name a resolved race record is written under: a subrace by dnd5e's
 * name for it ("Hill Dwarf", where the site has "Dwarf (Hill)"). */
export const speciesName = (race: Entity): string =>
  typeof race._subraceName === 'string' && race._baseName
    ? `${race._subraceName} ${String(race._baseName)}`
    : String(race.name ?? '');

const source = (r: RaceReading, ctx: FoundryExportContext) => ({
  book: ctx.source.abbreviation || ctx.source.json,
  page: r.page != null ? String(r.page) : '',
  custom: '',
  rules: ctx.rules,
  revision: 1,
  license: '',
});

const flags = (r: { source: string; name: string }, exporter: string) => ({
  [FLAG_SCOPE]: { source: r.source, name: r.name, exporter },
});

/** A species' skill, tool, armor and weapon proficiencies as one Trait configuration. */
function proficiencyConfig(r: RaceReading, notes: string[]): TraitConfig {
  const kinds: ProficiencyKind[] = ['skills', 'tools', 'armor', 'weapons'];
  const merged: TraitConfig = { grants: [], choices: [] };
  for (const k of kinds) {
    const c = traitConfig(k, r.proficiencies[k], notes);
    merged.grants.push(...c.grants);
    merged.choices.push(...c.choices);
  }
  return merged;
}

const has = (c: TraitConfig) => c.grants.length > 0 || c.choices.length > 0;

/** A trait whose every sentence grants a proficiency or a language ("You
 * have proficiency in the Perception skill.") that the species' own fields
 * give: what kinds it states, or null when it says anything else. */
function proficiencyOnly(t: RaceTrait): Set<'prof' | 'lang'> | null {
  const kinds = new Set<'prof' | 'lang'>();
  const all = sentences(untag(strings(t.entries).join(' ')));
  for (const s of all)
    if (/^you (?:have|gain) proficiency (?:in|with) [^.]*\.?$/i.test(s))
      kinds.add('prof');
    else if (/^you can speak, read, and write [^.]*\.?$/i.test(s))
      kinds.add('lang');
    else return null;
  return all.length ? kinds : null;
}

/** A trait's identity: the same name and text is one document. */
const traitKey = (t: RaceTrait) => `${t.name}|${JSON.stringify(t.entries)}`;

/** The same trait (a base race's, in each of its subraces) is one document. */
const traitId = (source: string, t: RaceTrait) =>
  stableId(`race-trait:${source}:${t.name}:${JSON.stringify(t.entries)}`);

/** "Dragonborn (Silver)", "Elf; Drow Lineage" → the species' own name. */
const baseName = (name: string) =>
  name
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/;.*$/, '')
    .trim();

/** "Elf; Drow Lineage" → "Drow"; "Dragonborn (Black)" → "Black". */
const lineageName = (name: string): string => {
  const after = name.includes(';')
    ? name.slice(name.indexOf(';') + 1)
    : (/\(([^)]+)\)\s*$/.exec(name)?.[1] ?? name);
  return after.replace(/\s+(lineage|legacy|ancestry)$/i, '').trim();
};

/**
 * The character level a trait starts at, when its first sentence says so
 * ("When you reach character level 5, you can…", "Starting at 3rd level,
 * …"): dnd5e grants such a trait at that level (its 2024 Draconic Flight
 * comes at 5). A level named later in the text ("…when you reach
 * character level 3, you always have…") is part of a trait the species
 * has from the start.
 */
export function traitStartLevel(entries: unknown): number | null {
  const first = sentences(untag(strings(entries).join(' ')))[0] ?? '';
  const m =
    /^(?:starting at|beginning at|when you reach|once you reach|upon reaching|at) (?:character level (\d+)|(?:character )?(\d+)(?:st|nd|rd|th) level)\b/i.exec(
      first.trim(),
    );
  const n = m ? Number(m[1] ?? m[2]) : 0;
  return n > 1 ? n : null;
}

/** "When you reach character level 5" says when a trait starts, not what
 * sets off its activity. */
const withoutLevelTrigger = (r: FeatureTextReading): FeatureTextReading =>
  r.activation &&
  /^when(?:ever)? you reach (?:character level|(?:character )?\d+(?:st|nd|rd|th) level)/i.test(
    r.activation.condition,
  )
    ? { ...r, activation: { ...r.activation, condition: '' } }
    : r;

/** A species' spells "at 1st level" come with the species (level 0), as
 * dnd5e's species grant them. */
const fromStart = (set: AdditionalSpellsReading): AdditionalSpellsReading => ({
  ...set,
  spells: set.spells.map((x) => (x.level === 1 ? { ...x, level: 0 } : x)),
  choices: set.choices.map((x) => (x.level === 1 ? { ...x, level: 0 } : x)),
});

const spellKey = (x: AdditionalSpellsReading['spells'][number]) =>
  JSON.stringify([x.name, x.level, x.use]);

const withoutShared = (
  set: AdditionalSpellsReading,
  shared: Set<string>,
): AdditionalSpellsReading => ({
  ...set,
  spells: set.spells.filter((x) => !shared.has(spellKey(x))),
});

/** A set's spells as granted and chosen, one holder's advancement. */
function ownSpellAdvancement(
  holderId: string,
  set: AdditionalSpellsReading,
  ctx: FoundryExportContext,
  name: string,
): { advancement: AdvancementData[]; notes: string[] } {
  const grants = featureSpellGrants(holderId, fromStart(set), ctx, name);
  const chosen = featureSpellChoices(holderId, fromStart(set), ctx, { name });
  return {
    advancement: [...grants.advancement, ...chosen.advancement],
    notes: [...grants.notes, ...chosen.notes],
  };
}

/** The trait whose text names one of these spells ("{@spell light}"), else
 * one that offers a cantrip or spell of the player's choice. */
function spellTrait(
  traits: RaceTrait[],
  sets: AdditionalSpellsReading[],
): number {
  const names = sets.flatMap((x) => x.spells.map((sp) => sp.name));
  const text = (t: RaceTrait) => JSON.stringify(t.entries).toLowerCase();
  const named = traits.findIndex((t) =>
    names.some((n) => text(t).includes(`{@spell ${n}`)),
  );
  if (named >= 0 || !sets.some((x) => x.choices.length)) return named;
  return traits.findIndex((t) =>
    /\b(?:cantrip|spell)s?\b[^.]*\bof your choice\b|\bof your choice\b[^.]*\b(?:cantrip|spell)s?\b/.test(
      untag(text(t)),
    ),
  );
}

/** What a species' versions do to the traits the species has. */
interface LineagePlan {
  /** The trait the versions drop or rename ("Elven Lineage"), which offers
   * them; null when they change none. */
  host: string | null;
  /** Traits every version that changes them changes only in the damage
   * type ("Breath Weapon"): by trait, each version's (by its name) type. */
  swaps: Map<string, Map<string, string>>;
  /** Traits some version rewrites otherwise: granted only through the
   * lineages, each its own version or, unchanged, the species'. */
  replaced: Set<string>;
}

/** A reading without its damage types, to compare two texts' mechanics. */
const withoutTypes = (x: unknown): unknown =>
  Array.isArray(x)
    ? x.map(withoutTypes)
    : x && typeof x === 'object'
      ? Object.fromEntries(
          Object.entries(x)
            .filter(([k]) => k !== 'types')
            .map(([k, v]) => [k, withoutTypes(v)]),
        )
      : x;

const damageTypes = (r: FeatureTextReading): string[] => [
  ...new Set(
    [...r.damage, ...(r.save?.damage ?? [])].flatMap((d) => d.types ?? []),
  ),
];

/** The damage type a version's text of a trait swaps in, when that is all
 * it changes (one type, the rest of the mechanics as the species' text). */
function damageSwap(base: RaceTrait, version: RaceTrait): string | null {
  const a = readFeatureText(base.entries);
  const b = readFeatureText(version.entries);
  if (JSON.stringify(withoutTypes(a)) !== JSON.stringify(withoutTypes(b)))
    return null;
  const types = damageTypes(b);
  if (types.length !== 1) return null;
  return damageTypes(a).join() === types[0] ? null : types[0];
}

/**
 * How a species' versions change its traits: the one they drop or rename
 * (the choice goes on it), the ones that only swap in a damage type (a
 * ModifyItem with an enchantment on each lineage, as dnd5e's 2024 dragon
 * ancestors change Breath Weapon; 2026-12-15), and the ones they
 * rewrite otherwise (each lineage carries its own; the species doesn't
 * grant the base one).
 */
function lineagePlan(r: RaceReading, versions: Entity[]): LineagePlan {
  const key = (t: RaceTrait) => `${t.name}|${JSON.stringify(t.entries)}`;
  const baseKeys = new Set(r.traits.map(key));
  const readings = versions.map((v) => readRace(v));
  let host: string | null = null;
  for (const vr of readings) {
    const changed = vr.traits.filter((t) => !baseKeys.has(key(t)));
    const dropped = r.traits.filter(
      (t) => !vr.traits.some((x) => x.name === t.name),
    );
    // The trait a version drops or renames ("Elven Lineage" →
    // "Elven Lineage (Drow)"), before one whose text it only edits.
    host ??=
      dropped[0]?.name ??
      r.traits.find((t) => changed.some((c) => c.name.startsWith(t.name)))
        ?.name ??
      null;
  }
  const swaps = new Map<string, Map<string, string>>();
  const replaced = new Set<string>();
  for (const t of r.traits) {
    if (t.name === host) continue;
    const per = new Map<string, string>();
    let rewritten = false;
    for (const vr of readings) {
      const c = vr.traits.find((x) => x.name === t.name);
      if (!c || key(c) === key(t)) continue;
      const type = damageSwap(t, c);
      if (type) per.set(vr.name, type);
      else rewritten = true;
    }
    if (rewritten) replaced.add(t.name);
    else if (per.size) swaps.set(t.name, per);
  }
  return { host, swaps, replaced };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** An enchantment that makes a trait's damage the given type, and the
 * ModifyItem change that puts it on the trait. */
function swapEnchantment(ownerId: string, traitName: string, type: string) {
  const effect = {
    _id: stableId(`${ownerId}:enchant:${slug(traitName)}`),
    name: `${traitName}: ${capitalize(type)}`,
    type: 'enchantment',
    system: {
      changes: [
        {
          key: 'system.damage.types',
          type: 'override',
          value: type,
          phase: 'initial',
          priority: null,
        },
      ],
      magical: false,
    },
    statuses: [],
    transfer: false,
    disabled: false,
    description: `<p>Your ${traitName} deals ${capitalize(type)} damage.</p>`,
  };
  return {
    effect,
    change: { effectId: effect._id, identifiers: [`feat:${slug(traitName)}`] },
  };
}

const COUNT_WORDS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

/**
 * A trait that offers a choice in so many words: a sentence that starts
 * "Choose one of the following" (or "(Choose Two)" in its name) and named
 * entries, the options. Null for anything else, and for a choice made each
 * time the trait is used ("When you build a device, choose one of the
 * following"); the intake reads looser wording.
 */
export function traitOptions(t: RaceTrait): {
  count: number;
  /** Its own text, outside the options. */
  intro: unknown[];
  options: { name: string; entries: unknown[] }[];
} | null {
  const entries = (Array.isArray(t.entries) ? t.entries : []) as unknown[];
  const intro = entries.filter((e) => typeof e === 'string') as string[];
  const m =
    /(?:^|[.!?;:]\s+)choose (one|two|three|four|five|six|a|an|\d+) (?:of|from) the following\b/i.exec(
      untag(intro.join(' ')),
    ) ?? /\(choose (one|two|three|four|five|six|\d+)\)/i.exec(t.name);
  if (!m) return null;
  const count = COUNT_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
  type Named = { name: string; entries?: unknown[]; entry?: unknown };
  const isNamed = (e: unknown): e is Named =>
    !!e &&
    typeof e === 'object' &&
    typeof (e as Named).name === 'string' &&
    (Array.isArray((e as Named).entries) || (e as Named).entry != null);
  const holders = entries.filter(
    (e) =>
      isNamed(e) ||
      (!!e &&
        typeof e === 'object' &&
        (e as { type?: unknown }).type === 'list' &&
        ((e as { items?: unknown[] }).items ?? []).some(isNamed)),
  );
  const named = holders.flatMap((e) =>
    isNamed(e) ? [e] : (e as { items: unknown[] }).items.filter(isNamed),
  );
  if (named.length < 2 || !(count >= 1 && count < named.length)) return null;
  return {
    count,
    intro: entries.filter((e) => !holders.includes(e)),
    options: named.map((e) => ({
      name: untag(e.name)
        .replace(/[.:]\s*$/, '')
        .trim(),
      entries: e.entries ?? [e.entry],
    })),
  };
}

/**
 * A species' versions (the site's "Elf; Drow Lineage") as lineage feats,
 * the way dnd5e's 2024 compendium has them: each holds what its version
 * changes (its own trait text, a longer darkvision, a faster walk, its
 * spells), and the base trait the versions change ("Elven Lineage")
 * offers them as a choice. `host` is that trait's name, or null when the
 * versions change none (the choice goes on the species).
 */
function lineageDocs(
  r: RaceReading,
  base: Entity,
  versions: Entity[],
  ctx: FoundryExportContext,
  plan: LineagePlan,
  /** A species trait's document and the level it starts at, by name. */
  baseTrait: (name: string) => { uuid: string; level: number } | undefined,
  /** Spells the species grants itself (every version has them). */
  shared: Set<string> = new Set(),
): { docs: ExportedDocument[]; host: string | null; grantsBase: Set<string> } {
  const key = (t: { name: string; entries: unknown }) =>
    `${t.name}|${JSON.stringify(t.entries)}`;
  const baseKeys = new Set(r.traits.map(key));
  const baseSpells = JSON.stringify(base.additionalSpells ?? null);
  const grantsBase = new Set<string>();
  const docs = versions.map((v) => {
    const vr = readRace(v);
    const changed = vr.traits.filter((t) => !baseKeys.has(key(t)));
    const name = lineageName(vr.name);
    const id = lineageId(r.source, vr.name);
    // Its text says all it changes; what it does leaves out the damage
    // types it swaps into the species' traits (an enchantment does that).
    const entries = changed.flatMap((c) => c.entries);
    const text = withoutLevelTrigger(
      readFeatureText(
        changed
          .filter((c) => !plan.swaps.has(c.name))
          .flatMap((c) => c.entries),
      ),
    );
    const swapped = [...plan.swaps].flatMap(([traitName, per]) => {
      const type = per.get(vr.name);
      return type ? [swapEnchantment(id, traitName, type)] : [];
    });
    // The species' traits the lineages rewrite: this one's own version is
    // in its text; one it leaves as the species has it, it grants.
    const kept = [...plan.replaced]
      .filter((n) => !changed.some((c) => c.name === n))
      .flatMap((n) => {
        const t = baseTrait(n);
        if (t) grantsBase.add(n);
        return t ? [t] : [];
      });
    const keptLevels = [...new Set(kept.map((t) => t.level))].sort(
      (a, b) => a - b,
    );
    const fields: FeatureChange[] = [];
    if (
      vr.senses.darkvision != null &&
      vr.senses.darkvision !== r.senses.darkvision
    )
      fields.push({
        kind: 'sense',
        sense: 'darkvision',
        range: vr.senses.darkvision,
      });
    for (const [mode, feet] of Object.entries(vr.speeds))
      if (feet != null && feet !== r.speeds[mode as keyof typeof r.speeds])
        fields.push({ kind: 'speed', mode: mode as never, feet });
    const resist = vr.defenses.grants
      .filter((g) => g.startsWith('dr:') && !r.defenses.grants.includes(g))
      .map((g) => g.slice(3));
    // Resistances as a Trait, as dnd5e's 2024 lineages grant them.
    const resists = [
      ...new Set([
        ...resist,
        ...text.changes.flatMap((c) => (c.kind === 'resist' ? c.types : [])),
      ]),
    ];
    const does = featureData(id, name, {
      ...withoutCastingUses(text),
      changes: mergeChanges(text.changes, fields).filter(
        (c) => c.kind !== 'resist',
      ),
    });
    // Its spells are granted, always prepared, as dnd5e's lineages have them.
    const notes: string[] = [];
    const spells =
      JSON.stringify(v.additionalSpells ?? null) !== baseSpells
        ? ownSpellAdvancement(
            id,
            withoutShared(readAdditionalSpells(v), shared),
            ctx,
            `${name} Spells`,
          )
        : { advancement: [], notes: [] };
    notes.push(...spells.notes);
    if (spells.advancement.length)
      for (const [k, a] of Object.entries(does.activities))
        if (a.type === 'utility') delete does.activities[k];
    return {
      name,
      notes,
      data: {
        _id: id,
        name,
        type: 'feat',
        system: {
          description: { value: renderEntry(entries, 'foundry'), chat: '' },
          source: source(r, ctx),
          type: { value: 'race', subtype: 'lineage' },
          // Its species, as dnd5e names one it needs ("race:elf").
          prerequisites: {
            level: null,
            repeatable: false,
            items: [`race:${slug(baseName(r.name))}`],
          },
          requirements: baseName(r.name),
          properties: [],
          uses: does.uses,
          activities: does.activities,
          advancement: advancementMap([
            ...(resists.length
              ? [
                  trait(id, 'resist', 0, '', {
                    grants: resists.map((x) => `dr:${x}`),
                    choices: [],
                  }),
                ]
              : []),
            ...spells.advancement,
            ...(swapped.length
              ? [
                  modifyItem(
                    id,
                    swapped.map((x) => x.change),
                  ),
                ]
              : []),
            ...keptLevels.map((level) =>
              itemGrant(
                id,
                level,
                kept
                  .filter((t) => t.level === level)
                  .map((t) => ({ uuid: t.uuid })),
                `${baseName(r.name)} Traits`,
              ),
            ),
          ]),
          identifier: slug(name),
        },
        effects: [...does.effects, ...swapped.map((x) => x.effect)],
        flags: flags({ source: r.source, name: vr.name }, 'race-lineage@1'),
      },
    } satisfies ExportedDocument;
  });
  return { docs, host: plan.host, grantsBase };
}

/** One species: the race item first, then its traits. */
export function raceToFoundry(
  race: Entity,
  ctx: FoundryExportContext,
  /** Its versions ("Elf; Drow Lineage"), written as lineages to choose. */
  versions: Entity[] = [],
  /** The race a subrace belongs to: a trait it doesn't have is the
   * subrace's own, and requires the subrace by name. */
  baseRace?: Entity,
): ExportedDocument[] {
  let r = readRace(race);
  // A subrace goes by dnd5e's name for it: "Hill Dwarf", not the site's
  // "Dwarf (Hill)" (2026-12-14).
  const species = String(race._baseName ?? baseName(r.name));
  if (typeof race._subraceName === 'string' && race._baseName)
    r = { ...r, name: speciesName(race) };
  const id = raceId(r);
  const notes = [...r.notes];
  const modern = ctx.rules === '2024';
  // dnd5e's 2014 species fold a trait that only grants proficiencies the
  // species' fields already give into the species' own Trait.
  if (!modern) {
    const prof = has(proficiencyConfig(r, []));
    const given = languageGrants(id, r.proficiencies.languages, []);
    const lang = has(given.config) || given.effects.length > 0;
    r = {
      ...r,
      traits: r.traits.filter((t) => {
        const kinds = proficiencyOnly(t);
        return !(
          kinds &&
          (!kinds.has('prof') || prof) &&
          (!kinds.has('lang') || lang)
        );
      }),
    };
  }
  const baseTraits =
    baseRace && typeof race._subraceName === 'string'
      ? new Set(readRace(baseRace).traits.map(traitKey))
      : null;
  const requiredBy = (t: RaceTrait) =>
    baseTraits && !baseTraits.has(traitKey(t)) ? r.name : species;
  const pack = ctx.packs?.[RACE_PACK_KEY];
  if (!pack && r.traits.length)
    notes.push(
      `the species compendium isn't known, so its traits link to ${UNLINKED_PACK}`,
    );

  // dnd5e's 2024 species keep proficiencies and resistances on the trait
  // that gives them ("Keen Senses", "Dwarven Resilience"); its 2014 ones
  // on the species.
  const proficiencies = proficiencyConfig(r, notes);
  const { config: languages, effects } = languageGrants(
    id,
    r.proficiencies.languages,
    notes,
    ctx.records?.('language'),
  );
  const readings = r.traits.map((t) => readFeatureText(t.entries));
  const profTrait =
    modern && has(proficiencies)
      ? r.traits.findIndex((t) =>
          /\bproficiency in\b/i.test(untag(strings(t.entries).join(' '))),
        )
      : -1;

  const traits: ExportedDocument[] = r.traits.map((t, i) => {
    const tid = traitId(r.source, t);
    const text = withoutLevelTrigger(readings[i]);
    const resists = modern
      ? text.changes.flatMap((c) => (c.kind === 'resist' ? c.types : []))
      : [];
    // A 2014 species' resistances are on the species already (its Trait).
    const moved = modern || r.defenses.grants.length > 0;
    const does = featureData(tid, t.name, {
      ...withoutCastingUses(text),
      changes: moved
        ? text.changes.filter((c) => c.kind !== 'resist')
        : text.changes,
    });
    const adv: AdvancementData[] = [];
    if (resists.length)
      adv.push(
        trait(tid, 'resist', 0, '', {
          grants: resists.map((x) => `dr:${x}`),
          choices: [],
        }),
      );
    if (i === profTrait)
      adv.push(trait(tid, 'proficiencies', 0, '', proficiencies));
    return {
      name: t.name,
      notes: [],
      data: {
        _id: tid,
        name: t.name,
        type: 'feat',
        system: {
          description: { value: renderEntry(t.entries, 'foundry'), chat: '' },
          source: source(r, ctx),
          type: { value: 'race', subtype: '' },
          prerequisites: {
            level: traitStartLevel(t.entries),
            repeatable: false,
          },
          requirements: requiredBy(t),
          properties: [],
          uses: does.uses,
          activities: does.activities,
          advancement: advancementMap(adv),
          identifier: slug(t.name),
        },
        effects: does.effects,
        flags: flags({ source: r.source, name: t.name }, 'race-trait@1'),
      },
    };
  });

  // How the versions change the species' traits (`lineagePlan`).
  const plan = versions.length ? lineagePlan(r, versions) : null;
  const touched = (name: string) =>
    !!plan &&
    (plan.host === name || plan.swaps.has(name) || plan.replaced.has(name));

  // A trait that offers a choice in so many words ("Choose one of the
  // following", named options), and that no version changes: an option
  // feat each and an ItemChoice on the trait, as dnd5e's 2024 Goliath has
  // its Giant Ancestry (2026-12-15).
  const optionDocs: ExportedDocument[] = [];
  r.traits.forEach((t, i) => {
    const offer = touched(t.name) ? null : traitOptions(t);
    if (!offer) return;
    const host = traits[i].data;
    const hostId = String(host._id);
    // "You can use the chosen benefit … once per Long Rest" is each
    // option's when the option doesn't say.
    const intro = withoutCastingUses(readFeatureText(offer.intro as never));
    const docs = offer.options.map((o) => {
      const oid = stableId(`race-option:${hostId}:${o.name}`);
      const text = withoutLevelTrigger(readFeatureText(o.entries as never));
      const resist = modern
        ? text.changes.flatMap((c) => (c.kind === 'resist' ? c.types : []))
        : [];
      const does = featureData(oid, o.name, {
        ...withoutCastingUses(text),
        uses: text.uses ?? intro.uses,
        changes: modern
          ? text.changes.filter((c) => c.kind !== 'resist')
          : text.changes,
      });
      return {
        name: o.name,
        notes: [],
        data: {
          _id: oid,
          name: o.name,
          type: 'feat',
          system: {
            description: {
              value: renderEntry(o.entries as never, 'foundry'),
              chat: '',
            },
            source: source(r, ctx),
            type: { value: 'race', subtype: 'lineage' },
            // Its species, when the trait is one species' own.
            prerequisites: {
              level: null,
              repeatable: false,
              items: race._baseName ? [] : [`race:${slug(r.name)}`],
            },
            requirements: requiredBy(t),
            properties: [],
            uses: does.uses,
            activities: does.activities,
            advancement: advancementMap(
              resist.length
                ? [
                    trait(oid, 'resist', 0, '', {
                      grants: resist.map((x) => `dr:${x}`),
                      choices: [],
                    }),
                  ]
                : [],
            ),
            identifier: slug(o.name),
          },
          effects: does.effects,
          flags: flags({ source: r.source, name: o.name }, 'race-option@1'),
        },
      } satisfies ExportedDocument;
    });
    const system = host.system as Record<string, unknown>;
    // What the trait does is what its options do.
    system.uses = { max: '', spent: 0, recovery: [] };
    system.activities = {};
    host.effects = [];
    const choice = itemChoice(
      hostId,
      t.name,
      docs.map((d) => compendiumUuid(pack, d.data._id)),
      { type: 'race', subtype: 'lineage' },
    );
    (
      (choice.configuration as Record<string, unknown>).choices as Record<
        string,
        { count: number }
      >
    )['0'].count = offer.count;
    system.advancement = {
      ...(system.advancement as object),
      [choice._id]: choice,
    };
    optionDocs.push(...docs);
  });

  // A trait that holds advancement of its own stays the species'.
  if (plan)
    for (const t of traits)
      if (
        Object.keys((t.data.system as { advancement: object }).advancement)
          .length
      )
        plan.replaced.delete(t.name);

  const defenses = r.defenses.grants.length + r.defenses.choices.length;
  const raceTrait: TraitConfig = modern
    ? profTrait >= 0
      ? { grants: [], choices: [] }
      : proficiencies
    : {
        grants: [...proficiencies.grants, ...r.defenses.grants],
        choices: [...proficiencies.choices, ...r.defenses.choices],
      };
  // What a 2024 species' own fields say it resists or is immune to, and
  // no trait's text was read as granting, goes on the trait that speaks
  // of it ("You are resistant to poison damage"), else on the species.
  let speciesDefenses: TraitConfig | null = null;
  if (modern && defenses) {
    // A choice its lineages settle (each grants one of its types) is theirs.
    const covered = new Set([
      ...readings.flatMap((x) =>
        x.changes.flatMap((c) =>
          c.kind === 'resist' ? c.types.map((d) => `dr:${d}`) : [],
        ),
      ),
      ...versions.flatMap((v) => readRace(v).defenses.grants),
    ]);
    const left: TraitConfig = {
      grants: r.defenses.grants.filter((g) => !covered.has(g)),
      choices: r.defenses.choices.filter(
        (c) => !c.pool.every((k) => covered.has(k)),
      ),
    };
    const at = r.traits.findIndex((t) =>
      /\b(?:resist|immun|vulnerab)/i.test(untag(strings(t.entries).join(' '))),
    );
    if (has(left) && at >= 0) {
      const holder = traits[at].data;
      const system = holder.system as Record<string, unknown>;
      system.advancement = {
        ...(system.advancement as object),
        ...advancementMap([trait(String(holder._id), 'defenses', 0, '', left)]),
      };
    } else if (has(left)) speciesDefenses = left;
  }

  // A species' own spells: on the species under the 2014 rules (named for
  // the trait that names them), on that trait under the 2024 rules. A
  // species with versions has its spells there.
  // Spells every version has, which a trait of the species names
  // ("Otherworldly Presence"), are the species' own.
  const versionSets = versions.map((v) => readAdditionalSpells(v));
  const common =
    versionSets.length > 1
      ? versionSets[0].spells.filter((x) =>
          versionSets.every((vs) =>
            vs.spells.some((y) => spellKey(y) === spellKey(x)),
          ),
        )
      : [];
  const sharedSet: AdditionalSpellsReading | null =
    common.length &&
    spellTrait(r.traits, [
      { ...versionSets[0], spells: common, choices: [] },
    ]) >= 0
      ? { ...versionSets[0], spells: common, choices: [], notes: [] }
      : null;
  const sets = versions.length
    ? sharedSet
      ? [sharedSet]
      : []
    : readAdditionalSpellSets(race);
  const hostIndex = sets.length ? spellTrait(r.traits, sets) : -1;
  const hostTrait = hostIndex >= 0 ? traits[hostIndex] : undefined;
  const holder = modern && hostTrait ? hostTrait.data : null;
  const holderId = holder ? holder._id : id;
  const spellName = hostTrait?.name ?? `${r.name} Spells`;
  const spellAdvancement: AdvancementData[] = [];
  const spellDocs: ExportedDocument[] = [];
  if (sets.length === 1) {
    const own = ownSpellAdvancement(holderId, sets[0], ctx, spellName);
    notes.push(...own.notes);
    spellAdvancement.push(...own.advancement);
  } else if (sets.length > 1) {
    // A choice of sets: a feat per set, and a choice of one.
    const options = spellSetOptions(holderId, sets, ctx, {
      name: `Choose ${spellName}`,
      level: 0,
      pack,
      restriction: { type: 'race', subtype: '' },
      option: (_set, name, i) => {
        const oid = stableId(`race-spells:${r.source}:${r.name}:${i}`);
        return {
          _id: oid,
          system: {
            source: source(r, ctx),
            type: { value: 'race', subtype: '' },
            prerequisites: { level: null, repeatable: false },
            requirements: r.name,
            identifier: slug(name),
          },
          flags: flags({ source: r.source, name }, 'race-spells@1'),
        };
      },
    });
    notes.push(...options.notes);
    spellAdvancement.push(options.choice);
    spellDocs.push(...options.documents);
  }
  if (sets.length || versions.length) {
    const i = notes.indexOf('additionalSpells: not exported yet');
    if (i >= 0) notes.splice(i, 1);
  }
  if (holder) {
    const system = holder.system as Record<string, unknown>;
    system.advancement = {
      ...(system.advancement as object),
      ...advancementMap(spellAdvancement),
    };
  }

  // Feats it grants or offers: a 2024 species' on the trait that says so
  // ("You gain an Origin feat of your choice"), as dnd5e's Human has its
  // Versatile; a 2014 one's, or with no such trait, on the species.
  const featAt =
    modern && (r.feats.length || r.featChoices.length)
      ? r.traits.findIndex((t) =>
          /\bfeats?\b/i.test(untag(strings(t.entries).join(' '))),
        )
      : -1;
  const featHolder = featAt >= 0 ? traits[featAt].data : null;
  const featOwner = featHolder ? String(featHolder._id) : id;
  const featAdvancement: AdvancementData[] = [
    ...(r.feats.length
      ? [
          {
            ...itemGrant(
              featOwner,
              0,
              r.feats.map((f) => ({ uuid: featUuid(f, ctx, notes) })),
              'Feat',
            ),
            _id: advId(featOwner, 'grant:feat', 0),
          },
        ]
      : []),
    ...featChoices(featOwner, r.featChoices, ctx, notes),
  ];
  if (featHolder) {
    const system = featHolder.system as Record<string, unknown>;
    system.advancement = {
      ...(system.advancement as object),
      ...advancementMap(featAdvancement),
    };
  }

  // A trait that starts at a later character level is granted then.
  const startOf = (t: ExportedDocument) =>
    (t.data.system as { prerequisites: { level: number | null } }).prerequisites
      .level ?? 0;
  // The traits it grants: all but those its lineages rewrite.
  const granted = traits.filter((t) => !plan?.replaced.has(t.name));
  const grantLevels = [...new Set(granted.map(startOf))].sort((a, b) => a - b);
  const advancement: AdvancementData[] = [
    // A size with no dnd5e key ("varies") leaves nothing to pick: noted.
    ...(r.sizes.length
      ? [
          {
            _id: advId(id, 'size', 0),
            type: 'Size',
            configuration: { sizes: r.sizes },
            value: {},
            level: 0,
            name: '',
            hint: r.sizeHint,
            flags: {},
          },
        ]
      : []),
    ...(r.ability ? [abilityImprovement(id, r.ability)] : []),
    ...(has(raceTrait) ? [trait(id, 'proficiencies', 0, '', raceTrait)] : []),
    ...(speciesDefenses ? [trait(id, 'defenses', 0, '', speciesDefenses)] : []),
    ...(has(languages) ? [trait(id, 'languages', 0, '', languages)] : []),
    ...grantLevels.map((level) =>
      itemGrant(
        id,
        level,
        granted
          .filter((t) => startOf(t) === level)
          .map((t) => ({ uuid: compendiumUuid(pack, t.data._id) })),
        `${r.name} Traits`,
      ),
    ),
    ...(holder ? [] : spellAdvancement),
    ...(featHolder ? [] : featAdvancement),
  ];

  const speeds = Object.fromEntries(
    Object.entries(r.speeds).map(([k, v]) => [k, String(v)]),
  );
  const doc: ExportedDocument = {
    name: r.name,
    notes,
    data: {
      _id: id,
      name: r.name,
      type: 'race',
      system: {
        // Its lore and traits go in last (`record-lore.ts`).
        description: { value: '', chat: '' },
        source: source(r, ctx),
        identifier: slug(r.name),
        type: {
          value: r.creatureType,
          subtype: r.creatureSubtype,
          custom: '',
        },
        movement: { units: 'ft', hover: false, speeds },
        senses: {
          units: 'ft',
          special: '',
          ranges: {
            darkvision: r.senses.darkvision ?? null,
            blindsight: r.senses.blindsight ?? null,
            tremorsense: null,
            truesight: null,
          },
        },
        advancement: advancementMap(advancement),
      },
      effects: [...effects, ...gearEffects(id, r.proficiencies, ctx)],
      flags: flags(r, 'race@1'),
    },
  };
  if (!versions.length || !plan)
    return [doc, ...traits, ...optionDocs, ...spellDocs];
  const lineages = lineageDocs(
    r,
    race,
    versions,
    ctx,
    plan,
    (name) => {
      const t = traits.find((x) => x.name === name);
      return t && { uuid: compendiumUuid(pack, t.data._id), level: startOf(t) };
    },
    new Set((sharedSet?.spells ?? []).map(spellKey)),
  );
  const host = traits.find((t) => t.name === lineages.host)?.data ?? doc.data;
  const system = host.system as Record<string, unknown>;
  // What the host trait says it does is what its lineages do.
  if (host !== doc.data) {
    system.uses = { max: '', spent: 0, recovery: [] };
    system.activities = {};
  }
  const choice = itemChoice(
    String(host._id),
    lineages.host ? `Choose ${lineages.host}` : 'Choose Lineage',
    lineages.docs.map((d) => compendiumUuid(pack, d.data._id)),
    { type: 'race', subtype: 'lineage' },
  );
  system.advancement = {
    ...(system.advancement as object),
    [choice._id]: choice,
  };
  // A trait every lineage rewrites isn't written: no one is granted it.
  const written = traits.filter(
    (t) => !plan.replaced.has(t.name) || lineages.grantsBase.has(t.name),
  );
  return [doc, ...written, ...optionDocs, ...lineages.docs];
}

/** Which record a species document came from, for side data: the species,
 * one of its traits (under its base race's name too, for a subrace), or one
 * of its lineages or a trait's options, keyed as its traits are.
 *
 * A subrace may have a trait of the same name as one of its race's, with
 * other text: each is then found only under the name of the one it belongs
 * to, so an answer about the race's trait isn't given to the subrace's. */
function raceOrigin(
  d: ExportedDocument,
  race: Entity,
  /** The race a subrace belongs to, when it's known. */
  baseRace?: Entity,
): ExportedDocument['origin'] {
  const flag = (d.data.flags as Record<string, Record<string, unknown>>)?.[
    FLAG_SCOPE
  ];
  if (flag?.exporter === 'race@1') return { prop: 'race', record: race };
  const trait = (
    raceName: unknown,
    raceSource: unknown,
    source: Entity['source'] = race.source,
  ): Entity => ({
    name: d.name,
    source,
    raceName,
    raceSource,
  });
  // A lineage ("Granite", from "Ridge-kin; Granite Lineage") is keyed as
  // one of the species' traits, by the name its document has.
  if (flag?.exporter === 'race-lineage@1' || flag?.exporter === 'race-option@1')
    return { prop: 'raceFeature', record: trait(race.name, race.source) };
  if (flag?.exporter !== 'race-trait@1') return undefined;
  const own = trait(race.name, race.source);
  if (!race._baseName) return { prop: 'raceFeature', record: own };
  const baseSource = String(race._baseSource ?? race.source);
  const base = trait(race._baseName, baseSource);
  // The race's own answers carry the race's source, which may be another
  // than the subrace's.
  const inBase =
    baseSource === race.source
      ? [base]
      : [base, trait(race._baseName, baseSource, baseSource)];
  const [record, ...also] = baseRace
    ? traitKeys(d, race, baseRace, own, inBase)
    : [own, ...inBase];
  return { prop: 'raceFeature', record, ...(also.length ? { also } : {}) };
}

/** The keys a subrace's trait is found under, given its race. */
function traitKeys(
  d: ExportedDocument,
  race: Entity,
  baseRace: Entity,
  own: Entity,
  inBase: Entity[],
): Entity[] {
  const source = readRace(race).source;
  const same = (t: RaceTrait) => t.name.toLowerCase() === d.name.toLowerCase();
  const isDoc = (t: RaceTrait) => traitId(source, t) === d.data._id;
  const baseTraits = readRace(baseRace).traits.filter(same);
  // None of that name in the race: a trait only the subrace has. Its side
  // data may be keyed to the race, as some books write it.
  if (!baseTraits.length) return [own, ...inBase];
  if (!baseTraits.some(isDoc)) return [own];
  return readRace(race).traits.some((t) => same(t) && !isDoc(t))
    ? inBase
    : [own, ...inBase];
}

/** Every species in a file, as `resolveFile` gives them, with their traits. */
export function racesToFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: { dependencies?: unknown[]; siteFiles?: unknown[] } = {},
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  const documents: ExportedDocument[] = [];
  const failed: FoundryExport['failed'] = [];
  const seen = new Map<string, ExportedDocument>();
  const lib = resolveFile(brew, files as never);
  const all = lib.records('race').map((rec) => {
    const { __prop: _, ...race } = rec as Entity;
    return race;
  });
  for (const f of lib.failed('race')) failed.push({ key: 'race', ...f });
  // A version ("Elf; Drow Lineage") goes with its base, as a lineage.
  const baseOf = (r: Entity) =>
    `${String(r._versionBase_name ?? '').toLowerCase()}|${String(r._versionBase_source ?? r.source).toLowerCase()}`;
  const isVersion = (r: Entity) => typeof r._versionBase_name === 'string';
  const versionsOf = new Map<string, Entity[]>();
  // One that couldn't be made is reported below, not listed as a lineage.
  for (const r of all.filter((v) => isVersion(v) && !v._copyError))
    versionsOf.set(baseOf(r), [...(versionsOf.get(baseOf(r)) ?? []), r]);
  const bases = new Set(
    all
      .filter((r) => !isVersion(r))
      .map(
        (r) =>
          `${String(r.name).toLowerCase()}|${String(r.source).toLowerCase()}`,
      ),
  );
  // A race with subraces is the site's overview of them ("Dwarf"): each
  // subrace is the species to pick, and the race's traits come with it.
  const baseRaces = new Map(
    all
      .filter((r) => r._isBaseRace === true)
      .map((r) => [
        `${String(r._rawName ?? r.name).toLowerCase()}|${String(r.source).toLowerCase()}`,
        r,
      ]),
  );
  // The site's own race, for a subrace the file adds to it.
  const siteRace = filesFinder('race', (files.siteFiles as object[]) ?? []);
  const siteBase = (r: Entity) =>
    typeof r._subraceName === 'string' && r._baseName
      ? siteRace(String(r._baseName), String(r._baseSource ?? ''), 'race', {})
      : undefined;
  // A copy of a site's race with subraces has its mark too, and so do the
  // copy's subraces: only a race with subraces here is their overview.
  const key = (name: unknown, source: unknown) =>
    `${String(name ?? '').toLowerCase()}|${String(source ?? '').toLowerCase()}`;
  const withSubraces = new Set(
    all.filter((r) => r._baseName).map((r) => key(r._baseName, r._baseSource)),
  );
  // One of its subraces has no name: "Stonekin (Base)".
  const written = (r: Entity) =>
    r.name === `${String(r._rawName)} (Base)` ? r._rawName : r.name;
  for (const race of all) {
    if (
      race._isBaseRace === true &&
      withSubraces.has(key(written(race), race.source))
    )
      continue;
    if (isVersion(race) && !race._copyError && bases.has(baseOf(race)))
      continue;
    try {
      if (race._copy) throw new Error(copyProblem(race));
      const versions = isVersion(race)
        ? []
        : (versionsOf.get(
            `${String(race.name).toLowerCase()}|${String(race.source).toLowerCase()}`,
          ) ?? []);
      const baseRace = baseRaces.get(
        `${String(race._baseName ?? '').toLowerCase()}|${String(race._baseSource ?? '').toLowerCase()}`,
      );
      // The species' own rules, else the file's (`rules.ts`).
      const own = recordContext(ctx, race);
      for (const d of raceToFoundry(race, own, versions, baseRace)) {
        d.origin ??= raceOrigin(d, race, baseRace ?? siteBase(race));
        const prev = seen.get(d.data._id);
        if (!prev) {
          seen.set(d.data._id, d);
          documents.push(d);
          continue;
        }
        // Side data may key it to either species: both names find it.
        if (prev.origin && d.origin)
          prev.origin.also = [
            ...(prev.origin.also ?? []),
            d.origin.record,
            ...(d.origin.also ?? []),
          ];
        // A trait two species share ("Fey Ancestry") requires either.
        const sys = prev.data.system as { requirements?: unknown };
        const req = (d.data.system as { requirements?: unknown }).requirements;
        if (typeof sys.requirements === 'string' && typeof req === 'string') {
          const list = sys.requirements.split(', ');
          if (req && !list.includes(req))
            sys.requirements = [...list, req].join(', ');
        }
      }
    } catch (err) {
      failed.push({
        key: 'race',
        name: String(race.name ?? '?'),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { documents, failed };
}
