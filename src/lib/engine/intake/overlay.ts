/**
 * engine/intake/overlay.ts — accepted intake results, kept apart from the
 * brew and applied to a copy of it at Foundry export (and, for native
 * 5etools fields, at deploy), the way item prices are.
 *
 * INTENT
 *   The brew file is the creator's copy; the intake's accepted work lives
 *   in the manager's app data (`content/intake/<brew>/overlay.json`,
 *   intake-service.ts), not in the file (only "apply to file" writes its
 *   native half there, at the creator's choice). Each accepted
 *   record holds:
 *   - `side`: one side-data entry in the import tool's shape
 *     (`foundrySpell`…), put in front of the brew's own entries, so it is
 *     matched first and, with `_merge`, joins the converter's reading;
 *   - `removeSide`: the creator's own side data for the record is left out
 *     of the copy (review accepted that, one record at a time);
 *   - `native`: 5etools field values set on the record in the copy (the
 *     exporter turns proficiencies, resistances and the like into
 *     advancement; the site gets them too at deploy). "Apply to file"
 *     (apply-file.ts) can write them into the brew itself, at the creator's
 *     choice: each edit written gets `written` and is no longer applied; an
 *     edit with `from` (a deterministic fix, fixes.ts) applies only while
 *     the record still holds that value;
 *   - `scales`: kept for review; they ride in `side` as ScaleValue advancement.
 *
 * REUSE NOTES
 *   - Pure. `applyIntakeOverlay` never changes the brew it is given.
 *   - Records are found as the exporter matches side data (`recordKeyId`
 *     fields), so a renamed record's overlay simply stops applying; the
 *     state lists it as an orphan.
 */
import { isObj, type Obj } from '../../util.ts';
import { SIDE_ARRAY, sourceOf } from './families.ts';
import { keyFields, sideEntryKeys, sideKey, withSideData } from './reading.ts';
import type { CheckedRecord, NativeEdit } from './reply.ts';
import { getPath, onlyForFoundry, setPath } from './reply.ts';
import { recordKeyId, valueHash, type IntakeRecordKey, type IntakeState } from './state.ts';

export const INTAKE_OVERLAY_VERSION = 1;

export interface OverlayRecord {
  id: string;
  key: IntakeRecordKey;
  /** `recordHash` of the record when it was accepted. */
  hash: string;
  /** The call its reply came from. */
  call: string;
  /** The dnd5e version the proposal was made for. */
  dnd5e: string;
  acceptedAt: string;
  why: string;
  side?: { array: string; entry: Obj };
  /** CheckedRecord's `inline`. */
  inline?: string;
  removeSide?: boolean;
  native?: NativeEdit[];
  scales?: Obj[];
  leftOut?: Obj[];
}

export interface IntakeOverlay {
  version: typeof INTAKE_OVERLAY_VERSION;
  records: Record<string, OverlayRecord>;
}

export const emptyOverlay = (): IntakeOverlay => ({
  version: INTAKE_OVERLAY_VERSION,
  records: {},
});

/** An accepted proposal as an overlay record. */
export function overlayRecord(
  checked: CheckedRecord,
  extra: { hash: string; call: string; dnd5e: string; at: string },
): OverlayRecord {
  return {
    id: checked.id,
    key: checked.key,
    hash: extra.hash,
    call: extra.call,
    dnd5e: extra.dnd5e,
    acceptedAt: extra.at,
    why: checked.why,
    ...(checked.side ? { side: structuredClone(checked.side) } : {}),
    ...(checked.inline ? { inline: checked.inline } : {}),
    ...(checked.sideData === 'remove' ? { removeSide: true } : {}),
    ...(checked.native?.length ? { native: structuredClone(checked.native) } : {}),
    ...(checked.scales?.length ? { scales: structuredClone(checked.scales) } : {}),
    ...(checked.leftOut.length ? { leftOut: structuredClone(checked.leftOut) } : {}),
  };
}

/** The overlay with these records added (replacing earlier ones of the same id). */
export function withAccepted(overlay: IntakeOverlay, recs: OverlayRecord[]): IntakeOverlay {
  const records = { ...overlay.records };
  for (const r of recs) records[r.id] = r;
  return { ...overlay, records };
}

