/**
 * engine/foundry/doc-units.ts: which fields of a Foundry document are one
 * thing a person would name ("Damage", "Speed"), what that is called, and
 * what each part is. doc-words.ts says a unit's value. A field with no rule
 * here is named by its path and shown as it is, so nothing goes unsaid.
 *
 * A key is one thing within its part: one pick writes every field under it.
 * Long text has a single field to its key. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import {
  ABILITY,
  button,
  buttonName,
  effect,
  SKILL,
  str,
  upper,
  words,
} from '../intake/plain.ts';
import type { DocPart, PartKind } from './doc-parts.ts';
import { isProse, rolled, SAID, textOf } from './doc-words.ts';

export { isProse };

type Rule = [fields: RegExp, key: string, label: string];

const ANY: Rule[] = [
  [/^name$/, 'name', 'Name'],
  [/^img$/, 'img', 'Icon'],
];
const ABILITIES: Rule[] = Object.entries(ABILITY).flatMap(
  ([a, name]): Rule[] => [
    [
      new RegExp(`^system\\.abilities\\.${a}\\.(value|max)$`),
      `ability-${a}`,
      name,
    ],
    [
      new RegExp(
        `^system\\.abilities\\.${a}\\.(proficient$|bonuses\\.save$|save\\.)`,
      ),
      `save-${a}`,
      `${name} save`,
    ],
    [
      new RegExp(`^system\\.abilities\\.${a}\\.(bonuses\\.check$|check\\.)`),
      `check-${a}`,
      `${name} checks`,
    ],
    [
      new RegExp(`^system\\.abilities\\.${a}\\.attack\\.`),
      `attack-${a}`,
      `${name} attacks`,
    ],
  ],
);
const SKILLS: Rule[] = Object.entries(SKILL).map(([s, name]): Rule => [
  new RegExp(`^system\\.skills\\.${s}\\b`),
  `skill-${s}`,
  name,
]);
/** An actor's. */
const CREATURE: Rule[] = [
  ...ABILITIES,
  ...SKILLS,
  [/^system\.attributes\.ac\b/, 'ac', 'Armor Class'],
  [/^system\.attributes\.hp\b/, 'hp', 'Hit points'],
  [/^system\.attributes\.init\b/, 'initiative', 'Initiative'],
  [
    /^system\.attributes\.spellcasting$/,
    'spellAbility',
    'Spellcasting ability',
  ],
  [/^system\.attributes\.spell\.level$/, 'casterLevel', 'Caster level'],
  [/^system\.spells\b/, 'slots', 'Spell slots'],
  [/^system\.details\.alignment$/, 'alignment', 'Alignment'],
  [/^system\.details\.cr$/, 'cr', 'Challenge rating'],
  [/^system\.details\.type\b/, 'creatureType', 'Creature type'],
  [/^system\.details\.biography\.value$/, 'biography', 'Biography'],
  [
    /^system\.details\.biography\.public$/,
    'publicBiography',
    'Public biography',
  ],
  [/^system\.resources\.legact\b/, 'legendaryActions', 'Legendary actions'],
  [
    /^system\.resources\.legres\b/,
    'legendaryResistance',
    'Legendary Resistance',
  ],
  [/^system\.resources\.lair\b/, 'lair', 'Lair'],
  [/^system\.traits\.dr\b/, 'dr', 'Damage resistances'],
  [/^system\.traits\.di\b/, 'di', 'Damage immunities'],
  [/^system\.traits\.dv\b/, 'dv', 'Damage vulnerabilities'],
  [/^system\.traits\.ci\b/, 'ci', 'Condition immunities'],
  [/^system\.traits\.languages\b/, 'languages', 'Languages'],
  [/^system\.traits\.size$/, 'size', 'Size'],
  [/^prototypeToken\.name$/, 'tokenName', 'Token name'],
  [/^prototypeToken\.(width|height)$/, 'tokenSize', 'Token size'],
  [/^prototypeToken\.texture\b/, 'tokenArt', 'Token art'],
];
/** A class's, a subclass's and a species'. */
const CHARACTER: Rule[] = [
  [/^system\.classIdentifier$/, 'class', 'Class'],
  [/^system\.levels$/, 'classLevel', 'Class level'],
  [/^system\.hd\b/, 'hitDie', 'Hit Die'],
  [/^system\.primaryAbility\b/, 'primaryAbility', 'Primary ability'],
  [/^system\.spellcasting\b/, 'spellcasting', 'Spellcasting'],
  [/^system\.startingEquipment\b/, 'equipment', 'Starting equipment'],
  [/^system\.wealth$/, 'wealth', 'Starting wealth'],
];
/** A document's own fields; an item on a creature is one. */
const DOCUMENT: Rule[] = [
  ...ANY,
  [/^system\.description\.value$/, 'description', 'Description'],
  [/^system\.description\.chat$/, 'chat', 'Chat description'],
  [/^system\.damage\b/, 'damage', 'Damage'],
  [/^system\.magicalBonus$/, 'bonus', 'Bonus'],
  [/^system\.armor\b/, 'armor', 'Armor Class'],
  [/^system\.range\b/, 'range', 'Range'],
  [/^system\.target\.template\b/, 'area', 'Area'],
  [/^system\.target\.affects\b/, 'targets', 'Targets'],
  [/^system\.activation\b/, 'activation', 'Activation'],
  [/^system\.duration\b/, 'duration', 'Duration'],
  [/^system\.uses\b/, 'uses', 'Charges'],
  [/^system\.attunement$/, 'attunement', 'Attunement'],
  [/^system\.price\b/, 'price', 'Price'],
  [/^system\.weight\b/, 'weight', 'Weight'],
  [/^system\.properties$/, 'properties', 'Properties'],
  [/^system\.(prerequisites|requirements)\b/, 'prerequisites', 'Prerequisites'],
  [/^system\.level$/, 'level', 'Level'],
  [/^system\.type\b/, 'kind', 'Type'],
  [/^system\.equipped$/, 'equipped', 'Equipped'],
  [/^system\.proficient$/, 'proficient', 'Proficiency'],
  [/^system\.quantity$/, 'quantity', 'Quantity'],
  [/^system\.rarit(y|ies)$/, 'rarity', 'Rarity'],
  [/^system\.school$/, 'school', 'School'],
  [/^system\.method$/, 'method', 'Casting method'],
  [/^system\.prepared$/, 'prepared', 'Prepared'],
  [/^system\.materials\b/, 'materials', 'Material components'],
  [/^system\.source\b/, 'source', 'Source'],
  // A creature's are under `attributes`, a species' beside it.
  [/^system\.(attributes\.)?movement\b/, 'speed', 'Speed'],
  [/^system\.(attributes\.)?senses\b/, 'senses', 'Senses'],
  ...CREATURE,
  ...CHARACTER,
  // A roll table's and a deck's, and a journal chapter's.
  [/^description$/, 'description', 'Description'],
  [/^formula$/, 'formula', 'Roll formula'],
  [/^replacement$/, 'replacement', 'Drawing'],
  [/^displayRoll$/, 'displayRoll', 'Roll in chat'],
  [/^flags\.dnd5e\.title$/, 'chapterTitle', 'Chapter title'],
];
const ACTIVITY: Rule[] = [
  ...ANY,
  [/^description\.value$/, 'description', 'Description'],
  [/^description\.chatFlavor$/, 'chat', 'Chat note'],
  [/^damage\b/, 'damage', 'Damage'],
  [/^healing\b/, 'healing', 'Healing'],
  [/^attack\b/, 'attack', 'Attack'],
  [/^save\b/, 'save', 'Save'],
  [/^check\b/, 'check', 'Check'],
  [/^range\b/, 'range', 'Range'],
  // One unit, as the override decides whether either is used at all.
  [/^target\.(template|affects|override)\b/, 'target', 'Area and targets'],
  [/^target\.prompt$/, 'targetPrompt', 'Placing the area'],
  [/^activation\b/, 'activation', 'Activation'],
  [/^duration\b/, 'duration', 'Duration'],
  [/^uses\b/, 'uses', 'Uses'],
  [/^consumption\b/, 'cost', 'Cost'],
  [/^roll\b/, 'roll', 'Roll'],
  [/^effects$/, 'applies', 'Effects applied'],
];
const EFFECT: Rule[] = [
  ...ANY,
  [/^description$/, 'description', 'Description'],
  [/^(system\.)?changes$/, 'changes', 'Changes'],
  [/^statuses$/, 'statuses', 'Conditions'],
  [/^duration\b/, 'duration', 'Duration'],
  [/^(transfer|disabled)$/, 'on', "When it's on"],
];
const ADVANCEMENT: Rule[] = [
  ...ANY,
  [/^title$/, 'title', 'Title'],
  [/^level$/, 'level', 'Level'],
  [/^classRestriction$/, 'multiclass', 'Multiclassing'],
  [/^hint$/, 'hint', 'Hint'],
  [/^configuration\.(grants|mode)$/, 'proficiencies', 'Proficiencies'],
  [/^configuration\.(choices|pool|restriction|type)\b/, 'choices', 'Choices'],
  [/^configuration\.changes$/, 'modifies', 'Modifies'],
  [/^configuration\.allowReplacements$/, 'replacements', 'Replacements'],
  [/^configuration\.allowDrops$/, 'drops', 'Other picks'],
  [/^configuration\.(items|optional)$/, 'granted', 'Granted'],
  [
    /^configuration\.(points|fixed|cap|max|locked|recommendation)\b/,
    'abilityIncrease',
    'Ability score increase',
  ],
  [/^configuration\.(scale|distance)\b/, 'scale', 'Table values'],
  [/^configuration\.sizes$/, 'sizes', 'Size'],
  [/^configuration\.spell\b/, 'spellSettings', 'Spell settings'],
];
const PAGE: Rule[] = [
  ...ANY,
  [/^text\.content$/, 'text', 'Text'],
  [/^title\b/, 'pageTitle', 'Page title'],
  [/^system\.tooltip$/, 'tooltip', 'Tooltip'],
  [/^src$/, 'image', 'Image'],
  [/^image\.caption$/, 'caption', 'Caption'],
];
const RESULT: Rule[] = [
  ...ANY,
  [/^description$/, 'description', 'Text'],
  [/^(range|weight)$/, 'span', 'Roll'],
  [/^documentUuid$/, 'link', 'Link'],
  [/^drawn$/, 'drawn', 'Drawn'],
];
const RULES: Partial<Record<PartKind, Rule[]>> = {
  items: DOCUMENT,
  activities: ACTIVITY,
  effects: EFFECT,
  advancement: ADVANCEMENT,
  pages: PAGE,
  results: RESULT,
};

