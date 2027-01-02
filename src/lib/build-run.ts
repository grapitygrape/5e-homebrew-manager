/**
 * lib/build-run.ts — "Build New Source": the run's working steps on one new
 * brew file (docs/superpowers/specs/2026-12-15-build-new-source-design.md,
 * stages 1-4). `startBuild` keeps the input, lets the converter take the stat
 * blocks and writes the first requests; `checkBuildReplies` reads the replies
 * that came back (re-asking a failed section once); `advanceBuild` moves the
 * run along: sort, convert, land the brew file, then the Foundry pass.
 *
 * `startFromFile` starts one from a homebrew file instead, at the Foundry pass.
 *
 * Starting, the full check and the notes a run keeps are here; each stage is
 * a file in build-run/. Import from this file, not from those.
 *
 * The requests are intake calls of kind `build-sort` and `build-convert`, so
 * they share the queue, the files and the agent steps of Send to Foundry
 * (lib/intake-run.ts). Everything is kept in the intake folder as it goes, so
 * a run that stops, or an io that throws, resumes from what was saved: the
 * errors are not swallowed. The logic is the engine's (engine/build); these
 * files only read and write through `BuildIo`, like lib/intake-run.ts.
 */
import {
  fileNameProblem,
  isBuildKind,
  outlineOf,
  outlineText,
  sortCalls,
  sourceProblems,
  type AnsweredWith,
  type BuildConverted,
  type BuildSource,
  type BuildStage,
  type BuildState,
} from '#lib/engine/build/index.ts';
import {
  dropCall,
  buildReview,
  DEFAULT_CALL_TOKENS,
  emptyIntakeState,
  promptFromCallFile,
  textHash,
  type IntakeState,
} from '#lib/engine/intake/index.ts';
import type { Obj } from '#lib/util.ts';
import { askFailedAgain, checkIntakeReplies } from './intake-run.ts';
import { advanceBuild, reopenFoundry } from './build-run/advance.ts';
import { checkBuildReplies } from './build-run/check-replies.ts';
import { enterConvert } from './build-run/enter-convert.ts';
import { apiBuildIo, type BuildIo, type PdfFacts } from './build-run/io.ts';
import { readBook, statblockNameLines, withPdfLevels } from './build-run/read-book.ts';
import { callState, CONVERTED_PROPS, nowIso, outlineFor, saveBuild } from './build-run/run-state.ts';

export type { BuildResult } from '#lib/engine/build/index.ts';
export { apiBuildIo, packPdf, unpackPdf, type BuildIo, type BuildSourceFiles, type PdfFacts } from './build-run/io.ts';
export { checkBuildReplies } from './build-run/check-replies.ts';
export { advanceBuild } from './build-run/advance.ts';
export { discardRun, sourceOfFile, startFromFile } from './build-run/from-file.ts';
export { ChangeStalledError, NothingChangedError, applyChange, applyPassageChange, applyRemoval, type ChangeOutcome } from './build-run/change.ts';

export interface StartInput {
  markdown: string;
  source: BuildSource;
  pdf?: PdfFacts & { name: string; hash: string };
  /** The call size for this run; unset: the app's. */
  callTokens?: number;
}

/**
 * Start a build: refuse a name that exists, keep the input, let the converter
 * read the stat blocks and the book text, and write the first requests: the
 * sort's. A stat block alone needs none: it is asked as a creature, or the run
 * lands at once when the converter read it.
 */
