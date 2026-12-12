// Generated copy of 5etools-rebuild src/core/senses.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/senses.ts — a senses list as upstream prints it
 * (Renderer.utils.getSensesEntry): each sense tagged, "blind" as the
 * condition. Shared by creatures and objects.
 */
import { toTitleCase } from './case.ts';

const SENSES_CLASSIC = [
  ['blindsight', 'PHB'],
  ['darkvision', 'PHB'],
  ['tremorsense', 'MM'],
  ['truesight', 'PHB'],
];
const SENSES_ONE = SENSES_CLASSIC.map(([name]) => [name, 'XPHB']);

/** Plain text and whole tags, in order (Renderer.splitByTags). */
function splitTags(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{' && s[i + 1] === '@') {
      if (depth === 0) {
        out.push(s.slice(start, i));
        start = i;
      }
      depth++;
      i++;
    } else if (s[i] === '}' && depth > 0 && --depth === 0) {
      out.push(s.slice(start, i + 1));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/** Renderer.utils.getSensesEntry: senses tagged, "blind" as a condition.
 * `titleCase`: upstream's `isTitleCase`; the creature page passes it in
 * the 2024 style only (the default here), the objects page never. */
export function sensesEntry(
  senses: unknown,
  style: 'classic' | 'one',
  { titleCase = style !== 'classic' }: { titleCase?: boolean } = {},
): string {
  const list =
    (typeof senses === 'string' ? [senses] : (senses as string[])) ?? [];
  const tag = (s: string) => {
    for (const [name, source] of style === 'classic'
      ? SENSES_CLASSIC
      : SENSES_ONE)
      s = s.replace(
        new RegExp(`\\b(${name})\\b`, 'gi'),
        (m) => `{@sense ${titleCase ? toTitleCase(m) : m}|${source}}`,
      );
    return s;
  };
  return list
    .map((s) =>
      splitTags(s)
        .map((seg) => (seg.startsWith('{@') ? seg : tag(seg)))
        .join(''),
    )
    .join(', ')
    .replace(
      /(^| |\()(blind|blinded)(\)| |$)/gi,
      (_, a, b, c) =>
        `${a}{@condition ${titleCase ? 'Blinded' : 'blinded'}||${b}}${c}`,
    );
}
