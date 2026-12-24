/**
 * convert/expected.ts — what the source says it has (roadmap SAFE-3): the
 * tell-tale lines of each kind of record, counted apart from the parsers, so
 * a spell left as plain paragraphs in the book text is noticed even when the
 * coverage looks fine. Pure.
 */
import { isHeading, stripMd } from './lines.ts';

export type CountedKind = 'spell' | 'creature' | 'item' | 'background';

const RARITY =
  '(?:common|uncommon|rare|very rare|legendary|artifact|rarity varies)';
const ITEM_KIND =
  '(?:wond(?:er|r)ous item|weapon|armou?r|ring|rod|staff|wand|potion|scroll|shield|ammunition|instrument)';

/** Each kind's line, read as plain text, and how the report names it. */
export const TELL_TALES: Record<
  CountedKind,
  { re: RegExp; label: string; noun: string }
> = {
  spell: { re: /^casting time\s*:/i, label: 'Casting Time', noun: 'spell' },
  creature: {
    re: /^(?:hit points|hp)\s*:?\s*\d/i,
    label: 'Hit Points',
    noun: 'creature',
  },
  // a short line naming a kind of item and a rarity ("Wondrous item, rare (requires attunement)")
  item: {
    re: new RegExp(
      `^(?:${ITEM_KIND}\\b[^.]{0,60}\\b${RARITY}|${RARITY} ${ITEM_KIND})\\b[^.]{0,50}$`,
      'i',
    ),
    label: 'rarity',
    noun: 'magic item',
  },
  background: {
    re: /^(?:[-*+•·]\s*)*skill proficienc(?:y|ies)\s*:/i,
    label: 'Skill Proficiencies',
    noun: 'background',
  },
};

/** The start of an item's type line: a kind, any mark between, a rarity ("Weapon (any sword). Rare"), or the rarity first ("Rare weapon"). */
const TYPE_START = new RegExp(
  `^(?:(?:musical )?${ITEM_KIND}s?(?:\\s*\\([^)]*\\))?\\s*[,.;:(–—-]\\s*${RARITY}|${RARITY} ${ITEM_KIND})\\b`,
  'i',
);
/** A rarity with attunement right after it, whatever the kind before it. */
const RARITY_ATTUNED = new RegExp(
  `^.{0,80}\\b${RARITY}[\\s,.;(]*requires attunement\\b`,
  'i',
);
/** An italic line of up to three words and a rarity, for a kind of item not listed here ("Trinket (bone). Rare."). */
const OTHER_KIND =
  /^[a-z']+(?: [a-z']+){0,2}(?:\s*\([^)]*\))?\s*[,.;]\s*(?:uncommon|rare|very rare|legendary|artifact)\s*\.?$/i;

/**
 * Whether text starts as an item's type line and ends, or its description
 * starts, right after: "Armor, rare in these hills" is prose.
 */
function startsAsType(text: string): boolean {
  if (RARITY_ATTUNED.test(text)) return true;
  const m = TYPE_START.exec(text);
  return !!m && /^\s*(?:$|[.;()]|["“]?[A-Z])/.test(text.slice(m[0].length));
}

/** A heading that is all italics, as marker can set an item's type line. */
export const isItalicHeading = (line: string): boolean =>
  /^\s*#+\s*\*(?!\*)[^*]+\*\s*$/.test(line);

/** The words in italics a line starts with, as plain text; null when it starts otherwise, or its sentence goes on after them. */
function italicStart(line: string): string | null {
  const m = /^\*(?!\*)([^*]+)\*(?!\*)(?!\s*[a-z])/.exec(
    line.replace(/<[^>]+>/g, '').replace(/^\s*(?:#+\s*)?/, ''),
  );
  return m && stripMd(m[1]);
}

/**
 * The line under the heading at `h` that looks like an item's type line,
 * however it is set: run into the description, split over lines, with other
 * marks between its parts or a kind not listed here. Null when none of the
 * first three lines does. A type line set as a heading is told by the
 * heading above it, the item's name.
 */
export function itemLineUnder(L: string[], h: number, b: number): number | null {
  const next: number[] = [];
  for (let k = h + 1; k < b && next.length < 5; k++) {
    if (!L[k].trim() || L[k].trim().startsWith('![')) continue;
    // the next heading ends it, unless it is all italics, as a type line set as one
    if (isHeading(L[k]) && !isItalicHeading(L[k])) break;
    next.push(k);
  }
  // A line on its own first, then its italics joined with those of the next one or two.
  for (const size of [1, 2, 3])
    for (let n = 0; n < Math.min(next.length, 3); n++) {
      const k = next[n];
      if (L[k].trim().startsWith('|')) continue;
      const runs = next.slice(n, n + size).map((j) => italicStart(L[j]));
      const text = runs.join(' ');
      const told =
        runs.length === size && runs.every((r) => r != null)
          ? startsAsType(text) || OTHER_KIND.test(text)
          : size === 1 && startsAsType(stripMd(L[k]));
      if (told) return isHeading(L[k]) ? h : k;
    }
  return null;
}

/** Each kind's tell-tale lines in `L` from `a` to `b`. */
export function tellTaleLines(
  L: string[],
  a = 0,
  b = L.length,
): Record<CountedKind, number[]> {
  const out: Record<CountedKind, number[]> = {
    spell: [],
    creature: [],
    item: [],
    background: [],
  };
  for (let i = a; i < b; i++) {
    // An item's name: its type line may be set in a way its pattern alone doesn't match.
    if (isHeading(L[i]) && italicStart(L[i]) == null) {
      const t = itemLineUnder(L, i, b);
      if (t != null) out.item.push(t);
    }
    // A table row ("| Uncommon Potion | 75 gp |") lists things; no record starts in one.
    if (isHeading(L[i]) || L[i].trim().startsWith('|')) continue;
    const s = stripMd(L[i]).trim();
    for (const k of Object.keys(TELL_TALES) as CountedKind[])
      if (TELL_TALES[k].re.test(s) && out[k].at(-1) !== i) out[k].push(i);
  }
  return out;
}

/**
 * Where to read a kind the config names no section for: from the heading
 * above its first tell-tale line (the record's name) to `end`. Null when
 * there is none.
 */
export function foundRange(
  L: string[],
  lines: number[],
  end: number,
): [number, number] | null {
  const first = lines.find((l) => l < end);
  if (first == null) return null;
  let a = first;
  while (a > 0 && !isHeading(L[a])) a--;
  return [a, end];
}

/** The tell-tale lines no record of their kind holds (`spans`: [start, end) of each record). */
export const unread = (lines: number[], spans: [number, number][]): number[] =>
  lines.filter((l) => !spans.some(([s, e]) => s <= l && l < e));

/** Pages as a short list: "12, 14-16, 20". */
export function pageList(pages: number[]): string {
  const ps = [...new Set(pages)].sort((x, y) => x - y);
  const out: string[] = [];
  for (let i = 0; i < ps.length; i++) {
    let j = i;
    while (j + 1 < ps.length && ps[j + 1] === ps[j] + 1) j++;
    out.push(j > i ? `${ps[i]}-${ps[j]}` : String(ps[i]));
    i = j;
  }
  return out.join(', ');
}
