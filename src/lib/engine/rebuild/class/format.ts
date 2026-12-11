// Generated copy of 5etools-rebuild src/class/format.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class/format.ts — a class's sidebar, table and notes in upstream's
 * wording, as tagged strings and entries.
 *
 * Ported from upstream's Renderer.class (render.js: hit dice, hit points,
 * proficiencies, primary ability, starting equipment), the class page's
 * sidebar (js/render-class.js, RenderClassesSidebar, per style) and the
 * notes the class page adds around features (js/classes.js). Every
 * function returns plain data that keeps its tags; outputs render them.
 */
import facts from '../core/sources.gen.json' with { type: 'json' };
import { toTitleCase } from '../core/case.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import {
  armorProfsText,
  joinConjunct,
  ordinalForm,
  skillProfsText,
  toolProfsText,
  weaponProfsText,
  type ArmorProf,
  type SkillProf,
  type WeaponProf,
} from '../core/proficiency.ts';
import { isNonstandardSource, sourceAbv } from '../core/sources.ts';
import type { Entry, EntryObject } from '../core/types.ts';

export type ClassStyle = 'classic' | 'one';

/** A class record as the loader leaves it (`resolveClasses`, or
 * upstream's own). Loose, so either fits. */
export interface ClassData {
  name: string;
  source: string;
  page?: number;
  classFeatures?: FeatureData[][];
  [key: string]: unknown;
}

export interface SubclassData {
  name: string;
  shortName?: string;
  source: string;
  page?: number;
  className: string;
  classSource?: string;
  subclassFeatures?: FeatureData[][];
  [key: string]: unknown;
}

/** A class or subclass feature, dereferenced. */
export type FeatureData = EntryObject & {
  level?: number;
  source?: string;
  _displayName?: string;
  _displayNameTable?: string;
  gainSubclassFeature?: boolean;
  isClassFeatureVariant?: boolean;
};

interface HitDice {
  number: number;
  faces: number;
}

/** One line of a sidebar section: a bold label and its text, plain text,
 * or entries (blocks of their own). */
export interface ClassLine {
  label?: string;
  text?: string;
  entries?: Entry[];
}

export interface ClassSection {
  /** "groups", "requirements", "hp", "proficiencies", "startingEquipment",
   * "coreTraits", "multiclassing". */
  key: string;
  title: string;
  lines: ClassLine[];
}

const ABILITIES: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
const ABIL_ORDER = Object.keys(ABILITIES);
const abilityName = (k: string) => ABILITIES[k] ?? k;

// --- hit points ------------------------------------------------------------------

/** Renderer.class.getHitDiceEntry: "{@dice 1d8||Hit die}", in one "D8". */
export function hitDiceEntry(hd: HitDice, style: ClassStyle) {
  return style === 'classic'
    ? `{@dice ${hd.number}d${hd.faces}||Hit die}`
    : `{@dice ${hd.number}d${hd.faces}|${hd.number === 1 ? '' : hd.number}D${hd.faces}|Hit die}`;
}

export function hpAtFirstLevel(hd: HitDice, style: ClassStyle) {
  return style === 'classic'
    ? `${hd.number * hd.faces} + your Constitution modifier`
    : `${hd.number * hd.faces} + Con. modifier`;
}

export function hpAtHigherLevels(name: string, hd: HitDice, style: ClassStyle) {
  const avg = (hd.number * hd.faces) / 2 + 1;
  return style === 'classic'
    ? `${hitDiceEntry(hd, style)} (or ${avg}) + your Constitution modifier per ${name} level after 1st`
    : `${hitDiceEntry(hd, style)} + your Con. modifier, or, ${avg} + your Con. modifier`;
}

// --- abilities -------------------------------------------------------------------

/** "Strength or Dexterity" (Renderer.class.getHtmlPtPrimaryAbility). */
export function primaryAbilityText(cls: ClassData): string {
  const list = cls.primaryAbility as Record<string, boolean>[] | undefined;
  if (!list) return '';
  return joinConjunct(
    list.map((o) =>
      joinConjunct(
        Object.entries(o)
          .filter(([, v]) => v)
          .map(([k]) => abilityName(k)),
        ', ',
        ' and ',
      ),
    ),
    ', ',
    ' or ',
  );
}

const savesText = (cls: ClassData) =>
  ((cls.proficiency as string[] | undefined) ?? []).map(abilityName).join(', ');

type Requirements = Record<string, unknown> & {
  or?: Record<string, number>[];
  entries?: Entry[];
};

/** The sidebar's ability minimums and notes (_getPtRequirements):
 * "{@b Ability Score Minimum:} Strength 13 or Dexterity 13", then the
 * requirement's own entries, as one untitled section. */
