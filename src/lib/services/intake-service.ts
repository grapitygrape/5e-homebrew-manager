/**
 * lib/services/intake-service.ts — the LLM intake pass's files for one
 * brew, in the manager's app data beside the price list:
 * `{data folder}/content/intake/<brew file name>/`.
 *
 * LAYOUT (docs/intake/PIPELINE.md section 5, as the maintainer decided it)
 *   state.json            run state (engine/intake/state.ts)
 *   overlay.json          accepted results (engine/intake/overlay.ts): applied
 *                         to a copy of the brew at Foundry export and, for
 *                         native fields, at deploy. Never written into the
 *                         brew file, which is the creator's copy.
 *   calls/<id>.md         a call's prompt, for the agent and copy-paste
 *   calls/<id>.json       what the call asked about (records, hashes, kind)
 *   replies/<id>.json     the reply, as it came back (written before any check)
 *   results/<id>.json     the reply, checked: per record verdict, errors,
 *                         the side data and native edits, before/after lines
 *   backups/<time>-*.json overlay and state before each accept or undo
 *   report.md             the last check's summary
 *
 * Every write is write-to-temp then rename, as `writeText` isn't atomic in
 * either runtime. Runs in both runtimes through lib/fs; the desktop calls it
 * in the webview, the web app through /api/homebrew/files/[file]/intake.
 */
import { fs, path } from '#lib/fs/index.ts';
import {
  callFileText,
  emptyIntakeState,
  emptyOverlay,
  intakeOverlayText,
  intakeStateText,
  parseIntakeOverlay,
  parseIntakeState,
  type IntakeCallMeta,
  type IntakeFiles,
  type IntakeOverlay,
  type IntakeResultFile,
  type IntakeState,
} from '#lib/engine/intake/index.ts';
import { configProvider } from './config.ts';

const RELATIVE = path.join('content', 'intake');

/** The app data folder the intake files live under (`content/intake`). */
export const intakeRoot = (): string => path.join(configProvider().root(), RELATIVE);

/** A brew's folder name: its file name without `.json`, made safe. */
export function intakeFolderName(brewFile: string): string {
  const base = path.basename(String(brewFile ?? '').trim()).replace(/\.json$/i, '');
  const safe = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
  if (!safe || safe === '.' || safe === '..') throw new Error('Invalid brew file name');
  return safe;
}

export const intakeDir = (brewFile: string): string =>
  path.join(intakeRoot(), intakeFolderName(brewFile));

/** Write `text` to `file` whole: a temp file beside it, then a rename. */
export async function writeAtomic(file: string, text: string): Promise<void> {
  await fs().mkdir(path.dirname(file));
  const tmp = `${file}.${Date.now().toString(36)}.tmp`;
  await fs().writeText(tmp, text);
  await fs().rename(tmp, file);
}

async function readOr(file: string): Promise<string | null> {
  try {
    return (await fs().readText(file)).replace(/^﻿/, '');
  } catch {
    return null;
  }
}

/** Call ids are `kind-hash`: nothing that could leave the folder. */
const safeId = (id: string): string => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error(`Invalid call id: ${id}`);
  return id;
};

// ---- state and overlay --------------------------------------------------------

export async function loadIntakeState(
  brewFile: string,
): Promise<{ state: IntakeState; problems: string[] }> {
  const text = await readOr(path.join(intakeDir(brewFile), 'state.json'));
  return text == null ? { state: emptyIntakeState(), problems: [] } : parseIntakeState(text);
}

export async function saveIntakeState(brewFile: string, state: IntakeState): Promise<void> {
  await writeAtomic(path.join(intakeDir(brewFile), 'state.json'), intakeStateText(state));
}

export async function loadIntakeOverlay(
  brewFile: string,
): Promise<{ overlay: IntakeOverlay; problems: string[]; exists: boolean }> {
  const text = await readOr(path.join(intakeDir(brewFile), 'overlay.json'));
  return text == null
    ? { overlay: emptyOverlay(), problems: [], exists: false }
    : { ...parseIntakeOverlay(text), exists: true };
}

/** The overlay a Foundry export or deploy applies, or null when there is none. */
export async function intakeOverlayFor(brewFile: string): Promise<IntakeOverlay | null> {
  try {
    const { overlay, exists } = await loadIntakeOverlay(brewFile);
    return exists && Object.keys(overlay.records).length ? overlay : null;
  } catch {
    return null;
  }
}

