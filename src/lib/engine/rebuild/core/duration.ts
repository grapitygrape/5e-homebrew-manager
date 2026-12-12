// Generated copy of 5etools-rebuild src/core/duration.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/duration.ts — durations in upstream's wording
 * (Renderer.generic.getRenderableDurationEntriesMeta), for spells and
 * traps.
 */
import { joinConjunct } from './join.ts';

export interface Duration {
  type: 'instant' | 'timed' | 'permanent' | 'special';
  duration?: { type: string; amount: number; upTo?: boolean };
  concentration?: boolean;
  ends?: string[];
  condition?: string;
}

/** Parser.spEndTypeToFull. */
const END_TYPES: Record<string, string> = {
  dispel: 'dispelled',
  trigger: 'triggered',
  discharge: 'discharged',
};

/** "Concentration, up to 1 minute", "Instantaneous", "Until dispelled or
 * triggered"; several end in "(see below)". */
export function durationText(
  durations: Duration[],
  style: 'classic' | 'one',
): string {
  const concentration =
    style === 'classic'
      ? '{@status Concentration}'
      : '{@status Concentration|XPHB}';
  let hasSubOr = false;

  const parts = durations.map((d) => {
    const cond = d.condition ? ` (${d.condition})` : '';
    switch (d.type) {
      case 'special':
        return d.concentration ? concentration : `Special${cond}`;
      case 'instant':
        return `Instantaneous${cond}`;
      case 'timed': {
        const t = d.duration!;
        const unit = t.amount === 1 ? t.type : `${t.type}s`;
        const lead = d.concentration
          ? `${concentration}, up to `
          : t.upTo
            ? 'Up to '
            : '';
        return `${lead}${t.amount} ${unit}${cond}`;
      }
      case 'permanent': {
        if (!d.ends) return `Permanent${cond}`;
        const ends = d.ends.map((e) => END_TYPES[e] ?? e);
        hasSubOr ||= ends.length > 1;
        return `Until ${joinConjunct(ends, ', ', ' or ')}${cond}`;
      }
      default:
        return '';
    }
  });

  const joined = joinConjunct(parts, hasSubOr ? '; ' : ', ', ' or ');
  return durations.length > 1 ? `${joined} (see below)` : joined;
}
