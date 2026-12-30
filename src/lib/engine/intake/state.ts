/**
 * engine/intake/state.ts — the intake pass's run state for one brew: which
 * records were asked about, what came back, and what the creator decided.
 * Pure. The service keeps it beside the brew (docs/intake/PIPELINE.md), so a
 * run that stops halfway picks up where it was, and a re-run asks only about
 * records that changed since.
 *
 * INTENT
 *   - A record is named the way the exporter matches side data to it
 *     (`recordKeyId`): name and source, plus class, subclass and level for
 *     features and the species for its traits.
 *   - A record is fingerprinted by `recordHash`, which ignores key order,
 *     page numbers and the record's own inline `foundry*` fields. Accepting a
 *     proposal writes Foundry side data, and that mustn't make the record
 *     look edited.
 *   - `planRun` says, for the records the gate picked, which go to the model
 *     now and which are waiting on the creator or done. A record sent in a
 *     call that never got a reply (the app closed mid-run) is sent again; a
 *     rejected one isn't, until its text changes.
 *   - A record that only goes along (`along`) is asked about with the rest of
 *     its family, or by itself when its text changed and its last answer may
 *     have held something for Foundry, or when a text changed that no other
 *     record is asked about (`unshared`). Its answer was made from the parts of
 *     the family too, so theirs counts as its text (`parts`). Whatever asks
 *     what is left to do goes by `planRun`, so nothing reads as changed that
 *     no request is made for.
 *   - Every transition returns a new state; nothing here reads or writes
 *     files or calls a model.
 */
import { isObj, type Obj } from '../../util.ts';
import type { BuildState } from '../build/types.ts';

export const INTAKE_STATE_VERSION = 1;

/** A record, as the exporter's side data names it. */
export interface IntakeRecordKey {
  /** Brew array: `spell`, `classFeature`, `raceFeature`, `monster`… */
  prop: string;
  name: string;
  source: string;
  className?: string;
  classSource?: string;
  level?: number;
  subclassShortName?: string;
  subclassSource?: string;
  raceName?: string;
  raceSource?: string;
  /** A creature's trait or action: the creature it belongs to. */
  monsterName?: string;
  monsterSource?: string;
  /** A background's feature: the background it belongs to. */
  backgroundName?: string;
  backgroundSource?: string;
  /**
   * A deterministic fix's name (`roll-header`, engine/intake/fixes.ts): the
   * fix is its own record in the run, beside the model's proposal for the
   * same brew record. Not a side-data key.
   */
  fix?: string;
}

/**
 * - `queued`: picked by the gate, not sent yet.
 * - `sent`: in a call that has no reply yet.
 * - `proposed`: the reply proposes a change that passed the checks; the
 *   creator hasn't decided.
 * - `kept`: the reply says the exporter's reading is right. Nothing to review.
 * - `invalid`: the reply for it failed the checks (or left it out).
 * - `accepted`, `rejected`: the creator's decision.
 */
export type IntakeRecordStatus =
  'queued' | 'sent' | 'proposed' | 'kept' | 'invalid' | 'accepted' | 'rejected';

/** What the second read (second-read.ts) made of a record's finished document. */
export interface SecondRead {
  verdict: 'fine' | 'small' | 'wrong';
  /** One sentence for the creator; empty when fine. */
  why: string;
  at: string;
}

export interface IntakeRecordState {
  key: IntakeRecordKey;
  /** `recordHash` of the record when it was last sent or decided. */
  hash: string;
  /** The parts of its family when it was last sent, id → hash (families.ts `READS_PARTS`), with its own text (`OWN_TEXT`). */
  parts?: Record<string, string>;
  status: IntakeRecordStatus;
  /** The call it was last sent in. */
  call?: string;
  /** When the status last changed (ISO time). */
  at: string;
  /** Why it's invalid, or why the creator rejected it. */
  reason?: string;
  /** The creator asked for it again, with this note for the model. */
  redo?: string;
  /** Its first answer failed the checks: asked again with these, once. */
  problems?: string;
  /** It was asked again after a failed answer; a second failure waits for the creator. */
  retried?: true;
  /** Hash of the side data written when it was accepted, to tell later hand edits. */
  applied?: string;
  /** The second read of this answer; gone when it's asked again. */
  second?: SecondRead;
  /** Asked again once because the second read called it wrong; wrong again waits for the creator. */
  secondFix?: true;
  /** It is asked again to correct this call's answer, which its prompt shows. */
  last?: string;
  /** The answer the second read or the creator sent back. It comes back, called wrong, when no later one passes the checks. */
  first?: { call: string; status: 'proposed' | 'kept'; second: SecondRead };
  /** Translated again from scratch, since then, or for other parts (`freshOf`): part of the request's id, or the old answer would be taken for the new one. */
  fresh?: string;
}

