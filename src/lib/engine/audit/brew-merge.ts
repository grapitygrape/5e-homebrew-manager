/**
 * engine/audit/brew-merge.ts — merge a model's reply into a brew's JSON text.
 *
 * INTENT
 *   The convert prompt (convert-prompt.ts) asks for one JSON object keyed by
 *   homebrew array property. parseModelReply reads that reply and tolerates the
 *   usual wrapping: code fences, prose around them, or a whole file with _meta.
 *   mergeIntoBrew splices each entity into the editor text. An entity with the
 *   same identity as one already in the file replaces it; the rest are appended
 *   to their array, which is created if missing. It splices rather than
 *   reserialising, so the file keeps its indentation and the diff stays small.
 *
 * REUSE NOTES
 *   - Identity is getEntityKey (merge/copy.ts), the type-aware key `_copy`
 *     resolves by: name + source, plus class/level for features. Not
 *     collisionKey, which also counts a spell's `level`, so a revised spell at
 *     a new level wouldn't replace the old one.
 *   - Pure. The edits come back in original-text offsets as well as the merged
 *     text, so the editor can apply them as one undoable change.
 *   - A reply's _meta (a whole pasted file) merges by shape, per the
 *     homebrew schema: sources it declares that the file lacks are added, so
 *     a file can hold several (e.g. my-classes and my-spells); map keys
 *     (optionalFeatureTypes, spellSchools…) and list values (dependencies,
 *     includes, internalCopies) the file lacks are added. The file keeps its
 *     own dates, status and edition, and its value wherever both set one.
 *     An empty editor takes the reply's _meta whole, or a placeholder
 *     declaring the sources its entries use (UNKNOWN when the prompt had
 *     none to give).
 */
import { getEntityKey } from '../merge/copy.ts';
import { scanTopLevel } from './homebrew-parse.ts';
import { UNKNOWN_SOURCE } from './convert-prompt.ts';
import { isObj, nonBlank, type Obj } from '../../util.ts';

// Book-like entries are keyed by id, as on the site.
export const ID_PROPS: ReadonlySet<string> = new Set([
  'book',
  'bookData',
  'adventure',
  'adventureData',
]);

/** Which existing entry a reply entry replaces; null when it can't say. */
export function mergeKey(prop: string, e: Obj): string | null {
  if (ID_PROPS.has(prop)) return nonBlank(e.id)?.toLowerCase() ?? null;
  const source =
    nonBlank(e.source) ?? nonBlank((e.inherits as Obj | undefined)?.source);
  if (!nonBlank(e.name) || !source) return null;
  const key = getEntityKey({ ...e, source }, prop);
  // Subraces share names across races ("Arctic" under two of them).
  return prop === 'subrace'
    ? `${key}__${String(e.raceName ?? '').toLowerCase()}__${String(e.raceSource ?? '').toLowerCase()}`
    : key;
}

export interface ModelReply {
  /** Entities by array property, in reply order. */
  props: Record<string, Obj[]>;
  /** The reply's own _meta, if it sent one. */
  meta: Obj | null;
  /** Keys skipped because they don't hold an array of objects. */
  ignored: string[];
  /** Records renamed ("_renamed") and to take out ("_removed"), by list: a build's change carries them out (engine/build/remove-records.ts). */
  renamed?: Record<string, Record<string, string>>;
  removed?: Record<string, Record<string, string>>;
}

