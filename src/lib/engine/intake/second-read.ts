/**
 * engine/intake/second-read.ts — the second read: a fresh model gets each
 * finished document with its record's text and says whether it does what the
 * text says. The checks in reply.ts can't tell (a wrong die that is somewhere
 * in the text passes them). Pure: builds the prompt, reads the reply, and says
 * which records a person has to look at.
 *
 * INTENT
 *   - A record it calls wrong is asked again once, with the reason as its note
 *     (state.ts `secondFix`). Still wrong after that, it waits for the creator.
 *   - "small" never stops a record: nearly every item leaves something to do
 *     by hand.
 *   - The prompt says what a field means, never what a phrase in the text
 *     means.
 *   - The reader writes its check down line by line before its verdict. On 96
 *     graded results that found 22 of the 36 wrong ones (18 without it) and
 *     stopped 1 of the 36 right ones either way. Test again after a change.
 */
import { isObj, type Obj } from '../../util.ts';
import { overlayExport } from './dry-run.ts';
import { currentOverlay, overlayRecord, withAccepted } from './overlay.ts';
import { creatureNumbers, grantedSpells, namedSpell, trapKind, trapNumbers, vehicleNumbers, type RecordDoc } from './reading.ts';
import { scaleValues } from './prompt.ts';
import { parseJsonReply } from './reply.ts';
import { buildReview, recordParagraphs, type IntakeFiles, type ReviewItem } from './review.ts';
import type { IntakeRecord } from './families.ts';
import type { IntakeContext } from './run.ts';
import type { IntakeRecordState, SecondRead } from './state.ts';

/** One record to read: its text and the document it became. */
export interface SecondReadRecord {
  id: string;
  name: string;
  text: Obj;
  /** The document's data (reading.ts `RecordDoc`). */
  doc: Obj;
  /** The spells its class's or subclass's own document gives. */
  spells?: string[];
  /** The values by level its formulas read, each with its steps. */
  scales?: string[];
  /** On a class or subclass: what its features say, a line of text each. */
  features?: string[];
  /** Of a subrace: what its race says, which its document has too. */
  race?: string;
  /** On a creature's own record: what its answer tells the creator to do by hand. */
  told?: string[];
}

/** About this much of records in one request, and no more than this many. */
export const SECOND_READ_CHARS = 60_000;
export const SECOND_READ_RECORDS = 8;

