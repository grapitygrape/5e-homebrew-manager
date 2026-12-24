/**
 * convert-check.ts — how much of a book its conversion keeps (roadmap SAFE-2),
 * and whether the test books got worse (SAFE-4).
 *
 *   node --experimental-strip-types scripts/convert-check.ts <book.json>
 *        [--words words.json] [--pagesizes pages.json] [--brew out.json] [--srd]
 *   node --experimental-strip-types scripts/convert-check.ts --all
 *        [--books list.json] [--accept] [--type <type>]
 *
 * One book: converts the book its config names (scripts/lib/book-input.ts),
 * renders the brew as text and measures it twice (convert/coverage.ts):
 * against the markdown, for what the converter lost, and against the PDF
 * text, for what the markdown lost as well. Prints each percentage and the
 * lost passages worth reading, longest first. --words and --pagesizes default
 * to convert:pdf's pdfjs-words.json and pdfjs-pages.json beside the config,
 * when they are there. --brew writes the converted file. Exits 1 when either
 * measure is below the level a creator has to accept. --srd leaves the site
 * data out (the bundled SRD stands in, as for a creator with no site) and
 * lists the links and base creatures that then don't resolve.
 *
 * --all: every book in the local list (default test-books/books.json, which
 * git ignores, as it does the books), measured as scripts/lib/book-results.ts
 * says, and compared with accepted.json beside the list. Exits 1 when a book
 * got worse or didn't run. --accept keeps this run's results as the accepted
 * ones. The list:
 *   { "schema": "<brew schema folder>",
 *     "books": { "A": "A/book.json", "G": { "config": "G/book.json", "srd": true } } }
 * Paths are relative to the list.
 *
 * --type item (with --all; an exporter type): one line per book for that type
 * only (items: the item, baseitem and magicvariant records): records, schema
 * issues, needs about a record of the type, Foundry documents and failures,
 * and model gaps. Needs the report ties to no record have no type: they are
 * counted apart and listed below the line. Nothing is compared with
 * accepted.json, and --accept is refused.
 *
 * Magic items are found here but not written: in Build New Source the model
 * writes them from the book's text. Their text counts as kept, their number
 * is compared with the records accepted before, and the results say so.
 */
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
import { siteDataPaths } from '../src/lib/engine/json-renderer/api/site.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
  FOUNDRY_TYPES,
  MODEL_GAP_KINDS,
} from '../src/lib/engine/json-renderer/foundry/dnd5e/index.ts';
import {
  createSchemaValidator,
  type SchemaValidator,
} from '../src/lib/engine/audit/schema-validate.ts';
import { readBookInput } from './lib/book-input.ts';
import {
  codeItems,
  compareResults,
  typeResults,
  type BookResults,
  type TypeResults,
} from './lib/book-results.ts';

type Obj = Record<string, unknown>;

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const flag = (name: string) => {
  const i = args.indexOf(name);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};
const beside = (cfg: string, name: string) => {
  const p = join(dirname(resolve(cfg)), name);
  return existsSync(p) ? p : undefined;
};

/** Converts the book at `cfgPath` and measures what it kept. */
async function convertAndMeasure(
  cfgPath: string,
  opts: { words?: string; pageSizes?: string; srd?: boolean } = {},
) {
  const { cfg, input, srd, warnings } = await readBookInput(cfgPath, {
    words: opts.words ?? beside(cfgPath, 'pdfjs-words.json'),
    pageSizes: opts.pageSizes ?? beside(cfgPath, 'pdfjs-pages.json'),
    srd: opts.srd,
  });
  const result = convertBook(input);
  const { brew } = assembleBrew(result, cfg.book, {
    now: Math.floor(Date.now() / 1000),
    today: new Date().toISOString().slice(0, 10),
  });
  // A magic item's text goes to the model whole: here it stands in for the record.
  const lines = result.markdown.split('\n');
  const itemText = result.itemPassages
    .map((p) => lines.slice(p.start, p.end).join('\n'))
    .join('\n');
  const cover = bookCoverage(
    {
      markdown: result.markdown,
      meta: input.meta,
      pdfText: input.pdfText,
      pageOffset: input.pageOffset,
      bookEnd: input.sections.bookEnd,
    },
    // with the fluff: creature and background descriptions are book text too
    `${renderFile(brew, 'text', { fluff: true })}\n${itemText}`,
  );
  return { cfg, srd, warnings, result, brew: brew as Obj, cover };
}