export function requirementsEntries(req: Requirements | undefined): Entry[] {
  if (!req) return [];
  const part = (obj: Record<string, unknown>, joiner = ', ') =>
    Object.keys(obj)
      .filter((k) => k in ABILITIES)
      .sort((a, b) => ABIL_ORDER.indexOf(a) - ABIL_ORDER.indexOf(b))
      .map((k) => `${abilityName(k)} ${obj[k]}`)
      .join(joiner);
  const or = req.or ? req.or.map((o) => part(o, ' or ')).join('; ') : '';
  const ability = [or, part(req)].filter(Boolean).join('; ');
  return [
    {
      type: 'section',
      entries: [
        ...(ability ? [`{@b Ability Score Minimum:} ${ability}`] : []),
        ...(req.entries ?? []),
      ],
    },
  ];
}

// --- starting equipment ------------------------------------------------------------

interface StartingEquipment {
  additionalFromBackground?: boolean;
  default?: string[];
  goldAlternative?: string;
  entries?: Entry[];
}

/** Renderer.class.getHtmlPtStartingEquipment: the default list ("You
 * start with …", the items, "Alternatively, … gp") in either style, else
 * the entries, in one led by "{@b Starting Equipment:}". */
export function startingEquipmentEntries(
  cls: ClassData,
  style: ClassStyle,
): Entry[] | null {
  const equip = cls.startingEquipment as StartingEquipment | undefined;
  if (!equip) return null;
  if (equip.additionalFromBackground && equip.default)
    return [
      'You start with the following items, plus anything provided by your background.',
      ...(equip.default.length
        ? [{ type: 'list', items: equip.default } as EntryObject]
        : []),
      ...(equip.goldAlternative != null
        ? [
            `Alternatively, you may start with ${equip.goldAlternative} gp to buy your own equipment.`,
          ]
        : []),
    ];
  const entries = equip.entries ?? [];
  if (style === 'classic' || typeof entries[0] !== 'string')
    return [{ type: 'entries', entries }];
  const [first, ...rest] = entries;
  return [
    {
      type: 'entries',
      entries: [`{@b Starting Equipment:} ${first}`, ...rest],
    },
  ];
}

// --- the sidebar -------------------------------------------------------------------

interface Profs {
  armor?: ArmorProf[];
  weapons?: WeaponProf[];
  tools?: unknown[];
  skills?: SkillProf[];
}

const line = (label: string, text: string): ClassLine => ({ label, text });

/** The italic line under the name: "Hero Class • Reskins: Paladin". */
export function nameSubText(cls: ClassData): string {
  const reskins = (
    (cls.reskinOf as (string | { uid: string; tag?: string })[] | undefined) ??
    []
  )
    .map((it) =>
      typeof it === 'string'
        ? `{@class ${it}}`
        : `{@${it.tag ?? 'class'} ${it.uid}}`,
    )
    .join(', ');
  return [
    cls.isHero ? '{@book Hero Class|WoW|1|Hero Classes}' : '',
    reskins ? `Reskins: ${reskins}` : '',
  ]
    .filter(Boolean)
    .join(' • ');
}

export const authorsText = (cls: ClassData) =>
  Array.isArray(cls.authors) && cls.authors.length
    ? `By ${(cls.authors as string[]).join(', ')}`
    : '';

function multiclassing(cls: ClassData, style: ClassStyle): ClassSection | null {
  const mc = cls.multiclassing as
    | {
        requirements?: Requirements;
        requirementsSpecial?: string;
        proficienciesGained?: Profs;
        entries?: Entry[];
      }
    | undefined;
  if (!mc) return null;
  const classic = style === 'classic';
  const lines: ClassLine[] = [];
  if (cls.primaryAbility)
    lines.push({
      text: 'To qualify for a new class, you must have a score of at least 13 in the primary ability of the new class and your current classes.',
    });
  else if (mc.requirements)
    lines.push({ entries: requirementsEntries(mc.requirements) });
  if (mc.requirementsSpecial)
    lines.push(
      {
        text: 'To qualify for a new class, you must meet the prerequisites for both your current class and your new one.',
      },
      line('Other Prerequisites:', mc.requirementsSpecial),
    );
  if (mc.entries)
    lines.push({ entries: [{ type: 'section', entries: mc.entries }] });
  const gained = mc.proficienciesGained;
  if (mc.requirements && gained)
    lines.push({
      text: "When you gain a level in a class other than your first, you gain only some of that class's starting proficiencies.",
    });
  if (gained) {
    const armor = gained.armor
      ? line(
          classic ? 'Armor:' : 'Armor Training:',
          armorProfsText(gained.armor, style),
        )
      : null;
    const weapons = gained.weapons
      ? line(
          classic ? 'Weapons:' : 'Weapon Proficiencies:',
          weaponProfsText(gained.weapons, style),
        )
      : null;
    const tools = gained.tools
      ? line(
          classic ? 'Tools:' : 'Tool Proficiencies:',
          toolProfsText(gained.tools, style),
        )
      : null;
    const skills = gained.skills
      ? line(
          classic ? 'Skills:' : 'Skill Proficiencies:',
          skillProfsText(gained.skills, style),
        )
      : null;
    const order = classic
      ? [armor, weapons, tools, skills]
      : [skills, weapons, tools, armor];
    lines.push(...order.filter((l): l is ClassLine => !!l));
  }
  return { key: 'multiclassing', title: 'Multiclassing', lines };
}