/** The overlay without these records. */
export function withoutRecords(overlay: IntakeOverlay, ids: string[]): IntakeOverlay {
  const records = { ...overlay.records };
  for (const id of ids) delete records[id];
  return { ...overlay, records };
}

/**
 * The overlay with only what the run still stands by. An entry sent as text
 * only, one the converter has right as it is, and one no answer passed for
 * have nothing in it, whatever an earlier answer put there.
 */
export function currentOverlay(overlay: IntakeOverlay, state: IntakeState): IntakeOverlay {
  const gone = Object.keys(overlay.records).filter((id) => {
    const r = state.records[id];
    if (!r || r.redo !== undefined) return false;
    return r.status === 'rejected' || r.status === 'kept' || (r.status === 'invalid' && !r.problems);
  });
  return gone.length ? withoutRecords(overlay, gone) : overlay;
}

/** What `decide` stores as `applied`: a hash of what the overlay holds for the record. */
export const appliedHash = (r: OverlayRecord): string =>
  valueHash({
    side: r.side ?? null,
    // Writing a native edit into the file ("apply to file") isn't a new decision.
    native: r.native?.map(({ written: _w, ...n }) => n) ?? null,
    removeSide: !!r.removeSide,
  });

/**
 * Whether the overlay still sets a native edit on `rec`: not once "apply to
 * file" wrote it into the brew, and, for an edit that names the value it
 * replaces (`from`), only while that value is still there.
 */
export function nativeApplies(rec: Obj, n: NativeEdit): boolean {
  if (n.written) return false;
  return n.from === undefined || valueHash(getPath(rec, n.field) ?? null) === valueHash(n.from);
}

// ---- applying ------------------------------------------------------------------

const lower = (v: unknown) => String(v ?? '').toLowerCase();

/** Brew arrays whose records are named by `id`, not `name` (an adventure's or book's text). */
export const ID_NAMED = new Set(['adventureData', 'bookData']);

/** Whether a brew record is the one `key` names (a side-data entry: the one `sideKey(key)` names). */
export function sameRecord(key: IntakeRecordKey, rec: Obj): boolean {
  const keys = keyFields(key);
  const named: Obj = {
    ...rec,
    source: sourceOf(rec),
    ...(ID_NAMED.has(key.prop) && rec.name === undefined ? { name: rec.id } : {}),
  };
  return Object.entries(keys).every(([k, v]) =>
    typeof v === 'number' ? Number(named[k]) === v : lower(named[k]) === lower(v),
  );
}

/** Where a key's record sits in a brew: its top-level array, or inside its parent. */
export function findRecord(brew: Obj, key: IntakeRecordKey): Obj | undefined {
  const arr = Array.isArray(brew[key.prop]) ? (brew[key.prop] as unknown[]) : [];
  return arr.find((r): r is Obj => isObj(r) && sameRecord(key, r));
}

/** Inline Foundry fields a record carries (`foundrySystem`…). */
const INLINE = /^(foundry[A-Z]|_foundryMerge$)/;

/** A hash of a record's own `foundry…` fields; undefined when it has none. */
export function inlineHash(rec: Obj): string | undefined {
  const own = Object.entries(rec).filter(([k]) => INLINE.test(k));
  return own.length ? valueHash(Object.fromEntries(own)) : undefined;
}

/**
 * A record's own `foundry…` fields, taken off it and made a side-data entry.
 * The exporter reads those fields before any entry, so left on the record they
 * would win over an accepted answer, and its changes would never show. Fields
 * the creator edited since the answer (`asked`: their hash then) do win.
 */
function takeInlineSide(rec: Obj, key: IntakeRecordKey, asked: string | undefined): Obj | undefined {
  if (!asked || inlineHash(rec) !== asked) return undefined;
  const entry: Obj = {};
  for (const k of Object.keys(rec)) {
    if (!INLINE.test(k)) continue;
    entry[k === '_foundryMerge' ? '_merge' : k.charAt(7).toLowerCase() + k.slice(8)] = rec[k];
    delete rec[k];
  }
  return Object.keys(entry).length ? { ...entry, ...sideEntryKeys(key) } : undefined;
}

export interface ApplyOptions {
  /** Side data (Foundry export). Default true. */
  side?: boolean;
  /** Native 5etools fields (export and deploy). Default true. */
  native?: boolean;
}

export interface ApplyReport {
  side: number;
  /** The creator's side data left out: array entries and inline fields. */
  removed: number;
  native: number;
  /** Overlay records whose record the brew no longer has. */
  missing: string[];
}

