/**
 * engine/foundry/entry-merge.ts: doc-merge.ts over all the documents of an
 * entry, and what an update makes of each.
 *
 * LINKS TO A PART OF ANOTHER DOCUMENT
 *   A deck's table links to its cards' pages. `compareDoc` gives the file's
 *   parts Foundry's ids and mends the links inside the document; those in the
 *   entry's other documents follow here, before they're compared, or each would
 *   read as a change and be written as a dead link. A link from another entry
 *   isn't seen.
 *
 * WHAT IS KEPT AFTER
 *   `sent` is the file's version, with Foundry's ids. `stored` is what Foundry
 *   has, with the file's value for each difference left as Foundry's, so that
 *   reads as an edit the next time. A difference that couldn't be settled
 *   (`later`) keeps what was kept before, so it's listed the same again. So
 *   does a field that wasn't listed because dnd5e uses neither side's
 *   (`unused`): nobody was asked, and it's listed once it counts.
 *
 * Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import {
  compareDoc,
  partAt,
  partIds,
  samePlaces,
  takeUnits,
  type Added,
  type Difference,
  type Unused,
  type Versions,
} from './doc-merge.ts';
import { isGear, partKey, partsIn, STEP_KINDS } from './doc-parts.ts';

/** One document of an entry; `versions` as `packRead` gives them. */
export interface EntryDoc {
  name: string;
  versions: Versions;
}

/** New part ids, by the document's id and each step to the part. */
type Moved = ReadonlyMap<string, string>;

/** A link's document, and the steps to a part of it. */
const PART_LINK =
  /(Compendium\.[\w-]+\.[\w-]+\.[A-Za-z]+\.)([A-Za-z0-9]{16})((?:\.[A-Za-z]+\.[A-Za-z0-9]{16})+)/g;

/** `doc` with its links to other documents' parts as `moved` has them. */
function followParts(doc: Obj, moved: Moved): Obj {
  const relink = (text: string): string =>
    text.replace(PART_LINK, (link, start: string, id: string, rest: string) => {
      // `compareDoc` mends the links inside a document.
      if (id === doc._id) return link;
      let at = id;
      const steps = rest.slice(1).split('.');
      for (let i = 1; i < steps.length; i += 2) {
        at += `|${STEP_KINDS.get(steps[i - 1])}:${steps[i]}`;
        steps[i] = moved.get(at) ?? steps[i];
      }
      return `${start}${id}.${steps.join('.')}`;
    });
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') return relink(value);
    if (Array.isArray(value)) return value.map(walk);
    if (!isObj(value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, walk(v)]),
    );
  };
  return moved.size ? (walk(doc) as Obj) : doc;
}

/**
 * The parts whose id is another in `after`, which has the same ones in the same
 * order: by the document's id and the path in `before`, that id.
 */
const movedIn = (before: Obj, after: Obj): [string, string][] =>
  samePlaces(before, after).flatMap(([was, now]) => {
    const { id } = now.at(-1)!;
    const path = [String(before._id), ...was.map(partKey)].join('|');
    return was.at(-1)!.id === id ? [] : [[path, id]];
  });

const textOf = (doc: Obj): string =>
  JSON.stringify(doc, (key, value: unknown) =>
    key === '_stats' ? undefined : value,
  );

/**
 * Whether the file and Foundry both have a document just as it last went, so
 * `compareDoc` would list nothing: most of a book that's sent again. Listed also
 * when nobody touched them since: a part Foundry has that wasn't sent, and a
 * creature's gear that is another in its compendium now.
 */
function isAsSent({ sent, stored, file, foundry }: Versions): boolean {
  if (!sent || !stored || !file || !foundry) return false;
  if (textOf(file) !== textOf(sent) || textOf(foundry) !== textOf(stored))
    return false;
  if (partsIn(file).some((p) => p.kind === 'items' && isGear(p.data)))
    return false;
  const went = partIds([sent]);
  return [...partIds([foundry])].every((id) => went.has(id));
}

/** A part paired by what it links to can move once that has: rarely twice. */
const PASSES = 4;

/** What differs in an entry's documents, by `docKey`, and each one's `file` as `takeUnits` takes it. */
export function compareDocs(docs: Readonly<Record<string, EntryDoc>>): {
  differences: Difference[];
  /** What only Foundry has, put there by someone. */
  added: Added[];
  /** What's changed and not listed, for `Settled`. */
  unused: Unused[];
  files: Record<string, Obj | null>;
} {
  let moved: Moved = new Map();
  for (let pass = 1; ; pass++) {
    const compared = Object.entries(docs).map(([key, d]) => {
      const { file, plain } = d.versions;
      const versions = {
        ...d.versions,
        file: file && followParts(file, moved),
        ...(plain && { plain: followParts(plain, moved) }),
      };
      const got = isAsSent(versions)
        ? { differences: [], added: [], unused: [], file: versions.file }
        : compareDoc(key, d.name, versions);
      return { key, was: file, ...got };
    });
    const now = new Map(
      compared.flatMap(({ was, file }) =>
        was && file ? movedIn(was, file) : [],
      ),
    );
    const settled =
      now.size === moved.size &&
      [...now].every(([part, id]) => moved.get(part) === id);
    if (settled || pass === PASSES)
      return {
        differences: compared.flatMap((c) => c.differences),
        added: compared.flatMap((c) => c.added),
        unused: compared.flatMap((c) => c.unused),
        files: Object.fromEntries(
          compared.map(({ key, file }) => [
            key,
            file && !settled ? followParts(file, now) : file,
          ]),
        ),
      };
    moved = now;
  }
}

/** A document's differences, by what becomes of each. */
export interface Settled {
  /** The file's goes to Foundry. */
  take: Difference[];
  /** Foundry's stays, by choice. */
  keep: Difference[];
  /** Foundry's stays, and it's asked again. */
  later: Difference[];
  /** `compareDocs`' ones of the document. */
  unused: Unused[];
}

/** What an update makes of a document both sides have; `file`: `compareDocs`' one. */
export function mergeDoc(
  { sent, stored, foundry }: Versions & { foundry: Obj },
  file: Obj,
  { take, keep, later, unused }: Settled,
): { write: Obj; sent: Obj; stored: (now: Obj) => Obj } {
  const was = stored ?? sent;
  // Of a part nothing was kept of before, Foundry's reads as an edit, as with `keep`.
  const isKnown = ({ part }: Unused): boolean =>
    !!sent && !!was && !!partAt(sent, part) && !!partAt(was, part);
  const open = [...later, ...unused.filter(isKnown)];
  const edits = [...keep, ...unused.filter((u) => !isKnown(u))];
  return {
    write: takeUnits(foundry, file, take),
    sent: takeUnits(file, sent ?? foundry, open),
    stored: (now) => takeUnits(takeUnits(now, file, edits), was ?? now, open),
  };
}

/** `value` without version stamps, which each write sets anew. */
export function unstamped(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(unstamped);
  if (!isObj(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => k !== '_stats')
      .map(([k, v]) => [k, unstamped(v)]),
  );
}
