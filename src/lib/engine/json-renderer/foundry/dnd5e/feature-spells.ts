// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/feature-spells.ts — a feature's spells as dnd5e cast
 * activities, granted spells and spell choices.
 *
 * INTENT
 *   As dnd5e's 2024 compendium writes an invocation that casts Mage Armor
 *   at will, or a feat that casts a spell once per Long Rest: one cast
 *   activity per spell, linked to the spell in the world's compendia
 *   (decision 38). A spell cast so many times a day or per rest uses the
 *   activity's own uses, unless the feature's text gives the feature uses
 *   of its own ("once … until you finish a Long Rest"), which it then
 *   spends. One that comes at a character level shows from that level.
 *
 *   A cast activity never takes a spell slot in dnd5e. So a spell a feat
 *   teaches or prepares, to be cast with slots, is granted instead
 *   (`learnedSpells`); as a cast it would be free at will.
 *
 *   Species, lineages, classes and subclasses grant all their spells
 *   (`featureSpellGrants`: ItemGrants by level, always prepared).
 *
 * CHOICES
 *   A spell the player picks ("one 1st-level Wizard spell", "two cantrips
 *   from the Cleric, Druid or Wizard list") is an ItemChoice of type spell
 *   (`featureSpellChoices`), as dnd5e writes Magic Initiate and Magical
 *   Secrets: restricted by spell level, class spell list ("class:wizard")
 *   and school, with the spell's ability, uses and preparation. dnd5e
 *   restricts the level to one level or to what the character can cast
 *   ("available"); in a class, levels from cantrips up are "available".
 *   A choice from a list names its spells as the pool. A choice of several
 *   sets ("Arid Land" or "Polar Land") is a feat per set and an ItemChoice
 *   of them (`spellSetOptions`), as dnd5e's 2024 Circle of the Land. A
 *   feature whose text says "Choose one 6th-level spell from the X spell
 *   list" is the same choice (`textSpellChoices`), cast once a Long Rest
 *   without a slot when the text says so, as dnd5e's Mystic Arcanum.
 *
 * REUSE NOTES
 *   - Pure. A spell no compendium has can't be cast or granted from a
 *     link: it's noted, as a copy has nowhere to go on a feature.
 */
import {
  readAdditionalSpellSets,
  readClassSpellList,
  type AdditionalSpellsReading,
  type ExpandedSpells,
  type FeatureSpell,
  type SpellChoice,
  type SpellFilter,
} from '../read/additional-spells.ts';
import { renderEntry, resolveFile } from '../../api/index.ts';
import type { Entity } from '../entity.ts';
import { subclassIdentifier } from '../read/class.ts';
import { activity, type ActivityData } from './activities.ts';
import {
  advancementMap,
  advId,
  itemGrant,
  type AdvancementData,
} from './advancement.ts';
import { compendiumUuid, stableId } from './ids.ts';
import { castLevel, findSpellInWorld, replacementOf } from './links.ts';
import { FLAG_SCOPE, spellId } from './spell.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

const usesOf = (use: FeatureSpell['use']) =>
  use.kind === 'daily' || use.kind === 'rest' || use.kind === 'limited'
    ? {
        max: use.count === 'pb' ? '@prof' : String(use.count),
        spent: 0,
        recovery:
          use.kind === 'limited'
            ? []
            : [
                {
                  period: use.kind === 'daily' ? 'lr' : 'sr',
                  type: 'recoverAll',
                },
              ],
      }
    : null;

/** A linked spell; `replaces` names the one the GM uses it in place of. */
export interface LinkedSpell {
  uuid: string;
  level?: number | null;
  name?: string;
  replaces?: string;
}

/**
 * A spell's link: the world's compendia first, else the export's own
 * Spells compendium when the file holds it (a homebrew subclass's own
 * spells). One the GM replaces goes to its replacement in either.
 */
export function linkSpell(
  ctx: FoundryExportContext,
  s: { name: string; source?: string },
): LinkedSpell | undefined {
  const linked = findSpellInWorld(ctx, s);
  if (linked?.replaces) return linked;
  const to = replacementOf(ctx, s.name, s.source, linked)?.to;
  const own = to && ownSpell(ctx, to);
  if (own) return { ...own, name: to.name, replaces: s.name };
  return linked ?? ownSpell(ctx, s);
}

/** The file's own spell in the export's Spells compendium. */
function ownSpell(
  ctx: FoundryExportContext,
  s: { name: string; source?: string },
): LinkedSpell | undefined {
  if (!s.source || !ctx.hasRecord?.('spell', s.name, s.source)) return;
  const rec = ctx.findSpell?.(s.name, s.source);
  if (!rec) return;
  return {
    uuid: compendiumUuid(
      ctx.packs?.spell,
      spellId(String(rec.source), String(rec.name)),
    ),
    level: typeof rec.level === 'number' ? rec.level : null,
  };
}

/**
 * What stands in for a cast whose spell isn't in the world's compendia: a
 * plain button named for the spell, with the same id, cost and uses. dnd5e
 * can't use a cast with no spell.
 */
export function withoutSpell(cast: ActivityData, spell: string): ActivityData {
  const { spell: _spell, ...rest } = cast;
  return {
    ...rest,
    type: 'utility',
    name: rest.name || titleCase(spell),
    effects: [],
    roll: { formula: '', name: '', prompt: false, visible: false },
  };
}

/** How a granted or chosen spell is cast: its ability, uses and preparation. */
const spellConfig = (
  ability: string[],
  use: FeatureSpell['use'],
  prepared = 2,
  method: 'spell' | 'atwill' = 'spell',
) => {
  const uses = usesOf(use);
  return {
    ability,
    uses: {
      max: uses?.max ?? '',
      per: uses?.recovery[0]?.period ?? '',
      requireSlot: false,
    },
    prepared,
    method,
  };
};

/**
 * @param first        the number of activities the document already has
 * @param ownUses      whether the feature has uses its casts spend
 * @param slot         whether each cast also takes a spell slot ("once
 *                     using a warlock spell slot")
 */
export function featureSpellActivities(
  ownerId: string,
  reading: AdditionalSpellsReading,
  ctx: FoundryExportContext,
  first = 0,
  ownUses = false,
  slot = false,
): { activities: ActivityData[]; notes: string[] } {
  const notes = [...reading.notes];
  const activities: ActivityData[] = [];
  for (const s of reading.spells) {
    const linked = linkSpell(ctx, s);
    if (!linked)
      notes.push(
        `${s.name} isn't in the world's compendia, so its button doesn't cast it`,
      );
    const a = activity('cast', first + activities.length, {
      ownerId,
      activation: { type: 'action', value: null },
    });
    delete a.effects;
    a.spell = {
      uuid: linked?.uuid ?? null,
      level: linked?.level ?? null,
      properties: [],
      spellbook: true,
      ability: '',
      challenge: { override: false },
    };
    const uses = usesOf(s.use);
    const targets: Record<string, unknown>[] = [];
    if (uses && ownUses)
      targets.push({ type: 'itemUses', value: '1', target: '', scaling: {} });
    else if (uses) {
      a.uses = uses;
      targets.push({ type: 'activityUses', value: '1', scaling: {} });
    }
    a.consumption = {
      targets,
      scaling: { allowed: false, max: '' },
      // Known or prepared spells can also be cast with a slot.
      spellSlot: s.slots || !uses || slot,
    };
    if (s.level > 0) a.visibility = { level: { min: s.level, max: null } };
    activities.push(linked ? a : withoutSpell(a, s.name));
  }
  return { activities, notes };
}

/**
 * A feat's spells, apart: those it teaches or prepares (granted), and those
 * it casts itself. One with no link can't be granted, so it stays a button.
 */
export function learnedSpells(
  reading: AdditionalSpellsReading,
  ctx: FoundryExportContext,
): { granted: FeatureSpell[]; cast: FeatureSpell[] } {
  const granted = reading.spells.filter((s) => s.slots && linkSpell(ctx, s));
  return { granted, cast: reading.spells.filter((s) => !granted.includes(s)) };
}

/**
 * A species' or lineage's spells as dnd5e grants them: one ItemGrant per
 * character level (and kind of use), the spells always prepared, with the
 * uses a day or per rest the site gives, in the ability the site names or
 * lets the player choose. dnd5e's 2024 lineages are written this way. A spell
 * the data gives at will takes no slot (dnd5e's "atwill"); a cantrip never does.
 * With `spellbook`, a known spell goes in the book, not prepared.
 */
export function featureSpellGrants(
  ownerId: string,
  reading: AdditionalSpellsReading,
  ctx: FoundryExportContext,
  name: string,
  spellbook = false,
): { advancement: AdvancementData[]; notes: string[] } {
  const notes = [...reading.notes];
  const groups = new Map<
    string,
    {
      level: number;
      use: FeatureSpell['use'];
      free: boolean;
      prepared: number;
      uuids: string[];
    }
  >();
  for (const s of reading.spells) {
    const linked = linkSpell(ctx, s);
    if (!linked) {
      notes.push(
        `${s.name} isn't in the world's compendia, so it isn't granted`,
      );
      continue;
    }
    const free = s.use.kind === 'atWill' && !!s.use.said && !!linked.level;
    const prepared = spellbook && s.known && linked.level !== 0 ? 0 : 2;
    const k = `${s.level}:${prepared}:${s.use.kind === 'atWill' ? `atWill:${free}` : JSON.stringify(s.use)}`;
    const g = groups.get(k) ?? {
      level: s.level,
      use: s.use,
      free,
      prepared,
      uuids: [],
    };
    if (!g.uuids.includes(linked.uuid)) g.uuids.push(linked.uuid);
    groups.set(k, g);
  }
  const advancement = [...groups.values()].map((g, i) => {
    const grant = itemGrant(
      ownerId,
      g.level,
      g.uuids.map((uuid) => ({ uuid })),
      name,
    );
    return {
      ...grant,
      _id: advId(ownerId, `grant:spell:${i}`, g.level),
      configuration: {
        ...(grant.configuration as object),
        spell: spellConfig(
          reading.ability,
          g.use,
          g.prepared,
          g.free ? 'atwill' : 'spell',
        ),
      },
    };
  });
  return { advancement, notes };
}

/** dnd5e's level restriction for a choice's spell levels, and whether the
 * levels are kept. In a class, cantrips up to any level (or no limit) is
 * what the class can cast ("available"). */
function levelRestriction(
  levels: number[],
  inClass: boolean,
): { level: string; kept: boolean } {
  if (levels.length === 1) return { level: String(levels[0]), kept: true };
  const every = !levels.length || levels.length === 10;
  const runs = levels.every((l, i) => l === levels[0] + i);
  if (inClass && (every || (runs && levels[0] === 0)))
    return { level: 'available', kept: true };
  if (inClass && runs && levels[0] === 1)
    return { level: 'availableNoCantrips', kept: true };
  return { level: '', kept: every };
}

/**
 * The spells a feature lets the player pick, as ItemChoice advancements of
 * type spell: one per kind of choice (what it allows and how it's cast),
 * counting how many at each level. With `inClass`, its levels are class
 * levels and "available" means the class's spell slots; with
 * `replaceable`, every later level lets the player swap one.
 */
export function featureSpellChoices(
  ownerId: string,
  reading: AdditionalSpellsReading,
  ctx: FoundryExportContext,
  opts: {
    name: string;
    inClass?: boolean;
    replaceable?: boolean;
    /** The level a choice "from the start" comes at (a class's first). */
    firstLevel?: number;
  },
): { advancement: AdvancementData[]; notes: string[] } {
  // Named expanded spells go in the Spell Lists compendium
  // (`spellListsToFoundry`); a whole list by filter can't be listed.
  const notes = (reading.expanded?.filters ?? []).map(
    (f) =>
      `additionalSpells: an expanded list (${filterWords(f)}) isn't listed`,
  );
  const groups = new Map<
    string,
    { config: Record<string, unknown>; counts: Record<number, number> }
  >();
  for (const c of reading.choices) {
    const config = choiceConfig(c, reading.ability, ctx, !!opts.inClass, notes);
    const k = JSON.stringify(config);
    const g = groups.get(k) ?? { config, counts: {} };
    const level = c.level || (opts.firstLevel ?? 0);
    g.counts[level] = (g.counts[level] ?? 0) + c.count;
    groups.set(k, g);
  }
  const advancement = [...groups.values()].map((g, i) => {
    const levels = Object.keys(g.counts).map(Number);
    const first = Math.min(...levels);
    const choices: Record<
      string,
      { count: number | null; replacement: boolean }
    > = {};
    for (let l = first; l <= 20; l++) {
      const count = g.counts[l] ?? null;
      const replacement = !!opts.replaceable && l > first;
      if (count || replacement) choices[String(l)] = { count, replacement };
      if (!opts.replaceable && l >= Math.max(...levels)) break;
    }
    return {
      _id: advId(ownerId, `choice:spell:${i}`),
      type: 'ItemChoice',
      configuration: { ...g.config, choices, sorting: 'a', type: 'spell' },
      value: { added: {}, replaced: {} },
      name: opts.name,
      hint: '',
      flags: {},
    } satisfies AdvancementData;
  });
  return { advancement, notes };
}

/** One choice's pool, restriction and spell configuration. */
function choiceConfig(
  c: SpellChoice,
  ability: string[],
  ctx: FoundryExportContext,
  inClass: boolean,
  notes: string[],
): Record<string, unknown> {
  const pool: { uuid: string }[] = [];
  let allLinked = true;
  for (const s of c.from ?? []) {
    const linked = linkSpell(ctx, s);
    if (linked) {
      // Two spells can have the same replacement.
      if (!pool.some((p) => p.uuid === linked.uuid))
        pool.push({ uuid: linked.uuid });
    } else {
      allLinked = false;
      notes.push(
        `${s.name} isn't in the world's compendia, so the player drops it in`,
      );
    }
  }
  const f = c.filter;
  const level = f ? levelRestriction(f.levels, inClass) : null;
  if (f && level && !level.kept)
    notes.push(
      `a spell choice of level ${f.levels.join(' or ')}: dnd5e restricts to one level, so any level can be picked`,
    );
  for (const part of f?.other ?? [])
    notes.push(`a spell choice's "${part}" isn't a restriction dnd5e has`);
  // Known spells past cantrips are learned (a spellbook, spells known), not
  // always prepared; the rest are ready to cast.
  const cantrips = f?.levels.length === 1 && f.levels[0] === 0;
  const prepared = c.kind === 'known' && !cantrips ? 0 : 2;
  return {
    allowDrops: !c.from || !allLinked,
    pool,
    restriction: {
      level: level?.level ?? '',
      list: (f?.classes ?? []).map((x) => `class:${x}`),
      school: f?.schools ?? [],
      type: '',
      subtype: '',
    },
    spell: spellConfig(ability, c.use, prepared),
  };
}

/** A set's name: its own, else the spells it grants ("Light, Thaumaturgy"). */
const setName = (set: AdditionalSpellsReading, i: number): string =>
  set.name ??
  ([...new Set(set.spells.map((s) => s.name))]
    .map((n) => n.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()))
    .join(', ') ||
    `Option ${i + 1}`);