const RULES = `You check a finished translation. Someone turned homebrew Dungeons & Dragons content into Foundry VTT documents (dnd5e system). For each entry below you get its text and the document. Compare the document with the text and say whether a person should look at it before it is used in a game.

How to read a document:
- Empty and default fields are left out. Players also see the entry's full text, so something Foundry can't automate is no fault when it is only in the text.
- \`quantity\` counts pieces: \`weight\` is one piece's, \`price\` is for all of them together.
- \`uses\` are its charges. \`consumption.targets\` is what a button spends; a negative value gives charges back.
- A \`cast\` activity casts the named spell. Without \`activation.override\` it keeps the spell's own casting time, and without \`target.override\`, \`range.override\` or \`duration.override\` the spell's own values. \`spell.properties\` lists the parts of the spell that are ignored here (vocal, somatic, material, concentration).
- A \`summon\` names its creature in \`profiles\`; one without a \`uuid\` is linked when the book is sent, so that is no fault. \`match\` gives the creature the user's proficiency bonus, spell attack bonus or save DC, \`bonuses\` add to its Armor Class, hit points and damage, and effects on that button land on the creature.
- A document with \`type: "npc"\` is a creature's own entry. Check only its Armor Class and hit points here, and whether it goes by numbers of a character it belongs to: everything else of its stat block, its traits, actions, rolls and save DCs, is checked elsewhere, so it is no fault here. \`summon\` on it is a feature a player puts on that character: its activity places the creature, and what its \`bonuses\` add to the document's own Armor Class and hit points has to come to what the text says, in the character's numbers. A stat block that adds hit points for each player or by the creature's own level has only its printed number in the document, and the rest is told to the creator.
- A Bardic Inspiration die, a Martial Arts die and \`@attributes.hd.largest\` hold a die without a number ("d8"), so \`1@scale.bard.inspiration\` rolls one of it, and so does \`@scale.bard.inspiration\` alone.
- An \`ItemGrant\` whose configuration is \`optional\` lists everything ticked, and the player unticks what they don't take: right for features the text offers as a choice.
- A \`transform\` with \`settings\` keeps of the user only what \`keep\` lists; the preset "wildshape" keeps bio, proficiency bonus, features, hit points, languages, mental abilities and creature type, "polymorph" keeps hit points and creature type.
- An attack adds the weapon's own damage unless \`damage.includeBase\` is false. A weapon's, a feature's, a spell's and a creature's attack also adds the proficiency bonus by itself, unless \`flat\` is true.
- A cantrip's damage grows with the character's level only when its part has \`scaling.mode\` "whole".
- \`@scale.<class>.<name>\` is a value of that class by level: \`@scale.monk.die\` one Martial Arts die, \`@scale.bard.inspiration\` one Bardic Inspiration die, \`@scale.rogue.sneak-attack\` all its dice; ".die" after it is the die's size alone.
- On a class, an effect that sets \`system.spells.spell3.override\` puts the class's own number of slots of that level in place of the progression's, which come back on a Long Rest; \`system.spells.pact.override\` the same for pact slots, which a Short Rest gives back.
- \`visibility.level.min\`: the button is there from that character level on (with an identifier, from that level of that class).
- On a spell of level 1 or higher every activity asks for the slot level when it is used, one with \`spellSlot: false\` too (it spends nothing): the \`scaling\` of its damage and \`@item.level\` follow the level picked.
- A spell's button spends a slot only when it shows \`spellSlot: true\`; a false one is left out here.
- \`@scaling\` in a formula is 1 for the plain use, 2 with one step more, and so on.
- A consumption target "feat:..." spends the uses of the feature with that identifier. dnd5e gives the 2014 Monk's Ki the identifier "monks-focus", so that one is ki too.
- An effect with \`disabled: true\` is switched on by the player: an option they chose from the text's list, or a benefit that counts only at times. That is how it should be.
- What a species, a class or a background gives as a choice, a size, a language, a proficiency or a feat is on its own document, which you don't see: no fault here.
- \`target.template\` is the area that is drawn. A blank save DC counts as 0.
- An effect with \`transfer: true\` applies while the item is worn or held. Its values can use the wearer's data (\`@prof\`, \`@details.level\`), but a roll bonus can't read \`@item.…\`: it comes out as 0. An effect named in an activity's \`effects\` is applied by that button; \`replacement: "origin"\` on a change takes the user's numbers, otherwise they are those of whoever gets the effect.
- An effect does only what its \`changes\` and \`statuses\` say. One with neither is a reminder: its name does nothing. On a list (a resistance, a condition immunity, a property) "add" with a minus before the value takes it off.
- An effect's \`duration.expiry\`: \`sourceStart\` and \`sourceEnd\` are the start and the end of the user's next turn, \`targetStart\` and \`targetEnd\` the same for whoever has the effect, never the turn it was applied in. \`turnEnd\` is the end of the current turn.
- A button's name and an effect's name do nothing either: a number, a cost or a roll that is only in a name isn't there.
- A button without \`consumption.targets\` costs nothing and can be used without end, whatever \`uses\` the document has.
- An attack with \`flat: true\` adds only its \`attack.bonus\`; without one it rolls the bare d20.
- \`@classes.<class>.levels\` is the level in that class, \`@details.level\` the character's level. \`@prof\`, \`@mod\` and \`@abilities\` are the numbers of whoever has the document: on a summoned creature, the creature's own. There \`@flags.dnd5e.summon.level\` is the level of the spell that summoned it and \`@flags.dnd5e.summon.mod\` its summoner's spellcasting modifier: dnd5e writes both on it.

Work entry by entry and write your check down before the verdict. \`check\` is a list with one line for everything the text promises: each number, die, save, DC, damage type, range, area and its shape, duration and what ends it, cost, number of uses and how they come back, spell, bonus, condition, who is affected, the level it comes at, and each separate power or option. A line has three parts: what the text says, in a few words; what the document has for it, read from the field itself; and "yes" when they agree, "no" when the document says something else or nothing though a field could hold it, or "text" when only a person can do it. Then give one verdict from the lines:
- "wrong": using it as it is gives a wrong result at the table, or its main power is missing.
- "small": usable and no wrong result, but something small is missing or done by hand.
- "fine": does what the text says.
Say "wrong" only when you can name the field and the sentence it goes against. \`why\` is one short plain sentence for the person who will look at it: what the document does and what the text says, without field names. For "fine", leave it empty.
A line with "no" is "wrong" when a player who presses the button gets a wrong result or doesn't get the main power, and "small" when it is a side matter.

Reply with one fenced json block: {"<entry number>": {"check": [["what the text says", "what the document has", "yes|no|text"], ...], "verdict": "wrong|small|fine", "why": "..."}, ...}, with every entry in it.`;

