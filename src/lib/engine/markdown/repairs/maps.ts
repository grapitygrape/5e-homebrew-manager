// Generated copy of 5e-markdown src/repairs/maps.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * repairs/maps.ts — text marker reads off battle maps.
 *
 * A map's area numbers and scale bar come out as runs of short number lines
 * ("2", "2 2 2", "<sup>7</sup> <sup>4</sup>", "Camp Dawn Scale 1sq = 10ft.").
 * A run of four or more is dropped, with the short unpunctuated label line
 * just before it (the map's title, e.g. "Chapel Lower Crypts").
 */
import type { RepairLog } from '../log.ts';

const SCALE = /^(?:[A-Za-z\s']+\s+)?Scale\s+\d+\s*sq\.?\s*=\s*\d+\s*ft\.?$/i;
const TOKEN = String.raw`(?:(?:<sup>)?[0-9]{1,2}[a-d]?(?:</sup>)?|[a-d])`;
const TOKENS = new RegExp(`^${TOKEN}(?:\\s+${TOKEN})*$`);

export function isMapNoiseLine(trimmed: string): boolean {
  return !!trimmed && (SCALE.test(trimmed) || TOKENS.test(trimmed));
}

export function stripMapNumbers(md: string, log?: RepairLog): string {
  const lines = md.split('\n');
  const out: string[] = [];
  let stripped = 0;
  let i = 0;
  while (i < lines.length) {
    if (!isMapNoiseLine(lines[i].trim())) {
      out.push(lines[i++]);
      continue;
    }
    let j = i;
    let noise = 0;
    while (j < lines.length) {
      const t = lines[j].trim();
      if (!t) j++;
      else if (isMapNoiseLine(t)) {
        noise++;
        j++;
      } else break;
    }
    if (noise < 4) {
      out.push(lines[i++]);
      continue;
    }
    let last = out.length - 1;
    while (last >= 0 && !out[last].trim()) last--;
    if (last >= 0) {
      const prev = out[last].trim();
      if (!/^[#|-]/.test(prev) && !/[.!?"]$/.test(prev) && prev.length <= 40) {
        out.length = last;
        stripped++;
      }
    }
    stripped += noise;
    i = j;
  }
  log?.add(
    'map-numbers',
    'battle map numbers and scale lines removed',
    stripped,
  );
  return out.join('\n');
}
