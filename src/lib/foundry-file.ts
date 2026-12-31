/**
 * lib/foundry-file.ts: which of Foundry's values that a comparison lists can go
 * into the homebrew file, and what that changes there, so the file is the one
 * true version of the book wherever it has a place for a value. The rest can only
 * be kept in the app (engine/foundry/saved-edits.ts). Nothing here writes.
 *
 * FLOW
 *   A table says which field a value would go to (engine/foundry/file-fields.ts)
 *   → the entry is built as it is and with the change in its record, as an export
 *   builds it, prepared data and prices included → the change is offered when
 *     - its own document then has Foundry's value there, and is otherwise the
 *       same, in the form Foundry stores,
 *     - no other document it makes has changed, and
 *     - the brew schema finds nothing new wrong with the record.
 *   So the table only proposes. All are tried together, and one after the other
 *   only when that fails.
 *
 * WHAT IT COSTS
 *   Nothing when the table has nothing for what's listed. Otherwise two builds of
 *   a file with only this entry in it, not the book, and one question to Foundry;
 *   each change tried by itself adds one of both. The rest is read once.
 *
 * OTHER ENTRIES
 *   One that copies this one, a magic variant of a base item and a creature with
 *   a copy of a spell take their fields from the record, so they follow the file,
 *   as when it's edited by hand, and read as changed since they were sent. They
 *   aren't in the trial. An entry that is itself made of a copy isn't offered:
 *   what it says and what it takes from the other can't be told apart here.
 */
import { compareDoc } from '#lib/engine/foundry/doc-merge.ts';
import type { Difference } from '#lib/engine/foundry/doc-merge.ts';
import { valueAt } from '#lib/engine/foundry/doc-units.ts';
import { putAt, same } from '#lib/engine/foundry/doc-values.ts';
import { fieldsFor, hasField } from '#lib/engine/foundry/file-fields.ts';
import {
  hasFields,
  placeOfRecord,
  withFields,
  type FieldSet,
} from '#lib/engine/foundry/json-edit.ts';
import type { EditChange } from '#lib/engine/foundry/saved-edits.ts';
import { docKey } from '#lib/engine/foundry/send-rows.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
  FOUNDRY_TYPES,
} from '#lib/engine/json-renderer/foundry/index.ts';
import {
  editFrom,
  readPack,
  split,
  type EntryComparison,
} from '#lib/foundry-compare.ts';
import {
  apiIo,
  brewAsExported,
  readOnce,
  TRIAL_PACKS,
  type ExportIo,
} from '#lib/foundry-export.ts';
import { loadSchemaValidator } from '#lib/schema-validator-client.ts';
import type { Obj } from '#lib/util.ts';

/** One change of the file, for these differences together. */
export interface FileOffer {
  ids: string[];
  sets: FieldSet[];
}

/** The errors a brew has by its schema. */
export type Validate = (brew: Obj) => string[];

const NONE = new Set<string>();

async function brewErrors(): Promise<Validate | null> {
  const state = await loadSchemaValidator();
  if (!state.ok) return null;
  return (brew) =>
    state.validator
      .validate(brew, 'brew')
      .map((i) => `${i.pointer}: ${i.message}`);
}

/** The lists whose entries are documents of their own; a base item is also what others are made of. */
const LISTS = new Set(
  FOUNDRY_TYPES.flatMap((t) => [
    t.key,
    ...(t.covers ?? []),
    ...(t.counts ?? []),
  ]),
);
LISTS.delete('baseitem');

/** The unit of a difference, as doc-units.ts calls it. */
const unitIn = (d: Difference): string => d.id.slice(d.id.lastIndexOf('|') + 1);

/** The file with this entry alone, with what its record is made of. */
function reduced(brew: Obj, prop: string, record: Obj): Obj {
  const out: Obj = Object.fromEntries(
    Object.entries(brew).filter(([key]) => !LISTS.has(key)),
  );
  if (prop !== 'baseitem') return { ...out, [prop]: [record] };
  const { name, source } = record;
  const all = (brew.baseitem as Obj[]).map((r) =>
    r.name === name && r.source === source ? record : r,
  );
  return { ...out, baseitem: all };
}

/** The documents of a build that isn't sent, by `docKey`. */
async function documentsOf(
  file: string,
  brew: Obj,
  io: ExportIo,
): Promise<Map<string, Obj> | null> {
  const made = await brewAsExported(file, { ...io, read: async () => brew });
  // Without the prices, what an item costs isn't what a send says.
  if (made.warnings.length) return null;
  const site = await io.siteFiles?.(made.brew);
  if (site && !site.complete) return null;
  const { packs } = exportForFoundry(
    made.brew,
    {
      source: brewSource(made.brew),
      rules: brewRules(made.brew),
      packs: { ...TRIAL_PACKS },
      world: { everySpell: true },
    },
    { siteFiles: site?.files ?? [], folders: false },
  );
  return new Map(
    packs.flatMap((p) =>
      p.documents.map((d) => [docKey(p.key, d.data._id), d.data as Obj]),
    ),
  );
}

interface Candidate extends FileOffer {
  changes: EditChange[];
}