/** The sidebar's sections in each style's order, between the name and the
 * source (render-class.js `_getRenderedClassSidebar`). */
export function sidebarSections(
  cls: ClassData,
  style: ClassStyle,
): ClassSection[] {
  const out: (ClassSection | null)[] = [];
  const groups = cls.classGroup as string[] | undefined;
  if (groups)
    out.push({
      key: 'groups',
      title: 'Groups',
      lines: [{ text: groups.map((g) => toTitleCase(g)).join(', ') }],
    });
  if (cls.requirements)
    out.push({
      key: 'requirements',
      title: 'Prerequisites',
      lines: [
        { entries: requirementsEntries(cls.requirements as Requirements) },
      ],
    });
  const hd = cls.hd as HitDice | undefined;
  const profs = (cls.startingProficiencies ?? {}) as Profs;
  const equipment = startingEquipmentEntries(cls, style);
  if (style === 'classic') {
    if (hd)
      out.push({
        key: 'hp',
        title: 'Hit Points',
        lines: [
          line('Hit Dice:', hitDiceEntry(hd, style)),
          line('Hit Points at 1st Level:', hpAtFirstLevel(hd, style)),
          line(
            'Hit Points at Higher Levels:',
            hpAtHigherLevels(cls.name, hd, style),
          ),
        ],
      });
    out.push({
      key: 'proficiencies',
      title: 'Proficiencies',
      lines: [
        line(
          'Armor:',
          profs.armor ? armorProfsText(profs.armor, style) : 'none',
        ),
        line(
          'Weapons:',
          profs.weapons ? weaponProfsText(profs.weapons, style) : 'none',
        ),
        line(
          'Tools:',
          profs.tools ? toolProfsText(profs.tools, style) : 'none',
        ),
        line('Saving Throws:', cls.proficiency ? savesText(cls) : 'none'),
        line(
          'Skills:',
          profs.skills ? skillProfsText(profs.skills, style) : 'none',
        ),
      ],
    });
    if (equipment)
      out.push({
        key: 'startingEquipment',
        title: 'Starting Equipment',
        lines: [{ entries: equipment }],
      });
  } else {
    const lines: (ClassLine | null)[] = [
      cls.primaryAbility
        ? line('Primary Ability:', primaryAbilityText(cls))
        : null,
      ...(hd
        ? [
            line(
              'Hit Point Die:',
              `${hitDiceEntry(hd, style)} per ${cls.name} level`,
            ),
            line('Hit Points at Level 1:', hpAtFirstLevel(hd, style)),
            line(
              `Hit Points per additional ${cls.name} Level:`,
              hpAtHigherLevels(cls.name, hd, style),
            ),
          ]
        : []),
      cls.proficiency
        ? line('Saving Throw Proficiencies:', savesText(cls))
        : null,
      profs.skills
        ? line('Skill Proficiencies:', skillProfsText(profs.skills, style))
        : null,
      profs.weapons
        ? line('Weapon Proficiencies:', weaponProfsText(profs.weapons, style))
        : null,
      profs.tools
        ? line('Tool Proficiencies:', toolProfsText(profs.tools, style))
        : null,
      profs.armor
        ? line('Armor Training:', armorProfsText(profs.armor, style))
        : null,
      equipment ? { entries: equipment } : null,
    ];
    out.push({
      key: 'coreTraits',
      title: 'Core Traits',
      lines: lines.filter((l): l is ClassLine => !!l),
    });
  }
  out.push(multiclassing(cls, style));
  return out.filter((s): s is ClassSection => !!s);
}

// --- source text ---------------------------------------------------------------------

/** Renderer.utils.getSourceAndPageHtml: "PHB'14, page 50. Also found in
 * …." (no stop after a reprint alone). `tag`: the record's own tag. */
