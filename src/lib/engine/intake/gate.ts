/**
 * engine/intake/gate.ts — which records go to the model, and why.
 *
 * Every record with a document goes, unless the creator asks for only the
 * ones with gaps (`all` left out). The reasons tell the model what to look
 * at first, and are the choice when only gaps are asked for:
 *   1. `gap`: the exporter reported a gap a model can close (a structured
 *      gap of a model kind, `ExportedDocument.gaps`; from an exporter that
 *      doesn't write them, its notes, sorted by `noteKind`). An item with a
 *      text nobody has read is one (`unread-text`): no code reads it;
 *   2. `no-activity`: its document has no real activity (none, or only
 *      utilities with nothing to roll) and no effect, while its text has
 *      mechanics words (a roll, a save or DC, an action type, healing, a
 *      limited use, an attack);
 *   3. `side-data`: it carries hand-written Foundry side data the model may
 *      keep or replace;
 *   4. `redo`: the creator asked for it again;
 *   4a. `retry`: its last answer failed the checks, asked again once;
 *   5. `all`: none of these, but every record is asked about.
 *   6. `numbers`: a creature's own record, whose Armor Class or hit points
 *      stand in words, or that goes by numbers of whoever it belongs to, and
 *      that nothing asked about summons (`creaturesAsked`, prompt.ts); and
 *      any whose Challenge Rating stands in words. A
 *      vehicle's, when its fields leave out a number every vehicle has.
 * The family's own record (a class, subclass, species, creature) never goes
 * for the first five alone, except a class whose multiclassing is only prose,
 * and a vehicle, whose crew, speeds and actions are often only in its text;
 * a species or background record goes along when any of its traits does
 * (its native fields are proposed on it), a class's or subclass's when every
 * record is asked about, and a background with no feature goes by itself. An
 * own record with an answer that may hold something (`held`) goes along
 * whatever it or its parts say now: that answer is still in use. Whether one
 * that goes along is asked about is `planRun`'s to say (state.ts). Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { MODEL_GAP_KINDS as EXPORTER_MODEL_GAPS } from '../json-renderer/foundry/dnd5e/gaps.ts';
import type { IntakeFamily, IntakeRecord } from './families.ts';
import type { RecordDoc } from './reading.ts';

export type GateReason = 'gap' | 'no-activity' | 'side-data' | 'redo' | 'retry' | 'all' | 'parent' | 'numbers';

/** What a note (or a structured gap) is about. Only `model` gaps are the model's work. */
export type GapKind = 'model' | 'world' | 'limit' | 'side' | 'other';

/** Structured gap kinds that are the model's work: the exporter's own list
 * (`gaps.ts`), so a kind it adds is picked up on the next sync. */
export const MODEL_GAP_KINDS: ReadonlySet<string> = EXPORTER_MODEL_GAPS;

const WORLD_NOTES = [
  /isn't in the world's compendia/,
  /world\.unlinked/,
  /compendium isn't known/,
  /export through the app/,
  /isn't granted/,
  /listed by name/,
  /pictures? left out|galleries? left out/,
];
const LIMIT_NOTES = [
  /has no dnd5e subtype/,
  /dnd5e doesn't check/,
  /can't (hold|restrict|offer)/,
  /isn't read$/,
  /no dnd5e (key|field)/,
  /dnd5e has no/,
];
const MODEL_NOTES = [
  /higher-level text changes/,
  /rolls more damage than its first damage sentence/,
  /damage on a hit isn't read/,
  /^Hit Points: /,
  /can't time/,
  /activities on a loot item/,
  /prose/,
];

/** What a note is about, read from its words. */
export function noteKind(note: string): GapKind {
  if (/^side data/.test(note) || /: side data/.test(note)) return 'side';
  if (MODEL_NOTES.some((r) => r.test(note))) return 'model';
  if (WORLD_NOTES.some((r) => r.test(note))) return 'world';
  if (LIMIT_NOTES.some((r) => r.test(note))) return 'limit';
  return 'other';
}

