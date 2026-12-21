/**
 * engine/intake/templates.ts — the fixed wording of an intake prompt
 * (docs/intake/PROMPTS.md section 7): the rules, the reply shape, the
 * shape guide, and one guide per kind. The manager's own wording, like
 * `STANDARD_HANDLING`; the dnd5e facts in them (enums, change keys,
 * examples) come from the reference data, never from here.
 *
 * Bump `TEMPLATE_VERSION` when the wording changes what a reply should be:
 * it is part of every call's id, so a new version asks again.
 */

export const TEMPLATE_VERSION = 'intake-3';

export const RULES = `You turn a homebrew creator's rules text into Foundry VTT data for the dnd5e system ({{DND5E_VERSION}}, Foundry {{FOUNDRY_VERSION}}). A converter has already read each record's 5etools fields and regular phrasing; you get its reading. Your job is only what it missed: actions, saves, damage, healing, uses and conditions that the rules text states in the creator's own words.

RULES
1. Only what the text says. Every activity, effect, use and native field you write must come from a sentence in the record's text. Put that sentence (copied exactly, tags removed) in "quote". If you can't quote it, don't write it.
2. Keep what the converter got right. If its reading of a record is complete and correct, answer "verdict": "keep" with no activities, effects or fields. Don't restate an activity it already has unless you are changing it. A "change" must change something (an activity, effect, "system", "type", "native", "options", "scales" or "sideData"); if all you have is a note for the creator or a "leftOut", answer "keep" with the note in "why" and the "leftOut" beside it.
3. To change one of the converter's activities, give your activity the converter's activity id as "foundryId" and write only the fields you change; the rest of the converter's activity is kept. Activities without a "foundryId" are added beside the converter's. To drop one of the converter's activities, give {"foundryId": "<its id>", "drop": true}.
4. Write only the fields that differ from dnd5e's defaults (see SHAPES). The converter fills in the rest.
5. Leave out what dnd5e can't express: say so in "leftOut" with the sentence and why. Never invent a field, change key, status or formula variable that isn't listed in SHAPES or ENUMS. A partial activity that is right beats a complete one that is guessed.
6. Numbers and dice come from the text, never from memory of another book. A DC the text gives as a number is a formula ("13"); a DC from the user's spellcasting is "calculation": "spellcasting"; a DC the text ties to something else (a class's own DC) goes in "leftOut" unless the CONTEXT gives its formula.
7. Spells: an activity takes the spell's casting time, range, target and duration unless you set them with "override": true. Set "consumption": {"spellSlot": false} on any activity used after the casting (a curse's later damage, a sustained effect). Higher-level dice go in each damage part's "scaling".
8. A rule the text doesn't state (the general rule for drinking a potion, a default duration): only if you need it, and then say so in "leftOut" with "assumed": true and the rule you used. The creator reviews those.
9. Never write advancements (grants, choices, Trait). Where a kind's guide allows "native", "options" or "scales", use those instead; anything else about advancement goes in "leftOut".
10. Reply with one JSON object in a \`\`\`json fence, in the REPLY shape, and nothing after it. Notes for the creator go in "why" and "leftOut", not outside the fence.

REPLY
{
  "records": [
    {
      "key": { ...the record's key exactly as given... },
      "verdict": "keep" | "change",
      "why": "one sentence a creator can read",
      "sideData": "keep" | "remove",                                      // only when the record has the creator's side data
      "type": "consumable",                                               // items only: the dnd5e document type, when the converter's can't hold what the text does
      "system": { ...item fields that differ, e.g. "uses"... },          // optional
      "activities": [ { "quote": "...", "foundryId": "<converter id it replaces, optional>", "type": "...", ... } ],  // optional
      "effects": [ { "quote": "...", "foundryId": "<short id an activity links to>", "name": "...", ... } ],         // optional
      "native": [ { "field": "...", "value": ..., "quote": "..." } ],     // only where the kind's guide allows it
      "options": [ { "names": ["..."], "count": 1, "quote": "..." } ],   // only where the kind's guide allows it
      "scales": [ { "identifier": "...", "type": "number", "scale": { "3": 1 }, "quote": "..." } ],  // only where the kind's guide allows it
      "leftOut": [ { "quote": "...", "reason": "...", "assumed": true } ] // optional; "assumed" only for rule 8
    }
  ]
}
One entry per record you were given, in the same order.`;

