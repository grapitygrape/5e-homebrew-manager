// Generated copy, edits will be replaced.
/**
 * src/variantrule/view.ts — a variant or optional rule as display data.
 *
 * Upstream's Variant Rules page and `{@variantrule}` hover
 * (Renderer.variantrule.getCompactRenderedString) show the name, then the
 * entries with the rule type first in italics ("Optional Rule"), then the
 * page row. Printed by src/core/simple-record.ts;
 * scripts/variantrule-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type VariantRuleStyle = 'classic' | 'one';
export type VariantRuleView = SimpleRecordView;

export interface VariantRuleData {
  name: string;
  source: string;
  page?: number;
  ruleType?: string;
  entries?: Entry[];
  [k: string]: unknown;
}

/** Parser.RULE_TYPE_TO_FULL. */
export const RULE_TYPES: Record<string, string> = {
  C: 'Core',
  O: 'Optional',
  P: 'Prerelease',
  V: 'Variant',
  VO: 'Variant Optional',
  VV: 'Variant Variant',
  U: 'Unknown',
};

export function toVariantRuleView(
  ent: VariantRuleData,
  { style }: { style: VariantRuleStyle },
): VariantRuleView {
  const type = ent.ruleType
    ? (RULE_TYPES[ent.ruleType] ?? ent.ruleType)
    : '';
  // Upstream adds the rule type only to a rule with entries.
  const entries =
    type && ent.entries
      ? [`{@i ${type} Rule}`, ...ent.entries]
      : (ent.entries ?? []);
  const kind = typeof ent.type === 'string' ? ent.type : 'entries';
  const plain = kind === 'entries' || kind === 'section';
  return {
    tag: 'variantrule',
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    // The record renders as its own `type` at depth 0, without its name: a
    // section's children sit at depth 0 (named ones head their own block),
    // entries' at depth 1 (named ones run in); any other type (an inset,
    // which shows its source and page) as that block.
    entries: plain
      ? entries
      : [{ type: kind, source: ent.source, page: ent.page, entries } as Entry],
    depth: kind === 'entries' ? 1 : 0,
    sourceNotes: sourceNotes(ent as FooterProps, { tag: 'variantrule' }),
  };
}
