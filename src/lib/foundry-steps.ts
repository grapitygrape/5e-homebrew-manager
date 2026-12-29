/**
 * lib/foundry-steps.ts: what a send does about the Manual Steps journal that's
 * in the world already (`manualStepsJournal`, lib/foundry-export.ts). It's of no
 * entry and in no build, so the comparison of entries doesn't see it. It's told by
 * its own copy, as the rest is, and merged the same way.
 *
 * One a GM deleted stays away while its notes are the same: the journal itself
 * says to delete it when it isn't needed. With other notes there's something new
 * to say, so it goes again.
 *
 * One a send lost (lib/foundry-hold.ts) is of no entry whose Undo could put it
 * back, so the next send with notes does that first, and goes on from there.
 */
import { getEntryUndo, getSentCopies } from '#lib/api/index.ts';
import type { Added, Difference } from '#lib/engine/foundry/doc-merge.ts';
import { compareDocs, type EntryDoc } from '#lib/engine/foundry/entry-merge.ts';
import {
  isLost,
  isUuidOf,
  lastWent,
  mayBeLost,
  stampOf,
} from '#lib/engine/foundry/entry-undo.ts';
import type { Present, WorldLog } from '#lib/engine/foundry/send-log.ts';
import { docKey } from '#lib/engine/foundry/send-rows.ts';
import { brewSource } from '#lib/engine/json-renderer/foundry/index.ts';
import { fileForm, readPack, type LookedRows } from '#lib/foundry-compare.ts';
import {
  manualStepsJournal,
  STEPS_KEY,
  type ExportIo,
  type ExportRequest,
  type LeftEntry,
  type ManualSteps,
} from '#lib/foundry-export.ts';
import { SENDS, type Holder } from '#lib/foundry-hold.ts';
import { isAnswered, type OpenDoc } from '#lib/foundry-keep.ts';
import { MEANWHILE, mergeInto } from '#lib/foundry-merge.ts';
import type { TickedSend } from '#lib/foundry-send.ts';
import { errorText, type Obj } from '#lib/util.ts';

export interface StepsLook {
  key: string;
  name: string;
  /** What Foundry has of it, or had before a send lost it. */
  stamp: string;
  differences: Difference[];
  added: Added[];
  /** It differs, and no copy tells whose that is. */
  isOpen: boolean;
  lost: Obj | null;
  now: LookedRows;
}

/** The journal as it stands in a world; 'gone': someone deleted it, and it has nothing new to say; null: it isn't there. */
export async function lookSteps(
  {
    file,
    clientId,
    world,
    source,
    steps,
  }: {
    file: string;
    clientId: string;
    world: string;
    /** `brewSource`'s json. */
    source: string;
    steps: ManualSteps[];
  },
  log: WorldLog | undefined,
  present: Present,
  io: ExportIo,
): Promise<StepsLook | 'gone' | null> {
  const journal = manualStepsJournal(steps, source, file) as Obj;
  const id = String(journal._id);
  const key = docKey(STEPS_KEY, id);
  const name = String(journal.name);
  const packOf = (uuid: string): string =>
    uuid.split('.').slice(1, 3).join('.');
  const logged = log?.packs[STEPS_KEY];
  const at = present.ids.has(id)
    ? [...present.uuids]
        .filter(
          (u) => u.startsWith('Compendium.world.') && u.endsWith(`.${id}`),
        )
        .map(packOf)
    : [];
  const pack = logged && at.includes(logged) ? logged : (at[0] ?? logged);
  if (!pack || !present.packs.has(pack)) return null;
  const copy = (await getSentCopies(file, world, pack))[id];
  const isListed = [...present.uuids].some((uuid) => isUuidOf(uuid, pack, key));
  const held = isListed ? null : await getEntryUndo(file, world, SENDS);
  const gone = held ? mayBeLost(held)[key] : undefined;
  const lost = gone && isLost(gone, copy) ? (gone.doc as Obj) : null;
  if (!isListed && !lost && !copy) return null;
  const asked = [copy?.sent, copy?.stored, journal].filter(
    (d) => d !== undefined,
  );
  const read = await readPack(io, clientId, pack, [id], asked);
  const forms = [...read.forms];
  const sent = copy?.sent ? (forms.shift() ?? null) : null;
  const stored = copy?.stored ? (forms.shift() ?? null) : null;
  const foundry = read.has.get(id) ?? lost;
  if (!foundry) {
    if (isListed)
      throw new Error(`Foundry lists ${name}, but couldn't open it.`);
    return stampOf(sent) === stampOf(forms[0]) ? 'gone' : null;
  }
  const doc: EntryDoc = {
    name,
    versions: {
      sent,
      stored,
      file: fileForm(forms[0], journal, foundry),
      foundry,
    },
  };
  const compared = compareDocs({ [key]: doc });
  const group = { row: '', keys: [key] };
  const { differences, added } = compared;
  return {
    key,
    name,
    stamp: stampOf(foundry)!,
    differences,
    added,
    isOpen: differences.some((d) => d.under === 'unknown'),
    lost: read.has.has(id) ? null : lost,
    now: {
      comparisons: new Map(),
      problems: [],
      groups: [group],
      differences: new Map(differences.map((d) => [d.id, d])),
      compared: new Map([[group, compared]]),
      added: new Map(added.map((a) => [a.id, a])),
      rows: new Map(),
      lost: {},
      docs: { [key]: doc },
      files: compared.files,
      packs: { [STEPS_KEY]: pack },
      there: new Set([STEPS_KEY]),
      copies: { [key]: copy ?? null },
      counts: { [key]: copy ?? null },
      went: { [key]: lastWent(copy, []) },
      log,
    },
  };
}