export const SHAPES = `SHAPES (dnd5e {{DND5E_VERSION}}; leave out any field at its default)

Every activity
  type: attack | save | check | damage | heal | utility | cast | summon | enchant | transform | teleport | forward
  name: short label, only when the record has more than one activity ("Place Curse", "Escape")
  activation: { type: ENUM activation, value: number (default 1), condition: "When you take damage" (a trigger in words) }   // type is required on an activity you add, except on a spell or a cast activity ("special" with the trigger in condition when no other fits)
  consumption: { targets: [ { type: ENUM consumption, value: "1", target: "", scaling: { mode: "amount" | "level" } } ],   // target: for spellSlots the lowest slot level ("1"), with scaling mode "level" to let a higher slot be spent
                 scaling: { allowed: true, max: "formula" },   // let the user spend more (pools, upcasting a feature)
                 spellSlot: false }                             // only for spells, see rule 7
  uses: { max: "formula", recovery: [ { period: ENUM recovery, type: "recoverAll" | "formula", formula: "1" } ] }  // uses of this activity alone
  range: { value: "60", units: "ft" | "self" | "touch" | "spec" | "any", special: "" }
  target: { affects: { type: ENUM target, count: "1", choice: false, special: "" }, template: { type: ENUM area, size: "15", count: "1" } }
  duration: { value: "1", units: "inst" | "round" | "minute" | "hour" | "day" | "perm" | "spec", concentration: true }
  effects: [ { foundryId: "<an effect's foundryId>", onSave: false } ]   // the effects this activity applies
  override: true on activation, range, target or duration (spells only) when it differs from the spell

attack   attack: { ability: ENUM ability | "spellcasting" | "" (the item's own), type: { value: "melee" | "ranged", classification: "weapon" | "spell" | "unarmed" }, bonus: "formula", flat: false }
         damage: { includeBase: false (true only on a weapon item, to roll its own damage), parts: [DAMAGE] }
save     save: { ability: [ENUM ability, ...], dc: { calculation: "spellcasting" | ENUM ability | "", formula: "13" } }   // calculation "" means formula
         damage: { onSave: "half" | "none" | "full", parts: [DAMAGE] }    // "half" only when the text says half on a success
check    check: { associated: [ENUM skill or tool], ability: ENUM ability, dc: { calculation, formula } }
damage   damage: { parts: [DAMAGE], critical: { allow: true } }           // damage with no roll to hit and no save
heal     healing: DAMAGE with types ["healing"] or ["temphp"]
utility  roll: { name: "", formula: "1d4" }                               // a roll that isn't damage, healing, an attack or a save
cast     spell: { uuid: "@spell[Name|Source]", level: number, challenge: { override: true, attack: number, save: number } }
summon   profiles: [ { name: "...", uuid: "@creature[Name|Source]", count: "1" } ]
teleport teleport: { range: { value: "30", units: "ft" } }

DAMAGE  { number: 2, denomination: 6, bonus: "formula", types: [ENUM damage],
          custom: { enabled: true, formula: "formula" },             // only when it isn't NdM + bonus; a die count from a formula goes in brackets: "(@prof)d6", "(@item.level + 1)d10"
          scaling: { mode: "whole" | "half" | "", number: 1, formula: "" } }  // per spell level / scaling step

FORMULAS may use: numbers, dice, + - * /, floor() ceil() max() min(),
  @mod (the activity's ability modifier), @prof, @abilities.<ability>.mod, @attributes.spell.mod (spellcasting modifier),
  @classes.<class identifier>.levels, @details.level (character level), @scale.<identifier>.<scale identifier> (only those in CONTEXT, or a scale you add),
  @item.uses.max, @item.uses.spent, @scaling (how many steps the user spent, from consumption scaling), @item.level (a spell's cast level)

ITEM FIELDS (system), only what differs:
  uses: { max: "formula", recovery: [ { period, type, formula } ], autoDestroy: true (consumables used up) }
  type: { value: ENUM item subtype, subtype: "" }      // only if the converter's is wrong
  properties: [ENUM property]

EFFECT  { foundryId: "short id (letters and digits, up to 16)", name: "...", statuses: [ENUM status],
          changes: [ { key: KEY, mode: "add" | "override" | "upgrade" | "downgrade" | "multiply" | "custom", value: "..." } ],
          duration: { value: 1, units: "minutes" | "hours" | "rounds" | "turns" | "seconds" },
          transfer: true }   // transfer: always on while the item is held or the feature owned; otherwise it's applied by an activity
  An effect that only names a state ("Cursed", "Trapped") with no change is fine: give it a name and, if it fits, a status.
  KEY must be one of KEYS. There is no key for advantage or disadvantage on attack rolls: put that in leftOut.`;

/** The native 5etools fields a kind may propose (ADVANCEMENT-SPECIES.md
 * section 7, ADVANCEMENT-CLASSES.md section 6), by the record's prop. */
