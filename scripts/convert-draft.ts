/**
 * convert-draft.ts — draft a book config from the book, and check a draft against a hand-checked config.
 *
 *   node --experimental-strip-types scripts/convert-draft.ts <book.md> --pdftext <text.txt> --outline <outline.json>
 *        [--pdfmeta meta.json] [--pdf book.pdf] [--data ../5e/data] [--out book.json] [--against book.json]
 *
 * The TS port of the toolkit's init_book.py guesses (convert/draft-config.ts) on files already read from the
 * PDF: its text (pages split by form feeds) and bookmarks (outline.json lines), as the toolkit's pdftotext and
 * make_outline.py or `npm run convert:pdf` write them, and its document information ({title, author,
 * creationDate}: convert:pdf's pdfjs-meta.json). Given a markdown file it uses the raw export beside it
 * (<Book>.raw.md) when there is one, and the folder's *_meta.json, as init_book.py does. Paths in the draft are
 * relative to --out's folder (default: the current folder). Prints the notes (the guesses to check), and
 * writes the draft to --out as JSON. --against compares the draft with another config (a hand-checked book.json,
 * or init_book.py's draft from the same inputs), field by field: same, differs with a note, differs without one.
 * A setting either config leaves out counts as its default (BOOK_CONFIG_DEFAULTS); a setting only the other config
 * has and the draft never makes (a book's colour, the output file) is counted apart, and so are paths (`inputs`,
 * `checks.site`: where the files are on this machine). Both configs go through the config check
 * (convert/config-check.ts), whose errors and warnings are printed.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import {
  BOOK_CONFIG_DEFAULTS,
  checkBookConfig,
  draftBookConfig,
  type DraftNote,
  type OutlineEntry,
  type PdfInfo,
} from '../src/lib/engine/convert/index.ts';

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const pdfTextPath = opt('--pdftext');
const outlinePath = opt('--outline');
const pdfMetaPath = opt('--pdfmeta');
const pdfPath = opt('--pdf');
const dataOpt = opt('--data');
const labelSuffix = opt('--label-suffix');
const outPath = opt('--out');
const againstPath = opt('--against');
const [mdArg] = args;
if (!mdArg || !pdfTextPath || !outlinePath) {
  console.error(
    'usage: convert-draft.ts <book.md> --pdftext <text.txt> --outline <outline.json> [--pdfmeta meta.json] [--pdf book.pdf] [--data dir] [--label-suffix " (mine)"] [--out book.json] [--against book.json]',
  );
  process.exit(2);
}

// The raw export beside the cleaned one, and the folder's marker _meta.json (init_book.py find_markdown).
const mdIn = resolve(mdArg);
const raw = mdIn.endsWith('.raw.md') ? mdIn : mdIn.slice(0, -3) + '.raw.md';
const md = existsSync(raw) ? raw : mdIn;
const metaName = readdirSync(dirname(md)).find((f) => f.endsWith('_meta.json'));
const meta = metaName ? join(dirname(md), metaName) : undefined;

const work = dirname(resolve(outPath ?? 'book.json'));
const rel = (p?: string) =>
  p ? relative(work, resolve(p)).replace(/\\/g, '/') : null;
const data = resolve(dataOpt ?? join(work, '..', '5e', 'data'));
const site = dirname(data);
const fileName = pdfPath
  ? basename(pdfPath).replace(/\.[^.]*$/, '')
  : basename(pdfTextPath).replace(/\.pdf\.txt$|\.txt$/, '');

/** Book configs allow // comments (outside strings). */
const stripComments = (t: string) =>
  t.replace(
    /("(?:[^"\\]|\\.)*")|\/\/[^\n]*/g,
    (_m, str: string | undefined) => str ?? '',
  );