export async function startBuild(
  input: StartInput,
  io: BuildIo = apiBuildIo,
): Promise<{ file: string; stage: BuildStage }> {
  const { source, pdf } = input;
  const problems = sourceProblems(source, await io.list(), await io.sourceIds?.());
  if (problems.length) throw new Error(problems.join(' '));
  // Starting again would write a fresh state over the run's own.
  if ((await io.state(source.file)).build)
    throw new Error(`A run for ${source.file} already exists. Open it from the list on Build New Source.`);

  const leveled = withPdfLevels(input.markdown, pdf);
  const markdown = leveled ?? input.markdown;
  const { converted, notes, refs, pageOffset } = await readBook(markdown, pdf, source, io);
  const creatureLines = statblockNameLines(outlineText(markdown).split('\n'), refs, source);
  const outline = outlineOf(markdown, { creatureLines, spellLines: [] }, source.full, pdf?.pdfText, leveled === null ? undefined : 6);

  // The brew doesn't exist (checked above), so anything in its folder is an
  // older brew's: its overlay would be applied to this one.
  await io.setAside?.(source.file);
  await io.saveSource(source.file, {
    markdown,
    ...(pdf ? { pdf: { pdfText: pdf.pdfText, pageWords: pdf.pageWords, bookmarks: pdf.bookmarks } } : {}),
    converted: {
      ...(Object.fromEntries(CONVERTED_PROPS.map((p) => [p, converted[p] as unknown as Obj[]])) as Pick<BuildConverted, 'monster' | 'spell'>),
      book: converted.book as unknown as Obj[],
      contents: converted.contents as unknown as Obj[],
      itemPassages: converted.itemPassages.map(({ name, page, after }) => ({ name, page, ...(after === undefined ? {} : { after }) })),
      ...(Object.keys(converted.ownGear).length ? { ownGear: converted.ownGear } : {}),
      ...(pageOffset ? { pageOffset } : {}),
      ...(converted.spellClasses ? { spellClasses: converted.spellClasses } : {}),
    },
  });

  const build: BuildState = {
    stage: 'sort',
    source,
    inputHash: textHash(input.markdown),
    ...(pdf ? { pdf: { name: pdf.name, hash: pdf.hash } } : {}),
    ...(leveled === null ? {} : { levelsFromPdf: true as const }),
    types: {},
    calls: {},
    failed: [],
    found: outline.filter((s) => s.found === 'creature').map((s) => s.id),
    ...(notes.length ? { converterNotes: notes.slice(0, 200) } : {}),
    // Kept even when empty: a run without it is from before, and gets its notes when it opens (addRecordNotes).
    recordNotes: converted.report.records.slice(0, 1000),
  };
  const state: IntakeState = {
    ...emptyIntakeState(),
    ...(input.callTokens ? { callTokens: input.callTokens } : {}),
    build,
  };
  const callTokens = input.callTokens ?? DEFAULT_CALL_TOKENS;

  if (outline.length === 1 && outline[0].found === 'creature') {
    build.types = { [outline[0].id]: 'creature' };
    await enterConvert(source.file, io, state, outline, callTokens);
    // The converter may have taken it all: then nothing waits on a reply and the run lands now.
    const { stage } = await advanceBuild(source.file, io);
    return { file: source.file, stage };
  }

  const calls = sortCalls(outline, callTokens, source, { now: nowIso() });
  for (const c of calls) build.calls[c.meta.id] = callState(c, 1);
  await io.savePlan(source.file, calls.map((c) => ({ meta: c.meta, prompt: c.prompt })), state);
  return { file: source.file, stage: 'sort' };
}

/**
 * The full check, for the page's button and the agent's `check` op: the run's
 * own replies first, then the stage's next steps; then, whatever the stage,
 * the intake's replies not checked yet (or the call asked for, or all again),
 * and the run moves on again. Checking after the save sends the run back
 * through accept, write and save. A record whose first reply fails is asked
 * again by itself, with what failed (engine/intake/state.ts); a second
 * failure stays listed (status `failed`) and doesn't hold the run.
 */
export async function checkBuild(
  file: string,
  opts: { call?: string; again?: boolean } = {},
  io: BuildIo = apiBuildIo,
): Promise<{ checked: number; failed: number; stage: BuildStage; did: string[]; intake?: Awaited<ReturnType<typeof checkIntakeReplies>> }> {
  const checked = await checkBuildReplies(file, io);
  let run = await advanceBuild(file, io);
  const did = [...run.did];
  let intake;
  const files = await io.files(file);
  const named = !!opts.call && files.calls.some((c) => c.id === opts.call && !isBuildKind(c.kind));
  if (buildReview(files).unchecked.length || named || opts.again) {
    intake = await checkIntakeReplies(file, { io, ...(opts.call ? { call: opts.call } : {}), again: opts.again === true });
    // A call checked again after the save changes what there is to accept.
    if (intake.checked && (run.stage === 'save' || run.stage === 'done')) await reopenFoundry(file, io);
    const asked = await askFailedAgain(file, { io });
    if (asked) did.push(`foundry: ${asked} request${asked === 1 ? '' : 's'} asked again with what failed`);
    run = await advanceBuild(file, io);
    did.push(...run.did);
  }
  return { ...checked, stage: run.stage, did, ...(intake ? { intake } : {}) };
}

/**
 * A run from before the converter named the records its notes are about:
 * read the kept input again for them, once. The run's text notes are
 * replaced by the ones about no one record. Nothing else changes.
 */
export async function addRecordNotes(file: string, io: BuildIo = apiBuildIo): Promise<boolean> {
  const build = (await io.state(file)).build;
  if (!build?.landedAt || build.recordNotes) return false;
  const src = await io.loadSource(file);
  const { converted, notes } = await readBook(src.markdown, src.pdf, build.source, io);
  const next: BuildState = { ...build, recordNotes: converted.report.records.slice(0, 1000) };
  if (notes.length) next.converterNotes = notes.slice(0, 200);
  else delete next.converterNotes;
  await saveBuild(file, io, next);
  return true;
}

/**
 * Section id to heading, from the kept markdown's outline: what a request
 * names its sections by, for the agent's status. The ids are the run's own.
 */
export async function buildHeadings(file: string, io: BuildIo = apiBuildIo): Promise<Record<string, string>> {
  const build = (await io.state(file)).build;
  if (!build) return {};
  return Object.fromEntries(outlineFor(await io.loadSource(file), build).map((s) => [s.id, s.heading]));
}

/** The creator says a note on the Conversion summary is fine as it is, or takes that back. `key`: record-notes' `noteKey`. */
export async function settleNote(file: string, key: string, fine: boolean, io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  const others = (build.settledNotes ?? []).filter((k) => k !== key);
  await saveBuild(file, io, { ...build, settledNotes: fine ? [...others, key] : others });
}