// ---- --all -----------------------------------------------------------------------

const readJson = (p: string): Obj | null => {
  try {
    return JSON.parse(readFileSync(p, 'utf8').replace(/^﻿/, '')) as Obj;
  } catch {
    return null;
  }
};

function schemaValidator(dir: string): SchemaValidator {
  const map: Record<string, Obj> = {};
  const walk = (d: string, rel = '') => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p, `${rel}${f}/`);
      else if (f.endsWith('.json')) map[`${rel}${f}`] = readJson(p) ?? {};
    }
  };
  walk(dir);
  return createSchemaValidator(map as never);
}

async function bookResults(
  cfgPath: string,
  srdOnly: boolean,
  schema: SchemaValidator | null,
  type?: { key: string; brewKeys: string[] },
): Promise<BookResults & { ofType?: TypeResults }> {
  const { cfg, srd, result, brew, cover } = await convertAndMeasure(cfgPath, {
    srd: srdOnly,
  });
  const records: Record<string, number> = {};
  for (const [k, v] of Object.entries(brew))
    if (k !== '_meta' && Array.isArray(v) && v.length) records[k] = v.length;
  // The site files the export copies from (base creatures, cast spells, gear).
  const data = srd ? null : (cfg.inputs.data as string | null);
  const read = (p: string) => (data ? readJson(join(data, p)) : null);
  const siteFiles = data
    ? siteDataPaths(brew, read, { castSpells: true }).map(read).filter(Boolean)
    : [];
  const exp = exportForFoundry(
    brew,
    { source: brewSource(brew), rules: brewRules(brew), packs: {} },
    { siteFiles, folders: false },
  );
  const docs = exp.packs.flatMap((p) => p.documents);
  const one = (n: number) => Math.round(n * 10) / 10;
  const issues = schema ? schema.validate(brew, 'brew') : null;
  return {
    ...(type && {
      ofType: typeResults(
        type,
        {
          brew,
          schema: issues,
          needs: result.report.needs,
          records: result.report.records,
          covered: result.report.covered,
          packs: exp.packs,
          failed: exp.failed,
        },
        MODEL_GAP_KINDS,
      ),
    }),
    kept: {
      markdown: one(cover.markdown.percent),
      pdf: cover.pdf ? one(cover.pdf.percent) : null,
    },
    records,
    items: result.itemPassages.length,
    schema: issues && issues.length,
    needs: result.report.needs.length,
    foundry: { documents: docs.length, failed: exp.failed.length },
    gaps: docs
      .flatMap((d) => d.gaps ?? [])
      .filter((g) => MODEL_GAP_KINDS.has(g.kind)).length,
  };
}

const summary = (r: BookResults) =>
  [
    `kept ${r.kept.markdown}%${r.kept.pdf == null ? '' : ` / ${r.kept.pdf}%`}`,
    `${Object.values(r.records).reduce((a, b) => a + b, 0)} records`,
    r.items ? `${r.items} magic items found for the model to write` : null,
    r.schema == null ? null : `${r.schema} schema issues`,
    `${r.needs} needs`,
    `${r.foundry.documents} Foundry documents${r.foundry.failed ? ` (${r.foundry.failed} failed)` : ''}`,
    `${r.gaps} model gaps`,
  ]
    .filter(Boolean)
    .join(', ');

const typeLine = (key: string, t: TypeResults) =>
  [
    `${key}: ${t.records} records`,
    t.schema == null ? null : `${t.schema} schema issues`,
    `${t.needs.length} record needs (${t.untied.length} needs tied to no record)`,
    `${t.documents} Foundry documents${t.failed ? ` (${t.failed} failed)` : ''}`,
    `${t.gaps} model gaps`,
  ]
    .filter(Boolean)
    .join(', ');

