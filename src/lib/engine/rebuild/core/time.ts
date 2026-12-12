// Generated copy of 5etools-rebuild src/core/time.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/time.ts — a time ({number, unit}) as words: "Action",
 * "1 bonus action", "10 minutes". Ported from upstream's
 * Parser.getTimeToFull (js/parser.js); spells' casting time and the
 * actions page's time column both use it.
 */
export type TimeStyle = 'classic' | 'one';

export interface Time {
  number?: number;
  unit: string;
}

// "one" style drops the "1" from these: "Action", not "1 Action".
const SHORTHAND_UNITS = new Set(['action', 'bonus', 'reaction', 'ritual']);
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Parser.getTimeToFull. */
export function timeToFull(t: Time, style: TimeStyle): string {
  const showNumber =
    !!t.number &&
    (style === 'classic' || t.number !== 1 || !SHORTHAND_UNITS.has(t.unit));
  const unitName = t.unit === 'bonus' ? 'bonus action' : t.unit;
  const unit =
    style === 'classic' || showNumber ? unitName : upperFirst(unitName);
  return `${showNumber ? `${t.number} ` : ''}${unit}${(t.number ?? 0) > 1 ? 's' : ''}`;
}