/** A record's text says it does something a model could turn into data. */
const MECHANICS = [
  /\{@(damage|dice|hit|dc|h|atk|atkr|scaledamage|scaledice)\b/i,
  /\b\d+d\d+\b/,
  /saving throw/i,
  /\bDC \d+/,
  /\bas an? (bonus )?action\b/i,
  /\bbonus action\b/i,
  /\bas a reaction\b|\buse your reaction\b|\byour reaction\b/i,
  /\bmagic action\b/i,
  /\bregains? [^.]{0,40}hit points\b/i,
  /\btemporary hit points\b/i,
  /\bonce per\b|\bonce you use\b|\b(one|two|three|four|five|\d+) times\b/i,
  /\bfinish(es)? an? (short|long) rest\b/i,
  /\bmakes? an? [^.]{0,30}attack\b/i,
  /\bresistan(ce|t) to\b|\bimmun(e|ity) to\b/i,
];

const strings = (v: unknown): string[] =>
  typeof v === 'string'
    ? [v]
    : Array.isArray(v)
      ? v.flatMap(strings)
      : isObj(v)
        ? Object.entries(v).flatMap(([k, x]) => (k === 'name' ? [] : strings(x)))
        : [];

/** Whether a record's text has mechanics words. */
export function hasMechanics(text: Obj): boolean {
  const all = strings(text).join(' ');
  return MECHANICS.some((r) => r.test(all));
}

/** Whether a record's entries have a spell tagged in them. */
const tagsSpells = (text: Obj): boolean => strings(text.entries).some((s) => s.includes('{@spell '));

/** No activity worth keeping and no effect. */
export function bareDocument(doc: RecordDoc): boolean {
  const s = isObj(doc.data.system) ? doc.data.system : {};
  const acts = Object.values(isObj(s.activities) ? s.activities : {}).filter(isObj);
  const effects = Array.isArray(doc.data.effects) ? doc.data.effects : [];
  if (effects.length) return false;
  return acts.every(
    (a) =>
      a.type === 'utility' &&
      !(isObj(a.roll) && a.roll.formula) &&
      !(Array.isArray(a.effects) && a.effects.length),
  );
}

/** The exporter's gaps a model can close: structured ones, else from notes. */
export function modelGaps(doc: RecordDoc): string[] {
  if (doc.gaps) return doc.gaps.filter((g) => MODEL_GAP_KINDS.has(g.kind)).map((g) => g.text);
  return doc.notes.filter((n) => noteKind(n) === 'model');
}

export interface GateOptions {
  /** Record ids with hand-written side data. */
  sideData?: ReadonlySet<string>;
  /** Record ids the creator asked again for. */
  redo?: ReadonlySet<string>;
  /** Record ids whose last answer failed: asked again however they were first picked. */
  retry?: ReadonlySet<string>;
  /** Record ids with an answer that may hold something for Foundry (state.ts `mayHoldSomething`). */
  held?: ReadonlySet<string>;
  /** Creatures' own records to ask about by themselves. */
  numbers?: ReadonlySet<string>;
  /** Family ids whose every record goes, gap or not. */
  all?: ReadonlySet<string>;
}

export interface GateResult {
  record: IntakeRecord;
  reasons: GateReason[];
  /** The gaps it was picked for, as the prompt names them. */
  gaps: string[];
}

/** The records of `family` the gate picks, each with its reasons. */
export function gateFamily(
  family: IntakeFamily,
  docs: Map<string, RecordDoc>,
  opts: GateOptions = {},
): GateResult[] {
  const out: GateResult[] = [];
  for (const r of family.records) {
    const reasons: GateReason[] = [];
    const doc = docs.get(r.id);
    let gaps: string[] = [];
    if (r.parent) {
      if (
        r.key.prop === 'class' &&
        isObj(r.text.multiclassing) &&
        !(r.text.multiclassing as Obj).proficienciesGained &&
        (r.text.multiclassing as Obj).entries
      )
        reasons.push('gap');
      // Prose that grants what a native field would (the species' or
      // background's own fields): native-field work on the record itself.
      const native = (doc?.gaps ?? []).filter((g) => g.kind === 'advancement-prose').map((g) => g.text);
      if (native.length && !reasons.includes('gap')) reasons.push('gap');
      if (opts.numbers?.has(r.id) || (r.key.prop === 'vehicle' && doc?.notes.some((n) => /: its fields give none$/.test(n)))) reasons.push('numbers');
      if (opts.redo?.has(r.id)) reasons.push('redo');
      if (!reasons.length && opts.retry?.has(r.id)) reasons.push('retry');
      if (!reasons.length && r.key.prop === 'vehicle' && doc && opts.all?.has(family.id)) reasons.push('all');
      if (reasons.length)
        out.push({
          record: r,
          reasons,
          gaps: native.length ? native : reasons.includes('gap') ? ['multiclassing is only prose'] : [],
        });
      continue;
    }
    if (doc) {
      gaps = modelGaps(doc);
      if (gaps.length) reasons.push('gap');
      if (bareDocument(doc) && hasMechanics(r.text)) reasons.push('no-activity');
    }
    if (opts.sideData?.has(r.id)) reasons.push('side-data');
    if (opts.redo?.has(r.id)) reasons.push('redo');
    if (!reasons.length && opts.retry?.has(r.id)) reasons.push('retry');
    if (!reasons.length && opts.all?.has(family.id) && doc) reasons.push('all');
    if (reasons.length) out.push({ record: r, reasons, gaps });
  }
  // A species' or background's own record goes along with its traits: the
  // native fields it may lack are proposed on it.
  // The same for a class or subclass when every record goes: what a player
  // picks and its spell slots are often only in its features' text. Otherwise
  // only for a subclass with no spells in its fields whose features name some:
  // whether they teach them or only cast them is for the model to read.
  const whole = family.kind === 'feature' && !!opts.all?.has(family.id);
  const lists = family.kind === 'feature' && family.records.some((r) => !r.parent && tagsSpells(r.text));
  // A background may have no feature of its own (the 2024 rules' have a feat): its record goes by itself.
  // So does a copy's whose feature is its original's, unless it says nothing its original doesn't.
  const alone = family.kind === 'background' && !!opts.all?.has(family.id) && family.records.every((r) => (r.parent ? !r.sharedWith : r.sharedWith));
  const own = family.records.find((r) => r.parent);
  const goes =
    family.kind === 'species' || family.kind === 'background' || whole || (lists && own?.key.prop === 'subclass' && !own.text.additionalSpells);
  if (own && !out.some((g) => g.record === own) && (((out.length || alone) && goes) || opts.held?.has(own.id)))
    out.unshift({ record: own, reasons: [alone ? 'all' : 'parent'], gaps: [] });
  return out;
}
