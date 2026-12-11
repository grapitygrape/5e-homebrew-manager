/**
 * engine/drafts.ts — the prose a conversion came from, kept as a Markdown
 * file beside the brew (`<homebrew repo>/_drafts/<brew>/<time>.md`). Pure.
 *
 * FORMAT
 *   Frontmatter lists the records the conversion produced, one JSON object
 *   per line (JSON is valid YAML, so it reads as YAML too); everything after
 *   the closing `---` is the prose, exactly as pasted.
 *
 *   ---
 *   records:
 *     - {"prop":"item","name":"Cloak of Embers","source":"JeffEmbers"}
 *   ---
 *   Cloak of Embers
 *   …
 */

export interface DraftRecord {
  prop: string;
  name: string;
  source: string;
}

export interface Draft {
  /** The draft's file name, `2026-12-10-143005.md`. */
  file: string;
  records: DraftRecord[];
  prose: string;
}

export interface DraftRename {
  from: DraftRecord;
  to: DraftRecord;
}

const FENCE = '---';

export function draftText(records: DraftRecord[], prose: string): string {
  const lines = records.map(
    (r) =>
      `  - ${JSON.stringify({ prop: r.prop, name: r.name, source: r.source })}`,
  );
  return [FENCE, 'records:', ...lines, FENCE, prose].join('\n');
}

/** Records and prose, or null when `text` has no frontmatter. */
export function parseDraft(
  text: string,
): { records: DraftRecord[]; prose: string } | null {
  const lines = text.split(/\r?\n/);
  // Editors may add a BOM or leave spaces after a fence.
  const isFence = (line: string) =>
    line.replace(/^\uFEFF/, '').trimEnd() === FENCE;
  if (!isFence(lines[0])) return null;
  const end = lines.findIndex((l, i) => i > 0 && isFence(l));
  if (end < 0) return null;
  const records: DraftRecord[] = [];
  for (const line of lines.slice(1, end)) {
    const m = /^\s*-\s*(\{.*\})\s*$/.exec(line);
    if (!m) continue;
    try {
      const o = JSON.parse(m[1]) as Partial<DraftRecord>;
      if (typeof o.prop === 'string' && typeof o.name === 'string')
        records.push({
          prop: o.prop,
          name: o.name,
          source: typeof o.source === 'string' ? o.source : '',
        });
    } catch {
      // A hand-edited line that isn't JSON names nothing.
    }
  }
  // Offset into the original text, so the prose keeps its own line endings.
  let at = 0;
  for (let i = 0; i <= end; i++) {
    at += lines[i].length;
    at += text.startsWith('\r\n', at) ? 2 : text[at] === '\n' ? 1 : 0;
  }
  return { records, prose: text.slice(at) };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `yyyy-mm-dd-hhmmss.md`, local time, so names sort by age. */
export function draftFileName(now: Date): string {
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `${day}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.md`;
}

const sameRecord = (a: DraftRecord, b: DraftRecord) =>
  a.prop === b.prop && a.name === b.name && a.source === b.source;

/** The drafts that list `rec`, newest first. */
export function draftsFor(drafts: Draft[], rec: DraftRecord): Draft[] {
  return drafts
    .filter((d) => d.records.some((r) => sameRecord(r, rec)))
    .sort((a, b) => b.file.localeCompare(a.file));
}

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Records renamed between two versions of a brew: in each array that kept
 * its length, every index whose name or source changed. Adds and removes
 * shift indices, so arrays that changed length are skipped.
 */
export function renamedRecords(before: Rec, after: Rec): DraftRename[] {
  const out: DraftRename[] = [];
  for (const [prop, list] of Object.entries(after)) {
    const old = before[prop];
    if (!Array.isArray(list) || !Array.isArray(old)) continue;
    if (old.length !== list.length) continue;
    const keys = (arr: unknown[]) =>
      new Set(
        arr.map((x) =>
          x && typeof x === 'object'
            ? `${str((x as Rec).name)}\0${str((x as Rec).source)}`
            : '',
        ),
      );
    const oldKeys = keys(old);
    const newKeys = keys(list);
    list.forEach((e, i) => {
      const o = old[i];
      if (!e || typeof e !== 'object' || !o || typeof o !== 'object') return;
      const from = {
        prop,
        name: str((o as Rec).name),
        source: str((o as Rec).source),
      };
      const to = {
        prop,
        name: str((e as Rec).name),
        source: str((e as Rec).source),
      };
      if (!from.name || sameRecord(from, to)) return;
      // A record that still exists, or a name that already did, moved: a
      // delete plus an add, or a reorder, not a rename.
      if (newKeys.has(`${from.name}\0${from.source}`)) return;
      if (oldKeys.has(`${to.name}\0${to.source}`)) return;
      out.push({ from, to });
    });
  }
  return out;
}

/**
 * A queued draft's records as of the save: renames made since the merge
 * (`merged`, the brew just after it) followed, records no longer in `saved`
 * (an undone merge) dropped.
 */
export function pendingRecords(
  records: DraftRecord[],
  merged: Rec,
  saved: Rec,
): DraftRecord[] {
  const renames = renamedRecords(merged, saved);
  const present = (r: DraftRecord) => {
    const list = saved[r.prop];
    return (
      Array.isArray(list) &&
      list.some(
        (e) =>
          e &&
          typeof e === 'object' &&
          str((e as Rec).name) === r.name &&
          str((e as Rec).source) === r.source,
      )
    );
  };
  return records
    .map((r) => renames.find((x) => sameRecord(x.from, r))?.to ?? r)
    .filter(present);
}

/** `text` with renamed records updated, or null when it lists none of them. */
export function renameInDraft(
  text: string,
  renames: DraftRename[],
): string | null {
  const draft = parseDraft(text);
  if (!draft) return null;
  let changed = false;
  const records = draft.records.map((r) => {
    const hit = renames.find((x) => sameRecord(x.from, r));
    if (!hit) return r;
    changed = true;
    return hit.to;
  });
  return changed ? draftText(records, draft.prose) : null;
}
