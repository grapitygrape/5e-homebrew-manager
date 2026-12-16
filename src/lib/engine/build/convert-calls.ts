/**
 * engine/build/convert-calls.ts — the "convert" requests: the sorted
 * sections of one type batched into calls by the run's call size, the prompt
 * for each, and the check of a reply. A request is an intake call of kind
 * `build-convert` (no records), so it goes through the same queue and
 * files. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { estimateTokens } from '../intake/prompt.ts';
import { parseJsonReply } from '../intake/reply.ts';
import type { IntakeCallMeta } from '../intake/review.ts';
import { callId, textHash } from '../intake/state.ts';
import { GUIDES_FOR } from './guides.ts';
import type { OutlineSection } from './outline.ts';
import type { BuildFailure, BuildSource, SectionType } from './types.ts';

export const CONVERT_KIND = 'build-convert';
export const CONVERT_TEMPLATE = 'build-convert-1';

type ConvertType = Exclude<SectionType, 'skip'>;

/** The brew list a type's records go in. */
export const BREW_PROP: Readonly<Record<ConvertType, string>> = {
  spell: 'spell',
  item: 'item',
  background: 'background',
  creature: 'monster',
  class: 'class',
  subclass: 'subclass',
  race: 'race',
  feat: 'feat',
  optionalfeature: 'optionalfeature',
  table: 'table',
  book: 'book',
};

export interface ConvertCall {
  meta: IntakeCallMeta;
  prompt: string;
  /** The ids of the sections this call converts, in document order. */
  sections: string[];
  type: SectionType;
}

export interface ConvertInput {
  sections: OutlineSection[];
  /** Section id to type; a section with none, or `skip`, gets no call. */
  types: Record<string, SectionType>;
  /** `outlineText(markdown).split('\n')`, which the sections' lines index. */
  markdown: string[];
  /** The PDF's text by page number. */
  pdfPages?: Record<number, string>;
  source: BuildSource;
  /** Guide text by file name. */
  guides: Record<string, string>;
  callTokens: number;
  /** Section id to why its last attempt failed. */
  redo?: Record<string, string>;
  now?: string;
  dnd5e?: string;
}

const isConvertType = (t: SectionType | undefined): t is ConvertType =>
  !!t && t !== 'skip' && t in GUIDES_FOR;

/** The pages a section spans: its own, up to the next page-numbered section's. */
function pagesOf(sections: OutlineSection[], i: number): number[] {
  const first = sections[i].page;
  if (first === undefined) return [];
  const next = sections.slice(i + 1).find((s) => s.page !== undefined)?.page ?? first;
  const last = Math.max(first, next);
  return Array.from({ length: last - first + 1 }, (_, n) => first + n);
}

/** One section as the prompt shows it. */
function sectionBlock(s: OutlineSection, text: string, redo: string | undefined): string {
  return [
    `=== SECTION ${s.id}: ${s.heading} ===`,
    ...(redo ? [`Fix this from the last attempt: ${redo}`] : []),
    text,
    '=== END SECTION ===',
    '',
  ].join('\n');
}

const pageBlock = (n: number, text: string): string => `--- page ${n} ---\n${text.trim()}\n`;

function promptOf(
  type: ConvertType,
  source: BuildSource,
  guides: Record<string, string>,
  blocks: string[],
  pages: string[],
): string {
  const prop = BREW_PROP[type];
  const guideFiles = GUIDES_FOR[type].filter((f) => guides[f] !== undefined);
  return [
    `You are converting part of a 5e homebrew book, "${source.full}" (${source.rules} rules), into the homebrew format's JSON.`,
    '',
    `The sections below are each a ${type}. Convert every record in them and leave nothing out. Follow the guide${guideFiles.length > 1 ? 's' : ''} exactly.`,
    '',
    ...guideFiles.flatMap((f) => [`=== GUIDE: ${f} ===`, guides[f].trim(), '=== END GUIDE ===', '']),
    'THE SOURCE (use it for _meta, and for the "source" of every record)',
    `- json: ${source.json}`,
    `- abbreviation: ${source.abbreviation}`,
    `- full: ${source.full}`,
    `- author: ${source.author}`,
    '',
    'SECTIONS',
    ...blocks,
    ...(pages.length
      ? ['PDF PAGES (the printed pages of the same text, to check against where the sections above look wrong)', ...pages, '']
      : []),
    `Reply with one brew object in a \`\`\`json fence and no other text. Put the records under "${prop}"; any other kind of record the guide names goes in its own list.`,
    `Set "source": "${source.json}" on every record.`,
    '',
    '```json',
    `{"_meta": {"sources": [{"json": "${source.json}", "abbreviation": "${source.abbreviation}", "full": "${source.full}", "authors": ["${source.author}"]}]}, "${prop}": [ ... ]}`,
    '```',
    '',
  ].join('\n');
}

/** The prompt's fixed text for a type: the guides and the framing, no section. */
export const convertPromptTokens = (
  type: ConvertType,
  source: BuildSource,
  guides: Record<string, string>,
): number => estimateTokens(promptOf(type, source, guides, [], []));

/**
 * The convert requests. A call holds sections of one type, in document
 * order, while the fixed prompt (guides included), their text, their redo
 * notes and the PDF pages they span fit `callTokens`. A section that doesn't
 * fit is a call of its own, over the size if need be: none is dropped.
 */
