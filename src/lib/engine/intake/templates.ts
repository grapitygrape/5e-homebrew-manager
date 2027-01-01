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

export const TEMPLATE_VERSION = 'intake-31';

export const RULES = `You turn a homebrew creator's rules text into Foundry VTT data for the dnd5e system ({{DND5E_VERSION}}, Foundry {{FOUNDRY_VERSION}}). A converter has already read each record's 5etools fields, and for most kinds some regular phrasing (the KIND guide says what); you get its reading. Your job is only what it missed: actions, saves, damage, healing, uses and conditions that the rules text states in the creator's own words. Aim for the document that plays best in dnd5e for what the text says: what a player would otherwise roll, count or remember by hand, each part on the activity that causes it. Another module's way of doing a similar thing is no guide.

RULES
0. Start each record with "parts", before you decide anything: go through its text sentence by sentence and list everything it does in play. Each roll, number, DC, cost, use and when it comes back, duration, range, who it is on, each thing a state does, each option, each level or slot level that changes something. Beside each, name what holds it: the button, effect or field you are about to write, "converter" when its reading already has it right, or why nothing in dnd5e can. Then write the rest so that every line is true. "Nothing holds it" is an answer only after a look through SHAPES, KEYS and the kind's guide. Skip what is only description.
1. Only what the text says. Every activity, effect, use and native field you write must come from a sentence in the record's text. Put that sentence (copied exactly, tags removed) in "quote". If you can't quote it, don't write it.
2. Keep what the converter got right. If its reading of a record is complete and correct, answer "verdict": "keep" with no activities, effects or fields. Don't restate an activity it already has unless you are changing it. A "change" must change something (an activity, effect, "system", "type", "native", "scales" or "sideData"); if all you have is a note for the creator or a "leftOut", answer "keep" with the note in "why" and the "leftOut" beside it.
3. To change one of the converter's activities, give your activity the converter's activity id as "foundryId" and write only the fields you change; the rest of the converter's activity is kept. Activities without a "foundryId" are added beside the converter's. To drop one of the converter's activities, give {"foundryId": "<its id>", "drop": true}. The converter's effects work the same way: its effect id as "foundryId", with what changes ("transfer": false makes an always-on effect one an activity applies) or "drop".
4. Write only the fields that differ from dnd5e's defaults (see SHAPES). The converter fills in the rest.
5. Leave out what dnd5e can't express: say so in "leftOut" with the sentence and why. Never invent a field, change key, status or formula variable that isn't listed in SHAPES or ENUMS. A partial activity that is right beats a complete one that is guessed.
6. Numbers and dice come from the text or the weapon damage in the converter's reading, never from memory of another book. A DC the text gives as a number is a formula ("13"); a DC from the user's spellcasting is "calculation": "spellcasting"; one the CONTEXT gives a formula for is that formula. Never leave a save's DC blank: dnd5e reads it as 0, and everyone succeeds. When the text gives none, or names one it doesn't give ("against your Forge DC", "the DC of whoever brewed it"), write the user's own: "calculation" is "spellcasting" for a spell or an item, the ability it attacks with ("str", "dex") for a weapon, and that class's spellcasting ability from the CONTEXT for a class's feature. Someone who casts no spells (a class or subclass without a spellcasting ability, a maneuver, a technique, a feat about blows) has none, and "spellcasting" would leave the modifier out of the DC: write the ability this DC is worked out with elsewhere in the text or the class, else the one the attack or feature is used with ("str" for a blow, "wis" for a monk's ki). Say so in "leftOut" with "assumed": true, and which DC the text meant (a spell whose text names no DC needs no note).
7. Spells: an activity takes the spell's casting time, range, target and duration unless you set them with "override": true. Set "consumption": {"spellSlot": false} on any activity used after the casting (a curse's later damage, a sustained effect), and on a concentration spell also "duration": {"override": true, "units": "inst"}: without it that button starts concentrating again, which ends the spell. A spell the text has paid with something other than a slot (points, uses of its own) has "consumption": {"spellSlot": false} and "casting": true on the button that casts it. Higher-level dice go in each damage part's "scaling".
8. A rule the text doesn't state (the general rule for drinking a potion, a default duration): only if you need it, and then say so in "leftOut" with "assumed": true and the rule you used. The creator reviews those.
9. Never write advancements (grants, choices, Trait). Where a kind's guide allows "native" or "scales", use those instead; anything else about advancement goes in "leftOut". That is no reason to leave out what a choice does: CHOICES AND LEVELS says how.
10. Reply with one JSON object in a \`\`\`json fence, in the REPLY shape, and nothing after it. Notes for the creator go in "why" and "leftOut", not outside the fence.

REPLY
{
  "records": [
    {
      "key": { ...the record's key exactly as given... },
      "parts": [ { "says": "DC 15 Con save or 2d6 poison", "held": "save Bite" }, { "says": "at 0 hit points it turns to stone", "held": "nothing: the GM rules on it" } ],   // rule 0, a few words each; your worksheet, nothing in it reaches Foundry
      "verdict": "keep" | "change",
      "why": "one sentence a creator can read",
      "sideData": "keep" | "remove",                                      // only when the record has the creator's side data; "remove" takes their entry out of the file, and the activities and effects you don't drop still stay
      "type": "consumable",                                               // items only: the dnd5e document type, when the converter's can't hold what the text does
      "system": { ...item fields that differ, e.g. "uses"... },          // optional
      "activities": [ { "quote": "...", "foundryId": "<converter id it replaces, optional>", "type": "...", ... } ],  // optional
      "effects": [ { "quote": "...", "foundryId": "<short id an activity links to>", "name": "...", ... } ],         // optional
      "native": [ { "field": "...", "value": ..., "quote": "..." } ],     // only where the kind's guide allows it
      "scales": [ { "identifier": "...", "type": "number", "scale": { "3": 1 }, "quote": "..." } ],  // only where the kind's guide allows it
      "leftOut": [ { "quote": "...", "reason": "...", "assumed": true } ] // optional; "assumed" only for rules 6 and 8
    }
  ]
}
One entry per record you were given, in the same order.`;

