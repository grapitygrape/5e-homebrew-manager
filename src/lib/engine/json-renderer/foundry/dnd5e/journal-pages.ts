// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/journal-pages.ts — what a journal page of a deity, a
 * language, a cult, an action or an item group says.
 *
 * INTENT
 *   dnd5e has no document for any of these, so each is a page to read and to
 *   link to. The facts the site shows beside the text (a deity's alignment and
 *   domains, a language's speakers, an action's time) lead the page.
 *
 * REUSE NOTES
 *   - Pure. The facts come from each type's own view, so a page says what the
 *     record's card does. An item group's page lists its items, which are
 *     documents of their own (`{@item}` links).
 */
import { toActionView, type ActionData } from '../../action/view.ts';
import type { Entry } from '../../core/types.ts';
import { toCultBoonView, type CultBoonData } from '../../cultboon/view.ts';
import {
  toDeityView,
  type DeityBody,
  type DeityData,
} from '../../deity/view.ts';
import { itemLookups, type ItemLookupData } from '../../item/format.ts';
import { toItemView } from '../../item/view.ts';
import { toLanguageView, type LanguageData } from '../../language/view.ts';
import type { Entity } from '../entity.ts';
import type { RuleKind } from './journal-links.ts';

export interface PageContext {
  style: 'classic' | 'one';
  /** The files that may define an item group's type: the site's, the file. */
  itemFiles: unknown[];
}

const line = (s: string): Entry[] => (s ? [`{@i ${s}}`] : []);
const facts = (items: Entry[]): Entry[] =>
  items.length
    ? [{ type: 'list', style: 'list-hang-notitle', items } as Entry]
    : [];
const deityBody = (d: DeityBody): Entry[] => [
  ...facts(d.attributes),
  ...d.entries,
];

/** A record's page, as entries. */
export function pageEntries(
  kind: RuleKind,
  rec: Entity,
  { style, itemFiles }: PageContext,
): Entry[] {
  switch (kind) {
    case 'action': {
      const v = toActionView(rec as unknown as ActionData, { style });
      return [
        ...line(v.time),
        ...v.entries,
        ...(v.fromVariant ? [v.fromVariant] : []),
        ...(v.seeAlso ? [v.seeAlso] : []),
      ];
    }
    case 'cult': {
      const v = toCultBoonView(
        { ...rec, __prop: 'cult' } as unknown as CultBoonData,
        { style },
      );
      return [
        ...line(rec.type ? `${String(rec.type)} Cult` : ''),
        ...v.parts.flatMap((p) => p.entries),
      ];
    }
    case 'deity': {
      const v = toDeityView(rec as unknown as DeityData, { style });
      return [
        ...line(v.title),
        ...deityBody(v),
        ...v.previousVersions.flatMap((p) => [
          `{@note ${p.note}}`,
          ...deityBody(p),
        ]),
      ];
    }
    case 'language': {
      const v = toLanguageView(rec as unknown as LanguageData, { style });
      return [
        ...line(v.type),
        ...facts(
          v.attributes.map((a) => `{@b ${a.label}:} ${a.value}`) as Entry[],
        ),
        ...v.entries,
      ];
    }
    case 'itemGroup': {
      const lookups = itemLookups(...(itemFiles as ItemLookupData[]));
      // A type nothing given defines would print as its code.
      const { type, ...rest } = rec;
      const known = typeof type === 'string' && !!lookups.type(type);
      const v = toItemView({ ...rest, ...(known && { type }) } as never, {
        style,
        lookups,
      });
      // Its damage, price and properties are its items' own to say.
      return [...line(v.typeRarity), ...v.entries, ...v.additionalEntries];
    }
    default:
      return (rec.entries ?? []) as Entry[];
  }
}

/** The kinds dnd5e's "rule" page is for, which its tooltips find. */
export const isRule = (kind: RuleKind): boolean =>
  !['cult', 'deity', 'language', 'itemGroup'].includes(kind);