export const NATIVE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  race: [
    'size', 'speed', 'darkvision', 'blindsight', 'creatureTypes',
    'skillProficiencies', 'toolProficiencies', 'weaponProficiencies',
    'armorProficiencies', 'languageProficiencies', 'resist', 'immune',
    'vulnerable', 'conditionImmune', 'feats', 'additionalSpells',
  ],
  background: [
    'skillProficiencies', 'toolProficiencies', 'languageProficiencies',
    'feats', 'additionalSpells', 'ability', 'startingEquipment',
  ],
  classFeature: [
    'skillProficiencies', 'toolProficiencies', 'weaponProficiencies',
    'armorProficiencies', 'languageProficiencies', 'savingThrowProficiencies',
    'expertise', 'resist', 'immune', 'vulnerable', 'conditionImmune',
  ],
  subclassFeature: [
    'skillProficiencies', 'toolProficiencies', 'weaponProficiencies',
    'armorProficiencies', 'languageProficiencies', 'savingThrowProficiencies',
    'expertise', 'resist', 'immune', 'vulnerable', 'conditionImmune',
  ],
  class: ['multiclassing.proficienciesGained'],
};

const NATIVE_HOW = `NATIVE FIELDS: where a record's text grants something a 5etools field holds but the record lacks the field, propose the field in "native": { "field", "value" (in the 5etools brew schema's shape, as other records use it), "quote" }. The converter turns these fields into advancements; never write the advancement yourself. Only these fields, and never one the record already has unless the text contradicts it:`;

const OPTIONS_HOW = `OPTIONS: a "choose N of the following" written as named sub-entries of one record, with no 5etools structure for the choice: give "options": [{ "names": [the sub-entries' names exactly], "count": N, "quote": the sentence that offers the choice }]. The manager turns them into a choice; don't write the choice as activities.`;

const SCALES_HOW = `SCALES: a number that grows with class level in the feature's prose and isn't a CONTEXT scale value ("10 feet, 15 feet at 14th level"): give "scales": [{ "identifier": "kebab-case", "type": "number" | "dice" | "distance", "scale": { "<level>": value, ... }, "quote" }], and use it in formulas as @scale.<the feature's identifier from its reading>.<identifier>. A distance scale's value is a number of feet; a dice scale's is "1d6".`;

const native = (props: string[]) =>
  `${NATIVE_HOW}\n${props.map((p) => `  ${p}: ${NATIVE_FIELDS[p].join(', ')}`).join('\n')}`;