export const SHAPES = `SHAPES (dnd5e {{DND5E_VERSION}}; leave out any field at its default)

Every activity
  type: attack | save | check | damage | heal | utility | cast | summon | enchant | transform | teleport | forward
  name: short label, only when the record has more than one activity ("Place Curse", "Escape"). A name does nothing, and neither does "condition": dice, a cost or a number only written there are missing. Dice the text has for what the button does are rolled by it, as its damage, healing or roll, also when they are added to someone's attack ("your next hit deals an extra 1d8": a damage activity)
  activation: { type: ENUM activation, value: number (default 1), condition: "When you take damage" (a trigger in words) }   // type is required on an activity you add, except on a spell or a cast activity ("special" with the trigger in condition when no other fits)
  consumption: { targets: [ { type: ENUM consumption, value: "1" ("-1" gives one back, "-3d4" adds that many), target: "", scaling: { mode: "amount" | "level", formula: "5" } } ],   // scaling's formula: what each further step adds, 1 when left out ("5 hit points per level" is value "5" and formula "5"). target: for itemUses empty for this record's own uses, or another feature's pool by its identifier ("feat:second-wind"; see POOLS); for spellSlots the lowest slot level ("1"), and for "a slot of 1st level or higher" also scaling mode "level" and the consumption's scaling allowed (never a warlock's Pact Magic slot: that is type "attribute" with target "spells.pact.value", its level @spells.pact.level); for material the item it spends, by the identifier given under the record ("items its text could spend"), never empty
                 scaling: { allowed: true, max: "formula" },   // let the user spend more (pools, upcasting a feature)
                 spellSlot: false }                             // only for spells, see rule 7
  uses: { max: "formula", recovery: [ { period: ENUM recovery, type: "recoverAll" | "loseAll" | "formula", formula: "1" } ] }  // uses of this activity alone; loseAll: they are gone then
  range: { value: "60", units: "ft" | "self" | "touch" | "spec" | "any", special: "" }   // "self" when left out, so a distance needs its "ft"
  target: { affects: { type: ENUM target, count: "1", choice: false, special: "" }, template: { type: ENUM area, size: "15", width: "5" (a line's, always; a wall's thickness), height: "40" (a cylinder's or a wall's, always), count: "1" } }
  visibility: { level: { min: 5 }, identifier: "" }   // the button is there from this character level on ("starting at 5th level"); with a class's identifier, from this level of that class. For a record that comes earlier than what the button does
  duration: { value: "1", units: "inst" | "round" | "minute" | "hour" | "day" | "perm" | "spec", concentration: true }
  effects: [ { foundryId: "<an effect's foundryId>", onSave: false, level: { min: 3, max: 4 } } ]   // the effects this activity applies; level: only at these levels, the slot's for a spell, else the character's ("8 hours with a slot of 3rd or 4th level": an effect for each duration, each with its levels)
  "override": true goes inside activation, range, target or duration, never on the activity: on a spell or a cast when that field differs from the spell's, on a weapon for a range other than the weapon's

attack   attack: { ability: ENUM ability | "spellcasting" | "" (the item's own), type: { value: "melee" | "ranged", classification: "weapon" | "spell" | "unarmed" }, bonus: "formula", flat: false, critical: { threshold: 19 } }
                 // a weapon's attack, a feature's, a feat's, a creature's and a spell's add the proficiency bonus by themselves: "@prof" there counts it twice. Only a ring's, a wand's or another wonder's lacks it: "bonus": "@prof"
                 // damage from anything but a weapon adds no ability modifier by itself: "bonus": "@mod" in the part when the text adds it, and also, as the rules have it, for an unarmed strike, claws or a weapon that is only in the text ("your unarmed strikes deal 1d6", quills you throw for 1d12). Not for a spell attack, for dice added to another weapon's hit, for a hit whose whole damage the text gives ("on a hit, the target takes 6d10 lightning damage"), or for a number a creature's text gives
                 // finesse, or a choice of Strength or Dexterity, for an attack that isn't a weapon document's: "ability": "none" with "bonus": "max(@abilities.str.mod, @abilities.dex.mod)", and the same "bonus" in its damage part in place of "@mod" (a choice the text gives for the damage alone goes in that part alone). Left "" it takes Strength for melee, Dexterity for ranged. On a weapon document it is the property "fin"
         damage: { includeBase: true (the weapon's own damage, the default; false for a hit that deals none of it: a grapple, a trip, a roll that only decides something), critical: { bonus: "formula" } (more damage on a critical hit only), parts: [DAMAGE] }
save     save: { ability: [ENUM ability, ...], dc: { calculation: "spellcasting" | ENUM ability | "", formula: "13" } }   // calculation "" means formula
         damage: { onSave: "half" | "none" | "full", parts: [DAMAGE] }    // "half" only when the text says half on a success
check    check: { associated: [ENUM skill or tool], ability: ENUM ability, dc: { calculation, formula } }
damage   damage: { parts: [DAMAGE], critical: { allow: true } }           // damage with no roll to hit and no save; critical.allow when it comes with a hit, so a critical hit doubles it
heal     healing: DAMAGE with types ["healing"] or ["temphp"]
utility  roll: { name: "", formula: "1d4" }                               // a roll that isn't damage, healing, an attack or a save
cast     spell: { uuid: "@spell[Name|Source]", level: number, ability: ENUM ability (only when the text names the one it is cast with, "using your Constitution"; left out it is the user's own), challenge: { override: true, attack: "formula", save: "formula" } (its own attack bonus and DC: "13", "12 + @abilities.cha.mod"),
           properties: ["vocal", "somatic", "material"] }   // what this casting does without: all three from an item; add "concentration" when the text says it needs none.
           // a cast can't change what the spell deals: when the text gives it another damage type, say so in the button's name ("Shatter (psychic damage)") and in leftOut.
           // a cast applies no effects of the record's ("effects" goes on another button) and never takes a spell slot: right for "without a spell slot", at will, or with uses or charges of its own. A spell the text only teaches or prepares, to be cast with slots, gets none: it would be free
summon   profiles: [ { name: "...", uuid: "@creature[Name|Source]", count: "1", level: { min: 4 } } ]   // level: offered from this level on, the slot's for a spell, else the user's ("a wight from a 4th-level slot"); a transform's profiles take it too
         or any creature of a kind: summon: { mode: "cr" }, profiles: [ { cr: "5", types: [ENUM creature type], count: "1" } ]   // cr takes a formula ("@item.level"); the user picks one when they use it
         match: { proficiency: true (its proficiency bonus becomes the user's), attacks: true (it attacks with the user's spell attack bonus), saves: true (its saves use the user's spell save DC) }, bonuses: { hp: "formula", ac: "formula", attackDamage: "formula", saveDamage: "formula" }, tempHP: "formula"   // what the text gives the creature beyond its statblock, in the user's numbers: "its hit points increase by your wizard level" is hp "@classes.wizard.levels". An effect the button applies lands on the creature: for a speed, a resistance, a bonus to its attack rolls
transform  transform: { mode: "cr", preset: "wildshape" | "polymorph" | "polymorphSelf" }, profiles: [ { cr: "1", types: ["beast"] } ]   // preset: what the new body keeps, as Wild Shape does, as Polymorph does, or looks only
         or named forms: transform: { mode: "", preset: "wildshape" }, profiles: [ { name: "...", uuid: "@creature[Name|Source]" } ]
         when the text says what stays and the preset differs: transform: { customize: true, mode }, settings: { keep: [ what stays the user's: "physical" | "mental" (ability scores) | "saves" | "skills" | "gearProf" | "languages" | "class" (proficiency bonus) | "feats" | "items" | "spells" | "bio" | "type" | "hp" | "tempHP" | "resistances" | "vision" ], merge: [ "saves" | "skills" ] (the better of both), tempFormula: "temporary hit points it gives" } in place of the preset; everything else is the new form's. "You take its game statistics but keep your Intelligence, Wisdom and Charisma" is keep ["mental", "bio"]. wildshape keeps bio, class, feats, hp, languages, mental, tempHP, type and merges both; polymorph keeps hp and type (in a world with the 2014 rules both take the new form's hp and type)
teleport teleport: { override: true, value: "30", units: "ft" }                  // how far the one who teleports goes; "override" always, or it is the activity's range

DAMAGE  { number: 2, denomination: 6, bonus: "formula", types: [ENUM damage],   // never without a type: when the text leaves it open ("the weapon's type", "a type you choose", "its element"), all it can be, and the user picks one on each roll
          custom: { enabled: true, formula: "formula" },             // only when it isn't NdM + bonus; a die count from a formula goes in brackets: "(@prof)d6", "(@item.level + 1)d10"
          scaling: { mode: "whole" | "half" | "", number: 1, formula: "" } }  // per spell level / scaling step

FORMULAS may use: numbers, dice, + - * /, floor() ceil() max() min(),
  @mod (the activity's ability modifier), @prof, @abilities.<ability>.mod, @attributes.spell.mod (spellcasting modifier),
  @attributes.hd.largest (the user's Hit Die, as "d10": one roll of it is "1@attributes.hd.largest"; a cost of one is consumption type "hitDice" with target "largest"), @classes.<class identifier>.levels (the level in that class: "your fighter level"), @details.level (character level: "your level"), @attributes.movement.speed (walking speed), @attributes.hp.max, .value and .temp (the user's maximum, current and temporary hit points; not in an effect), @scale.<identifier>.<scale identifier> (only those in CONTEXT or CLASS SCALES, or a scale you add),
  @item.uses.max, @item.uses.spent, @scaling (from consumption scaling: 1 for the plain use, 2 with one step more, so "10 feet, 5 more for each further charge" is 5 + 5 * @scaling and the level of the slot spent is @scaling), @item.level (a spell's cast level)
  @mod, @scaling and @item… belong to an activity. An effect that is always on doesn't know them and counts them as 0: a bonus that follows the charges left goes in "leftOut". One an activity applies takes them with "replacement": "origin", as they are at that moment

CHOICES AND LEVELS
  A choice the text offers ("one of the following", "choose three"): write every option on this record. A button per option that does something, named for it; what an option gives all the time, an effect named for it with "transfer": true and "disabled": true, so the player turns on what they chose. Name in leftOut what is to turn on. Never answer with none of the options.
  What is true only at times ("while carrying a weapon", "against creatures you have marked") and a KEY holds: the same, "transfer": true and "disabled": true, with a name that says when to turn it on.
  A number that grows with a level where the kind's guide has no SCALES (a species' trait, a feat): a formula on @details.level. min(1, floor(@details.level / 11)) is 0 before level 11 and 1 from then on, so "1d8, 2d8 at 11th level, 3d8 at 17th" is { custom: { enabled: true, formula: "(1 + min(1, floor(@details.level / 11)) + min(1, floor(@details.level / 17)))d8" } }.
  A unit that changes with level (1 minute, then 1 hour): a button for each, named with its level, each with an effect of its own duration.

ITEM FIELDS (system), only what differs:
  uses: { max: "formula, no dice", spent: 0 (how many are already gone when it is found), recovery: [ { period, type, formula } ], autoDestroy: true (consumables used up) }
  type: { value: ENUM item subtype, subtype: ENUM its own subtype (ammunition, a poison), baseItem: "" }      // only if the converter's is wrong or lacks it
  properties: [ENUM property]                          // only those to add; the converter's stay
  damage: { base: DAMAGE, versatile: DAMAGE }          // a weapon's own damage, one-handed and two-handed: when you make the item a weapon, or the text gives other dice than the converter's
  magicalBonus: 1                                      // a weapon's bonus to attack and damage rolls, when only the text gives it
  range: { value: 60, long: 120, units: "ft" }         // a weapon's normal and long range, when only the text gives them: an activity's range has no "long"
  weight: { value: 100, units: "lb" }                  // only when the text gives it and the record's own fields don't
  quantity: 20                                         // a bundle used up one piece at a time ("Arrows (20)") that the converter's reading has no quantity for; then "weight" is one piece's, and the price stays the whole bundle's
  proficient: 1                                        // a weapon or armor whose text makes its holder proficient with it
  attunement: "required" | "optional"                  // only when the text asks for attunement and the converter's reading has none

EFFECT  { foundryId: "short id (letters and digits, up to 16)", name: "...", statuses: [ENUM status],
          changes: [ { key: KEY, mode: "add" | "override" | "upgrade" | "downgrade" | "multiply" | "custom", value: "...", replacement: "origin" | "target" } ],
                    // replacement: whose numbers an @ in the value takes, always said for an effect an activity applies: "origin" the user's ("they add your Charisma modifier": "@abilities.cha.mod"), "target" those of whoever gets it. Left out when "transfer" is true: it's the wearer's
          duration: { value: 1, units: "minutes" | "hours" | "rounds" | "turns" | "seconds" }
                    or, ending on a turn or a rest, { expiry: "sourceStart" | "sourceEnd" | "targetStart" | "targetEnd" | "turnEnd" | "shortRest" | "longRest" },
                    // source: whoever used the item; target: whoever has the effect. "until the start of your next turn" is sourceStart, "until the end of its next turn" targetEnd. None of the four ends on the turn it was applied: "until the end of this turn" (the current one) is turnEnd
          transfer: true }   // transfer: always on while the item is held or the feature owned; otherwise it's applied by an activity
  An effect does only what its changes and statuses say. Go through what the text says of the state part by part, and write a change for each part a KEY holds ("staggered: -2 to Armor Class and disadvantage on its attacks" is two changes). One with only a name ("Trapped") is for a state no KEY or status holds any part of.
  KEY must be one of KEYS; look there before saying dnd5e has none.`;

