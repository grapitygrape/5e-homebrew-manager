// Generated copy, edits will be replaced.
/**
 * src/facility/view.ts — a bastion facility as plain display data.
 *
 * Every output builds from a FacilityView. Upstream's bastions page
 * (js/render-bastions.js, on Renderer.facility
 * .getFacilityRenderableEntriesMeta) shows the name, "Level N Bastion
 * Facility" in italics, a list of Prerequisite, Space, Hirelings and
 * Orders, the entries and the source. 2024 style only.
 * scripts/facility-parity.ts checks it.
 */
import { toTitleCase } from '../core/case.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { joinConjunct } from '../core/join.ts';
import { prerequisiteText, type Prerequisite } from '../core/prerequisite.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedFacility } from './resolve.ts';

export type FacilityStyle = 'classic' | 'one';

/** A facility record: the loose shape both upstream's loaded records and
 * our ResolvedFacility fit. */
export interface FacilityData {
  name: string;
  source: string;
  page?: number;
  facilityType?: string;
  level?: number;
  prerequisite?: Prerequisite[];
  space?: string[];
  hirelings?: { exact?: number; min?: number; max?: number; space?: string }[];
  orders?: string[];
  entries?: Entry[];
  [k: string]: unknown;
}

export interface FacilityView {
  name: string;
  source: string;
  page?: number;
  style: FacilityStyle;
  versionOf?: { name: string; source: string };
  /** "Level 5 Bastion Facility"; "" for a basic one. */
  level: string;
  /** The page's list and entries, each rendered at upstream's depth 2. */
  entries: Entry[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

const SPACE_PROGRESSION = ['cramped', 'roomy', 'vast'];
const SPACE_TO_SQUARES: Record<string, number> = {
  cramped: 4,
  roomy: 16,
  vast: 36,
};
const SPACE_TO_COST_TIME_BASIC: Record<string, { cost: number; time: number }> =
  {
    cramped: { cost: 500, time: 20 },
    roomy: { cost: 1000, time: 45 },
    vast: { cost: 3000, time: 125 },
  };

/** Renderer.facility._getSpaceEntry: "Roomy [16 sq; 1000 GP, 45 days]",
 * the cost and time for a basic facility only. */
function spaceEntry(spc: string, isIncludeCostTime: boolean): string {
  const sq = SPACE_TO_SQUARES[spc];
  const ct = isIncludeCostTime ? SPACE_TO_COST_TIME_BASIC[spc] : undefined;
  let costTime: string | null = null;
  if (ct) {
    const txt = `${ct.cost} GP, ${ct.time} days`;
    const tip = `${ct.cost} GP and ${ct.time} days to add`;
    const prev = SPACE_PROGRESSION[SPACE_PROGRESSION.indexOf(spc) - 1];
    const p = prev ? SPACE_TO_COST_TIME_BASIC[prev] : undefined;
    costTime = p
      ? `{@tip ${txt}|${tip}, or, ${ct.cost - p.cost} GP and ${ct.time - p.time} days to expand from a ${toTitleCase(prev)} facility}`
      : `{@tip ${txt}|${tip}}`;
  }
  const extra = [sq ? `{@tip ${sq} sq|${sq} squares}` : null, costTime]
    .filter(Boolean)
    .join('; ');
  // Upstream joins with a space onto a suffix that starts with one; HTML
  // folds the two, so one is kept here.
  return extra
    ? `${toTitleCase(spc)} {@style [${extra}]|muted;small}`
    : toTitleCase(spc);
}

/** Renderer.facility._getFacilityRenderableEntriesMeta_hirelings. */
function hirelingsText(h: FacilityData['hirelings']): string {
  return joinConjunct(
    (h ?? [])
      .map((x) => {
        const sp = x.space ? ` {@style (${toTitleCase(x.space)})|muted}` : '';
        if (x.exact != null) return `${x.exact}${sp}`;
        if (x.min != null && x.max != null) return `${x.min}–${x.max}${sp}`;
        if (x.min != null) return `${x.min}+ (see below${sp ? ';' : ''}${sp})`;
        return null;
      })
      .filter((x): x is string => !!x),
    ', ',
    ' or ',
  );
}

/** Renderer.facility.getFacilityRenderableEntriesMeta's description: the
 * Prerequisite/Space/Hirelings/Orders list (a special facility without a
 * prerequisite says "None"), then the entries. */
export function facilityEntries(f: FacilityData): Entry[] {
  const items: Entry[] = [];
  const item = (name: string, entry: string) =>
    items.push({ type: 'item', name, entry } as Entry);
  if (f.prerequisite)
    item(
      'Prerequisite:',
      prerequisiteText(f.prerequisite, { style: 'one', isSkipPrefix: true }),
    );
  else if (f.facilityType !== 'basic') item('Prerequisite:', 'None');
  if (f.space)
    item(
      'Space:',
      joinConjunct(
        f.space.map((s) => spaceEntry(s, f.facilityType === 'basic')),
        ', ',
        ' or ',
      ),
    );
  const hire = f.hirelings ? hirelingsText(f.hirelings) : '';
  if (hire) item('Hirelings:', hire);
  if (f.orders)
    item(
      `Order${f.orders.length !== 1 ? 's' : ''}:`,
      joinConjunct(f.orders.map(toTitleCase), ', ', ' or '),
    );
  return [
    ...(items.length
      ? [{ type: 'list', style: 'list-hang-notitle', items } as Entry]
      : []),
    ...(f.entries ?? []),
  ];
}

/** `ent`: one record from `resolveFacilities` / `resolveBrewFacilities`
 * (or upstream's loaded record). */
export function toFacilityView(
  ent: ResolvedFacility | FacilityData,
  { style }: { style: FacilityStyle },
): FacilityView {
  const f = ent as FacilityData;
  const base =
    f._versionBase_isVersion &&
    typeof f._versionBase_name === 'string' &&
    typeof f._versionBase_source === 'string'
      ? { name: f._versionBase_name, source: f._versionBase_source }
      : undefined;
  return {
    name: f.name,
    source: f.source,
    page: f.page,
    style,
    ...(base ? { versionOf: base } : {}),
    level: f.level ? `Level ${f.level} Bastion Facility` : '',
    entries: facilityEntries(f),
    sourceNotes: sourceNotes(f as FooterProps, { tag: 'facility' }),
  };
}
