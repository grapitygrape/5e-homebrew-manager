// Generated copy of 5etools-rebuild src/item/template.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/template.ts — upstream's item templates, for the resolver and
 * the renderer alike: `{{item.range}}`, `{{getFullImmRes item.resist}}` and
 * a caller's own keys (Renderer.utils.applyTemplate), and the entry walk
 * they run over (MiscUtil.getWalker with the generic key blocklist).
 *
 * The resolver fills `{#itemEntry}` templates with it; the renderer fills
 * property templates ("{{prop_name}} ({{item.dmg2}})") and type, property
 * and mastery `entriesTemplate`s.
 */
import { auditRecord, type Audit } from '../core/audit.ts';
import {
  fullImmRes as coreFullImmRes,
  type ImmResValue,
} from '../core/immres.ts';

/** Keys upstream's entry walkers skip
 * (MiscUtil.GENERIC_WALKER_ENTRIES_KEY_BLOCKLIST). */
export const WALK_SKIP: ReadonlySet<string> = new Set([
  'caption',
  'type',
  'colLabels',
  'colLabelRows',
  'name',
  'colStyles',
  'style',
  'shortName',
  'subclassShortName',
  'id',
  'path',
  'source',
]);

/** Every string in `v` mapped, outside the keys in `skip`; arrays and
 * objects are rebuilt, so `v` is never changed. */
export function walkEntryStrings(
  v: unknown,
  fn: (s: string) => string,
  skip: ReadonlySet<string> = WALK_SKIP,
): unknown {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) return v.map((x) => walkEntryStrings(x, fn, skip));
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [
        k,
        skip.has(k) ? x : walkEntryStrings(x, fn, skip),
      ]),
    );
  return v;
}

/** Upstream's Parser.getFullImmRes, as text: "acid, cold, and fire"
 * (src/core/immres.ts; damage types carry no tags). */
export const fullImmRes = (values: unknown[], isTitleCase: boolean): string =>
  coreFullImmRes(values as ImmResValue[], { isTitleCase });

export interface TemplateOptions {
  /** "one" (upstream's default) title-cases `{{getFullImmRes …}}`. */
  style?: 'one' | 'classic';
  /** The caller's own keys (upstream's mapCustom / mapCustomFns). */
  custom?: Record<string, () => string>;
  /** Each key as it's read (upstream's fnPreApply). */
  onKey?: (key: string) => void;
  /** Notes a template left as written and a value the item lacks. */
  audit?: Audit;
  /** For the audit: what the template belongs to ("property AF|DMG"). */
  where?: string;
}

/** Upstream's Renderer.utils.applyTemplate: each `{{…}}` in `str` filled
 * from `item`. A template upstream can't read (it throws: an unknown
 * function, three or more words) is left as written. */
export function applyTemplate(
  item: Record<string, unknown>,
  str: string,
  { style, custom = {}, onKey, audit, where = '' }: TemplateOptions = {},
): string {
  const note = (
    kind: 'template-unhandled' | 'template-value-missing',
    detail: string,
  ) => audit?.note({ kind, record: auditRecord(item), where, detail });
  const value = (arg: string) => {
    const [root, ...path] = arg.split('.');
    if (root !== 'item') return `{@i unknown template root: "${root}"}`;
    if (!path.length) return '{@i missing key path}';
    const v = path.reduce<unknown>(
      (o, k) => (o as Record<string, unknown> | undefined)?.[k],
      item,
    );
    if (v === undefined) note('template-value-missing', `{{${arg}}}`);
    return v;
  };
  return str.replace(/{{([^}]+)}}/g, (whole, inner: string) => {
    onKey?.(inner);
    if (Object.hasOwn(custom, inner)) return custom[inner]();
    const args = inner
      .split(' ')
      .map((a) => a.trim())
      .filter(Boolean);
    if (args.length === 1) return String(value(args[0]));
    if (args.length === 2 && args[0] === 'getFullImmRes')
      return fullImmRes(value(args[1]) as unknown[], style !== 'classic');
    note('template-unhandled', whole);
    return whole;
  });
}