/**
 * What a field belongs to. `docType` is the document's type, or that of the
 * item on a creature that holds it; `kind` the part it's in, null for the
 * document's own, and `partType` that part's type. No rule: key and label are
 * the path.
 */
export function unitOf(
  docType: string,
  kind: PartKind | null,
  path: string,
  partType?: unknown,
): { key: string; label: string } {
  // A table column's kind goes with its values: one without the other breaks it.
  if (partType === 'ScaleValue' && path === 'configuration.type')
    return { key: 'scale', label: 'Table values' };
  const rules = (kind && RULES[kind]) ?? DOCUMENT;
  const [, key, label] = rules.find(([fields]) => fields.test(path)) ?? [
    0,
    path,
    path,
  ];
  // A feature has uses, a thing has charges; a species is a kind of creature.
  if (docType === 'feat' && label === 'Charges') return { key, label: 'Uses' };
  if (docType === 'race' && key === 'kind')
    return { key: 'creatureType', label: 'Creature type' };
  return { key, label };
}

/** A unit in words; '' when it has none, or no value. */
function wordsOf(at: Obj, key: string): string {
  const system = isObj(at.system) ? at.system : {};
  // `system.type` covers the document's own, which some words need too.
  return hasWords(key)
    ? SAID[key]({ ...at, ...system, documentType: at.type })
    : '';
}