/** What a reader has no use for: pictures, ids of the file, bookkeeping. */
const LEFT_OUT = new Set([
  'img', '_stats', 'flags', 'sort', 'ownership', 'folder', 'source', 'description', 'identifier',
  'visibility', 'cover', 'unidentified', '_key', 'container', 'equipped', 'proficient',
]);

/** Fields whose "false" says something: a base Armor Class that doesn't count with armor or a shield. */
const FALSE_COUNTS = new Set(['armored', 'shielded']);

const empty = (v: unknown): boolean =>
  v == null || v === '' || v === false || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);

function trimmed(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(trimmed).filter((x) => !empty(x));
  if (!isObj(v)) return v;
  const out: Obj = {};
  for (const [k, x] of Object.entries(v)) {
    if (LEFT_OUT.has(k)) continue;
    const t = trimmed(x);
    if (!empty(t) || (t === false && FALSE_COUNTS.has(k))) out[k] = t;
  }
  return out;
}

/** A document as the reader sees it: what it says, without the empty fields. */
export function documentToRead(doc: Obj): Obj {
  if (doc.type === 'npc') return { type: 'npc', ...creatureNumbers(doc), ...(isObj(doc.summon) ? { summon: documentToRead(doc.summon) } : {}) };
  if (doc.type === 'vehicle') return { type: 'vehicle', ...vehicleNumbers(doc) };
  const system = isObj(doc.system) ? doc.system : {};
  const out: Obj = { type: doc.type, ...(isObj(doc.sheet) ? { sheet: doc.sheet } : {}), system: trimmed(system), effects: trimmed(doc.effects ?? []) };
  const acts = isObj(system.activities) ? system.activities : {};
  for (const [id, a] of Object.entries(acts)) {
    if (!isObj(a)) continue;
    const shown = (out.system as { activities: Record<string, Obj> }).activities[id];
    // The level a button comes at; the rest of its visibility says nothing a reader needs.
    const level = isObj(a.visibility) ? trimmed(a.visibility.level) : undefined;
    if (shown && isObj(a.visibility) && !empty(level)) {
      const of = a.visibility.identifier;
      shown.visibility = { level, ...(empty(of) ? {} : { identifier: of }) };
    }
    // Left out, "adds the weapon's damage" would read the same on or off.
    if (a.type !== 'attack') continue;
    shown.damage = { ...(isObj(shown.damage) ? shown.damage : {}), includeBase: !isObj(a.damage) || a.damage.includeBase !== false };
  }
  // A value by level is read by its name, which the title doesn't give.
  for (const [id, a] of Object.entries(isObj(system.advancement) ? system.advancement : {})) {
    if (!isObj(a) || a.type !== 'ScaleValue' || !isObj(a.configuration)) continue;
    const shown = (out.system as { advancement: Record<string, Obj> }).advancement;
    if (isObj(shown[id])) shown[id] = { formula: `@scale.${String(system.identifier ?? '')}.${String(a.configuration.identifier ?? '')}`, ...shown[id] };
  }
  return out;
}

