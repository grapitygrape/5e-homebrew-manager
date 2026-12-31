/**
 * engine/foundry/send-log.ts: what Send to Foundry sent of a book, to which
 * world, and what that says about each entry now.
 *
 * The log is `foundry-send.json` beside the book's run
 * (services/intake-service.ts), with the entries ticked on the page. It is a
 * file of its own: Undo puts the run's state back, and must not take back a
 * send. How it stands is worded here too (`inWorldText`), so every list says
 * the same. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import type { SendRow } from './send-rows.ts';
import { wentAt } from './sent-copies.ts';

const VERSION = 1;

/** An entry as it last went to a world. */
export interface SentLine {
  at: string;
  /** When it last really went, if the update of `at` wrote nothing of it; '' if never. */
  written?: string;
  /** `versionHash` of what went. */
  hash: string;
  /** `SendRow.source` of what went. Beside the hash, so lines from before this was noted still stand. */
  source?: string;
  /** The uuids of its documents, and of those that went along with them. */
  docs: string[];
  /** The ids of entries it links to that weren't in the world: those links are dead until it goes again. */
  unlinked?: string[];
  /**
   * Something prepared for it may be in Foundry, for any of its parts: noted
   * before a send or update writes it, as that can stop halfway. False: it went
   * as text. Lines from before this was noted have neither.
   */
  prepared?: boolean;
}

export interface WorldLog {
  /** The world's name, to show while it's closed. */
  name: string;
  /** The last send. */
  at: string;
  /** Its compendia, by type key. */
  packs: Record<string, string>;
  /** By row id. */
  rows: Record<string, SentLine>;
}

export interface SendLog {
  version: typeof VERSION;
  /** The whole book is ticked, entries added to it later included. */
  all: boolean;
  /** The rows ticked, by id; empty with `all`. */
  ticked: string[];
  /**
   * Official features its classes list are copied where a world's modules don't
   * have them. Kept, as an update of one entry builds the same as the send did.
   */
  copyOfficial?: true;
  /** By `worldKey` (state/world-pick.svelte.ts). */
  worlds: Record<string, WorldLog>;
}

/** A world as its records are kept: the log here, and the copies and undo files beside it. */
export interface WorldRef {
  /** `worldKey` (state/world-pick.svelte.ts). */
  key: string;
  name: string;
  /** Its key by address, before its bridge said its own id: what's under that is merged into `key` (world-merge.ts). */
  was?: string;
}

/** What a send adds to the log. */
export interface SentUpdate {
  world: string;
  name: string;
  at: string;
  packs: Record<string, string>;
  /** By row id; null drops the line. */
  rows: Record<string, SentLine | null>;
  /** A compendium emptied before it was written: what the log had in it is gone. */
  emptied?: string;
}

/** What a world's compendia hold now. */
export interface Present {
  uuids: ReadonlySet<string>;
  ids: ReadonlySet<string>;
  /** Collection ids. */
  packs: ReadonlySet<string>;
}

export const emptySendLog = (): SendLog => ({ version: VERSION, all: false, ticked: [], worlds: {} });

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const stringsBy = (v: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));

function readWorld(v: Obj): WorldLog {
  const rows: Record<string, SentLine> = {};
  for (const [id, r] of Object.entries(isObj(v.rows) ? v.rows : {}))
    if (isObj(r) && typeof r.at === 'string' && typeof r.hash === 'string') rows[id] = { at: r.at, ...(typeof r.written === 'string' && { written: r.written }), hash: r.hash, ...(typeof r.source === 'string' && { source: r.source }), docs: strings(r.docs), ...(strings(r.unlinked).length && { unlinked: strings(r.unlinked) }), ...(typeof r.prepared === 'boolean' && { prepared: r.prepared }) };
  return { name: String(v.name ?? ''), at: String(v.at ?? ''), packs: stringsBy(v.packs), rows };
}

/** The log from its file. Throws when it's damaged or of another version: taken for empty, the next save would lose every world's. */
export function parseSendLog(text: string): SendLog {
  const raw: unknown = JSON.parse(text);
  if (!isObj(raw) || raw.version !== VERSION)
    throw new Error(`version ${isObj(raw) ? String(raw.version) : '?'} isn't one this app reads (${VERSION})`);
  const worlds = Object.entries(isObj(raw.worlds) ? raw.worlds : {}).flatMap(([key, w]) => (isObj(w) ? [[key, readWorld(w)] as const] : []));
  return { version: VERSION, all: raw.all === true, ticked: strings(raw.ticked), ...(raw.copyOfficial === true && { copyOfficial: true }), worlds: Object.fromEntries(worlds) };
}

export const sendLogText = (log: SendLog): string => `${JSON.stringify(log, null, 2)}\n`;

