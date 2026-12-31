/**
 * engine/intake/run.ts — the steps of an intake run on one brew, as pure
 * functions the service, the script and (later) the review page share:
 * read the export by record, gate, plan calls, build each call's prompt,
 * check a reply. The I/O around them (app data files, the exporter's
 * inputs) is intake-service.ts's and scripts/intake.ts's.
 */
import { isObj, type Obj } from '../../util.ts';
import type { IntakeReference } from '../json-renderer/foundry/intake/types.ts';
import type { CompendiumEntry } from '../json-renderer/foundry/dnd5e/types.ts';
import { brewRules } from '../json-renderer/foundry/dnd5e/index.ts';
import type { Entity } from '../json-renderer/foundry/entity.ts';
import { featureIndex, slugify } from '../json-renderer/foundry/read/class.ts';
import { readSideData } from '../json-renderer/foundry/read/side-data.ts';
import { brewFamilies, leadsOf, mayShare, OWN_TEXT, ownersFirst, READS_PARTS, type IntakeFamily, type IntakeRecord, type ResolvedRecords } from './families.ts';
import { gateFamily, type GateOptions, type GateResult } from './gate.ts';
import { dryRun, markedExport, type DryRunRecord, type Exporter } from './dry-run.ts';
import { applyIntakeOverlay, emptyOverlay, findRecord, inlineHash, overlayRecord, withAccepted, type IntakeOverlay, type OverlayRecord } from './overlay.ts';
import { planCalls, type PlannedCall, type PlanOptions, type TwinRecord } from './plan.ts';
import {
  buildPrompt,
  classDocs,
  classScales,
  mayCast,
  conditionContext,
  creatureContext,
  creaturesAsked,
  estimateTokens,
  familyContext,
  materialsIn,
  poolsIn,
  recordBundle,
  scaleNames,
  namedConditions,
  ownCreatures,
  placedIn,
  type BuiltPrompt,
  type OwnCreature,
  type PromptRecord,
} from './prompt.ts';
import { sideEntryKeys, sideKey, type ExportLike, type ExportReading, type RecordDoc } from './reading.ts';
import { checkReply, parseReplyText, type CheckedRecord, type CheckOptions, type ReplyInput } from './reply.ts';
import {
  freshOf,
  mayHoldSomething,
  planRun,
  recordKeyId,
  textMoved,
  valueHash,
  type GatedRecord,
  type IntakeRecordKey,
  type IntakeRecordState,
  type IntakeState,
} from './state.ts';
import { TEMPLATE_VERSION } from './templates.ts';

export interface IntakeContext {
  brew: Obj;
  families: IntakeFamily[];
  /** By family id. */
  family: Map<string, IntakeFamily>;
  /** By record id. */
  record: Map<string, IntakeRecord>;
  /** Record id → family id. */
  familyOfRecord: Map<string, string>;
  exp: ExportLike;
  reading: ExportReading;
  refs: IntakeReference;
  /** Record id → the creator's side data for it, combined. */
  side: Map<string, Obj>;
  /** What an activity can spend as a material, identifier → name: the book's
   * consumables and loot, and the world's from the same rules (the 2014 and
   * 2024 rules name some gear differently: "oil-flask", "oil"). */
  materials: Map<string, string>;
  /** The features an activity can spend the uses of, by identifier: the file's and dnd5e's own. */
  pools: Map<string, string>;
  /** A feature printed inside another, by its name as an identifier → the one that holds it. */
  poolParts: Map<string, string>;
  /** The file's creatures, by "name|source" in lower case. */
  creatures: Map<string, OwnCreature>;
  /** Those asked about themselves, by their own record's id. */
  creaturesAsked: Set<string>;
  /** Whether an entry that is asked about summons one. */
  placed: (c: OwnCreature) => boolean;
  /** Whether the world's compendia were read. */
  world: boolean;
  exporter: Exporter;
}

const SPENDABLE = new Set(['consumable', 'loot']);

/**
 * A feature named among another's entries ("Channel Divinity" and what it can
 * be spent on) has no document of its own: the exporter prints it inside that
 * one. So the holder is asked about both, with the part's text in its own.
 */