/** Changing another item, for the kinds that do: the other kinds' prompts leave
 * the enchant type out. The change keys follow it (`itemKeyBlock` in prompt.ts). */
export const ENCHANT_KINDS: ReadonlySet<string> = new Set(['item', 'spell', 'feature', 'feat', 'reward', 'charoption']);
export const ENCHANT = `ENCHANTING (changing an item: the user drops the item they choose on the chat card)
enchant  effects: [ { foundryId: "<an ENCHANTMENT's>", riders: { effect: [ { foundryId: "<an EFFECT's>" } ] } } ]   // riders: only for what the item's bearer has meanwhile
         restrictions: { type: "weapon" | "equipment" (armor, a shield, clothes) | "consumable" (ammunition) | "tool" | "loot" | "container", categories: [ENUM item subtype], properties: [ENUM property, any of them], allowMagical: true }   // leave allowMagical out only when the text says nonmagical. One type each: a weapon or ammunition takes two activities with the same enchantment
         enchant: { self: true }                                          // only when it changes this item itself: each use turns it on or off
  A weapon that attacks and deals damage with the user's spellcasting ability: { key: "activities[attack].attack.ability", mode: "override", value: "spellcasting" }. What its bearer gets (a speed, an Armor Class) is no change of the item: a rider.
ENCHANTMENT  { foundryId, name, type: "enchantment", changes: [ { key: ITEM KEY, mode, value } ], duration }   // goes in "effects"; no transfer, no statuses`;

const SPECIES_FIELDS = [
  'size', 'speed', 'darkvision', 'blindsight', 'creatureTypes',
  'skillProficiencies', 'toolProficiencies', 'weaponProficiencies',
  'armorProficiencies', 'languageProficiencies', 'resist', 'immune',
  'vulnerable', 'conditionImmune', 'feats', 'additionalSpells',
];
/** The native 5etools fields a kind may propose (ADVANCEMENT-SPECIES.md
 * section 7, ADVANCEMENT-CLASSES.md section 6), by the record's prop. */
export const NATIVE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  race: SPECIES_FIELDS,
  subrace: SPECIES_FIELDS,
  background: [
    'skillProficiencies', 'toolProficiencies', 'languageProficiencies',
    'weaponProficiencies', 'armorProficiencies', 'expertise',
    'feats', 'additionalSpells', 'ability', 'startingEquipment',
  ],
  classFeature: [
    'skillProficiencies', 'toolProficiencies', 'weaponProficiencies',
    'armorProficiencies', 'languageProficiencies', 'savingThrowProficiencies',
    'expertise', 'resist', 'immune', 'vulnerable', 'conditionImmune', 'options.count',
  ],
  subclassFeature: [
    'skillProficiencies', 'toolProficiencies', 'weaponProficiencies',
    'armorProficiencies', 'languageProficiencies', 'savingThrowProficiencies',
    'expertise', 'resist', 'immune', 'vulnerable', 'conditionImmune', 'options.count',
  ],
  class: [
    'optionalfeatureProgression', 'casterProgression', 'spellcastingAbility',
    'featProgression',
    'startingProficiencies.skills', 'startingProficiencies.toolProficiencies', 'startingProficiencies.weaponProficiencies',
    'startingEquipment', 'startingEquipment.defaultData', 'multiclassing.proficienciesGained',
  ],
  subclass: ['additionalSpells', 'optionalfeatureProgression', 'featProgression', 'casterProgression', 'spellcastingAbility'],
  feat: ['additionalSpells'],
  optionalfeature: ['additionalSpells'],
  reward: ['additionalSpells'],
};

const SPELLS_HOW = `"additionalSpells" holds the spells a record teaches or always prepares, which are then cast with slots: [{ "ability": "cha" (only when the text names one; a choice is {"choose": ["int", "wis", "cha"]}), "prepared": { "3": ["bless|phb", "shield|phb"], "5": [...] } }], each spell as its tag names it ("name|source"), by the level it comes at ("_" for from the start), "known" instead of "prepared" for spells learned; { "daily": { "1": ["bless|phb"] } } in place of the list when the text also gives a casting without a slot each Long Rest ("rest" for a Short or Long one). A spell the player picks ("one cantrip from the bard spell list") is { "choose": "level=0|class=Bard", "count": 1 } in place of its name (add "|school=E" when the text limits the school). A leveled spell in a plain list, also under "innate", takes a slot each time, so one the text gives without a slot needs its "daily" or "rest", or { "will": [...] } for one cast at will: { "innate": { "1": { "will": ["detect magic|phb"] }, "3": { "daily": { "1": ["sleep|phb"] } } } }. They are granted from it, so write no button for them.`;