/**
 * A copy of `brew` with the overlay applied: the creator's side data for
 * accepted "remove" records left out, native fields set, and the accepted
 * side-data entries in front of the brew's own.
 */
export function applyIntakeOverlay(
  brew: Obj,
  overlay: IntakeOverlay,
  opts: ApplyOptions = {},
): { brew: Obj; report: ApplyReport } {
  const report: ApplyReport = { side: 0, removed: 0, native: 0, missing: [] };
  const records = Object.values(overlay.records);
  if (!records.length) return { brew, report };
  const doSide = opts.side !== false;
  const doNative = opts.native !== false;
  const out = structuredClone(brew);
  for (const r of records) {
    const top = !['trait', 'action', 'bonus', 'reaction', 'legendary', 'mythic', 'raceFeature', 'backgroundFeature'].includes(r.key.prop);
    const rec = top ? findRecord(out, r.key) : undefined;
    if (top && !rec) {
      report.missing.push(r.id);
      continue;
    }
    if (doNative && rec && r.native?.length) {
      for (const n of r.native) {
        if (!nativeApplies(rec, n)) continue;
        if (onlyForFoundry(r.key.prop, n)) {
          if (!doSide) continue;
          rec[n.field] = [];
        } else setPath(rec, n.field, structuredClone(n.value));
        report.native++;
      }
    }
    if (doSide && r.removeSide) {
      if (rec)
        for (const k of Object.keys(rec))
          if (INLINE.test(k)) {
            delete rec[k];
            report.removed++;
          }
      const arrays = r.key.prop === 'baseitem' ? ['foundryBaseitem', 'foundryItem'] : [SIDE_ARRAY[r.key.prop]];
      for (const [k, list] of Object.entries(out)) {
        if (!arrays.includes(k) || !Array.isArray(list)) continue;
        const kept = list.filter((e) => !(isObj(e) && sameRecord(sideKey(r.key), e)));
        report.removed += list.length - kept.length;
        out[k] = kept;
      }
    }
  }
  if (!doSide) return { brew: out, report };
  const arrays: Record<string, Obj[]> = {};
  for (const r of records)
    if (r.side) {
      const list = (arrays[r.side.array] ??= []);
      list.push(r.side.entry);
      const rec = findRecord(out, r.key);
      const theirs = rec && takeInlineSide(rec, r.key, r.inline);
      if (theirs) list.push(theirs);
      report.side++;
    }
  return { brew: withSideData(out, arrays), report };
}

// ---- the file ------------------------------------------------------------------

/** Read an overlay file; unreadable records are dropped with a problem each. `unread`: nothing of it could be read. */
export function parseIntakeOverlay(text: string): { overlay: IntakeOverlay; problems: string[]; unread?: true } {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { overlay: emptyOverlay(), problems: [`not JSON: ${(e as Error).message}`], unread: true };
  }
  if (!isObj(raw) || raw.version !== INTAKE_OVERLAY_VERSION)
    return { overlay: emptyOverlay(), problems: ['not an intake overlay this app reads'], unread: true };
  const overlay = emptyOverlay();
  for (const r of Array.isArray(raw.records) ? raw.records : []) {
    if (!isObj(r) || !isObj(r.key) || typeof r.key.prop !== 'string' || typeof r.key.name !== 'string') {
      problems.push(`a record it can't read: ${JSON.stringify(r).slice(0, 120)}`);
      continue;
    }
    const rec = r as unknown as OverlayRecord;
    overlay.records[recordKeyId(rec.key)] = { ...rec, id: recordKeyId(rec.key) };
  }
  return { overlay, problems };
}

/** The file's text: records sorted by id, so the same overlay writes the same text. */
export function intakeOverlayText(overlay: IntakeOverlay): string {
  const records = Object.keys(overlay.records)
    .sort()
    .map((id) => overlay.records[id]);
  return `${JSON.stringify({ version: overlay.version, records }, null, 2)}\n`;
}

/** How many entries have a fix for the homebrew file that isn't in it yet. */
export const fixesWaiting = (overlay: IntakeOverlay | undefined): number =>
  Object.values(overlay?.records ?? {}).filter((r) => r.native?.some((n) => !n.written && !onlyForFoundry(r.key.prop, n))).length;