/**
 * A choice of several spell sets ("Arid Land" or "Polar Land"): each set a
 * feat granting its spells (and offering its spell choices), and an
 * ItemChoice of one of them on `holderId`, as dnd5e's 2024 compendium
 * writes Circle of the Land. `option` gives each set's document its id and
 * the fields its kind of document has (source, type, requirements).
 */
export function spellSetOptions(
  holderId: string,
  sets: AdditionalSpellsReading[],
  ctx: FoundryExportContext,
  o: {
    /** The ItemChoice's name. */
    name: string;
    level: number;
    /** The compendium the set documents go in. */
    pack: string | undefined;
    restriction: { type: string; subtype: string };
    inClass?: boolean;
    option: (
      set: AdditionalSpellsReading,
      name: string,
      i: number,
    ) => {
      _id: string;
      system: Record<string, unknown>;
      flags: Record<string, unknown>;
    };
  },
): {
  choice: AdvancementData;
  documents: ExportedDocument[];
  notes: string[];
} {
  const notes: string[] = [];
  const documents = sets.map((set, i) => {
    const name = setName(set, i);
    const base = o.option(set, name, i);
    const grants = featureSpellGrants(base._id, set, ctx, name);
    const choices = featureSpellChoices(base._id, set, ctx, {
      name,
      inClass: o.inClass,
      firstLevel: o.level,
    });
    notes.push(...grants.notes, ...choices.notes);
    const list = [
      ...set.spells.map(
        (s) => `{@spell ${s.name}${s.source ? `|${s.source}` : ''}}`,
      ),
    ];
    return {
      name,
      notes: [],
      data: {
        _id: base._id,
        name,
        type: 'feat',
        system: {
          description: {
            value: list.length
              ? renderEntry([{ type: 'list', items: list }], 'foundry')
              : '',
            chat: '',
          },
          ...base.system,
          properties: [],
          uses: { max: '', spent: 0, recovery: [] },
          activities: {},
          advancement: advancementMap([
            ...grants.advancement,
            ...choices.advancement,
          ]),
        },
        effects: [],
        flags: base.flags,
      },
    } satisfies ExportedDocument;
  });
  const choice: AdvancementData = {
    _id: advId(holderId, 'choice:spell-set'),
    type: 'ItemChoice',
    configuration: {
      allowDrops: false,
      choices: { [String(o.level)]: { count: 1, replacement: false } },
      pool: documents.map((d) => ({
        uuid: compendiumUuid(o.pack, d.data._id),
      })),
      restriction: { list: [], ...o.restriction },
      sorting: 'a',
      spell: null,
      type: 'feat',
    },
    value: { added: {}, replaced: {} },
    name: o.name,
    hint: '',
    flags: {},
  };
  return { choice, documents, notes: [...new Set(notes)] };
}