const NATIVE_HOW = `NATIVE FIELDS: where a record's text grants something a 5etools field holds but the record lacks the field, propose the field in "native": { "field", "value" (in the 5etools brew schema's shape, as other records use it), "quote" }. The converter turns these fields into advancements; never write the advancement yourself. Only these fields, and never one the record already has unless the text contradicts it. "value": [] takes away one the text gives nothing of, or only at times (then it is an effect to turn on):`;

const LANGUAGES_HOW = `"languageProficiencies" is [{ "common": true, "any": 1 }]: a language the player picks is "any": 1, or "anyStandard": 1 when the text says a standard one. One the text names and 5etools doesn't know goes in by its name in lower case and the record's source, "umbral|SRC": true, and is put on the sheet by that name. "other": true puts nothing there: where the record has it, give the whole field again with what the text says.`;

const CLASS_HOW = `"optionalfeatureProgression" is what a player picks from a list as the class grows, and the only thing that asks them: [{ "name": "Wicks" (the feature that brings it), "featureType": ["WK"], "progression": { "1": 2, "5": 3, "11": 4 } }], each level where the number grows with how many the character has by then in all, from the table or the text. A list whose better options open at a later level is an entry for each step, of the same name and with all the types open by then, its progression counting only the picks from that step on. The types are those under OPTIONS TO PICK in the CONTEXT, one the feature's own link names ("optionalfeatures|feature type=FS:X", also when this file has none of it), and the rule books' own: "FS:F" a fighting style, "EI" an eldritch invocation, "MM" metamagic, "MV:B" a maneuver. "featProgression" is the same for feats the class gives beside its Ability Score Improvements, counted the same way: [{ "name": "Feat", "category": [], "progression": { "1": 4, "2": 7 } }] is four of any feat at 1st level and three more at 2nd ("category": ["O"] an origin feat, "G" a general one, "FS" a fighting style). "casterProgression" is for one who casts with spell slots: "full", "1/2", "1/3", "pact" or "artificer" (half, from 1st level), the nearest to the slots its table or text gives, with its "spellcastingAbility" ("int"). The numbers in a table of its own are used in place of dnd5e's. Slots that are all of one level ("Spell Slots" and "Slot Level" columns) are "pact" when a Short Rest gives them back, "full" when only a Long Rest does. One who pays for spells with something else has no slots: "value": [] takes "casterProgression" away. "startingProficiencies.skills" is [{ "choose": { "from": ["arcana", "history"], "count": 2 } }], "startingProficiencies.toolProficiencies" [{ "smith's tools": true }] or [{ "any": 2 }], "startingProficiencies.weaponProficiencies" the whole list with each weapon by name, [{ "simple": true, "glaive|phb": true, "halberd|phb": true }], for a kind dnd5e has no group of ("polearms": every one of the rule books'). "startingEquipment.defaultData" is the whole list, [{ "_": [{ "item": "javelin|phb", "quantity": 5 }, "explorer's pack|phb"] }, { "a": ["chain mail|phb"], "b": [{ "equipmentType": "weaponMartial" }] }], "special" in place of "item" only for what is no item; a record with no "startingEquipment" at all takes that field instead, { "entries": [the text's lines], "defaultData": [...] }.`;

const FEATURE_HOW = `On a feature, a proficiency that becomes Expertise for who has it already is "skillProficiencies": [{ "stealth": true }] with "expertise": [{ "stealth": true }, {}]. The converter reads save proficiencies and Expertise from a feature's text, too: where its reading grants one the text gives only at times, or to someone else, "value": [] on that field takes it away. "options.count" is how many options of the list in a feature's text the character gets for good. The converter lets the player pick that many when they gain the feature. When the text gives all of them and has them choose at each use ("when you hit, choose one of the following effects"), it is the number of options in the list, and all are granted.`;

const SCALES_HOW = `SCALES: a number that grows with class level in the feature's prose and isn't a CONTEXT scale value ("10 feet, 15 feet at 14th level"): give "scales": [{ "identifier": "kebab-case", "type": "number" | "dice" | "distance", "scale": { "<level>": value, ... }, "quote" }], and use it in formulas as @scale.<the feature's identifier from its reading>.<identifier>. A distance scale's value is a number of feet; a dice scale's is "1d6".`;

const native = (props: string[]) =>
  `${NATIVE_HOW}\n${props.map((p) => `  ${p}: ${NATIVE_FIELDS[p].join(', ')}`).join('\n')}${props.some((p) => ['subclass', 'feat', 'reward', 'race', 'background'].includes(p)) ? `\n${SPELLS_HOW}` : ''}${props.some((p) => ['race', 'background'].includes(p)) ? `\n${LANGUAGES_HOW}` : ''}${props.includes('class') ? `\n${CLASS_HOW}\n${FEATURE_HOW}` : ''}`;