function foldParts(families: IntakeFamily[], reading: ExportReading): void {
  for (const f of families) {
    if (f.kind !== 'feature') continue;
    for (const prop of ['classFeature', 'subclassFeature'] as const) {
      const byId = new Map(f.records.filter((r) => r.key.prop === prop).map((r) => [r.id, r]));
      const find = featureIndex([...byId.values()].map((r) => ({ ...r.key, id: r.id }) as unknown as Entity), prop);
      const type = prop === 'classFeature' ? 'refClassFeature' : 'refSubclassFeature';
      const texts = new Map([...byId].map(([id, r]) => [id, r.text]));
      for (const holder of byId.values()) {
        if (!reading.byRecord.get(holder.id)) continue;
        const parts: string[] = [];
        const swap = (n: unknown, above: string[]): unknown => {
          if (Array.isArray(n)) return n.map((x) => swap(x, above));
          if (!isObj(n)) return n;
          if (n.type === type && typeof n[prop] === 'string') {
            const id = (find(n[prop]) as unknown as { id: string } | undefined)?.id;
            if (!id || above.includes(id) || reading.byRecord.get(id)) return n;
            const part = byId.get(id)!;
            part.within ??= holder.id;
            parts.push(part.hash);
            return { type: 'entries', name: part.key.name, entries: swap(texts.get(id)!.entries ?? [], [...above, id]) };
          }
          return Array.isArray(n.entries) ? { ...n, entries: swap(n.entries, above) } : n;
        };
        const entries = swap(texts.get(holder.id)!.entries, [holder.id]);
        if (!parts.length) continue;
        holder.text = { ...holder.text, entries };
        holder.hash = valueHash([holder.hash, ...parts]);
      }
    }
  }
}

/**
 * A trait two subraces share, or one a copy has unchanged, is one document:
 * the exporter links both to it. It is asked about once, and its answer is
 * there for both. So is a copied background's own record, when it says no more
 * than its original.
 */
function shareTexts(families: IntakeFamily[], reading: ExportReading): void {
  const leads = leadsOf(families);
  const byId = new Map(families.map((f) => [f.id, f]));
  for (const f of families) {
    if (!mayShare(f)) continue;
    const own = f.records.find((r) => r.parent);
    const links = JSON.stringify(reading.byRecord.get(own?.id ?? '')?.data ?? {});
    for (const r of f.records) {
      const lead = reading.byRecord.get(r.id) ? undefined : leads.get(r.id);
      const doc = lead && reading.byRecord.get(lead.id);
      if (doc && links.includes(`.${String(doc.data._id)}"`)) r.sharedWith = lead.id;
    }
    const original = byId.get(f.copied ?? '')?.records.find((r) => r.parent);
    if (own && f.kind === 'background' && original && original.ownText === own.ownText && f.records.every((r) => r.parent || r.sharedWith))
      own.sharedWith = original.sharedWith ?? original.id;
  }
}

/**
 * A species' trait that only says what the species' own fields hold (its size,
 * its languages, a skill) has no document of its own. Its text goes back into
 * the species' record, the one that can put a wrong or missing field right.
 */
function foldTraits(families: IntakeFamily[], reading: ExportReading): void {
  for (const f of families) {
    const species = f.kind === 'species' ? f.records.find((r) => r.parent) : undefined;
    if (!species || !Array.isArray(species.text.entries)) continue;
    const folded = new Map(f.records.filter((r) => !r.parent && !r.sharedWith && !reading.byRecord.get(r.id)).map((r) => [`(trait: ${r.key.name}, below)`, r]));
    if (!folded.size) continue;
    const entries = species.text.entries.map((e) => {
      const r = typeof e === 'string' ? folded.get(e) : undefined;
      if (!r) return e;
      r.folded = true;
      return { type: 'entries', ...r.text };
    });
    species.text = { ...species.text, entries };
  }
}

/**
 * Read a brew for an intake run: its families, its export by record, its side
 * data. `shown`: the brew with its tables in the text (`showTables`). `compendium`: the items the target world has, the list the exporter
 * was given (so its casts are in the reading); plan and check need the same one.
 */
