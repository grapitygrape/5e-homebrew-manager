/**
 * engine/brew-update - bring the homebrew repo's changes into an edited brew.
 *
 * Three copies are compared entry by entry: `mine` (the working file), `theirs`
 * (the repo's file now) and `base` (the repo version mine started from). What
 * only one side changed is settled; what both changed differently is a clash,
 * which the reader decides. Nothing here guesses.
 *
 * The result is written the other way round from how it reads: it starts from
 * the text of `theirs` and puts mine's few changes on top, so everything else
 * stays exactly as the repo has it.
 *
 * Entries are matched by mergeKey. `_meta` is compared key by key, and its
 * dates are always the repo's. An entry with no identity counts as itself: a
 * change to it reads as one removed and one added.
 */
import {
  ID_PROPS,
  mergeIntoBrew,
  mergeKey,
} from './audit/brew-merge.ts';
import { scanTopLevel, type TextSpan } from './audit/homebrew-parse.ts';
import { isObj, type Obj } from '../util.ts';

export interface UpdateItem {
  id: string;
  /** The array the entry is in, `_meta`, or another top-level key. */
  prop: string;
  name: string;
  /** What happened to it, on the side that changed it; for a clash, the repo's side. */
  kind: 'added' | 'changed' | 'removed';
  /** Undefined where that copy doesn't have it. */
  base?: unknown;
  mine?: unknown;
  theirs?: unknown;
}

export interface UpdatePlan {
  /** Changed here only: kept. */
  mine: UpdateItem[];
  /** Changed in the repo only: brought in. */
  theirs: UpdateItem[];
  /** Changed in both, differently: the reader picks. */
  clashes: UpdateItem[];
  /** Edited here, but sharing a name and source with another entry, so there's no telling which. */
  ambiguous: { prop: string; name: string }[];
}

export type ClashChoice =
  | { use: 'mine' }
  | { use: 'theirs' }
  | { use: 'edited'; value: unknown };

const DATES = new Set(['dateAdded', 'dateLastModified', '_dateLastModifiedHash']);

/** JSON with its keys in order, so two copies compare equal whatever order they're written in. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObj(v))
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

interface Slot {
  prop: string;
  name: string;
  values: unknown[];
}

const isEntry = (id: string): boolean => id.startsWith('entry\0');

function slots(doc: Obj): Map<string, Slot> {
  const out = new Map<string, Slot>();
  const add = (id: string, prop: string, name: string, value: unknown) => {
    const slot = out.get(id);
    if (slot) slot.values.push(value);
    else out.set(id, { prop, name, values: [value] });
  };
  for (const [prop, value] of Object.entries(doc)) {
    if (prop === '_meta' && isObj(value)) {
      for (const [k, v] of Object.entries(value))
        if (!DATES.has(k)) add(`meta\0${k}`, prop, k, v);
    } else if (Array.isArray(value)) {
      for (const e of value) {
        const key = isObj(e) ? mergeKey(prop, e) : null;
        const name = isObj(e) ? String(e.name ?? e.id ?? '(unnamed)') : '(unnamed)';
        add(`entry\0${prop}\0${key ?? `=${canonical(e)}`}`, prop, name, e);
      }
    } else add(`value\0${prop}`, prop, prop, value);
  }
  return out;
}

const signature = (s: Slot | undefined): string =>
  s ? s.values.map(canonical).sort().join('\n') : '';

export function planUpdate(base: Obj, mine: Obj, theirs: Obj): UpdatePlan {
  const [b, m, t] = [slots(base), slots(mine), slots(theirs)];
  const plan: UpdatePlan = { mine: [], theirs: [], clashes: [], ambiguous: [] };
  for (const id of new Set([...t.keys(), ...m.keys(), ...b.keys()])) {
    const [bs, ms, ts] = [b.get(id), m.get(id), t.get(id)];
    const [bv, mv, tv] = [signature(bs), signature(ms), signature(ts)];
    if (mv === tv) continue;
    const { prop, name } = (ts ?? ms ?? bs)!;
    const shared = [bs, ms, ts].some((s) => s && s.values.length > 1);
    if (shared && mv !== bv) {
      plan.ambiguous.push({ prop, name });
      continue;
    }
    const kind = (now: string): UpdateItem['kind'] =>
      !bv ? 'added' : !now ? 'removed' : 'changed';
    const item = (side: string): UpdateItem => ({
      id,
      prop,
      name,
      kind: kind(side),
      base: bs?.values[0],
      mine: ms?.values[0],
      theirs: ts?.values[0],
    });
    if (mv === bv) plan.theirs.push(item(tv));
    else if (tv === bv) plan.mine.push(item(mv));
    else plan.clashes.push(item(tv));
  }
  return plan;
}

/** The clash's value once decided; undefined leaves the entry out. */
const chosen = (item: UpdateItem, choice: ClashChoice): unknown =>
  choice.use === 'edited'
    ? choice.value
    : choice.use === 'mine'
      ? item.mine
      : item.theirs;

/**
 * Why a hand-edited entry can't stand in for `item`, or ''. It has to keep the
 * identity, or it would land beside the entry instead of replacing it.
 */
export function editProblem(item: UpdateItem, value: unknown): string {
  if (!isEntry(item.id)) return '';
  if (!isObj(value)) return 'This has to be one JSON object.';
  const was = item.mine ?? item.theirs;
  if (isObj(was) && mergeKey(item.prop, value) !== mergeKey(item.prop, was))
    return ID_PROPS.has(item.prop)
      ? 'Keep the id as it was.'
      : 'Keep the name, source and what it belongs to as they were.';
  return '';
}

const counted = (n: number, what: string): string[] => (n ? [`${n} ${what}`] : []);