const FENCE_OPEN = /^[ \t]*(`{3,})[ \t]*([\w-]*)[ \t]*$/;

/**
 * The contents of each json (or untagged) fenced block. Line-based, so a
 * ```text block quoting the source is skipped whole rather than mistaken for
 * the start of a json one.
 */
function fencedJson(text: string): string[] {
  const out: string[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE_OPEN.exec(lines[i]);
    if (!open) continue;
    const close = new RegExp(`^[ \\t]*\`{${open[1].length},}[ \\t]*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j])) j++;
    if (['', 'json', 'jsonc'].includes(open[2].toLowerCase()))
      out.push(lines.slice(i + 1, j).join('\n'));
    i = j;
  }
  return out;
}

/** Parsed JSON when it's an object or array; null for anything else. */
function jsonObject(text: string): object | null {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null ? v : null;
  } catch {
    return null;
  }
}

/**
 * JSON copied out of the middle of a brew file, made whole: the commas left
 * at either end dropped, bare `"prop": [ … ]` pairs wrapped in braces, and a
 * closing brace copied along with them (or one missing) put right. The text
 * as a JSON object or array, or null when no repair makes it one.
 */
export function repairJsonPaste(text: string): string | null {
  const t = text.trim().replace(/^,+\s*/, '').replace(/\s*,+$/, '');
  if (!t) return null;
  const candidates = [t];
  // A property, or several, without the object around them.
  if (/^"[^"\n]+"\s*:/.test(t)) {
    const inner = t.replace(/\s*}\s*$/, '').replace(/\s*,+$/, '');
    candidates.push(`{\n${t}\n}`, `{\n${inner}\n}`);
  }
  // A whole file's opening brace with its closing one left behind.
  if (t.startsWith('{') && !t.endsWith('}')) candidates.push(`${t}\n}`);
  return candidates.find((c) => jsonObject(c)) ?? null;
}

/**
 * Whether pasted text is JSON to merge rather than prose to convert: the
 * whole text is a JSON object (or array), or every fenced json block in it
 * is (a model's reply, notes and all), or it's a piece of a brew file that
 * repairJsonPaste makes whole. Rules text that only has braces in it
 * (`{@spell fireball}`) is prose.
 */
export function isJsonPaste(text: string): boolean {
  const blocks = fencedJson(text);
  if (blocks.length) return blocks.every((b) => jsonObject(b) !== null);
  return repairJsonPaste(text) !== null;
}

/**
 * A model's reply split for review: the JSON the merge reads, and the rest
 * (its notes on what it changed, Review, an INCOMPLETE line), which the merge
 * never reads. Found by the same fences as the merge. One block comes out
 * bare; several keep their fences, so the merge still reads each. With no
 * fenced block, the whole reply is the JSON and there are no notes.
 */
export function splitReply(text: string): { json: string; notes: string } {
  const lines = text.split(/\r?\n/);
  const blocks: string[] = [];
  const rest: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE_OPEN.exec(lines[i]);
    if (!open) {
      rest.push(lines[i]);
      continue;
    }
    const close = new RegExp(`^[ \\t]*\`{${open[1].length},}[ \\t]*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j])) j++;
    if (['', 'json', 'jsonc'].includes(open[2].toLowerCase()))
      blocks.push(lines.slice(i + 1, j).join('\n'));
    else rest.push(...lines.slice(i, j + 1));
    i = j;
  }
  if (!blocks.length) return { json: text.trim(), notes: '' };
  const json =
    blocks.length === 1
      ? blocks[0].trim()
      : blocks.map((b) => `\`\`\`json\n${b.trim()}\n\`\`\``).join('\n\n');
  // A rule left where the block was, and the blank lines around it, go too.
  const notes = rest
    .join('\n')
    .replace(/^\s*(?:-{3,}\s*)?/, '')
    .replace(/(?:\s*-{3,})?\s*$/, '')
    .replace(/\n{3,}/g, '\n\n');
  return { json, notes };
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${what} isn't valid JSON: ${(e as Error).message}`);
  }
}

/** The JSON values in a reply: each fenced block, else the reply itself. */
function replyValues(text: string): unknown[] {
  const blocks = fencedJson(text);
  if (blocks.length > 1)
    return blocks.map((b, i) => parseJson(b, `Code block ${i + 1}`));
  if (blocks.length) return [parseJson(blocks[0], 'The code block')];
  const t = text.trim();
  if (!t) throw new Error('Paste the JSON from the model first.');
  try {
    return [JSON.parse(t)];
  } catch {
    // A piece copied out of a brew file: made whole first.
    const repaired = repairJsonPaste(t);
    if (repaired) return [JSON.parse(repaired)];
    // Prose around an unfenced object: take the outermost braces.
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    return [parseJson(a >= 0 && b > a ? t.slice(a, b + 1) : t, 'The reply')];
  }
}