export function prepareIntake(
  brew: Obj,
  opts: { resolved?: ResolvedRecords; shown?: Obj; exporter: Exporter; refs: IntakeReference; dependencies?: unknown[]; compendium?: CompendiumEntry[] },
): IntakeContext {
  const families = brewFamilies(brew, opts.resolved, opts.shown);
  const { exp, reading } = markedExport(brew, families, opts.exporter);
  foldParts(families, reading);
  shareTexts(families, reading);
  foldTraits(families, reading);
  for (const x of opts.compendium ?? []) if (x.type === 'spell') reading.names.set(x.uuid, x.name);
  const index = readSideData(brew, opts.dependencies);
  const side = new Map<string, Obj>();
  const record = new Map<string, IntakeRecord>();
  const familyOfRecord = new Map<string, string>();
  for (const f of families)
    for (const r of f.records) {
      record.set(r.id, r);
      familyOfRecord.set(r.id, f.id);
      const found = index.find(sideKey(r.key).prop, { ...sideEntryKeys(r.key), ...(r.inline ?? {}) });
      if (found) side.set(r.id, found.data);
    }
  const rules = brewRules(brew);
  const materials = new Map(Object.entries(opts.refs.materials[rules === '2014' ? '2014' : '2024']));
  for (const x of opts.compendium ?? []) if (SPENDABLE.has(x.type) && (!x.rules || x.rules === rules)) materials.set(slugify(x.name), x.name);
  for (const p of exp.packs)
    for (const d of p.documents)
      if (SPENDABLE.has(String(d.data.type)) && isObj(d.data.system) && d.data.system.identifier) materials.set(String(d.data.system.identifier), d.name);
  const pools = new Map(Object.entries(opts.refs.pools[rules === '2014' ? '2014' : '2024']));
  for (const f of families)
    if (f.kind !== 'creature' && f.kind !== 'item')
      for (const r of f.records) {
        const d = reading.byRecord.get(r.id)?.data;
        if (d?.type === 'feat' && isObj(d.system) && d.system.identifier) pools.set(String(d.system.identifier), String(d.name));
      }
  // A pool that is a part of another feature is that one's to spend.
  const poolParts = new Map<string, string>();
  for (const r of record.values()) {
    const held = r.within ? reading.byRecord.get(r.within)?.data : undefined;
    const id = slugify(r.key.name);
    if (held && isObj(held.system) && held.system.identifier && !pools.has(id)) poolParts.set(id, String(held.system.identifier));
  }
  const creatures = ownCreatures(families, reading);
  const placed = placedIn(families, reading);
  return {
    brew,
    families,
    family: new Map(families.map((f) => [f.id, f])),
    record,
    familyOfRecord,
    exp,
    reading,
    refs: opts.refs,
    side,
    materials,
    pools,
    poolParts,
    creatures,
    creaturesAsked: creaturesAsked(families, reading, creatures, placed),
    placed,
    world: !!opts.compendium?.length,
    exporter: opts.exporter,
  };
}

/** The gate over every family. */
export function gateAll(
  ctx: IntakeContext,
  opts: Omit<GateOptions, 'sideData' | 'numbers'> = {},
): Map<string, GateResult[]> {
  const out = new Map<string, GateResult[]>();
  const sideData = new Set(ctx.side.keys());
  for (const f of ctx.families) {
    const g = gateFamily(f, ctx.reading.byRecord, { ...opts, sideData, numbers: ctx.creaturesAsked });
    if (g.length) out.set(f.id, g);
  }
  return out;
}

/**
 * The gate as a plan has it: every record, unless `gapsOnly`, with what the
 * run's state asks for again or has an answer in use for. What counts what is
 * left to do goes by this one too, or it would miss some.
 */
export function gateForPlan(ctx: IntakeContext, state: IntakeState, gapsOnly = false): Map<string, GateResult[]> {
  const ids = (which: (r: IntakeRecordState) => boolean) => new Set(Object.entries(state.records).filter(([, r]) => which(r)).map(([id]) => id));
  return gateAll(ctx, {
    redo: ids((r) => r.redo !== undefined),
    // A failed answer is asked again even when only gaps are asked for, and stays in the plan until the next one comes.
    // One the creator rejected keeps its problems, but is settled.
    retry: ids((r) => !!r.problems && (r.status === 'invalid' || r.status === 'sent')),
    held: ids(mayHoldSomething),
    ...(gapsOnly ? {} : { all: new Set(ctx.families.map((f) => f.id)) }),
  });
}

/**
 * An own record's `parts` now, its own text among them; none for a record made
 * from its own text only. `unshared`: those no other record is asked about, as
 * they have no document and are in no other's.
 */