const { config, notes } = draftBookConfig({
  markdown: readFileSync(md, 'utf8'),
  pdfText: readFileSync(pdfTextPath, 'utf8'),
  outline: JSON.parse(readFileSync(outlinePath, 'utf8')) as OutlineEntry[],
  info: pdfMetaPath
    ? (JSON.parse(readFileSync(pdfMetaPath, 'utf8')) as PdfInfo)
    : undefined,
  fileName,
  ...(labelSuffix != null ? { labelSuffix } : {}),
  paths: {
    pdf: pdfPath ? rel(pdfPath) : null,
    markdown: rel(md),
    meta: meta ? rel(meta) : null,
    outline: rel(outlinePath)!,
    pdfText: rel(pdfTextPath),
    data: rel(data),
  },
  dataFound: existsSync(data),
  site: existsSync(join(site, 'test', 'test-homebrew-tags.js'))
    ? rel(site)
    : null,
});

console.log(`notes (${notes.length}):`);
for (const n of notes) console.log(`  ${n.field}: ${n.text}`);

/** The config check (convert/config-check.ts, bookconfig.py's): what would stop a conversion. */
const printCheck = (what: string, cfg: unknown) => {
  const { errors, warnings } = checkBookConfig(cfg);
  console.log(
    `\nconfig check of ${what}: ${errors.length} errors, ${warnings.length} warnings`,
  );
  for (const e of errors) console.log(`  error    ${e.field}: ${e.text}`);
  for (const w of warnings) console.log(`  warning  ${w.field}: ${w.text}`);
};
printCheck('the draft', config);
if (outPath) {
  writeFileSync(outPath, JSON.stringify(config, null, 2) + '\n');
  console.log(`wrote ${outPath}`);
}

if (againstPath) {
  const other = JSON.parse(stripComments(readFileSync(againstPath, 'utf8')));
  printCheck(againstPath, other);
  const leaves = (v: unknown, path: string, out: Map<string, unknown>) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const keys = Object.keys(v);
      if (!keys.length && path) out.set(path, v);
      for (const k of keys)
        leaves(
          (v as Record<string, unknown>)[k],
          path ? `${path}.${k}` : k,
          out,
        );
    } else out.set(path, v);
    return out;
  };
  // Key order doesn't matter: compare with keys sorted.
  const canon = (v: unknown): string =>
    JSON.stringify(v, (_k, x: unknown) =>
      x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(
            Object.entries(x as Record<string, unknown>).sort(([a], [b]) =>
              a < b ? -1 : a > b ? 1 : 0,
            ),
          )
        : x,
    ) ?? 'undefined';
  const ours = leaves(config, '', new Map());
  const theirs = leaves(other, '', new Map());
  // A setting left out is its default (bookconfig.py).
  for (const [k, v] of Object.entries(BOOK_CONFIG_DEFAULTS))
    for (const m of [ours, theirs]) if (!m.has(k)) m.set(k, v);
  // Where the files are on this machine, not guesses.
  const isPath = (p: string) => p.startsWith('inputs.') || p === 'checks.site';
  const noteFor = (path: string): DraftNote | undefined =>
    notes.find((n) => path === n.field || path.startsWith(n.field + '.'));
  const counts = { same: 0, noted: 0, unnoted: 0, notDrafted: 0, paths: 0 };
  console.log(`\nfield by field against ${againstPath}:`);
  for (const path of new Set([...ours.keys(), ...theirs.keys()])) {
    const a = ours.has(path) ? canon(ours.get(path)) : '(not set)';
    const b = theirs.has(path) ? canon(theirs.get(path)) : '(not set)';
    if (a === b) {
      counts.same++;
      continue;
    }
    if (isPath(path)) {
      counts.paths++;
      console.log(`  path     ${path}: draft ${a} | other ${b}`);
      continue;
    }
    const n = noteFor(path);
    if (!n && !ours.has(path)) {
      counts.notDrafted++;
      console.log(`  not set  ${path}: other ${b}`);
      continue;
    }
    if (n) counts.noted++;
    else counts.unnoted++;
    console.log(
      `  ${n ? 'noted   ' : 'NO NOTE '} ${path}: draft ${a} | other ${b}`,
    );
  }
  console.log(
    `\nsame ${counts.same}, differ with a note ${counts.noted}, differ without a note ${counts.unnoted}; ` +
      `only in the other config (settings the draft doesn't make) ${counts.notDrafted}; paths differ ${counts.paths}`,
  );
}
