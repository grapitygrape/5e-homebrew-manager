/**
 * lib/intake-run.ts — the Send to Foundry page's working steps on one
 * homebrew file (docs/intake/PIPELINE.md, RUNBOOK.md): read the brew the
 * way an export does, plan a run (write the call files, and the
 * deterministic fixes' call, answered at once), check the replies that came
 * back, apply the staged decisions, "apply to file" (accepted native fields
 * into the brew, after a look at the changes), and count what Export to
 * Foundry should warn about.
 *
 * The logic is the engine's (engine/intake/steps.ts, review.ts); this file
 * only fetches and saves through lib/api, so it runs the same in the
 * desktop webview and the web app, like lib/foundry-export.ts. Checking
 * replies exports the brew once per call (the dry run), so it yields to the
 * page between calls and reports progress.
 */
import '#lib/engine/renderer-facts.ts';
import {
  getIntakeFiles,
  getIntakeReplies,
  getIntakeRun,
  getPreviewData,
  getPreviewSiteFiles,
  getSchemaMap,
  readHomebrewFile,
  readHomebrewText,
  saveIntakeCheck,
  saveIntakeFixes,
  saveIntakePlan,
  retireIntakeCalls,
  setAsideIntakeReplies,
  applyIntakeDecisions,
  writeIntakeIntoFile,
} from '#lib/api/index.ts';
import { createSchemaValidator } from '#lib/engine/audit/schema-validate.ts';
import { isBuildKind } from '#lib/engine/build/index.ts';
import {
  applyStaged,
  brewStatus,
  buildReview,
  checkStep,
  currentOverlay,
  DEFAULT_CALL_TOKENS,
  FIX_KIND,
  fixStep,
  gatedRecords,
  gateForPlan,
  entryState,
  markReplied,
  lastAnswers,
  markSecondRead,
  planFileWrite,
  planRun,
  overlayExport,
  planStep,
  prepareIntake,
  readSecondReply,
  recordKeyId,
  redoUnseenCasts,
  requestFresh,
  secondReadBatches,
  secondReadNote,
  secondReadPrompt,
  unreadDocuments,
  unreadItems,
  staleCalls,
  standingAnswers,
  textMoved,
  withCreatorNotes,
  withoutCalls,
  withParts,
  reportText,
  type Applied,
  type CreatorNote,
  type ExportLike,
  type FileWritePlan,
  type FixStep,
  type IntakeCallMeta,
  type IntakeContext,
  type IntakeFiles,
  type IntakeGaps,
  type IntakeResultFile,
  type IntakeState,
  type SecondReadRecord,
  type Staged,
} from '#lib/engine/intake/index.ts';
import { resolveFile } from '#lib/engine/json-renderer/api/index.ts';
import { siteDataPaths } from '#lib/engine/json-renderer/api/site.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
  showTables,
} from '#lib/engine/json-renderer/foundry/index.ts';
import { intakeReference } from '#lib/engine/json-renderer/foundry/intake/index.ts';
import type { Obj } from '#lib/util.ts';

/** What the steps read and write through; lib/api by default, a fake in tests. */
export interface IntakeIo {
  read: (file: string) => Promise<Obj>;
  /** The site files the brew's copies need; none: copies of site records fail. */
  siteFiles?: (brew: Obj) => Promise<unknown[]>;
  /** The brew schema as a check (stage 3); null skips that stage. */
  validator?: () => Promise<((doc: Obj) => string[]) | null>;
  files: (file: string) => Promise<IntakeFiles>;
  state: (file: string) => Promise<IntakeState>;
  replies: (file: string, calls: string[]) => Promise<Record<string, string | null>>;
  savePlan: (file: string, calls: { meta: IntakeCallMeta; prompt: string }[], state: IntakeState) => Promise<void>;
  saveCheck: (file: string, results: IntakeResultFile[], state: IntakeState, report?: string) => Promise<void>;
  apply: (file: string, overlay: Applied['overlay'], state: IntakeState) => Promise<{ backup: string }>;
  /** The brew's text exactly as on disk ("apply to file"). */
  readText?: (file: string) => Promise<string>;
  /** Move calls a re-plan left behind out of `calls/`. */
  retire?: (file: string, ids: string[]) => Promise<void>;
  /** Set aside the answers of calls asked again under the same id. */
  setAsideReplies?: (file: string, ids: string[]) => Promise<void>;
  /** Deterministic fixes' call files and the state. */
  saveFixes?: (file: string, fix: Omit<FixStep, 'state'>, state: IntakeState) => Promise<void>;
  /** "Apply to file": the brew's new text, overlay and state, after a backup. */
  writeToFile?: (
    file: string,
    write: { expected: string; text: string; overlay: Applied['overlay']; state: IntakeState },
  ) => Promise<{ backup: string; path: string }>;
}