function partsNow(ctx: IntakeContext, id: string): { parts: Record<string, string>; unshared: string[] } | undefined {
  const own = ctx.record.get(id);
  if (!own?.ownText) return undefined;
  const parts = ctx.family.get(ctx.familyOfRecord.get(id)!)!.records.filter((r) => !r.parent);
  return {
    // The first of two with one name is the one that's asked about.
    parts: Object.fromEntries([...parts.map((r) => [r.id, r.hash] as const).reverse(), [OWN_TEXT, own.ownText]]),
    unshared: [OWN_TEXT, ...parts.filter((r) => !r.within && !ctx.reading.byRecord.get(r.id)).map((r) => r.id)],
  };
}

/** A record as the state's steps take it (`planRun`, `markSent`). */
export function gatedRecord(ctx: IntakeContext, r: { id: string; key: IntakeRecordKey; hash: string }): GatedRecord {
  return { key: r.key, hash: r.hash, ...partsNow(ctx, r.id) };
}

/** The gate's picks as `planRun` takes them. */
export const gatedRecords = (ctx: IntakeContext, gated: ReadonlyMap<string, GateResult[]>): GatedRecord[] =>
  [...gated].flatMap(([family, results]) =>
    results.map(({ record, reasons }) => ({ ...gatedRecord(ctx, record), family, along: reasons.every((r) => r === 'parent') })),
  );

/**
 * The state with `parts` on the answers from before they were kept: the parts as
 * they were last asked about. It can't tell a part that was never asked about,
 * or is gone since, nor a text only this record has (`unshared`). To save
 * before a part is asked again, or its edit is forgotten.
 */
export function withParts(ctx: IntakeContext, state: IntakeState): IntakeState {
  const added = Object.entries(state.records).flatMap(([id, r]): [string, IntakeRecordState][] => {
    const now = r.parts?.[OWN_TEXT] ? undefined : partsNow(ctx, id)?.parts;
    if (!now) return [];
    // Saved before its own text was kept among them.
    if (r.parts) return [[id, { ...r, parts: { ...r.parts, [OWN_TEXT]: now[OWN_TEXT] } }]];
    // One without a document isn't asked about, so what the state says of it may be of long ago.
    const was = (part: string) => (ctx.reading.byRecord.has(part) ? state.records[part]?.hash : undefined);
    return [[id, { ...r, parts: Object.fromEntries(Object.entries(now).map(([part, hash]) => [part, was(part) || hash])) }]];
  });
  return added.length ? { ...state, records: { ...state.records, ...Object.fromEntries(added) } } : state;
}

/**
 * The gate's picks kept to the records named, by `recordKeyId` (a fixed
 * eval list, or records a person chose). Gate with every family whole
 * first (`all`), so a named record goes even when it has no gap. A
 * species' or background's own record stays beside its kept traits (the
 * native fields go on it). `missing`: the names no record of the brew has.
 */
export function onlyRecords(
  gated: ReadonlyMap<string, GateResult[]>,
  ids: ReadonlySet<string>,
): { gated: Map<string, GateResult[]>; missing: string[] } {
  const out = new Map<string, GateResult[]>();
  const found = new Set<string>();
  for (const [family, results] of gated) {
    const kept = results.filter((g) => ids.has(recordKeyId(g.record.key)));
    if (!kept.length) continue;
    for (const g of kept) found.add(recordKeyId(g.record.key));
    const parents = results.filter((g) => g.reasons.includes('parent') && !kept.includes(g));
    out.set(family, [...parents, ...kept]);
  }
  return { gated: out, missing: [...ids].filter((id) => !found.has(id)) };
}

/** The features printed inside others, by name, with the one that holds each; not those inside the record itself. */
const partsHeld = (ctx: IntakeContext, id: string): [string, string][] =>
  [...ctx.record.values()].flatMap((r) => {
    const held = r.within && r.within !== id ? ctx.poolParts.get(slugify(r.key.name)) : undefined;
    return held ? [[held, r.key.name] as [string, string]] : [];
  });

/**
 * What a species', class's or subclass's own record needs beside it when it's asked
 * about again: the parts of its family the request (`asked`) isn't about. Its
 * answer comes from their text, which isn't in its own as a background's
 * feature or a trait without a document is, and a new one replaces one made
 * from all of them. They aren't split, so a request about a long one can pass
 * the call size: without them its answer would be wrong. A creature's always
 * needs them: whose numbers it goes by is often only in them.
 */
