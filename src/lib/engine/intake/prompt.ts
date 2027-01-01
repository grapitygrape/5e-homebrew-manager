/**
 * engine/intake/prompt.ts — one call's prompt (docs/intake/PROMPTS.md
 * section 7): rules, shapes, enums, the kind's guide, examples, CONTEXT,
 * RECORDS, in that order. Everything before CONTEXT is fixed for a kind and
 * a dnd5e version, so a provider's prompt cache keeps it.
 *
 * REUSE NOTES
 *   - Pure. The reference data (`IntakeReference`, from
 *     json-renderer/foundry/intake) is passed in, never fetched.
 *   - `callFileText` is the file an agent reads (the skill), `pastePrompt`
 *     the text a creator copies into a chat; both carry the same prompt.
 */
import { isObj, type Obj } from '../../util.ts';
import type { IntakeReference } from '../json-renderer/foundry/intake/types.ts';
import { slugify } from '../json-renderer/foundry/read/class.ts';
import { ratingInWords } from '../json-renderer/foundry/read/creature.ts';
import type { IntakeFamily, IntakeRecord } from './families.ts';
import { KIT_NAMES } from './plain.ts';
import { MODEL_GAP_KINDS, noteKind, type GateReason } from './gate.ts';
import { grantedSpells, readingOf, vehicleNumbers, type ExportReading, type RecordDoc } from './reading.ts';
import { untag } from './reply.ts';
import { ENCHANT, ENCHANT_KINDS, EXAMPLE_KIND, kindGuide, NATIVE_FIELDS, RULES, SHAPES } from './templates.ts';

