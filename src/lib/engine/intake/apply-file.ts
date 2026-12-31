/**
 * engine/intake/apply-file.ts — "apply to file": write the 5etools half of
 * accepted proposals (their native edits: proficiencies, resistances, a
 * table's roll header…) into the creator's brew JSON, at the creator's
 * choice (2026-12-15, PIPELINE.md "Still open").
 *
 * INTENT
 *   - The overlay stays the record of what was accepted, and still carries
 *     the Foundry half (side data) to export. Each native edit written here
 *     gets `written` (overlay.ts), so export and deploy stop applying it and
 *     a later hand edit of that field in the file wins.
 *   - Only the native edits the overlay applies (`nativeApplies`), on the
 *     records the overlay finds (`findRecord`); an edit whose value is in
 *     the file already is only marked.
 *   - The file stays schema-valid: each changed record is checked against
 *     the brew schema (the validator the checks use); a record whose edits
 *     would add a schema error is left out, with the messages.
 *   - Records' other fields and key order stay as they are, and so does
 *     every line the edits don't touch: when the file is laid out as
 *     JSON.stringify with its indent lays it out (5etools files are, with
 *     `\uXXXX` escapes), only the changed lines are replaced; a new field
 *     goes at the end of its record. Otherwise the file is written back
 *     whole with its own indent and line endings, and `reformatted` says
 *     so.
 *   - Writing changes the records' text, so the state's hashes (and the
 *     overlay's) for those records move to the new text (`movedHashes`): the
 *     run doesn't see its own write as an edit. "Update in Foundry" moves them
 *     the same way when it writes a value into the file.
 * Pure: the caller backs up and writes (services/intake-service.ts
 * `writeIntakeToFile`, scripts/intake.ts `apply-to-file`).
 */
import { isObj, type Obj } from '../../util.ts';
import { ownTextHash } from './families.ts';
import { fixBaseId } from './fixes.ts';
import { findRecord, nativeApplies, type IntakeOverlay, type OverlayRecord } from './overlay.ts';
import { getPath, onlyForFoundry, setPath } from './reply.ts';
import { recordHash, recordKeyId, textHash, valueHash, type IntakeRecordKey, type IntakeState } from './state.ts';

/** Props whose records sit inside another record: the overlay sets no native fields on them. */
const PARTS = new Set(['trait', 'action', 'bonus', 'reaction', 'legendary', 'mythic', 'raceFeature', 'backgroundFeature']);

export interface FileEdit {
  field: string;
  before: unknown;
  after: unknown;
}

export interface FileRecordChange {
  /** The brew record's id (without a fix's name). */
  id: string;
  key: IntakeRecordKey;
  /** The overlay records whose edits these are. */
  from: string[];
  edits: FileEdit[];
}

export interface FileWritePlan {
  /** The file's new text; equal to the old when nothing is written. */
  text: string;
  /** Something to write into the file. */
  changed: boolean;
  /** What changes, by brew record. */
  records: FileRecordChange[];
  /** Overlay records whose edits are in the file already: only marked written. */
  already: string[];
  /** Edits newly marked written (those written now, and those found in the file already). */
  marked: number;
  /** Overlay records left out, and why (not in the file, the header moved, a schema error). */
  skipped: { id: string; reason: string }[];
  /** The overlay with every written (or already there) edit marked. */
  overlay: IntakeOverlay;
  /** The state with the changed records' hashes moved to their new text. */
  state: IntakeState;
  /** Per changed record: its JSON before and after, as diff lines (`- `, `+ `, `  `). */
  diff: string[];
  /** Writing the file back changes formatting beyond the edits (its own isn't JSON.stringify's). */
  reformatted: boolean;
}

/**
 * The file's indent, line ending, final newline, and whether it writes
 * every non-ASCII character as `\uXXXX` (as 5etools' own files do), to
 * write it back the same way.
 */