const WRAP_HINT = 'Wrap entries in their property, like {"spell": [ … ]}.';

/** The reply is sound JSON with nothing in it ("{}", empty lists): the model changed nothing. */
export class NoEntriesError extends Error {
  override name = 'NoEntriesError';
}

/** {"spell": {"Old": "New"}}, what isn't that shape left out. */
function namesByList(v: unknown): Record<string, Record<string, string>> {
  if (!isObj(v)) return {};
  return Object.fromEntries(
    Object.entries(v).flatMap(([prop, names]) => {
      const pairs = isObj(names)
        ? Object.entries(names).filter((p): p is [string, string] => typeof p[1] === 'string')
        : [];
      return pairs.length ? [[prop, Object.fromEntries(pairs)]] : [];
    }),
  );
}

/** Read a model reply into entities by property. Throws a message to show. */
export function parseModelReply(text: string): ModelReply {
  const out: ModelReply = {
    props: {},
    meta: null,
    ignored: [],
  };
  let count = 0;
  let empty = true;
  for (const value of replyValues(text)) {
    if (Array.isArray(value))
      throw new Error(
        `The JSON is a bare array, so there's no telling which property it belongs to. ${WRAP_HINT}`,
      );
    if (!isObj(value))
      throw new Error(`The JSON isn't an object. ${WRAP_HINT}`);
    for (const [key, v] of Object.entries(value)) {
      if (key === '_meta') {
        if (isObj(v)) out.meta = v;
        continue;
      }
      if (key === '_renamed' || key === '_removed') {
        const moves = namesByList(v);
        const to = key === '_renamed' ? 'renamed' : 'removed';
        if (Object.keys(moves).length) out[to] = { ...out[to], ...moves };
        continue;
      }
      if (key.startsWith('_') || key === '$schema') continue;
      const ents = Array.isArray(v) ? v.filter(isObj) : [];
      if (!ents.length) {
        out.ignored.push(key);
        if (!Array.isArray(v) || v.length) empty = false;
        continue;
      }
      (out.props[key] ??= []).push(...ents);
      count += ents.length;
    }
  }
  if (!count && !out.renamed && !out.removed) {
    if (empty) throw new NoEntriesError(`No entries found. ${WRAP_HINT}`);
    const single = out.ignored.includes('name');
    throw new Error(
      single
        ? `That looks like a single entry. ${WRAP_HINT}`
        : `No entries found. ${WRAP_HINT}`,
    );
  }
  return out;
}

export interface MergeChange {
  from: number;
  to: number;
  insert: string;
}

export interface MergedEntity {
  prop: string;
  name: string;
  /** The entity's `source`, or empty when it has none. */
  source: string;
}

export interface MergeResult {
  text: string;
  /** Edits in original-text offsets, ascending and non-overlapping. */
  changes: MergeChange[];
  added: MergedEntity[];
  replaced: MergedEntity[];
  /** Dependencies added to _meta, as "prop: source". */
  dependencies: string[];
  /** Sources added to _meta.sources, by `json`. */
  sources: string[];
  /** Other _meta additions, as "key: value" (optionalFeatureTypes: AB). */
  metaAdded: string[];
  warnings: string[];
  /** Entities whose source the merged _meta doesn't declare (each also in `warnings`). */
  undeclared: MergedEntity[];
}

const labelOf = (e: Obj): string => String(e.name ?? e.id ?? '(unnamed)');
const sourceOf = (e: Obj): string =>
  typeof e.source === 'string' ? e.source : '';

export const undeclaredSourceWarning = (e: MergedEntity): string =>
  `${e.prop} "${e.name}" uses source "${e.source}", which this file's _meta doesn't declare.`;

/**
 * Of `entities` (a merge's `undeclared`), those still in `doc` under the
 * same source, with that source still missing from its _meta. For checking
 * a merge's warnings again after the file is edited.
 */
