/**
 * lib/intake-agent.ts — the app's side of the intake's agent route: a coding
 * agent (Claude Code with the `homebrew-intake` skill) runs Prepare for
 * Foundry's steps on the running app, without the creator clicking
 * (2026-12-15).
 *
 * HOW
 *   The engine runs here, in the app's window, so the Rust preview server
 *   only relays (`crates/hm-core/src/intake_agent.rs`): the agent POSTs
 *   `/_hm-intake/<op>` with the key from `content/intake/agent.json`; the
 *   server sends `intake-agent-request` to the window that last said it is
 *   ready; `startIntakeAgent` runs the step (`runIntakeAgentOp`, through
 *   lib/intake-run.ts as the page does, so both write the same files) and
 *   answers with `intake_agent_reply`. The same in the desktop app (Tauri
 *   events) and the web build (server-sent events), while a window is open.
 *
 * OPS (args always carry `file`, the homebrew file name as Files lists it,
 * except `files`)
 *   files          the homebrew files the app lists
 *   status         counts, calls waiting (prompt and reply paths), replies
 *                  not checked, failed records with reasons, proposals to
 *                  review by family, accepted fields not yet in the file
 *   plan           { all?, callTokens? }: write the calls (and the deterministic
 *                  fixes); callTokens: tokens of records per call, kept as
 *                  the book's size
 *   check          { call?, again? }: check new replies; status after. On a
 *                  file with a build in progress: the build's replies, the
 *                  stage's next steps, and (in the Foundry stage) the intake's
 *                  replies too
 *   build          { markdown, source, callTokens? }: start a Build New
 *                  Source run (no `file`: it is `source.file`); the status
 *                  after, with its `stage` and the requests to answer
 *   accept         { records? | family? | all? }: accept proposals; a family
 *                  or all leaves out those that remove the creator's own
 *                  Foundry data (they need `records`)
 *   reject, redo   { records, note? }
 *   undo           the last accept/reject/redo
 *   apply-to-file  { dryRun?, records? }: accepted 5etools fields into the
 *                  file, after a backup; dryRun returns the changes only
 */
import { listHomebrewFiles, undoIntakeApply } from '#lib/api/index.ts';
import { backendCall, listenEvent } from '#lib/api/transport.ts';
import { agentStatus, buildReview, stagedFor } from '#lib/engine/intake/index.ts';
import { advanceBuild, apiBuildIo, buildHeadings, checkBuildReplies, startBuild, type BuildIo } from '#lib/build-run.ts';
import type { BuildSource } from '#lib/engine/build/index.ts';
import {
  apiIntakeIo,
  applyIntakeStaged,
  applyToFile,
  checkIntakeReplies,
  planIntakeRun,
  previewApplyToFile,
} from '#lib/intake-run.ts';
import { errorText } from '#lib/util.ts';

type Args = Record<string, unknown>;

/** The window event an agent step fires after it changed a file's intake (`detail.file`). */
export const INTAKE_CHANGED = 'hbm-intake-changed';

const fileOf = (args: Args): string => {
  const file = typeof args.file === 'string' ? args.file.trim() : '';
  if (!file) throw new Error('Say which homebrew file: { "file": "<name>.json" } (op "files" lists them).');
  return file;
};

/** `build`'s file: the source's own; a `file` arg must say the same. */
const buildFileOf = (args: Args): string => {
  const source = args.source as { file?: unknown } | undefined;
  const file = typeof source?.file === 'string' ? source.file.trim() : '';
  if (!file) throw new Error('Say the new source: { "source": { "file": "<Author; Title>.json", "json", "abbreviation", "full", "author", "rules" } }.');
  if (args.file !== undefined && args.file !== file) throw new Error(`"file" (${String(args.file)}) must be the source's own file name, source.file (${file}), or be left out.`);
  return file;
};