/** The site files `brew` needs, through the preview's cached reads (as lib/foundry-export.ts). */
async function loadSiteFiles(brew: Obj): Promise<unknown[]> {
  try {
    const { indexes = {} } = await getPreviewData();
    const paths = siteDataPaths(brew, (p) => indexes[p], { castSpells: true });
    if (!paths.length) return [];
    const got = await getPreviewSiteFiles(paths);
    return paths.map((p) => got[p]).filter((f) => !!f);
  } catch {
    return [];
  }
}

async function loadValidator(): Promise<((doc: Obj) => string[]) | null> {
  try {
    const v = createSchemaValidator(await getSchemaMap());
    return (doc) => v.validate(doc, 'brew').map((i) => `${i.pointer}: ${i.message}`);
  } catch {
    return null;
  }
}

export const apiIntakeIo: IntakeIo = {
  read: readHomebrewFile,
  siteFiles: loadSiteFiles,
  validator: loadValidator,
  files: (file) => getIntakeFiles(file),
  state: async (file) => (await getIntakeRun(file)).state,
  replies: (file, calls) => getIntakeReplies(file, calls),
  savePlan: (file, calls, state) => saveIntakePlan(file, calls, state),
  saveCheck: (file, results, state, report) => saveIntakeCheck(file, results, state, report),
  apply: (file, overlay, state) => applyIntakeDecisions(file, overlay, state),
  readText: (file) => readHomebrewText(file),
  saveFixes: (file, fix, state) => saveIntakeFixes(file, fix, state),
  retire: (file, ids) => retireIntakeCalls(file, ids),
  setAsideReplies: (file, ids) => setAsideIntakeReplies(file, ids),
  writeToFile: (file, write) => writeIntakeIntoFile(file, write),
};

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const nowIso = () => new Date().toISOString();

/** The brew read for the intake, as scripts/intake.ts reads it: resolved copies, the exporter, the newest reference data. No world
 * is asked, so every spell counts as in one (`everySpell`): a cast it lacks when the book is sent becomes a plain button there. */
export async function readIntakeContext(file: string, io: IntakeIo = apiIntakeIo): Promise<IntakeContext> {
  const brew = await io.read(file);
  const siteFiles = (await io.siteFiles?.(brew).catch(() => [])) ?? [];
  const exporter = (b: Obj) =>
    exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {}, world: { everySpell: true } }, { siteFiles, folders: false }) as unknown as ExportLike;
  // With the tables its text shows by name in the text: the model has only what it's given.
  const shown = showTables(brew, { siteFiles });
  const lib = resolveFile(shown, { siteFiles });
  return prepareIntake(brew, {
    resolved: (prop) => lib.records(prop) as Obj[],
    shown,
    exporter,
    refs: intakeReference(),
  });
}

export interface PlanOutcome {
  calls: number;
  written: number;
  reused: number;
  gated: number;
  /** Deterministic fixes proposed (no model; to review at once). */
  fixes: number;
  /** Unanswered calls of an earlier split, set aside. */
  retired: number;
  /** The call size the plan used (tokens of records per call). */
  callTokens: number;
}

/**
 * Plan a run: every record the state hasn't settled, each call's prompt written, marked sent.
 * `gapsOnly`: only the records the gate finds something in.
 * `notes`: what the creator asked to change in records, asked about again with the note in their prompts.
 * `kinds`: only these kinds of content (families.ts `IntakeKind`); unset: all.
 * `only`: only these records, by id.
 */
