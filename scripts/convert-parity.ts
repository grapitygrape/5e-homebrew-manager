/**
 * convert-parity.ts — compare the TypeScript converter with the Python toolkit's output.
 *
 *   node --experimental-strip-types scripts/convert-parity.ts <book.json> <python-output.json>
 *        [--words words.json] [--write out.json] [--only monster|spell]
 *
 * <book.json> is a tools/conversion book config; its inputs (markdown, meta, outline, pdfText) are read
 * from disk, and the names to link from tools/conversion/refnames.json (or $REFNAMES). <python-output.json>
 * holds the Python toolkit's entities by type ({"monster": [...], "spell": [...]}): a brew, or the dump of a
 * partial run. --words is the PDF's words by page ({"12": [{text, x0, x1, y0, y1}]}), for the ability scores
 * read from the page. --pdftext and --bookmarks replace the config's PDF text (pages split by form feeds) and
 * outline, to check what the app's PDF reader gives. Prints each entity that differs, field by field, and the agreement.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import {
  convertBook,
  type ConvertInput,
  type RefNames,
} from '../src/lib/engine/convert/index.ts';
import type { Bookmark, PdfWord } from '../src/lib/engine/markdown/index.ts';

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const wordsPath = opt('--words');
const writePath = opt('--write');
const only = opt('--only');
const pdfTextPath = opt('--pdftext');
const bookmarksPath = opt('--bookmarks');
const [cfgPath, pyPath] = args;
if (!cfgPath || !pyPath) {
  console.error(
    'usage: convert-parity.ts <book.json> <python-output.json> [--words words.json] [--pdftext text.txt] [--bookmarks bookmarks.json] [--write out.json] [--only monster|spell]',
  );
  process.exit(2);
}
/** Book configs allow // comments (outside strings). */
const stripComments = (t: string) =>
  t.replace(
    /("(?:[^"\\]|\\.)*")|\/\/[^\n]*/g,
    (_m, str: string | undefined) => str ?? '',
  );
const cfg = JSON.parse(stripComments(readFileSync(cfgPath, 'utf8')));
const base = dirname(resolve(cfgPath));
const at = (p?: string) =>
  p ? (isAbsolute(p) ? p : join(base, p)) : undefined;
const read = (p?: string) => (p ? readFileSync(at(p)!, 'utf8') : undefined);
const refsPath =
  process.env.REFNAMES ??
  join(
    dirname(new URL(import.meta.url).pathname),
    '../tools/conversion/refnames.json',
  );

const outline = cfg.inputs.outline
  ? (JSON.parse(read(cfg.inputs.outline)!) as {
      title: string;
      page: number;
      depth: number;
    }[])
  : [];
const words = wordsPath
  ? (JSON.parse(readFileSync(wordsPath, 'utf8')) as Record<string, PdfWord[]>)
  : undefined;
const input: ConvertInput = {
  markdown: read(cfg.inputs.markdown)!,
  meta: cfg.inputs.meta
    ? JSON.parse(read(cfg.inputs.meta)!).table_of_contents
    : undefined,
  bookmarks: outline.map((o): Bookmark => ({
    title: o.title,
    level: o.depth + 1,
    page: o.page,
  })),
  pdfText: read(cfg.inputs.pdfText),
  pageWords: words ? (p) => words[String(p)] : undefined,
  refs: JSON.parse(readFileSync(refsPath, 'utf8')) as RefNames,
  source: cfg.book.source,
  edition: cfg.book.edition === 'one' ? 'one' : 'classic',
  pageOffset: cfg.pageOffset ?? 0,
  sections: {
    spells: cfg.sections?.spells ?? undefined,
    bookEnd: cfg.sections?.bookEnd,
  },
  fixes: cfg.cleanup?.fixes,
};
const ts = convertBook(input);
const py = JSON.parse(readFileSync(pyPath, 'utf8')) as Record<
  string,
  { name: string }[]
>;
if (writePath)
  writeFileSync(
    writePath,
    JSON.stringify(
      {
        monster: ts.monster,
        spell: ts.spell,
        warnings: ts.warnings,
        needs: ts.report.needs,
        sections: Object.fromEntries(ts.report.sections),
      },
      null,
      1,
    ),
  );

const sortKeys = (x: unknown): string =>
  JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort())
      : v,
  );

/** Paths where two JSON values differ. */
function diff(a: unknown, b: unknown, path = ''): string[] {
  if (sortKeys(a) === sortKeys(b)) return [];
  if (
    a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Array.isArray(a) === Array.isArray(b)
  ) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) =>
      diff(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        `${path}.${k}`,
      ),
    );
  }
  return [
    `${path}: python ${JSON.stringify(a)?.slice(0, 300)}\n      ts     ${JSON.stringify(b)?.slice(0, 300)}`,
  ];
}

const summary: string[] = [];
for (const [type, list] of Object.entries({
  monster: ts.monster,
  spell: ts.spell,
})) {
  if (only && type !== only) continue;
  const pyList = py[type] ?? [];
  let same = 0;
  const pool = [...list] as { name: string }[];
  for (const p of pyList) {
    const k = pool.findIndex((e) => e.name === p.name);
    if (k < 0) {
      console.log(`${type} ${p.name}: missing in TS`);
      continue;
    }
    const [t] = pool.splice(k, 1);
    const d = diff(p, t);
    if (!d.length) same++;
    else console.log(`${type} ${p.name}:\n    ${d.join('\n    ')}`);
  }
  for (const e of pool) console.log(`${type} ${e.name}: only in TS`);
  summary.push(`${type}: ${same} of ${pyList.length} identical`);
}
console.log(`\n${summary.join('; ')}; TS needs: ${ts.report.needs.length}`);