const stamp = (now: Date) => now.toISOString().replace(/[:.]/g, '-');

/**
 * Save the overlay and state together (an accept, a reject, an undo),
 * backing up both as they were first, so "undo" can restore them.
 */
export async function saveDecision(
  brewFile: string,
  overlay: IntakeOverlay,
  state: IntakeState,
  now: Date = new Date(),
): Promise<{ backup: string }> {
  const dir = intakeDir(brewFile);
  const backup = stamp(now);
  const prevOverlay = await readOr(path.join(dir, 'overlay.json'));
  const prevState = await readOr(path.join(dir, 'state.json'));
  await writeAtomic(path.join(dir, 'backups', `${backup}-overlay.json`), prevOverlay ?? intakeOverlayText(emptyOverlay()));
  await writeAtomic(path.join(dir, 'backups', `${backup}-state.json`), prevState ?? intakeStateText(emptyIntakeState()));
  await writeAtomic(path.join(dir, 'overlay.json'), intakeOverlayText(overlay));
  await writeAtomic(path.join(dir, 'state.json'), intakeStateText(state));
  return { backup };
}

/** Restore the overlay and state from the newest backup; the backup is set aside. */
export async function undoLastDecision(brewFile: string): Promise<{ restored: string | null }> {
  const dir = path.join(intakeDir(brewFile), 'backups');
  let names: string[] = [];
  try {
    names = (await fs().readDir(dir)).filter((e) => e.isFile).map((e) => e.name);
  } catch {
    return { restored: null };
  }
  const stamps = [...new Set(names.filter((n) => n.endsWith('-overlay.json')).map((n) => n.slice(0, -'-overlay.json'.length)))].sort();
  const last = stamps.at(-1);
  if (!last) return { restored: null };
  const overlay = await readOr(path.join(dir, `${last}-overlay.json`));
  const state = await readOr(path.join(dir, `${last}-state.json`));
  const root = intakeDir(brewFile);
  if (overlay != null) await writeAtomic(path.join(root, 'overlay.json'), overlay);
  if (state != null) await writeAtomic(path.join(root, 'state.json'), state);
  // Set aside, so the next undo goes one further back.
  for (const kind of ['overlay', 'state'])
    await fs()
      .rename(path.join(dir, `${last}-${kind}.json`), path.join(dir, `${last}-${kind}.undone`))
      .catch(() => undefined);
  return { restored: last };
}

// ---- calls, replies, results --------------------------------------------------------

/** What a call asked about: `calls/<id>.json` (records, hashes, kind, the prompt's size). */
export type IntakeCallFile = IntakeCallMeta;

export async function writeCall(
  brewFile: string,
  call: IntakeCallFile,
  callText: string,
): Promise<{ prompt: string; meta: string }> {
  const dir = path.join(intakeDir(brewFile), 'calls');
  const id = safeId(call.id);
  const prompt = path.join(dir, `${id}.md`);
  const meta = path.join(dir, `${id}.json`);
  await writeAtomic(prompt, callText);
  await writeAtomic(meta, `${JSON.stringify(call, null, 2)}\n`);
  return { prompt, meta };
}