export interface IntakeCallState {
  id: string;
  /** The `recordKeyId`s it asked about. */
  records: string[];
  sentAt: string;
  repliedAt?: string;
  /** How it went out: `api`, `batch`, `paste`, `agent`. */
  transport?: string;
  model?: string;
  /** The provider's batch id, while a batch is out. */
  batch?: string;
}

export interface IntakeState {
  version: typeof INTAKE_STATE_VERSION;
  /** By `recordKeyId`. */
  records: Record<string, IntakeRecordState>;
  /** By call id. */
  calls: Record<string, IntakeCallState>;
  /**
   * This book's call size: about this many tokens of records per call
   * (plan.ts `callSizeOptions`), over the app's setting. Unset: the app's.
   */
  callTokens?: number;
  /** "Build New Source": this brew is being built (engine/build). Kept as is. */
  build?: BuildState;
}

export const emptyIntakeState = (): IntakeState => ({
  version: INTAKE_STATE_VERSION,
  records: {},
  calls: {},
});

// ---- identity and fingerprints ------------------------------------------

const KEY_FIELDS = [
  'prop',
  'name',
  'source',
  'className',
  'classSource',
  'level',
  'subclassShortName',
  'subclassSource',
  'raceName',
  'raceSource',
  'monsterName',
  'monsterSource',
  'backgroundName',
  'backgroundSource',
  'fix',
] as const;

/**
 * One string per record, case-insensitive, as the exporter matches side
 * data: `classFeature|channel energy|mybrew|cleric|xphb|2`.
 */
export function recordKeyId(key: IntakeRecordKey): string {
  return KEY_FIELDS.filter((f) => key[f] !== undefined && key[f] !== '')
    .map((f) => String(key[f]).toLowerCase())
    .join('|');
}

/** Top-level keys that don't change what a record says. */
const IGNORED_KEYS = new Set([
  'page',
  'otherSources',
  'reprintedAs',
  'hasFluff',
  'hasFluffImages',
  'srd',
  'srd52',
  'basicRules',
  'basicRules2024',
]);

