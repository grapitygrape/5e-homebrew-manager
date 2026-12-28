/**
 * lib/build-run/from-file.ts — a run that starts with a homebrew file there
 * already, instead of a text. There is nothing to sort or convert, so it
 * begins where a file just written does: at the Foundry stage. The answers the
 * file has from Send to Foundry stay in use, and the agent holds those against
 * the text too. The file belongs to the creator: it is written only when they
 * ask for it (Make changes, or adding the fixes on the Send to Foundry page).
 */
import type { BuildSource, BuildStage, BuildState } from '#lib/engine/build/index.ts';
import type { IntakeState } from '#lib/engine/intake/index.ts';
import { brewRules, brewSource } from '#lib/engine/json-renderer/foundry/index.ts';
import type { Obj } from '#lib/util.ts';
import { advanceBuild } from './advance.ts';
import { apiBuildIo, type BuildIo } from './io.ts';
import { nowIso } from './run-state.ts';

/** The details a run needs, as the file gives them. */
export function sourceOfFile(file: string, brew: Obj): BuildSource {
  const { json, abbreviation, full } = brewSource(brew);
  const authors = (brew._meta as { sources?: { authors?: string[] }[] } | undefined)?.sources?.[0]?.authors;
  return { json, abbreviation, full, author: Array.isArray(authors) ? authors.join(', ') : '', rules: brewRules(brew), file };
}

/** The state with the run taken out: the records and their answers stay. */
const withoutRun = (state: IntakeState): IntakeState => {
  const next = { ...state };
  delete next.build;
  return next;
};

/**
 * Start a run on a homebrew file. `agent`: one is there to answer, so what is
 * finished already waits for its reading instead of being taken as it is.
 * When the requests can't be written, no run is left behind.
 */
export async function startFromFile(
  file: string,
  opts: { callTokens?: number; agent?: boolean } = {},
  io: BuildIo = apiBuildIo,
): Promise<{ file: string; stage: BuildStage }> {
  const state = await io.state(file);
  if (state.build) throw new Error(`A run for ${file} already exists. Open it from the list on Build New Source.`);
  const build: BuildState = {
    stage: 'land',
    fromFile: true,
    source: sourceOfFile(file, await io.read(file)),
    inputHash: '',
    types: {},
    calls: {},
    failed: [],
    recordNotes: [],
    landedAt: nowIso(),
    ...(opts.agent ? { agentRun: 'on' as const } : {}),
  };
  await io.savePlan(file, [], { ...state, ...(opts.callTokens ? { callTokens: opts.callTokens } : {}), build });
  try {
    return { file, stage: (await advanceBuild(file, io)).stage };
  } catch (e) {
    await io.savePlan(file, [], withoutRun(await io.state(file))).catch(() => undefined);
    throw e;
  }
}

/**
 * Take a run off the list. Its folder is set aside whole; one that started
 * from a file only lets go of the run, as the answers in the folder are the
 * file's. Returns where the folder is now, or null when it stayed.
 */
export async function discardRun(file: string, io: BuildIo = apiBuildIo): Promise<string | null> {
  const state = await io.state(file);
  if (!state.build?.fromFile) return (await io.setAside?.(file)) ?? null;
  await io.savePlan(file, [], withoutRun(state));
  return null;
}
