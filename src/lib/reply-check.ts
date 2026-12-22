/**
 * lib/reply-check.ts — a model's reply tried on the open file before it goes
 * in: merged into a copy, the entries it touches run through the schema and
 * link checks, and each set beside the one it replaces. Nothing is saved.
 * The review steps show it, an agent is asked again about what it finds
 * (checked-answer.ts), and the agent can ask for it itself (agent-tools.ts).
 */
import {
  issueLocation,
  mergeIntoBrew,
  mergeKey,
  parseModelReply,
  type MergedEntity,
  type SchemaIssue,
} from '#lib/engine/audit/index.ts';
import { lineDiff } from '#lib/engine/intake/apply-file.ts';
import type { DocumentValidation } from '#lib/services/validate-service.ts';
import { errorText, isObj, type Obj } from '#lib/util.ts';

export interface ReplyProblem extends MergedEntity {
  /** What is wrong with the entry, one plain line each. */
  lines: string[];
}

export interface ReplyCheck {
  /** Entries the reply adds or replaces. */
  entries: number;
  problems: ReplyProblem[];
  /** Why it couldn't be checked, else ''. */
  unchecked: string;
}

export interface ReplyChange extends MergedEntity {
  kind: 'new' | 'changed' | 'same';
  /** The changed lines with one around them (`- `, `+ `, `  `); empty for a new entry. */
  diff: string[];
}

export interface ReplyCheckIo {
  /** The full schema's issues, or null while it isn't loaded (the property checks stand in). */
  schema(doc: Obj): SchemaIssue[] | null;
  /** Property and link checks (api/checks.ts validateFile). */
  validate(doc: Obj): Promise<Pick<DocumentValidation, 'issues'>>;
}

export const problemCount = (c: ReplyCheck): number =>
  c.problems.reduce((n, p) => n + p.lines.length, 0);

const idOf = (e: MergedEntity): string => `${e.prop}\0${e.name}\0${e.source}`;
const entityOf = (prop: string, e: Obj): MergedEntity => ({
  prop,
  name: String(e.name ?? e.id ?? '(unnamed)'),
  source: typeof e.source === 'string' ? e.source : '',
});
const at = (doc: Obj, prop: string, idx: number): Obj | null => {
  const list = doc[prop];
  const e: unknown = Array.isArray(list) ? list[idx] : null;
  return isObj(e) ? e : null;
};

interface ErrorLine {
  id: string;
  line: string;
  link: boolean;
}

/** The schema and link errors of the wanted entries. */
async function errorsOf(doc: Obj, io: ReplyCheckIo, want: (id: string) => boolean): Promise<ErrorLine[]> {
  const out: ErrorLine[] = [];
  const add = (prop: string, idx: number, line: string, link = false): void => {
    const e = at(doc, prop, idx);
    const id = e && idOf(entityOf(prop, e));
    if (id && want(id)) out.push({ id, line, link });
  };
  const schema = io.schema(doc);
  for (const i of schema ?? []) {
    const where = issueLocation(i.pointer);
    if (where) add(where.type, where.entityIdx, schemaLine(where.path, i.message));
  }
  for (const i of (await io.validate(doc)).issues) {
    if (!schema) for (const m of i.schemaErrors) add(i.type, i.entityIdx, m.message);
    for (const l of i.linkErrors) add(i.type, i.entityIdx, l.plain, true);
  }
  return out;
}

/** A schema issue's line, as the check and the Validate tab's Fix word it. */
export const schemaLine = (path: string, message: string): string => (path ? `${path}: ${message}` : message);

/**
 * Try a reply on the file's text. Only errors count: a warning may be right
 * as it is. `only`: the one issue the reply was asked to fix, so what else
 * its entry had already isn't held against it.
 */