/** A filter in words: "Wizard spells of level 0". */
const filterWords = (f: SpellFilter): string =>
  [
    f.classes.length ? `${f.classes.join(', ')} spells` : 'spells',
    f.levels.length ? `of level ${f.levels.join(', ')}` : '',
    f.schools.length ? `of school ${f.schools.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(' ');

const titleCase = (s: string) =>
  s
    .replace(
      /(^|[\s(/-])([a-z])/g,
      (_, a: string, b: string) => a + b.toUpperCase(),
    )
    .replace(/ (A|An|And|From|In|Of|On|Or|The|To|With)(?= )/g, (w) =>
      w.toLowerCase(),
    );

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Who a spell list belongs to, as dnd5e's spell list types name them. */
export interface SpellListOwner {
  type: 'class' | 'subclass' | 'race' | 'background' | 'other';
  /** The owner's identifier ("fiend", "sea-witch"), as its item has it. */
  identifier: string;
  name: string;
  /** What its page's id is made from, when not the identifier: a subclass's
   * short name, so a list sent before keeps its page. */
  idKey?: string;
}

/**
 * A record's expanded spells (spells added to its class's list, not
 * granted) as a dnd5e spell list page: the linked spells, and the rest
 * unlinked by name and spell level, as dnd5e's own "Fiend Spells" page
 * lists a subclass's spells.
 */
export function spellListPage(
  owner: SpellListOwner,
  expanded: ExpandedSpells,
  ctx: FoundryExportContext,
  sort = 0,
): { page: Record<string, unknown> & { _id: string }; notes: string[] } {
  const notes = expanded.filters.map(
    (f) => `an expanded list (${filterWords(f)}) isn't listed`,
  );
  const spells = new Set<string>();
  const unlinked = new Map<string, Record<string, unknown>>();
  const listId = `spell-list:${owner.type}:${owner.idKey ?? owner.identifier}`;
  for (const s of expanded.spells) {
    const linked = linkSpell(ctx, s);
    if (linked) spells.add(linked.uuid);
    else {
      // Its level from the file or a file loaded with it, when the list
      // doesn't give it.
      const found =
        s.spellLevel == null && s.source
          ? ctx.findSpell?.(s.name, s.source)?.level
          : undefined;
      unlinked.set(s.name, {
        _id: stableId(`${listId}:${s.name}`),
        identifier: slug(s.name),
        name: titleCase(s.name),
        system: {
          level: s.spellLevel ?? (typeof found === 'number' ? found : null),
          school: '',
        },
        source: {},
      });
    }
  }
  if (unlinked.size)
    notes.push(
      `${unlinked.size} ${owner.type === 'class' ? 'listed' : 'expanded'} spells aren't in the world's compendia, so they're listed by name`,
    );
  return {
    page: {
      _id: stableId(listId),
      name: `${owner.name} Spells`,
      type: 'spells',
      title: { show: true, level: 1 },
      system: {
        type: owner.type,
        identifier: owner.identifier,
        grouping: 'level',
        description: { value: '' },
        spells: [...spells],
        unlinkedSpells: [...unlinked.values()],
      },
      sort,
    },
    notes,
  };
}