export function sourceAndPageText(
  ent: { source: string; page?: number; sourceSub?: string } & Record<
    string,
    unknown
  >,
  tag: string,
): string {
  const sub = ent.sourceSub ? ` — ${ent.sourceSub}` : '';
  const page =
    ent.page != null && (typeof ent.page !== 'number' || ent.page > 0)
      ? `, page ${ent.page}`
      : '';
  const base = `${sourceAbv(ent.source)}${sub}${page}`;
  const extras = sourceNotes(ent as FooterProps, { tag });
  const stop = extras.some((e) => !e.startsWith('Reprinted as '));
  return `${[base, ...extras].join('. ')}${stop ? '.' : ''}`;
}

/** "Reprinted as {@subclass …} in XPHB" (Renderer.utils.getReprintedAsHtml). */
export const reprintedAsText = (ent: Record<string, unknown>, tag: string) =>
  sourceNotes({ reprintedAs: ent.reprintedAs as never }, { tag })[0] ?? '';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const DATES = new Map(
  Object.entries(facts.dates as Record<string, string>).map(([k, v]) => [
    k.toLowerCase(),
    v,
  ]),
);

/** "September 11th, 2017": a source's release date, read in UTC (upstream
 * reads it in the browser's zone, so a US reader sees the day before). */
export function sourceDateText(source: string): string {
  const iso = DATES.get(source.toLowerCase());
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${MONTHS[d.getUTCMonth()]} ${ordinalForm(d.getUTCDate())}, ${d.getUTCFullYear()}`;
}

/** The notes the class page adds to a subclass's first feature: the
 * edition and date notes before it, the source and reprint notes after
 * (js/classes.js `_render_renderClassContent_pRenderFeature`). */
export function subclassNotes(
  sc: SubclassData,
  { isEditionMismatch }: { isEditionMismatch: boolean },
): { before: string[]; after: string[] } {
  const date = isNonstandardSource(sc.source) ? sourceDateText(sc.source) : '';
  const before = [
    date ? `{@note This subclass was published on ${date}.}` : '',
    isEditionMismatch
      ? '{@note This subclass is from a different game edition. For a given subclass feature, you may gain that feature at a different level from the one specified in the subclass feature.}'
      : '',
  ].filter(Boolean);
  const after = [
    sc.otherSources
      ? `{@note {@b Subclass source:} ${sourceAndPageText(sc, 'subclass')}}`
      : '',
    sc.reprintedAs ? `{@note ${reprintedAsText(sc, 'subclass')}.}` : '',
  ].filter(Boolean);
  return { before, after };
}

// --- features ------------------------------------------------------------------------

/** Renderer.class.getDisplayNamedClassFeatureEntry: "one" names a
 * feature "Level 3: Name"; a `_displayName` of its own wins. */
export function displayNamedClassFeature(
  f: FeatureData,
  style: ClassStyle,
): FeatureData {
  if (style === 'classic' || !f.level || !f.name) return f;
  return {
    _displayName: `Level ${f.level}: ${f._displayName || f.name}`,
    ...f,
  };
}

/** Renderer.class.getDisplayNamedSubclassFeatureEntry: in both styles a
 * subclass feature's named parts with a level read "Level 6: Name",
 * unless the subclass is from the other edition. */
export function displayNamedSubclassFeature(
  f: FeatureData,
  { isEditionMismatch }: { isEditionMismatch: boolean },
): FeatureData {
  if (!f.level || !Array.isArray(f.entries) || !f.entries.length) return f;
  if (isEditionMismatch) return f;
  return {
    ...f,
    entries: f.entries.map((e) => {
      if (!e || typeof e !== 'object' || Array.isArray(e)) return e;
      const ent = e as FeatureData;
      if (ent.type !== 'entries' || !ent.name || !ent.level) return e;
      return {
        _displayName: `Level ${ent.level}: ${ent._displayName || ent.name}`,
        ...ent,
      };
    }),
  };
}

/** The "Subclass Feature" the page adds at a level where a subclass has
 * features but the class has no feature granting them (js/classes.js
 * `_getFauxGainSubclassFeatureFeature`). */
export function fauxSubclassFeature(
  cls: ClassData,
  level: number,
): FeatureData {
  return {
    type: 'entries',
    name: 'Subclass Feature',
    source: cls.source,
    className: cls.name,
    classSource: cls.source,
    level,
    entries: [
      'Depending on your choice of subclass, you may gain certain subclass features—or meet prerequisites for acquiring them—at this level.',
    ],
    gainSubclassFeature: true,
  };
}

/** The class table's proficiency bonus at a level: "+2". */
export const pbText = (level: number) => `+${Math.ceil(level / 4) + 1}`;

export { ordinalForm };
