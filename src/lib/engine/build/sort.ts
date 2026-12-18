/**
 * engine/build/sort.ts — the "which type is each section" requests: the
 * outline cut into calls by the run's call size, the prompt for each, and
 * the check of a reply. A request is an intake call of kind `build-sort`
 * (no records), so it goes through the same queue and files. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { estimateTokens } from '../intake/prompt.ts';
import type { IntakeCallMeta } from '../intake/review.ts';
import { callId, textHash } from '../intake/state.ts';
import type { OutlineSection } from './outline.ts';
import type { BuildSource, SectionType } from './types.ts';

export const SORT_KIND = 'build-sort';
export const SORT_TEMPLATE = 'build-sort-1';

/** The least one outline line is counted at, for sizing a call. */
const OUTLINE_TOKENS_PER_SECTION = 60;

/** One line per type, as the prompt states them. */
const TYPE_LINES: Readonly<Record<SectionType, string>> = {
  spell: 'one spell, with its level, school, casting time, range and effect',
  item: 'one magic or mundane item, weapon, armor or piece of gear',
  background: 'a character background',
  creature: 'one creature statblock (a monster, an NPC, a beast)',
  class: 'a class, its table and its features',
  subclass: 'one subclass of an existing or new class',
  race: 'a species or race, with its traits',
  feat: 'one feat',
  optionalfeature: 'an optional class feature (an invocation, a maneuver, a metamagic, a fighting style)',
  table: 'a random table or other standalone table',
  book: 'text to keep as book text: chapters, rules, lore, adventure, introductions',
  skip: 'nothing to convert: credits, a table of contents, a legal page, an advertisement',
};

export const SECTION_TYPES = Object.keys(TYPE_LINES) as SectionType[];

const SORT_TYPES: ReadonlySet<string> = new Set(SECTION_TYPES);

/** The prompt's fixed text, before any outline line (what a call's size starts from). */
export const sortPromptTokens = (source: BuildSource): number =>
  estimateTokens(promptOf([], source));

export interface SortCall {
  meta: IntakeCallMeta;
  prompt: string;
  /** The ids of the sections this call asks about. */
  sections: string[];
}

function outlineLine(s: OutlineSection): string {
  const page = s.page ? `, page ${s.page}` : '';
  const found =
    s.found === 'creature'
      ? ' [a statblock was found in it]'
      : s.found === 'spell'
        ? ' [a spell was found in it]'
        : '';
  const lead = s.lead.replace(/\s*\n\s*/g, ' / ');
  return `${s.id} | level ${s.level}${page} | ${s.heading}${found}\n    ${lead}`;
}

function promptOf(sections: OutlineSection[], source: BuildSource): string {
  const example = sections
    .slice(0, 2)
    .map((s, i) => `"${s.id}": "${i ? 'book' : 'spell'}"`)
    .join(', ');
  return [
    `You are sorting the sections of a 5e homebrew book, "${source.full}" (${source.rules} rules), by what each one is.`,
    '',
    'Below is an outline: one entry per section, with its id, heading level, page, heading and its first lines.',
    'Decide the type of every section from its heading and opening. The types:',
    '',
    ...SECTION_TYPES.map((t) => `- ${t}: ${TYPE_LINES[t]}`),
    '',
    'A heading that only groups the sections below it (a chapter title with a line of text) is "book".',
    'A class or subclass usually runs over several sections (its features, its table): type them all "class" or "subclass",',
    'and list in "starts" the id of each section where a new class or subclass begins (the one with its name).',
    '',
    'OUTLINE',
    ...sections.map(outlineLine),
    '',
    'Reply with this JSON only, in a ```json fence, with every section id above once and no other text:',
    '',
    '```json',
    `{"sections": {${example}, ...}, "starts": []}`,
    '```',
    '',
  ].join('\n');
}

/**
 * The sort requests. Each outline line is counted at its estimated tokens (60
 * at least) and the fixed prompt text comes off `callTokens`; past that the
 * outline is cut at top-level headings (the shallowest real heading), whole
 * chapters together, and a chapter too big for one call is cut by section.
 * A single section isn't sorted here; its convert request asks the type
 * (`force`: it is, for asking again about one section a reply left out).
 */