export function stillUndeclared(
  doc: unknown,
  entities: MergedEntity[],
): MergedEntity[] {
  if (!isObj(doc)) return [];
  const sources = declaredSources(doc);
  if (!sources) return [];
  return entities.filter((e) => {
    if (sources.has(e.source)) return false;
    const list = doc[e.prop];
    return (
      Array.isArray(list) &&
      list.some(
        (x) => isObj(x) && labelOf(x) === e.name && sourceOf(x) === e.source,
      )
    );
  });
}

/** Leading whitespace of the line holding `pos`. */
function lineIndent(raw: string, pos: number): string {
  const start = raw.lastIndexOf('\n', pos - 1) + 1;
  return /^[ \t]*/.exec(raw.slice(start, pos))![0];
}

function declaredSources(doc: Obj): Set<string> | null {
  const meta = doc._meta;
  if (!isObj(meta) || !Array.isArray(meta.sources)) return null;
  return new Set(
    meta.sources
      .map((s) => (isObj(s) && typeof s.json === 'string' ? s.json : null))
      .filter((s): s is string => !!s),
  );
}

const editionIn = (meta: Obj | null): string | null =>
  meta?.edition === 'one' || meta?.edition === 'classic' ? meta.edition : null;

/**
 * `base` (a _meta.dependencies) with the reply's dependencies added. Sources
 * compare case-insensitively, as the site does. `added` lists "prop: source".
 */
function withDependencies(
  base: unknown,
  reply: ModelReply,
): { deps: Obj; added: string[] } {
  const deps: Obj = isObj(base) ? { ...base } : {};
  const added: string[] = [];
  const extra = reply.meta?.dependencies;
  if (!isObj(extra)) return { deps, added };
  for (const [prop, list] of Object.entries(extra)) {
    if (!Array.isArray(list)) continue;
    const have = Array.isArray(deps[prop])
      ? [...(deps[prop] as unknown[])]
      : [];
    const lc = new Set(have.map((s) => String(s).toLowerCase()));
    for (const s of list) {
      if (!nonBlank(s) || lc.has(s.toLowerCase())) continue;
      have.push(s);
      lc.add(s.toLowerCase());
      added.push(`${prop}: ${s}`);
    }
    if (have.length) deps[prop] = have;
  }
  return { deps, added };
}

// The file's own: a pasted file's values never replace these.
const META_KEEP = new Set([
  'dateAdded',
  'dateLastModified',
  '_dateLastModifiedHash',
  'status',
  'unlisted',
  'edition',
]);

const sourceJson = (s: unknown): string | null =>
  isObj(s) ? (nonBlank(s.json) ?? null) : null;

/**
 * `file` (a _meta) with the reply's _meta merged in by shape: new sources
 * appended, missing map keys added, list values unioned. Anything both set
 * differently keeps the file's value, with a warning.
 */
function mergeMeta(file: Obj, reply: ModelReply) {
  const { deps, added: dependencies } = withDependencies(
    file.dependencies,
    reply,
  );
  const meta: Obj = {
    ...file,
    ...(dependencies.length && { dependencies: deps }),
  };
  const sources: string[] = [];
  const metaAdded: string[] = [];
  const conflicts: string[] = [];
  const union = (have: unknown[], more: unknown[], label: string) => {
    const lc = new Set(have.map((x) => JSON.stringify(x).toLowerCase()));
    const out = [...have];
    for (const x of more)
      if (!lc.has(JSON.stringify(x).toLowerCase())) {
        out.push(x);
        lc.add(JSON.stringify(x).toLowerCase());
        metaAdded.push(
          `${label}: ${typeof x === 'string' ? x : JSON.stringify(x)}`,
        );
      }
    return out;
  };

  for (const [key, value] of Object.entries(reply.meta ?? {})) {
    if (META_KEEP.has(key) || key === 'dependencies') continue;
    const have = file[key];
    if (key === 'sources' && Array.isArray(value)) {
      const list = Array.isArray(have) ? [...have] : [];
      const lc = new Set(list.map((s) => sourceJson(s)?.toLowerCase()));
      for (const s of value) {
        const json = sourceJson(s);
        if (!json || lc.has(json.toLowerCase())) continue;
        list.push(s);
        lc.add(json.toLowerCase());
        sources.push(json);
      }
      meta.sources = list;
    } else if (have === undefined) {
      meta[key] = value;
      metaAdded.push(key);
    } else if (Array.isArray(have) && Array.isArray(value)) {
      meta[key] = union(have, value, key);
    } else if (isObj(have) && isObj(value)) {
      // A map (optionalFeatureTypes) or lists by property (includes).
      const next: Obj = { ...have };
      for (const [k, v] of Object.entries(value)) {
        if (next[k] === undefined) {
          next[k] = v;
          metaAdded.push(`${key}: ${k}`);
        } else if (Array.isArray(next[k]) && Array.isArray(v))
          next[k] = union(next[k] as unknown[], v, `${key}.${k}`);
        else if (JSON.stringify(next[k]) !== JSON.stringify(v))
          conflicts.push(`${key}.${k}`);
      }
      meta[key] = next;
    } else if (JSON.stringify(have) !== JSON.stringify(value))
      conflicts.push(key);
  }
  return { meta, dependencies, sources, metaAdded, conflicts };
}

