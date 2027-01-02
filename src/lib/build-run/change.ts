/**
 * lib/build-run/change.ts — "make changes": merge a reply into the finished
 * brew and send the run back through the Foundry stage.
 */
import { mergeIntoBrew, NoEntriesError, parseModelReply, splitReply } from '#lib/engine/audit/brew-merge.ts';
import { moveRecords, removeRecords, type Removal } from '#lib/engine/build/remove-records.ts';
import { spliceSection } from '#lib/engine/build/book-passage.ts';
import type { CreatorNote } from '#lib/engine/intake/index.ts';
import { errorText, type Obj } from '#lib/util.ts';
import { planIntakeRun } from '../intake-run.ts';
import { advanceBuild, reopenFoundry } from './advance.ts';
import { apiBuildIo, type BuildIo } from './io.ts';
import { measure } from './land.ts';

/** What a change did: the records it replaced and added (as `prop:name`), the merge's warnings, and the kept old file. */
export interface ChangeOutcome {
  /** Replaced, then added. */
  changed: string[];
  replaced: string[];
  added: string[];
  /** Records taken out: each with the one links to it now go to, when one stands in for it. */
  removed?: { prop: string; name: string; to?: string }[];
  warnings: string[];
  backup: string;
  /** What the agent wrote beside the records: what it left as it was, and why. */
  said?: string;
}

/** The agent answered and changed nothing. `said`: its own words for why, '' when it gave none. */
export class NothingChangedError extends Error {
  constructor(readonly said: string) {
    super('The reply changes no records.');
    this.name = 'NothingChangedError';
  }
}