/** Where each record type's list belongs, and its owner's identifier. */
const LIST_OWNERS: Record<string, (r: Entity) => SpellListOwner> = {
  class: (r) => ({
    type: 'class',
    identifier: slug(String(r.name)),
    name: String(r.name),
  }),
  subclass: (r) => ({
    type: 'subclass',
    identifier: subclassIdentifier(String(r.name)),
    name: String(r.name),
    idKey: slug(String(r.shortName || r.name)),
  }),
  race: (r) => {
    // A subrace by dnd5e's name for it ("Hill Dwarf"), as the species writer.
    const name =
      typeof r._subraceName === 'string' && r._baseName
        ? `${r._subraceName} ${String(r._baseName)}`
        : String(r.name);
    return { type: 'race', identifier: slug(name), name };
  },
  background: (r) => ({
    type: 'background',
    identifier: slug(String(r.name)),
    name: String(r.name),
  }),
  feat: (r) => ({
    type: 'other',
    identifier: slug(String(r.name)),
    name: String(r.name),
  }),
  optionalfeature: (r) => ({
    type: 'other',
    identifier: slug(String(r.name)),
    name: String(r.name),
  }),
};

const hasNamedExpanded = (r: unknown): boolean =>
  Array.isArray((r as Entity | undefined)?.additionalSpells) &&
  ((r as Entity).additionalSpells as unknown[]).some((b) =>
    Object.values(
      ((b as Record<string, unknown> | undefined)?.expanded ?? {}) as Record<
        string,
        unknown
      >,
    ).some((l) => Array.isArray(l) && l.some((x) => typeof x === 'string')),
  );

