/**
 * engine/foundry/json-edit.ts: a change of one value in a homebrew file's text,
 * as an edit of that text, so its layout, the cursor and Ctrl+Z stay right.
 * icon-edit.ts sets a picture with it, and "Update in Foundry" the fields of an
 * entry that a value from Foundry goes to (`planFields`).
 *
 * WHAT `planFields` WON'T DO
 *   It refuses, and changes nothing, unless there is exactly one record of that
 *   name and source, each field still has what it's said to have, and the text
 *   it makes reads as the same file with only those fields changed. Text this
 *   can't follow (a key that's there twice, or written with an escape) comes out
 *   as a refusal too.
 *
 * Pure.
 */
import { jsonLanguage } from '@codemirror/lang-json';
import type { SyntaxNode } from '@lezer/common';
import { isObj, type Obj } from '../../util.ts';
import { valueAt } from './doc-units.ts';

export interface TextEdit {
  from: number;
  to: number;
  insert: string;
}

/** One field of a record. undefined: it isn't there. */
export interface FieldSet {
  /** Dotted; a step into a list is its place. */
  path: string;
  was?: unknown;
  now?: unknown;
}

/** An entry in a homebrew file. */
export interface RecordRef {
  prop: string;
  name: string;
  source: string;
}

// --- Finding -------------------------------------------------------------------

export const rootOf = (text: string): SyntaxNode =>
  jsonLanguage.parser.parse(text).topNode;

const children = (node: SyntaxNode, name: string): SyntaxNode[] => {
  const out: SyntaxNode[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling)
    if (c.name === name) out.push(c);
  return out;
};

const findProperty = (
  text: string,
  obj: SyntaxNode,
  key: string,
): SyntaxNode | undefined =>
  children(obj, 'Property').find((prop) => {
    const name = prop.getChild('PropertyName');
    return name && text.slice(name.from, name.to) === JSON.stringify(key);
  });

/** The object has the key with an escape in it (`"l\u0065vel"`), which `findProperty` doesn't see: set, it would be there twice. */
const hasEscaped = (text: string, obj: SyntaxNode, key: string): boolean =>
  children(obj, 'Property').some((prop) => {
    const name = prop.getChild('PropertyName');
    if (!name) return false;
    const written = text.slice(name.from, name.to);
    return written !== JSON.stringify(key) && JSON.parse(written) === key;
  });

/** The property's value node, matched by its unquoted name. */
export function findValue(
  text: string,
  obj: SyntaxNode,
  key: string,
): SyntaxNode | null {
  const prop = findProperty(text, obj, key);
  const name = prop?.getChild('PropertyName');
  if (!prop || !name) return null;
  return name.nextSibling?.name === ':'
    ? name.nextSibling.nextSibling
    : prop.lastChild;
}

/** Every element, whatever it is, so a place here is a place in the list. */
export function elements(list: SyntaxNode): SyntaxNode[] {
  const out: SyntaxNode[] = [];
  for (let c = list.firstChild; c; c = c.nextSibling)
    if (!['[', ']', ','].includes(c.name)) out.push(c);
  return out;
}

function step(text: string, at: SyntaxNode, key: string): SyntaxNode | null {
  if (at.name === 'Object') return findValue(text, at, key);
  if (at.name === 'Array') return elements(at)[Number(key)] ?? null;
  return null;
}

// --- Changing ------------------------------------------------------------------

const lineIndent = (text: string, pos: number): string => {
  const start = text.lastIndexOf('\n', pos - 1) + 1;
  return /^[ \t]*/.exec(text.slice(start))![0];
};

/** What one level further in adds, as `obj` is laid out. */
function indentStep(text: string, obj: SyntaxNode): string {
  const own = lineIndent(text, obj.from);
  const first = children(obj, 'Property')[0];
  const inner = first ? lineIndent(text, first.from) : '';
  if (inner.length > own.length && inner.startsWith(own))
    return inner.slice(own.length);
  return own.includes('\t') ? '\t' : '  ';
}

const isOneLine = (text: string, node: SyntaxNode): boolean =>
  !text.slice(node.from, node.to).includes('\n');

/** A value as it's written in `holder`, at that indent when it goes over lines. */
function written(text: string, holder: SyntaxNode, value: unknown): string {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  // A text in it has no line breaks of its own: JSON writes those as \n.
  if (isOneLine(text, holder))
    return JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ');
  const inner = children(holder, 'Property')[0] ?? holder;
  return JSON.stringify(value, null, indentStep(text, holder)).replace(
    /\n/g,
    `\n${lineIndent(text, inner.from)}`,
  );
}

