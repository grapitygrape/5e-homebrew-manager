/**
 * engine/build/remove-records.ts — take records out of a brew, and rename
 * them, for the Conversion summary.
 *
 * A merge only replaces and adds (audit/brew-merge.ts), so a renamed record
 * used to leave its old copy behind. Here the old one goes and what pointed
 * at it (`{@spell Old|SRC}`, a stat block embedded in the book text,
 * "Old|SRC" in a spell list) points at the one that stays. The rest of the
 * file's text is left as it is. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { scanTopLevel, valueSpanAt } from '../audit/homebrew-parse.ts';
import { TAG_TO_PROP } from '../supersession/build-row.ts';
import { pickableRecords } from './change.ts';
import { nameFlaws, plainNames } from './record-names.ts';

/** A record to take out: its place in its list, and the record that stands in for it, when one does. */
export interface Removal {
  prop: string;
  index: number;
  name: string;
  /** The name of the record that stays, which links to this one now go to. */
  to?: string;
}

export interface RemoveResult {
  text: string;
  removed: Removal[];
  warnings: string[];
}

interface TextEdit {
  from: number;
  to: number;
  insert: string;
}

const lower = (s: unknown): string => String(s ?? '').toLowerCase();

/** Apply edits that don't overlap, last first. One inside a cut goes with it. */
function applyEdits(raw: string, cuts: TextEdit[], edits: TextEdit[]): string {
  const kept = edits.filter((e) => !cuts.some((c) => e.from >= c.from && e.to <= c.to));
  return [...cuts, ...kept].sort((a, b) => b.from - a.from).reduce((s, e) => s.slice(0, e.from) + e.insert + s.slice(e.to), raw);
}

type Target = Map<string, Map<string, string>>;
const targetOf = (targets: Target, prop: string | undefined, name: string): string | undefined => (prop ? targets.get(prop)?.get(lower(name)) : undefined);

