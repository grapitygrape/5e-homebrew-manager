// Generated copy of 5etools-rebuild src/cultboon/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/cultboon/view.ts — a cult or a demonic boon as plain display data.
 *
 * Every output builds from a CultBoonView. Upstream's page
 * (js/render-cultsboons.js, RenderCultsBoons) shows the name, then a cult's
 * Goals, Typical Cultists and Signature Spells list or a boon's Ability
 * Score Adjustment and Signature Spells list
 * (Renderer.cultboon.getCultRenderableEntriesMeta /
 * getBoonRenderableEntriesMeta), the entries and the source. Its `type`
 * ("Diabolical", "Demonic") is a column on the list only.
 * scripts/cultboon-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { Entry } from '../core/types.ts';
import type { CultBoonProp, ResolvedCultBoon } from './resolve.ts';

export type CultBoonStyle = 'classic' | 'one';

/** A cult or boon record: the loose shape both upstream's loaded records
 * and our ResolvedCultBoon fit. */
export interface CultBoonData {
  name: string;
  source: string;
  page?: number;
  __prop: CultBoonProp;
  _displayName?: string;
  type?: string;
  goal?: { entry: Entry };
  cultists?: { entry: Entry };
  signatureSpells?: { entry: Entry };
  abilityEntry?: Entry;
  entries?: Entry[];
  [k: string]: unknown;
}

/** Entries and the depth upstream renders them at. */
export interface CultBoonPart {
  entries: Entry[];
  depth: number;
}

export interface CultBoonView {
  name: string;
  source: string;
  page?: number;
  style: CultBoonStyle;
  /** "cult" or "boon": the tag that links to it. */
  prop: CultBoonProp;
  versionOf?: { name: string; source: string };
  /** The list (when there is one), then the entries. */
  parts: CultBoonPart[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

const item = (name: string, entry: Entry | undefined) =>
  entry === undefined ? null : { type: 'item', name, entry };

/** The hanging list before the entries, as upstream's meta builds it. */
function lists(c: CultBoonData): CultBoonPart[] {
  const items =
    c.__prop === 'cult'
      ? [
          item('Goals:', c.goal?.entry),
          item('Typical Cultists:', c.cultists?.entry),
          item('Signature Spells:', c.signatureSpells?.entry),
        ]
      : [
          item('Ability Score Adjustment:', c.abilityEntry),
          // Upstream's "None" fallback sits inside `if (signatureSpells)`,
          // so it never shows.
          item('Signature Spells:', c.signatureSpells?.entry),
        ];
  const kept = items.filter(Boolean);
  if (!kept.length) return [];
  return [
    {
      entries: [
        { type: 'list', style: 'list-hang-notitle', items: kept } as Entry,
      ],
      // doRenderCultParts renders at depth 2, doRenderBoonParts at 1.
      depth: c.__prop === 'cult' ? 2 : 1,
    },
  ];
}

/** `ent`: one record from `resolveCultsBoons` / `resolveBrewCultsBoons` (or
 * upstream's loaded record). */
export function toCultBoonView(
  ent: ResolvedCultBoon | CultBoonData,
  { style }: { style: CultBoonStyle },
): CultBoonView {
  const c = ent as CultBoonData;
  const base =
    c._versionBase_isVersion &&
    typeof c._versionBase_name === 'string' &&
    typeof c._versionBase_source === 'string'
      ? { name: c._versionBase_name, source: c._versionBase_source }
      : undefined;
  return {
    name: c._displayName || c.name,
    source: c.source,
    page: c.page,
    style,
    prop: c.__prop,
    ...(base ? { versionOf: base } : {}),
    parts: [
      ...lists(c),
      // The page renders `{entries}` at depth 1: its entries at depth 2.
      { entries: c.entries ?? [], depth: 2 },
    ],
    sourceNotes: sourceNotes(c as FooterProps, { tag: c.__prop }),
  };
}