export function convertCalls(input: ConvertInput): ConvertCall[] {
  const { sections, types, markdown, pdfPages, source, guides, callTokens } = input;
  const now = input.now ?? new Date().toISOString();

  const byType = new Map<ConvertType, number[]>();
  sections.forEach((s, i) => {
    const t = types[s.id];
    if (!isConvertType(t)) return;
    byType.set(t, [...(byType.get(t) ?? []), i]);
  });

  const calls: ConvertCall[] = [];
  for (const [type, indexes] of byType) {
    const budget = callTokens - convertPromptTokens(type, source, guides);
    const parts = indexes.map((i) => {
      const s = sections[i];
      const text = markdown.slice(s.start, s.end).join('\n');
      const block = sectionBlock(s, text, input.redo?.[s.id]);
      const pages = pagesOf(sections, i).filter((n) => pdfPages?.[n]?.trim());
      return { s, text, block, pages };
    });

    // Each page is counted once per call, by the first section that needs it.
    const pageCost = (n: number): number => estimateTokens(pageBlock(n, pdfPages![n]));
    const groups: (typeof parts)[] = [];
    let cur: typeof parts = [];
    let used = 0;
    let usedPages = new Set<number>();
    for (const p of parts) {
      const cost = (): number =>
        estimateTokens(p.block) + p.pages.filter((n) => !usedPages.has(n)).reduce((t, n) => t + pageCost(n), 0);
      if (cur.length && used + cost() > budget) {
        groups.push(cur);
        cur = [];
        used = 0;
        usedPages = new Set();
      }
      used += cost();
      p.pages.forEach((n) => usedPages.add(n));
      cur.push(p);
    }
    if (cur.length) groups.push(cur);

    for (const group of groups) {
      const pageNumbers = [...new Set(group.flatMap((p) => p.pages))].sort((a, b) => a - b);
      const prompt = promptOf(
        type,
        source,
        guides,
        group.map((p) => p.block),
        pageNumbers.map((n) => pageBlock(n, pdfPages![n])),
      );
      const id = callId(
        CONVERT_KIND,
        group.map((p) => ({
          id: p.s.id,
          hash: textHash(`${type}\n${input.redo?.[p.s.id] ?? ''}\n${p.s.heading}\n${p.text}`),
        })),
        CONVERT_TEMPLATE,
      );
      const more = group.length > 1 ? ` and ${group.length - 1} more` : '';
      const tokens = estimateTokens(prompt);
      calls.push({
        meta: {
          id,
          kind: CONVERT_KIND,
          label: `Convert ${type}: ${group[0].s.heading}${more}`,
          families: [],
          records: [],
          tokens,
          promptTokens: tokens,
          dnd5e: input.dnd5e ?? '',
          template: CONVERT_TEMPLATE,
          createdAt: now,
        },
        prompt,
        sections: group.map((p) => p.s.id),
        type,
      });
    }
  }
  return calls;
}

/** The `_meta` a one-record brew carries, so a schema check sees a whole file. */
const metaOf = (source: BuildSource): Obj => ({
  sources: [
    {
      json: source.json,
      abbreviation: source.abbreviation,
      full: source.full,
      authors: [source.author],
      version: '1.0.0',
    },
  ],
  dateAdded: 0,
  dateLastModified: 0,
  edition: source.rules === '2024' ? 'one' : 'classic',
});

/**
 * A reply, checked. It is a brew object (`{"spell": [...]}`); every list in
 * it is read, `_meta` is ignored. Each record is checked alone as a one-source
 * brew, and kept or failed on its own. A record whose `prop:name` is taken,
 * here or earlier in the run, fails as already converted. A failure names the
 * call's section when it has one, else all of them, as the reply doesn't say
 * which section a record came from.
 */
export function checkConvertReply(
  text: string,
  call: { sections: string[]; type: SectionType },
  opts: { validate?: (doc: Obj) => string[]; taken: ReadonlySet<string>; source: BuildSource },
): { records: Record<string, Obj[]>; failed: BuildFailure[] } {
  const records: Record<string, Obj[]> = {};
  const failed: BuildFailure[] = [];
  const where = call.sections.join(', ');
  const failAll = (reason: string): void => {
    for (const section of call.sections) failed.push({ section, reason });
  };

  const { value, error } = parseJsonReply(text);
  if (error) {
    failAll(error);
    return { records, failed };
  }
  if (!isObj(value)) {
    failAll('the reply is not a JSON object (the shape is a brew, {"spell": [...]})');
    return { records, failed };
  }

  const taken = new Set([...opts.taken].map((k) => k.toLowerCase()));
  const meta = metaOf(opts.source);
  let found = 0;
  for (const [prop, list] of Object.entries(value)) {
    if (prop === '_meta' || !Array.isArray(list)) continue;
    for (const item of list) {
      found++;
      if (!isObj(item) || typeof item.name !== 'string' || !item.name.trim()) {
        failed.push({ section: where, reason: `a record under "${prop}" has no name` });
        continue;
      }
      const name = item.name;
      const key = `${prop}:${name}`.toLowerCase();
      if (taken.has(key)) {
        failed.push({ section: where, name, reason: `already converted: ${prop} "${name}"` });
        continue;
      }
      const record: Obj = { ...item, source: opts.source.json };
      const problems = opts.validate?.({ _meta: meta, [prop]: [record] }) ?? [];
      if (problems.length) {
        failed.push({ section: where, name, reason: problems.join('; ') });
        continue;
      }
      taken.add(key);
      (records[prop] ??= []).push(record);
    }
  }
  if (!found) failAll(`the reply has no records (put them in a list such as "${isConvertType(call.type) ? BREW_PROP[call.type] : call.type}")`);
  return { records, failed };
}