/** Whether a class has a list of its own: `classSpells`, or a spell of
 * the file whose `classes.fromClassList` names it. */
const hasClassList = (r: unknown, spells: unknown): boolean => {
  const c = (r ?? {}) as Entity;
  if (Array.isArray(c.classSpells) && c.classSpells.length) return true;
  const name = String(c.name ?? '').toLowerCase();
  return (
    !!name &&
    Array.isArray(spells) &&
    spells.some((s) => {
      const from = ((s as Entity | undefined)?.classes as Entity | undefined)
        ?.fromClassList;
      return (
        Array.isArray(from) &&
        from.some(
          (x) =>
            String((x as Entity | undefined)?.name ?? '').toLowerCase() ===
            name,
        )
      );
    })
  );
};

/** How many records in a file add named spells to a list, or are a class
 * with a list of its own. */
export const expandedListCount = (brew: Record<string, unknown>): number =>
  [...Object.keys(LIST_OWNERS), 'subrace'].reduce(
    (n, k) =>
      n +
      (Array.isArray(brew[k])
        ? (brew[k] as unknown[]).filter(
            (r) =>
              hasNamedExpanded(r) ||
              (k === 'class' && hasClassList(r, brew.spell)),
          ).length
        : 0),
    0,
  );

/**
 * A file's expanded spell lists as one journal entry of dnd5e spell list
 * pages, a page per record that adds named spells to a list, and one per
 * homebrew class with a list of its own (`readClassSpellList`), so a spell
 * choice restricted to "class:<identifier>" has spells to offer. dnd5e
 * uses a list once it's registered (`dnd5e.registry.spellLists.register(uuid)`,
 * or a package's `flags.dnd5e.spellLists`): the bridge's part.
 */