export function fileStyle(text: string): { indent: string | number | undefined; eol: string; final: boolean; ascii: boolean } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const m = /\n([ \t]+)\S/.exec(text);
  const indent = !m ? undefined : m[1].startsWith('\t') ? '\t' : m[1].length;
  const raw = (text.match(/[^\x00-\x7f]/g) ?? []).length;
  const escaped = (text.match(/\\u(?:00[89a-fA-F][0-9a-fA-F]|0[1-9a-fA-F][0-9a-fA-F]{2}|[1-9a-fA-F][0-9a-fA-F]{3})/g) ?? []).length;
  return { indent, eol, final: /\n$/.test(text), ascii: escaped > raw };
}

function serialize(doc: unknown, style: ReturnType<typeof fileStyle>): string {
  let body = JSON.stringify(doc, null, style.indent);
  if (style.ascii) body = body.replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return (style.eol === '\n' ? body : body.replace(/\n/g, style.eol)) + (style.final ? style.eol : '');
}

const same = (a: unknown, b: unknown) => valueHash(a ?? null) === valueHash(b ?? null);

/** An LCS line diff: each line kept (with its place in `x`), removed, or added. */
export function lineOps(x: string[], y: string[]): { op: ' ' | '-' | '+'; line: string; at?: number }[] {
  type Op = { op: ' ' | '-' | '+'; line: string; at?: number };
  // The common start and end first: a big record changed in a few places.
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  let tail = 0;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  const same = (from: number, to: number): Op[] => x.slice(from, to).map((line, k) => ({ op: ' ', line, at: from + k }));
  const mid = (ops: Op[]): Op[] => [...same(0, head), ...ops, ...same(x.length - tail, x.length)];
  const xs = x.slice(head, x.length - tail);
  const ys = y.slice(head, y.length - tail);
  const n = xs.length;
  const m = ys.length;
  if (n * m > 4_000_000) {
    // Too big to align: line for line when the counts match (values replaced), else all out, all in.
    if (n === m)
      return mid(xs.flatMap((line, k): Op[] => (line === ys[k] ? [{ op: ' ', line, at: head + k }] : [{ op: '-', line, at: head + k }, { op: '+', line: ys[k] }])));
    return mid([...xs.map((line, k): Op => ({ op: '-', line, at: head + k })), ...ys.map((line): Op => ({ op: '+', line }))]);
  }
  return mid(lcsOps(xs, ys).map((o) => (o.at === undefined ? o : { ...o, at: o.at + head })));
}

function lcsOps(x: string[], y: string[]): { op: ' ' | '-' | '+'; line: string; at?: number }[] {
  const n = x.length;
  const m = y.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const ops: { op: ' ' | '-' | '+'; line: string; at?: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) {
      ops.push({ op: ' ', line: x[i], at: i++ });
      j++;
    } else if (i < n && (j >= m || lcs[i + 1][j] >= lcs[i][j + 1])) ops.push({ op: '-', line: x[i], at: i++ });
    else ops.push({ op: '+', line: y[j++] });
  }
  return ops;
}

/** A small line diff (LCS) of two texts, changed lines with one line of context. */
export function lineDiff(a: string, b: string, context = 1): string[] {
  const ops = lineOps(a.split('\n'), b.split('\n'));
  const keep = ops.map((o, k) => o.op !== ' ' || ops.slice(Math.max(0, k - context), k + context + 1).some((p) => p.op !== ' '));
  const out: string[] = [];
  ops.forEach((o, k) => {
    if (keep[k]) out.push(`${o.op} ${o.line}`);
    else if (keep[k - 1]) out.push('  …');
  });
  return out;
}

/** `\uXXXX` escapes read back, so a line as written and as JSON.stringify writes it compare equal. */
const unescaped = (line: string) => line.replace(/\\u([0-9a-fA-F]{4})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));

/**
 * The file's text with only the changed records' changed lines replaced:
 * every other line exactly as the file had it (its escapes, its own
 * spellings of strings). Null when the file isn't laid out line for line as
 * JSON.stringify with its indent would (then the caller writes it whole).
 */