/** What's at a path; a step into a list is its place. */
export function valueAt(at: unknown, path: string): unknown {
  let value = at;
  for (const key of path.split('.'))
    value =
      value && typeof value === 'object' ? (value as Obj)[key] : undefined;
  return value;
}

const joined = (said: string[], by = ', '): string =>
  said.filter(Boolean).join(by);

/** The fields themselves; '' when none has a value. `bare`: a lone one without its path. */
export function fieldsOf(at: Obj, paths: string[], bare: boolean): string {
  const said = paths.map((path) => {
    const v = valueAt(at, path);
    if (Array.isArray(v) && !v.length) return 'none';
    const plain =
      Array.isArray(v) && !v.some((x) => x && typeof x === 'object');
    if (plain) return v.join(', ');
    return v && typeof v === 'object' ? JSON.stringify(v) : str(v);
  });
  if (!said.some(Boolean)) return '';
  if (bare && said.length === 1) return said[0];
  return paths.map((p, i) => `${p}: ${said[i] || 'none'}`).join('; ');
}

/** Whether a unit is said in words; one without is a single field, or a path. */
export const hasWords = (key: string): boolean => Object.hasOwn(SAID, key);

/** What a part is, beside another kind by the same name. */
const KIND: Record<PartKind, string> = {
  activities: 'activity',
  effects: 'effect',
  items: 'item',
  advancement: 'advancement',
  pages: 'page',
  results: 'result',
};