export function spellListsToFoundry(
  brew: Record<string, unknown>,
  ctx: FoundryExportContext,
  files: { dependencies?: unknown[]; siteFiles?: unknown[] } = {},
): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } {
  const lib = resolveFile(brew, files as Parameters<typeof resolveFile>[1]);
  const pages: Record<string, unknown>[] = [];
  const notes: string[] = [];
  const fileSpells = lib.records('spell') as Entity[];
  for (const [prop, ownerOf] of Object.entries(LIST_OWNERS))
    for (const rec of lib.records(prop) as Entity[]) {
      const ownList = prop === 'class' && hasClassList(rec, fileSpells);
      if (!hasNamedExpanded(rec) && !ownList) continue;
      const owner = ownerOf(rec);
      // Several sets are a choice between them: every set's spells are on
      // the list the player may draw from.
      const expanded: ExpandedSpells = { spells: [], filters: [] };
      for (const set of readAdditionalSpellSets(rec)) {
        expanded.spells.push(...(set.expanded?.spells ?? []));
        expanded.filters.push(...(set.expanded?.filters ?? []));
      }
      if (ownList) {
        const list = readClassSpellList(rec, fileSpells);
        expanded.spells.push(...list.spells);
        notes.push(...list.notes.map((x) => `${owner.name}: ${x}`));
      }
      const { page, notes: n } = spellListPage(
        owner,
        expanded,
        ctx,
        (pages.length + 1) * 100000,
      );
      if (pages.some((p) => p._id === page._id)) continue;
      pages.push(page);
      notes.push(...n.map((x) => `${owner.name}: ${x}`));
    }
  if (!pages.length) return { documents: [], failed: [] };
  const _id = stableId(`spell-lists:${ctx.source.json}`);
  return {
    documents: [
      {
        name: 'Spell Lists',
        notes,
        data: {
          _id,
          name: 'Spell Lists',
          pages,
          flags: {
            [FLAG_SCOPE]: {
              source: ctx.source.json,
              exporter: 'spell-lists@1',
            },
          },
        },
      },
    ],
    failed: [],
  };
}

