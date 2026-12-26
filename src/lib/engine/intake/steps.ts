/**
 * engine/intake/steps.ts — a run's two working steps as pure functions:
 * "plan" (gate the records, make the calls and their prompts, mark them
 * sent) and "check" (one call's reply through stages 1-4, as a results
 * file, plus the outcomes the state records), and the report the agent
 * reads. The Send to Foundry page (lib/intake-run.ts) uses them; they
 * do what scripts/intake.ts's `plan` and `check` do, so both write the same
 * files.
 */
import { isObj, type Obj } from '../../util.ts';
import { isBuildKind } from '../build/types.ts';
import { taggedSpell, type ExportReading } from './reading.ts';
import type { IntakeOverlay } from './overlay.ts';
import { callSizeOptions, type PlannedCall } from './plan.ts';
import type { CheckOptions } from './reply.ts';
import { intakeGaps, type IntakeCallMeta, type IntakeFiles, type IntakeGaps, type IntakeResultFile, type IntakeResultRecord } from './review.ts';
import { checkCall, gateAll, planIntake, promptForCall, type IntakeContext } from './run.ts';
import { markSent, noteRecord, type IntakeRecordKey, type IntakeState, type ReplyOutcome } from './state.ts';
import { TEMPLATE_VERSION } from './templates.ts';

/** What the creator asked to change in a record (Build New Source's "Make changes"), by its prop and name. */
export interface CreatorNote {
  prop: string;
  name: string;
  note: string;
}

/**
 * The creator's notes as redo notes, so the next plan asks about each record
 * again with its note in the prompt. A note on a family's own record (a
 * creature, a class) goes on every record of the family: what it asks for,
 * like an action's activation, is usually in a part the gate wouldn't pick.
 */
export function withCreatorNotes(ctx: IntakeContext, state: IntakeState, notes: CreatorNote[], at: string): IntakeState {
  const byId = new Map<string, { key: IntakeRecordKey; notes: string[] }>();
  for (const n of notes) {
    const note = n.note.trim();
    if (!note) continue;
    const name = n.name.toLowerCase();
    for (const fam of ctx.families)
      for (const r of fam.records) {
        if (r.key.prop !== n.prop || r.key.name?.toLowerCase() !== name) continue;
        for (const each of r.parent ? fam.records : [r]) {
          const got = byId.get(each.id) ?? { key: each.key, notes: [] };
          if (!got.notes.includes(note)) got.notes.push(note);
          byId.set(each.id, got);
        }
      }
  }
  let out = state;
  for (const { key, notes: said } of byId.values()) out = noteRecord(out, key, said.join(' '), at);
  return out;
}

/** The first prompt whose reading showed the spells a record casts. */
const CASTS_SHOWN = 18;

/**
 * Answers from before that, for the records that cast spells: they may have a
 * plain button for each spell, which the sent document has beside the cast.
 * Marked to be asked again, as if for the first time; null when there are none.
 */
export function redoUnseenCasts(ctx: IntakeContext, files: Pick<IntakeFiles, 'state' | 'calls'>, at: string): IntakeState | null {
  const old = new Set(files.calls.filter((c) => Number(/^intake-(\d+)$/.exec(c.template)?.[1] ?? CASTS_SHOWN) < CASTS_SHOWN).map((c) => c.id));
  let out: IntakeState | null = null;
  for (const [id, rec] of Object.entries(files.state.records)) {
    if (!rec.call || !old.has(rec.call) || rec.redo !== undefined || !['proposed', 'kept', 'accepted', 'invalid'].includes(rec.status)) continue;
    const system = ctx.reading.byRecord.get(id)?.data.system;
    const spells = [...new Set(Object.values(isObj(system) && isObj(system.activities) ? system.activities : {}).map(taggedSpell).filter((s) => !!s))];
    if (!spells.length) continue;
    const { second: _s, secondFix: _f, retried: _r, problems: _p, first: _1, ...rest } = rec;
    out = noteRecord(
      { ...(out ?? files.state), records: { ...(out ?? files.state).records, [id]: rest } },
      rec.key,
      `The converter's reading now has the casts it makes itself (${spells.join(', ')}). Drop any plain button written for those spells, and change the casts by their ids where the text says more.`,
      at,
    );
  }
  return out;
}