/** Rough tokens: JSON-heavy text runs ~3.3 characters a token, prose ~4. */
export function estimateTokens(s: string): number {
  const marks = (s.match(/[{}[\]":,]/g) ?? []).length;
  return Math.round(s.length / (marks > s.length * 0.08 ? 3.3 : 4));
}

const fill = (s: string, refs: IntakeReference) =>
  s
    .replaceAll('{{DND5E_VERSION}}', refs.dnd5e)
    .replaceAll('{{FOUNDRY_VERSION}}', refs.foundry);

/** Tools whose id isn't their name. */
/** What a family of change keys takes, said only while dnd5e has the keys. */
const KEY_NOTES: [string, string][] = [
  ['.mode', 'keys ending in .mode take 1 (advantage) or -1 (disadvantage) with mode "add"; system.rolls.attack.mode is every attack the bearer makes, system.rolls.attack.<atk>.mode one kind, system.abilities.<abl>.attack.roll.mode those made with one ability; no key covers attacks made against the bearer'],
  ['system.traits.dr.value', 'traits.dr/di/dv.value take a damage type, traits.ci.value a status, with mode "add" (a creature that gets nothing from being invisible, as one that glows, has "invisible" there); resistance to nonmagical damage only: traits.dr.value bludgeoning, piercing and slashing, and traits.dr.bypasses "mgc" (and "sil" when silver gets through too); an immunity the same with traits.di; a minus takes one away, "loses its resistance to fire" is traits.dr.value "add", "-fire"'],
  ['system.skills.<skl>.value', 'system.skills.<skl>.value and system.tools.<tool>.value are proficiency: "1" proficient, "2" doubled, with mode "upgrade"; "proficient, or expertise if you already are" is mode "add", "1"; "your proficiency bonus is doubled" for one who has it is mode "multiply", "2", which gives nothing to one without it; system.abilities.<abl>.proficient "1" is a saving throw proficiency'],
  ['system.abilities.<abl>.value', 'system.abilities.<abl>.value: "your Strength is 21, no effect if it is higher" is mode "upgrade", "21"; "increases by 2, to a maximum of 20" is mode "upgrade", "min(@abilities.str.value + 2, 20)", which never lowers a higher score, and "add" would pass the maximum; "add", "2" is for a raise with no maximum. On an effect an activity applies, "replacement": "target" with it'],
  ['system.details.type.value', 'system.details.type.value takes a creature type, with mode "override"'],
  ['system.traits.size', 'system.traits.size: "one size larger" is mode "add", "1" ("-1" one smaller), so it fits a creature of any size; "becomes Large" is mode "override", "lg"'],
  ['system.attributes.movement.speeds.<move>', 'a speed equal to the walking speed is "@attributes.movement.speed", with mode "upgrade"; not for walk itself, where it still counts as 0 ("add" "10" there)'],
  ['token.light.bright', 'token.light.bright and token.light.dim are the light its token sheds, in feet, with mode "upgrade"; dim counts from the creature (bright 20 feet and dim for 20 more is dim "40")'],
  [
    'system.attributes.ac.formulas',
    `Armor Class is the best base (10 + Dexterity, the armor worn, each formula an effect adds), plus the shield and every bonus:
    "your AC equals 18", "becomes 13 + your Dexterity modifier", "your base AC is 15" set a base: system.attributes.ac.formulas, mode "add", value {"formula": "18"} or {"formula": "13 + @abilities.dex.mod"}, with "armored": false if it only counts without armor, "shielded": false if without a shield;
    "+1 to AC": system.attributes.ac.bonus, "add";
    "your AC can't be lower than 16": system.attributes.ac.min, "upgrade", a floor under the total that a shield doesn't raise, so never for "equals" or "becomes";
    "your AC is 20 and nothing changes it": system.attributes.ac.override, "override", where neither a shield nor a bonus counts`,
  ],
  ['system.traits.dm.amount.<damage>', 'system.traits.dm.amount.<damage> changes the damage taken: "-3" takes 3 less'],
  ['system.attributes.encumbrance.multipliers.overall', 'system.attributes.encumbrance.multipliers.overall is what it can carry: "carrying capacity is doubled" is mode "multiply", "2"'],
  ['system.skills.<skl>.roll.min', 'keys ending in .min are the lowest the d20 counts as, with mode "override": "treat a roll of 9 or lower on Deception checks as a 10" is system.skills.dec.roll.min "10"'],
  ['flags.dnd5e.powerfulBuild', 'flags.dnd5e.… are traits dnd5e plays out itself, with mode "override", "true": powerfulBuild (counts as one size larger for what it can carry, push, drag or lift), halflingLucky (rolls a 1 on any attack, check or save again, once), reliableTalent (a 9 or lower counts as 10 on every check it is proficient in), jackOfAllTrades (half its proficiency bonus on checks it lacks proficiency in), tavernBrawlerFeat (proficient with improvised weapons), ignoreArmorSpeedReduction (no slower in armor too heavy for it), halflingNimbleness (moves through the space of a creature one size larger or more). Only when the text gives that benefit, not a narrower one'],
  ['flags.dnd5e.weaponCriticalThreshold', 'flags.dnd5e.weaponCriticalThreshold and .spellCriticalThreshold: its weapon or its spell attacks are critical hits on this roll or higher, "your weapon attacks score a critical hit on a 19 or 20" is mode "downgrade", "19" (for one item or one button, the threshold on that attack instead); flags.dnd5e.meleeCriticalDamageDice, "add" "1": one more of the weapon\'s dice on a critical hit in melee'],
];

/** The old way to write a base or a fixed Armor Class: still taken, no longer offered. */
const OLD_KEYS = ['system.attributes.ac.calc', 'system.attributes.ac.formula', 'system.attributes.ac.flat'];

/** What an enchantment changes on an item, each said only while dnd5e has the key. */
const ITEM_KEY_NOTES: [string, string][] = [
  ['name', 'name, "override": "Honed {}" ({} is the name it has)'],
  ['system.description.value', 'system.description.value, "override": "{}<p>What it does, for what no key says.</p>"'],
  ['system.properties', 'system.properties, "add": one property; "mgc" makes the item magical, "-hvy" takes heavy away'],
  ['system.magicalBonus', 'system.magicalBonus, "upgrade": "1", a magic bonus to attack and damage rolls (a weapon, ammunition); system.armor.magicalBonus, "upgrade": to AC (armor, a shield). dnd5e counts either only on a magic item, so add "mgc" beside it'],
  ['system.range.value', 'system.range.value and system.range.long, a weapon\'s: "multiply" "0.5" on both for "its range is halved", "override" "20" and "60" for a range it gets (thrown, with "add" "thr" to system.properties)'],
  ['system.attunement', 'system.attunement, "override": "required", when what the item gives needs attunement to the changed one'],
  ['activities[attack].attack.bonus', 'activities[attack].attack.bonus, "add": to attack rolls alone; system.damage.bonus, "add": to damage rolls alone; system.armor.value, "add": to AC; none of them needs "mgc"'],
  ['system.proficient', 'system.proficient, "override": "1", when who holds the weapon or armor counts as proficient with it'],
  ['system.damage.parts', 'system.damage.parts, "add": extra damage on each hit, the value a DAMAGE. Ammunition has no attack to add it to: set its system.damage.base.number, .denomination and .types, "override"'],
  ['system.damage.base.types', 'system.damage.base.types, "override": the weapon\'s own damage becomes this type ("add": or this type)'],
  ['activities[attack].attack.critical.threshold', 'activities[attack].attack.critical.threshold, "downgrade": "19"; activities[attack].damage.critical.bonus, "add": more damage on a critical hit'],
];

/** The ENUMS and KEYS block, from the reference data. */
export function enumBlock(refs: IntakeReference): string {
  const e = refs.enums;
  // The ones the brew schema takes beside the conditions.
  const statuses = e.statuses.filter((s) =>
    ['coverHalf', 'coverThreeQuarters', 'dodging', 'ethereal', 'hiding', 'marked', 'flying'].includes(s),
  );
  return [
    'ENUMS',
    `ability: ${e.abilities.slice(0, 6).join(' ')}`,
    `skill: ${e.skills.join(' ')}; tool: ${e.toolTypes.join(' ')} (a kind), or one tool: ${e.tools.map((t) => (KIT_NAMES[t] ? `${t} (${KIT_NAMES[t]})` : t)).join(' ')}`,
    `activation: ${e.activation.join(' ')}`,
    `consumption: ${e.consumption.join(' ')}`,
    `recovery: ${e.recovery.join(' ')} recharge (formula = lowest roll, "5")`,
    `damage: ${e.damage.join(' ')}; healing: ${e.healing.join(' ')}`,
    `status: ${[...e.conditions, ...statuses].filter((s) => !e.leveledConditions.includes(s)).join(' ')}. Not ${e.leveledConditions.join(', ')}: it is counted in levels, and an effect gives none. Say how many in the name of the button that causes it ("Drink (then 1 Exhaustion level)") and in leftOut: it is set on the sheet by hand`,
    `target: ${e.targets.join(' ')}; area: ${e.areas.join(' ')}`,
    `item subtype: consumable ${e.consumableTypes.join(' ')}; loot ${e.lootTypes.join(' ')}; equipment ${[...e.armor, ...e.miscEquipment].join(' ')}; weapon ${e.weaponTypes.join(' ')}`,
    `its own subtype: ammo ${e.ammoTypes.join(' ')} (a weapon offers only ammunition of its kind); poison ${e.poisonTypes.join(' ')}`,
    `property: ${e.properties.join(' ')}`,
    `weapon mastery: ${e.masteries.join(' ')}`,
    `creature type: ${e.creatureTypes.join(' ')}; size: ${e.sizes.join(' ')}`,
    `KEYS (an effect change on the actor; <abl> ability, <skl> skill, <tool> one tool, <damage> damage, <move> ${e.movement.filter((m) => m !== 'jump').join('|')}, <sense> ${e.senses.join('|')}, <atk> mwak|rwak|msak|rsak): ${refs.keys.filter((k) => !OLD_KEYS.includes(k)).join(' ')}`,
    ...KEY_NOTES.filter(([k]) => refs.keys.some((x) => x.endsWith(k))).map(([, note]) => `  ${note}.`),
  ].join('\n');
}

/** The ITEM KEYS block: an enchantment's change keys, each with its use. */
const itemKeyBlock = (refs: IntakeReference): string =>
  ['ITEM KEYS', ...ITEM_KEY_NOTES.filter(([k]) => refs.itemKeys.includes(k)).map(([, note]) => `  ${note}.`)].join('\n');

/** The kinds whose buttons may spend another feature's uses. */
const POOL_KINDS: ReadonlySet<string> = new Set(['feature', 'feat', 'reward', 'charoption', 'species', 'background']);
const poolBlock = (refs: IntakeReference): string => {
  // The name only where the identifier doesn't say it: "monks-focus (Ki)".
  const listed = (rules: '2014' | '2024') =>
    Object.entries(refs.pools[rules]).map(([id, name]) => (slugify(name) === id ? id : `${id} (${name})`)).join(', ');
  return `POOLS (dnd5e's own class features with uses, as a "target": "feat:<identifier>"): 2014 rules ${listed('2014')}; 2024 rules ${listed('2024')}`;
};

/** The kinds a character has beside its class, and what they may roll of it. */
const SCALE_KINDS: ReadonlySet<string> = new Set(['feature', 'feat', 'item']);
const scaleBlock = (refs: IntakeReference): string => {
  const listed = (rules: '2014' | '2024') =>
    Object.entries(refs.scales[rules]).flatMap(([cls, own]) => Object.entries(own).map(([id, steps]) => `@scale.${cls}.${id} (${steps})`)).join(', ');
  return `CLASS SCALES (what dnd5e's own classes have by level, for anything that uses one: "level:value", from that level on). A die alone, as "d8", is one roll of it: a Bardic Inspiration die is "@scale.bard.inspiration", three rolls of a Martial Arts die "3@scale.monk.die.die" (".die" is the size without the number). In a DAMAGE: { custom: { enabled: true, formula: "3@scale.monk.die.die" }, types: [...] }. 2014 rules: ${listed('2014')}; 2024 rules: ${listed('2024')}`;
};

/** dnd5e's own classes' scale values, as a formula names them. */
export const classScales = (refs: IntakeReference, rules: string): string[] =>
  Object.entries(refs.scales[rules === '2014' ? '2014' : '2024']).flatMap(([cls, own]) => Object.keys(own).map((id) => `@scale.${cls}.${id}`));

/** The part of a prompt that is the same for every call of a kind. */
export function fixedParts(kind: string, refs: IntakeReference): Record<string, string> {
  const examples = refs.examples[EXAMPLE_KIND[kind] ?? 'feature'] ?? [];
  const enchants = ENCHANT_KINDS.has(kind);
  return {
    rules: fill(RULES, refs),
    shapes: fill(enchants ? SHAPES : SHAPES.replace(' | enchant', ''), refs),
    enums: enumBlock(refs),
    ...(enchants ? { enchant: `${ENCHANT}\n${itemKeyBlock(refs)}` } : {}),
    kind: fill(kindGuide(kind), refs),
    ...(POOL_KINDS.has(kind) ? { pools: poolBlock(refs) } : {}),
    ...(SCALE_KINDS.has(kind) ? { scales: scaleBlock(refs) } : {}),
    examples: `EXAMPLES (dnd5e's own 2024 documents, defaults left out)\n${examples
      .map((x) => JSON.stringify(x))
      .join('\n')}`,
  };
}

// ---- CONTEXT -----------------------------------------------------------------

/** The `@scale.<owner>.<id>` names a class or subclass document defines. */
export function scaleNames(doc: RecordDoc | undefined): string[] {
  return scaleValues(doc).map((s) => s.split(' ')[0]);
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const mod = (n: unknown) => {
  const m = Math.floor((Number(n) - 10) / 2);
  return Number.isFinite(m) ? (m >= 0 ? `+${m}` : String(m)) : '?';
};

/** `@scale.<owner>.<id>` with its steps, for each ScaleValue on a document. */
export function scaleValues(doc: RecordDoc | undefined): string[] {
  const s = doc && isObj(doc.data.system) ? doc.data.system : undefined;
  if (!s) return [];
  const owner = str(s.identifier);
  const adv = isObj(s.advancement) ? Object.values(s.advancement) : [];
  return adv
    .filter((a): a is Obj => isObj(a) && a.type === 'ScaleValue')
    .map((a) => {
      const c = isObj(a.configuration) ? a.configuration : {};
      const scale = isObj(c.scale)
        ? Object.entries(c.scale)
            .map(([lvl, v]) => {
              const x = isObj(v) ? (v.value ?? (v.faces ? `${v.number == null ? '' : String(v.number)}d${String(v.faces)}` : '')) : v;
              return `${lvl}:${String(x)}`;
            })
            .join(' ')
        : '';
      return `@scale.${owner}.${str(c.identifier)} (${str(c.type)}${scale ? `; ${scale}` : ''})`;
    });
}

/** The class and subclass documents of the file. */
export const classDocs = (reading: ExportReading): RecordDoc[] =>
  [...new Set(reading.byRecord.values())].filter((d) => d.data.type === 'class' || d.data.type === 'subclass');

/** dnd5e's own classes without a spellcasting ability; a subclass may bring one. */
const NO_CASTERS: ReadonlySet<string> = new Set(['barbarian', 'fighter', 'monk', 'rogue']);

/** False when the class or subclass a record is for surely casts no spells: then "spellcasting" is a DC without an ability. */
export function mayCast(brew: Obj, record: Obj): boolean {
  const all = (k: string) => (Array.isArray(brew[k]) ? (brew[k] as unknown[]) : []).filter(isObj);
  const same = (a: unknown, b: unknown) => str(a).toLowerCase() === str(b).toLowerCase();
  const casts = (className: string, subclass: string): boolean => {
    const subs = all('subclass').filter((s) => same(s.className, className) && (same(s.shortName, subclass) || same(s.name, subclass)));
    if (subs.some((s) => s.spellcastingAbility || s.casterProgression || s.additionalSpells)) return true;
    // A subclass from another book may cast.
    if (subclass && !subs.length) return true;
    const own = all('class').find((c) => same(c.name, className));
    return own ? !!(own.spellcastingAbility || own.casterProgression || own.cantripProgression || own.spellsKnownProgression) : !NO_CASTERS.has(className.toLowerCase());
  };
  if (str(record.className)) return casts(str(record.className), str(record.subclassShortName));
  // An option for one class says so in its prerequisite.
  const levels = (Array.isArray(record.prerequisite) ? record.prerequisite : []).filter(isObj).map((p) => p.level).filter(isObj);
  if (!levels.length) return true;
  return levels.some((l) => {
    const sub = isObj(l.subclass) ? str(l.subclass.shortName) || str(l.subclass.name) : '';
    const cls = isObj(l.class) ? str(l.class.name) : str(all('subclass').find((s) => same(s.shortName, sub) || same(s.name, sub))?.className);
    return !cls || casts(cls, sub);
  });
}

/** The file's optional features by type, for a class or subclass that lets the player pick some: "WK (24): Blue Wick, …". */
function optionTypes(brew: Obj): string[] {
  const by = new Map<string, string[]>();
  for (const r of (Array.isArray(brew.optionalfeature) ? brew.optionalfeature : []).filter(isObj))
    for (const t of Array.isArray(r.featureType) ? r.featureType : []) by.set(str(t), [...(by.get(str(t)) ?? []), str(r.name)]);
  return [...by].map(([t, names]) => `"${t}" (${names.length}): ${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''}`);
}

/**
 * The types of options the family's records name (a link, a list, or an option
 * that asks for this class) and that nothing in the file offers a player.
 */
export function optionsNotOffered(family: IntakeFamily, brew: Obj): string[] {
  const all = (k: string) => (Array.isArray(brew[k]) ? brew[k] : []).filter(isObj);
  const low = (v: unknown) => str(v).toLowerCase();
  const typesOf = (r: Obj) => (Array.isArray(r.featureType) ? r.featureType.map(str) : []);
  const options = all('optionalfeature');
  const offered = new Set(
    [...all('class'), ...all('subclass')].flatMap((c) => (Array.isArray(c.optionalfeatureProgression) ? c.optionalfeatureProgression : []).filter(isObj).flatMap(typesOf).map(low)),
  );
  const listed = new Set([...JSON.stringify([all('classFeature'), all('subclassFeature')]).matchAll(/"optionalfeature":"([^"|]+)/g)].map((m) => low(m[1])));
  const text = JSON.stringify(family.records.map((r) => r.text));
  const linked = new Set([...text.matchAll(/feature ?type=([^|}"]+)/gi)].flatMap((m) => m[1].split(';').map((t) => low(t.trim()))));
  const { className } = family.meta;
  const sub = family.records.find((r) => r.parent)?.key.prop === 'subclass' ? family.records.find((r) => r.parent)!.key.name : undefined;
  const asks = (r: Obj): boolean =>
    (Array.isArray(r.prerequisite) ? r.prerequisite : []).filter(isObj).some((p) => {
      const l = isObj(p.level) ? p.level : {};
      const of = isObj(l.subclass) ? low(l.subclass.name) : undefined;
      return isObj(l.class) && low(l.class.name) === low(className) && of === (sub === undefined ? undefined : low(sub));
    });
  return [...new Set(options.flatMap(typesOf))].filter((t) => {
    const of = options.filter((r) => typesOf(r).includes(t));
    return !offered.has(low(t)) && !of.some((r) => listed.has(low(r.name))) && (linked.has(low(t)) || of.some(asks));
  });
}

/** The CONTEXT block for a call's families. */
export function familyContext(
  family: IntakeFamily,
  brew: Obj,
  reading: ExportReading,
): string {
  const lines: string[] = [];
  const parent = family.records.find((r) => r.parent);
  const parentDoc = parent ? reading.byRecord.get(parent.id) : undefined;
  if (family.id.startsWith('class:') || family.id.startsWith('subclass:')) {
    const m = family.meta;
    const cls = (Array.isArray(brew.class) ? brew.class : []).find(
      (c): c is Obj => isObj(c) && str(c.name) === m.className && str(c.source) === m.classSource,
    );
    const classDoc = [...reading.byRecord.values()].find(
      (d) => d.data.type === 'class' && isObj(d.data.system) && cls && d.data.name === cls.name,
    );
    const classId = classDoc && isObj(classDoc.data.system) ? str(classDoc.data.system.identifier) : '';
    lines.push(
      `class: ${m.className ?? '?'} (identifier "${classId || (m.className ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}"${cls ? `, spellcasting ability ${str(cls.spellcastingAbility) || 'none'}` : mayCast({}, { className: m.className }) ? ', a class from another book' : ', a class from another book, spellcasting ability none'})`,
    );
    const classScales = scaleValues(classDoc);
    if (classScales.length) lines.push(`class scale values: ${classScales.join('; ')}`);
    if (family.id.startsWith('subclass:')) {
      const sid = parentDoc && isObj(parentDoc.data.system) ? str(parentDoc.data.system.identifier) : '';
      lines.push(`subclass: ${parent?.key.name ?? '?'} (identifier "${sid}")`);
      const subScales = scaleValues(parentDoc);
      if (subScales.length) lines.push(`subclass scale values: ${subScales.join('; ')}`);
    }
    const feats = family.records
      .filter((r) => !r.parent)
      .map((r) => {
        const holder = r.within ? family.records.find((x) => x.id === r.within)?.key.name : undefined;
        return `${r.key.name} (level ${String(r.key.level ?? '?')}${holder ? `, part of ${holder}` : ''}${idOf(reading.byRecord.get(r.within ?? r.id))})`;
      });
    lines.push(`its features: ${feats.join('; ')}`);
    const options = optionTypes(brew);
    if (options.length) lines.push(`OPTIONS TO PICK in this file, by "featureType": ${options.join('; ')}`);
    const open = optionsNotOffered(family, brew);
    if (open.length) lines.push(`nothing in the file offers these yet, and this ${parent?.key.prop === 'subclass' ? 'subclass' : 'class'} names them, so it needs an "optionalfeatureProgression" for them: ${open.map((t) => `"${t}"`).join(', ')}`);
    const spells = grantedSpells(parentDoc, reading.names);
    if (spells.length)
      lines.push(`spells its own document already puts on the sheet, prepared (a feature that only teaches them needs nothing for them, and a second way to cast one goes on the feature only when its text gives a use or a cost these lack): ${spells.join('; ')}`);
  } else if (family.kind === 'species') {
    const traits = family.records.filter((r) => !r.parent && reading.byRecord.get(r.sharedWith ?? r.id)).map((r) => r.key.name);
    lines.push(`species: ${family.meta.raceName ?? '?'}; traits and lineages (each its own item): ${traits.join(', ')}`);
    if (parentDoc) {
      const r = readingOf(parentDoc, reading.names);
      if (Array.isArray(r.advancement)) lines.push(`its advancement: ${(r.advancement as string[]).join(' | ')}`);
    }
    if (family.base)
      lines.push(
        `it is a subrace of ${str(family.base.name)}, whose traits and fields it has too. Its own record (prop "subrace") is the species record here and takes the fields of "race": its skills and languages come on top of the race's, any other field takes the place of the race's, and one the race has already isn't missing`,
        `the race, to read with it (this request isn't about it: give no record for it or its traits): ${JSON.stringify(family.base)}`,
      );
  } else if (family.kind === 'creature') {
    const t = parent?.text ?? {};
    const abl = ['str', 'dex', 'con', 'int', 'wis', 'cha'].map((a) => `${a} ${mod(t[a])}`).join(', ');
    const cr = isObj(t.cr) ? str(t.cr.cr) : str(t.cr);
    lines.push(`creature: ${family.meta.monsterName} (CR ${cr || '?'}; ${abl})`);
    const stat: Obj = {};
    for (const k of ['size', 'type', 'ac', 'hp', 'speed', 'save', 'skill', 'senses', 'immune', 'resist', 'conditionImmune', 'spellcasting', 'summonedBySpell', 'summonedByClass'])
      if (t[k] !== undefined) stat[k] = t[k];
    lines.push(`statblock: ${JSON.stringify(stat)}`);
    lines.push(`its traits and actions: ${family.records.filter((r) => !r.parent).map((r) => `${r.key.name} (${r.key.prop})`).join('; ')}`);
  } else if (family.kind === 'vehicle' && parent) {
    const t = parent.text;
    lines.push(`vehicle: ${family.meta.monsterName}`);
    const stat: Obj = {};
    for (const k of ['vehicleType', 'size', 'hull', 'ac', 'hp', 'speed', 'capCrew', 'capCreature', 'capPassenger', 'immune', 'resist', 'conditionImmune']) if (t[k] !== undefined) stat[k] = t[k];
    lines.push(`its fields: ${JSON.stringify(stat)}`);
    if (parentDoc) lines.push(`its sheet now: ${JSON.stringify(vehicleNumbers(parentDoc.data))}`);
    lines.push(`its parts: ${family.records.filter((r) => !r.parent).map((r) => `${r.key.name} (${r.key.prop}${r.text.mounted ? ', mounted on it' : ''})`).join('; ') || 'none'}`);
  } else if (family.kind === 'item') {
    const conds = (Array.isArray(brew.condition) ? brew.condition : []).filter(isObj).map((c) => str(c.name));
    if (conds.length)
      lines.push(`The file defines its own conditions (not dnd5e statuses; an effect may carry the name, without a status): ${conds.join(', ')}`);
  }
  return lines.length ? `CONTEXT\n${lines.join('\n')}` : '';
}

const plain = (v: unknown): string =>
  typeof v === 'string' ? untag(v) : Array.isArray(v) ? v.map(plain).filter(Boolean).join(' ') : isObj(v) ? [str(v.name), plain(v.entries ?? v.items ?? v.entry)].filter(Boolean).join(': ') : '';

const everyString = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(everyString) : isObj(v) ? Object.values(v).flatMap(everyString) : [];

/**
 * Whether prose says a condition's name as a condition, untagged: a creature
 * "is dazed", "has the Dazed condition", or the name with its capital inside
 * a sentence ("it gains Valor"). "Burning oil" at a sentence's start isn't one.
 */
function saysCondition(prose: string, name: string): boolean {
  const n = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (
    new RegExp(`\\b(?:is|are|be|being|becomes?|became|has|have|gains?)(?: also| the)? ${n}\\b`, 'i').test(prose) ||
    new RegExp(`\\b${n} condition\\b`, 'i').test(prose) ||
    new RegExp(`[a-z,;] ${name.replace(/^./, (c) => c.toUpperCase()).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(prose)
  );
}

/** The conditions a brew defines that a record's text tags or names, the
 * rewards (a curse, a boon) it tags, and the ones their own definitions tag. */
export function namedConditions(text: Obj, brew: Obj): Obj[] {
  const out = new Set<Obj>();
  const prose = everyString(text.entries).map(untag).join(' \n');
  for (const c of Array.isArray(brew.condition) ? (brew.condition as unknown[]) : [])
    if (isObj(c) && str(c.name) && saysCondition(prose, str(c.name))) out.add(c);
  const read = (v: Obj) => {
    for (const [, prop, name, source] of JSON.stringify(v).matchAll(/\{@(condition|status|disease|reward) ([^|}]+)(?:\|([^|}]*))?/g))
      for (const c of Array.isArray(brew[prop]) ? (brew[prop] as unknown[]) : []) {
        if (!isObj(c) || out.has(c) || str(c.name).toLowerCase() !== name.trim().toLowerCase()) continue;
        if (source && str(c.source).toLowerCase() !== source.trim().toLowerCase()) continue;
        out.add(c);
        read(c);
      }
  };
  for (const c of [...out]) read(c);
  read(text);
  return [...out];
}

/** What the book's own conditions and rewards do, for the ones a call's texts name. */
export function conditionContext(texts: Obj[], brew: Obj): string {
  const defs = [...new Set(texts.flatMap((t) => namedConditions(t, brew)))];
  const rewards = new Set<unknown>(Array.isArray(brew.reward) ? brew.reward : []);
  const said = (head: string, list: Obj[], kind: (c: Obj) => string = () => ''): string[] =>
    list.length ? [`${head}:\n${list.map((c) => `${str(c.name)}${kind(c)}: ${plain(c.entries).slice(0, 900)}`).join('\n')}`] : [];
  return [
    ...said('CONDITIONS this book defines, that the records name', defs.filter((c) => !rewards.has(c))),
    // Having a cursed item is having its curse, so it works from the item. One given in play is a feature the GM hands out.
    ...said("REWARDS this book defines, that the records give (each is also a feature of its own in Foundry, linked from the text. When having the record is having the reward, as a cursed item its curse, put the effect on the record; one handed out later, or picked, stays that feature)", defs.filter((c) => rewards.has(c)), (c) => (str(c.type) ? ` (${str(c.type)})` : '')),
  ].join('\n\n');
}

/** A creature of the file, as a summon needs it. */
export interface OwnCreature {
  name: string;
  /** What a summon's `uuid` takes. */
  tag: string;
  /** The spell and the class its record says it is summoned by, "name|source" in lower case. */
  spell?: string;
  cls?: string;
  /** Armor Class and hit points its stat block gives in words ("12 + the level of the spell"). */
  ac?: string;
  hp?: string;
  /** Its Challenge Rating, when it is words no number can be read from. */
  cr?: string;
  /** What its document has for them. */
  acNow: number;
  hpNow: number;
}

/** The file's creatures, by "name|source" in lower case. */
export function ownCreatures(families: IntakeFamily[], reading: ExportReading): Map<string, OwnCreature> {
  const out = new Map<string, OwnCreature>();
  // Words only: "12" alone is a number the converter reads.
  const words = (v: unknown) => (typeof v === 'string' && !/^\s*\d*\s*$/.test(v) ? v.trim() : undefined);
  const by = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : undefined);
  for (const f of families) {
    if (f.kind !== 'creature') continue;
    const parent = f.records.find((r) => r.parent);
    if (!parent) continue;
    const t = parent.text;
    const doc = reading.byRecord.get(parent.id)?.data;
    const at = doc && isObj(doc.system) && isObj(doc.system.attributes) ? doc.system.attributes : {};
    const { name, source } = parent.key;
    // The converter reads the first; a second is for some of the time ("15 with mage armor").
    const first = Array.isArray(t.ac) ? t.ac[0] : undefined;
    const dex = Number(t.dex);
    const acNow = (isObj(at.ac) && Number(at.ac.flat)) || 10 + Math.floor(((Number.isFinite(dex) ? dex : 10) - 10) / 2);
    const hpNow = (isObj(at.hp) && Number(at.hp.max)) || 0;
    const ac = isObj(first) ? words(first.special) : undefined;
    const hp = isObj(t.hp) ? words(t.hp.special) : undefined;
    const cr = ratingInWords(t.cr);
    out.set(`${name}|${source}`.toLowerCase(), {
      name,
      tag: `@creature[${name}|${source}]`,
      ...(by(t.summonedBySpell) ? { spell: by(t.summonedBySpell) } : {}),
      ...(by(t.summonedByClass) ? { cls: by(t.summonedByClass) } : {}),
      ...(ac ? { ac } : {}),
      ...(hp ? { hp } : {}),
      ...(cr ? { cr } : {}),
      acNow,
      hpNow,
    });
  }
  return out;
}

/** What a creature's document lacks of its stat block's own Armor Class and hit points, which a summon can add to. */
export const lacksOf = (c: OwnCreature): string[] => [
  ...(c.ac ? [`Armor Class ${c.acNow}, its stat block says "${c.ac}"`] : []),
  ...(c.hp ? [`${c.hpNow} hit points, its stat block says "${c.hp}"`] : []),
];

/** Tells of each creature whether a record places it: tagged, named in the text, or said by its own record to be summoned by it. */
function placesOf(r: IntakeRecord): (c: OwnCreature) => boolean {
  const raw = JSON.stringify([r.text.entries, r.text.entriesHigherLevel]).toLowerCase();
  const said = plain([r.text.entries, r.text.entriesHigherLevel]).toLowerCase();
  const cls = r.key.className ? `${r.key.className}|${String(r.key.classSource ?? '')}`.toLowerCase() : '';
  return (c) => {
    const low = c.name.toLowerCase();
    const tagged = raw.includes(`{@creature ${c.tag.slice(10, -1).toLowerCase()}`);
    // One word ("guard") is a creature's name only where it is linked.
    const named = low.includes(' ') && said.includes(low);
    return tagged || named || c.spell === `${r.key.name}|${r.key.source}`.toLowerCase() || !!(cls && c.cls === cls && said.includes(low));
  };
}

/** Rolls and texts that take a number of whoever the creature belongs to. It only decides who is asked about: the model reads what they mean. */
const OWNERS =
  /@hitYourSpellAttack|@dcYourSpellSave|summon(?:Spell|Class)Level|\byour (?:spell attack|spell save|proficiency|level|\w+ (?:modifier|level))|(?:owner|master|summoner|creator|companion|ranger)(?:'s|’s) (?:spell|proficiency|level|\w+ (?:modifier|level))/i;

/** Tells whether an entry that is asked about places a creature of the file. */
export function placedIn(families: IntakeFamily[], reading: ExportReading): (c: OwnCreature) => boolean {
  const placers = families
    .filter((f) => f.kind !== 'creature')
    .flatMap((f) => f.records.filter((r) => reading.byRecord.get(r.id)).map(placesOf));
  return (c) => placers.some((places) => places(c));
}

/**
 * The creatures (by their own record's id) that are asked about themselves:
 * words stand where their Armor Class or hit points belong, or they go by
 * numbers of whoever they belong to, and no entry that is asked about places
 * them. One that an entry does place gets its numbers from that summon, but
 * no summon gives a Challenge Rating: one in words is always asked about.
 */
export function creaturesAsked(families: IntakeFamily[], reading: ExportReading, creatures: ReadonlyMap<string, OwnCreature>, placed: (c: OwnCreature) => boolean): Set<string> {
  const out = new Set<string>();
  for (const f of families) {
    const own = f.kind === 'creature' ? f.records.find((r) => r.parent) : undefined;
    const id = own && `${own.key.name}|${own.key.source}`.toLowerCase();
    const c = id && creatures.get(id);
    if (!own || !c || !reading.byRecord.get(own.id)) continue;
    if (c.cr) out.add(own.id);
    if (!c.ac && !c.hp && !OWNERS.test(JSON.stringify(f.records.map((r) => r.text)))) continue;
    if (!placed(c)) out.add(own.id);
  }
  return out;
}

/** The file's creatures a call's records place. */
export function creatureContext(records: IntakeRecord[], creatures: ReadonlyMap<string, OwnCreature>): string {
  const lines = new Set<string>();
  for (const r of records) {
    if (r.key.monsterName || r.key.prop === 'monster') continue;
    const places = placesOf(r);
    for (const c of creatures.values()) {
      if (!places(c)) continue;
      const lacks = lacksOf(c);
      lines.add(`${c.tag}${lacks.length ? `: its document has ${lacks.join('; and ')}` : ''}`);
    }
  }
  if (!lines.size) return '';
  const list = [...lines];
  return [
    'CREATURES of this file that the records name or place (a summon or transform takes the tag as its "uuid"):',
    ...list,
    ...(list.some((l) => l.includes('its document has'))
      ? ['What such a document lacks, the summon that places it adds with "bonuses": "ac" and "hp" are the stat block\'s number less the document\'s, for the lowest level too, in the user\'s numbers ("@item.level" is the slot\'s level on a spell; "@prof", "@classes.<class>.levels"). One set of bonuses goes to every creature of the button: creatures that need different ones get a button each. Rolls in its own actions are done there, not here.']
      : []),
  ].join('\n');
}

/** A text that runs on something else: it burns, is filled or loaded, or names
 * a measure of something ("a flask of"). */
const SPENDS = /\b(?:burn(?:s|ing)?|fuel(?:ed|led|s)?|(?:re)?fill(?:s|ed|ing)?|(?:re)?load(?:s|ed|ing)?|(?:flasks?|vials?|pints?|ounces?|pounds?|gallons?) (?:\([^)]*\) )?of)\b/i;

/** A feature's identifier as another's button names it: ", feat:second-wind". */
const idOf = (doc: RecordDoc | undefined): string => {
  const id = doc && doc.data.type === 'feat' && isObj(doc.data.system) ? str(doc.data.system.identifier) : '';
  return id ? `, feat:${id}` : '';
};

/** The features whose names a text says, which it may spend the uses of: "feat:panache (Panache)". */
export function poolsIn(text: Obj, pools: ReadonlyMap<string, string>, parts: [string, string][] = []): string[] {
  const words = ` ${plain(text.entries).toLowerCase().match(/[a-z']+/g)?.join(' ') ?? ''} `;
  const own = str(text.name).toLowerCase();
  return [...pools, ...parts]
    .filter(([, name]) => name.toLowerCase() !== own && words.includes(` ${name.toLowerCase().match(/[a-z']+/g)?.join(' ') ?? '?'} `))
    .map(([id, name]) => `feat:${id} (${name})`)
    .slice(0, 12);
}

/** The items a text could spend: every word of the item's name is in it. */
export function materialsIn(text: Obj, materials: ReadonlyMap<string, string>): string[] {
  const words = plain(text.entries).toLowerCase();
  if (!SPENDS.test(words)) return [];
  const own = str(text.name).toLowerCase();
  const has = new Set(words.match(/[a-z']+/g) ?? []);
  return [...materials]
    .filter(([, name]) => name.toLowerCase() !== own && (name.toLowerCase().match(/[a-z']+/g) ?? ['?']).every((w) => has.has(w)))
    .map(([id, name]) => `${id} (${name})`)
    .slice(0, 12);
}

/** The spells a record's `attachedSpells` names that the creator's own
 * activities, which stand in place of the converter's, don't cast. */
export function spellsNotCast(text: Obj, side: Obj | undefined): string[] {
  if (!Array.isArray(side?.activities) || (isObj(side._merge) && side._merge.activities)) return [];
  const names = (v: unknown): string[] =>
    typeof v === 'string' ? [v.split('|')[0].split('#')[0].trim().toLowerCase()] : Array.isArray(v) ? v.flatMap(names) : isObj(v) ? Object.values(v).flatMap(names) : [];
  const cast = new Set(
    side.activities.filter(isObj).filter((a) => a.type === 'cast' && isObj(a.spell)).map((a) => /@spell\[([^|\]]+)/.exec(str((a.spell as Obj).uuid))?.[1].trim().toLowerCase()),
  );
  return [...new Set(names(text.attachedSpells))].filter((n) => n && !cast.has(n));
}

// ---- RECORDS -----------------------------------------------------------------

const REASON_WORDS: Record<GateReason, string> = {
  gap: 'the converter reports a gap',
  'no-activity': 'no real activity, but the text has mechanics',
  'side-data': "it has the creator's side data",
  redo: 'the creator asked again',
  retry: 'your last answer failed the checks',
  all: 'every record is checked against its text',
  parent: 'its traits are asked about; propose native fields here only',
  numbers: 'words stand where its Armor Class, hit points or Challenge Rating belong, or it goes by numbers of whoever it belongs to',
};

export interface PromptRecord {
  record: IntakeRecord;
  reasons: GateReason[];
  /** The creator's existing side data for it, combined, when it has some. */
  side?: Obj;
  redo?: string;
  /** What failed in the last answer for it. */
  problems?: string;
  /** Its last answer, when it is asked to correct it. */
  last?: Obj;
  /** The items its text could spend, "identifier (name)". */
  materials?: string[];
  /** The features its text names, "feat:identifier (name)". */
  pools?: string[];
  /** The parts of its family to read with it, which this request doesn't ask about. */
  beside?: IntakeRecord[];
  /** Nothing else of its family is in the request. */
  alone?: boolean;
  /** On a creature's own record: what its document has, and whether another entry places it. */
  creature?: { is: OwnCreature; placed: boolean };
}

/** One record's part of the prompt. */
export function recordBundle(
  n: number,
  p: PromptRecord,
  reading: ExportReading,
): string {
  const doc = reading.byRecord.get(p.record.id);
  const work = doc?.gaps?.filter((g) => MODEL_GAP_KINDS.has(g.kind)) ?? [];
  // That its text is unread goes for every item, and the guide says it.
  const gaps = work.filter((g) => g.kind !== 'unread-text');
  const why = (r: GateReason) =>
    r === 'numbers' && p.record.key.prop === 'vehicle'
      ? 'its fields leave out a number every vehicle has (see the notes)'
      : r === 'gap' && work.length && !gaps.length
      ? 'nobody has read its text yet'
      : r === 'parent' && (p.alone || p.creature)
        ? `it is asked about again${NATIVE_FIELDS[p.record.key.prop] ? '; propose native fields here only' : ''}`
        : REASON_WORDS[r];
  const lines = [
    `RECORD ${n}`,
    `key: ${JSON.stringify(p.record.key)}`,
    `picked because: ${p.reasons.map(why).join('; ')}`,
    `text: ${JSON.stringify(p.record.text)}`,
    doc
      ? `converter's reading: ${JSON.stringify(readingOf(doc, reading.names))}`
      : "converter's reading: none (the converter wrote no document of its own for this record)",
  ];
  // What a world lacks isn't known until the book is sent, and nothing in a reply would change it.
  const notes = doc?.notes.filter((x) => noteKind(x) !== 'world') ?? [];
  if (notes.length) lines.push(`converter's notes: ${JSON.stringify(notes)}`);
  if (gaps.length)
    lines.push(`converter's gaps: ${JSON.stringify(gaps.map((g) => `${g.kind}: ${g.text}`))}`);
  if (p.side)
    lines.push(
      `creator's existing side data (the import tool's; it replaces the converter's activities): ${JSON.stringify(p.side)}`,
      '  Say in "why" whether it should stay, and set "sideData": "keep" or "remove" on this record.',
    );
  if (doc?.repeats?.length)
    lines.push(`listed again at level ${doc.repeats.join(', ')} with the same words, and granted once, at level ${String(p.record.key.level ?? '?')}`);
  if (p.creature) {
    const { is } = p.creature;
    const lacks = [...lacksOf(is), ...(is.cr ? [`no Challenge Rating, its stat block says "${is.cr}"`] : [])];
    lines.push(
      `its numbers: ${lacks.length ? `its document has ${lacks.join('; and ')}` : 'its document has the Armor Class, hit points and Challenge Rating of its stat block'}; ${
        p.creature.placed ? 'another entry of the file places it, so it needs no summon of its own' : 'no entry of the file that is asked about places it'
      }`,
    );
  }
  const uncast = spellsNotCast(p.record.text, p.side);
  if (uncast.length) lines.push(`attached spells the creator's side data doesn't cast: ${uncast.join(', ')}`);
  if (p.pools?.length) lines.push(`features its text names (an "itemUses" target, when it spends one's uses): ${p.pools.join(', ')}`);
  if (p.materials?.length) lines.push(`items its text could spend (a "material" target): ${p.materials.join(', ')}`);
  if (p.beside?.length)
    lines.push(
      `its other parts, to read with it and quote from (this request isn't about them: give no record for them): ${JSON.stringify(p.beside.map((r) => r.text))}`,
    );
  if (p.last)
    lines.push(
      `your last answer for this record: ${JSON.stringify(p.last)}`,
      '  Give the whole answer again: change what is wrong as said below, and keep the rest as it is.',
    );
  if (p.redo) lines.push(`the creator's note for this record: ${p.redo}`);
  if (p.problems) lines.push(`your last answer for this record failed the checks; fix these: ${p.problems}`);
  return lines.join('\n');
}

export interface BuiltPrompt {
  text: string;
  /** Estimated tokens per part, and per record. */
  sizes: Record<string, number | number[]>;
}

/** A whole call's prompt. */
export function buildPrompt(
  kind: string,
  context: string,
  records: PromptRecord[],
  reading: ExportReading,
  refs: IntakeReference,
): BuiltPrompt {
  const parts = fixedParts(kind, refs);
  const bundles = records.map((r, i) => recordBundle(i + 1, r, reading));
  const all: Record<string, string> = {
    ...parts,
    ...(context ? { context } : {}),
    records: `RECORDS\n\n${bundles.join('\n\n')}`,
  };
  const text = Object.values(all).join('\n\n');
  const sizes: Record<string, number | number[]> = {};
  for (const [k, v] of Object.entries(all)) sizes[k] = estimateTokens(v);
  sizes.perRecord = bundles.map(estimateTokens);
  sizes.total = estimateTokens(text);
  return { text, sizes };
}

/** What an agent's call file says around the prompt. */
export function callFileText(
  call: { id: string; label: string; records: { id: string }[] },
  prompt: string,
  replyPath: string,
): string {
  return [
    `<!-- intake call ${call.id}: ${call.label}; ${call.records.length} record(s). -->`,
    `<!-- Write the reply (the fenced JSON object below asks for) to: ${replyPath} -->`,
    '',
    prompt,
    '',
  ].join('\n');
}

/**
 * One call as a single block of text to paste into a chat (the copy-paste
 * transport). The reply pasted back goes through `ingestPastedReply`.
 */
export function pastePrompt(call: { id: string; label: string }, prompt: string): string {
  return `${prompt}\n\n(Call ${call.id}: ${call.label}. Answer with the JSON fence only.)\n`;
}
