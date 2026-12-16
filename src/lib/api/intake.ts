/**
 * lib/api/intake.ts — the LLM intake pass's files for a brew
 * (services/intake-service.ts): the accepted overlay the Foundry export
 * applies, the run state, the calls, keeping a pasted reply, and what the
 * Prepare for Foundry page reads and writes (the run's files, a plan's
 * calls, checked replies, Apply and its undo, deterministic fixes, and
 * "apply to file", which writes accepted native fields into the brew).
 *
 * Desktop runs the service in the webview through lib/fs; the web app goes
 * through /api/homebrew/files/[file]/intake.
 */
import { getJson, postJson, putJson, rpc } from './transport';
import {
  intakeOverlayFor,
  listCalls,
  loadIntakeFiles,
  loadIntakeState,
  readCallPrompt,
  readReplies,
  saveDecision,
  undoLastDecision,
  retireCalls,
  saveIntakeSettings,
  setIntakeCallTokens,
  writeIntakeCheck,
  writeIntakeFixes,
  writeIntakePlan,
  writeIntakeToFile,
  writeReply,
  type FileUndone,
  type IntakeCallFile,
} from '#lib/services/intake-service.ts';
import { workingBrewPath } from '#lib/services/homebrew-deploy.ts';
import type {
  IntakeFiles,
  IntakeOverlay,
  IntakeResultFile,
  IntakeState,
} from '#lib/engine/intake/index.ts';
import { ingestPastedReply } from '#lib/engine/intake/reply.ts';

export type { IntakeCallFile, IntakeFiles, IntakeOverlay, IntakeResultFile, IntakeState };

const intakeUrl = (file: string) =>
  `/api/homebrew/files/${encodeURIComponent(file)}/intake`;

/** The accepted results a Foundry export applies, or null when there are none. */
export const getIntakeOverlay = (file: string): Promise<IntakeOverlay | null> =>
  rpc(
    () => intakeOverlayFor(file),
    async () => (await getJson<{ overlay: IntakeOverlay | null }>(intakeUrl(file))).overlay,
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
 * checked for a readable JSON reply first; the checks proper run with the
 * others.
 */
export const savePastedIntakeReply = (
  file: string,
  call: string,
  text: string,
): Promise<{ path: string }> =>
  rpc(
    async () => {
      const got = ingestPastedReply(text);
      if (!got.text) throw new Error(got.error ?? 'Not a reply');
      return { path: await writeReply(file, call, got.text) };
    },
    () => putJson<{ path: string }>(intakeUrl(file), { call, text }),
  );

/** Everything the Prepare for Foundry page reads for a brew. */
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
      if (size.app !== undefined) await saveIntakeSettings(size.app ? { callTokens: size.app } : {});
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
