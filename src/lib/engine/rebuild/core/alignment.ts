// Generated copy of 5etools-rebuild src/core/alignment.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/alignment.ts — alignments in upstream's words
 * (js/parser.js Parser.alignmentAbvToFull, Parser.alignmentListToFull).
 *
 * Shared by the creature renderer and prerequisites.
 */
type Obj = Record<string, unknown>;

const ALIGNMENTS: Record<string, string> = {
  L: 'lawful',
  N: 'neutral',
  NX: 'neutral (law/chaos axis)',
  NY: 'neutral (good/evil axis)',
  C: 'chaotic',
  G: 'good',
  E: 'evil',
  U: 'unaligned',
  A: 'any alignment',
};

/** Parser.alignmentAbvToFull: "L" → "lawful". */
export function alignmentAbvToFull(a: unknown): string | null {
  if (!a) return null;
  if (typeof a === 'object') {
    const o = a as Obj;
    if (o.special != null) return String(o.special);
    return `${alignmentListToFull(o.alignment as unknown[])}${o.chance ? ` (${o.chance}%)` : ''}${o.note ? ` (${o.note})` : ''}`;
  }
  const up = String(a).toUpperCase();
  return ALIGNMENTS[up] ?? up;
}

/** Parser.alignmentListToFull: ["L", "G"] → "lawful good". Throws on a
 * list upstream can't name, as upstream does. */
export function alignmentListToFull(list: unknown[] | undefined): string {
  if (!list) return '';
  if (list.some((a) => typeof a !== 'string')) {
    if (list.some((a) => typeof a === 'string'))
      throw new Error(`Mixed alignment types: ${JSON.stringify(list)}`);
    return (list as Obj[])
      .filter((a) => a.alignment === undefined || a.alignment != null)
      .map((a) =>
        a.special != null || a.chance != null || a.note != null
          ? alignmentAbvToFull(a)
          : alignmentListToFull(a.alignment as unknown[]),
      )
      .join(' or ');
  }
  const has = (x: string) => list.includes(x);
  if (list.length === 1) return alignmentAbvToFull(list[0]) ?? '';
  if (list.length === 2) return list.map(alignmentAbvToFull).join(' ');
  if (list.length === 3 && has('NX') && has('NY') && has('N'))
    return 'any neutral alignment';
  if (list.length === 5) {
    if (!has('G')) return 'any non-good alignment';
    if (!has('E')) return 'any non-evil alignment';
    if (!has('L')) return 'any non-lawful alignment';
    if (!has('C')) return 'any non-chaotic alignment';
  }
  if (list.length === 4) {
    if (!has('L') && !has('NX')) return 'any chaotic alignment';
    if (!has('G') && !has('NY')) return 'any evil alignment';
    if (!has('C') && !has('NX')) return 'any lawful alignment';
    if (!has('E') && !has('NY')) return 'any good alignment';
  }
  throw new Error(`Unmapped alignment: ${JSON.stringify(list)}`);
}