function partsBeside(ctx: IntakeContext, id: string, asked: ReadonlySet<string>, rec?: IntakeRecordState): Pick<PromptRecord, 'beside' | 'alone'> {
  const { prop } = ctx.record.get(id)!.key;
  const family = ctx.family.get(ctx.familyOfRecord.get(id)!)!;
  // A subrace's or a copy's may be asked about with another's, so not all of them come with it even the first time.
  // An object's text says how its actions are used, so they come with it.
  const elsewhere = prop === 'object' || ctx.record.get(id)!.parent && (family.kind === 'creature' || family.kind === 'vehicle' || (family.kind === 'species' && mayShare(family)));
  if (!rec && !elsewhere) return {};
  const parts = family.records.filter((r) => r.id !== id && !r.within);
  if (!rec) return { beside: parts.filter((r) => !asked.has(r.id) && !r.folded) };
  const alone = !parts.some((r) => asked.has(r.id));
  // One sent again and planned once more before its answer still counts: the same request needs the same text.
  const again = rec.last ?? rec.first ?? freshOf(rec, gatedRecord(ctx, ctx.record.get(id)!));
  const answered = !!rec.applied || !!again || (rec.status !== 'queued' && rec.status !== 'sent');
  const reads = READS_PARTS.has(prop) && prop !== 'background' && (alone || answered);
  return { ...(alone ? { alone } : {}), ...(reads || elsewhere ? { beside: parts.filter((r) => !asked.has(r.id) && !r.folded) } : {}) };
}

/** The creature of the file whose own record this is. */
function creatureOf(ctx: IntakeContext, key: IntakeRecordKey): OwnCreature | undefined {
  return key.prop === 'monster' ? ctx.creatures.get(`${key.name}|${key.source}`.toLowerCase()) : undefined;
}

const ofCreature = (ctx: IntakeContext, id: string): Pick<PromptRecord, 'creature'> => {
  const is = creatureOf(ctx, ctx.record.get(id)!.key);
  return is ? { creature: { is, placed: ctx.placed(is) } } : {};
};

/** `asked`: every record its request is about. */
const promptRecord = (
  ctx: IntakeContext,
  id: string,
  reasons: PromptRecord['reasons'],
  asked: ReadonlySet<string>,
  rec?: IntakeRecordState,
  last?: Obj,
): PromptRecord => ({
  record: ctx.record.get(id)!,
  reasons,
  materials: ctx.record.get(id)!.key.prop === 'item' ? materialsIn(ctx.record.get(id)!.text, ctx.materials) : [],
  pools: poolsIn(ctx.record.get(id)!.text, ctx.pools, partsHeld(ctx, id)),
  ...(ctx.side.get(id) ? { side: ctx.side.get(id) } : {}),
  ...(rec?.redo ? { redo: rec.redo } : {}),
  ...(rec?.problems ? { problems: rec.problems } : {}),
  ...(last && (rec?.redo || rec?.problems) ? { last } : {}),
  ...partsBeside(ctx, id, asked, rec),
  ...ofCreature(ctx, id),
});

/**
 * The same creature part, word for word, on several creatures (a shared
 * trait): the first is asked, and the rest take a copy of its answer, taken
 * out of `send`. So with a subrace's or a copy's trait that has a document of
 * its own (from another source than the one it's like). One with its own redo note, failure or side data is asked
 * by itself, as its answer may differ.
 */
function sharedParts(ctx: IntakeContext, state: IntakeState, send: Set<string>): Map<string, TwinRecord[]> {
  const out = new Map<string, TwinRecord[]>();
  const first = new Map<string, string>();
  for (const f of ownersFirst(ctx.families)) {
    if (!['creature', 'vehicle', 'species', 'background'].includes(f.kind)) continue;
    for (const r of f.records) {
      const s = state.records[r.id];
      if (r.parent || !send.has(r.id) || s?.redo || s?.problems || ctx.side.has(r.id)) continue;
      // A creature adds its own numbers to what it does; a vehicle has none to add.
      const same = `${f.kind === 'vehicle' ? 'vehicle ' : ''}${r.key.prop}|${valueHash(r.text)}`;
      const lead = first.get(same);
      if (!lead) first.set(same, r.id);
      else if (lead !== r.id && (f.kind === 'creature' || f.kind === 'vehicle' || mayShare(f))) {
        out.set(lead, [...(out.get(lead) ?? []), { id: r.id, key: r.key, hash: r.hash, family: f.id, label: f.label }]);
        send.delete(r.id);
      }
    }
  }
  return out;
}