const entryText = (n: number, r: SecondReadRecord): string =>
  [
    `===== ENTRY ${n}: ${r.name}`,
    '--- Its text',
    recordParagraphs(r.text).map((p) => (p.heading ? `**${p.text}**` : p.text)).join('\n'),
    '--- Its own fields',
    JSON.stringify(ownFields(r.text)),
    ...(r.spells?.length ? ['--- Spells its class or subclass already puts on the sheet, prepared: no fault that this document lacks them', r.spells.join('; ')] : []),
    ...(r.scales?.length ? ['--- Values by level its formulas read, as "level:value", each from that level on. They are defined, here or on another document', ...r.scales] : []),
    ...(r.race ? ["--- The race it is a subrace of. What its document has from there is no fault", r.race] : []),
    ...(r.features?.length
      ? [
          "--- Its features' text. Each has a document of its own, which you don't see: its buttons, uses, effects and proficiencies are no fault here, nor is a choice written out in its text. One that is part of another comes with that one. One listed again at a later level is granted once when its text says the later step too: it isn't missing. The multiclass requirement has no field here. This document has to hold the features by level, the spell slots, the choices whose options are records of their own, the starting things, and the spells a subclass gives",
          ...r.features,
        ]
      : []),
    ...(r.told?.length ? ['--- Told to the creator, to do by hand: no fault when the text bears it out', ...r.told] : []),
    '--- The Foundry document',
    JSON.stringify(documentToRead(r.doc)),
  ].join('\n');

/** The record's facts beside its text (attunement, charges, range). */
function ownFields(text: Obj): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(text))
    if (!['name', 'source', 'page', 'entries', 'entriesHigherLevel', 'fluff', 'hasFluff', 'hasFluffImages'].includes(k) && !k.startsWith('foundry')) out[k] = v;
  return out;
}

type RunFiles = Pick<IntakeFiles, 'state' | 'calls' | 'results' | 'replied' | 'overlay'>;

/**
 * Each answered record's document as it goes to Foundry: the brew exported
 * with what's accepted and what's proposed.
 */
export function finishedDocuments(ctx: IntakeContext, files: RunFiles): Map<string, Obj> {
  const proposals = [...buildReview(files).items.values()]
    .filter((i) => i.status === 'proposed' && i.result.verdict === 'change')
    .map((i) => overlayRecord(i.result, { hash: '', call: i.call, dnd5e: i.dnd5e, at: '' }));
  const accepted = currentOverlay(files.overlay, files.state);
  const { reading } = overlayExport(ctx.brew, withAccepted(accepted, proposals), ctx.families, ctx.exporter);
  const sides = new Map([...Object.entries(accepted.records), ...proposals.map((p) => [p.id, p] as const)].map(([id, r]) => [id, r.side?.entry]));
  return new Map([...reading.byRecord].map(([id, d]) => [id, withSpellNames(d.summon ? { ...d.data, summon: d.summon } : d.actor && trapKind(d.actor) ? { ...d.data, sheet: trapNumbers(d.actor) } : d.data, castNames(sides.get(id)), ctx.reading.names)]));
}

/** The spells side data casts, by activity id: a document names none until it is in a world. */
function castNames(entry: Obj | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const a of Array.isArray(entry?.activities) ? entry.activities.filter(isObj) : []) {
    const name = /^@spell\[([^|\]]+)/.exec(String(isObj(a.spell) ? a.spell.uuid : ''))?.[1];
    if (name && a.foundryId) out.set(String(a.foundryId).slice(0, 16).padEnd(16, 'x'), name);
  }
  return out;
}

/** The document with each spell it casts named beside its uuid: `names` by
 * activity, `spells` by the spell's own id. */