/** A string with its links to renamed records following them; text that only mentions a name stays. */
function relink(s: string, source: string, targets: Target): string {
  const own = (src: string | undefined): boolean => lower(src) === lower(source);
  // A list names a record by "name|source", with no tag to say of which kind.
  const uid = /^([^{}|]+)\|([^|#]+)((?:[|#].*)?)$/.exec(s);
  if (uid && own(uid[2])) {
    const to = new Set([...targets.values()].flatMap((m) => m.get(lower(uid[1])) ?? []));
    if (to.size === 1) return `${[...to][0]}|${uid[2]}${uid[3]}`;
  }
  return s.replace(/\{@(\w+) ([^{}|]+)\|([^{}|]*)/g, (all: string, tag: string, name: string, src: string) => {
    const to = own(src) ? targetOf(targets, TAG_TO_PROP[tag], name) : undefined;
    return to === undefined ? all : `{@${tag} ${to}|${src}`;
  });
}

/** The edits that make the whole file's links follow, and the embeds of records that go with nothing in their place. */
function linkEdits(raw: string, doc: Obj, targets: Target, dropped: Target): { edits: TextEdit[]; dangling: Set<string> } {
  const edits: TextEdit[] = [];
  const dangling = new Set<string>();
  const sources = new Set<string>();
  for (const g of pickableRecords(doc)) for (const r of g.records) sources.add(String((doc[g.prop] as Obj[])[r.index].source ?? ''));
  sources.delete('');

  // Every string but a key, from its own literal, so nothing else is written again.
  if (targets.size)
    for (const m of raw.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/g)) {
      if (m[1] || !m[0].includes('|')) continue;
      const s = JSON.parse(m[0]) as string;
      let next = s;
      for (const source of sources) next = relink(next, source, targets);
      if (next !== s) edits.push({ from: m.index, to: m.index + m[0].length, insert: JSON.stringify(next) });
    }

  const walk = (v: unknown, path: (string | number)[]): void => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
    else if (isObj(v)) {
      if (v.type === 'statblock' && typeof v.name === 'string' && (v.source === undefined || sources.has(String(v.source)))) {
        const prop = typeof v.prop === 'string' ? v.prop : TAG_TO_PROP[String(v.tag)];
        const to = targetOf(targets, prop, v.name);
        const span = to === undefined ? null : valueSpanAt(raw, [...path, 'name']);
        if (span) edits.push({ from: span.start, to: span.end + 1, insert: JSON.stringify(to) });
        else if (targetOf(dropped, prop, v.name) !== undefined) dangling.add(v.name);
      }
      for (const [k, x] of Object.entries(v)) if (typeof x === 'object') walk(x, [...path, k]);
    }
  };
  walk(doc, []);
  return { edits, dangling };
}

/** The cuts that take these places out of a top-level list; a list left empty goes whole. */
function cutsFor(raw: string, prop: string, indexes: Set<number>): TextEdit[] {
  const list = scanTopLevel(raw).values.find((v) => v.key === prop);
  const items = list?.items;
  if (!list || !items) return [];
  const last = items.length - 1;
  if (items.every((_, i) => indexes.has(i))) {
    const key = raw.lastIndexOf(JSON.stringify(prop), list.start);
    const after = /^\s*,\s*/.exec(raw.slice(list.end + 1));
    if (after) return [{ from: key, to: list.end + 1 + after[0].length, insert: '' }];
    const before = /,?\s*$/.exec(raw.slice(0, key))!;
    return [{ from: before.index, to: list.end + 1, insert: raw.slice(before.index, key).replace(',', '').replace(/[ \t]+$/, '') }];
  }
  let end = last;
  while (indexes.has(end)) end--;
  const cuts: TextEdit[] = [...indexes].filter((i) => i < end).map((i) => ({ from: items[i].start, to: items[i + 1].start, insert: '' }));
  if (end < last) cuts.push({ from: items[end].end + 1, to: items[last].end + 1, insert: '' });
  return cuts;
}

/** Take the records out of the file's text. One whose place now holds another name is left, with a warning. */
export function removeRecords(raw: string, removals: readonly Removal[]): RemoveResult {
  const doc = JSON.parse(raw) as Obj;
  const warnings: string[] = [];
  const removed: Removal[] = [];
  const gone = new Map<string, Set<number>>();
  const targets: Target = new Map();
  const dropped: Target = new Map();
  const put = (m: Target, prop: string, from: string, to: string) => m.set(prop, (m.get(prop) ?? new Map<string, string>()).set(lower(from), to));
  const cut = (prop: string, index: number) => gone.set(prop, (gone.get(prop) ?? new Set<number>()).add(index));
  const renames: TextEdit[] = [];

  for (const r of removals) {
    const list = Array.isArray(doc[r.prop]) ? (doc[r.prop] as unknown[]) : [];
    const rec = list[r.index];
    if (!isObj(rec) || (rec.name ?? rec.id) !== r.name) {
      warnings.push(`“${r.name}” was not removed: it isn't where it was in the file.`);
      continue;
    }
    if (gone.get(r.prop)?.has(r.index)) continue;
    cut(r.prop, r.index);
    removed.push(r);
    // Another of the same name (a class's feature at each level) still answers to it.
    const alone = list.filter((x) => isObj(x) && lower(x.name) === lower(r.name)).length === 1;
    if (alone) put(r.to === undefined ? dropped : targets, r.prop, r.name, r.to ?? '');

    // Its story text goes with it, or on to the record that stays when that has none.
    const fluff = Array.isArray(doc[`${r.prop}Fluff`]) ? (doc[`${r.prop}Fluff`] as unknown[]) : [];
    const at = alone ? fluff.findIndex((x) => isObj(x) && lower(x.name) === lower(r.name)) : -1;
    if (at < 0) continue;
    const span = r.to !== undefined && !fluff.some((x) => isObj(x) && lower(x.name) === lower(r.to)) ? valueSpanAt(raw, [`${r.prop}Fluff`, at, 'name']) : null;
    if (span) renames.push({ from: span.start, to: span.end + 1, insert: JSON.stringify(r.to) });
    else cut(`${r.prop}Fluff`, at);
  }
  if (!removed.length) return { text: raw, removed, warnings };

  const { edits, dangling } = linkEdits(raw, doc, targets, dropped);
  for (const name of dangling) warnings.push(`The book text still shows “${name}”, which is no longer in the file.`);
  const text = applyEdits(raw, [...gone].flatMap(([prop, at]) => cutsFor(raw, prop, at)), [...edits, ...renames]);
  JSON.parse(text);
  return { text, removed, warnings };
}

/** What a reply says about records it renamed and records to take out, by list: the old name to the new; the name to the one it copies, '' for none. */
export interface RecordMoves {
  renamed?: Record<string, Record<string, string>>;
  removed?: Record<string, Record<string, string>>;
}

/**
 * Carry out a reply's renames and removals on the merged text. `before` is
 * the file as it was asked about: a rename onto a record that was there and
 * didn't come back is refused, as it would lose one of the two.
 */
export function moveRecords(merged: string, before: Obj, sent: ReadonlySet<string>, moves: RecordMoves): RemoveResult & { renamed: string[] } {
  const warnings: string[] = [];
  const renamed: string[] = [];
  const taken = new Set<string>();
  const removals: Removal[] = [];
  const doc = JSON.parse(merged) as Obj;
  // Renamed in place, all in one pass over the file.
  const targets: Target = new Map();
  const names: TextEdit[] = [];
  const nameEdit = (path: (string | number)[], to: string): void => {
    const span = valueSpanAt(merged, [...path, 'name']);
    if (span) names.push({ from: span.start, to: span.end + 1, insert: JSON.stringify(to) });
  };
  const placesOf = (doc: Obj, prop: string, name: string): number[] =>
    (Array.isArray(doc[prop]) ? (doc[prop] as unknown[]) : []).flatMap((x, i) => (isObj(x) && lower(x.name) === lower(name) ? [i] : []));

  for (const [prop, pairs] of Object.entries(moves.renamed ?? {}))
    for (const [from, to] of Object.entries(pairs)) {
      if (!to.trim() || lower(from) === lower(to)) continue;
      const [at, ...more] = placesOf(doc, prop, from);
      if (at === undefined || more.length) {
        warnings.push(`“${from}” was not renamed to “${to}”: the file has ${more.length ? 'more than one record' : 'no record'} of that name.`);
        continue;
      }
      const wasThere = placesOf(before, prop, to).length > 0;
      const isSent = sent.has(`${prop}\0${lower(to)}`);
      if (wasThere && !isSent) {
        warnings.push(`“${from}” was not renamed: the file already has another “${to}”.`);
        continue;
      }
      if (isSent) {
        removals.push({ prop, index: at, name: String((doc[prop] as Obj[])[at].name), to });
        continue;
      }
      if (taken.has(`${prop}\0${lower(to)}`)) {
        warnings.push(`“${from}” was not renamed: another record was renamed to “${to}” too.`);
        continue;
      }
      taken.add(`${prop}\0${lower(to)}`);
      nameEdit([prop, at], to);
      const fluff = placesOf(doc, `${prop}Fluff`, from)[0];
      if (fluff !== undefined) nameEdit([`${prop}Fluff`, fluff], to);
      targets.set(prop, (targets.get(prop) ?? new Map<string, string>()).set(lower(from), to));
      renamed.push(`${prop}:${to}`);
    }
  const text = names.length ? applyEdits(merged, [], [...linkEdits(merged, doc, targets, new Map()).edits, ...names]) : merged;
  const now = names.length ? (JSON.parse(text) as Obj) : doc;

  for (const [prop, pairs] of Object.entries(moves.removed ?? {}))
    for (const [from, to] of Object.entries(pairs)) {
      const [at, ...more] = placesOf(now, prop, from);
      if (at === undefined || more.length || (to && !placesOf(now, prop, to).length) || (to && lower(to) === lower(from))) {
        warnings.push(`“${from}” was not removed: ${to && at !== undefined && !more.length ? `“${to}”, which should stand in for it, isn't another record of the file` : `the file has ${more.length ? 'more than one record' : 'no record'} of that name`}.`);
        continue;
      }
      removals.push({ prop, index: at, name: String((now[prop] as Obj[])[at].name), ...(to ? { to } : {}) });
    }

  const out = removeRecords(text, removals);
  return { ...out, warnings: [...warnings, ...out.warnings], renamed };
}

/** Text this short says too little to tell a copy by. */
const COPY_MIN = 40;

/**
 * The records that are old copies: their own name is no name (a page's
 * label, a name twice over, a placeholder), and one record of the list with
 * a sound name has the same text, word for word, or is what their name
 * comes to. Two that could be it is none.
 */
export function oldCopies(brew: Obj): Required<Removal>[] {
  const out: Required<Removal>[] = [];
  for (const g of pickableRecords(brew)) {
    if (g.prop.endsWith('Fluff')) continue;
    const broken = g.records.filter((r) => nameFlaws(r.name).length);
    if (!broken.length) continue;
    const list = brew[g.prop] as Obj[];
    const sound = g.records.filter((r) => !nameFlaws(r.name).length);
    const textOf = (i: number): string => {
      const t = JSON.stringify(list[i].entries ?? null);
      return t.length < COPY_MIN ? '' : t;
    };
    const byText = new Map<string, string[]>();
    for (const r of sound) if (textOf(r.index)) byText.set(textOf(r.index), [...(byText.get(textOf(r.index)) ?? []), r.name]);
    for (const r of broken) {
      const same = byText.get(textOf(r.index)) ?? [];
      const plain = plainNames(r.name);
      const named = same.length ? [] : sound.filter((x) => plain.includes(lower(x.name))).map((x) => x.name);
      const hits = same.length ? same : named;
      if (hits.length === 1) out.push({ ...r, to: hits[0] });
    }
  }
  return out;
}
