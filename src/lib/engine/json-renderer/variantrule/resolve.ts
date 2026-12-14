// Generated copy, edits will be replaced.
/**
 * src/variantrule/resolve.ts — raw variant rules into the records the page
 * and `{@variantrule}` hovers work from: `_copy` applied, `__prop` set
 * (data/variantrules.json, one file; src/core/page-records.ts).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export type ResolvedVariantRule = PageRecord;

/** data/variantrules.json, or any file with a `variantrule` array. */
export interface VariantRuleFile {
  variantrule?: Rec[];
  _meta?: Rec;
}

export interface VariantRuleResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewVariantRuleOptions extends VariantRuleResolveOptions {
  /** The site's file, for `_copy` bases. */
  site?: VariantRuleFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: VariantRuleFile[];
}

/** The site's variant rules, in file order. */
export const resolveVariantRules = (
  data: VariantRuleFile,
  opts: VariantRuleResolveOptions = {},
): ResolvedVariantRule[] =>
  resolvePageRecords(data.variantrule ?? [], 'variantrule', {
    onMissing: 'throw',
    audit: opts.audit,
  });

/** One homebrew file's variant rules. */
export const resolveBrewVariantRules = (
  brew: VariantRuleFile,
  opts: BrewVariantRuleOptions = {},
): ResolvedVariantRule[] =>
  resolvePageRecords(brew.variantrule ?? [], 'variantrule', {
    fallback: filesFinder('variantrule', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