/** A reply's words beside its JSON. One with no JSON in it at all is only words: nothing was changed. */
function wordsBeside(reply: string): string {
  const { notes } = splitReply(reply);
  if (!notes && !/[{[]/.test(reply)) throw new NothingChangedError(reply.trim());
  return notes.trim();
}

/** The file was changed, but the Foundry pass could not be restarted; `outcome` is what was done. */
export class ChangeStalledError extends Error {
  constructor(
    message: string,
    readonly outcome: ChangeOutcome,
  ) {
    super(message);
    this.name = 'ChangeStalledError';
  }
}

/**
 * Merge a model's reply into the finished brew, then send the run back to the
 * Foundry stage so the changed records' Foundry data is asked again, accepted
 * and saved. The brew's text is kept in the run folder first. A reply that
 * can't be read throws before anything is written; one that changes no record
 * throws a `NothingChangedError` with the agent's reason.
 * `appliedAt` and `savedAt` are cleared: the save stage would otherwise take
 * the old accept, apply and save as still done. A failure after the file is
 * written throws a `ChangeStalledError` that says so and carries the outcome.
 * `notes`: what the creator asked to change in each record, passed on to its
 * Foundry request (an action's activation is settled there, not in the file).
 */
export async function applyChange(
  file: string,
  reply: string,
  io: BuildIo = apiBuildIo,
  notes: CreatorNote[] = [],
): Promise<ChangeOutcome> {
  const { brewFile, raw, fromFile } = await changeable(file, io);
  const said = wordsBeside(reply);
  let parsed;
  try {
    parsed = parseModelReply(reply);
  } catch (e) {
    throw e instanceof NoEntriesError ? new NothingChangedError(said) : e;
  }
  const merged = mergeIntoBrew(raw, parsed);
  const label = (e: { prop: string; name: string }): string => `${e.prop}:${e.name}`;
  const replaced = merged.replaced.map(label);
  const added = merged.added.map(label);
  const sent = new Set([...merged.replaced, ...merged.added].map((e) => `${e.prop}\0${e.name.toLowerCase()}`));
  const moved = moveRecords(merged.text, JSON.parse(raw) as Obj, sent, parsed);
  const warnings = [...merged.warnings, ...moved.warnings];
  const changed = [...replaced, ...added, ...moved.renamed];
  if (!changed.length && !moved.removed.length) throw new Error(`The reply changes no records.${warnings.length ? ` ${warnings.join(' ')}` : ''}`);
  const removed = removedOf(moved.removed);
  return writeChange({ file, brewFile, raw, fromFile }, moved.text, { changed, replaced: [...replaced, ...moved.renamed], added, ...(removed.length ? { removed } : {}), warnings, ...(said ? { said } : {}) }, io, notes);
}

const removedOf = (list: Removal[]): { prop: string; name: string; to?: string }[] =>
  list.map(({ prop, name, to }) => ({ prop, name, ...(to ? { to } : {}) }));

/** Take records out of the finished brew, as the creator asked on the page: kept first, and the Foundry version saved again. No agent. */
export async function applyRemoval(file: string, records: Removal[], io: BuildIo = apiBuildIo): Promise<ChangeOutcome> {
  const { brewFile, raw, fromFile } = await changeable(file, io);
  const out = removeRecords(raw, records);
  if (!out.removed.length) throw new Error(out.warnings.join(' ') || 'There is nothing to remove.');
  return writeChange({ file, brewFile, raw, fromFile }, out.text, { changed: [], replaced: [], added: [], removed: removedOf(out.removed), warnings: out.warnings }, io, []);
}

/**
 * Put the agent's answer for one book section (engine/build/book-passage.ts)
 * in its place, then as `applyChange`: kept first, and the run goes back
 * through the Foundry stage, which writes the book's journal again.
 */
export async function applyPassageChange(
  file: string,
  reply: string,
  path: readonly (string | number)[],
  io: BuildIo = apiBuildIo,
  notes: CreatorNote[] = [],
): Promise<ChangeOutcome> {
  const { brewFile, raw, fromFile } = await changeable(file, io);
  const said = wordsBeside(reply);
  const spliced = spliceSection(raw, path, reply);
  const changed = [`${path[0]}:${spliced.name}`];
  return writeChange({ file, brewFile, raw, fromFile }, spliced.text, { changed, replaced: changed, added: [], warnings: spliced.warnings, ...(said ? { said } : {}) }, io, notes);
}

/** The finished run's brew file and its text, or why it can't be changed. `fromFile`: the run has no text of its own. */
async function changeable(file: string, io: BuildIo): Promise<{ brewFile: string; raw: string; fromFile: boolean }> {
  const build = (await io.state(file)).build;
  if (!build) throw new Error(`${file} has no build in progress.`);
  if (!build.landedAt) throw new Error(`${file} has no homebrew file yet to change.`);
  if (!io.readText || !io.saveText || !io.backupText) throw new Error('This run cannot change the file.');
  return { brewFile: build.source.file, raw: await io.readText(build.source.file), fromFile: !!build.fromFile };
}

/** Keep the old text, write the new, and send the run back through the Foundry stage. */
async function writeChange(
  { file, brewFile, raw, fromFile }: { file: string; brewFile: string; raw: string; fromFile: boolean },
  text: string,
  parts: Omit<ChangeOutcome, 'backup'>,
  io: BuildIo,
  notes: CreatorNote[],
): Promise<ChangeOutcome> {
  const { changed } = parts;
  // measured before anything is written: a failure here leaves the file as it was
  const coverage = fromFile ? undefined : measure(await io.loadSource(file), text);
  const backup = await io.backupText!(brewFile, raw);
  await io.saveText!(brewFile, text);

  const outcome: ChangeOutcome = { ...parts, backup };
  const stalled = (e: unknown, next: string): ChangeStalledError =>
    new ChangeStalledError(
      `The file was changed (the old one is kept at ${backup}), but the Foundry pass could not restart: ${errorText(e)} ${next}`,
      outcome,
    );

  // Planned before the stage moves: a run marked `foundry` with nothing
  // asked would go straight on to save the old answers.
  let planned: number;
  try {
    planned = (await planIntakeRun(brewFile, { io, notes })).calls;
  } catch (e) {
    // Nothing asked, the run is where it was: the same reply applied again plans the requests.
    throw stalled(e, 'Apply the same reply again to try once more.');
  }
  try {
    await reopenFoundry(file, io, coverage, changed);
  } catch (e) {
    // Requests that wait send the run back to the Foundry stage on the next check.
    throw stalled(e, planned ? 'Check replies will pick the run up from here.' : 'Apply the same reply again to try once more.');
  }
  try {
    await advanceBuild(file, io);
  } catch (e) {
    throw stalled(e, 'Check replies will pick the run up from here.');
  }
  return outcome;
}
