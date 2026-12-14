// Generated copy, edits will be replaced.
/**
 * src/encountershape/view.ts — an encounter shape (the Encounter Builder's
 * "Boss with Minions", "Duo") as display data.
 *
 * Upstream has no page for them: the builder reads each shape's templates
 * when it fills an encounter. A template is a list of creature groups, each
 * with how many creatures it holds (exact, a range, or formulas of the
 * party size, `players`) and what share of the encounter's XP budget it
 * takes (exact or a range); a shape with several templates picks one. Here
 * each template is a list of its groups in words. Printed by
 * src/core/simple-record.ts.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type EncounterShapeStyle = 'classic' | 'one';
export type EncounterShapeView = SimpleRecordView;

interface Range {
  exact?: number;
  min?: number;
  max?: number;
  formulaMin?: string;
  formulaMax?: string;
}

export interface EncounterShapeGroup {
  count?: Range;
  ratio?: Range;
}

export interface EncounterShapeData {
  name: string;
  source: string;
  page?: number;
  shapeTemplate?: { groups?: EncounterShapeGroup[] }[];
  [k: string]: unknown;
}

/** "players * 2" → "the party size × 2". */
const formula = (f: string) =>
  f.replace(/\bplayers\b/g, 'the party size').replace(/\s*\*\s*/g, ' × ');

function count(c: Range | undefined): string {
  if (!c) return 'Any number of creatures';
  if (c.exact != null)
    return `${c.exact} creature${c.exact === 1 ? '' : 's'}`;
  const lo = c.formulaMin ? formula(c.formulaMin) : c.min;
  const hi = c.formulaMax ? formula(c.formulaMax) : c.max;
  if (lo != null && hi != null) return `${lo} to ${hi} creatures`;
  if (lo != null) return `At least ${lo} creatures`;
  if (hi != null) return `Up to ${hi} creatures`;
  return 'Any number of creatures';
}

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

/** A group's share of the XP budget; `shared`: other groups have none set either. */
function ratio(r: Range | undefined, shared: boolean): string {
  const rest = shared
    ? 'a share of the rest of the XP budget'
    : 'the rest of the XP budget';
  if (!r) return rest;
  if (r.exact != null) return `${pct(r.exact)} of the XP budget`;
  if (r.min != null && r.max != null)
    return `${pct(r.min)}–${pct(r.max)} of the XP budget`;
  if (r.min != null) return `at least ${pct(r.min)} of the XP budget`;
  if (r.max != null) return `up to ${pct(r.max)} of the XP budget`;
  return rest;
}

export function toEncounterShapeView(
  ent: EncounterShapeData,
  { style }: { style: EncounterShapeStyle },
): EncounterShapeView {
  const templates = ent.shapeTemplate ?? [];
  const list = (t: { groups?: EncounterShapeGroup[] }): Entry => {
    const groups = t.groups ?? [];
    const shared = groups.filter((g) => !g.ratio).length > 1;
    return {
      type: 'list',
      items: groups.map((g) => {
        const line = `${count(g.count)}, ${ratio(g.ratio, shared)}`;
        return line[0].toUpperCase() + line.slice(1);
      }),
    };
  };
  return {
    tag: 'encounterShape',
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    entries:
      templates.length > 1
        ? [
            `{@i The builder picks one of these ${templates.length} layouts.}`,
            ...templates.map(
              (t, i): Entry => ({
                type: 'entries',
                name: `Layout ${i + 1}`,
                entries: [list(t)],
              }),
            ),
          ]
        : templates.map(list),
    depth: 1,
    sourceNotes: sourceNotes(ent as FooterProps, { tag: 'encounterShape' }),
  };
}