function canonical(v: unknown): string {
  if (Array.isArray(v))
    return `[${v.map((x) => (x === undefined ? 'null' : canonical(x))).join(',')}]`;
  if (isObj(v))
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

/** FNV-1a over UTF-16 code units, 32 bits, from `seed`. */
function fnv32(s: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** 16 hex characters: two FNV-1a lanes, enough to tell an edit, not a secure hash. */
export const textHash = (s: string): string =>
  fnv32(s, 0x811c9dc5) + fnv32(s, 0x050c5d1f);

/**
 * A record's fingerprint: equal for the same content in any key order, with
 * page numbers and its inline `foundry*` fields left out.
 */
export function recordHash(record: Obj): string {
  const kept: Obj = {};
  for (const [k, v] of Object.entries(record))
    if (!IGNORED_KEYS.has(k) && !k.startsWith('foundry')) kept[k] = v;
  return textHash(canonical(kept));
}

/** Any JSON value's fingerprint (side data as written, a reading). */
export const valueHash = (v: unknown): string => textHash(canonical(v));

/**
 * A call's id: the same records at the same hashes give the same id, in any
 * order, so a reply already on disk is found again. `salt` covers what else
 * the call depends on (template version, model, a redo note). Fits a batch
 * request's `custom_id` (`^[a-zA-Z0-9_-]{1,64}$`).
 */
export function callId(
  kind: string,
  records: { id: string; hash: string }[],
  salt = '',
): string {
  const body = records
    .map((r) => `${r.id}#${r.hash}`)
    .sort()
    .join('\n');
  const prefix =
    kind
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24) || 'call';
  return `${prefix}-${textHash(`${kind}\n${salt}\n${body}`)}`;
}

// ---- planning a run -----------------------------------------------------

/** A record the gate picked, as it is in the brew now. */
export interface GatedRecord {
  key: IntakeRecordKey;
  hash: string;
  /** The parts of its family its answer is made from too, id → hash. */
  parts?: Record<string, string>;
  /** Those of `parts` no other record is asked about. */
  unshared?: string[];
  /** The family it's in; set on every record of a plan that has some going along. */
  family?: string;
  /** It's there for the rest of its family (gate.ts `parent`), not for itself. */
  along?: boolean;
}

export interface RunPlan {
  /** To send now: new, changed, never answered, failed, or asked again. */
  send: GatedRecord[];
  /** Waiting on the creator's decision. */
  review: string[];
  /** Nothing to do: kept, accepted or rejected, unchanged since. */
  done: string[];
  /** Accepted earlier, but the record changed since: its side data may be out of date. */
  stale: string[];
}

/**
 * Whether the last answer about a record put something in Foundry, or may have.
 * An answer that changes something is only ever `proposed` or `accepted`; a
 * `kept` or `rejected` one leaves nothing there. One that failed, or hasn't
 * come, can't be told, so it counts.
 */
export const mayHoldSomething = (s: IntakeRecordState | undefined): boolean => !!s && s.status !== 'kept' && s.status !== 'rejected';

const partsMoved = (s: IntakeRecordState, g: GatedRecord): boolean => !!s.parts && !!g.parts && canonical(s.parts) !== canonical(g.parts);

/** Whether a text only this record is asked about is another, or new. One that's gone says nothing any more. */
const unsharedMoved = (s: IntakeRecordState | undefined, g: GatedRecord): boolean =>
  !!s?.parts && !!g.unshared?.some((id) => s.parts![id] !== g.parts?.[id]);

/** Whether a record's text, or its parts', is another than the one last asked about. */
export const textMoved = (s: IntakeRecordState, g: GatedRecord): boolean => s.hash !== g.hash || partsMoved(s, g);

/**
 * The `fresh` of a request about it now. Another text's isn't carried over:
 * `markSent` keeps what this says, so a plan made again before the answer has
 * the same id. An own record gets one from its parts, which its hash leaves out.
 */
export const freshOf = (s: IntakeRecordState, g: GatedRecord | undefined): string | undefined =>
  !g || !textMoved(s, g) ? s.fresh : g.parts && valueHash(g.parts);

/**
 * `answered`: calls with a reply on disk not checked yet; their records
 * wait for the check rather than going out again (a re-plan at a new call
 * size would otherwise split them into new calls and lose the reply).
 */
export function planRun(state: IntakeState, gated: GatedRecord[], answered?: ReadonlySet<string>): RunPlan {
  const plan: RunPlan = { send: [], review: [], done: [], stale: [] };
  for (const g of gated) {
    const id = recordKeyId(g.key);
    const s = state.records[id];
    if (!s) {
      plan.send.push(g);
      continue;
    }
    if (textMoved(s, g)) {
      if (s.status === 'accepted') plan.stale.push(id);
      plan.send.push(g);
      continue;
    }
    // One sent again already (its note is kept until the answer comes) is under way.
    if (s.redo !== undefined && s.status !== 'sent') {
      plan.send.push(g);
      continue;
    }
    switch (s.status) {
      case 'proposed':
        plan.review.push(id);
        break;
      case 'kept':
      case 'accepted':
      case 'rejected':
        plan.done.push(id);
        break;
      case 'invalid':
        // Asked again once already: the creator decides (redo or reject).
        if (s.retried && !s.problems) plan.done.push(id);
        else plan.send.push(g);
        break;
      case 'sent':
        // A reply that arrived but wasn't recorded is still found by its call id.
        if (s.call && (state.calls[s.call]?.repliedAt || answered?.has(s.call))) plan.done.push(id);
        else plan.send.push(g);
        break;
      default:
        plan.send.push(g);
    }
  }
  // One that goes along has nothing to ask by itself, unless what its last answer made is out of date, or nobody else reads what changed.
  const asked = new Set(plan.send.filter((g) => !g.along).map((g) => g.family));
  const waits = (g: GatedRecord) => {
    const s = state.records[recordKeyId(g.key)];
    return !!g.along && !asked.has(g.family) && s?.redo === undefined && !mayHoldSomething(s) && !unsharedMoved(s, g);
  };
  plan.done.push(...plan.send.filter(waits).map((g) => recordKeyId(g.key)));
  plan.send = plan.send.filter((g) => !waits(g));
  return plan;
}

/** Records the state knows that the brew no longer has (deleted or renamed). */
export function orphanRecords(state: IntakeState, current: string[]): string[] {
  const have = new Set(current);
  return Object.keys(state.records).filter((id) => !have.has(id));
}

// ---- transitions ----------------------------------------------------------

const withRecord = (
  state: IntakeState,
  id: string,
  rec: IntakeRecordState,
): IntakeState => ({ ...state, records: { ...state.records, [id]: rec } });

/** The retry a record carries on, while its text is the same; changed text starts afresh. */
const retryOf = (prev: IntakeRecordState | undefined, r: GatedRecord): Pick<IntakeRecordState, 'problems' | 'retried' | 'secondFix' | 'last' | 'first' | 'fresh'> => {
  if (!prev) return {};
  const fresh = freshOf(prev, r);
  return {
    ...(textMoved(prev, r)
      ? {}
      : {
          ...(prev.problems ? { problems: prev.problems } : {}),
          ...(prev.retried ? { retried: true as const } : {}),
          ...(prev.secondFix ? { secondFix: true as const } : {}),
          ...(prev.last ? { last: prev.last } : {}),
          ...(prev.first ? { first: prev.first } : {}),
        }),
    ...(fresh ? { fresh } : {}),
  };
};

/** The call whose answer a record has, to show the model when it is asked to correct it. */
const answered = (rec: IntakeRecordState): Pick<IntakeRecordState, 'last'> =>
  rec.call && !['queued', 'sent'].includes(rec.status) ? { last: rec.call } : rec.last ? { last: rec.last } : {};

/** Records queued by the gate (new ones, or ones whose text changed). */
export function markQueued(
  state: IntakeState,
  records: GatedRecord[],
  at: string,
): IntakeState {
  let out = state;
  for (const r of records) {
    const id = recordKeyId(r.key);
    const prev = out.records[id];
    out = withRecord(out, id, {
      ...(prev?.applied ? { applied: prev.applied } : {}),
      ...(prev?.redo !== undefined ? { redo: prev.redo } : {}),
      ...retryOf(prev, r),
      key: r.key,
      hash: r.hash,
      ...(r.parts ? { parts: r.parts } : {}),
      status: 'queued',
      at,
    });
  }
  return out;
}

/** A call went out with these records. */
export function markSent(
  state: IntakeState,
  call: Omit<IntakeCallState, 'records' | 'repliedAt'>,
  records: GatedRecord[],
): IntakeState {
  let out: IntakeState = {
    ...state,
    calls: {
      ...state.calls,
      [call.id]: { ...call, records: records.map((r) => recordKeyId(r.key)) },
    },
  };
  for (const r of records) {
    const id = recordKeyId(r.key);
    const prev = out.records[id];
    out = withRecord(out, id, {
      ...(prev?.applied ? { applied: prev.applied } : {}),
      // Kept until the reply comes, so a lost call is asked again with it.
      ...(prev?.redo !== undefined ? { redo: prev.redo } : {}),
      ...retryOf(prev, r),
      key: r.key,
      hash: r.hash,
      ...(r.parts ? { parts: r.parts } : {}),
      status: 'sent',
      call: call.id,
      at: call.sentAt,
    });
  }
  return out;
}

/** What the checks made of one record's part of a reply. */
export interface ReplyOutcome {
  id: string;
  outcome: 'change' | 'keep' | 'invalid';
  reason?: string;
}

/**
 * A call's reply, checked. A record the call asked about that the reply
 * left out is invalid. A record that has since moved to another call is
 * left alone.
 */
export function markReplied(
  state: IntakeState,
  id: string,
  outcomes: ReplyOutcome[],
  at: string,
): IntakeState {
  const call = state.calls[id];
  if (!call) return state;
  let out: IntakeState = {
    ...state,
    calls: {
      ...state.calls,
      [id]: { ...call, repliedAt: at, batch: undefined },
    },
  };
  const byId = new Map(outcomes.map((o) => [o.id, o]));
  for (const rid of call.records) {
    const rec = out.records[rid];
    if (!rec || rec.call !== id) continue;
    const o = byId.get(rid);
    const status: IntakeRecordStatus = !o
      ? 'invalid'
      : o.outcome === 'change'
        ? 'proposed'
        : o.outcome === 'keep'
          ? 'kept'
          : 'invalid';
    const reason = !o ? 'the reply left it out' : o.reason;
    const { reason: _r, redo: _d, problems: _p, last: _l, first, ...rest } = rec;
    // A first failure is asked again with what failed, as the build's own requests are.
    const retry = status === 'invalid' && !rec.retried;
    // No correction passed: the answer it was to correct is better than none.
    if (status === 'invalid' && !retry && first) {
      out = withRecord(out, rid, { ...rest, status: first.status, call: first.call, second: first.second, at });
      continue;
    }
    out = withRecord(out, rid, {
      ...rest,
      status,
      at,
      ...(status === 'invalid' && reason ? { reason } : {}),
      ...(retry
        ? {
            problems: reason ?? 'the answer failed the checks',
            retried: true as const,
            last: id,
            // What was asked for still stands.
            ...(rec.redo !== undefined ? { redo: rec.redo } : {}),
            ...(first ? { first } : {}),
          }
        : {}),
    });
  }
  return out;
}

/**
 * Go on without a request that gets no answer. An answer it was to correct
 * comes back, still called wrong; a record with none stays queued, so Send to
 * Foundry offers it again. Forgotten, one that goes along would never be asked
 * by itself, and an earlier answer in use would pass for one to its text now.
 */
export function dropCall(state: IntakeState, id: string, at: string): IntakeState {
  const records = Object.fromEntries(
    Object.entries(state.records).map(([rid, rec]): [string, IntakeRecordState] => {
      if (rec.call !== id || rec.status !== 'sent') return [rid, rec];
      const { redo: _d, problems: _p, last: _l, first, ...rest } = rec;
      if (first) return [rid, { ...rest, status: first.status, call: first.call, second: first.second, at }];
      return [rid, { key: rec.key, hash: '', status: 'queued', at, ...(rec.applied ? { applied: rec.applied } : {}) }];
    }),
  );
  return { ...state, records };
}

/**
 * The creator's decision on a proposal (or on an invalid reply, which can
 * only be rejected). `applied` is the hash of the side data written.
 */
export function decide(
  state: IntakeState,
  id: string,
  decision: 'accepted' | 'rejected',
  at: string,
  opts: { reason?: string; applied?: string } = {},
): IntakeState {
  const rec = state.records[id];
  if (!rec) return state;
  const allowed =
    rec.status === 'proposed' ||
    (rec.status === 'invalid' && decision === 'rejected');
  if (!allowed) return state;
  const { reason: _r, ...rest } = rec;
  return withRecord(state, id, {
    ...rest,
    status: decision,
    at,
    ...(opts.reason ? { reason: opts.reason } : {}),
    ...(decision === 'accepted' && opts.applied
      ? { applied: opts.applied }
      : {}),
  });
}

/** Why an answer is back after the creator asked for another. */
const CAME_BACK = "Your change couldn't be made: two new answers failed the checks. This is the answer from before.";

/** The creator wants a record asked about again, with a note for the model. The answer it has comes back when no new one passes. */
export function requestRedo(
  state: IntakeState,
  id: string,
  note: string,
  at: string,
): IntakeState {
  const rec = state.records[id];
  if (!rec) return state;
  const { retried: _r, ...rest } = rec;
  const had = rec.call && ['proposed', 'accepted', 'kept'].includes(rec.status) ? rec.call : undefined;
  return withRecord(state, id, {
    ...rest,
    ...answered(rec),
    redo: note,
    at,
    ...(had
      ? { first: { call: had, status: rec.status === 'kept' ? ('kept' as const) : ('proposed' as const), second: { verdict: 'wrong' as const, why: CAME_BACK, at } } }
      : {}),
  });
}

const STARTED_OVER = 'Two new translations failed the checks. This is the one from before.';

/**
 * Ask about these again as if for the first time: no note, and the answer they
 * have isn't shown. It stays in use, and comes back when no new one passes.
 * One never answered, or under way, is asked anyway.
 */
export function requestFresh(state: IntakeState, ids: Iterable<string>, at: string): IntakeState {
  let out = state;
  for (const id of ids) {
    const rec = out.records[id];
    if (!rec || rec.status === 'queued' || rec.status === 'sent') continue;
    const { key, hash, parts, status, call, applied, first } = rec;
    const had =
      call && (status === 'proposed' || status === 'accepted' || status === 'kept')
        ? { call, status: status === 'kept' ? ('kept' as const) : ('proposed' as const) }
        : first;
    out = withRecord(out, id, {
      key,
      hash,
      ...(parts ? { parts } : {}),
      status,
      ...(call ? { call } : {}),
      ...(applied ? { applied } : {}),
      redo: '',
      fresh: at,
      at,
      ...(had ? { first: { call: had.call, status: had.status, second: { verdict: 'wrong', why: STARTED_OVER, at } } } : {}),
    });
  }
  return out;
}

/**
 * The second read's verdicts recorded. A record called wrong for the first
 * time is asked again with why (`note` makes the redo note from it). One
 * accepted before stays in use until a new answer passes; still wrong, it
 * waits for the creator like any other.
 */
export function markSecondRead(
  state: IntakeState,
  reads: ReadonlyMap<string, SecondRead>,
  note: (why: string) => string,
): IntakeState {
  let out = state;
  for (const [id, second] of reads) {
    const rec = out.records[id];
    if (!rec || (rec.status !== 'proposed' && rec.status !== 'kept' && rec.status !== 'accepted')) continue;
    const wrong = second.verdict === 'wrong';
    const again = wrong && !rec.secondFix;
    const status = rec.status === 'accepted' ? ('proposed' as const) : rec.status;
    out = withRecord(out, id, {
      ...rec,
      ...(wrong && !again ? { status } : {}),
      second,
      ...(again
        ? {
            // The correction may fail a check once of its own, whatever happened before.
            retried: undefined,
            secondFix: true as const,
            redo: note(second.why),
            ...answered(rec),
            ...(rec.call ? { first: { call: rec.call, status, second } } : {}),
          }
        : {}),
    });
  }
  return out;
}

/**
 * The creator's note for a record about to be planned: kept as a redo note,
 * so the gate picks it and its prompt carries the note. A record never asked
 * about is queued with no hash, so the plan sends it.
 */
export function noteRecord(
  state: IntakeState,
  key: IntakeRecordKey,
  note: string,
  at: string,
): IntakeState {
  const id = recordKeyId(key);
  const rec = state.records[id];
  return withRecord(state, id, rec ? { ...rec, ...answered(rec), redo: note, at } : { key, hash: '', status: 'queued', at, redo: note });
}

// ---- reading and writing --------------------------------------------------

const STATUSES = new Set<IntakeRecordStatus>([
  'queued',
  'sent',
  'proposed',
  'kept',
  'invalid',
  'accepted',
  'rejected',
]);

function readKey(v: unknown): IntakeRecordKey | null {
  if (!isObj(v)) return null;
  if (typeof v.prop !== 'string' || typeof v.name !== 'string') return null;
  if (typeof v.source !== 'string') return null;
  const key: IntakeRecordKey = { prop: v.prop, name: v.name, source: v.source };
  for (const f of KEY_FIELDS.slice(3)) {
    const x = v[f];
    if (f === 'level' ? typeof x === 'number' : typeof x === 'string')
      (key as unknown as Obj)[f] = x;
  }
  return key;
}

const VERDICTS = new Set(['fine', 'small', 'wrong']);

const readSecond = (v: unknown): SecondRead | undefined =>
  isObj(v) && VERDICTS.has(String(v.verdict)) && typeof v.at === 'string'
    ? { verdict: v.verdict as SecondRead['verdict'], why: typeof v.why === 'string' ? v.why : '', at: v.at }
    : undefined;

/**
 * Read a state file. Entries it can't read are dropped with a problem each,
 * rather than losing the whole file. `unread`: nothing of it could be read, as
 * it's damaged or of another version; the state is an empty one then.
 */
export function parseIntakeState(text: string): {
  state: IntakeState;
  problems: string[];
  unread?: true;
} {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return {
      state: emptyIntakeState(),
      problems: [`not JSON: ${(e as Error).message}`],
      unread: true,
    };
  }
  if (!isObj(raw) || raw.version !== INTAKE_STATE_VERSION)
    return {
      state: emptyIntakeState(),
      problems: [
        `version ${isObj(raw) ? String(raw.version) : '?'} isn't one this app reads (${INTAKE_STATE_VERSION})`,
      ],
      unread: true,
    };
  const state = emptyIntakeState();
  for (const r of Array.isArray(raw.records) ? raw.records : []) {
    const key = isObj(r) ? readKey(r.key) : null;
    if (
      !isObj(r) ||
      !key ||
      typeof r.hash !== 'string' ||
      !STATUSES.has(r.status as IntakeRecordStatus) ||
      typeof r.at !== 'string'
    ) {
      problems.push(
        `a record entry it can't read: ${JSON.stringify(r).slice(0, 120)}`,
      );
      continue;
    }
    const rec: IntakeRecordState = {
      key,
      hash: r.hash,
      status: r.status as IntakeRecordStatus,
      at: r.at,
    };
    for (const f of ['call', 'reason', 'redo', 'problems', 'applied', 'last', 'fresh'] as const)
      if (typeof r[f] === 'string') rec[f] = r[f] as string;
    if (isObj(r.parts)) rec.parts = Object.fromEntries(Object.entries(r.parts).filter((x): x is [string, string] => typeof x[1] === 'string'));
    if (r.retried === true) rec.retried = true;
    if (r.secondFix === true) rec.secondFix = true;
    const second = readSecond(r.second);
    if (second) rec.second = second;
    const first = isObj(r.first) ? r.first : {};
    const called = readSecond(first.second);
    if (called && typeof first.call === 'string' && (first.status === 'proposed' || first.status === 'kept'))
      rec.first = { call: first.call, status: first.status, second: called };
    state.records[recordKeyId(key)] = rec;
  }
  for (const c of Array.isArray(raw.calls) ? raw.calls : []) {
    if (
      !isObj(c) ||
      typeof c.id !== 'string' ||
      typeof c.sentAt !== 'string' ||
      !Array.isArray(c.records)
    ) {
      problems.push(
        `a call entry it can't read: ${JSON.stringify(c).slice(0, 120)}`,
      );
      continue;
    }
    const call: IntakeCallState = {
      id: c.id,
      records: c.records.filter((x): x is string => typeof x === 'string'),
      sentAt: c.sentAt,
    };
    for (const f of ['repliedAt', 'transport', 'model', 'batch'] as const)
      if (typeof c[f] === 'string') call[f] = c[f] as string;
    state.calls[call.id] = call;
  }
  if (typeof raw.callTokens === 'number' && raw.callTokens > 0) state.callTokens = raw.callTokens;
  if (raw.build !== undefined) {
    const b = raw.build;
    // A hand-edited file may lack the lists: empty ones, so nothing reading them throws.
    if (isObj(b) && typeof b.stage === 'string' && isObj(b.source))
      state.build = {
        ...b,
        calls: isObj(b.calls) ? b.calls : {},
        types: isObj(b.types) ? b.types : {},
        failed: Array.isArray(b.failed) ? b.failed : [],
      } as unknown as BuildState;
    else problems.push(`a build section it can't read: ${JSON.stringify(raw.build).slice(0, 120)}`);
  }
  return { state, problems };
}