/**
 * A _meta for a new file: the reply's own if it declares sources, else a
 * placeholder declaring the sources its entries use, so the file validates
 * from the start. The placeholder keeps the reply's edition and dependencies.
 */
function newFileMeta(
  reply: ModelReply,
  now: number,
): { meta: Obj; placeholder: string[] | null; dependencies: string[] } {
  const { deps, added } = withDependencies(undefined, reply);
  if (reply.meta && Array.isArray(reply.meta.sources))
    return { meta: reply.meta, placeholder: null, dependencies: added };
  const used = new Set<string>();
  for (const ents of Object.values(reply.props))
    for (const e of ents) if (nonBlank(e.source)) used.add(e.source as string);
  if (!used.size) used.add(UNKNOWN_SOURCE);
  const sources = [...used].map((json) =>
    json === UNKNOWN_SOURCE
      ? { json, abbreviation: 'UNK', full: 'Unknown', version: '1.0.0' }
      : { json, abbreviation: json, full: json, version: '1.0.0' },
  );
  return {
    meta: {
      sources,
      dateAdded: now,
      dateLastModified: now,
      edition: editionIn(reply.meta) ?? 'classic',
      ...(added.length && { dependencies: deps }),
    },
    placeholder: [...used],
    dependencies: added,
  };
}

/**
 * Splice a parsed reply into `raw`, the brew's current text. Throws when `raw`
 * isn't a JSON object, since there'd be nothing sound to splice into.
 * `now` (epoch seconds) dates a new file's _meta.
 */