export async function planIntakeRun(
  file: string,
  opts: { gapsOnly?: boolean; ctx?: IntakeContext; io?: IntakeIo; callTokens?: number; notes?: CreatorNote[]; kinds?: ReadonlySet<string>; only?: ReadonlySet<string> } = {},
): Promise<PlanOutcome> {
  const io = opts.io ?? apiIntakeIo;
  const files = await io.files(file);
  const ctx = opts.ctx ?? (await readIntakeContext(file, io));
  // The call size: given now (kept as the book's from here on), the book's, the app's, the default.
  const sized = opts.callTokens ? { ...files.state, callTokens: opts.callTokens } : files.state;
  const start = opts.notes?.length ? withCreatorNotes(ctx, sized, opts.notes, nowIso()) : sized;
  const callTokens = start.callTokens ?? files.appCallTokens ?? DEFAULT_CALL_TOKENS;
  const { kinds } = opts;
  const asked = kinds ? { ...ctx, families: ctx.families.filter((f) => kinds.has(f.kind)) } : ctx;
  const step = planStep(asked, start, {
    now: nowIso(),
    existing: new Map(files.calls.map((c) => [c.id, c.createdAt])),
    gapsOnly: opts.gapsOnly,
    callTokens,
    answered: new Set(files.replied),
    last: lastAnswers(files),
    ...(opts.only ? { only: opts.only } : {}),
  });
  // A call asked again under the same id (its answer failed the check, and
  // nothing it asks about changed): the old answer goes first, or the call
  // reads as answered and is never asked or checked again.
  const again = step.calls.map((c) => c.meta.id).filter((id) => files.results[id]);
  if (again.length) await io.setAsideReplies?.(file, again);
  // Unanswered calls of an earlier split: out of the state, their files set aside.
  const stale = staleCalls(files.calls, step.state, files.replied, ctx.record);
  const planned = withoutCalls(step.state, stale);
  await io.savePlan(file, step.calls, planned);
  if (stale.length) await io.retire?.(file, stale);
  // Deterministic fixes ride the same run: one call per kind, answered and checked at once.
  const fixes = io.saveFixes
    ? fixStep(ctx.brew, planned, {
        now: nowIso(),
        existing: new Map(files.calls.map((c) => [c.id, c.createdAt])),
      })
    : [];
  for (const fix of fixes) {
    const { state, ...callFiles } = fix;
    await io.saveFixes!(file, callFiles, state);
  }
  return {
    calls: step.calls.length,
    written: step.written,
    reused: step.reused,
    gated: step.gated,
    fixes: fixes.reduce((n, f) => n + f.meta.records.length, 0),
    retired: stale.length,
    callTokens,
  };
}

/** Mark the answers from before the reading showed casts (engine/intake/steps.ts `redoUnseenCasts`); how many. */
export async function redoUnseenCastsIn(file: string, opts: { ctx?: IntakeContext; io?: IntakeIo } = {}): Promise<boolean> {
  const io = opts.io ?? apiIntakeIo;
  const files = await io.files(file);
  if (!files.calls.length) return false;
  const state = redoUnseenCasts(opts.ctx ?? (await readIntakeContext(file, io)), files, nowIso());
  if (state) await io.savePlan(file, [], state);
  return !!state;
}

export interface CheckOutcome {
  checked: number;
  change: number;
  keep: number;
  invalid: number;
  /** Whether the schema stage ran (it needs the brew schema). */
  schema: boolean;
}

/**
 * Check the replies that came back and haven't been checked (or one call's,
 * or all again), write their results and the report, record them in the
 * state.
 */