/** One agent step, through `io` (lib/api by default). */
export async function runIntakeAgentOp(op: string, args: Args = {}, io: BuildIo = apiBuildIo): Promise<unknown> {
  if (op === 'files') {
    const { homebrew } = await listHomebrewFiles();
    return { folder: homebrew.path, files: homebrew.files.map((f) => ({ file: f.file, name: f.name, error: f.error })) };
  }
  const file = op === 'build' ? buildFileOf(args) : fileOf(args);
  const status = async () => {
    const files = await io.files(file);
    // The outline is read only for build requests that still wait: a PDF's text can be large.
    const waiting = Object.values(files.state.build?.calls ?? {}).some((c) => c.status === 'sent' && !files.replied.includes(c.id));
    return agentStatus(file, files, waiting ? await buildHeadings(file, io) : {});
  };
  switch (op) {
    case 'build': {
      const markdown = typeof args.markdown === 'string' ? args.markdown : '';
      if (!markdown.trim()) throw new Error('Give the text to build from: { "markdown": "…", "source": {…} }.');
      const callTokens = Number(args.callTokens ?? 0);
      const started = await startBuild(
        { markdown, source: args.source as BuildSource, ...(callTokens > 0 ? { callTokens } : {}) },
        io,
      );
      return { ...started, ...(await status()) };
    }
    case 'status':
      return status();
    case 'plan': {
      const callTokens = Number(args.callTokens ?? 0);
      const outcome = await planIntakeRun(file, { all: args.all === true, io, ...(callTokens > 0 ? { callTokens } : {}) });
      return { outcome, ...(await status()) };
    }
    case 'check': {
      const intakeOpts = { io, ...(typeof args.call === 'string' ? { call: args.call } : {}), again: args.again === true };
      if (!(await io.state(file)).build) return { outcome: await checkIntakeReplies(file, intakeOpts), ...(await status()) };
      // A build: its own replies first, then the stage's next steps; in the
      // Foundry stage the intake's replies are checked and the run moves on again.
      const checked = await checkBuildReplies(file, io);
      let run = await advanceBuild(file, io);
      const did = [...run.did];
      let intake;
      if (run.stage === 'foundry') {
        intake = await checkIntakeReplies(file, intakeOpts);
        run = await advanceBuild(file, io);
        did.push(...run.did);
      }
      return { outcome: { ...checked, stage: run.stage, did, ...(intake ? { intake } : {}) }, ...(await status()) };
    }
    case 'accept':
    case 'reject':
    case 'redo': {
      const files = await io.files(file);
      const staged = stagedFor(buildReview(files), op, args);
      if (!Object.keys(staged).length) throw new Error('Nothing matches: give "records" (ids from status), "family", or "all": true.');
      const outcome = await applyIntakeStaged(file, staged, io);
      return { outcome, ...(await status()) };
    }
    case 'undo':
      return { ...(await undoIntakeApply(file)), ...(await status()) };
    case 'apply-to-file': {
      const ids = Array.isArray(args.records) ? args.records.map(String) : undefined;
      const preview = await previewApplyToFile(file, { io, ...(ids ? { ids } : {}) });
      const { plan } = preview;
      const changes = {
        records: plan.records.map((r) => ({ name: r.key.name, prop: r.key.prop, edits: r.edits })),
        skipped: plan.skipped,
        already: plan.already,
        schemaChecked: preview.schema,
        reformatted: plan.reformatted,
      };
      if (args.dryRun === true) return { dryRun: true, ...changes, diff: plan.diff };
      return { ...changes, ...(await applyToFile(file, preview, io)) };
    }
    default:
      throw new Error(`Unknown op "${op}". Ops: files, status, plan, check, build, accept, reject, redo, undo, apply-to-file.`);
  }
}

interface AgentRequest {
  id: string;
  client: string;
  op: string;
  args: unknown;
}

/**
 * Listen for the agent's requests in this window and tell the app it's
 * here (every 30 s, so a closed window stops getting them). Returns a stop
 * function. Once per window (the root layout).
 */
export function startIntakeAgent(): () => void {
  const client = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  let stopped = false;
  let unlisten: (() => void) | null = null;
  const ready = () => backendCall('intake_agent_ready', { client }).catch(() => undefined);
  void listenEvent<AgentRequest>('intake-agent-request', (req) => {
    if (stopped || req.client !== client) return;
    void (async () => {
      try {
        const args = (req.args ?? {}) as Args;
        const value = await runIntakeAgentOp(req.op, args);
        await backendCall('intake_agent_reply', { id: req.id, ok: true, value: value ?? null });
        // An open Prepare for Foundry page reads its files again.
        const changed = typeof args.file === 'string' ? args.file : (args.source as { file?: unknown } | undefined)?.file;
        if (typeof changed === 'string' && typeof window !== 'undefined')
          window.dispatchEvent(new CustomEvent(INTAKE_CHANGED, { detail: { file: changed } }));
      } catch (e) {
        await backendCall('intake_agent_reply', { id: req.id, ok: false, error: errorText(e) }).catch(() => undefined);
      }
    })();
  }).then((u) => {
    if (stopped) u();
    else unlisten = u;
  });
  void ready();
  const timer = setInterval(ready, 30_000);
  return () => {
    stopped = true;
    clearInterval(timer);
    unlisten?.();
  };
}