/** The calls to send now: the gate's records (`gateForPlan`) the state hasn't settled. */
export function planIntake(
  ctx: IntakeContext,
  saved: IntakeState,
  gated: Map<string, GateResult[]>,
  opts: PlanOptions & { answered?: ReadonlySet<string>; only?: ReadonlySet<string> } = {},
): PlannedCall[] {
  // Kept to `only` first: a record goes along with what is asked now, not with what waits.
  const state = withParts(ctx, saved);
  const wanted = gatedRecords(ctx, gated).filter((g) => !opts.only || opts.only.has(recordKeyId(g.key)));
  const send = new Set(planRun(state, wanted, opts.answered).send.map((g) => recordKeyId(g.key)));
  const twins = sharedParts(ctx, state, send);
  // A note or a failed answer's problems change the prompt, so they're part of the call id;
  // `fresh` is what tells a request made again from scratch from the first. A failure at
  // another text is left out, as `markSent` leaves it out: planned again, the id is the same.
  const now = new Map(wanted.map((g) => [recordKeyId(g.key), g]));
  const redo = new Map<string, string>();
  for (const [id, r] of Object.entries(state.records)) {
    const g = now.get(id);
    const salt = [r.redo, g && textMoved(r, g) ? undefined : r.problems, freshOf(r, g)].filter(Boolean).join('\n');
    if (salt) redo.set(id, salt);
  }
  const reasons = new Map([...gated.values()].flat().map((g) => [g.record.id, g.reasons]));
  const size = (id: string) =>
    estimateTokens(recordBundle(1, promptRecord(ctx, id, reasons.get(id) ?? [], send, state.records[id]), ctx.reading));
  const { answered: _a, only: _o, ...limits } = opts;
  return planCalls(ctx.families, gated, send, size, {
    salt: `${TEMPLATE_VERSION}|dnd5e ${ctx.refs.dnd5e}`,
    redo,
    twins,
    ...limits,
  });
}

/** A planned call's prompt. Batched calls of one kind share no CONTEXT but the file's. */
export function promptForCall(
  ctx: IntakeContext,
  call: PlannedCall,
  state?: IntakeState,
  last?: ReadonlyMap<string, Obj>,
): BuiltPrompt {
  const contexts = call.families
    .map((id) => ctx.family.get(id))
    .filter((f): f is IntakeFamily => !!f)
    .map((f) => familyContext(f, ctx.brew, ctx.reading))
    .filter(Boolean);
  const texts = call.records.map((r) => ctx.record.get(r.id)?.text).filter((t): t is Obj => !!t);
  const context = [...new Set([...contexts, conditionContext(texts, ctx.brew), creatureContext(call.records.flatMap((r) => ctx.record.get(r.id) ?? []), ctx.creatures)])].filter(Boolean).join('\n\n');
  const asked = new Set(call.records.map((r) => r.id));
  const records = call.records.map((r) => promptRecord(ctx, r.id, r.reasons, asked, state?.records[r.id], last?.get(r.id)));
  return buildPrompt(call.kind, context, records, ctx.reading, ctx.refs);
}