export function mergeIntoBrew(
  raw: string,
  reply: ModelReply,
  now = Math.floor(Date.now() / 1000),
): MergeResult {
  const added: MergedEntity[] = [];
  const replaced: MergedEntity[] = [];
  const warnings: string[] = [];
  const undeclared: MergedEntity[] = [];

  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const unit = /\n([ \t]+)\S/.exec(raw)?.[1] ?? '\t';
  const ser = (e: unknown, indent: string) =>
    JSON.stringify(e, null, unit)
      .split('\n')
      .join(eol + indent);
  const arrayText = (ents: Obj[], indent: string) => {
    const inner = indent + unit;
    return `[${eol}${ents.map((e) => inner + ser(e, inner)).join(`,${eol}`)}${eol}${indent}]`;
  };

  // An empty editor becomes a new file: a _meta, then the reply's entries.
  if (!raw.trim()) {
    for (const [prop, ents] of Object.entries(reply.props))
      for (const e of ents)
        added.push({ prop, name: labelOf(e), source: sourceOf(e) });
    const { meta, placeholder, dependencies } = newFileMeta(reply, now);
    const text =
      JSON.stringify({ _meta: meta, ...reply.props }, null, unit) + eol;
    warnings.push(
      placeholder
        ? `New file: _meta is a placeholder for ${placeholder.map((s) => `"${s}"`).join(', ')}. Fill in the source details before publishing.`
        : 'New file: _meta came from the reply. Check its sources before publishing.',
    );
    return {
      text,
      changes: [{ from: 0, to: raw.length, insert: text }],
      added,
      replaced,
      dependencies,
      sources: [],
      metaAdded: [],
      warnings,
      undeclared: [],
    };
  }

  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch (e) {
    throw new Error(
      `Fix the editor's JSON before merging: ${(e as Error).message}`,
    );
  }
  if (!isObj(doc))
    throw new Error('The editor must hold a homebrew file object.');
  const scan = scanTopLevel(raw);
  if (scan.close === -1)
    throw new Error("Couldn't find where the editor's JSON object ends.");

  if (reply.ignored.length)
    warnings.push(
      `Skipped ${reply.ignored.map((k) => `"${k}"`).join(', ')}: not an array of entries.`,
    );

  const changes: MergeChange[] = [];
  const values = new Map(scan.values.map((v) => [v.key, v]));
  const topIndent = scan.values.length
    ? lineIndent(raw, scan.values[0].start)
    : unit;
  const newProps: string[] = [];

  // The reply's _meta goes into the file's. That's the one place this
  // reserialises: _meta is small, and splicing into its nested objects isn't
  // worth the code.
  const fileMeta = isObj(doc._meta) ? doc._meta : null;
  const metaSpan = values.get('_meta');
  const fileEdition = editionIn(fileMeta);
  const replyEdition = editionIn(reply.meta);
  if (fileEdition && replyEdition && fileEdition !== replyEdition)
    warnings.push(
      `The reply was converted for edition "${replyEdition}", but this file is "${fileEdition}". Check its tags and casing.`,
    );
  let dependencies: string[] = [];
  let addedSources: string[] = [];
  let metaAdded: string[] = [];
  let mergedMeta: Obj | null = fileMeta;
  if (fileMeta && metaSpan) {
    const m = mergeMeta(fileMeta, reply);
    const setEdition = !fileEdition && !!replyEdition;
    if (setEdition) m.meta.edition = replyEdition;
    ({ dependencies, sources: addedSources, metaAdded } = m);
    mergedMeta = m.meta;
    if (m.conflicts.length)
      warnings.push(
        `The reply's _meta sets ${m.conflicts.map((k) => `"${k}"`).join(', ')} differently; kept this file's.`,
      );
    if (
      dependencies.length ||
      addedSources.length ||
      metaAdded.length ||
      setEdition
    )
      changes.push({
        from: metaSpan.start,
        to: metaSpan.end + 1,
        insert: ser(m.meta, lineIndent(raw, metaSpan.start)),
      });
  } else if (reply.meta && !metaSpan) {
    // A file with no _meta takes the reply's, first, as brew files have it.
    const entry = `"_meta": ${ser(reply.meta, topIndent)}`;
    if (scan.values.length)
      changes.push({
        from: scan.open + 1,
        to: scan.open + 1,
        insert: `${eol}${topIndent}${entry},`,
      });
    else newProps.push(entry);
    metaAdded = ['_meta'];
    mergedMeta = reply.meta;
  } else if (reply.meta)
    warnings.push(
      "This file's _meta isn't an object, so the reply's wasn't merged.",
    );

  // Entries are checked against the sources declared once merged.
  const sources = declaredSources({ _meta: mergedMeta });
  const seen = new Set<string>();

  for (const [prop, ents] of Object.entries(reply.props)) {
    const v = values.get(prop);
    const existing = doc[prop];
    if (v && !Array.isArray(existing)) {
      warnings.push(
        `"${prop}" in this file isn't an array, so its ${ents.length} entries were skipped.`,
      );
      continue;
    }
    const current = (existing as unknown[] | undefined) ?? [];
    const used = new Set<number>();
    const appends: Obj[] = [];

    for (const e of ents) {
      const name = labelOf(e);
      const src = typeof e.source === 'string' ? e.source : null;
      if (sources && src && !sources.has(src)) {
        undeclared.push({ prop, name, source: src });
        warnings.push(undeclaredSourceWarning(undeclared.at(-1)!));
      }
      const key = mergeKey(prop, e);
      if (key) {
        if (seen.has(`${prop}\0${key}`))
          warnings.push(
            `${prop} "${name}" is in the reply twice; both were added.`,
          );
        seen.add(`${prop}\0${key}`);
      }
      const idx = key
        ? current.findIndex(
            (x, i) => !used.has(i) && isObj(x) && mergeKey(prop, x) === key,
          )
        : -1;
      const span = idx >= 0 ? v?.items?.[idx] : undefined;
      if (span) {
        used.add(idx);
        changes.push({
          from: span.start,
          to: span.end + 1,
          insert: ser(e, lineIndent(raw, span.start)),
        });
        replaced.push({ prop, name, source: sourceOf(e) });
      } else {
        appends.push(e);
        added.push({ prop, name, source: sourceOf(e) });
      }
    }
    if (!appends.length) continue;

    const last = v?.items?.at(-1);
    if (last) {
      const indent = lineIndent(raw, last.start);
      changes.push({
        from: last.end + 1,
        to: last.end + 1,
        insert: appends
          .map((e) => `,${eol}${indent}${ser(e, indent)}`)
          .join(''),
      });
    } else if (v) {
      // An empty array: rewrite it in place.
      changes.push({
        from: v.start,
        to: v.end + 1,
        insert: arrayText(appends, lineIndent(raw, v.start)),
      });
    } else {
      newProps.push(
        `${JSON.stringify(prop)}: ${arrayText(appends, topIndent)}`,
      );
    }
  }

  // New properties go after the last top-level value, together in one edit.
  if (newProps.length) {
    const body = newProps.join(`,${eol}${topIndent}`);
    const lastValue = scan.values.at(-1);
    changes.push(
      lastValue
        ? {
            from: lastValue.end + 1,
            to: lastValue.end + 1,
            insert: `,${eol}${topIndent}${body}`,
          }
        : {
            from: scan.open + 1,
            to: scan.open + 1,
            insert: `${eol}${topIndent}${body}${eol}`,
          },
    );
  }

  changes.sort((a, b) => a.from - b.from);
  // An insertion where another edit ends (new properties right after a
  // rewritten _meta) joins that edit, so no two edits touch.
  for (let i = changes.length - 1; i > 0; i--) {
    const [prev, c] = [changes[i - 1], changes[i]];
    if (c.from === c.to && c.from === prev.to) {
      prev.insert += c.insert;
      changes.splice(i, 1);
    }
  }
  let text = raw;
  for (const c of [...changes].reverse())
    text = text.slice(0, c.from) + c.insert + text.slice(c.to);
  // A guard on the splicing itself: never hand back text that won't parse.
  try {
    JSON.parse(text);
  } catch (e) {
    throw new Error(
      `The merge produced invalid JSON, so nothing changed: ${(e as Error).message}`,
    );
  }
  return {
    text,
    changes,
    added,
    replaced,
    dependencies,
    sources: addedSources,
    metaAdded,
    warnings,
    undeclared,
  };
}

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Status line after a merge. */
export function describeMerge(r: MergeResult): string {
  const parts: string[] = [];
  if (r.added.length)
    parts.push(`added ${count(r.added.length, 'entry', 'entries')}`);
  if (r.replaced.length)
    parts.push(`replaced ${count(r.replaced.length, 'entry', 'entries')}`);
  if (r.sources.length)
    parts.push(
      `added ${count(r.sources.length, 'source', 'sources')} (${r.sources.join(', ')})`,
    );
  if (r.dependencies.length)
    parts.push(
      `added ${count(r.dependencies.length, 'dependency', 'dependencies')} (${r.dependencies.join(', ')})`,
    );
  if (r.metaAdded.length)
    parts.push(`added to _meta: ${r.metaAdded.join(', ')}`);
  if (!parts.length) return 'Nothing merged.';
  const head = parts.join(', ');
  return `${head.charAt(0).toUpperCase()}${head.slice(1)}.`;
}