/** What the table has for what's listed. */
function candidates(
  c: EntryComparison,
  record: Obj,
  { doc, prop }: NonNullable<EntryComparison['entry']>,
): Candidate[] {
  const built = c.unedited[doc];
  const own = c.differences.filter(
    (d) => d.doc === doc && !d.part.length && d.paths.length,
  );
  const found: Candidate[] = [];
  if (!built) return found;
  for (const d of own) {
    if (!hasField(prop, unitIn(d))) continue;
    const edit = editFrom(c, d);
    if ('no' in edit) continue;
    const target = structuredClone(built);
    for (const { path, now } of edit.changes) putAt(target, path, now);
    const to = fieldsFor(prop, unitIn(d), { record, built, target });
    if (!to || !hasFields(record, to.sets, 'was')) continue;
    const along = own.filter((o) => to.also?.includes(unitIn(o)));
    const edits = along.map((o) => editFrom(c, o));
    if (edits.some((e) => 'no' in e)) continue;
    found.push({
      ids: [d.id, ...along.map((o) => o.id)],
      sets: to.sets,
      changes: [
        edit.changes,
        ...edits.map((e) => ('no' in e ? [] : e.changes)),
      ].flat(),
    });
  }
  return found;
}

/** `io` for one trial: what it builds of differs only in the values it tries, so the site's files are the same too. */
function trialIo(io: ExportIo): ExportIo {
  const once = readOnce(io);
  let site: ReturnType<NonNullable<ExportIo['siteFiles']>> | undefined;
  return {
    ...once,
    ...(once.siteFiles && {
      siteFiles: (brew: Obj) => (site ??= once.siteFiles!(brew)),
    }),
  };
}

/** Tells whether changes of an entry's record come out right: see the header. null: nothing can be tried. */
async function trialOf(
  c: EntryComparison,
  given: ExportIo,
  loadValidate: () => Promise<Validate | null>,
): Promise<{
  all: Candidate[];
  fits: (some: Candidate[]) => Promise<boolean>;
} | null> {
  const { entry, target: to } = c;
  // Cheap to tell, and nearly always so: nothing is read for it.
  const isAny = c.differences.some(
    (d) =>
      d.doc === entry?.doc && !d.part.length && hasField(entry.prop, unitIn(d)),
  );
  if (!entry || !isAny) return null;
  const io = trialIo(given);
  const brew = await io.read(to.file);
  const record = placeOfRecord(brew, entry)?.record;
  if (!record || record._copy) return null;
  const all = candidates(c, record, entry);
  if (!all.length) return null;

  const buildWith = (r: Obj) =>
    documentsOf(to.file, reduced(brew, entry.prop, r), io);
  const before = await buildWith(record);
  const own = before?.get(entry.doc);
  if (!before || !own) return null;
  // By itself it has to come out as it did in the book.
  const isAsBuilt = all
    .flatMap((o) => o.changes)
    .every(({ path, was }) => same(valueAt(own, path), was, NONE));
  if (!isAsBuilt) return null;

  const validate = await loadValidate().catch(() => null);
  const errors = (r: Obj) =>
    validate?.({ _meta: brew._meta, [entry.prop]: [r] }) ?? [];
  let known: Set<string> | undefined;

  const fits = async (some: Candidate[]): Promise<boolean> => {
    const sets = some.flatMap((o) => o.sets);
    const changed = withFields(record, sets);
    if (!hasFields(changed, sets, 'now')) return false;
    known ??= new Set(errors(record));
    if (errors(changed).some((e) => !known!.has(e))) return false;
    const after = await buildWith(changed);
    const made = after?.get(entry.doc);
    if (!after || !made || after.size !== before.size) return false;
    for (const [key, doc] of before)
      if (key !== entry.doc && !same(after.get(key), doc, NONE)) return false;
    const wanted = structuredClone(own);
    for (const { path, now } of some.flatMap((o) => o.changes))
      putAt(wanted, path, now);
    const { forms } = await readPack(
      io,
      to.clientId,
      entry.pack,
      [],
      [wanted, made],
      () => entry.name,
    );
    const [foundry, file] = forms;
    if (!foundry || !file) return false;
    const [type] = split(entry.doc);
    const got = compareDoc(docKey(type, String(made._id)), entry.name, {
      sent: file,
      stored: file,
      file,
      foundry,
    });
    return !got.differences.length && !got.added.length;
  };
  return { all, fits };
}

const offerOf = ({ ids, sets }: Candidate): FileOffer => ({ ids, sets });

/** The comparison, with what of it can go into the file (`inFile`). What can't be tried isn't offered. */
export async function withFileOffers(
  c: EntryComparison,
  io: ExportIo = apiIo,
  loadValidate = brewErrors,
): Promise<EntryComparison> {
  try {
    const trial = await trialOf(c, io, loadValidate);
    if (!trial) return c;
    const { all, fits } = trial;
    if (await fits(all)) return { ...c, inFile: all.map(offerOf) };
    const right: Candidate[] = [];
    // Each beside those before it, so what's offered goes together.
    for (const one of all.length > 1 ? all : [])
      if (await fits([...right, one])) right.push(one);
    return right.length ? { ...c, inFile: right.map(offerOf) } : c;
  } catch {
    // The comparison stands, and all of it can still be kept in the app.
    return c;
  }
}

/** The changes for just these differences; null when they don't come out right together, or not all have one. */
export async function fitInFile(
  c: EntryComparison,
  ids: ReadonlySet<string>,
  io: ExportIo = apiIo,
  loadValidate = brewErrors,
): Promise<FileOffer[] | null> {
  const trial = await trialOf(c, io, loadValidate);
  const some = trial?.all.filter((o) => o.ids.some((id) => ids.has(id))) ?? [];
  const covered = new Set(some.flatMap((o) => o.ids));
  if (!some.length || ![...ids].every((id) => covered.has(id))) return null;
  return (await trial!.fits(some)) ? some.map(offerOf) : null;
}