/** `v`'s fields in `order`, the unset ones left out. */
function ordered<T extends object>(
  v: T,
  order: readonly (keyof T)[],
): Partial<T> {
  const out: Partial<T> = {};
  for (const k of order) if (v[k] !== undefined) out[k] = v[k];
  return out;
}

const RECORD_ORDER = [
  'key',
  'hash',
  'parts',
  'status',
  'at',
  'call',
  'reason',
  'redo',
  'problems',
  'retried',
  'applied',
  'second',
  'secondFix',
  'last',
  'fresh',
  'first',
] as const;
const CALL_ORDER = [
  'id',
  'records',
  'sentAt',
  'repliedAt',
  'transport',
  'model',
  'batch',
] as const;

/**
 * The file's text: records and calls as sorted lists with their fields in a
 * fixed order, so the same state always writes the same text and diffs stay
 * small.
 */
export function intakeStateText(state: IntakeState): string {
  const records = Object.keys(state.records)
    .sort()
    .map((id) => {
      const r = state.records[id];
      return ordered({ ...r, key: ordered(r.key, KEY_FIELDS) }, RECORD_ORDER);
    });
  const calls = Object.keys(state.calls)
    .sort()
    .map((id) => ordered(state.calls[id], CALL_ORDER));
  return `${JSON.stringify({ version: state.version, ...(state.callTokens ? { callTokens: state.callTokens } : {}), ...(state.build ? { build: state.build } : {}), records, calls }, null, 2)}\n`;
}
