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

const VERSION = 1;

/** An entry as it last went to a world. */
export interface SentLine {
  at: string;
  /** When it last really went, if the update of `at` wrote nothing of it; '' if never. */
  written?: string;
  /** `versionHash` of what went. */
  hash: string;
  /** The uuids of its documents, and of those that went along with them. */
  docs: string[];
  /** The ids of entries it links to that weren't in the world: those links are dead until it goes again. */
  unlinked?: string[];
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
  /** By `worldKey` (state/world-pick.svelte.ts). */
  worlds: Record<string, WorldLog>;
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
    if (isObj(r) && typeof r.at === 'string' && typeof r.hash === 'string') rows[id] = { at: r.at, ...(typeof r.written === 'string' && { written: r.written }), hash: r.hash, docs: strings(r.docs), ...(strings(r.unlinked).length && { unlinked: strings(r.unlinked) }) };
  return { name: String(v.name ?? ''), at: String(v.at ?? ''), packs: stringsBy(v.packs), rows };
}

/** The log from its file; empty when the file can't be read, as it only holds what a new send notes again. */
export function parseSendLog(text: string): SendLog {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return emptySendLog();
  }
  if (!isObj(raw) || raw.version !== VERSION) return emptySendLog();
  const worlds = Object.entries(isObj(raw.worlds) ? raw.worlds : {}).flatMap(([key, w]) => (isObj(w) ? [[key, readWorld(w)] as const] : []));
  return { version: VERSION, all: raw.all === true, ticked: strings(raw.ticked), worlds: Object.fromEntries(worlds) };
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
    /** Its text or its translation is another now. */
    | 'changed'
    /** As it was sent, but something it links to has come after it. */
    | 'links'
    /** Sent, but some of it isn't in the world any more. */
    | 'removed'
    /** There, but sent before the log was kept. */
    | 'unknown-version';
  at?: string;
  /** With `removed`: nobody removed it. An update or a send took it out without meaning to. */
  lost?: true;
}

/**
 * Whether nothing of what a line says went is in the world any more. With only
 * some of it missing the entry is still there, and may hold a GM's edits:
 * `inWorld` says `removed` for both. One an update lost isn't the creator's
 * removal, which the caller has to look at (entry-undo.ts).
 */
export const isGone = (line: SentLine, present: Present): boolean => !line.docs.some((d) => present.uuids.has(d));

/** Where an entry stands in a world. `version`: its `versionHash` now. `present`: null while the world isn't open. `lost`: uuids of what went missing there by accident. */
export function inWorld(row: SendRow, version: string, line: SentLine | undefined, present: Present | null, lost: ReadonlySet<string> = new Set()): InWorld {
  if (!line) {
    const main = row.docs[0]?.split('|')[1];
    return { is: main && present?.ids.has(main) ? 'unknown-version' : 'not-sent' };
  }
  const missing = present ? line.docs.filter((d) => !present.uuids.has(d)) : [];
  if (missing.length) return { is: 'removed', at: line.at, ...(missing.every((d) => lost.has(d)) && { lost: true }) };
  if (line.hash !== version) return { is: 'changed', at: line.at };
  return { is: present && line.unlinked?.some((id) => present.ids.has(id)) ? 'links' : 'sent', at: line.at };
}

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
