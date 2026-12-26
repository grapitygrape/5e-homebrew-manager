/**
 * engine/build/source.ts — the new source's details, guessed from the pasted
 * input for the creator to confirm, the brew file's name, and the checks
 * before a run starts. Pure.
 */
import type { BuildSource } from './types.ts';

/** How many non-empty lines from the top a byline may sit in. */
const BYLINE_WINDOW = 10;

/** Marks of the 2024 rules; the 2014 rules have none of these. */
const RULES_2024 = /Weapon Mastery|Initiative \+|Failure:/;

const BYLINE = /^[\s>*_-]*by\s+(.+?)[\s*_]*$/i;

/** The author when no byline is found. */
const DEFAULT_AUTHOR = 'Homebrew';

/** A name, not prose: capitalised, a few words, no sentence punctuation. */
const looksLikeName = (s: string): boolean =>
  /^\p{Lu}/u.test(s) && !/[,.;:!?]/.test(s) && s.split(/\s+/).length <= 6;

/** The byline's name from the lines near the top, skipping the title line. */
function findAuthor(filled: string[], title: string): string {
  for (const line of filled.slice(0, BYLINE_WINDOW)) {
    if (line.replace(/^#\s+/, '').trim() === title) continue;
    const name = BYLINE.exec(line)?.[1];
    if (name && looksLikeName(name)) return name;
  }
  return DEFAULT_AUTHOR;
}

const words = (s: string): string[] => s.split(/[^A-Za-z0-9]+/).filter(Boolean);

const pascal = (s: string): string =>
  words(s)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');

function abbreviationOf(full: string, json: string): string {
  const capitals = full.match(/[A-Z]/g) ?? [];
  if (capitals.length >= 2) return capitals.join('');
  const initials = words(full).map((w) => w[0].toUpperCase());
  if (initials.length >= 2) return initials.join('');
  return json.slice(0, 2).toUpperCase();
}

/** One part of a file name: no Windows-invalid characters, no two dots in a row, no edge dots or spaces. */
const fileSafe = (s: string): string =>
  s
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '');

/** `Author; Title.json`, the house name for a brew file. */
export function brewFileName(s: Pick<BuildSource, 'author' | 'full'>): string {
  const author = fileSafe(s.author) || 'Homebrew';
  return `${author}; ${fileSafe(s.full)}.json`;
}

/** Best guess at the source's details; the creator confirms them in a form. */
export function guessSource(text: string): BuildSource {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const filled = lines.filter(Boolean);
  const heading = lines.find((l) => /^#\s+\S/.test(l));
  const full = (heading ? heading.replace(/^#\s+/, '').replace(/\s+#+$/, '') : (filled[0] ?? '')).trim();
  const author = findAuthor(filled, full);
  const json = pascal(full);
  return {
    json,
    abbreviation: abbreviationOf(full, json),
    full,
    author,
    rules: RULES_2024.test(text) ? '2024' : '2014',
    file: brewFileName({ author, full }),
  };
}

/**
 * Front matter a book's first heading is often: the cover, credits, contents
 * or a legal page, rather than the book's own title. Whole headings only, so
 * a title such as "Introduction to Necromancy" passes.
 */
const FRONT_MATTER = /^(cover|credits?|contents|table of contents|introduction|foreword|preface|legal|copyright|acknowledge?ments?|about (this|the) (book|author)|how to use this book)$/i;

/**
 * Why the guessed title may not be the book's: a heading from its front
 * matter, or none at all. Empty when it looks like a title.
 */
export function titleDoubt(full: string): string {
  const t = full.trim();
  if (!t) return 'Your text has no heading to take a title from. Type the book’s title.';
  const parts = t.split(/\s*(?:&|\band\b|,|\/)\s*/i).filter(Boolean);
  if (parts.length && parts.every((p) => FRONT_MATTER.test(p)))
    return `“${t}” was the first heading in your text. It looks like a page of the book, not its title. Type the book’s title.`;
  return '';
}

/**
 * A title and publisher from a PDF's file name, for the form to offer:
 * `[Publisher] Title v2.pdf` or `Publisher - Title.pdf`. Edition marks
 * (v2, v202503) and underscores are dropped. Null when nothing is left.
 */
export function detailsFromPdfName(name: string): { full: string; author?: string } | null {
  let stem = name.replace(/\.pdf$/i, '').replace(/_/g, ' ').trim();
  let author: string | undefined;
  const bracket = /^\[([^\]]+)\]\s*(.*)$/.exec(stem);
  if (bracket) {
    author = bracket[1].trim();
    stem = bracket[2];
  }
  stem = stem
    .replace(/\s+v\d[\w.]*$/i, '')
    .replace(/\s+\(\d{4}\)$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!author) {
    const dash = /^(.+?)\s+-\s+(.+)$/.exec(stem);
    if (dash) {
      author = dash[1].trim();
      stem = dash[2].trim();
    }
  }
  if (!stem) return null;
  return { full: stem, ...(author ? { author } : {}) };
}

/** Files of the homebrew folder that are never brews (`IGNORED_HOMEBREW`, lib/data). */
const NOT_BREWS: ReadonlySet<string> = new Set(['index.json', 'content-blocklist.json']);

/**
 * Why the homebrew folder wouldn't take a file of this name; empty when it
 * would. The rules are the save's (services/homebrew-deploy.ts
 * `workingBrewPath`), and Windows' own. The file is written last, so a bad
 * name has to be found before anything is asked.
 */
export function fileNameProblem(file: string): string {
  const name = file.trim();
  if (/[/\\]/.test(name)) return 'The file name can’t have a slash in it. Take out / and \\.';
  if (name.includes('..')) return 'The file name can’t have two dots in a row. Leave one.';
  if (/[<>:"|?*\x00-\x1f]/.test(name)) return 'The file name can’t have any of these in it: < > : " | ? *';
  if (!name.toLowerCase().endsWith('.json')) return 'The file name has to end in .json.';
  if (name.length === '.json'.length) return 'The file name needs something before .json.';
  if (NOT_BREWS.has(name.toLowerCase())) return `${name} is a file the homebrew folder keeps for itself. Pick another name.`;
  return '';
}

/** Source ids in use, lowercased, with the homebrew file that has each; no file: an official book. */
export type UsedIds = ReadonlyMap<string, string>;

/** The first of `id2`, `id3`… nothing uses, when `id` itself is in use; else empty. */
export function freeSourceId(id: string, used: UsedIds): string {
  if (!used.has(id.toLowerCase())) return '';
  let n = 2;
  while (used.has(`${id}${n}`.toLowerCase())) n++;
  return `${id}${n}`;
}

/** What stops a run from starting; empty when the details are good. */
export function sourceProblems(s: BuildSource, existing: readonly string[], used: UsedIds = new Map()): string[] {
  const problems: string[] = [];
  const fields: [string, string][] = [
    ['Title', s.full],
    ['Abbreviation', s.abbreviation],
    ['Short id', s.json],
    ['File name', s.file],
  ];
  for (const [label, value] of fields) {
    if (!value.trim()) problems.push(`${label} is empty.`);
  }
  if (s.json && !/^[A-Za-z0-9]+$/.test(s.json)) {
    problems.push('Short id may only hold letters and digits.');
  }
  const free = freeSourceId(s.json, used);
  if (free) {
    const by = used.get(s.json.toLowerCase());
    problems.push(
      `${by ? `${by} already uses the short id ${s.json}` : `${s.json} is the short id of an official book`}, and one book would hide the other. Try ${free}.`,
    );
  }
  const badName = s.file.trim() ? fileNameProblem(s.file) : '';
  if (badName) problems.push(badName);
  const taken = s.file.trim().toLowerCase();
  if (taken && existing.some((f) => f.toLowerCase() === taken)) {
    problems.push(`${s.file} already exists; a source is built once.`);
  }
  return problems;
}
