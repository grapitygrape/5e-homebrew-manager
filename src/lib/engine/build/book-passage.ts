/**
 * engine/build/book-passage.ts — a passage the creator marked in the book
 * view (Conversion summary), to have their agent fix just that section.
 *
 * The rendered book doesn't say which JSON entry a paragraph came from, so a
 * passage is found by its text: the selection and the headings above it.
 * Its section is the innermost named entry holding the whole selection; the
 * headings tell apart sections of the same name ("Spells" under each oath).
 * Only that section goes to the agent, and its answer replaces just that
 * section's text in the file. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { valueSpanAt } from '../audit/homebrew-parse.ts';
import { untag } from '../json-renderer/foundry/read/text.ts';
import type { BuildSource } from './types.ts';

/** Where the creator selected: the headings above it, outermost first, and the text. */
export interface PassageAnchor {
  headings: string[];
  quote: string;
}

/** The section a passage is in: its path from the file root, its name, and its and its parents' names. */
export interface PassageAt {
  path: (string | number)[];
  name: string;
  headings: string[];
}

const BOOK_TEXT = ['bookData', 'adventureData'] as const;

/**
 * Text as compared: tags read as shown, case, punctuation and spacing aside.
 * Spacing goes too because a browser selection runs table cells and blocks
 * together ("Spells179"), where the file keeps them apart.
 */
const loose = (s: string): string => untag(s).toLowerCase().replace(/[^a-z0-9]+/g, '');

// The parts of an entry the book shows as text, in the order it shows them.
const TEXT_KEYS = ['name', 'caption', 'colLabels', 'rows', 'entries', 'items', 'entry'];

function textOf(v: unknown, out: string[]): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) textOf(x, out);
  else if (isObj(v)) for (const k of TEXT_KEYS) if (k in v) textOf(v[k], out);
  return out;
}

/** A section's words as a reader sees them, lower-cased, to compare two copies of it whatever order a table was read in. */
export const shownWords = (v: unknown): string[] =>
  untag(textOf(v, []).join(' '))
    .replace(/<[^>]+>/g, ' ')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

const isSection = (v: unknown): v is Obj & { name: string; entries: unknown[] } =>
  isObj(v) && typeof v.name === 'string' && Array.isArray(v.entries);

interface Section {
  path: (string | number)[];
  names: string[];
  text: string;
}

function sections(v: unknown, path: (string | number)[], names: string[], out: Section[]): Section[] {
  if (Array.isArray(v)) v.forEach((x, i) => sections(x, [...path, i], names, out));
  else if (isObj(v)) {
    const own = isSection(v) ? [...names, v.name] : names;
    if (isSection(v)) out.push({ path, names: own, text: loose(textOf(v, []).join(' ')) });
    if (Array.isArray(v.entries)) sections(v.entries, [...path, 'entries'], own, out);
  }
  return out;
}

/** The section a marked passage is in, or null when no one section holds all of it. */
export function findPassage(brew: Obj, anchor: PassageAnchor): PassageAt | null {
  const quote = loose(anchor.quote);
  if (!quote) return null;
  const all: Section[] = [];
  for (const prop of BOOK_TEXT) {
    const books = brew[prop];
    if (Array.isArray(books)) books.forEach((b, i) => isObj(b) && sections(b.data, [prop, i, 'data'], [], all));
  }
  const holding = all.filter((s) => s.text.includes(quote));
  const within = (inner: Section, outer: Section) =>
    inner.path.length > outer.path.length && outer.path.every((p, i) => inner.path[i] === p);
  const innermost = holding.filter((s) => !holding.some((t) => within(t, s)));
  // The one whose names the headings above the selection share most; the first in the book on a tie.
  const heads = new Set(anchor.headings.map(loose));
  const score = (s: Section) => s.names.filter((n) => heads.has(loose(n))).length;
  let best: Section | null = null;
  for (const s of innermost) if (!best || score(s) > score(best)) best = s;
  return best && { path: best.path, name: best.names[best.names.length - 1], headings: best.names };
}

/** The section at `path`, as the brew holds it now. */
export function sectionAt(brew: Obj, path: readonly (string | number)[]): Obj | null {
  let v: unknown = brew;
  for (const step of path) v = isObj(v) || Array.isArray(v) ? (v as Record<string | number, unknown>)[step] : undefined;
  return isObj(v) ? v : null;
}

/** The request: the one section as it is, what to change in it, and the book-text guide. */
export function sectionPrompt(section: Obj, note: string, all: string, source: BuildSource, guides: Record<string, string>): string {
  const names = Object.keys(guides);
  const asks = [note.trim(), all.trim()].filter(Boolean);
  return [
    `You are changing one section of the book text of a 5e homebrew book, "${source.full}" (${source.rules} rules), in the homebrew format's JSON.`,
    '',
    `Change only what is asked below. Keep the rest of the section as it is.${names.length ? ` Follow the guide${names.length > 1 ? 's' : ''} below for the format.` : ''}`,
    '',
    ...names.flatMap((n) => [`=== GUIDE: ${n} ===`, guides[n].trim(), '=== END GUIDE ===', '']),
    'THE SECTION (as it is now)',
    '```json',
    JSON.stringify(section, null, 2),
    '```',
    '',
    'WHAT TO CHANGE',
    ...asks,
    '',
    'Reply with this one section only, as one fenced json block and no other text. Keep its "name" and "type"; change only what is asked.',
    '',
  ].join('\n');
}

/**
 * The file's text with the section at `path` replaced by the agent's answer,
 * written in the file's own indentation and line endings. Throws when the
 * answer isn't one JSON object or the section is no longer there.
 */
export function spliceSection(
  raw: string,
  path: readonly (string | number)[],
  reply: string,
): { text: string; name: string; warnings: string[] } {
  const body = /```(?:json)?[^\n]*\n([\s\S]*?)```/.exec(reply)?.[1] ?? reply.trim();
  let next: unknown;
  try {
    next = JSON.parse(body);
  } catch {
    next = null;
  }
  if (!isObj(next) || typeof next.type !== 'string') throw new Error("The reply isn't one JSON section.");
  const span = valueSpanAt(raw, path);
  if (!span || raw[span.start] !== '{') throw new Error('The passage is no longer in the file.');
  const old = JSON.parse(raw.slice(span.start, span.end + 1)) as Obj;
  const oldName = typeof old.name === 'string' ? old.name : '';
  const name = typeof next.name === 'string' ? next.name : oldName;
  const warnings = oldName && name !== oldName ? [`The section "${oldName}" came back named "${name}".`] : [];

  // Written as mergeIntoBrew writes a record: the file's indent unit and line endings.
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const unit = /\n([ \t]+)\S/.exec(raw)?.[1] ?? '\t';
  const lineStart = raw.lastIndexOf('\n', span.start - 1) + 1;
  const indent = /^[ \t]*/.exec(raw.slice(lineStart, span.start))![0];
  const text = JSON.stringify(next, null, unit).split('\n').join(eol + indent);
  return { text: raw.slice(0, span.start) + text + raw.slice(span.end + 1), name, warnings };
}
