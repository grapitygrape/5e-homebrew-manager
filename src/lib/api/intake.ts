/**
 * lib/api/intake.ts — the LLM intake pass's files for a brew
 * (services/intake-service.ts): the accepted overlay the Foundry export
 * applies, the run state, the calls, keeping a pasted reply, and what the
 * Send to Foundry page reads and writes (the run's files, a plan's
 * calls, checked replies, Apply and its undo, deterministic fixes, and
 * "apply to file", which writes accepted native fields into the brew).
 *
 * Desktop runs the service in the webview through lib/fs; the web app goes
 * through /api/homebrew/files/[file]/intake.
 */
import { backendCall, getJson, postJson, putJson, rpc } from './transport';
import {
  intakeOverlayFor,
  keepPastedReply,
  keepPrepared,
  listBuildRuns,
  listCalls,
  loadIntakeFiles,
  loadIntakeSettings,
  loadIntakeState,
  loadSendLog,
  readBuildResults,
  readBuildSource,
  readCallPrompt,
  readReplies,
  getEntryUndo as readUndo,
  getLostDocs as readLost,
  changeSavedEdits as writeEdits,
  getSavedEdits as readEdits,
  getSentCopies as readCopies,
  recordSent as writeSent,
  saveEntryUndo as writeUndo,
  saveSentCopies as writeCopies,
  saveDecision,
  undoLastDecision,
  retireCalls,
  setAsideReplies,
  saveIntakeSettings,
  saveCopyOfficial as writeCopyOfficial,
  saveTicked as writeTicked,
  setAsideIntakeFolder,
  setIntakeCallTokens,
  writeBuildSource,
  writeChangeBackup,
  writeIntakeCheck,
  writeIntakeFixes,
  writeIntakePlan,
  writeIntakeToFile,
  writeResult,
  type FileUndone,
  type IntakeCallFile,
} from '#lib/services/intake-service.ts';
import { workingBrewPath } from '#lib/services/homebrew-deploy.ts';
import type { AgentAnswer, AgentAsk, AgentChoice, AgentSettingOption } from '#lib/agent-answer.ts';
import type {
  IntakeFiles,
  IntakeOverlay,
  IntakeResultFile,
  IntakeState,
  MovedRecord,
} from '#lib/engine/intake/index.ts';
import type { SendLog, SentUpdate, WorldRef } from '#lib/engine/foundry/send-log.ts';
import type { EditsUndo, SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import type { CopiesUpdate, PackCopies } from '#lib/engine/foundry/sent-copies.ts';
import type { EntryUndo, UndoUpdate, WorldLosses } from '#lib/engine/foundry/entry-undo.ts';
import type { HeldUpdate } from '#lib/engine/foundry/held-docs.ts';
import type { BuildListing, BuildResult, BuildSourceStored } from '#lib/engine/build/index.ts';

export type { IntakeCallFile, IntakeFiles, IntakeOverlay, IntakeResultFile, IntakeState };

const intakeUrl = (file: string) =>
  `/api/homebrew/files/${encodeURIComponent(file)}/intake`;

/** The accepted results a Foundry export applies, or null when there are none. Throws when they can't be read. */
export const getIntakeOverlay = (file: string): Promise<IntakeOverlay | null> =>
  rpc(
    () => intakeOverlayFor(file),
    async () => (await getJson<{ overlay: IntakeOverlay | null }>(intakeUrl(file))).overlay,
  );

/**
 * What Send to Foundry has ticked for a brew, and what it sent to which world.
 * `world`: ask with it before reading a world's copies or undo files, as what's
 * kept under its address may first have to be merged into its own id's.
 */
export const getSendLog = (file: string, world?: WorldRef): Promise<SendLog> =>
  rpc(
    () => loadSendLog(file, world),
    async () =>
      (
        await (world?.was === undefined
          ? getJson<{ log: SendLog }>(`${intakeUrl(file)}?sends=1`)
          : postJson<{ log: SendLog }>(intakeUrl(file), { op: 'world-log', world: { key: world.key, was: world.was } }))
      ).log,
  );

/** Keep the entries ticked on Send to Foundry. */
export const saveTicked = (file: string, ticked: Pick<SendLog, 'all' | 'ticked'>): Promise<void> =>
  rpc(
    () => writeTicked(file, ticked),
    async () => {
      await postJson(intakeUrl(file), { op: 'send-ticked', all: ticked.all, ticked: ticked.ticked });
    },
  );

/** Keep whether official features its classes list are copied. */
export const saveCopyOfficial = (file: string, on: boolean): Promise<void> =>
  rpc(
    () => writeCopyOfficial(file, on),
    async () => {
      await postJson(intakeUrl(file), { op: 'copy-official', on });
    },
  );

/** Note what a send put in a world. */
export const recordSent = (file: string, update: SentUpdate): Promise<void> =>
  rpc(
    () => writeSent(file, update),
    async () => {
      await postJson(intakeUrl(file), { op: 'send-log', update });
    },
  );

/** One compendium's documents as they last went to a world, by id. */
export const getSentCopies = (file: string, world: string, pack: string): Promise<PackCopies> =>
  rpc(
    () => readCopies(file, world, pack),
    async () =>
      (await getJson<{ copies: PackCopies }>(`${intakeUrl(file)}?copies=${encodeURIComponent(world)}&pack=${encodeURIComponent(pack)}`)).copies,
  );

/** Keep what a send put in a compendium. */
export const saveSentCopies = (file: string, update: CopiesUpdate): Promise<void> =>
  rpc(
    () => writeCopies(file, update),
    async () => {
      await postJson(intakeUrl(file), { op: 'copies', update });
    },
  );

/** What an entry's last update in a world can be undone with, or null. Throws when that can't be read. */
export const getEntryUndo = (file: string, world: string, row: string): Promise<EntryUndo | null> =>
  rpc(
    () => readUndo(file, world, row),
    async () =>
      (await getJson<{ undo: EntryUndo | null }>(`${intakeUrl(file)}?undo=${encodeURIComponent(world)}&row=${encodeURIComponent(row)}`)).undo,
  );

/** The documents the last update of each entry in a world may have lost, and which of the undo files couldn't be read. */
export const getLostDocs = (file: string, world: string): Promise<WorldLosses> =>
  rpc(
    () => readLost(file, world),
    () => getJson<WorldLosses>(`${intakeUrl(file)}?lost=${encodeURIComponent(world)}`),
  );

/** Keep it, or add to it. */
export const saveEntryUndo = (file: string, update: UndoUpdate | HeldUpdate): Promise<void> =>
  rpc(
    () => writeUndo(file, update),
    async () => {
      await postJson(intakeUrl(file), { op: 'entry-undo', update });
    },
  );

/** The values taken from Foundry that every build of the book has. Throws when they can't be read. */
export const getSavedEdits = (file: string): Promise<SavedEdit[]> =>
  rpc(
    () => readEdits(file),
    async () => (await getJson<{ edits: SavedEdit[] }>(`${intakeUrl(file)}?edits=1`)).edits,
  );

/** Save some, take some out by id, or take back what an update did (`undo`). One of the same values as an earlier one takes its place. Gives those there were just before. */
export const changeSavedEdits = (file: string, change: { add?: SavedEdit[]; remove?: string[]; undo?: EditsUndo }): Promise<SavedEdit[]> =>
  rpc(
    () => writeEdits(file, change),
    async () => (await postJson<{ before: SavedEdit[] }>(intakeUrl(file), { op: 'edits', ...change })).before,
  );

/** The run state and the calls written for a brew. */
export const getIntakeRun = (
  file: string,
): Promise<{ state: IntakeState; calls: IntakeCallFile[] }> =>
  rpc(
    async () => ({ state: (await loadIntakeState(file)).state, calls: await listCalls(file) }),
    () => getJson<{ state: IntakeState; calls: IntakeCallFile[] }>(`${intakeUrl(file)}?run=1`),
  );

/**
 * Keep a reply pasted for one call (the copy-paste transport). The text is
 * checked for a readable JSON reply first (a build request's: any JSON
 * object); the checks proper run with the others.
 */
export const savePastedIntakeReply = (
  file: string,
  call: string,
  text: string,
): Promise<{ path: string }> =>
  rpc(
    () => keepPastedReply(file, call, text),
    () => putJson<{ path: string }>(intakeUrl(file), { call, text }),
  );

/** Everything the Send to Foundry page reads for a brew. */
export const getIntakeFiles = (file: string): Promise<IntakeFiles> =>
  rpc(
    () => loadIntakeFiles(file),
    () => getJson<IntakeFiles>(`${intakeUrl(file)}?files=1`),
  );

/** These calls' replies as they came back (null where there is none). */
export const getIntakeReplies = (
  file: string,
  calls: string[],
): Promise<Record<string, string | null>> =>
  rpc(
    () => readReplies(file, calls),
    async () =>
      (
        await postJson<{ replies: Record<string, string | null> }>(intakeUrl(file), {
          op: 'replies',
          calls,
        })
      ).replies,
  );

/** A call's prompt file (`calls/<id>.md`), or null. */
export const getIntakeCallPrompt = (file: string, call: string): Promise<string | null> =>
  rpc(
    () => readCallPrompt(file, call),
    async () =>
      (await getJson<{ text: string | null }>(`${intakeUrl(file)}?prompt=${encodeURIComponent(call)}`))
        .text,
  );

/** A plan: each call's prompt and meta files, and the state with them marked sent. */
export const saveIntakePlan = (
  file: string,
  calls: { meta: IntakeCallFile; prompt: string }[],
  state: IntakeState,
): Promise<void> =>
  rpc(
    () => writeIntakePlan(file, calls, state),
    async () => {
      await postJson(intakeUrl(file), { op: 'plan', calls, state });
    },
  );

/** Checked replies, the state with them recorded, and the report. */
export const saveIntakeCheck = (
  file: string,
  results: IntakeResultFile[],
  state: IntakeState,
  report?: string,
): Promise<void> =>
  rpc(
    () => writeIntakeCheck(file, results, state, report),
    async () => {
      await postJson(intakeUrl(file), { op: 'check', results, state, report });
    },
  );

/** Apply: the overlay and state after the staged decisions, the old ones backed up first. */
export const applyIntakeDecisions = (
  file: string,
  overlay: IntakeOverlay,
  state: IntakeState,
): Promise<{ backup: string }> =>
  rpc(
    () => saveDecision(file, overlay, state),
    () => postJson<{ backup: string }>(intakeUrl(file), { op: 'apply', overlay, state }),
  );

/** The app changed an entry's text itself, so what was prepared for it still goes with it. */
export const keepIntakePrepared = (file: string, moved: MovedRecord): Promise<void> =>
  rpc(
    () => keepPrepared(file, moved),
    async () => void (await postJson(intakeUrl(file), { op: 'moved-text', moved })),
  );

/** Undo the last Apply: the overlay and state from its backup; after a write into the file, the file too if unchanged since. */
export const undoIntakeApply = (file: string): Promise<{ restored: string | null; file?: FileUndone }> =>
  rpc(
    () => undoLastDecision(file),
    () => postJson<{ restored: string | null; file?: FileUndone }>(intakeUrl(file), { op: 'undo' }),
  );

/** Deterministic fixes (engine/intake/fixes.ts): their call, reply and result, and the state. */
export const saveIntakeFixes = (
  file: string,
  fix: { meta: IntakeCallFile; callText: string; reply: string; result: IntakeResultFile },
  state: IntakeState,
): Promise<void> =>
  rpc(
    () => writeIntakeFixes(file, fix, state),
    async () => {
      await postJson(intakeUrl(file), { op: 'fixes', fix, state });
    },
  );

/**
 * "Apply to file": the brew's new text (accepted native fields written in)
 * with the overlay and state marking them written; refused when the file
 * isn't `expected` any more. Backs up the file, overlay and state first.
 */
export const writeIntakeIntoFile = (
  file: string,
  write: { expected: string; text: string; overlay: IntakeOverlay; state: IntakeState },
): Promise<{ backup: string; path: string }> =>
  rpc(
    () => writeIntakeToFile(file, workingBrewPath(file), write),
    () => postJson<{ backup: string; path: string }>(intakeUrl(file), { op: 'to-file', ...write }),
  );

/**
 * The call size: this book's (kept in its state; null: use the app's)
 * and/or the app's for every book (null: the default).
 */
export const saveIntakeCallSize = (
  file: string,
  size: { book?: number | null; app?: number | null },
): Promise<void> =>
  rpc(
    async () => {
      if (size.app !== undefined) await saveIntakeSettings({ callTokens: size.app });
      if (size.book !== undefined) await setIntakeCallTokens(file, size.book);
    },
    async () => {
      await postJson(intakeUrl(file), { op: 'call-size', ...size });
    },
  );

/** Move calls a re-plan left behind to `calls/superseded/`. */
export const retireIntakeCalls = (file: string, ids: string[]): Promise<void> =>
  rpc(
    () => retireCalls(file, ids),
    async () => {
      await postJson(intakeUrl(file), { op: 'retire', ids });
    },
  );

/** Move the answers of calls asked again under the same id to `superseded/`. */
export const setAsideIntakeReplies = (file: string, ids: string[]): Promise<void> =>
  rpc(
    () => setAsideReplies(file, ids),
    async () => {
      await postJson(intakeUrl(file), { op: 'set-aside', ids });
    },
  );

/** "Build New Source": keep the input, the PDF's facts and the converter's records (`source/`). */
export const saveBuildSource = (file: string, source: BuildSourceStored): Promise<void> =>
  rpc(
    () => writeBuildSource(file, source),
    async () => {
      await postJson(intakeUrl(file), { op: 'build-source', source });
    },
  );

/** The brew's text as it is, kept before a change is merged in; returns where it went. */
export const saveChangeBackup = (file: string, text: string): Promise<string> =>
  rpc(
    () => writeChangeBackup(file, text),
    async () => (await postJson<{ path: string }>(intakeUrl(file), { op: 'change-backup', text })).path,
  );

/** The Build New Source runs, unfinished first, to reopen from the empty page. */
export const listBuilds = (): Promise<BuildListing[]> =>
  rpc(
    () => listBuildRuns(),
    async () => (await getJson<{ builds: BuildListing[] }>('/api/homebrew/builds')).builds,
  );

/** A new build on a name an older brew used: that brew's intake folder, moved aside; null when there was none. */
export const setAsideIntake = (file: string): Promise<string | null> =>
  rpc(
    () => setAsideIntakeFolder(file),
    async () => (await postJson<{ path: string | null }>(intakeUrl(file), { op: 'set-aside-folder' })).path,
  );

/** The input a build kept; an empty markdown when there is none. */
export const getBuildSource = (file: string): Promise<BuildSourceStored> =>
  rpc(
    () => readBuildSource(file),
    async () => (await getJson<{ source: BuildSourceStored }>(`${intakeUrl(file)}?source=1`)).source,
  );

/** A build request's checked records and failures (`results/<call>.json`). */
export const saveBuildResult = (file: string, call: string, result: BuildResult): Promise<void> =>
  rpc(
    () => writeResult(file, call, result),
    async () => {
      await postJson(intakeUrl(file), { op: 'build-result', call, result });
    },
  );

/** The build results of these calls (all of the folder's when unset). */
export const getBuildResults = (file: string, calls?: string[]): Promise<Record<string, BuildResult>> =>
  rpc(
    () => readBuildResults(file, calls),
    async () =>
      (await postJson<{ results: Record<string, BuildResult> }>(intakeUrl(file), { op: 'build-results', calls })).results,
  );

// ---- answering with the creator's agent (desktop only) -------------------------

const DESKTOP_ONLY = 'Answering with your agent works in the desktop app only.';

/** The agent saved to answer requests; none in the web app, which can't start one. */
export const getIntakeAgent = (): Promise<AgentChoice | null> =>
  rpc(
    async () => (await loadIntakeSettings()).agent ?? null,
    async () => null,
  );

export const setIntakeAgent = (agent: AgentChoice | null): Promise<void> =>
  rpc(
    () => saveIntakeSettings({ agent }),
    async () => {
      throw new Error(DESKTOP_ONLY);
    },
  );

/**
 * Answer one request with the saved agent; the desktop app starts it
 * (crates/hm-core/src/acp_agent.rs). With `confirm`, the agent's permission
 * requests come to this window (agent-permissions.svelte.ts).
 */
export const askAgent = (ask: AgentAsk): Promise<AgentAnswer> => backendCall<AgentAnswer>('agent_answer', { ...ask });

/** Stop a run's answer under way; the agent's program ends with it. */
export const stopAgentRun = (run: string): Promise<void> => backendCall('agent_stop', { run });

/** Done with a run: close the session it holds. */
export const endAgentRun = (run: string): Promise<void> => backendCall('agent_end', { run });

/** What one of the app's own tools found for the agent (agent-tools.ts). */
export const replyAgentTool = (id: string, ok: boolean, text: string): Promise<void> =>
  backendCall('agent_tool_reply', { id, ok, text });

/** The creator's pick for a permission request; null refuses it. */
export const replyAgentPermission = (id: string, optionId: string | null): Promise<void> =>
  backendCall('agent_permission_reply', { id, optionId });

/**
 * The model and thinking settings the saved agent offers, read from a session
 * it opens and closes (ACP `configOptions`); empty when it reports none.
 */
export const getAgentOptions = (): Promise<AgentSettingOption[]> => backendCall<AgentSettingOption[]>('agent_options', {});
