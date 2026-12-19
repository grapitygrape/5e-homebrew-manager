/**
 * engine/build/names — record names as a book's headings printed them. A book
 * that sets names in capitals with a number ("2 BAFFLED CANDLE", the number
 * its picture's badge) comes back from the agent that way. The file gets the
 * converter's cleanup (convert/lines.ts `headingName`), and every mention of
 * the old name follows: tags, uids in lists, and fluff or Foundry data that
 * find their record by name.
 */
import { isObj, type Obj } from '../../util.ts';
import { headingName } from '../convert/lines.ts';

/** Old name to clean name, for each record of `lists` whose name the cleanup changes. */
export function nameFixes(lists: Iterable<Obj[]>): Map<string, string> {
  const out = new Map<string, string>();
  for (const list of lists)
    for (const r of list) {
      if (!isObj(r) || typeof r.name !== 'string') continue;
      const clean = headingName(r.name);
      if (clean !== r.name) out.set(r.name, clean);
    }
  return out;
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * `brew` (or any object of record lists) with each old name in `fixes` made
 * the clean one: the names of its records and their `_copy`, and mentions
 * in text ("{@item 2 BAFFLED CANDLE|SRC}", "2 BAFFLED CANDLE|SRC" in a
 * list). Lists under `_` keys are left alone.
 */
export function renameRecords<T extends Obj>(brew: T, fixes: ReadonlyMap<string, string>): T {
  if (!fixes.size) return brew;
  const byLower = new Map([...fixes].map(([old, clean]) => [old.toLowerCase(), clean]));
  const clean = (old: string): string => byLower.get(old.toLowerCase()) ?? old;
  // Longest first, so a name that starts another isn't matched in its place.
  const names = [...fixes.keys()].sort((a, b) => b.length - a.length).map(escape).join('|');
  const tag = new RegExp(`(\\{@\\w+ )(${names})(?=[|}])`, 'gi');
  const uid = new RegExp(`^(${names})(?=\\|)`, 'i');
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(tag, (_m, open: string, old: string) => open + clean(old)).replace(uid, clean);
    if (Array.isArray(v)) return v.map(walk);
    if (!isObj(v)) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
  };
  const record = (r: unknown): unknown => {
    const out = walk(r);
    if (!isObj(out)) return out;
    if (typeof out.name === 'string') out.name = clean(out.name);
    if (isObj(out._copy) && typeof out._copy.name === 'string') out._copy = { ...out._copy, name: clean(out._copy.name) };
    return out;
  };
  return Object.fromEntries(
    Object.entries(brew).map(([prop, list]) => [prop, prop.startsWith('_') ? list : Array.isArray(list) ? list.map(record) : walk(list)]),
  ) as T;
}
