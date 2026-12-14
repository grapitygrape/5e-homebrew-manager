// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/creature.ts — a site creature as a dnd5e NPC actor.
 *
 * INTENT
 *   The actor's own data, the way dnd5e's monster compendium (actors24)
 *   writes it: ability scores with the saves and skills it is proficient in
 *   (expertise where the bonus says so), Armor Class (natural armor, else a
 *   flat value), Hit Points with their formula, speeds, senses, damage and
 *   condition immunities, languages and telepathy, size, type, alignment and
 *   Challenge Rating, and legendary actions. What doesn't map to a key is
 *   kept as the record prints it, in the matching `custom` field.
 *
 *   Its traits and actions are embedded items (creature-items.ts).
 *
 *   Its spellcasting is a feature that casts linked spells, or carries
 *   copies (creature-spellcasting.ts).
 *
 *   Its gear links to the world's compendia (creature-gear.ts).
 */
import type { Entity } from '../entity.ts';
import {
  ABILITIES,
  readCreature,
  type CreatureReading,
} from '../read/creature.ts';
import { slugify } from '../read/class.ts';
import { readFeatures } from '../read/creature-feature.ts';
import { featureItems } from './creature-items.ts';
import { readSpellcasting } from '../read/creature-spellcasting.ts';
import { spellcastingItems } from './creature-spellcasting.ts';
import { gearItems } from './creature-gear.ts';
import { stableId } from './ids.ts';
import { FLAG_SCOPE } from './spell.ts';
import { SKILLS } from './traits.ts';
import type { ExportedDocument, FoundryExportContext } from './types.ts';

const SIZE: Record<string, string> = {
  T: 'tiny',
  S: 'sm',
  M: 'med',
  L: 'lg',
  H: 'huge',
  G: 'grg',
};

/** A token's squares by size. */
const TOKEN: Record<string, number> = {
  tiny: 0.5,
  sm: 1,
  med: 1,
  lg: 2,
  huge: 3,
  grg: 4,
};

/** Language names as dnd5e's keys (CONFIG.DND5E.languages). */
const LANGUAGES: Record<string, string> = {
  common: 'common',
  'common sign language': 'sign',
  dwarvish: 'dwarvish',
  elvish: 'elvish',
  giant: 'giant',
  gnomish: 'gnomish',
  goblin: 'goblin',
  halfling: 'halfling',
  orc: 'orc',
  abyssal: 'abyssal',
  celestial: 'celestial',
  'deep speech': 'deep',
  draconic: 'draconic',
  infernal: 'infernal',
  primordial: 'primordial',
  aquan: 'aquan',
  auran: 'auran',
  ignan: 'ignan',
  terran: 'terran',
  sylvan: 'sylvan',
  undercommon: 'undercommon',
  druidic: 'druidic',
  "thieves' cant": 'cant',
  gnoll: 'gnoll',
  aarakocra: 'aarakocra',
  gith: 'gith',
};

const BYPASS: Record<string, string> = {
  magical: 'mgc',
  adamantine: 'ada',
  silvered: 'sil',
};

const mod = (score: number) => Math.floor((score - 10) / 2);
const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);

/** "Primordial (Auran, Terran)" → auran, terran. */
function languageKeys(name: string): string[] {
  // Every language: dnd5e's two categories, as its own compendium has it.
  if (name.toLowerCase() === 'all') return ['standard', 'exotic'];
  const m = /^(.+?)\s*\((.+)\)$/.exec(name);
  if (m && m[1].toLowerCase() === 'primordial')
    return m[2].split(',').map((d) => LANGUAGES[d.trim().toLowerCase()] ?? '');
  return [LANGUAGES[name.toLowerCase()] ?? ''];
}

function damage(t: CreatureReading['immune'], custom: string[] = []) {
  return {
    value: t.types,
    bypasses: t.bypasses.map((b) => BYPASS[b]).filter(Boolean),
    custom: [...t.custom, ...custom].join('; '),
  };
}

function typeData(r: CreatureReading, notes: string[]) {
  const tags = r.type.tags.map((t) =>
    t.replace(/\b\w/g, (c) => c.toUpperCase()),
  );
  const out = {
    value: r.type.value.toLowerCase(),
    subtype: tags.join(', '),
    swarm: r.type.swarm ? (SIZE[r.type.swarm] ?? '') : '',
    custom: '',
  };
  if (r.type.choose.length) {
    out.value = 'custom';
    out.custom = r.type.choose
      .map((c) => c[0].toUpperCase() + c.slice(1))
      .join(' or ');
    notes.push(`its type is a choice (${out.custom})`);
  }
  return out;
}

