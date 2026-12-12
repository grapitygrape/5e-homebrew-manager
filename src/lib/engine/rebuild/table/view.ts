// Generated copy of 5etools-rebuild src/table/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/table/view.ts — a table or table group as plain display data.
 *
 * Every output builds from a TableView. Upstream's page
 * (js/render-tables.js, RenderTables.getRenderedTable) shows the name, the
 * record rendered as a table entry, a note saying where it can be found (a
 * book chapter) or what it's from (a class, subclass, item, rule…), and
 * the source. scripts/table-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { sourceFull } from '../core/sources.ts';
import { LINK_TAGS } from '../core/tag-registry.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedTable, TableProp } from './resolve.ts';

export type TableStyle = 'classic' | 'one';

/** A table or group record: the loose shape both upstream's loaded records
 * and our ResolvedTable fit. */
export interface TableData {
  name: string;
  source: string;
  page?: number;
  __prop: TableProp;
  type?: string;
  chapter?: {
    name: string;
    index: number;
    ordinal?: { type: string; identifier?: string | number };
  };
  parentEntity?: { prop: string; uid: string };
  [k: string]: unknown;
}

export interface TableView {
  name: string;
  source: string;
  page?: number;
  style: TableStyle;
  prop: TableProp;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** The record as the table (or table group) entry the page renders. */
  entry: Entry;
  /** "{@note This table can be found in …}" or "{@note This table is from
   * …}"; "" when neither. */
  from: string;
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** Parser.bookOrdinalToAbv with `isPreNoSuff`: " Ch. 7", " App. B". */
function ordinalText(o?: {
  type: string;
  identifier?: string | number;
}): string {
  if (!o) return '';
  const pt: Record<string, string> = {
    part: 'Part',
    chapter: 'Ch.',
    episode: 'Ep.',
    appendix: 'App.',
    section: 'Sec.',
    level: 'Level',
  };
  const id = o.identifier != null ? ` ${o.identifier}` : '';
  return ` ${pt[o.type] ?? o.type}${id}`;
}

/** Parser.PROP_TO_DISPLAY_NAME, lower-cased, else the prop split into
 * words (Parser.getPropDisplayName). */
const DISPLAY_NAMES: Record<string, string> = {
  monster: 'creature',
  variantrule: 'rule',
  optionalfeature: 'option/feature',
  magicvariant: 'magic item variant',
  baseitem: 'item (base)',
  item: 'item',
  adventure: 'adventure',
  book: 'book',
  charoption: 'other character creation option',
};
const displayName = (prop: string) =>
  DISPLAY_NAMES[prop] ??
  prop
    .split(/([A-Z][a-z]+)/g)
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

/** The tag that links to records of `prop` (Parser.getPropTag). */
const tagOf = (prop: string) =>
  Object.entries(LINK_TAGS).find(([, d]) => d.props[0] === prop)?.[0] ?? prop;

/** RenderTables._getPartTableFrom. */
export function tableFromNote(t: TableData): string {
  const what = t.__prop === 'table' ? 'This table' : 'These tables';
  if (t.chapter) {
    const c = t.chapter;
    return `{@note ${what} can be found in ${sourceFull(t.source)}${ordinalText(c.ordinal)}, {@book ${c.name}|${t.source}|${c.index}|${c.name}}.}`;
  }
  const pe = t.parentEntity;
  if (!pe?.prop || !pe.uid) return '';
  const is = t.__prop === 'table' ? 'This table is' : 'These tables are';
  const parts = pe.uid.split('|').map((s) => s.trim());
  if (pe.prop === 'class')
    return `{@note ${is} from the {@class ${parts[0]}|${parts[1] || 'PHB'}} class.}`;
  if (pe.prop === 'subclass') {
    // DataUtil.class.unpackUidSubclass: shortName|className|classSource|source.
    const [shortName, className, classSource = 'PHB', source = 'PHB'] = parts;
    return `{@note ${is} from the {@class ${className}|${classSource || 'PHB'}|${shortName}|${shortName}|${source || 'PHB'}} ${className} subclass.}`;
  }
  const tag = tagOf(pe.prop);
  const source = parts[1] || LINK_TAGS[tag]?.defaultSource || '';
  return `{@note ${is} from the {@${tag} ${parts[0]}|${source}} ${displayName(pe.prop)}.}`;
}

/** `ent`: one record from `resolveTables` / `resolveBrewTables` (or
 * upstream's loaded record). */
export function toTableView(
  ent: ResolvedTable | TableData,
  { style }: { style: TableStyle },
): TableView {
  const t = ent as TableData;
  const base =
    t._versionBase_isVersion &&
    typeof t._versionBase_name === 'string' &&
    typeof t._versionBase_source === 'string'
      ? { name: t._versionBase_name, source: t._versionBase_source }
      : undefined;
  return {
    name: t.name,
    source: t.source,
    page: t.page,
    style,
    prop: t.__prop,
    ...(base ? { versionOf: base } : {}),
    // RenderTables.getRenderedTable: `it.type ||= "table"`.
    entry: { ...t, type: t.type || 'table' } as Entry,
    from: tableFromNote(t),
    sourceNotes: sourceNotes(t as FooterProps, { tag: 'table' }),
  };
}
