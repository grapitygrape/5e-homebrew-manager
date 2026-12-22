import { lineDiff } from '#lib/engine/intake/apply-file.ts';

/** A value as the text shown and edited in the review; '' for one that isn't there. */
export const valueText = (value: unknown): string =>
  value === undefined ? '' : JSON.stringify(value, null, 2);

/** The lines that differ between two copies of an entry. */
export function changeLines(from: unknown, to: unknown): string[] {
  const [a, b] = [valueText(from), valueText(to)];
  if (!a) return b.split('\n').map((line) => `+ ${line}`);
  if (!b) return a.split('\n').map((line) => `- ${line}`);
  return lineDiff(a, b);
}