export function creatureToFoundry(
  rec: Entity,
  ctx: FoundryExportContext,
): ExportedDocument {
  const r = readCreature(rec);
  const id = stableId(`monster:${r.source}:${r.name}`);
  const notes = [...r.notes];
  if (r.size.length > 1)
    notes.push(`it can be ${r.size.join(' or ')}: the largest is used`);
  const size =
    SIZE[
      [...r.size]
        .sort((a, b) => 'TSMLHG'.indexOf(a) - 'TSMLHG'.indexOf(b))
        .at(-1) ?? 'M'
    ] ?? 'med';

  const abilities = Object.fromEntries(
    ABILITIES.map((a) => {
      const save = r.saves[a];
      const extra = save == null ? 0 : save - (mod(r.abilities[a]) + r.pb);
      return [
        a,
        {
          value: r.abilities[a],
          proficient: save == null ? 0 : 1,
          ...(extra && { bonuses: { check: '', save: signed(extra) } }),
        },
      ];
    }),
  );

  const skills: Record<string, unknown> = {};
  for (const [name, bonus] of Object.entries(r.skills)) {
    const key = SKILLS[name];
    if (!key) {
      notes.push(`skill "${name}" has no dnd5e key`);
      continue;
    }
    const ability = SKILL_ABILITY[key];
    const over = bonus - mod(r.abilities[ability]);
    // Proficient or expertise, whichever the bonus reaches; the rest a bonus.
    const value = Math.max(0, Math.min(2, Math.floor(over / r.pb)));
    const extra = over - value * r.pb;
    skills[key] = {
      value,
      ...(extra && { bonuses: { check: signed(extra), passive: '' } }),
    };
  }

  const langs: string[] = [];
  const langCustom = [...r.languageNotes];
  for (const name of r.languages) {
    const keys = languageKeys(name);
    if (keys.every(Boolean)) langs.push(...keys);
    else langCustom.unshift(name);
  }

  const movement: Record<string, unknown> = {
    units: 'ft',
    hover: r.speed.hover,
  };
  for (const m of ['walk', 'fly', 'swim', 'climb', 'burrow'] as const)
    if (r.speed[m] != null) movement[m] = String(r.speed[m]);

  const ranges: Record<string, number> = {};
  for (const s of [
    'darkvision',
    'blindsight',
    'tremorsense',
    'truesight',
  ] as const)
    if (r.senses[s] != null) ranges[s] = r.senses[s]!;

  const ac =
    r.ac.value == null
      ? { calc: 'default' }
      : { calc: r.ac.natural ? 'natural' : 'flat', flat: r.ac.value };
  if (r.ac.value != null && r.ac.text && !r.ac.natural)
    notes.push(`its Armor Class (${r.ac.value}) comes from ${r.ac.text}`);
  if (r.hp.special) notes.push(`Hit Points: ${r.hp.special}`);
  const source = {
    book: ctx.source.abbreviation || ctx.source.json,
    page: r.page != null ? String(r.page) : '',
    custom: '',
    rules: ctx.rules,
    revision: 1,
    license: '',
  };
  const features = featureItems(id, r, readFeatures(rec), source, ctx);
  notes.push(...features.notes);
  const casting = spellcastingItems(
    id,
    r,
    (Array.isArray(rec.spellcasting) ? rec.spellcasting : [])
      .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
      .map(readSpellcasting),
    source,
    ctx,
  );
  notes.push(...casting.notes);
  const gear = gearItems(id, r, [...features.items, ...casting.items], ctx);
  notes.push(...gear.notes);
  const spells = Object.fromEntries(
    Object.entries(casting.actor.slots).map(([lv, n]) => [
      `spell${lv}`,
      { value: n, override: n },
    ]),
  );

  const data = {
    _id: id,
    name: r.name,
    type: 'npc',
    system: {
      identifier: slugify(r.name),
      abilities,
      skills,
      ...(Object.keys(spells).length && { spells }),
      attributes: {
        ac,
        hp: {
          value: r.hp.average,
          max: r.hp.average,
          formula: r.hp.formula,
        },
        init: {
          ability: '',
          bonus:
            r.initiativeProficiency === 2
              ? '@prof * 2'
              : r.initiativeProficiency === 1
                ? '@prof'
                : '',
        },
        movement,
        senses: { units: 'ft', ranges, special: r.senses.special.join('; ') },
        ...(casting.actor.ability && { spellcasting: casting.actor.ability }),
        ...(casting.actor.casterLevel && {
          spell: { level: casting.actor.casterLevel },
        }),
      },
      details: {
        alignment: r.alignment,
        cr: r.cr,
        type: typeData(r, notes),
        biography: { value: '', public: '' },
      },
      traits: {
        size,
        di: damage(r.immune),
        dr: damage(r.resist),
        dv: damage(r.vulnerable),
        ci: {
          value: r.conditionImmune.conditions,
          custom: r.conditionImmune.custom.join('; '),
        },
        languages: {
          value: [...new Set(langs)],
          custom: langCustom.join('; '),
          communication: r.telepathy
            ? {
                telepathy: {
                  value: r.telepathy.value,
                  units: r.telepathy.units,
                },
              }
            : {},
        },
      },
      resources: {
        legact: { max: r.legendaryActions, spent: 0 },
        legres: { max: features.legendaryResistance, spent: 0 },
      },
      source,
    },
    prototypeToken: {
      name: r.name,
      width: TOKEN[size] ?? 1,
      height: TOKEN[size] ?? 1,
    },
    items: gear.items,
    effects: [],
    flags: {
      [FLAG_SCOPE]: { source: r.source, name: r.name, exporter: 'monster@1' },
    },
  };
  return { name: r.name, data, notes };
}

/** Each skill key's ability (CONFIG.DND5E.skills). */
const SKILL_ABILITY: Record<string, (typeof ABILITIES)[number]> = {
  acr: 'dex',
  ani: 'wis',
  arc: 'int',
  ath: 'str',
  dec: 'cha',
  his: 'int',
  ins: 'wis',
  itm: 'cha',
  inv: 'int',
  med: 'wis',
  nat: 'int',
  prc: 'wis',
  prf: 'cha',
  per: 'cha',
  rel: 'int',
  slt: 'dex',
  ste: 'dex',
  sur: 'wis',
};