/** What an update did, for the row afterwards. */
export function describeUpdate(
  plan: UpdatePlan,
  choices: Record<string, ClashChoice>,
): string {
  const taken = [
    ...plan.theirs,
    ...plan.clashes.filter((c) => choices[c.id]?.use === 'theirs'),
  ];
  const of = (kind: UpdateItem['kind']) =>
    taken.filter((i) => i.kind === kind).length;
  const kept = plan.mine.length + plan.clashes.length - (taken.length - plan.theirs.length);
  const got = [
    ...counted(of('changed'), 'updated'),
    ...counted(of('added'), 'added'),
    ...counted(of('removed'), 'removed'),
  ].join(', ');
  return `Updated from the repo${got && `: ${got}`}.${
    kept ? ` ${kept === 1 ? '1 edit of yours was' : `${kept} edits of yours were`} kept.` : ''
  }`;
}

const cut = (raw: string, from: number, to: number): string =>
  raw.slice(0, from) + raw.slice(to);

/** Cut elements `drop` out of a list of spans, each with one of its commas. */
function cutItems(raw: string, items: TextSpan[], drop: Set<number>): string {
  const firstKept = items.findIndex((_, i) => !drop.has(i));
  let text = raw;
  for (const i of [...drop].sort((a, b) => b - a))
    text =
      i < firstKept
        ? cut(text, items[i].start, items[i + 1].start)
        : cut(text, items[i - 1].end + 1, items[i].end + 1);
  return text;
}

/** Drop entries by id; an array left empty goes too, since the schema wants none. */
function dropEntries(raw: string, ids: Set<string>): string {
  let text = raw;
  const props = new Set([...ids].map((id) => id.split('\0')[1]));
  for (const prop of props) {
    const list = (JSON.parse(text) as Obj)[prop] as unknown[];
    const drop = new Set<number>();
    list.forEach((e, i) => {
      const key = isObj(e) ? mergeKey(prop, e) : null;
      if (ids.has(`entry\0${prop}\0${key ?? `=${canonical(e)}`}`)) drop.add(i);
    });
    if (drop.size === list.length) text = setTopLevel(text, prop, undefined);
    else {
      const v = scanTopLevel(text).values.find((x) => x.key === prop);
      text = cutItems(text, v?.items ?? [], drop);
    }
  }
  return text;
}

/** Set, add or (undefined) remove one top-level value. */
function setTopLevel(raw: string, key: string, value: unknown): string {
  const scan = scanTopLevel(raw);
  const keyed = scan.values.map((v) => ({
    start: raw.lastIndexOf(JSON.stringify(v.key), v.start),
    end: v.end,
  }));
  const at = scan.values.findIndex((v) => v.key === key);
  if (value === undefined)
    return at < 0
      ? raw
      : scan.values.length === 1
        ? cut(raw, keyed[0].start, keyed[0].end + 1)
        : cutItems(raw, keyed, new Set([at]));
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const unit = /\n([ \t]+)\S/.exec(raw)?.[1] ?? '\t';
  const body = JSON.stringify(value, null, unit).split('\n').join(eol + unit);
  if (at >= 0)
    return raw.slice(0, scan.values[at].start) + body + raw.slice(scan.values[at].end + 1);
  const last = scan.values.at(-1)!;
  return `${raw.slice(0, last.end + 1)},${eol}${unit}${JSON.stringify(key)}: ${body}${raw.slice(last.end + 1)}`;
}

/**
 * The updated file: `theirsText` with mine's changes and the decided clashes
 * put in. Throws rather than return anything but what the plan promised.
 */
export function applyUpdate(
  theirsText: string,
  plan: UpdatePlan,
  choices: Record<string, ClashChoice>,
): string {
  if (plan.ambiguous.length)
    throw new Error("Some of your edits can't be placed, so nothing was updated.");
  const wanted = new Map<string, { item: UpdateItem; value: unknown }>();
  for (const item of plan.mine) wanted.set(item.id, { item, value: item.mine });
  for (const item of plan.clashes) {
    const choice = choices[item.id];
    if (!choice) throw new Error(`Choose what to do with ${item.name} first.`);
    if (choice.use !== 'theirs')
      wanted.set(item.id, { item, value: chosen(item, choice) });
  }

  const drop = new Set<string>();
  const props: Record<string, Obj[]> = {};
  const theirs = JSON.parse(theirsText) as Obj;
  const meta: Obj = isObj(theirs._meta) ? { ...theirs._meta } : {};
  let metaChanged = false;
  let text = theirsText;
  for (const [id, { item, value }] of wanted) {
    if (id.startsWith('meta\0')) {
      if (value === undefined) delete meta[item.name];
      else meta[item.name] = value;
      metaChanged = true;
    } else if (!isEntry(id)) text = setTopLevel(text, item.prop, value);
    else if (value !== undefined) (props[item.prop] ??= []).push(value as Obj);
    else if (item.theirs !== undefined) drop.add(id);
  }
  if (metaChanged) text = setTopLevel(text, '_meta', meta);
  if (drop.size) text = dropEntries(text, drop);
  if (Object.keys(props).length)
    text = mergeIntoBrew(text, { props, meta: null, ignored: [] }).text;

  // The file must hold the repo's entries with exactly these differences.
  const expected = new Map(
    [...slots(theirs)].map(([id, s]) => [id, signature(s)]),
  );
  for (const [id, { value }] of wanted)
    if (value === undefined) expected.delete(id);
    else expected.set(id, canonical(value));
  const got = slots(JSON.parse(text) as Obj);
  if (
    got.size !== expected.size ||
    [...got].some(([id, s]) => expected.get(id) !== signature(s))
  )
    throw new Error("The update didn't come out as reviewed, so nothing was changed.");
  return text;
}