function withSpellNames(doc: Obj, names: ReadonlyMap<string, string>, spells: ReadonlyMap<string, string>): Obj {
  const system = isObj(doc.system) ? doc.system : {};
  if (!isObj(system.activities)) return doc;
  const activities = Object.fromEntries(
    Object.entries(system.activities).map(([id, a]) => {
      if (!isObj(a) || a.type !== 'cast') return [id, a];
      const spell = namedSpell(isObj(a.spell) ? a.spell : {}, spells);
      const name = spell.name ?? names.get(id);
      return [id, name ? { ...a, spell: { ...spell, name } } : a];
    }),
  );
  return { ...doc, system: { ...system, activities } };
}

/**
 * Answered and passed by the checks, and not read against its text yet.
 * `accepted`: also these, in use since before a second read could see them.
 */
export const unreadItems = (files: RunFiles, accepted?: ReadonlySet<string>): ReviewItem[] =>
  [...buildReview(files).items.values()].filter((i) => {
    const rec = files.state.records[i.id];
    const open = i.status === 'proposed' || i.status === 'kept' || (i.status === 'accepted' && !!accepted?.has(i.id));
    return open && !i.key.fix && !rec?.second && rec?.redo === undefined;
  });

/** A class's features and starting gear by name: a link alone tells a reader nothing. */
function withItemNames(v: unknown, names: ReadonlyMap<string, string>): unknown {
  if (Array.isArray(v)) return v.map((x) => withItemNames(x, names));
  if (!isObj(v)) return v;
  const named = (x: string): string => names.get(x) ?? names.get(x.split('.').pop() ?? '') ?? x;
  const link = (k: string): boolean => k === 'uuid' || (k === 'key' && v.type === 'linked');
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, link(k) && typeof x === 'string' ? named(x) : withItemNames(x, names)]));
}

const featureLine = (r: IntakeRecord, all: IntakeRecord[]): string =>
  `**${r.key.name}** (level ${String(r.key.level ?? '?')}${r.within ? `, part of ${all.find((x) => x.id === r.within)?.key.name ?? 'another'}` : ''}): ${recordParagraphs(r.text).map((p) => p.text).join(' ')}`;

/** A subrace's race as the reader gets it: a number in the race's table may be what the subrace's trait goes by. */
const raceText = (race: Obj): string => [...recordParagraphs(race).map((p) => (p.heading ? `**${p.text}**` : p.text)), JSON.stringify(ownFields(race))].join('\n');

/** The values by level a document's formulas read, of those this file defines. */
const scalesRead = (doc: Obj, defined: ReadonlyMap<string, string>): string[] =>
  [...new Set(JSON.stringify(doc).match(/@scale\.[a-z0-9-]+\.[a-z0-9-]+/g) ?? [])].flatMap((name) => defined.get(name) ?? []);

/** Those with their text and their document, as the reader gets them. */
export function unreadDocuments(ctx: IntakeContext, files: RunFiles, accepted?: ReadonlySet<string>): SecondReadRecord[] {
  const docs = finishedDocuments(ctx, files);
  const defined = new Map([...docs.values()].flatMap((d) => scaleValues({ data: d } as RecordDoc)).map((s) => [s.split(' ')[0], s]));
  return unreadItems(files, accepted).flatMap((i): SecondReadRecord[] => {
    const doc = docs.get(i.id);
    const text = ctx.record.get(i.id)?.text;
    const fam = ctx.family.get(ctx.familyOfRecord.get(i.id) ?? '');
    const parent = fam && /^(?:sub)?class:/.test(fam.id) ? fam.records.find((r) => r.parent) : undefined;
    const holder = parent && parent.id !== i.id ? docs.get(parent.id) : undefined;
    const spells = holder ? grantedSpells({ data: holder } as RecordDoc, ctx.reading.names) : [];
    if (!doc || !text) return [];
    if (i.key.prop === 'monster' || i.key.prop === 'vehicle') return [{ id: i.id, name: i.key.name, text, doc, told: i.result.leftOut.filter((l) => !l.assumed).map((l) => String(l.reason ?? '')).filter(Boolean) }];
    if (parent?.id === i.id)
      return [{ id: i.id, name: i.key.name, text, doc: withItemNames(doc, ctx.reading.names) as Obj, features: fam!.records.filter((r) => !r.parent).map((r) => featureLine(r, fam!.records)) }];
    const scales = scalesRead(doc, defined);
    return [{ id: i.id, name: i.key.name, text, doc, ...(scales.length ? { scales } : {}), ...(spells.length ? { spells } : {}), ...(fam?.base ? { race: raceText(fam.base) } : {}) }];
  });
}