/**
 * What each of these parts, all of one holder, is called in a heading: its
 * name, with a number where others of its kind have it too, and what it is
 * where one of another kind does.
 */
export function partNames(parts: DocPart[]): Map<DocPart, string> {
  return new Map(
    parts.map((p) => {
      const named = parts.filter((o) => partName(o) === partName(p));
      const twins = named.filter((o) => o.kind === p.kind);
      const number = twins.length > 1 ? ` ${twins.indexOf(p) + 1}` : '';
      const kind = named.length > twins.length ? ` (${KIND[p.kind]})` : '';
      return [p, `${partName(p)}${number}${kind}`];
    }),
  );
}

/** A unit's value: in doc-words.ts's words, else the fields in `paths` as they are. */
export function shownUnit(at: Obj, key: string, paths: string[]): string {
  return (
    wordsOf(at, key) || fieldsOf(at, paths, !hasWords(key) || isProse(key))
  );
}

/** A whole part, for one that's only on one side. */
export function shownPart(kind: PartKind | null, data: Obj): string {
  if (kind === 'activities') return button(data) || 'A button, no roll';
  if (kind === 'effects') return effect(data, true);
  if (kind === 'advancement') return advancementName(data);
  if (kind === 'results') {
    const text = textOf(str(data.description)) || str(data.name);
    return joined([rolled(data), text], ': ');
  }
  return str(data.name) || str(data.title) || upper(words(str(data.type)));
}

/** dnd5e's titles for an advancement that has none of its own. */
const ADVANCEMENT_TYPE: Record<string, string> = {
  HitPoints: 'Hit points',
  ItemGrant: 'Features',
  ItemChoice: 'Choice',
  Trait: 'Proficiencies',
  AbilityScoreImprovement: 'Ability Score Improvement',
  ScaleValue: 'Table values',
  Size: 'Size',
  Subclass: 'Subclass',
};

/** Its title and level: several go by one title. */
function advancementName(data: Obj): string {
  const type = str(data.type);
  const title =
    str(data.title) ||
    str(data.name) ||
    (ADVANCEMENT_TYPE[type] ?? upper(words(type)));
  const level = Number(data.level) ? `level ${str(data.level)}` : '';
  return joined([title, level]);
}

/** What a part is called; a result with no name, by its roll. */
function partName(p: DocPart): string {
  if (p.kind === 'activities') return buttonName(p.data);
  if (p.kind === 'advancement') return advancementName(p.data);
  if (p.kind === 'results') return str(p.data.name) || `Roll ${rolled(p.data)}`;
  return textOf(p.name) || upper(words(p.type));
}