export async function checkReply(
  docText: string,
  reply: string,
  io: ReplyCheckIo,
  only?: string,
): Promise<ReplyCheck> {
  const none = (why: string): ReplyCheck => ({ entries: 0, problems: [], unchecked: why });
  let merged: ReturnType<typeof mergeIntoBrew>;
  let doc: Obj;
  try {
    merged = mergeIntoBrew(docText, parseModelReply(reply));
    doc = JSON.parse(merged.text) as Obj;
  } catch (e) {
    return none(errorText(e));
  }
  const touched = new Map([...merged.added, ...merged.replaced].map((e) => [idOf(e), e]));
  const found = new Map<string, Set<string>>();
  const add = (id: string, line: string): void => {
    if (!found.has(id)) found.set(id, new Set());
    found.get(id)!.add(line);
  };
  const before = docText.trim() ? (JSON.parse(docText) as Obj) : {};
  try {
    const now = await errorsOf(doc, io, (id) => touched.has(id));
    // A dead link the file already had isn't this reply's: the prompt says to leave one it can't place.
    const compare = merged.replaced.length > 0 && now.some((l) => l.link || only !== undefined);
    const had = new Set(
      compare
        ? (await errorsOf(before, io, (id) => touched.has(id)))
            .filter((l) => (l.link || only !== undefined) && l.line !== only)
            .map((l) => `${l.id}\0${l.line}`)
        : [],
    );
    for (const l of now) if (!had.has(`${l.id}\0${l.line}`)) add(l.id, l.line);
  } catch (e) {
    return { ...none(`The check couldn't run: ${errorText(e)}`), entries: touched.size };
  }
  // A file with no source yet has none to declare; the convert prompt gives it a placeholder.
  const meta = before._meta;
  if (isObj(meta) && Array.isArray(meta.sources) && meta.sources.length)
    for (const e of merged.undeclared) add(idOf(e), `source "${e.source}" isn't declared in this file's _meta`);
  return {
    entries: touched.size,
    problems: [...found].map(([id, lines]) => ({ ...touched.get(id)!, lines: [...lines] })),
    unchecked: '',
  };
}

/** Each entry of a reply beside the one it replaces in the file. Empty when either can't be read. */
export function replyChanges(docText: string, reply: string): ReplyChange[] {
  let props: Record<string, Obj[]>;
  let doc: Obj;
  try {
    props = parseModelReply(reply).props;
    const parsed: unknown = docText.trim() ? JSON.parse(docText) : {};
    if (!isObj(parsed)) return [];
    doc = parsed;
  } catch {
    return [];
  }
  const text = (e: Obj) => JSON.stringify(e, null, 2);
  return Object.entries(props).flatMap(([prop, entries]) => {
    const list = doc[prop];
    const current = Array.isArray(list) ? list.filter(isObj) : [];
    return entries.map((e): ReplyChange => {
      const key = mergeKey(prop, e);
      const old = key ? current.find((x) => mergeKey(prop, x) === key) : undefined;
      if (!old) return { ...entityOf(prop, e), kind: 'new', diff: [] };
      const [a, b] = [text(old), text(e)];
      return a === b
        ? { ...entityOf(prop, e), kind: 'same', diff: [] }
        : { ...entityOf(prop, e), kind: 'changed', diff: lineDiff(a, b) };
    });
  });
}

/**
 * An agent's next reply laid over its earlier one, matched as the merge
 * matches: it sends only the entries it changed. Whichever holds no entries
 * gives way to the other.
 */
export function combineReplies(first: string, next: string): string {
  let after: ReturnType<typeof parseModelReply>;
  try {
    after = parseModelReply(next);
  } catch {
    return first;
  }
  try {
    const { meta, props } = parseModelReply(first);
    const base = JSON.stringify({ ...(meta ? { _meta: meta } : {}), ...props }, null, 2);
    return mergeIntoBrew(base, after).text;
  } catch {
    return next;
  }
}

/** The problems as a list, for the agent. */
export const problemLines = (c: ReplyCheck): string =>
  c.problems.flatMap((p) => [`- ${p.prop} "${p.name}":`, ...p.lines.map((l) => `  - ${l}`)]).join('\n');
