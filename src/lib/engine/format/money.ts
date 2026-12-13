/**
 * engine/format/money.ts — prices as the manager's own lists show them.
 *
 * Short and single-coin ("1.5 gp"), for tables and totals. Cards use the
 * JSON renderer's money wording instead, which follows the site.
 */

/** Copper pieces as gp, sp or cp: "Free" for 0, "—" when there's no price. */
export function formatValue(valueCp: number | null | undefined): string {
  if (valueCp === undefined || valueCp === null) return '—';
  if (valueCp === 0) return 'Free';
  if (valueCp >= 100) return `${valueCp / 100} gp`;
  if (valueCp >= 10) return `${valueCp / 10} sp`;
  return `${valueCp} cp`;
}