const WORD_COUNTS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
};

/**
 * Spell choices a feature's text names: "Choose one 6th-level spell from
 * the X spell list", "choose two cantrips from the X spell list", "Choose
 * one level 6 X spell". An ItemChoice of a spell of that level from that
 * class's list (`class:<x>`), at the feature's level; replaceable later
 * when the text says it can be replaced; cast at will once a Long Rest
 * when the text (or `freeCast`, a sibling feature's) says "once without
 * expending a spell slot", as dnd5e's Mystic Arcanum. A feature about
 * preparing spells or the spellcasting ability (a Spellcasting feature) has
 * none.
 */
export function textSpellChoices(
  ownerId: string,
  text: string,
  level: number,
  name: string,
  freeCast = false,
): AdvancementData[] {
  const t = text.replace(/\{@\w+ ([^|}]*)[^}]*\}/g, '$1');
  // A Spellcasting feature's "choose two level 1 spells" is the class's own
  // preparation, not a choice of its own.
  if (/\bprepare|\bspellcasting ability\b/i.test(t)) return [];
  const found: { count: number; spellLevel: number; list: string }[] = [];
  const RX = [
    /\bchoose (a|an|one|two|three|four|\d+)(?: additional| more)? (?:(\d)(?:st|nd|rd|th)[- ]level spells?|(cantrips?)) from the ([a-z][\w' -]*?) spell list\b/gi,
    /\bchoose (a|an|one|two|three|four|\d+)(?: additional| more)? (?:level (\d)|(\d)(?:st|nd|rd|th)[- ]level) ([a-z][\w'-]*) spells?\b/gi,
  ];
  for (const m of t.matchAll(RX[0]))
    found.push({
      count: WORD_COUNTS[m[1].toLowerCase()] ?? Number(m[1]),
      spellLevel: m[3] ? 0 : Number(m[2]),
      list: m[4],
    });
  if (!found.length)
    for (const m of t.matchAll(RX[1]))
      found.push({
        count: WORD_COUNTS[m[1].toLowerCase()] ?? Number(m[1]),
        spellLevel: Number(m[2] ?? m[3]),
        list: m[4],
      });
  const free =
    freeCast ||
    /\bonce without expending a spell slot\b[^.]*\.?[^.]*\blong rest\b/i.test(
      t,
    );
  const replaceable = /\breplace\b[^.]*\bspell\b/i.test(t);
  return found
    .filter((f) => f.count > 0 && !/^(?:your|any|a|the)$/i.test(f.list))
    .map((f, i) => {
      const choices: Record<
        string,
        { count: number | null; replacement: boolean }
      > = { [String(level)]: { count: f.count, replacement: false } };
      if (replaceable)
        for (let l = level + 1; l <= 20; l++)
          choices[String(l)] = { count: null, replacement: true };
      const list = f.list
        .trim()
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, '-');
      return {
        _id: advId(ownerId, `choice:text-spell:${i}`),
        type: 'ItemChoice',
        configuration: {
          allowDrops: true,
          pool: [],
          restriction: {
            level: String(f.spellLevel),
            list: [`class:${list}`],
            school: [],
            type: '',
            subtype: '',
          },
          spell: {
            ability: [],
            uses: free
              ? { max: '1', per: 'lr', requireSlot: false }
              : { max: '', per: '', requireSlot: false },
            prepared: 2,
            method: free ? 'atwill' : 'spell',
          },
          choices,
          sorting: 'a',
          type: 'spell',
        },
        value: { added: {}, replaced: {} },
        name:
          f.spellLevel === 0
            ? `Choose ${f.count > 1 ? `${f.count} Cantrips` : 'a Cantrip'}`
            : `${name}: Level ${f.spellLevel} Spell`,
        hint: '',
        flags: {},
      } satisfies AdvancementData;
    });
}