/** What the checks need for each of a call's records, and their twins. */
export function replyInputs(ctx: IntakeContext, call: PlannedCall): ReplyInput[] {
  // An entry deleted or renamed since the request went out has nothing to check against.
  const there = [...call.records, ...call.records.flatMap((r) => r.twins ?? [])].filter((pr) => ctx.record.has(pr.id));
  return there.map((pr) => {
    const rec = ctx.record.get(pr.id)!;
    const fam = ctx.family.get(ctx.familyOfRecord.get(pr.id) ?? '');
    // A species', background's, class's or subclass's native fields quote its traits' text, and a creature's summon may.
    const quoteText =
      fam && (READS_PARTS.has(rec.key.prop) || ['monster', 'vehicle', 'object'].includes(rec.key.prop))
        ? fam.records.map((r) => r.text)
        : [rec.text, ...namedConditions(rec.text, ctx.brew)];
    // dnd5e's own classes' too: most subclasses and feats are for one of them.
    const scales = new Set(classScales(ctx.refs, brewRules(ctx.brew)));
    if (fam && (fam.id.startsWith('class:') || fam.id.startsWith('subclass:'))) {
      for (const d of ctx.reading.byRecord.values())
        if (d.data.type === 'class' && d.data.name === fam.meta.className) scaleNames(d).forEach((s) => scales.add(s));
      const parent = fam.records.find((r) => r.parent);
      if (parent) scaleNames(ctx.reading.byRecord.get(parent.id)).forEach((s) => scales.add(s));
    }
    // An option is for a class, often one of this file.
    if (fam?.kind === 'feat') for (const d of classDocs(ctx.reading)) scaleNames(d).forEach((s) => scales.add(s));
    const raw = findRecord(ctx.brew, rec.key);
    const creature = creatureOf(ctx, rec.key);
    return {
      id: rec.id,
      key: rec.key,
      sideKey: rec.sideKey,
      quoteText,
      ...(fam && rec.key.prop === 'raceFeature' ? { besideText: [...fam.records.filter((r) => r.id !== rec.id).map((r) => r.text), ...(fam.base ? [fam.base] : [])] } : {}),
      ...(raw ? { raw } : {}),
      ...(ctx.reading.byRecord.get(rec.id) ? { doc: ctx.reading.byRecord.get(rec.id) } : {}),
      scales,
      ...(raw && !mayCast(ctx.brew, raw) ? { castsNothing: true } : {}),
      hasSideData: ctx.side.has(rec.id),
      ...(creature ? { creature, placed: ctx.placed(creature), forNumbers: ctx.creaturesAsked.has(rec.id) } : {}),
      ...(ctx.side.get(rec.id) ? { side: ctx.side.get(rec.id) } : {}),
    };
  });
}

/** A document's converter ids (activities, then effects), in order. */
function docIds(doc: RecordDoc | undefined): string[][] {
  const sys = doc && isObj(doc.data.system) ? doc.data.system : {};
  const acts = isObj(sys.activities) ? Object.entries(sys.activities).map(([k, a]) => String((isObj(a) && a._id) || k)) : [];
  const effects = doc && Array.isArray(doc.data.effects) ? doc.data.effects.filter(isObj).map((e) => String(e._id ?? '')) : [];
  return [acts, effects];
}

/** `v` with every string that is a key of `ids` swapped for its value. */
function swapIds(v: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (typeof v === 'string') return ids.get(v) ?? v;
  if (Array.isArray(v)) return v.map((x) => swapIds(x, ids));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swapIds(x, ids)]));
  return v;
}

/**
 * The reply with each twin's copy of its shared record's answer: the twin's
 * key, and its own converter ids where the answer names the first's (the
 * same text exports the same activities, in the same order). The copy is
 * checked as the twin's own answer.
 */
function withTwinAnswers(ctx: IntakeContext, call: PlannedCall, reply: Obj): Obj {
  const answers = Array.isArray(reply.records) ? reply.records.filter(isObj) : [];
  const copies: Obj[] = [];
  for (const r of call.records) {
    const answer = answers.find((a) => isObj(a.key) && recordKeyId(a.key as unknown as IntakeRecordKey) === r.id);
    if (!answer) continue;
    const [acts, effects] = docIds(ctx.reading.byRecord.get(r.id));
    for (const t of r.twins ?? []) {
      const [tActs, tEffects] = docIds(ctx.reading.byRecord.get(t.id));
      const ids = new Map<string, string>();
      acts.forEach((id, i) => tActs[i] && ids.set(id, tActs[i]));
      effects.forEach((id, i) => id && tEffects[i] && ids.set(id, tEffects[i]));
      copies.push({ ...(swapIds(answer, ids) as Obj), key: t.key });
    }
  }
  return copies.length ? { ...reply, records: [...(reply.records as unknown[]), ...copies] } : reply;
}

/** The record of a race or a subrace, whose fields are merged. */
const mergedKey = (key: IntakeRecordKey): boolean => sideKey(key).prop === 'race';

/** The subraces that can't be merged with their races, by name, with why: the exporter leaves them out. */
function unmerged(ctx: IntakeContext, overlay: IntakeOverlay): Map<string, string> {
  const { _meta, race, subrace } = ctx.brew;
  const records = Object.fromEntries(Object.entries(overlay.records).filter(([, r]) => r.native?.length && mergedKey(r.key)));
  const { brew } = applyIntakeOverlay({ _meta, race: race ?? [], subrace: subrace ?? [] }, { ...overlay, records }, { side: false });
  return new Map(ctx.exporter(brew).failed.filter((f) => f.key === 'race').map((f) => [f.name, f.error]));
}