export interface PlanStep {
  /** Each call's meta file and prompt. */
  calls: { meta: IntakeCallMeta; prompt: string }[];
  /** The state with every call's records marked sent. */
  state: IntakeState;
  /** Calls not written before. */
  written: number;
  /** Calls already on disk (same records, same id). */
  reused: number;
  /** Records the gate picked, and why. */
  gated: number;
  reasons: Record<string, number>;
}

/** Pick the records, plan the calls and build their prompts. `existing`: call id → when it was first written. */
export function planStep(
  ctx: IntakeContext,
  state: IntakeState,
  opts: {
    now: string;
    existing?: ReadonlyMap<string, string>;
    /** Only the records the gate finds something in. Unset: every record. */
    gapsOnly?: boolean;
    transport?: string;
    /** Tokens of records per call (`callSizeOptions`); unset: the default. */
    callTokens?: number;
    /** Calls with a reply not checked yet: their records wait for the check. */
    answered?: ReadonlySet<string>;
    /** The answers records are asked again to correct (review.ts `lastAnswers`). */
    last?: ReadonlyMap<string, Obj>;
    /** Only these records, by id: requests under way for others stay as they are. */
    only?: ReadonlySet<string>;
  },
): PlanStep {
  const all = opts.gapsOnly ? undefined : new Set(ctx.families.map((f) => f.id));
  const redo = new Set(Object.entries(state.records).filter(([, r]) => r.redo !== undefined).map(([id]) => id));
  // A failed answer is asked again even when only gaps are asked for.
  const retry = new Set(Object.entries(state.records).filter(([, r]) => r.status === 'invalid' && r.problems).map(([id]) => id));
  const gated = gateAll(ctx, { redo, retry, ...(all ? { all } : {}) });
  const planned = planIntake(ctx, state, gated, {
    ...callSizeOptions(opts.callTokens),
    ...(opts.answered ? { answered: opts.answered } : {}),
    ...(opts.only ? { only: opts.only } : {}),
  });
  let next = state;
  let written = 0;
  let reused = 0;
  const calls: PlanStep['calls'] = [];
  for (const call of planned) {
    const prompt = promptForCall(ctx, call, state, opts.last);
    const first = opts.existing?.get(call.id);
    if (first) reused++;
    else written++;
    calls.push({
      meta: {
        ...call,
        promptTokens: prompt.sizes.total as number,
        dnd5e: ctx.refs.dnd5e,
        template: TEMPLATE_VERSION,
        createdAt: first ?? opts.now,
      },
      prompt: prompt.text,
    });
    next = markSent(
      next,
      { id: call.id, sentAt: opts.now, transport: opts.transport ?? 'agent' },
      [...call.records, ...call.records.flatMap((r) => r.twins ?? [])].map((r) => ({ key: r.key, hash: r.hash })),
    );
  }
  const reasons: Record<string, number> = {};
  const picked = [...gated.values()].flat();
  for (const g of picked) for (const r of g.reasons) reasons[r] = (reasons[r] ?? 0) + 1;
  return { calls, state: next, written, reused, gated: picked.length, reasons };
}

/** A call's meta as the planner's call. */
export const plannedCall = (c: IntakeCallMeta): PlannedCall => ({
  id: c.id,
  kind: c.kind,
  label: c.label,
  families: c.families,
  records: c.records.map((r) => ({ ...r, reasons: r.reasons as PlannedCall['records'][number]['reasons'] })),
  tokens: c.tokens,
});

