/**
 * lib/intake-run.ts — the Prepare for Foundry page's working steps on one
 * homebrew file (docs/intake/PIPELINE.md, RUNBOOK.md): read the brew the
 * way an export does, plan a run (write the call files), check the replies
 * that came back, apply the staged decisions, and count what Export to
 * Foundry should warn about.
 *
 * The logic is the engine's (engine/intake/steps.ts, review.ts); this file
 * only fetches and saves through lib/api, so it runs the same in the
 * desktop webview and the web app, like lib/foundry-export.ts. Checking
 * replies exports the brew once per call (the dry run), so it yields to the
 * page between calls and reports progress.
 */
import {
  getIntakeFiles,
  getIntakeReplies,
  getIntakeRun,
  getPreviewData,
  getPreviewSiteFiles,
  getSchemaMap,
  readHomebrewFile,
  saveIntakeCheck,
  saveIntakePlan,
  applyIntakeDecisions,
} from '#lib/api/index.ts';
import { createSchemaValidator } from '#lib/engine/audit/schema-validate.ts';
import {
  applyStaged,
  brewStatus,
  buildReview,
  checkStep,
  markReplied,
  overlayExport,
  planStep,
  prepareIntake,
  reportText,
  type Applied,
  type ExportLike,
  type IntakeCallMeta,
  type IntakeContext,
  type IntakeFiles,
  type IntakeGaps,
  type IntakeResultFile,
  type IntakeState,
  type Staged,
} from '#lib/engine/intake/index.ts';
import { resolveFile } from '#lib/engine/json-renderer/api/index.ts';
import { siteDataPaths } from '#lib/engine/json-renderer/api/site.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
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
  saveCheck: (file: string, results: IntakeResultFile[], state: IntakeState, report: string) => Promise<void>;
  apply: (file: string, overlay: Applied['overlay'], state: IntakeState) => Promise<{ backup: string }>;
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
};

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const nowIso = () => new Date().toISOString();

/** The brew read for the intake, as scripts/intake.ts reads it: resolved copies, the exporter, the newest reference data. */
export async function readIntakeContext(file: string, io: IntakeIo = apiIntakeIo): Promise<IntakeContext> {
  const brew = await io.read(file);
  const siteFiles = (await io.siteFiles?.(brew).catch(() => [])) ?? [];
  const exporter = (b: Obj) =>
    exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {} }, { siteFiles, folders: false }) as unknown as ExportLike;
  const lib = resolveFile(brew, { siteFiles });
  return prepareIntake(brew, {
    resolved: (prop) => lib.records(prop) as Obj[],
    exporter,
    refs: intakeReference(),
  });
}

export interface PlanOutcome {
  calls: number;
  written: number;
  reused: number;
  gated: number;
}

/** Plan a run: gate the records, write each call's prompt, mark them sent. `all`: check every record ("check everything"). */
export async function planIntakeRun(
  file: string,
  opts: { all?: boolean; ctx?: IntakeContext; io?: IntakeIo } = {},
): Promise<PlanOutcome> {
  const io = opts.io ?? apiIntakeIo;
  const files = await io.files(file);
  const ctx = opts.ctx ?? (await readIntakeContext(file, io));
  const step = planStep(ctx, files.state, {
    now: nowIso(),
    existing: new Map(files.calls.map((c) => [c.id, c.createdAt])),
    all: opts.all,
  });
  await io.savePlan(file, step.calls, step.state);
  return { calls: step.calls.length, written: step.written, reused: step.reused, gated: step.gated };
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
      ...(validate ? { validate } : {}),
    });
    checks.push({ call, result });
    state = markReplied(state, call.id, outcomes, now);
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

/** The brew against the run: records, what the gate picks, what's still open or out of date. */
export async function intakeStatus(
  file: string,
  opts: { ctx?: IntakeContext; io?: IntakeIo } = {},
): Promise<{ records: number; gaps: IntakeGaps; ctx: IntakeContext }> {
  const io = opts.io ?? apiIntakeIo;
  const [state, ctx] = await Promise.all([io.state(file), opts.ctx ?? readIntakeContext(file, io)]);
  return { ...brewStatus(ctx, state), ctx };
}
