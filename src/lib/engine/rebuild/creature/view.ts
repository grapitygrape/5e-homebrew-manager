// Generated copy of 5etools-rebuild src/creature/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature/view.ts — a creature as plain display data.
 *
 * Every output builds from a CreatureView, so the rules for what a stat
 * block shows live here once, in each style's page order. Header text and
 * entries keep their inline tags; each output decides how to render them.
 */
import { sourceNotes, type AltSource } from '../core/footer.ts';
import type { Entry } from '../core/types.ts';
import {
  creatureSections,
  creatureVariants,
  type CreatureSection,
} from './entries.ts';
import {
  abilityScores,
  acText,
  challengeText,
  environmentText,
  gearText,
  hpText,
  immunitiesCombined,
  initiativeText,
  languagesText,
  pbText,
  resistText,
  resourceText,
  saveText,
  savesText,
  sensesText,
  sizeTypeAlignment,
  skillsText,
  speedText,
  toolsText,
  treasureText,
  vulnerableText,
  type AbilityCell,
  type CreatureData,
  type CreatureStyle,
} from './format.ts';
import { fullCondImm, fullImmRes, type ImmResValue } from '../core/immres.ts';

export interface CreatureLine {
  /** What it is: "ac", "hp", "speed", "resource", "challenge", … */
  key: string;
  /** "Armor Class" or "AC", as the style labels it. */
  label: string;
  text: string;
}

export interface CreatureView {
  name: string;
  source: string;
  page?: number;
  style: CreatureStyle;
  /** Plain facts, for data attributes and frontmatter. */
  facts: {
    cr?: string;
    size: string[];
    type?: string;
    isNamedCreature: boolean;
    /** A `_versions` entry of another creature. */
    isVersion: boolean;
  };
  /** "Medium Humanoid (Elf), Chaotic Evil": the italic line. */
  sizeTypeAlignment: string;
  /** AC (and the "one" page's initiative), HP, resources, speed. */
  head: CreatureLine[];
  abilities: AbilityCell[];
  /** "{@b Str., Dex.} …" for scores that are text: before the cells in
   * classic, after them in one. */
  abilitiesSpecial: string[];
  /** Saves to languages, then challenge (and the classic proficiency bonus). */
  stats: CreatureLine[];
  sections: CreatureSection[];
  /** Variant insets after the sections. */
  variants: Entry[];
  /** The creature's `footer` entries. */
  footer: Entry[];
  /** "Summoned By", "Habitat"/"Environment", "Treasure". */
  extras: CreatureLine[];
  /** "Additional information from …" and the like, beside the source. */
  sourceNotes: string[];
}

export interface CreatureViewOptions {
  style: CreatureStyle;
  /** The creature's legendary group, from the resolver's `legendaryGroup`. */
  legendaryGroup?: Record<string, unknown> | null;
}

const line = (key: string, label: string, text: string): CreatureLine[] =>
  text ? [{ key, label, text }] : [];

