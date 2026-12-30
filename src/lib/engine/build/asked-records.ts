/**
 * engine/build/asked-records.ts — the spells, backgrounds and creatures code
 * found in the book. Requests write them, from the book's text: code's own
 * reading only says which records a section holds, and stands in for one that
 * no answer brought back. Pure.
 */
import type { Obj } from '../../util.ts';
import { tellTaleLines } from '../convert/expected.ts';
import type { OutlineSection } from './outline.ts';
import type { AskedRecord, BuildConverted, SectionType } from './types.ts';

/** The section types whose records code finds and a request writes, with their brew list. */
export const ASKED_PROP: Partial<Record<SectionType, 'spell' | 'background' | 'monster'>> = {
  spell: 'spell',
  background: 'background',
  creature: 'monster',
};

const KIND_WORDS: Record<string, string> = { monster: 'creature' };

/** A list's records as a request names them: "the creature Postal Knight". */
export const kindOf = (prop: string): string => KIND_WORDS[prop] ?? prop;

const plainName = (s: unknown): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const isNamed = (list: readonly AskedRecord[], prop: string, name: unknown): boolean =>
  list.some((a) => a.prop === prop && plainName(a.name) === plainName(name));

/** Whether a record of the converter's (or its story text, `monsterFluff`) is one that requests write. */
export function isAsked(converted: BuildConverted | undefined, prop: string, rec: Obj): boolean {
  const base = prop.replace(/Fluff$/, '');
  return Object.values(converted?.asked ?? {}).some((list) => isNamed(list, base, rec.name));
}

/** What a request says at the head of a section about the records in it. */
export const askedNote = (list: readonly AskedRecord[]): string =>
  `Found here: ${list.map((a) => `the ${kindOf(a.prop)} ${a.name}`).join(', ')}. Use those names, which the book links them by.`;

/** What a request says of records in a section sorted as something else: only they are asked of it. */
export const apartNote = (list: readonly AskedRecord[]): string =>
  `${askedNote(list)} Convert only these; the rest of the section is asked apart.`;

/** The same for a request made again: its sections that the sort called something else, each with its note. */
export function apartNotes(
  converted: BuildConverted | undefined,
  types: Readonly<Record<string, SectionType>>,
  sections: readonly string[],
  type: SectionType,
): Record<string, string> {
  const prop = ASKED_PROP[type];
  return Object.fromEntries(
    sections.flatMap((id) => {
      const found = (converted?.asked?.[id] ?? []).filter((a) => a.prop === prop);
      return prop && types[id] !== type && found.length ? [[id, apartNote(found)]] : [];
    }),
  );
}

/**
 * The records a request of this type was to write from `sections` that neither
 * its answer nor an earlier one has, each with its section.
 */
export function leftOut(
  converted: BuildConverted | undefined,
  sections: readonly string[],
  type: SectionType,
  ...lists: Readonly<Record<string, Obj[]>>[]
): (AskedRecord & { section: string })[] {
  return sections.flatMap((section) =>
    (converted?.asked?.[section] ?? [])
      .filter((a) => a.prop === ASKED_PROP[type] && !lists.some((l) => (l[a.prop] ?? []).some((r) => plainName(r.name) === plainName(a.name))))
      .map((a) => ({ ...a, section })),
  );
}

/** Whether a record of the section's type begins in it: its telling line, or a stat block the converter found. */
const begins = (s: OutlineSection, lines: string[], kind: 'spell' | 'background' | 'creature'): boolean =>
  (kind === 'creature' && s.found === 'creature') || tellTaleLines(lines, s.start, s.end)[kind].length > 0;

/** The parts a stat block prints under headings of their own. */
const BLOCK_PARTS = new Set(
  ['traits', 'actions', 'bonusactions', 'reactions', 'legendaryactions', 'mythicactions', 'epicactions', 'lairactions', 'regionaleffects', 'spellcasting'],
);

/**
 * The sort's types, with the parts of a stat block that stand under headings
 * of their own ("Actions", right after the creature) typed as the creature,
 * whatever the sort made of them: without them its record has no actions.
 */
export function withBlockParts(
  outline: readonly OutlineSection[],
  lines: string[],
  types: Readonly<Record<string, SectionType>>,
): Record<string, SectionType> {
  const out = { ...types };
  const isPart = (s: OutlineSection | undefined): boolean => !!s && BLOCK_PARTS.has(plainName(s.heading));
  let open = false;
  outline.forEach((s, i) => {
    if (types[s.id] === 'creature' && begins(s, lines, 'creature')) open = true;
    // A line of the block set as a heading ("#### **Resistances** Acid") has the next part right after it.
    else if (open && (isPart(s) || isPart(outline[i + 1]))) out[s.id] = 'creature';
    else open = false;
  });
  return out;
}

/**
 * The sections that go on with the record above them: of its type, with no
 * record line of their own ("Feature: Herblore" after its background, a
 * creature's lore after its stat block). They are asked with it.
 */
export function restSections(
  outline: readonly OutlineSection[],
  lines: string[],
  types: Readonly<Record<string, SectionType>>,
): Set<string> {
  const out = new Set<string>();
  let open = false;
  outline.forEach((s, i) => {
    const type = types[s.id];
    const kind = type === 'spell' || type === 'background' || type === 'creature' ? type : null;
    if (!kind || !i || types[outline[i - 1].id] !== type) open = false;
    if (!kind) return;
    if (begins(s, lines, kind)) open = true;
    else if (open) out.add(s.id);
  });
  return out;
}

/** `ids`, and with each the sections right after it that go on with its record. */
export function withRest(ids: readonly string[], outline: readonly OutlineSection[], rest: ReadonlySet<string>): string[] {
  const want = new Set(ids);
  outline.forEach((s, i) => {
    if (i && rest.has(s.id) && want.has(outline[i - 1].id)) want.add(s.id);
  });
  return outline.filter((s) => want.has(s.id)).map((s) => s.id);
}
