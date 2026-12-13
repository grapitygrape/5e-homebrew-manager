// Generated copy, edits will be replaced.
/**
 * src/core/properties.ts — upstream's `{=prop/mods}` templates
 * (Renderer.applyProperties): a record's value written into its own text,
 * for magic variants ("{=baseName/l}") and recipes ("{=amount1/v} cups").
 */
import { toTitleCase } from './case.ts';
import { mapStrings, splitByTags } from './copy.ts';
import { numberToText, numberToVulgar } from './number.ts';

type Rec = Record<string, unknown>;

/** Renderer.applyProperties's modifiers, applied in the order written. */
const MODIFIERS: Record<string, (v: unknown) => unknown> = {
  a: (v) => ('aeiou'.includes(String(v)[0]?.toLowerCase()) ? 'an' : 'a'),
  l: (v) => String(v).toLowerCase(),
  t: (v) => toTitleCase(String(v)),
  u: (v) => String(v).toUpperCase(),
  v: (v) => numberToVulgar(v as number),
  x: (v) => numberToText(v as number),
  r: (v) => Math.round(v as number),
  f: (v) => Math.floor(v as number),
  c: (v) => Math.ceil(v as number),
};

/** Why a template was left as written: its value is missing (upstream
 * throws), or a modifier upstream doesn't know (upstream throws too). */
export type PropertyProblem =
  'variable-missing' | 'variable-modifier-unsupported';

/** Renderer.applyProperties: each `{=path/mods}` in `str` from `obj`. One
 * that can't be filled is left as written and passed to `note`. */
export function applyProperties(
  str: string,
  obj: Rec,
  note?: (problem: PropertyProblem, text: string) => void,
): string {
  if (!str.includes('{=')) return str;
  return splitByTags(str)
    .map((s) => {
      if (s.startsWith('{@')) {
        const inner = s.slice(1, -1);
        const sp = inner.indexOf(' ');
        const [tag, text] =
          sp < 0 ? [inner, ''] : [inner.slice(0, sp), inner.slice(sp + 1)];
        return `{${tag} ${applyProperties(text, obj, note)}}`;
      }
      if (!s.startsWith('{=')) return s;
      const [path, mods] = s.slice(2, -1).split('/');
      let v = obj[path];
      if (!mods) return String(v);
      if (v == null) {
        note?.('variable-missing', s);
        return s;
      }
      if ([...mods].some((m) => !MODIFIERS[m])) {
        note?.('variable-modifier-unsupported', s);
        return s;
      }
      for (const m of mods) v = MODIFIERS[m](v);
      return String(v);
    })
    .join('');
}

/** Renderer.applyAllProperties: every string in `entries` filled from
 * `obj`; with no `obj`, from the nearest object above it (a recipe's
 * `ingredient` entries carry their own amounts). */
export function applyAllProperties(
  entries: unknown,
  obj?: Rec,
  note?: (problem: PropertyProblem, text: string) => void,
): unknown {
  if (obj) return mapStrings(entries, (s) => applyProperties(s, obj, note));
  // Upstream's walker: the last object entered, whatever its depth.
  let last: Rec = {};
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return applyProperties(v, last, note);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      last = v as Rec;
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, walk(x)]),
      );
    }
    return v;
  };
  return walk(entries);
}