/** `mon`: a record from `resolveCreatures` / `resolveBrewCreatures`. */
export function toCreatureView(
  mon: CreatureData,
  { style, legendaryGroup }: CreatureViewOptions,
): CreatureView {
  const classic = style === 'classic';
  const hp = mon.hp as { isTemporary?: boolean } | undefined;
  const hpLabel = classic
    ? hp?.isTemporary
      ? 'Temporary Hit Points'
      : 'Hit Points'
    : hp?.isTemporary
      ? 'Temp HP'
      : 'HP';
  const resources = (
    (mon.resource as { name: string; value?: number; formula?: string }[]) ?? []
  ).map((r) => ({ key: 'resource', label: r.name, text: resourceText(r) }));

  const head: CreatureLine[] = [
    { key: 'ac', label: classic ? 'Armor Class' : 'AC', text: acText(mon.ac) },
    ...(classic
      ? []
      : [
          { key: 'initiative', label: 'Initiative', text: initiativeText(mon) },
        ]),
    { key: 'hp', label: hpLabel, text: hpText(mon.hp as never) },
    ...resources,
    { key: 'speed', label: 'Speed', text: speedText(mon, style) },
  ];

  const save = mon.save as Record<string, string> | undefined;
  const imm = (prop: string) => mon[prop] as ImmResValue[] | undefined;
  const stats: CreatureLine[] = [
    ...line(
      'save',
      'Saving Throws',
      classic
        ? save
          ? savesText(mon)
          : ''
        : save?.special
          ? saveText('special', save.special)
          : '',
    ),
    ...line('skill', 'Skills', skillsText(mon)),
    ...(classic && mon.initiative
      ? line('initiative', 'Initiative', initiativeText(mon))
      : []),
    ...line('tool', 'Tools', toolsText(mon, style)),
    ...line(
      'vulnerable',
      classic ? 'Damage Vulnerabilities' : 'Vulnerabilities',
      vulnerableText(mon, style),
    ),
    ...line(
      'resist',
      classic ? 'Damage Resistances' : 'Resistances',
      resistText(mon, style),
    ),
    ...(classic
      ? [
          ...line('immune', 'Damage Immunities', fullImmRes(imm('immune'))),
          ...line(
            'conditionImmune',
            'Condition Immunities',
            fullCondImm(imm('conditionImmune')),
          ),
        ]
      : [
          ...line('immune', 'Immunities', immunitiesCombined(mon)),
          ...line('gear', 'Gear', gearText(mon)),
        ]),
    ...line('senses', 'Senses', sensesText(mon, style)),
    { key: 'languages', label: 'Languages', text: languagesText(mon, style) },
    {
      key: 'challenge',
      label: classic ? 'Challenge' : 'CR',
      text: challengeText(mon, style),
    },
    ...(classic ? line('pb', 'Proficiency Bonus', pbText(mon)) : []),
  ];

  const { cells, special } = abilityScores(mon, style);

  const extras: CreatureLine[] = [
    ...(mon.summonedBySpell
      ? line('summonedBy', 'Summoned By:', `{@spell ${mon.summonedBySpell}}`)
      : []),
    ...line(
      'environment',
      classic ? 'Environment:' : 'Habitat:',
      environmentText(mon),
    ),
    ...line('treasure', 'Treasure:', treasureText(mon)),
  ];

  const group = legendaryGroup ?? undefined;
  // The page adds variant sources and the legendary group's to the
  // creature's own "Additional information from".
  const additional: AltSource[] = [
    ...((mon.additionalSources as AltSource[] | undefined) ?? []),
    ...((mon.variant as { source?: string; page?: number }[] | undefined) ?? [])
      .filter((v) => v.source)
      .map((v) => ({ source: v.source!, page: v.page })),
    ...(group && group.source !== mon.source
      ? [
          {
            source: group.source as string,
            page: group.page as number | undefined,
          },
        ]
      : []),
    ...((group?.additionalSources as AltSource[] | undefined) ?? []),
  ];

  const cr = mon.cr as string | { cr?: string } | undefined;
  const type = mon.type as string | { type?: unknown } | undefined;
  const mainType = typeof type === 'string' ? type : type?.type;
  return {
    name: (mon._displayName as string | undefined) || mon.name,
    source: mon.source,
    page: mon.page,
    style,
    facts: {
      cr: typeof cr === 'object' ? cr?.cr : cr,
      size: mon.size ? [mon.size].flat().map(String) : [],
      ...(typeof mainType === 'string' ? { type: mainType } : {}),
      isNamedCreature: !!mon.isNamedCreature,
      isVersion: !!mon._versionBase_isVersion,
    },
    sizeTypeAlignment: sizeTypeAlignment(mon),
    head,
    abilities: cells,
    abilitiesSpecial: special,
    stats,
    sections: creatureSections(mon, style, group),
    variants: creatureVariants(mon),
    footer: (mon.footer as Entry[] | undefined) ?? [],
    extras,
    sourceNotes: sourceNotes(
      {
        additionalSources: additional.length ? additional : undefined,
        otherSources: mon.otherSources,
        referenceSources: mon.referenceSources,
        externalSources: mon.externalSources,
        reprintedAs: mon.reprintedAs,
        srd: mon.srd,
        srd52: mon.srd52,
      },
      { tag: 'creature' },
    ),
  };
}
