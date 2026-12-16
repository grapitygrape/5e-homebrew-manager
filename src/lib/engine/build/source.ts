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

/** One part of a file name: no Windows-invalid characters, no edge dots or spaces. */
const fileSafe = (s: string): string =>
  s
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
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

/** What stops a run from starting; empty when the details are good. */
export function sourceProblems(s: BuildSource, existing: readonly string[]): string[] {
  const problems: string[] = [];
  const fields: [string, string][] = [
    ['Title', s.full],
    ['Abbreviation', s.abbreviation],
    ['Id', s.json],
    ['File name', s.file],
  ];
  for (const [label, value] of fields) {
    if (!value.trim()) problems.push(`${label} is empty.`);
  }
  if (s.json && !/^[A-Za-z0-9]+$/.test(s.json)) {
    problems.push('Id may only hold letters and digits.');
  }
  const taken = s.file.toLowerCase();
  if (s.file && existing.some((f) => f.toLowerCase() === taken)) {
    problems.push(`${s.file} already exists; a source is built once.`);
  }
  return problems;
}