function spliceRecords(
  clean: string,
  before: Obj,
  after: Obj,
  changed: { prop: string; index: number }[],
  style: ReturnType<typeof fileStyle>,
): string | null {
  if (style.indent === undefined) return null;
  const flat = { ...style, ascii: false, eol: '\n', final: false };
  const orig = clean.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const base = serialize(before, flat).split('\n');
  if (orig.length !== base.length || orig.some((l, i) => l !== base[i] && unescaped(l) !== unescaped(base[i]))) return null;
  const mark = (k: number) => `\u0000hbm-record-${k}`;
  const holed = structuredClone(before);
  changed.forEach((c, k) => ((holed[c.prop] as unknown[])[c.index] = mark(k)));
  const out: string[] = [];
  let at = 0;
  for (const line of serialize(holed, flat).split('\n')) {
    const k = changed.findIndex((_c, n) => line.includes(JSON.stringify(mark(n))));
    if (k < 0) {
      out.push(orig[at++]);
      continue;
    }
    const c = changed[k];
    const prefix = /^\s*/.exec(line)![0];
    const comma = line.trimEnd().endsWith(',') ? ',' : '';
    const was = serialize((before[c.prop] as unknown[])[c.index], flat).split('\n');
    const now = serialize((after[c.prop] as unknown[])[c.index], flat).split('\n');
    const ops = lineOps(was, now);
    let left = now.length;
    for (const o of ops) {
      if (o.op === '-') continue;
      left--;
      if (o.op === ' ') out.push(orig[at + o.at!]);
      else {
        let l = prefix + o.line + (left === 0 ? comma : '');
        if (style.ascii) l = l.replace(/[\u0080-\uffff]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
        out.push(l);
      }
    }
    at += was.length;
  }
  if (at !== orig.length) return null;
  const body = out.join(style.eol);
  return body + (style.final ? style.eol : '');
}

/** The hashes of a record's own text and of each named text in it, in their order: a fix can write in any of them. */
function textsIn(prop: string, rec: Obj): string[] {
  const named = (v: unknown): string[] =>
    Array.isArray(v) ? v.flatMap(named) : isObj(v) ? [...(typeof v.name === 'string' ? [recordHash(v)] : []), ...named(v.entries)] : [];
  return [ownTextHash(prop, rec), ...named(rec.entries)];
}

/** A brew record whose text the app itself changed: its hashes before and after. */
export interface MovedRecord {
  id: string;
  before: string;
  after: string;
  /** Of its own text and each named text in it, by the hash before. */
  texts: Record<string, string>;
}

export function movedRecord(key: IntakeRecordKey, before: Obj, after: Obj): MovedRecord {
  const now = textsIn(key.prop, after);
  return {
    id: recordKeyId(key),
    before: recordHash(before),
    after: recordHash(after),
    texts: Object.fromEntries(textsIn(key.prop, before).map((h, i) => [h, now[i]])),
  };
}

/** The overlay and state with those records' hashes moved: only those that matched the old text, so one that read as edited still does. */
export function movedHashes(
  overlay: IntakeOverlay,
  state: IntakeState,
  all: readonly MovedRecord[],
): { overlay: IntakeOverlay; state: IntakeState } {
  const moved = new Map(all.map((m) => [m.id, m]));
  if (!moved.size) return { overlay, state };
  const recs = { ...state.records };
  for (const [id, s] of Object.entries(recs)) {
    const m = moved.get(fixBaseId(s.key));
    if (m && s.hash === m.before) recs[id] = { ...s, hash: m.after };
    // The same for the parts an own record's answer was made from: records of their own, or texts in it.
    const now = (part: string, hash: string) => (moved.get(part)?.before === hash ? moved.get(part)!.after : (m?.texts[hash] ?? hash));
    if (Object.entries(s.parts ?? {}).some(([part, hash]) => now(part, hash) !== hash))
      recs[id] = { ...recs[id], parts: Object.fromEntries(Object.entries(s.parts!).map(([part, hash]) => [part, now(part, hash)])) };
  }
  const records = Object.entries(overlay.records).map(([id, r]) => {
    const m = moved.get(fixBaseId(r.key));
    return [id, m && r.hash === m.before ? { ...r, hash: m.after } : r] as const;
  });
  return { state: { ...state, records: recs }, overlay: { ...overlay, records: Object.fromEntries(records) } };
}

/**
 * What "apply to file" would write: the accepted native edits not yet
 * written (of the overlay records in `ids`, or all), checked against the
 * schema per record, as the file's new text, with the overlay and state
 * updated. Nothing is written here.
 */
export function planFileWrite(
  text: string,
  overlay: IntakeOverlay,
  state: IntakeState,
  opts: { at: string; validate?: (doc: Obj) => string[]; ids?: readonly string[] },
): FileWritePlan {
  const clean = text.replace(/^﻿/, '');
  const brew = JSON.parse(clean) as Obj;
  if (!isObj(brew)) throw new Error('The file is not a JSON object.');
  const style = fileStyle(clean);
  const reformatted = serialize(JSON.parse(clean), style) !== clean;
  const changedAt: { prop: string; index: number }[] = [];
  const next: IntakeOverlay = structuredClone(overlay);
  const skipped: FileWritePlan['skipped'] = [];
  const already: string[] = [];
  const want = opts.ids ? new Set(opts.ids) : null;

  // The edits to make, by brew record (a record may have the model's edits and a fix's).
  interface Group {
    rec: Obj;
    key: IntakeRecordKey;
    edits: { r: OverlayRecord; n: number }[];
    marks: { r: OverlayRecord; n: number }[];
  }
  const groups = new Map<string, Group>();
  for (const id of Object.keys(next.records).sort()) {
    if (want && !want.has(id)) continue;
    const r = next.records[id];
    const open = (r.native ?? []).map((n, i) => ({ n, i })).filter(({ n }) => !n.written && !onlyForFoundry(r.key.prop, n));
    if (!open.length) continue;
    if (PARTS.has(r.key.prop)) {
      skipped.push({ id, reason: "its fields aren't written: it's part of another record" });
      continue;
    }
    const rec = findRecord(brew, r.key);
    if (!rec) {
      skipped.push({ id, reason: 'the file no longer has this record' });
      continue;
    }
    const base = fixBaseId(r.key);
    const g = groups.get(base) ?? { rec, key: { ...r.key, fix: undefined }, edits: [], marks: [] };
    delete g.key.fix;
    groups.set(base, g);
    let pending = 0;
    let conflict = '';
    for (const { n, i } of open) {
      const cur = getPath(rec, n.field);
      const gone = cur === undefined && Array.isArray(n.value) && !n.value.length;
      if (gone || same(cur, n.value)) g.marks.push({ r, n: i });
      else if (nativeApplies(rec, n)) {
        g.edits.push({ r, n: i });
        pending++;
      } else conflict ||= `${n.field} isn't "${String(n.from)}" any more`;
    }
    if (conflict) skipped.push({ id, reason: conflict });
    if (!pending && !conflict) already.push(id);
  }

  const records: FileRecordChange[] = [];
  const diff: string[] = [];
  let marked = 0;
  const moved: MovedRecord[] = [];
  for (const [base, g] of groups) {
    for (const { r, n } of g.marks) {
      r.native![n].written = opts.at;
      marked++;
    }
    if (!g.edits.length) continue;
    const before = structuredClone(g.rec);
    const after = structuredClone(g.rec);
    for (const { r, n } of g.edits) setPath(after, r.native![n].field, structuredClone(r.native![n].value));
    if (opts.validate) {
      const meta = isObj(brew._meta) ? brew._meta : {};
      const old = new Set(opts.validate({ _meta: meta, [g.key.prop]: [before] }));
      const added = opts.validate({ _meta: meta, [g.key.prop]: [after] }).filter((m) => !old.has(m));
      if (added.length) {
        for (const id of new Set(g.edits.map((e) => e.r.id)))
          skipped.push({ id, reason: `the brew schema would reject it: ${added.slice(0, 3).join('; ')}` });
        continue;
      }
    }
    // In place, so the record keeps its place and its keys their order.
    const edits: FileEdit[] = [];
    for (const { r, n } of g.edits) {
      const e = r.native![n];
      edits.push({ field: e.field, before: structuredClone(getPath(g.rec, e.field)), after: e.value });
      setPath(g.rec, e.field, structuredClone(e.value));
      e.written = opts.at;
      marked++;
    }
    records.push({ id: base, key: g.key, from: [...new Set(g.edits.map((e) => e.r.id))], edits });
    changedAt.push({ prop: g.key.prop, index: (brew[g.key.prop] as unknown[]).indexOf(g.rec) });
    moved.push(movedRecord(g.key, before, g.rec));
    diff.push(`@@ ${g.key.name} (${g.key.prop})`, ...lineDiff(serialize(before, { ...style, final: false, eol: '\n' }), serialize(g.rec, { ...style, final: false, eol: '\n' })));
  }

  // The run shouldn't see its own write as an edit: hashes that matched the old text move to the new.
  const kept = movedHashes(next, state, moved);
  const changed = records.length > 0;
  // Only the changed lines, every other line as the file has it; else the whole file written back.
  const spliced = changed ? spliceRecords(clean, JSON.parse(clean) as Obj, brew, changedAt, style) : null;
  return {
    text: changed ? (text.startsWith('\uFEFF') ? '\uFEFF' : '') + (spliced ?? serialize(brew, style)) : text,
    changed,
    records,
    already,
    marked,
    skipped,
    overlay: kept.overlay,
    state: kept.state,
    diff,
    reformatted: changed && !spliced && reformatted,
  };
}

// ---- undoing a write ----------------------------------------------------------------

/** A write's backup folder in `backups/`: `<stamp>-to-file`. */
export const TO_FILE_SUFFIX = '-to-file';

/** What a write records beside its backup (`written.json`): the file written, and its text's hash then. */
export interface WrittenRecord {
  path: string;
  hash: string;
  at: string;
}

/** The hash a write records of the text it wrote. */
export const writtenHash = (text: string): string => textHash(text);

/**
 * The newest backup "Undo last apply" restores (2026-12-15): an
 * accept/reject's (`<stamp>-overlay.json`) or a write into the file's
 * (`<stamp>-to-file/`); null when there is none. Ones already undone end in
 * `.undone` and don't count.
 */
export function latestUndo(
  entries: readonly { name: string; isFile: boolean; isDirectory: boolean }[],
): { kind: 'decision' | 'to-file'; stamp: string; name: string } | null {
  const all: { kind: 'decision' | 'to-file'; stamp: string; name: string }[] = [];
  for (const e of entries) {
    if (e.isFile && e.name.endsWith('-overlay.json'))
      all.push({ kind: 'decision', stamp: e.name.slice(0, -'-overlay.json'.length), name: e.name });
    else if (e.isDirectory && e.name.endsWith(TO_FILE_SUFFIX))
      all.push({ kind: 'to-file', stamp: e.name.slice(0, -TO_FILE_SUFFIX.length), name: e.name });
  }
  all.sort((a, b) => a.stamp.localeCompare(b.stamp) || (a.kind === 'to-file' ? 1 : -1));
  return all.at(-1) ?? null;
}

/**
 * Whether undoing a write may put the file back: only when it is still what
 * the write left (`restore`); `edited` when it changed since, `missing` when
 * it's gone. Either way the intake's own files are restored.
 */
export function fileUndo(current: string | null, written: Pick<WrittenRecord, 'hash'>): 'restore' | 'edited' | 'missing' {
  if (current == null) return 'missing';
  return writtenHash(current) === written.hash ? 'restore' : 'edited';
}
