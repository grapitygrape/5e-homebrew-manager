/**
 * convert/expected.ts — what the source says it has (roadmap SAFE-3): the
 * tell-tale lines of each kind of record, counted apart from the parsers, so
 * a spell left as plain paragraphs in the book text is noticed even when the
 * coverage looks fine. Pure.
 */
import { isHeading, stripMd } from './lines.ts';

export type CountedKind = 'spell' | 'creature' | 'item' | 'background';

const RARITY = '(?:common|uncommon|rare|very rare|legendary|artifact)';
const ITEM_KIND =
  '(?:wondrous item|weapon|armou?r|ring|rod|staff|wand|potion|scroll|shield|ammunition)';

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
    // A table row ("| Uncommon Potion | 75 gp |") lists things; no record starts in one.
    if (isHeading(L[i]) || L[i].trim().startsWith('|')) continue;
    const s = stripMd(L[i]).trim();
    for (const k of Object.keys(TELL_TALES) as CountedKind[])
      if (TELL_TALES[k].re.test(s)) out[k].push(i);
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