export function sortCalls(
  outline: OutlineSection[],
  callTokens: number,
  source: BuildSource,
  opts: { now?: string; dnd5e?: string; force?: boolean } = {},
): SortCall[] {
  if (!outline.length || (outline.length <= 1 && !opts.force)) return [];
  // Size by what each outline line really costs, after the fixed prompt text.
  const budget = callTokens - sortPromptTokens(source);
  const cost = (s: OutlineSection): number =>
    Math.max(OUTLINE_TOKENS_PER_SECTION, estimateTokens(outlineLine(s)) + 1); // +1: the line break

  // The preamble is not a chapter title: only real headings set the top level.
  const top = Math.min(...outline.filter((s) => !s.preamble).map((s) => s.level), 6);
  const chapters: OutlineSection[][] = [];
  for (const s of outline) {
    if (!chapters.length || (!s.preamble && s.level === top)) chapters.push([]);
    chapters[chapters.length - 1].push(s);
  }

  // Whole chapters into a call while they fit; one that can't fit is cut by
  // section. A call always holds at least one section.
  const groups: OutlineSection[][] = [];
  let cur: OutlineSection[] = [];
  let used = 0;
  const flush = (): void => {
    if (cur.length) groups.push(cur);
    cur = [];
    used = 0;
  };
  for (const ch of chapters) {
    const size = ch.reduce((n, s) => n + cost(s), 0);
    if (used + size <= budget) {
      cur.push(...ch);
      used += size;
      continue;
    }
    flush();
    if (size <= budget) {
      cur = [...ch];
      used = size;
      continue;
    }
    for (const sec of ch) {
      if (cur.length && used + cost(sec) > budget) flush();
      cur.push(sec);
      used += cost(sec);
    }
  }
  flush();

  const now = opts.now ?? new Date().toISOString();
  return groups.map((group, n) => {
    const prompt = promptOf(group, source);
    const id = callId(
      SORT_KIND,
      group.map((s) => ({ id: s.id, hash: textHash(s.heading + s.lead) })),
      SORT_TEMPLATE,
    );
    const label =
      groups.length > 1 ? `Sort sections, part ${n + 1} of ${groups.length}` : 'Sort sections';
    const tokens = estimateTokens(prompt);
    return {
      meta: {
        id,
        kind: SORT_KIND,
        label,
        families: [],
        records: [],
        tokens,
        promptTokens: tokens,
        dnd5e: opts.dnd5e ?? '',
        template: SORT_TEMPLATE,
        createdAt: now,
      },
      prompt,
      sections: group.map((s) => s.id),
    };
  });
}

/** The reply's JSON object: from a fence, or the outermost braces. */
function parseSortReply(text: string): Obj | undefined {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fenced ? fenced[1] : text;
  const tries = [body.trim()];
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a >= 0 && b > a) tries.push(body.slice(a, b + 1).replace(/,\s*([}\]])/g, '$1'));
  for (const t of tries)
    try {
      const v = JSON.parse(t) as unknown;
      if (isObj(v)) return v;
    } catch {
      /* try the next */
    }
  return undefined;
}

/**
 * The reply `{"sections": {"s001": "spell", ...}, "starts": ["s004"]}` against
 * the sections the call asked about. Types that pass are kept; every missing
 * id, unknown id and type outside `SectionType` is an error, so the request
 * can be redone. `starts` (where a class or subclass begins) is optional: an
 * id that isn't one of the request's class or subclass sections is ignored.
 */
export function checkSortReply(
  text: string,
  sections: OutlineSection[],
): { types: Record<string, SectionType>; starts: string[]; errors: string[] } {
  const types: Record<string, SectionType> = {};
  const errors: string[] = [];
  const reply = parseSortReply(text);
  if (!reply) return { types, starts: [], errors: ['the reply is not a JSON object in a ```json fence'] };
  const given = reply.sections;
  if (!isObj(given))
    return { types, starts: [], errors: ['the reply has no "sections" object (the shape is {"sections": {"s001": "spell"}})'] };

  const asked = new Map(sections.map((s) => [s.id, s]));
  for (const [id, type] of Object.entries(given)) {
    if (!asked.has(id)) errors.push(`"${id}" is not a section of this request`);
    else if (typeof type !== 'string' || !SORT_TYPES.has(type))
      errors.push(`${id} ("${asked.get(id)!.heading}"): "${String(type)}" is not one of ${SECTION_TYPES.join(', ')}`);
    else types[id] = type as SectionType;
  }
  for (const s of sections)
    if (!(s.id in given)) errors.push(`${s.id} ("${s.heading}") has no type in the reply`);
  const starts = (Array.isArray(reply.starts) ? reply.starts : []).filter(
    (id): id is string => typeof id === 'string' && (types[id] === 'class' || types[id] === 'subclass'),
  );
  return { types, starts: [...new Set(starts)], errors };
}