export async function listCalls(brewFile: string): Promise<IntakeCallFile[]> {
  const dir = path.join(intakeDir(brewFile), 'calls');
  let names: string[];
  try {
    names = (await fs().readDir(dir)).filter((e) => e.isFile && e.name.endsWith('.json')).map((e) => e.name);
  } catch {
    return [];
  }
  const texts = await fs().readManyText(names.map((n) => path.join(dir, n)));
  const out: IntakeCallFile[] = [];
  for (const t of texts) {
    if (t == null) continue;
    try {
      out.push(JSON.parse(t) as IntakeCallFile);
    } catch {
      /* a broken call file is skipped; plan writes it again */
    }
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export const callPromptPath = (brewFile: string, id: string): string =>
  path.join(intakeDir(brewFile), 'calls', `${safeId(id)}.md`);

export const replyPath = (brewFile: string, id: string): string =>
  path.join(intakeDir(brewFile), 'replies', `${safeId(id)}.json`);

export async function readCallPrompt(brewFile: string, id: string): Promise<string | null> {
  return readOr(callPromptPath(brewFile, id));
}

/** A call's reply as it came back, or null. */
export async function readReply(brewFile: string, id: string): Promise<string | null> {
  return readOr(replyPath(brewFile, id));
}

/** Keep a reply (pasted, or from a model call) the moment it arrives. */
export async function writeReply(brewFile: string, id: string, text: string): Promise<string> {
  const file = replyPath(brewFile, id);
  await writeAtomic(file, text);
  return file;
}

export async function writeResult(brewFile: string, id: string, result: unknown): Promise<void> {
  await writeAtomic(
    path.join(intakeDir(brewFile), 'results', `${safeId(id)}.json`),
    `${JSON.stringify(result, null, 2)}\n`,
  );
}

export async function readResult<T = unknown>(brewFile: string, id: string): Promise<T | null> {
  const text = await readOr(path.join(intakeDir(brewFile), 'results', `${safeId(id)}.json`));
  if (text == null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function writeReport(brewFile: string, text: string): Promise<string> {
  const file = path.join(intakeDir(brewFile), 'report.md');
  await writeAtomic(file, text);
  return file;
}

// ---- the review page ----------------------------------------------------------------

/** File names (without `.json`) in one of the brew's folders. */
async function idsIn(brewFile: string, folder: string): Promise<string[]> {
  try {
    return (await fs().readDir(path.join(intakeDir(brewFile), folder)))
      .filter((e) => e.isFile && e.name.endsWith('.json'))
      .map((e) => e.name.slice(0, -'.json'.length));
  } catch {
    return [];
  }
}

/** Whether "undo" has a backup to restore. */
export async function canUndoDecision(brewFile: string): Promise<boolean> {
  try {
    return (await fs().readDir(path.join(intakeDir(brewFile), 'backups'))).some(
      (e) => e.isFile && e.name.endsWith('-overlay.json'),
    );
  } catch {
    return false;
  }
}

/** Everything the Prepare for Foundry page reads: state, calls, checked results, which calls have replies, the overlay. */
export async function loadIntakeFiles(brewFile: string): Promise<IntakeFiles> {
  const [{ state, problems }, calls, replied, resultIds, { overlay, problems: overlayProblems }, canUndo] =
    await Promise.all([
      loadIntakeState(brewFile),
      listCalls(brewFile),
      idsIn(brewFile, 'replies'),
      idsIn(brewFile, 'results'),
      loadIntakeOverlay(brewFile),
      canUndoDecision(brewFile),
    ]);
  const dir = path.join(intakeDir(brewFile), 'results');
  const texts = await fs().readManyText(resultIds.map((id) => path.join(dir, `${id}.json`)));
  const results: Record<string, IntakeResultFile> = {};
  texts.forEach((t, i) => {
    if (t == null) return;
    try {
      results[resultIds[i]] = JSON.parse(t) as IntakeResultFile;
    } catch {
      /* a broken result is checked again */
    }
  });
  return {
    state,
    problems: [...problems, ...overlayProblems.map((p) => `overlay: ${p}`)],
    calls,
    results,
    replied,
    overlay,
    canUndo,
    dataRoot: configProvider().root(),
    dir: intakeDir(brewFile),
  };
}

/** The replies of these calls, as they came back (null where there is none). */
export async function readReplies(brewFile: string, ids: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const id of ids) out[id] = await readReply(brewFile, id);
  return out;
}

/**
 * A plan's calls (each call's prompt file, with the reply path for an
 * agent, and its meta file) and the state with them marked sent.
 */
export async function writeIntakePlan(
  brewFile: string,
  calls: { meta: IntakeCallFile; prompt: string }[],
  state: IntakeState,
): Promise<void> {
  for (const { meta, prompt } of calls)
    await writeCall(brewFile, meta, callFileText(meta, prompt, replyPath(brewFile, meta.id)));
  await saveIntakeState(brewFile, state);
}

/** Checked replies (results files), the state with them recorded, and the report. */
export async function writeIntakeCheck(
  brewFile: string,
  results: IntakeResultFile[],
  state: IntakeState,
  report?: string,
): Promise<void> {
  for (const r of results) await writeResult(brewFile, r.call, r);
  await saveIntakeState(brewFile, state);
  if (report != null) await writeReport(brewFile, report);
}