export async function checkIntakeReplies(
  file: string,
  opts: {
    call?: string;
    again?: boolean;
    ctx?: IntakeContext;
    io?: IntakeIo;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<CheckOutcome> {
  const io = opts.io ?? apiIntakeIo;
  const files = await io.files(file);
  const replied = new Set(files.replied);
  const todo = files.calls.filter(
    (c) =>
      // A fix call's reply is the manager's own, checked when it was made.
      c.kind !== FIX_KIND &&
      !isBuildKind(c.kind) &&
      replied.has(c.id) &&
      (opts.call
        ? c.id === opts.call
        : opts.again || !files.state.calls[c.id]?.repliedAt || !files.results[c.id]),
  );
  const out: CheckOutcome = { checked: 0, change: 0, keep: 0, invalid: 0, schema: false };
  if (!todo.length) return out;
  const ctx = opts.ctx ?? (await readIntakeContext(file, io));
  const validate = (await io.validator?.().catch(() => null)) ?? null;
  out.schema = !!validate;
  const replies = await io.replies(file, todo.map((c) => c.id));
  // The export with what's accepted so far, once for every call.
  const before = overlayExport(ctx.brew, files.overlay, ctx.families, ctx.exporter).reading;
  let state = files.state;
  // Without those of the calls checked now, which count from their own turn on.
  const results = { ...files.results };
  for (const c of todo) delete results[c.id];
  const checks: { call: IntakeCallMeta; result: IntakeResultFile }[] = [];
  for (const [i, call] of todo.entries()) {
    opts.onProgress?.(i, todo.length);
    await tick();
    const text = replies[call.id];
    if (text == null) continue;
    const now = nowIso();
    const { result, outcomes } = checkStep(ctx, call, text, {
      now,
      base: files.overlay,
      before,
      standing: standingAnswers({ state, results }),
      ...(validate ? { validate } : {}),
    });
    checks.push({ call, result });
    state = markReplied(state, call.id, outcomes, now);
    results[call.id] = result;
    out.checked++;
    for (const r of result.records) out[r.verdict]++;
  }
  opts.onProgress?.(todo.length, todo.length);
  await io.saveCheck(
    file,
    checks.map((c) => c.result),
    state,
    reportText(file, checks, nowIso()),
  );
  return out;
}

/**
 * Ask again for what came back: the records whose first answer failed the
 * checks, with what failed (engine/intake/state.ts keeps it; a second failure
 * is the creator's to redo or reject), and those the second read or the
 * creator sent back with a note. Nothing else is planned, so requests under
 * way keep their ids and their answers. `wants`: leave a record for later.
 * Returns the calls written: 0 when there's nothing to ask.
 */
export async function askFailedAgain(
  file: string,
  opts: { ctx?: IntakeContext; io?: IntakeIo; wants?: (id: string) => boolean } = {},
): Promise<number> {
  const { wants, ...rest } = opts;
  const state = await (opts.io ?? apiIntakeIo).state(file);
  const only = Object.entries(state.records)
    .filter(([id, r]) => ((r.status === 'invalid' && r.problems) || (r.redo !== undefined && r.status !== 'sent')) && (!wants || wants(id)))
    .map(([id]) => id);
  return only.length ? (await planIntakeRun(file, { ...rest, only: new Set(only) })).calls : 0;
}

/** Have these translated again from scratch, on the next plan; how many had an answer. */
export async function startOver(file: string, ids: ReadonlySet<string>, opts: { io?: IntakeIo } = {}): Promise<number> {
  const io = opts.io ?? apiIntakeIo;
  const state = await io.state(file);
  const next = requestFresh(state, ids, nowIso());
  const again = Object.keys(next.records).filter((id) => next.records[id] !== state.records[id]).length;
  if (again) await io.savePlan(file, [], next);
  return again;
}

export interface SecondReadSteps {
  /** A fresh session's whole answer to a prompt. */
  ask: (prompt: string) => Promise<string>;
  /** Stop was pressed: start no more. */
  stopped?: () => boolean;
  /** Requests at once. */
  atOnce?: number;
  onProgress?: (done: number, total: number) => void;
  /** Runs a read-and-save of the run's state on its own, when something else may save too. */
  alone?: <T>(fn: () => Promise<T>) => Promise<T>;
}

export interface SecondReadOutcome {
  read: number;
  /** Called wrong for the first time: noted to be asked again. */
  again: number;
  /** Still wrong after that: waits for the creator. */
  wrong: number;
  /** Why a request couldn't be read or answered; its records stay unread and are read next time. */
  errors: string[];
}

/**
 * The second read (engine/intake/second-read.ts): a fresh session compares each
 * new answer's finished document with its text. One called wrong is noted to be
 * asked again, once; the next plan asks. A record is read once per answer.
 * `accepted`: also read these, accepted without a second read. `wants`: leave a record for later.
 */
export async function secondReadRun(
  file: string,
  steps: SecondReadSteps,
  opts: { ctx?: IntakeContext; io?: IntakeIo; accepted?: ReadonlySet<string>; wants?: (id: string) => boolean } = {},
): Promise<SecondReadOutcome> {
  const io = opts.io ?? apiIntakeIo;
  const out: SecondReadOutcome = { read: 0, again: 0, wrong: 0, errors: [] };
  const files = await io.files(file);
  const wants = opts.wants ?? (() => true);
  if (!unreadItems(files, opts.accepted).some((i) => wants(i.id))) return out;
  const records = unreadDocuments(opts.ctx ?? (await readIntakeContext(file, io)), files, opts.accepted).filter((r) => wants(r.id));
  const batches = secondReadBatches(records);
  let done = 0;
  // Each batch's verdicts are saved one after another: a save rewrites the state.
  let saving: Promise<unknown> = Promise.resolve();
  const one = async (batch: SecondReadRecord[]) => {
    const reads = readSecondReply(batch, await steps.ask(secondReadPrompt(batch)), nowIso());
    const alone = steps.alone ?? ((fn) => fn());
    const saved = saving.then(async () => {
      const { before, state } = await alone(async () => {
        const before = await io.state(file);
        const state = markSecondRead(before, reads, secondReadNote);
        await io.saveCheck(file, [], state);
        return { before, state };
      });
      out.read += reads.size;
      for (const [id, r] of reads) {
        if (r.verdict !== 'wrong') continue;
        if (state.records[id]?.redo !== undefined && before.records[id]?.redo === undefined) out.again++;
        else out.wrong++;
      }
      done += batch.length;
      steps.onProgress?.(done, records.length);
    });
    saving = saved.catch(() => undefined);
    await saved;
  };
  steps.onProgress?.(0, records.length);
  const queue = [...batches];
  await Promise.all(
    Array.from({ length: Math.max(1, steps.atOnce ?? 1) }, async () => {
      while (queue.length && !steps.stopped?.() && !out.errors.length)
        try {
          await one(queue.shift()!);
        } catch (e) {
          out.errors.push(e instanceof Error ? e.message : String(e));
        }
    }),
  );
  return out;
}

/** One of the file's entries against the run. */
export interface FileEntry {
  id: string;
  name: string;
  /** families.ts `IntakeKind`. */
  kind: string;
  /**
   * `new`: never asked about, or without any answer since. `changed`: its text is another than the one answered,
   * or its last request was left out with an earlier answer in use. Either way a plan would ask.
   */
  is: 'new' | 'changed' | 'same';
}

/**
 * Every entry of the file that becomes something in Foundry, and what's new or changed since the run.
 * New and changed are what a plan would ask about: a record that only goes along (engine/intake/state.ts
 * `planRun`) stays the same when nothing would, and isn't listed when nobody ever did.
 */
export function fileEntries(ctx: IntakeContext, saved: IntakeState): FileEntry[] {
  const state = withParts(ctx, saved);
  const gated = gatedRecords(ctx, gateForPlan(ctx, state));
  const asked = new Set(planRun(state, gated).send.map((g) => recordKeyId(g.key)));
  return gated.flatMap((g): FileEntry[] => {
    const id = recordKeyId(g.key);
    const was = state.records[id];
    if (g.along && !was && !asked.has(id)) return [];
    const kind = ctx.family.get(g.family!)?.kind ?? 'item';
    const is = !was || (!was.hash && !was.applied) ? 'new' : asked.has(id) && textMoved(was, g) ? 'changed' : 'same';
    return [{ id, name: g.key.name, kind, is }];
  });
}

/**
 * Accept every proposal nobody has to look at (engine/intake/second-read.ts `entryState`), and take what the
 * run no longer stands by out of the overlay. Returns how many entries changed.
 * `onlyRead`: leave the ones a second read hasn't seen.
 */
export async function acceptReady(file: string, opts: { onlyRead?: boolean; io?: IntakeIo } = {}): Promise<number> {
  const io = opts.io ?? apiIntakeIo;
  const files = await io.files(file);
  const staged: Staged = {};
  for (const i of buildReview(files).items.values()) {
    const rec = files.state.records[i.id];
    if (i.status !== 'proposed' || entryState(i, rec).stand !== 'ready' || (opts.onlyRead && !rec?.second && !i.key.fix)) continue;
    staged[i.id] = { decision: 'accept' };
  }
  if (Object.keys(staged).length) return (await applyIntakeStaged(file, staged, io)).accepted;
  const overlay = currentOverlay(files.overlay, files.state);
  const gone = Object.keys(files.overlay.records).length - Object.keys(overlay.records).length;
  if (gone) await io.apply(file, overlay, files.state);
  return gone;
}

/**
 * Apply the staged decisions to the overlay and state as they are on disk
 * now (an agent may have checked more replies since the page loaded), after
 * a backup. Returns what was applied; nothing is written when nothing fits.
 */
export async function applyIntakeStaged(
  file: string,
  staged: Staged,
  io: IntakeIo = apiIntakeIo,
): Promise<Omit<Applied, 'state' | 'overlay'> & { backup: string | null }> {
  const files = await io.files(file);
  const review = buildReview(files);
  const res = applyStaged(files.state, files.overlay, review.items, staged, nowIso());
  const { state, overlay, ...counts } = res;
  if (!counts.accepted && !counts.rejected && !counts.redo) return { ...counts, backup: null };
  const { backup } = await io.apply(file, overlay, state);
  return { ...counts, backup };
}

export interface ToFilePreview {
  plan: FileWritePlan;
  /** The brew's text the plan was made from: the write is refused if the file isn't this any more. */
  expected: string;
  /** Whether the schema check ran (it needs the brew schema). */
  schema: boolean;
}

/**
 * "Apply to file", first step: what writing the accepted native fields into
 * the brew would change (engine/intake/apply-file.ts), schema-checked.
 * Nothing is written.
 */
export async function previewApplyToFile(
  file: string,
  opts: { ids?: string[]; io?: IntakeIo } = {},
): Promise<ToFilePreview> {
  const io = opts.io ?? apiIntakeIo;
  if (!io.readText) throw new Error("This copy of the app can't write into the file.");
  const [files, expected] = await Promise.all([io.files(file), io.readText(file)]);
  const validate = (await io.validator?.().catch(() => null)) ?? null;
  const plan = planFileWrite(expected, files.overlay, files.state, {
    at: nowIso(),
    ...(validate ? { validate } : {}),
    ...(opts.ids ? { ids: opts.ids } : {}),
  });
  return { plan, expected, schema: !!validate };
}

/**
 * "Apply to file", second step: write what the preview showed (after a
 * backup of the file, overlay and state), or, when the file already has
 * every edit, only mark them written in the overlay.
 */
export async function applyToFile(
  file: string,
  preview: ToFilePreview,
  io: IntakeIo = apiIntakeIo,
): Promise<{ written: number; marked: number; backup: string | null; path: string | null }> {
  const { plan, expected } = preview;
  if (plan.changed) {
    if (!io.writeToFile) throw new Error("This copy of the app can't write into the file.");
    const out = await io.writeToFile(file, { expected, text: plan.text, overlay: plan.overlay, state: plan.state });
    return { written: plan.records.length, marked: plan.marked, ...out };
  }
  if (plan.marked) {
    const { backup } = await io.apply(file, plan.overlay, plan.state);
    return { written: 0, marked: plan.marked, backup, path: null };
  }
  return { written: 0, marked: 0, backup: null, path: null };
}

/** The brew against the run: records, what the gate picks, what's still open or out of date. */
export async function intakeStatus(
  file: string,
  opts: { ctx?: IntakeContext; io?: IntakeIo } = {},
): Promise<{ records: number; gaps: IntakeGaps; ctx: IntakeContext }> {
  const io = opts.io ?? apiIntakeIo;
  const [state, ctx] = await Promise.all([io.state(file), opts.ctx ?? readIntakeContext(file, io)]);
  return { ...brewStatus(ctx, state), ctx };
}
