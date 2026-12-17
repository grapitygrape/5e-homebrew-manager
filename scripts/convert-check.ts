/**
 * convert-check.ts — how much of a book its conversion keeps (roadmap SAFE-2).
 *
 *   node --experimental-strip-types scripts/convert-check.ts <book.json>
 *        [--words words.json] [--pagesizes pages.json] [--brew out.json]
 *
 * Converts the book its config names (scripts/lib/book-input.ts), renders the
 * brew as text and measures it twice (convert/coverage.ts): against the
 * markdown, for what the converter lost, and against the PDF text, for what
 * the markdown lost as well. Prints each percentage and the lost passages
 * worth reading, longest first. --words and --pagesizes default to
 * convert:pdf's pdfjs-words.json and pdfjs-pages.json beside the config, when
 * they are there. --brew writes the converted file. Exits 1 when either
 * measure is below the level a creator has to accept. --srd leaves the site
 * data out (the bundled SRD stands in, as for a creator with no site) and
 * lists the links and base creatures that then don't resolve.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  assembleBrew,
  bookCoverage,
  convertBook,
  coverageVerdict,
  lossToAccept,
  passageLine,
  SRD_NOTE,
  type Coverage,
} from '../src/lib/engine/convert/index.ts';
import { renderFile } from '../src/lib/engine/json-renderer/api/index.ts';
import { readBookInput } from './lib/book-input.ts';

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const beside = (cfg: string, name: string) => {
  const p = join(dirname(resolve(cfg)), name);
  return existsSync(p) ? p : undefined;
};
let wordsPath = opt('--words');
let pageSizesPath = opt('--pagesizes');
const brewPath = opt('--brew');
const srdOnly = args.includes('--srd');
if (srdOnly) args.splice(args.indexOf('--srd'), 1);
const [cfgPath] = args;
if (!cfgPath) {
  console.error(
    'usage: convert-check.ts <book.json> [--words words.json] [--pagesizes pages.json] [--brew out.json] [--srd]',
  );
  process.exit(2);
}
wordsPath ??= beside(cfgPath, 'pdfjs-words.json');
pageSizesPath ??= beside(cfgPath, 'pdfjs-pages.json');

const { cfg, input, srd } = readBookInput(cfgPath, {
  words: wordsPath,
  pageSizes: pageSizesPath,
  srd: srdOnly,
});
if (srd) console.log(SRD_NOTE);
const result = convertBook(input);
const { brew } = assembleBrew(result, cfg.book, {
  now: Math.floor(Date.now() / 1000),
  today: new Date().toISOString().slice(0, 10),
});
if (brewPath) writeFileSync(brewPath, JSON.stringify(brew, null, '\t'));

const cover = bookCoverage(
  {
    markdown: result.markdown,
    meta: input.meta,
    pdfText: input.pdfText,
    pageOffset: input.pageOffset,
    bookEnd: input.sections.bookEnd,
  },
  // with the fluff: creature and background descriptions are book text too
  renderFile(brew, 'text', { fluff: true }),
);
const print = (what: string, c: Coverage) => {
  const v = coverageVerdict(c);
  const note =
    v.level === 'accept'
      ? ': too much lost, a creator has to accept it'
      : v.level === 'list'
        ? ': check what was lost'
        : '';
  console.log(
    `${what}: ${c.percent.toFixed(1)}% of ${c.words.toLocaleString('en-US')} words kept, ${c.lost.toLocaleString('en-US')} lost${note}`,
  );
  for (const p of v.passages.slice(0, 25)) console.log(`  ${passageLine(p)}`);
  if (v.passages.length > 25)
    console.log(`  … and ${v.passages.length - 25} more`);
};
print('markdown → brew', cover.markdown);
if (cover.pdf) print('PDF text → brew', cover.pdf);
if (result.report.needs.length)
  console.log(
    `needs: ${result.report.needs.length} (convert:parity lists them)`,
  );
if (srd) {
  // What the SRD didn't cover: links left as plain text, and creatures with no base to copy.
  const links = result.report.sections.get('Links not resolved') ?? [];
  const bases = result.report.needs.filter((n) => /base creature/.test(n));
  console.log(`links not resolved: ${links.length}`);
  for (const l of links.slice(0, 25)) console.log(`  ${l}`);
  if (links.length > 25) console.log(`  … and ${links.length - 25} more`);
  console.log(`base creatures not found: ${bases.length}`);
  for (const b of bases) console.log(`  ${b}`);
}
process.exit(lossToAccept(cover) ? 1 : 0);