export function withSent(log: SendLog, u: SentUpdate): SendLog {
  const was = log.worlds[u.world];
  const inEmptied = (l: SentLine) => !!u.emptied && l.docs.some((d) => d.startsWith(`Compendium.${u.emptied}.`));
  const kept = Object.entries(was?.rows ?? {}).filter(([, l]) => !inEmptied(l));
  const rows = Object.entries({ ...Object.fromEntries(kept), ...u.rows }).filter((r): r is [string, SentLine] => r[1] !== null);
  return {
    ...log,
    worlds: {
      ...log.worlds,
      [u.world]: { name: u.name, at: u.at, packs: { ...was?.packs, ...u.packs }, rows: Object.fromEntries(rows) },
    },
  };
}

/**
 * The lines of entries whose version is another only because the book file was
 * brought in line with what Foundry got: they stand as sent.
 */
export const restamped = (log: WorldLog, before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): Record<string, SentLine> =>
  Object.fromEntries(
    Object.entries(log.rows).flatMap(([id, line]) => {
      const now = after.get(id);
      return now !== undefined && line.hash === before.get(id) && line.hash !== now ? [[id, { ...line, hash: now }]] : [];
    }),
  );

/** The world sent to last, by key. */
export const lastWorld = (log: SendLog): string | undefined =>
  Object.entries(log.worlds).sort(([, a], [, b]) => b.at.localeCompare(a.at))[0]?.[0];

export interface InWorld {
  is:
    | 'not-sent'
    | 'sent'
    /** Its text, its translation, or the book or rules its documents name are another now. */
    | 'changed'
    /** As it was sent, but something it links to has come after it. */
    | 'links'
    /** Sent, but some of it isn't in the world any more. */
    | 'removed'
    /** There, or some of it, but not in the log: sent before that was kept, or by a send Foundry took only part of. */
    | 'unknown-version';
  at?: string;
  /** With `removed`: nobody removed it. An update or a send took it out without meaning to. */
  lost?: true;
}

/** Whether another version went with that send than a send now would take. */
export const isOtherVersion = (row: SendRow, version: string, line: Pick<SentLine, 'hash' | 'source'>): boolean =>
  line.hash !== version || (line.source !== undefined && row.source !== undefined && line.source !== row.source);

/** Where an entry stands in a world. `version`: its `versionHash` now. `present`: null while the world isn't open. `lost`: uuids and `docKey`s of what went missing there by accident. */
export function inWorld(row: SendRow, version: string, line: SentLine | undefined, present: Present | null, lost: ReadonlySet<string> = new Set()): InWorld {
  if (!line) {
    if (row.docs.some((key) => present?.ids.has(key.slice(key.indexOf('|') + 1)))) return { is: 'unknown-version' };
    // A send that stopped partway logs nothing, and what it took out is only here.
    return present && row.docs.some((key) => lost.has(key)) ? { is: 'removed', lost: true } : { is: 'not-sent' };
  }
  const at = wentAt(line);
  const missing = present ? line.docs.filter((d) => !present.uuids.has(d)) : [];
  if (missing.length) return { is: 'removed', at, ...(missing.every((d) => lost.has(d)) && { lost: true }) };
  if (isOtherVersion(row, version, line)) return { is: 'changed', at };
  return { is: present && line.unlinked?.some((id) => present.ids.has(id)) ? 'links' : 'sent', at };
}

/**
 * Nothing that went with that send is in the world any more, what went along
 * included. With only some of it missing the entry is still there, and may hold a
 * GM's edits: `inWorld` says `removed` for both. One an update lost isn't the
 * creator's removal, which the caller has to look at (entry-undo.ts).
 */
export const isGone = (line: SentLine, present: Present): boolean => !line.docs.some((d) => present.uuids.has(d));

/** Some of it went to a module's compendium, not one of the world's own. */
export const inModule = (line: SentLine): boolean => line.docs.some((d) => !d.startsWith('Compendium.world.'));

/** "Dec 20", with the year when it isn't this one; '' for no date. */
export function shortDay(at: string | undefined): string {
  const d = new Date(at ?? '');
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const };
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...year });
}

/** "Sent Dec 20". */
export const sentOn = (at: string | undefined): string => `Sent ${shortDay(at)}`.trimEnd();

export function inWorldText(w: InWorld): string {
  if (w.is === 'sent') return sentOn(w.at);
  if (w.is === 'changed') return 'Changed since sent';
  if (w.is === 'removed') return w.lost ? 'Missing in Foundry' : 'Removed in Foundry';
  if (w.is === 'links') return 'Send again to link';
  return w.is === 'unknown-version' ? 'In Foundry, version unknown' : 'Not sent';
}