/** The creator accepts what the brew lost (`lossWaiting`): the run can finish. */
export async function acceptLoss(file: string, io: BuildIo = apiBuildIo): Promise<{ stage: BuildStage; did: string[] }> {
  const build = (await io.state(file)).build;
  if (!build?.coverage) throw new Error(`${file} has no measured brew to accept a loss on.`);
  await saveBuild(file, io, { ...build, lossAcceptedAt: nowIso() });
  return advanceBuild(file, io);
}

/**
 * The creator leaves a waiting request out (one the model won't answer), and
 * the run goes on without it. A section is listed as not converted; a record's
 * Foundry details are left for Send to Foundry to ask for.
 */
export async function leaveOut(file: string, call: string, io: BuildIo = apiBuildIo): Promise<{ stage: BuildStage; did: string[] }> {
  const state = await io.state(file);
  const { build } = state;
  const c = build?.calls[call];
  if (build && !c && Object.values(state.records).some((r) => r.call === call && r.status === 'sent')) {
    await io.savePlan(file, [], dropCall(state, call, nowIso()));
    return advanceBuild(file, io);
  }
  if (!build || c?.status !== 'sent') throw new Error('This request isn’t waiting any more.');
  const reason = c.reason ? `you left it out (its last answer: ${c.reason})` : 'you left it out';
  await saveBuild(file, io, {
    ...build,
    failed: [...build.failed, ...c.sections.map((section) => ({ section, reason }))],
    calls: { ...build.calls, [call]: { ...c, status: 'invalid', reason } },
  });
  return advanceBuild(file, io);
}

/**
 * Give a run that hasn't written its file yet another file name, for one
 * started on a name the homebrew folder refuses. The run's folder goes by the
 * name, so the run is written again under the new one and the old folder set
 * aside. Returns the name as kept.
 */
export async function renameRun(file: string, name: string, io: BuildIo = apiBuildIo): Promise<string> {
  const next = name.trim();
  const { state, calls, replied } = await io.files(file);
  const { build } = state;
  if (!build) throw new Error(`${file} has no build in progress.`);
  if (build.landedAt) throw new Error(`${file} is written already, so its name stays.`);
  const problem = fileNameProblem(next) || ((await io.list()).some((f) => f.toLowerCase() === next.toLowerCase()) ? `${next} already exists. Pick another name.` : '');
  if (problem) throw new Error(problem);
  const renamed: BuildState = { ...build, source: { ...build.source, file: next } };
  const there = (await io.state(next)).build;
  if (there && there.source.file !== file) throw new Error(`A run for ${next} already exists. Pick another name.`);
  // Only the ending was missing: the folder is the same one.
  if (there) {
    await saveBuild(file, io, renamed);
    return next;
  }
  const { prompt, keepReply } = io;
  if (!prompt || !keepReply) throw new Error('This run’s name can’t be changed here.');
  await io.setAside?.(next);
  await io.saveSource(next, await io.loadSource(file));
  for (const [id, r] of Object.entries(await io.buildResults(file, Object.keys(build.calls)))) await io.saveBuildResult(next, id, r);
  const asked: { meta: (typeof calls)[number]; prompt: string }[] = [];
  for (const meta of calls) {
    const text = await prompt(file, meta.id);
    if (text != null) asked.push({ meta, prompt: promptFromCallFile(text) });
  }
  await io.savePlan(next, asked, { ...state, build: renamed });
  // Answers not checked yet; the others are in the results.
  const open = replied.filter((id) => build.calls[id]?.status === 'sent');
  for (const [id, text] of Object.entries(await io.replies(file, open))) if (text != null) await keepReply(next, id, text);
  await io.setAside?.(file);
  return next;
}

/**
 * Save the Foundry version again from the brew as it is now (the page calls
 * it after edits), whether or not the run saved it before. Only a run that
 * has its brew final (the proposals written into it) can: before that the
 * run's own save step does it.
 */
export async function saveAgain(file: string, io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  if (!build.appliedAt) throw new Error(`${file} is not at its save step yet.`);
  if (!io.saveSnapshot) throw new Error('This run cannot save the Foundry version.');
  await io.saveSnapshot(file);
  await saveBuild(file, io, { ...(await io.state(file)).build!, savedAt: nowIso() });
}

/** Note that the brew went to a Foundry world from the page, so the run and the Dashboard can say where it is. */
export async function recordFoundrySend(file: string, world: string, io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  await saveBuild(file, io, { ...build, sentToFoundry: { at: nowIso(), world } });
}

/** Note what answered one request, so each stage can say which agent and model answered it. */
export async function recordAnsweredBy(file: string, call: string, used: AnsweredWith, io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build) return;
  await saveBuild(file, io, { ...build, answeredBy: { ...build.answeredBy, [call]: used } });
}

/** Note whether the creator's agent is answering the run's requests or was stopped; written only when it changes. */
export async function recordAgentRun(file: string, run: 'on' | 'stopped', io: BuildIo = apiBuildIo): Promise<void> {
  const build = (await io.state(file)).build;
  if (!build || build.agentRun === run) return;
  await saveBuild(file, io, { ...build, agentRun: run });
}