/** The records in requests of a size a reader does well. */
export function secondReadBatches(records: SecondReadRecord[]): SecondReadRecord[][] {
  const out: SecondReadRecord[][] = [];
  let size = 0;
  for (const r of records) {
    const n = entryText(0, r).length;
    const last = out.at(-1);
    if (last && last.length < SECOND_READ_RECORDS && size + n <= SECOND_READ_CHARS) {
      last.push(r);
      size += n;
    } else {
      out.push([r]);
      size = n;
    }
  }
  return out;
}

/** The request for one batch; entries are numbered from 1. */
export const secondReadPrompt = (batch: SecondReadRecord[]): string =>
  [RULES, ...batch.map((r, i) => entryText(i + 1, r))].join('\n\n');

/** A reader's reply, by record id; an entry it left out or garbled isn't in it. */
export function readSecondReply(batch: readonly Pick<SecondReadRecord, 'id'>[], text: string, at: string): Map<string, SecondRead> {
  const { value, error } = parseJsonReply(text);
  if (!isObj(value)) throw new Error(error ?? "The second read's reply wasn't readable.");
  const out = new Map<string, SecondRead>();
  batch.forEach((r, i) => {
    const v = value[String(i + 1)];
    if (!isObj(v) || (v.verdict !== 'wrong' && v.verdict !== 'small' && v.verdict !== 'fine')) return;
    const why = typeof v.why === 'string' ? v.why.trim().slice(0, 500) : '';
    out.set(r.id, { verdict: v.verdict, why, at });
  });
  return out;
}

/** The note a record called wrong is asked again with. */
export const secondReadNote = (why: string): string =>
  `A second read found this wrong in the finished item: ${why} Check it against the text. If the text bears it out, fix it; if not, answer as before.`;

// ---- what a person looks at ---------------------------------------------------

/** Where an entry stands for the creator. */
export type EntryStand =
  /** Nothing to look at: goes to Foundry as it is. */
  | 'ready'
  /** Waits for the creator. */
  | 'look'
  /** Being read, or waiting to be. */
  | 'reading'
  /** The creator sent it as its text only. */
  | 'text-only';

export interface EntryState {
  stand: EntryStand;
  /** Why it waits, in the creator's words; empty when it doesn't. */
  why: string;
}

/**
 * An answered record's stand. It waits for the creator when the second read
 * still calls it wrong, when it rests on a rule the text doesn't state, when
 * it would replace Foundry data the creator wrote, or when no answer passed
 * the checks.
 */
export function entryState(item: Pick<ReviewItem, 'status' | 'result'>, rec: IntakeRecordState | undefined): EntryState {
  if (rec?.redo !== undefined || item.status === 'sent' || item.status === 'queued') return { stand: 'reading', why: '' };
  if (item.status === 'accepted') return { stand: 'ready', why: '' };
  if (item.status === 'rejected') return { stand: 'text-only', why: '' };
  if (item.status === 'invalid') return { stand: 'look', why: "This couldn't be set up after two tries. It goes to Foundry with its text and no buttons." };
  if (rec?.second?.verdict === 'wrong') return { stand: 'look', why: rec.second.why || 'A second read says this is wrong.' };
  const flags = item.result.flags;
  if (flags.includes('removes-side-data')) return { stand: 'look', why: 'This replaces the Foundry data you wrote for it.' };
  if (flags.includes('assumed-rule')) {
    const assumed = item.result.leftOut.find((l) => l.assumed);
    const reason = typeof assumed?.reason === 'string' ? assumed.reason.trim() : '';
    return { stand: 'look', why: reason || "Part of this rests on a rule the text doesn't state." };
  }
  return { stand: 'ready', why: '' };
}