export const KIND_GUIDES: Readonly<Record<string, string>> = {
  spell: `KIND: spells
Each record is a 5etools spell. Its casting time, range, area, duration, components, saving throw and damage type are already on the spell; the converter made one activity from its first attack, save, damage or healing sentence.
Look for what that misses:
- a second thing the spell does later, on a later turn or as a different action (a curse's damage, a weapon you command, a beam you sustain): its own activity, with "consumption": {"spellSlot": false} and its own activation (override) if it isn't the casting time;
- a state the target is left in ("is cursed", "is Restrained") that lasts: an effect, linked from the activity that applies it;
- damage on a failed save only: "onSave": "none"; half only when the text says "half as much damage";
- higher-level text: put the dice it adds in each part's "scaling" ("whole", number = dice per level), and note what isn't dice in leftOut;
- a cantrip whose damage grows at 5th, 11th and 17th level: each part needs "scaling": {"mode": "whole", "number": 1}, or it stays as it is at every level. Write it when the converter's reading lacks it.
One activity stays the casting: it takes the spell's casting time and slot, and starts its concentration. When the spell makes something you then use (a blade, a whip), the casting is a utility and the attack with it a button for later. A spell whose own range and target are the caster ("Self") while a button of it is for someone else (a creature that hits you saves, the one you name is cursed) needs that button's own: "target": {"override": true, "affects": {"type": "creature", "count": "1"}} and its "range" with "override". A slot level that changes how it is cast (no concentration from 5th level on, lasts until dispelled with a 9th-level slot) needs a second button for the casting, named for that slot, with all the first one does and its own "duration": {"override": true, ..., "concentration": false}; it spends the slot like the first. A button on a spell of 1st level or higher asks for a slot level and never for an amount, and @scaling there is the slot: for "spend any number of points" of a pool the spell makes, write a button for 1 point and one for a larger round number, each with its number in its name. No native fields for spells: advice about the spell's 5etools fields goes in leftOut.`,
  item: `KIND: items
Each record is a 5etools item. The converter read its fields only: type, price, rarity, attunement, weapon and armor stats, bonuses, resistances, speeds, charges and when they come back, attached spells. It read nothing in the text. What the item does, when, for how long and how often is yours to write, from the whole text.
A field doesn't say when it counts, so compare each of the converter's effects with the text. One that is always on while the text gives it only for a time, once used or under a condition is wrong: change it by its id. Given by a use: "transfer": false, its duration, and the activity that gives it names it. Dependent on what dnd5e can't tell ("against ranged attacks"): "disabled": true, with a name that says when to turn it on. One that counts nearly all the time ("while you aren't blinded", a robe's "while you aren't wearing armor") stays on, with a name that says when to turn it off. Drop it when the text gives no such thing to the bearer, or gives it once and for good (a book that raises a score when read), and say so in "why".
Its notes say what the fields left open (a bonus to Armor Class, a proficiency, what a spell costs): settle each from the text.
Look for:
- using it: drinking a potion, setting a trap, reading a scroll: an activity with that activation. The converter's plain "Use" of something used up only stands in for it: when using it does no more than apply an effect, change that one by its id; else drop it by its id and write the right activity (when the text doesn't say what using it takes, "action", with an assumed leftOut as rule 8 says); a consumable used up has system "uses": {"max": "1", "autoDestroy": true} and its activity spends "itemUses" 1;
- what it does to the user or a target while it lasts: an effect, applied by the activity (not transfer);
- what it does just by being worn or held (a resistance, a speed): an effect with "transfer": true;
- light it sheds, always or once lit: an effect with the token.light keys, applied by the activity that lights it. The converter writes one from the record's light, turned off ("disabled": true) because the field doesn't say when it shines: don't write a second one. When someone lights it, the activity names it by its id, and "effects" gives that id "transfer": false; light that is always on gives that id "disabled": false; light that something else sheds (a sphere the item makes, a bolt it fires) isn't the item's: drop it;
- a condition the book defines itself (CONDITIONS in the context): an effect of that name doing what its definition says, as far as KEYS and dnd5e's statuses go;
- saves the item forces, with the DC the text gives, or the user's own (rule 6), also when the text means its maker's;
- something the user puts on another item (an oil, a whetstone, a wax for armor): an enchant activity with an ENCHANTMENT, never an effect on the user or an enchantment with no changes. "Spend 10 minutes honing a blade with this stone. For 1 hour, the blade deals an extra 1d4 cold damage": {"type": "enchant", "activation": {"type": "minute", "value": 10}, "effects": [{"foundryId": "honed"}], "restrictions": {"type": "weapon", "categories": ["simpleM", "martialM"], "allowMagical": true}} with {"foundryId": "honed", "name": "Honed", "type": "enchantment", "changes": [{"key": "name", "mode": "override", "value": "Honed {}"}, {"key": "system.damage.parts", "mode": "add", "value": {"number": 1, "denomination": 4, "types": ["cold"]}}], "duration": {"value": 1, "units": "hours"}}. What dnd5e can't hold the item to ("one that deals slashing damage", "for its next three hits") stays in the text;
- text that only gives an action, with nothing to roll: a utility named "Use" with that activation, and what it spends;
- extra damage on a hit: it belongs in the attack, not in an activity of its own. Change the converter's attack (its id as "foundryId") and add the damage to its "parts", with "includeBase": true. When only some hits deal it (a charge spent, while the blade burns, against one kind of creature), add a second attack named for the item and when it applies ("Ember Blade (Dragons)"), holding all the damage of such a hit and what it spends, so the plain attack still rolls right. Damage the user pays for once they have hit ("when you hit, you can expend 1 charge to deal…") is a damage activity instead, so a miss spends nothing, and so is that of an item with no attack of its own (a ring that adds to your attacks): the trigger in "condition", and "critical": {"allow": true}. Damage a critical hit alone adds is the attack's "critical": {"bonus"}. A hit that deals the weapon's damage as another type is an attack with "includeBase": false and the weapon's own dice in "parts", with that type. Damage behind a save goes in the save;
- an item that is wielded and casts spells: an attack and its cast activities, not one or the other. The converter writes a cast for each of the record's "attachedSpells", with the charges or daily uses the field gives. A save DC, an attack bonus, the ability it is cast with, a casting time other than the spell's own ("as an action" for a spell of 10 minutes), a level, more charges for a higher level, a cost or a limit the text gives: add it to that cast by its id. A cast from an item never spends the user's own spell slots, so when the text gives the spells to be prepared or cast with those (a spellbook, "you always have these spells prepared"), drop those casts and say in leftOut which spells to add to the sheet. Never write a plain button for a spell one of those casts already covers: the cast is the button. Add a cast for a spell the text casts and "attachedSpells" lacks, and for each one named under the record as not cast by the creator's side data. Where the text gives a cast other uses or another DC than the converter's ("at will", not once a day), change that cast by its id; if the converter has none yet, say so in leftOut;
- an item the text lets you wield as a weapon that the converter didn't read as one (a staff wielded as a quarterstaff): "type": "weapon", with system "type" (its value and "baseItem") and "damage"; dice the text doesn't give are a rule you assume: name them in a leftOut with "assumed": true;
- a use that rolls on a table: that roll, on the activity that uses it (a utility with "roll": {"formula": "1d100"}), spending what the use spends;
- a property only the text gives: a thrown weapon that comes back ("ret"), an item that serves as a spellcasting focus ("foc"), one made of adamantine ("ada") or silvered ("sil"); a critical hit on a lower roll, on the attack ("critical": {"threshold": 19});
- a creature that can't take actions or reactions is Incapacitated: give its effect that status;
- a roll only the GM makes, once (how many weeks until it hatches), stays in the text: it needs no activity, and no other type to hold one;
- an effect only the text states is usually right to add, but check each one against its sentence first: who it is on, how long it lasts, every number. A change that would apply more widely than the sentence (advantage against some creatures only) goes in leftOut; keep the effect with its name and duration.
USES: with their recovery whenever dnd5e has one for it ("24 hours" is daily). Read when they come back and correct the converter's if it differs. When the text tells them another way:
- hours of study or work: an activity with activation {"type": "hour", "value": 48};
- "for 7 days": the duration of the activity or its effect. A wait dnd5e has no recovery for ("not again for 7 days"), or uses that never come back: the uses without a recovery. The text says the rest, so it needs no leftOut;
- a rolled number of uses it is found with ("1d6 + 3 beads"): the converter rolled it once, and a GM can change it, so leave its number. If it didn't, give the most the roll can come to ("max" takes no dice) and the roll in leftOut;
- a wonder used up piece by piece (beans, beads, cards): the pieces are its uses, each activity spends 1 of them, and nothing brings them back;
- charges already gone ("it has 3 charges left" of 9): "spent": 6. An item that starts empty and gains charges: "spent" the same as "max", and an activity for the gain whose consumption gives them back;
- several things that each come back on their own ("each spirit once per Long Rest"): an activity for each, with "uses" of its own, not one shared pool;
- one use for several things ("you can cast either spell, and then not again until dawn"): the item's own uses ("max": "1", with that recovery), and each activity spends "itemUses" 1. When its uses are its charges already, each has a use of its own, and a name that says they share it ("Haste (or Slow, once per dawn)");
- one record for several rarities ("the bonus is determined by the weapon's rarity"): for a magic bonus, an enchant activity named "Set Rarity" with an ENCHANTMENT for each ("Rare (+1)", system.magicalBonus "1"), which asks for one when used; what the bearer gets with it is a rider of each. It changes the item itself ("enchant": {"self": true}); on a MAGIC VARIANT leave that out and give it the restrictions of the variant's own enchant, with "allowMagical": true. For dice and DCs, an activity for each rarity, named for it ("Burst (Rare)").
A consumable with "autoDestroy" is deleted with its last use, and its other activities with it. When its text has something to roll or apply later (an after-effect, a second stage), set "autoDestroy": false so they can still be used.
TYPE: set the record's "type" when the converter's can't hold what the text does, or isn't what the thing is, with system "type": {"value": ENUM item subtype}, and say why in "why". Loot holds no activities and no uses.
- a type the book made up is loot of type "material" unless a field says more: right for a crafting part, wrong for something drunk, thrown, worn or held;
- plain gear whose text has you use, study or check something (a kit, a bell, a book you study): yours to decide. If there is something to do with it, it is equipment, with the activity, the check and the uses its text gives; if the text only describes it, keep it;
- gear used up or set off is a consumable. Gear that burns or spends something else isn't used up: a lantern is equipment, and lighting it spends the oil ("consumption" of type "material"; when no identifier under the record fits, leave the consumption out and say so);
- clothes (named clothes, a robe, a costume) are equipment of type "clothing", unless the description makes them something else. Tack a mount wears is equipment too: creatures equip things as characters do;
- something that holds things opens as a container ("type": "container", no system "type"). A container takes no activities and no uses, so one whose text also has a use, charges or spells is equipment of type "wondrous", which keeps them. Only what things are kept in: don't make one of something that makes or pours out a liquid;
- an item that passes for another until it is identified keeps that one's type, so players can't tell: one that looks like a bag of holding is a container, and what a container can't hold goes in leftOut.
MAGIC VARIANT (prop "magicvariant"): what you write describes the item it enchants, the weapon or armor in the bearer's hands, and goes there. Its enchant activity stays: leave that one alone. The enchanted weapon keeps its own plain attack, so add an attack only for what it does beyond that.
SIDE DATA that says something else than the text (2d8 where the text has 3d8, a use the text doesn't limit): correct it, and say in "why" what was different.
If the item's 5etools "type" (in its text) looks wrong, say so in leftOut; that one isn't yours to change.`,
  creature: `KIND: creature traits and actions
Each record is one trait or action of a creature, given with the creature's statblock in CONTEXT. The converter already reads statblock phrasing: attack rolls ({@hit}), {@dc} saves, {@damage}, "Recharge 5-6", "X/Day". It misses what a trait or action does in plain words.
Look for:
- auras, regeneration, triggered reactions, death bursts: an activity with activation "special" and the trigger in "condition";
- conditions an action imposes: an effect with that status, linked from the save or attack;
- a DC worked out from the creature: "calculation": the ability it uses, as dnd5e computes 8 + modifier + proficiency; a DC the text gives as a number: "formula";
- summoning or casting: a "summon" or "cast" activity naming the creature or spell by 5etools tag;
- a creature someone summons, whose text means its summoner by "you" and "your": "@mod", "@prof" and "@abilities" here are the creature's own. dnd5e writes the summoner's on it: @flags.dnd5e.summon.level is the level of the spell (or of the feature's user), @flags.dnd5e.summon.mod its summoner's spellcasting modifier. "1d8 + 3 + the spell's level" (summonSpellLevel in a tag) is "bonus": "3 + @flags.dnd5e.summon.level"; "your spell attack modifier to hit" is an attack with "flat": true and "bonus": "@flags.dnd5e.summon.mod + @prof"; "your spell save DC" is "calculation": "" with "formula": "8 + @flags.dnd5e.summon.mod + @prof". The converter leaves these out of the rolls it read (its notes say so): add them to that activity by its id. When "@prof" stands for the summoner's, say so in leftOut.
Don't repeat damage the converter already has; check its reading first. No native fields for creatures.
A record with the key prop "monster" is a creature's own. It is here because words stand where its Armor Class, hit points or Challenge Rating belong, or because it goes by numbers of whoever it belongs to, and no entry of the file summons it; or because the creator's note asks for something, which then goes first. "its numbers" says what its document has now. Settle only that: its "parts" are its Armor Class, its hit points, its Challenge Rating and whose numbers it uses, and its traits and actions are for their own records. A plain creature that needs nothing is a "keep". What it may take:
- "system": {"hp": 200, "ac": 18}: plain numbers, for one the words only comment on ("18 (Natural Armor)", "200 (Damage Threshold 10)"). Give only the one its document lacks. The comment itself goes in leftOut when it does something in play. The same for "cr", its Challenge Rating: "15+" is 15, "1/2 [100 XP] without its rider" is "1/2", "its owner's level (minimum CR of 6)" is 6, with what raises it in leftOut. The creature's attacks, saves and DCs go by it, so give one whenever the words have a number for the creature. When they have none ("equal to your level", "see the table"), leftOut names the Challenge Rating and says what the GM sets;
- one "summon" activity, for a creature that belongs to a character (a companion, a familiar, a servant, a shape one takes) and goes by that character's numbers. It becomes a feature, "Summon <the creature's name>", for the character's sheet, which places the creature. "bonuses": "hp" and "ac" are the stat block's number less the one the document has, in the character's numbers: "5 + five times your ranger level" on a document with 0 hit points is "hp": "5 + 5 * @classes.ranger.levels", and "13 plus PB" on one with Armor Class 11 is "ac": "2 + @prof". "@details.level" is the character's whole level; a feature has no slot, so never "@item.level". "match": {"proficiency": true} when the creature's proficiency bonus is the character's, {"attacks": true} when it attacks with the character's spell attack bonus, {"saves": true} when its save DC is the character's spell save DC; "ability": "cha" beside them when the stat block names that modifier of the character's instead. Without "match" and "bonuses" it only places the creature, which still gives its rolls @flags.dnd5e.summon.level (the character's level here) and @flags.dnd5e.summon.mod. No "profiles": it places this creature. "activation" is what the text says it takes to call it, else {"type": "action"}. "description" is one plain sentence for the character's sheet: what is placed, and which of the character's numbers it gets. "quote" is the stat block's words for the number.
- "leftOut", for what no document can hold: a number that goes by the creature's own level (when the stat block doesn't give that level), by how many players there are, or by something no sheet has. "quote" the words, and let "reason" tell the GM in one plain sentence what to set by hand, naming the number: "Hit points: add 25 for each player character." With nothing else to give, the verdict is "keep". When the stat block does give the creature's own level, work the number out into "system", and name it in a leftOut with "assumed": true.`,
  vehicle: `KIND: vehicles
Each record is one part of a vehicle (a trait, an action, or something mounted on it), given with the vehicle in CONTEXT. The converter already reads its fields and statblock phrasing: attack rolls ({@hit}), {@dc} saves, {@damage}. A part with "mounted" in its text is a station on the sheet with the numbers there; one that attacks is a siege weapon already. No "type" on a part.
A vehicle has no proficiency bonus, no ability it attacks with and no spellcasting, so every number is the text's own: an attack is "attack": {"flat": true, "bonus": "6"}, a DC is "dc": {"calculation": "", "formula": "15"}, damage has no "@mod".
Look for:
- an attack whose bonus or damage the converter's notes say it didn't read ("+5 to hit" without a tag, a type of damage of the book's own): on its own activity by id, with the first damage roll of a weapon in "system": {"damage": {"base": DAMAGE}} and the rest in the activity's "parts". A type dnd5e doesn't have takes the nearest it has ("mega force" is force), and what is special about it goes in leftOut;
- an area, a second save, a condition it imposes, damage it repairs, a use a day or a recharge;
- what a station gives whoever works it, on that part's "system": {"crew": {"max": 2}, "cover": 0.5 (half), 0.75 (three-quarters) or 1 (total), "armor": {"value": 15}, "hp": {"value": 50, "max": 50, "dt": 10}}, only when its text says so and its reading lacks it;
- a bonus the vehicle always has: an effect with "transfer": true. One for its crew, its passengers or creatures nearby is an effect a button applies.
An action or station that only says what the crew does with it (steer, move, fire the ballistas) needs nothing more than the converter's.
A record with the key prop "vehicle" is the vehicle's own. "its sheet now" says what it has. Compare it with its fields and with everything its text says, its other parts too, and give in "system" only what the sheet lacks or has wrong:
- "ac", "hp", "dt" (damage threshold), "mt" (mishap threshold), "crew" (the most it has: 100 for "Crew (Min/Max) 40/100", with the least in leftOut; a crew listed by its roles is their sum, named in a leftOut with "assumed": true), "passengers", "price" (in gp): plain numbers;
- "kind": "land" | "water" | "air" | "space", where it goes: a ship that sails between stars is "space";
- "size": ENUM size;
- "cargo": {"value": 20, "units": "tn"} in tons, or "lb" for pounds;
- "speed": {"walk" | "fly" | "swim" | "climb" | "burrow": feet a round}, "hover": true, "pace": {"land" | "water" | "air": miles an hour};
- "actions": only when the text gives the vehicle a number of actions a turn by how much crew it has: the least crew for one action, for two and for three. "It can take 2 actions, only one with fewer than 40 crew, and none with fewer than 3" is [3, 40]. On their own records, the actions it takes with them then have "activation": {"type": "crew", "value": 1} (as many as each costs, "(2 Actions)" is 2), a weapon among those actions too; a weapon that one of its actions fires ("fires its ballistas") has "special".
It takes no activities, effects or native fields. When its text gives no Armor Class, hit points or kind, a leftOut says so by that name. Its immunities, ability scores and dimensions come from its fields, which the converter reads: any that only the text has go in leftOut. A number the text gives in words of its own ("Mega Hit Points 220") is still that number: write it, and say in leftOut what the words mean in play. What has no field (shield points, a fuel gauge, days of air) goes in leftOut, for the GM to keep. A sheet that has it all is a "keep".
A record with the key prop "vehicleUpgrade" is something to fit a vehicle with, an item to drop on its sheet; nobody has read its text yet. A weapon that attacks is "type": "weapon" with "system": {"type": {"value": "siege"}, "damage": {"base": DAMAGE}, "range": {"value": 120, "long": 480, "units": "ft"}} and an attack activity; anything else keeps its type. Its Armor Class, hit points and crew go in "system" as a station's do. What it changes on the vehicle all the time is an effect with "transfer": true and a key of the vehicle's ("system.attributes.hp.max", "system.attributes.movement.speeds.fly"). A price its text gives is "price": {"value": 2500, "denomination": "gp"} in "system"; a rule for fitting it stays in its text.`,
  feature: `KIND: class and subclass features
The records are features of one class (or subclass), given with that class in CONTEXT: its identifier, its scale values (what @scale.<class>.<id> can name), its other features. The converter already reads "N times per Long Rest", "a number of times equal to your X modifier", a feature's action type, spells it grants, and the class's advancements.
Look for:
- a pool of points ("a pool of N points", "you have N dice"): system "uses" for the pool, and activities spending "itemUses" with "scaling" when the user chooses how many;
- what the feature does when used: attack, save, damage, healing; a spell attack from a class feature uses "attack": {"ability": "spellcasting", "type": {"classification": "spell"}} unless the text names the ability;
- a feature that spends another feature's pool ("spend 2 ki points", "expend one Sorcery Point"): its button spends "itemUses" with that pool's identifier as "target" (the CONTEXT lists the class's features with theirs, POOLS dnd5e's own); with "scaling" when the user chooses how many. Only a pool neither has goes in leftOut, with the cost in the button's name;
- a number or die that grows with level in the class table: use the CONTEXT's @scale value, or CLASS SCALES for one of dnd5e's own classes (its Martial Arts die, Sneak Attack dice), never a new one; one that grows only in the prose: "scales";
- what the feature gives all the time (an Armor Class, a resistance, a doubled proficiency): an effect with "transfer": true;
- conditions and lasting penalties: effects;
- a feature its record says is listed again at later levels: when each time gives its whole benefit once more ("your Strength increases by 2", another language, a feat), "system": {"prerequisites": {"repeatable": true}} on that feature's own record, and it is granted again at each. Not when the later listing only says that the feature goes on or that its number grows (then "scales"), and not for one more pick from a list ("optionalfeatureProgression");
- spells the subclass gives, a list by level (domain, oath, patron spells) or one a feature's sentence teaches or always prepares ("you have the shield spell prepared"): "additionalSpells" on the subclass's own record (prop "subclass") when it is among the records and lacks the field, with every such spell of its features, each at the level the text gives it, else its feature's. A spell a feature only casts by itself is a cast there, not on this list.
The class's or subclass's own record (prop "class", "subclass") holds native fields only, never an activity or effect. Compare its fields and the converter's advancements with its table and with what its features say, and put right what differs:
- a list to pick from whose options are records of their own, named by a feature ("choose two from the list at the end of this class", a link to a page of options) or counted in a column, and that no progression of the record offers: "optionalfeatureProgression". Options written out in the feature's own text are held by that feature: its buttons and effects, no progression;
- spell slots in its table or text without a "casterProgression", or that field on one who casts without slots;
- feats it gives at set levels, also when it lists the feature that gives one several times at one level: "featProgression";
- starting skills, tools, weapons and equipment its text gives and the fields lack or count wrong, and a weapon proficiency the converter's advancements lack;
- multiclassing that is only prose: "multiclassing.proficienciesGained".
{{NATIVE}}
{{SCALES}}`,
  species: `KIND: a species and its traits
The records are one species and its traits (and lineages, the versions a player picks between). The converter already writes the species' size, speed, senses, creature type, and its advancements: an ItemGrant of its traits, a Trait advancement for proficiency choices, an ItemChoice of lineages.
For each trait, look for:
- a use: a reaction, a bonus action, "once per Long Rest", "a number of times equal to your Proficiency Bonus": an activity and system "uses";
- something always true (a resistance, an immunity, a speed): an effect with "transfer": true;
- extra damage or healing under a condition: a damage or heal activity whose "condition" says when;
- a rule dnd5e has no field for (sleeping, eating, reach on your own turn): leftOut.
On the species record (prop "race") only: native fields its traits' text grants. A trait shown there whole has no item of its own, so what it gives has to be in the species' fields: compare each with them. Compare "additionalSpells" with the text too: how often each spell is cast without a slot. What that field can't say (cast without components, at a level of its own, one use for several spells) is a cast activity on the trait, with its uses, and that spell then goes out of the field.
{{NATIVE}}`,
  background: `KIND: backgrounds
Each background comes with its feature (prop "backgroundFeature"). The converter writes its proficiencies, languages, starting equipment, ability scores and origin feat from 5etools fields, and the feature as an item.
Look for:
- a feature that does something with a roll, a use or a save: an activity, with system "uses" for a limited use;
- most background features are things a DM rules on (lodging, contacts, a reputation): answer "keep"; no activity is right for them;
- on the background record (prop "background"), native fields only, never an activity or effect: each thing its text or its feature grants that its fields lack or get wrong. Go through its lists one by one: skills, tools, languages, weapons ("weaponProficiencies": [{ "martial": true, "longbow|phb": true }]), Expertise ("expertise": [{ "history": true }], or { "anyProficientSkill": 1 }), equipment. A choice is { "choose": { "from": [...], "count": 1 } }, never one of its options granted. A feat, also one its feature gives or offers: "feats": [{ "alert|phb": true }], a pick of several as [{ "alert|phb": true }, { "skilled|phb": true }], any one as [{ "any": 1 }];
- its "startingEquipment" when it lacks things or coins the text lists, or has them in words only: the whole field again, [{ "_": ["common clothes|phb", { "item": "pouch|phb", "containsValue": 1000 }, { "special": "a letter from your mentor" }] }, { "a": ["dagger|phb"], "b": [{ "equipmentType": "weaponSimple" }] }]: a thing by its item's name and source, coins in copper pieces, "special" only for what is no item, "a" and "b" for a choice.
{{NATIVE}}`,
  feat: `KIND: feats and optional features
Each record is a feat, or an optional feature (an invocation, a maneuver, a class's options). The converter reads prerequisites, ability score increases, proficiencies, spells and regular phrasing ("as a Bonus Action", "N times per Long Rest").
Look for:
- what it does when used: an activity (attack, save, damage, healing, utility), with its activation and any limited use;
- something always true while you have it (a bonus to AC, a speed, a resistance): an effect with "transfer": true;
- one that spends another feature's pool ("expend a Battle Die", "one use of your Bardic Inspiration"): its button spends "itemUses" with that pool's identifier as "target" (its name in lower case with hyphens, for a feature of this file; POOLS has dnd5e's own). Only a pool neither has goes in leftOut, with the cost in the button's name;
- one that changes another feature: what it does as an activity if it has its own roll; else leftOut;
- spells it teaches or always prepares, when the record has no "additionalSpells" of its own: that native field. Spells it casts by itself ("once without a spell slot", "at will") are casts;
- other advancement: leftOut.
{{NATIVE}}`,
  reward: `KIND: rewards and boons
Each record is something a character is given in play: a blessing, a charm, a boon, a curse, a dark gift, a graft, a title. It becomes a feature on that character's sheet. A record with the key prop "boon" is what a cult gives its followers: "the cultist" or "the creature" in its text is whoever has it. The converter reads its spells field and regular phrasing ("as a Bonus Action", "once per Long Rest").
Look for:
- what it does when used: an activity (attack, save, damage, healing, utility), with its activation and any limited use;
- what it gives all the time: an effect with "transfer": true. A score that "increases by 2, to a maximum of 22" is "add" "2" on "system.abilities.con.value" and "upgrade" "22" on "system.abilities.con.max";
- what it takes: a curse's or a bargain's cost, a weakness, a lowered maximum, as much as its gift;
- one that changes in stages, or is true only at times ("after 2 weeks", "while in sunlight"): an effect for each stage or state, "disabled": true, named for when to turn it on;
- one that is gone once used ("the charm vanishes from you"): system "uses" with that many as "max" and no recovery, each button spending "itemUses". One that ends by time says so in a leftOut: nothing removes it from the sheet;
- a boon its text or its book calls epic, or gives past 20th level: "system": {"type": {"value": "supernaturalGift", "subtype": "epicBoon"}};
- spells it lets the character cast, when the record has no "additionalSpells" of its own: that native field, under "innate", { "limited": { "3": ["conjure animals|phb"] } } for three casts in all, none coming back; "3e" when each spell of a list has its three. A spell cast in its own way ("with a save DC of 20", "only on yourself") is a cast activity instead;
- what the GM and the players only talk about (a title's rank, a building and its costs, a story to play out): "keep".
{{NATIVE}}`,
  charoption: `KIND: character options
Each record is something a player and the GM settle on for a character outside its class and feats: a supernatural or dark gift, a secret, a transformation, a story path or thread, a profession, a feature that replaces a background's. It becomes one feature on that character's sheet that holds all its text, also when the text gives several traits by name. The converter reads its prerequisites and regular phrasing ("as a Bonus Action", "once per Long Rest").
Look for, in every trait it names:
- what it does when used: an activity (attack, save, check, damage, healing, utility) named for the trait, with its activation. The feature has one count of uses: a single limited trait has it as the system "uses", and every button of that trait spends it. Where two traits are limited apart, each button has "uses" of its own, and the converter's system "uses" are cleared: { "max": "", "recovery": [] };
- what it gives all the time: an effect with "transfer": true, one for each trait. A score that "increases by 2, to a maximum of 22" is "add" "2" on "system.abilities.con.value" and "upgrade" "22" on "system.abilities.con.max";
- what it costs: a flaw, a weakness, disadvantage it always has, as much as its gift;
- what is true only at times or from a stage on ("while in sunlight", "at Stage 2"): an effect with "disabled": true, named for when to turn it on;
- a score, a skill or a resistance the player picks: an effect for each, "disabled": true, and a leftOut saying how many to turn on;
- spells it lets the character cast, also a cantrip it teaches: a cast activity each, with the ability the text names and no slot. The record has no field for spells;
- features and feats it hands out that have a record of their own (named by a tag, or shown in place by a "statblock"): each is a document of its own that the text links to, for the player to add when they gain it. Nothing for them here, not their attacks either;
- background, goals, a table of quirks, how a story goes, what a rank costs: nothing. A record that is only that is "keep".`,
  facility: `KIND: bastion facilities
Each record is a room or building of a character's Bastion. It becomes a facility on the Bastion tab of that character's sheet, where dnd5e itself issues its order, counts the days and makes the player pay. The converter read its fields: level, size, order, hirelings; nobody has read its text yet. No "type".
dnd5e runs what an order takes: crafting, harvesting, recruiting, researching or trading needs no button, however many kinds of it the text gives ("Craft: Poultice", "Craft: Salve"). Its own button for the order is there already.
Look for:
- what its sheet counts, in "system", plain numbers, when its text gives one that its reading lacks or has wrong: "hirelings"; "defenders" (how many Bastion Defenders it houses); "creatures" (how many animals or mounts it keeps for trade); "stock" (how many GP of goods it holds); "profit" (the percentage a sale brings beyond the price, 10 for "10 percent"). One that grows with the character's level is what it is at the facility's own level, and leftOut says when to raise it. For the larger size, leftOut too;
- "enlargeable": true when the text lets it be enlarged and its reading doesn't;
- what a character gets from it: a charm, a benefit after a Long Rest there, a bonus for the next 7 days, a spell: a button, named for it, that heals or applies an effect with that duration, never an effect with "transfer": true. A spell the character casts with a charm, or that a hireling casts, is a "cast" activity with no slot, not a utility. Its activation is "longRest" or "special" with when it may be used in the "condition". One of several to choose from is a button each;
- a die or a table it rolls ("roll 1d100 for the house's winnings"): a utility with that "roll";
- a check, a save or an attack: that activity;
- how often, when the text limits it ("once every 7 days", "until the next Bastion turn"): "uses" in "system" that its button spends. dnd5e has no recovery by Bastion turns, so leave "recovery" empty and say in leftOut that the player puts it back by hand;
- a button the converter made for an order dnd5e has no word for: change it by its id into what that order does, or leave it when there is nothing to roll.
What it looks like, what it costs, who works there, what the GM decides: nothing. With only that, "keep".`,
  trap: `KIND: traps, hazards and objects
Each record is something the GM puts on the map: a trap, a hazard (mold, weather, bad ground), or an object (a siege weapon, a barrel, a door). It becomes an actor with one feature that holds all its text, and nobody has read that text yet: your answer goes on the feature. The GM clicks its buttons, and the characters save or are hit. No "type".
A record with the key prop "action" is one action of an object, an item of its own on the same actor. The converter has read its statblock phrasing ({@hit}, {@dc}, {@damage}), so check its reading first and add only what it misses.
None of them has a proficiency bonus, an ability to attack with or spellcasting, so every number is the text's own: an attack is "attack": {"flat": true, "bonus": "8"}, a DC is "dc": {"calculation": "", "formula": "15"}, damage has no "@mod".
Look for:
- what happens when it is set off: an activity with "activation": {"type": "special", "condition": the trigger in a few words}, a save with its area, damage and conditions, an attack for darts or blades, damage alone when nothing avoids it. Darts that each attack are one attack button, with how many in its "name" ("Dart (roll 1d4 times)");
- each element of a trap that has several, or that acts on initiative counts: a button each, named for it, the count in its "condition" ("initiative count 20");
- a trap or hazard with other numbers by level, danger or size: a button for each, named for it ("Levels 5-10");
- what goes on after (damage at the start of each turn, a save to end it, a check to break free): a button of its own;
- the check that finds it, the one that knows it for what it is, and the one that disarms it: a "check" activity each, named "Find", "Recognize", "Disarm", with the skill or tool in "associated" and the text's DC. Where several skills do, all of them in one. A spell that ends it stays in the text;
- how often it works ("five darts", "resets at dawn", "recharges on a 5 or 6"): "uses" the button spends;
- what breaks it: "system": {"ac": 15, "hp": 20}, plain numbers, when its text gives the thing as a whole an Armor Class or hit points its "sheet" lacks. When only one part of it has them (a lever, one of four pillars), leftOut says which part has which;
- how an object is worked: when it takes several actions to load, aim and fire, nothing, the text says it. What its text says about one of its actions goes on that action's own answer: a bonus action fires it, so change that button's "activation"; its shots are counted, so the object's record has the "uses" and the action's button spends "itemUses" with "target" "feat:" and the object's name in lower case with hyphens. What it does by itself (it bursts at 0 hit points) is a button with that as its "condition". A spell cast from it is a "cast" activity;
- what it is immune to, when its "sheet" lacks it: an effect with "transfer": true;
- numbers that go by whoever made or owns it ("five times your artificer level", "your spell save DC"): leftOut says in one plain sentence what the GM sets or rolls by hand.
A description of what it looks like or where it is found needs nothing: with only that, "keep".`,
};

/** The kind's guide with its native and scales parts filled in. */
export function kindGuide(kind: string): string {
  const g = KIND_GUIDES[kind] ?? KIND_GUIDES.feature;
  const nativeProps =
    kind === 'feature'
      ? ['class', 'subclass', 'classFeature', 'subclassFeature']
      : kind === 'species'
        ? ['race']
        : kind === 'background'
          ? ['background']
          : kind === 'feat'
            ? ['feat', 'optionalfeature']
            : kind === 'reward'
              ? ['reward']
            : [];
  return g
    .replace('{{NATIVE}}', nativeProps.length ? native(nativeProps) : '')
    .replace('{{SCALES}}', SCALES_HOW)
    .replace(/\n{2,}/g, '\n');
}

/** Which reference examples a kind shows. */
export const EXAMPLE_KIND: Readonly<Record<string, string>> = {
  spell: 'spell',
  item: 'item',
  creature: 'creature',
  vehicle: 'creature',
  feature: 'feature',
  species: 'species',
  background: 'feature',
  feat: 'feature',
  reward: 'feature',
  charoption: 'feature',
  facility: 'feature',
  trap: 'creature',
};
