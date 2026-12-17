/**
 * engine/intake/agent.ts — what the intake's agent route answers and does,
 * as pure functions over the intake's files (lib/intake-agent.ts runs them
 * in the app's window): the run's status for an agent (counts, the calls to
 * answer with their prompt and reply paths, failed records with reasons,
 * proposals by family), and the staged decisions an accept, reject or redo
 * asks for.
 */
import { lossWaiting } from '../build/stage.ts';
import { isBuildKind, type BuildStage } from '../build/types.ts';
import {
  ACCEPT_ALL_HELD,
  allowedDecisions,
  buildReview,
  runSummary,
  type IntakeCallMeta,
  type IntakeFiles,
  type Review,
  type ReviewItem,
  type Staged,
  type StagedDecision,
} from './review.ts';

export interface AgentStatus {
  file: string;
  /** The brew's intake folder in the app data. */
  dir?: string;
  report?: string;
  /** A Build New Source run's stage; unset on a file with no build. */
  stage?: BuildStage;
  /** Sections and records a build dropped (failed twice, or a duplicate); unset when none. */
  buildFailed?: { section: string; name?: string; reason: string }[];
  /** What the converter said needs a person when the build started; unset when nothing. */
  converterNotes?: string[];
  /** A landed build's share of the input's words in the brew (percent), from the markdown and the PDF. */
  kept?: { markdown: number; pdf?: number };
  /** The build lost too much to finish by itself: it waits for the creator to accept the loss on the page. */
  lossToAccept?: true;
  counts: ReturnType<typeof runSummary>;
  /** Calls with no reply: answer each by writing `reply`. A build request's `records` are its sections' headings. */
  waiting: { call: string; label: string; records: string[]; prompt: string; reply: string }[];
  /** Calls with a reply not checked yet. */
  unchecked: string[];
  /** Records whose reply failed the checks, with why. */
  failed: { id: string; name: string; call?: string; reason: string }[];
  /** Proposals waiting on a decision, by family (`held`: accepted only one at a time). */
  review: { family: string; label: string; ids: string[]; held: string[] }[];
  /** Accepted records with 5etools fields not yet written into the file. */
  toFile: number;
  problems: string[];
}

const isProposal = (i: ReviewItem) => i.status === 'proposed' && i.result.verdict === 'change';
const isHeld = (i: ReviewItem) => i.result.flags.some((f) => ACCEPT_ALL_HELD.includes(f));

/** The build requests with no reply yet, and the ids of those with a reply not checked yet. */
export function buildQueue(files: IntakeFiles): { waiting: IntakeCallMeta[]; unchecked: string[] } {
  const sent = files.state.build?.calls;
  const replied = new Set(files.replied);
  const open = files.calls.filter((c) => isBuildKind(c.kind) && sent?.[c.id]?.status === 'sent');
  return { waiting: open.filter((c) => !replied.has(c.id)), unchecked: open.filter((c) => replied.has(c.id)).map((c) => c.id) };
}

/**
 * The run's status, as an agent reads it. `headings`: section id to heading
 * (the build's outline), to name what a build request asks about.
 */
export function agentStatus(file: string, files: IntakeFiles, headings: Record<string, string> = {}): AgentStatus {
  const review = buildReview(files);
  const queue = buildQueue(files);
  const sep = files.dir?.includes('\\') ? '\\' : '/';
  const cover = files.state.build?.coverage;
  const round = (n: number) => Math.round(n * 10) / 10;
  const at = (...parts: string[]) => (files.dir ? [files.dir, ...parts].join(sep) : parts.join('/'));
  const waitingOf = (c: IntakeCallMeta, records: string[]) => ({
    call: c.id,
    label: c.label,
    records,
    prompt: at('calls', `${c.id}.md`),
    reply: at('replies', `${c.id}.json`),
  });
  return {
    file,
    ...(files.dir ? { dir: files.dir, report: at('report.md') } : {}),
    ...(files.state.build ? { stage: files.state.build.stage } : {}),
    ...(files.state.build?.failed.length ? { buildFailed: files.state.build.failed } : {}),
    ...(files.state.build?.converterNotes?.length ? { converterNotes: files.state.build.converterNotes } : {}),
    ...(cover ? { kept: { markdown: round(cover.markdown.percent), ...(cover.pdf ? { pdf: round(cover.pdf.percent) } : {}) } } : {}),
    ...(files.state.build && lossWaiting(files.state.build) ? { lossToAccept: true as const } : {}),
    counts: runSummary(files),
    waiting: [
      ...review.waiting.map((c) => waitingOf(c, c.records.map((r) => r.key.name))),
      ...queue.waiting.map((c) =>
        waitingOf(c, (files.state.build?.calls[c.id]?.sections ?? []).map((id) => headings[id] ?? id)),
      ),
    ],
    unchecked: [...review.unchecked.map((c) => c.id), ...queue.unchecked],
    failed: Object.entries(files.state.records)
      .filter(([, r]) => r.status === 'invalid')
      .map(([id, r]) => ({ id, name: r.key.name, ...(r.call ? { call: r.call } : {}), reason: r.reason ?? '' })),
    review: review.families
      .map((f) => {
        const open = f.items.filter(isProposal);
        return { family: f.id, label: f.label, ids: open.map((i) => i.id), held: open.filter(isHeld).map((i) => i.id) };
      })
      .filter((f) => f.ids.length),
    toFile: Object.values(files.overlay.records).filter((r) => r.native?.some((n) => !n.written)).length,
    problems: files.problems,
  };
}

/**
 * The decisions an agent's accept, reject or redo asks for: `records` (ids
 * from the status; the only way to accept a held proposal), or `family` (id
 * or words of its label), or `all`. A family or all accepts only proposals
 * "accept all" would; reject and redo take every proposal there.
 */
export function stagedFor(review: Review, op: string, args: Record<string, unknown>): Staged {
  const kind = op === 'accept' ? 'accept' : op === 'reject' ? 'reject' : op === 'redo' ? 'redo' : null;
  if (!kind) return {};
  const note = typeof args.note === 'string' ? args.note.trim() : '';
  const decision: StagedDecision =
    kind === 'accept' ? { decision: 'accept' } : kind === 'reject' ? { decision: 'reject', ...(note ? { note } : {}) } : { decision: 'redo', note: note || 'Try again.' };
  const fits = (i: ReviewItem) => allowedDecisions(i).includes(kind);
  let items: ReviewItem[];
  if (Array.isArray(args.records)) {
    const want = new Set(args.records.map(String));
    items = [...review.items.values()].filter((i) => want.has(i.id) && fits(i));
  } else {
    const fam = typeof args.family === 'string' ? args.family.trim().toLowerCase() : '';
    if (!fam && args.all !== true) return {};
    const families = fam
      ? review.families.filter((f) => f.id.toLowerCase() === fam || f.id.toLowerCase() === `kind:${fam}` || f.label.toLowerCase().includes(fam))
      : review.families;
    items = families.flatMap((f) => f.items).filter((i) => isProposal(i) && (kind !== 'accept' || !isHeld(i)));
  }
  const out: Staged = {};
  for (const i of items) out[i.id] = decision;
  return out;
}

