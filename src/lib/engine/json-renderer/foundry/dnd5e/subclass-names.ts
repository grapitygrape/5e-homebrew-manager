// Generated copy, edits will be replaced.
/**
 * Formulas that still name a subclass by its short name.
 *
 * A subclass's identifier was its short name ("briar") and is its full name
 * without "of" and "the" now ("path-briar", decision 88). Side data and
 * answers accepted before still say `@scale.briar.thorn`, which Foundry
 * reads as nothing, so they are changed to the name the subclass has.
 */
import { slugify } from '../read/class.ts';
import type { ExportedDocument, ExportedPack } from './types.ts';

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const low = (v: unknown) => String(v ?? '').toLowerCase();

interface Renamed {
  /** Class, class source and short name: whose features these are. */
  key: string;
  from: string;
  to: string;
  scales: Set<string>;
}

const system = (doc: ExportedDocument): Raw =>
  isObject(doc.data.system) ? doc.data.system : {};

/** The scale values a document defines, by identifier. */
function scalesOf(doc: ExportedDocument): Set<string> {
  const out = new Set<string>();
  for (const a of Object.values(system(doc).advancement ?? {}))
    if (isObject(a) && a.type === 'ScaleValue' && isObject(a.configuration))
      out.add(String(a.configuration.identifier));
  return out;
}

const ownerKey = (r: Raw, shortName: unknown) =>
  [r.className, r.classSource, shortName].map(low).join('|');

export function followSubclassNames(packs: ExportedPack[]): void {
  const docs = packs.flatMap((p) => p.documents);
  const renamed = new Map<string, Renamed[]>();
  // What each identifier has now: a name still in use stays.
  const scales = new Map<string, Set<string>>();
  const subclasses = new Set<string>();
  for (const doc of docs) {
    const identifier = String(system(doc).identifier ?? '');
    const own = scalesOf(doc);
    if (own.size)
      scales.set(
        identifier,
        new Set([...(scales.get(identifier) ?? []), ...own]),
      );
    if (doc.origin?.prop !== 'subclass') continue;
    subclasses.add(identifier);
    const r = doc.origin.record as Raw;
    const shortName = r.shortName || r.name;
    const from = slugify(String(shortName));
    if (from !== identifier)
      renamed.set(from, [
        ...(renamed.get(from) ?? []),
        { key: ownerKey(r, shortName), from, to: identifier, scales: own },
      ]);
  }
  if (!renamed.size) return;

  for (const doc of docs) {
    const r = (doc.origin?.record ?? {}) as Raw;
    const key = ownerKey(r, r.subclassShortName ?? r.shortName);
    /** The subclass a short name means here: the document's own, else the
     * only one that had it. */
    const find = (from: string): Renamed | undefined => {
      const all = renamed.get(from) ?? [];
      return (
        all.find((x) => x.key === key) ??
        (all.length === 1 ? all[0] : undefined)
      );
    };
    const text = (s: string): string =>
      s
        .replace(/@scale\.([\w-]+)\.([\w-]+)/g, (ref, from, scale) => {
          const to = find(from);
          return to?.scales.has(scale) && !scales.get(from)?.has(scale)
            ? `@scale.${to.to}.${scale}`
            : ref;
        })
        .replace(/@subclasses\.([\w-]+)/g, (ref, from) => {
          const to = find(from);
          return to && !subclasses.has(from) ? `@subclasses.${to.to}` : ref;
        });
    // A copy where something changes: the record's own data stays as it is.
    const walk = (v: unknown): unknown => {
      if (typeof v === 'string') return v.includes('@') ? text(v) : v;
      if (Array.isArray(v)) {
        const out = v.map(walk);
        return out.some((x, i) => x !== v[i]) ? out : v;
      }
      if (!isObject(v)) return v;
      let out = v;
      for (const [k, x] of Object.entries(v)) {
        const y = walk(x);
        if (y !== x)
          out = out === v ? { ...v, [k]: y } : Object.assign(out, { [k]: y });
      }
      return out;
    };
    doc.data = walk(doc.data) as typeof doc.data;
  }
}