/** One call's reply, checked: the results file and what the state records. */
export function checkStep(
  ctx: IntakeContext,
  call: IntakeCallMeta,
  replyText: string,
  opts: CheckOptions & { now: string; base?: IntakeOverlay; before?: ExportReading },
): { result: IntakeResultFile; outcomes: ReplyOutcome[] } {
  const res = checkCall(ctx, plannedCall(call), replyText, opts);
  const records: IntakeResultRecord[] = res.records.map((r) => {
    const d = res.dry.get(r.id);
    return { ...r, ...(d ? { before: d.before, after: d.after, sideNotes: d.notes } : {}) };
  });
  const outcomes: ReplyOutcome[] = res.records.map((r) => ({
    id: r.id,
    outcome: r.verdict,
    ...(r.verdict === 'invalid' ? { reason: [...res.errors, ...r.errors].join('; ').slice(0, 500) } : {}),
  }));
  return { result: { call: call.id, checkedAt: opts.now, errors: res.errors, records }, outcomes };
}

/** `report.md`: each checked call's records with reasons, errors and before/after lines. */
export function reportText(
  brewFile: string,
  checks: { call: IntakeCallMeta; result: IntakeResultFile }[],
  now: string,
): string {
  const out: string[] = [`# Intake check: ${brewFile}`, '', `Checked ${now}.`, ''];
  for (const { call, result } of checks) {
    out.push(`## ${call.label} (${call.id})`, '');
    for (const e of result.errors) out.push(`- call error: ${e}`);
    for (const r of result.records) {
      out.push(`### ${r.key.name} (${r.key.prop}): ${r.verdict}${r.flags.length ? ` [${r.flags.join(', ')}]` : ''}`);
      if (r.why) out.push(r.why);
      for (const e of r.errors) out.push(`- error: ${e}`);
      for (const w of r.warnings) out.push(`- warning: ${w}`);
      if (r.verdict === 'change') {
        out.push('', '```', 'before:', ...(r.before ?? []), 'after:', ...(r.after ?? []), '```');
        for (const x of r.native ?? []) out.push(`- native ${x.field} = ${JSON.stringify(x.value)} ("${x.quote}")`);
      }
      for (const l of r.leftOut)
        out.push(`- left out${l.assumed ? ' (assumed rule)' : ''}: "${String(l.quote ?? '').slice(0, 80)}" — ${String(l.reason ?? '')}`);
      out.push('');
    }
  }
  return out.join('\n');
}

/** The brew as it is now against the run: its records, what the gate picks, what's open or stale. */
export function brewStatus(ctx: IntakeContext, state: IntakeState): { records: number; gaps: IntakeGaps } {
  const redo = new Set(Object.entries(state.records).filter(([, r]) => r.redo !== undefined).map(([id]) => id));
  const picked = [...gateAll(ctx, { redo }).values()].flat();
  const hashes = new Map([...ctx.record].map(([id, r]) => [id, r.hash]));
  const gated = picked.map((g) => ({ key: g.record.key, hash: g.record.hash }));
  return { records: ctx.record.size, gaps: intakeGaps(state, gated, hashes) };
}

/**
 * Calls a re-plan left behind: no reply, and none of their records sent in
 * them any more (a new call size, or the records' text changed, split them
 * again), or only ones the brew no longer has (`known`: those it has).
 * Answered calls stay (their replies and results are the record of what was
 * asked), and so do fix and build calls.
 */
export function staleCalls(
  calls: readonly Pick<IntakeCallMeta, 'id' | 'kind' | 'records'>[],
  state: IntakeState,
  replied: Iterable<string>,
  known?: { has: (id: string) => boolean },
): string[] {
  const has = new Set(replied);
  return calls
    .filter((c) => c.kind !== 'fix' && !isBuildKind(c.kind) && !has.has(c.id) && !c.records.some((r) => state.records[r.id]?.call === c.id && (!known || known.has(r.id))))
    .map((c) => c.id);
}

/** The state without stale calls' entries. */
export function withoutCalls(state: IntakeState, ids: readonly string[]): IntakeState {
  if (!ids.length) return state;
  const calls = { ...state.calls };
  for (const id of ids) delete calls[id];
  return { ...state, calls };
}