/** Set `key` on the object node: replace its value, or add it as the last property. */
export function setKey(
  text: string,
  obj: SyntaxNode,
  key: string,
  value: unknown,
): TextEdit {
  const json = written(text, obj, value);
  const existing = findValue(text, obj, key);
  if (existing) return { from: existing.from, to: existing.to, insert: json };

  const pair = `${JSON.stringify(key)}: ${json}`;
  const last = children(obj, 'Property').at(-1);
  const oneLine = isOneLine(text, obj);
  if (last)
    return oneLine
      ? { from: last.to, to: last.to, insert: `, ${pair}` }
      : {
          from: last.to,
          to: last.to,
          insert: `,\n${lineIndent(text, last.from)}${pair}`,
        };
  const open = obj.from + 1;
  return oneLine
    ? { from: open, to: obj.to - 1, insert: ` ${pair} ` }
    : {
        from: open,
        to: open,
        insert: `\n${lineIndent(text, obj.from)}  ${pair}`,
      };
}

/** Take `key` off the object node, with its comma. Null when it isn't there. */
function dropKey(text: string, obj: SyntaxNode, key: string): TextEdit | null {
  const props = children(obj, 'Property');
  const prop = findProperty(text, obj, key);
  if (!prop) return null;
  const at = props.findIndex((p) => p.from === prop.from);
  if (at > 0) return { from: props[at - 1].to, to: prop.to, insert: '' };
  if (props.length > 1)
    return { from: prop.from, to: props[1].from, insert: '' };
  return { from: obj.from + 1, to: obj.to - 1, insert: '' };
}

export const applyEdit = (text: string, e: TextEdit): string =>
  text.slice(0, e.from) + e.insert + text.slice(e.to);

function setPath(
  text: string,
  from: string[],
  { path, now }: FieldSet,
): TextEdit | null {
  const keys = path.split('.');
  const last = keys.pop()!;
  let at: SyntaxNode | null = rootOf(text).firstChild;
  for (const key of [...from, ...keys]) at = at && step(text, at, key);
  if (at?.name === 'Object' && hasEscaped(text, at, last)) return null;
  if (at?.name === 'Object')
    return now === undefined
      ? dropKey(text, at, last)
      : setKey(text, at, last, now);
  const element = at?.name === 'Array' ? elements(at)[Number(last)] : null;
  if (!at || !element || now === undefined) return null;
  return {
    from: element.from,
    to: element.to,
    insert: written(text, at, now),
  };
}

// --- A record's fields ---------------------------------------------------------

const lower = (v: unknown): string => String(v ?? '').toLowerCase();

/** Where the one record by that name and source is; null when there's none, or several. */
export function placeOfRecord(
  brew: Obj,
  { prop, name, source }: RecordRef,
): { index: number; record: Obj } | null {
  const all = Array.isArray(brew[prop]) ? (brew[prop] as unknown[]) : [];
  const found = all.flatMap((record, index) =>
    isObj(record) &&
    lower(record.name) === lower(name) &&
    lower(record.source) === lower(source)
      ? [{ index, record }]
      : [],
  );
  return found.length === 1 ? found[0] : null;
}

const isSame = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Whether a record has these values: before they're set, or after. */
export const hasFields = (
  record: Obj,
  sets: readonly FieldSet[],
  which: 'was' | 'now',
): boolean => sets.every((s) => isSame(valueAt(record, s.path), s[which]));

/** A copy of the record with those fields set. */
export function withFields(record: Obj, sets: readonly FieldSet[]): Obj {
  const out = structuredClone(record);
  for (const { path, now } of sets) {
    const keys = path.split('.');
    const last = keys.pop()!;
    const at = keys.length ? valueAt(out, keys.join('.')) : out;
    if (!at || typeof at !== 'object') continue;
    if (now === undefined) delete (at as Obj)[last];
    else (at as Obj)[last] = structuredClone(now);
  }
  return out;
}

/** The other way round, to put them back. */
export const turned = (sets: readonly FieldSet[]): FieldSet[] =>
  sets.map(({ path, was, now }) => ({ path, was: now, now: was })).reverse();

export interface FieldsPlan {
  /** One after the other: each is of the text the one before it leaves. */
  edits: TextEdit[];
  /** The text after all of them. */
  text: string;
  /** The record before and after. */
  before: Obj;
  after: Obj;
}

/** The edits that set these fields of a record; null when it can't be done just so (see the header). */
export function planFields(
  text: string,
  ref: RecordRef,
  sets: readonly FieldSet[],
): FieldsPlan | null {
  const parse = (from: string): Obj | null => {
    try {
      const doc: unknown = JSON.parse(from);
      return isObj(doc) ? doc : null;
    } catch {
      return null;
    }
  };
  const brew = parse(text);
  const place = brew && placeOfRecord(brew, ref);
  if (!place || !hasFields(place.record, sets, 'was')) return null;
  const before = place.record;
  const after = withFields(before, sets);
  if (!hasFields(after, sets, 'now')) return null;
  const edits: TextEdit[] = [];
  let out = text;
  for (const set of sets) {
    const edit = setPath(out, [ref.prop, String(place.index)], set);
    if (!edit) return null;
    edits.push(edit);
    out = applyEdit(out, edit);
  }
  const wanted = {
    ...brew,
    [ref.prop]: (brew[ref.prop] as Obj[]).with(place.index, after),
  };
  if (!isSame(parse(out), wanted)) return null;
  return { edits, text: out, before, after };
}