/** What a send does with the journal. */
export interface StepsPlan {
  goes: boolean;
  /** How, when it's there; without, it's written over, or new. */
  merge?: ExportRequest['mergeSteps'];
  /** Nothing tells what was edited in it: a yes has to be for this. */
  open?: OpenDoc;
  both: { name: string }[];
  kept: { name: string }[];
  left: LeftEntry[];
}

export async function planSteps(
  req: TickedSend,
  from: {
    brew: Obj;
    holder: Holder;
    log: WorldLog | undefined;
    present: Present | undefined;
    /** The world's module hands its documents over. */
    readable: boolean;
    /** The send has no yes to writing over anything. */
    isGuarded: boolean;
    asked: Readonly<Record<string, string>> | undefined;
  },
  io: ExportIo,
): Promise<StepsPlan> {
  const { file, clientId, manualSteps: steps, withoutCopy, seen } = req;
  const { log, present, readable, isGuarded, asked } = from;
  const stays: StepsPlan = { goes: false, both: [], kept: [], left: [] };
  const goes: StepsPlan = { ...stays, goes: true };
  if (!steps?.length) return stays;
  if (req.module || req.merge) return goes;
  const { json: source } = brewSource(from.brew);
  const { _id: id, name: title } = manualStepsJournal(steps, source, file);
  const name = String(title);
  const leave = (why: string): StepsPlan => ({
    ...stays,
    left: [{ name, why }],
  });
  if (!readable)
    return isGuarded && present?.ids.has(String(id))
      ? {
          ...goes,
          open: { key: docKey(STEPS_KEY, String(id)), name, stamp: '' },
        }
      : goes;
  /** To all that's there, with no list of it. */
  const isBlanket = !isGuarded && !asked;
  if (!present)
    return isBlanket ? goes : leave("Nothing says whether it's there already.");
  /** A yes to everything, not only to one entry. */
  const isAll = !isGuarded && seen === undefined;
  let look: Awaited<ReturnType<typeof lookSteps>>;
  try {
    look = await lookSteps(
      { file, clientId, world: req.world.key, source, steps },
      log,
      present,
      io,
    );
  } catch (e) {
    return leave(errorText(e));
  }
  if (!look) return goes;
  if (look === 'gone') return isAll ? goes : stays;
  const { key, stamp, isOpen } = look;
  const open = isOpen ? { key, name, stamp } : undefined;
  const has = (side: Difference['under']): { name: string }[] =>
    look.differences.some((d) => d.under === side) ||
    (side === 'foundry' && look.added.length)
      ? [{ name }]
      : [];
  const isYes = isAll
    ? isBlanket || asked![key] === stamp
    : isGuarded &&
      isOpen &&
      withoutCopy === 'replace' &&
      isAnswered({ withoutCopy, asked }, key, stamp);
  if (isYes) return { ...goes, open };
  if (isAll && (isOpen || has('both').length || has('foundry').length))
    return leave(MEANWHILE);
  if (isOpen)
    return isGuarded
      ? { ...stays, open }
      : leave(
          'Nothing tells what was edited in it, and the yes was only for the entry. A send of the entry asks about it.',
        );
  return {
    ...goes,
    merge: mergeSteps(look, clientId, from.holder, io),
    both: has('both'),
    kept: has('foundry'),
  };
}

/** Writing it with what was edited in Foundry kept. */
function mergeSteps(
  { now, lost }: StepsLook,
  clientId: string,
  holder: Holder,
  io: ExportIo,
): NonNullable<ExportRequest['mergeSteps']> {
  const picked = new Set(
    [...now.differences.values()]
      .filter((d) => d.pick === 'file')
      .map((d) => d.id),
  );
  const { merge, openPack } = mergeInto(
    now,
    clientId,
    { picked, opens: true, holder },
    io,
  );
  return {
    merge,
    openPack: async (...ask) => {
      const opened = await openPack(...ask);
      if (lost) {
        const { failed } = await io.writePack(clientId, opened.pack, [lost]);
        if (!failed.length) holder.settle([...now.compared.keys()][0].keys);
      }
      return opened;
    },
  };
}