async function checkAll(
  listPath: string,
  accept: boolean,
  type?: { key: string; brewKeys: string[] },
): Promise<number> {
  const list = readJson(listPath) as {
    schema?: string;
    books: Record<string, string | { config: string; srd?: boolean }>;
  } | null;
  if (!list?.books) {
    console.error(
      `No book list at ${listPath} (see the usage at the top of this script).`,
    );
    return 2;
  }
  const base = dirname(resolve(listPath));
  const acceptedPath = join(base, 'accepted.json');
  const accepted = (readJson(acceptedPath) ?? {}) as Record<
    string,
    BookResults
  >;
  const schema = list.schema
    ? schemaValidator(resolve(base, list.schema))
    : null;
  const now: Record<string, BookResults> = {};
  let bad = 0;
  for (const [id, entry] of Object.entries(list.books)) {
    const { config, srd = false } =
      typeof entry === 'string' ? { config: entry } : entry;
    let r: BookResults;
    try {
      r = await bookResults(resolve(base, config), srd, schema, type);
    } catch (e) {
      bad++;
      console.log(`${id}: didn't run: ${(e as Error).message}`);
      continue;
    }
    if (r.ofType) {
      if (type!.key === 'item') {
        console.log(
          `${id}: item: ${r.items} magic items found; the model writes them in Build New Source`,
        );
        continue;
      }
      console.log(`${id}: ${typeLine(type!.key, r.ofType)}`);
      for (const n of [...r.ofType.needs, ...r.ofType.untied])
        console.log(`  need: ${n}`);
      continue;
    }
    now[id] = r;
    console.log(`${id}: ${summary(r)}`);
    const was = accepted[id];
    if (!was) {
      console.log('  new: nothing accepted yet');
      continue;
    }
    if (codeItems(was))
      console.log(
        `  the accepted results hold ${codeItems(was)} magic items code wrote; the model writes them now, so Foundry documents (${was.foundry.documents} → ${r.foundry.documents}) and model gaps (${was.gaps} → ${r.gaps}) are not compared until the next --accept`,
      );
    for (const c of compareResults(was, r))
      console.log(
        `  ${c.worse ? 'worse' : 'better'}: ${c.what} ${c.was} → ${c.now}`,
      );
    if (compareResults(was, r).some((c) => c.worse)) bad++;
  }
  if (accept) {
    // A book that didn't run keeps what was accepted for it.
    writeFileSync(
      acceptedPath,
      `${JSON.stringify({ ...accepted, ...now }, null, 2)}\n`,
    );
    console.log(`Accepted: ${acceptedPath}`);
    return 0;
  }
  if (bad)
    console.log(
      `${bad} of ${Object.keys(list.books).length} books worse or not run.`,
    );
  return bad ? 1 : 0;
}

// ---- one book --------------------------------------------------------------------

async function checkOne(): Promise<number> {
  const wordsPath = opt('--words');
  const pageSizesPath = opt('--pagesizes');
  const brewPath = opt('--brew');
  const srdOnly = flag('--srd');
  const [cfgPath] = args;
  if (!cfgPath) {
    console.error(
      'usage: convert-check.ts <book.json> [--words words.json] [--pagesizes pages.json] [--brew out.json] [--srd]\n' +
        '       convert-check.ts --all [--books list.json] [--accept]',
    );
    return 2;
  }
  let run: Awaited<ReturnType<typeof convertAndMeasure>>;
  try {
    run = await convertAndMeasure(cfgPath, {
      words: wordsPath,
      pageSizes: pageSizesPath,
      srd: srdOnly,
    });
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }
  const { srd, warnings, result, brew, cover } = run;
  for (const w of warnings) console.error(w);
  if (srd) console.log(SRD_NOTE);
  if (brewPath) writeFileSync(brewPath, JSON.stringify(brew, null, '\t'));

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
  if (result.itemPassages.length)
    console.log(
      `magic items: ${result.itemPassages.length} found, their text counted as kept; the model writes them in Build New Source`,
    );
  if (result.report.needs.length) {
    console.log(`needs: ${result.report.needs.length}`);
    for (const n of result.report.needs) console.log(`  ${n}`);
  }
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
  return lossToAccept(cover) ? 1 : 0;
}

if (flag('--all')) {
  const accept = flag('--accept');
  const typeName = opt('--type');
  const writer = FOUNDRY_TYPES.find((t) => t.key === typeName);
  if (
    args.includes('--type') ||
    (typeName !== undefined && (!writer || accept))
  ) {
    console.error(
      accept
        ? '--type compares nothing, so there is nothing to --accept'
        : `--type takes one of: ${FOUNDRY_TYPES.map((t) => t.key).join(', ')}`,
    );
    process.exit(2);
  }
  const list =
    opt('--books') ??
    fileURLToPath(new URL('../test-books/books.json', import.meta.url));
  const type = writer && {
    key: writer.key,
    brewKeys: [writer.key, ...(writer.covers ?? [])],
  };
  process.exit(await checkAll(list, accept, type));
} else {
  process.exit(await checkOne());
}