export const KIND_GUIDES: Readonly<Record<string, string>> = {
  spell: `KIND: spells
Each record is a 5etools spell. Its casting time, range, area, duration, components, saving throw and damage type are already on the spell; the converter made one activity from its first attack, save, damage or healing sentence.
Look for what that misses:
- a second thing the spell does later, on a later turn or as a different action (a curse's damage, a weapon you command, a beam you sustain): its own activity, with "consumption": {"spellSlot": false} and its own activation (override) if it isn't the casting time;
- a state the target is left in ("is cursed", "is Restrained") that lasts: an effect, linked from the activity that applies it;
- damage on a failed save only: "onSave": "none"; half only when the text says "half as much damage";
- higher-level text: put the dice it adds in each part's "scaling" ("whole", number = dice per level), and note what isn't dice in leftOut.
A cantrip's damage scaling by character level is automatic in dnd5e; don't write it. No native fields for spells: advice about the spell's 5etools fields goes in leftOut.`,
  item: `KIND: items
Each record is a 5etools item: its type, rarity, attunement, weapon and armor stats, bonuses, charges and attached spells are already read. The converter makes no activity for what an item's text says it does when used.
Look for:
- using it: drinking a potion, setting a trap, reading a scroll: an activity with that activation (when the text doesn't say what using it takes, "action", with an assumed leftOut as rule 8 says); a consumable used up has system "uses": {"max": "1", "autoDestroy": true} and its activity spends "itemUses" 1;
- what it does to the user or a target while it lasts: an effect, applied by the activity (not transfer);
- what it does just by being worn or held (a resistance, a speed): an effect with "transfer": true;
- saves the item forces, with the DC the text gives; a DC that depends on its maker or a class goes in leftOut;
- charges that recharge: system "uses" with a recovery.
If the item's 5etools "type" looks wrong for what it is, say so in leftOut; don't change "type" yourself.
A loot item (the converter's reading says "type":"loot") can't hold activities in dnd5e. If one needs them, set the record's "type" to the dnd5e document type that can (consumable for gear used up or set off, equipment for gear worn), with system "type": {"value": ENUM item subtype}, and say why in "why".`,
  creature: `KIND: creature traits and actions
Each record is one trait or action of a creature, given with the creature's statblock in CONTEXT. The converter already reads statblock phrasing: attack rolls ({@hit}), {@dc} saves, {@damage}, "Recharge 5-6", "X/Day". It misses what a trait or action does in plain words.
Look for:
- auras, regeneration, triggered reactions, death bursts: an activity with activation "special" and the trigger in "condition";
- conditions an action imposes: an effect with that status, linked from the save or attack;
- a DC worked out from the creature: "calculation": the ability it uses, as dnd5e computes 8 + modifier + proficiency; a DC the text gives as a number: "formula";
- summoning or casting: a "summon" or "cast" activity naming the creature or spell by 5etools tag.
Don't repeat damage the converter already has; check its reading first. No native fields for creatures.`,
  feature: `KIND: class and subclass features
The records are features of one class (or subclass), given with that class in CONTEXT: its identifier, its scale values (what @scale.<class>.<id> can name), its other features. The converter already reads "N times per Long Rest", "a number of times equal to your X modifier", a feature's action type, spells it grants, and the class's advancements.
Look for:
- a pool of points ("a pool of N points", "you have N dice"): system "uses" for the pool, and activities spending "itemUses" with "scaling" when the user chooses how many;
- what the feature does when used: attack, save, damage, healing; a spell attack from a class feature uses "attack": {"ability": "spellcasting", "type": {"classification": "spell"}} unless the text names the ability;
- a feature that spends another feature's pool ("expend one Sorcery Point"): leave it in leftOut naming the pool; the manager links pools across items;
- a number that grows with level in the class table: use the CONTEXT's @scale value, never a new one; one that grows only in the prose: "scales";
- conditions and lasting penalties: effects;
- a class record itself (prop "class") is only asked about its multiclassing: propose "multiclassing.proficienciesGained" from the prose, nothing else.
{{NATIVE}}
{{OPTIONS}}
{{SCALES}}`,
  species: `KIND: a species and its traits
The records are one species and its traits (and lineages, the versions a player picks between). The converter already writes the species' size, speed, senses, creature type, and its advancements: an ItemGrant of its traits, a Trait advancement for proficiency choices, an ItemChoice of lineages.
For each trait, look for:
- a use: a reaction, a bonus action, "once per Long Rest", "a number of times equal to your Proficiency Bonus": an activity and system "uses";
- something always true (a resistance, an immunity, a speed): an effect with "transfer": true;
- extra damage or healing under a condition: a damage or heal activity whose "condition" says when;
- a rule dnd5e has no field for (sleeping, eating, reach on your own turn): leftOut.
On the species record (prop "race") only: native fields its traits' text grants.
{{NATIVE}}
{{OPTIONS}}`,
  background: `KIND: backgrounds
Each background comes with its feature (prop "backgroundFeature"). The converter writes its proficiencies, languages, starting equipment, ability scores and origin feat from 5etools fields, and the feature as an item.
Look for:
- a feature that does something with a roll, a use or a save: an activity, with system "uses" for a limited use;
- most background features are things a DM rules on (lodging, contacts, a reputation): answer "keep"; no activity is right for them;
- on the background record (prop "background") only: native fields its text grants that its fields lack.
{{NATIVE}}`,
  feat: `KIND: feats and optional features
Each record is a feat, or an optional feature (an invocation, a maneuver, a class's options). The converter reads prerequisites, ability score increases, proficiencies, spells and regular phrasing ("as a Bonus Action", "N times per Long Rest").
Look for:
- what it does when used: an activity (attack, save, damage, healing, utility), with its activation and any limited use;
- something always true while you have it (a bonus to AC, a speed, a resistance): an effect with "transfer": true;
- a feature that changes another feature or spends another feature's pool ("when you use your Channel Divinity", "expend a Battle Die"): what it does as an activity if it has its own roll; the link to the other pool in leftOut;
- choices and advancement: leftOut. No native fields.`,
};

/** The kind's guide with its native, options and scales parts filled in. */
export function kindGuide(kind: string): string {
  const g = KIND_GUIDES[kind] ?? KIND_GUIDES.feature;
  const nativeProps =
    kind === 'feature'
      ? ['class', 'classFeature', 'subclassFeature']
      : kind === 'species'
        ? ['race']
        : kind === 'background'
          ? ['background']
          : [];
  return g
    .replace('{{NATIVE}}', nativeProps.length ? native(nativeProps) : '')
    .replace('{{OPTIONS}}', OPTIONS_HOW)
    .replace('{{SCALES}}', SCALES_HOW)
    .replace(/\n{2,}/g, '\n');
}

/** Which reference examples a kind shows. */
export const EXAMPLE_KIND: Readonly<Record<string, string>> = {
  spell: 'spell',
  item: 'item',
  creature: 'creature',
  feature: 'feature',
  species: 'species',
  background: 'feature',
  feat: 'feature',
};