/**
 * Refuse a race's or a subrace's fields that can't be merged with the other's,
 * as the file, what's accepted or an answer that waits for a decision has them
 * (`beside`): each may be right alone, and the later one gives way.
 */
function refuseUnmerged(ctx: IntakeContext, records: CheckedRecord[], beside: IntakeOverlay): void {
  const own = records.filter((r) => r.verdict === 'change' && r.native?.length && mergedKey(r.key));
  if (!own.length) return;
  let was = unmerged(ctx, beside);
  for (const r of own) {
    const next = withAccepted(beside, [overlayRecord(r, { hash: '', call: '', dnd5e: '', at: '' })]);
    const now = unmerged(ctx, next);
    const broken = [...now].filter(([name]) => !was.has(name));
    if (!broken.length) {
      beside = next;
      was = now;
      continue;
    }
    r.verdict = 'invalid';
    for (const [name, why] of broken) {
      const other = Object.values(beside.records).find(
        ({ id, key, native }) =>
          id !== r.id &&
          native?.length &&
          (r.key.prop === 'subrace' ? key.prop === 'race' && key.name === r.key.raceName && key.source === r.key.raceSource : key.prop === 'subrace' && sideKey(key).name === name),
      );
      // The file doesn't show what another answer gives.
      const has = other ? ` (the answer for ${other.key.name} has ${other.native!.map((n) => `${n.field} ${JSON.stringify(n.value)}`).join(', ')})` : '';
      r.errors.push(`with these fields ${name} can't be written: ${why}${has}`);
    }
  }
}

export interface CallCheck {
  /** Errors about the reply as a whole (unparseable, unknown keys). */
  errors: string[];
  records: CheckedRecord[];
  dry: Map<string, DryRunRecord>;
}

/**
 * Stages 1-4 on one call's reply text. `before` is the export with `base`
 * applied, read by record (`overlayExport(…).reading`): checking many
 * replies against one overlay can pass it in, so it is exported once.
 * `standing`: answers not decided on yet (`standingAnswers`), which these have
 * to go together with.
 */
export function checkCall(
  ctx: IntakeContext,
  call: PlannedCall,
  replyText: string,
  opts: CheckOptions & { base?: IntakeOverlay; before?: ExportReading; standing?: OverlayRecord[] } = {},
): CallCheck {
  const inputs = replyInputs(ctx, call);
  const parsed = parseReplyText(replyText);
  if (!parsed.reply) {
    const records: CheckedRecord[] = inputs.map((i) => ({
      id: i.id,
      key: i.key,
      verdict: 'invalid',
      why: '',
      errors: [parsed.error ?? 'unreadable reply'],
      warnings: [],
      flags: [],
      leftOut: [],
      quotes: [],
      proposed: {},
    }));
    return { errors: [parsed.error ?? 'unreadable reply'], records, dry: new Map() };
  }
  const { records, errors } = checkReply(withTwinAnswers(ctx, call, parsed.reply), inputs, ctx.refs, {
    ...opts,
    materials: ctx.materials,
    pools: ctx.pools,
    poolParts: ctx.poolParts,
    creatures: ctx.creatures,
    world: ctx.world,
    meta: isObj(ctx.brew._meta) ? ctx.brew._meta : undefined,
  });
  for (const r of records) {
    const raw = r.side ? inputs.find((i) => i.id === r.id)?.raw : undefined;
    const own = raw && inlineHash(raw);
    if (own) r.inline = own;
  }
  refuseUnmerged(ctx, records, withAccepted(opts.base ?? emptyOverlay(), opts.standing ?? []));
  const dry = dryRun(ctx.brew, ctx.families, records, ctx.exporter, {
    base: opts.base,
    ...(opts.before ? { before: opts.before } : {}),
    dnd5e: ctx.refs.dnd5e,
  });
  for (const r of records) {
    const d = dry.get(r.id);
    if (d?.errors.length && r.verdict === 'change') {
      r.errors.push(...d.errors);
      r.verdict = 'invalid';
    }
    // The exporter keeps a defense beside any side data that leaves it out.
    if (d?.stays.length && r.verdict === 'change') {
      r.warnings.push(`${r.key.name}: dropped, but the exporter still writes it: ${d.stays.join(', ')}`);
      if (!r.flags.includes('warnings')) r.flags.push('warnings');
    }
  }
  return { errors, records, dry };
}
