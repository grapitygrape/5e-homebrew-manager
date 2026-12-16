// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/rules.ts — which rules, 2014 or 2024, a record's
 * documents are written for.
 *
 * INTENT
 *   The caller says which rules a file is for (`ctx.rules`, from its
 *   `_meta.edition` through `brewRules`), but one file can hold both: a
 *   2024 book that keeps a few older species, a collection of either. A
 *   record's own marks decide for its documents, the file's rules are the
 *   fallback (2026-12-15). The rules change more than
 *   `system.source.rules`: where a species keeps its proficiencies, whether
 *   a background gives languages, how a feat's category reads.
 *
 * WHAT DECIDES (first that says)
 *   1. `edition`: "one" is 2024, "classic" 2014 (classes, subclasses,
 *      species, backgrounds, base items and magic variants carry it).
 *   2. `basicRules2024` or `srd52`: 2024.
 *   3. `reprintedAs` naming a record of a 2024 source, or marked
 *      `edition: "one"`: the record is the older version, 2014.
 *   4. A source the site dates (an official book): before the 2024 core
 *      rules is 2014, from them on 2024, as the site's `isClassicSource`
 *      draws the line. Homebrew sources aren't dated, so they fall through.
 *   5. The file's rules.
 *
 * REUSE NOTES
 *   - Pure. Source dates come from the host (`setSourceFacts`); without
 *     them step 4 says nothing.
 */
import { isClassicSource, isSiteSource } from '../../core/sources.ts';
import type { FoundryExportContext } from './types.ts';

export type Rules = FoundryExportContext['rules'];

/** A `reprintedAs` uid's source ("elf|xphb" → "xphb"). */
const uidSource = (uid: unknown): string =>
  String(uid ?? '').split('|')[1] ?? '';

/** The rules a record's documents are for, `fallback` when it doesn't say. */
export function recordRules(
  rec: Record<string, unknown>,
  fallback: Rules,
): Rules {
  if (rec.edition === 'one') return '2024';
  if (rec.edition === 'classic') return '2014';
  if (rec.basicRules2024 === true || rec.srd52 === true) return '2024';
  const reprints = Array.isArray(rec.reprintedAs) ? rec.reprintedAs : [];
  for (const r of reprints) {
    const o = (r && typeof r === 'object' ? r : { uid: r }) as {
      uid?: unknown;
      edition?: unknown;
    };
    const src = uidSource(o.uid);
    if (o.edition === 'one' || (isSiteSource(src) && !isClassicSource(src)))
      return '2014';
  }
  const source = typeof rec.source === 'string' ? rec.source : '';
  if (isSiteSource(source)) return isClassicSource(source) ? '2014' : '2024';
  return fallback;
}

/** `ctx` with the rules a record's documents are for (the same object
 * when they're the file's). */
export function recordContext(
  ctx: FoundryExportContext,
  rec: Record<string, unknown>,
): FoundryExportContext {
  const rules = recordRules(rec, ctx.rules);
  return rules === ctx.rules ? ctx : { ...ctx, rules };
}
