// Generated copy, edits will be replaced.
/**
 * src/item/entries.ts — the text an item page shows below the header: the
 * item's own entries plus what upstream's Renderer.item.enhanceItem merges
 * in (its type's and properties' rules, armor's Stealth and Strength
 * sentences, spellcasting focus text, mastery sections, tool notes, an item
 * group's list of variations, a generic variant's base items), with the
 * item's name in italics as Renderer.item.getRenderedEntries does.
 *
 * Merged-in parts are `wrapper` entries, as upstream's, each tagged in its
 * `data` with what it came from ("type", "property", "mastery",
 * "magicvariant"). The input is never changed.
 */
import { auditRecord, type Audit } from '../core/audit.ts';
import type { AltSource } from '../core/footer.ts';
import { toPlural } from '../core/case.ts';
import { seeAlsoNote } from '../core/see-also.ts';
import type { Entry } from '../core/types.ts';
import type {
  ItemData,
  ItemLookups,
  ItemPropertyDef,
  ItemStyle,
} from './format.ts';
import { applyTemplate, walkEntryStrings, WALK_SKIP } from './template.ts';
import {
  itemIsExcluded,
  type ExcludableItem,
  type Excluded,
} from './exclude.ts';

export interface ItemText {
  entries: Entry[];
  additionalEntries: Entry[];
  /** additionalSources, with the XGE pages upstream adds to every
   * instrument and gaming set. */
  additionalSources?: AltSource[];
}

const TAG = 'item__mergedEntryTag';
const wrap = (wrapped: Entry, tag: string): Entry => ({
  type: 'wrapper',
  wrapped,
  data: { [TAG]: tag },
});

/** A type's, property's or mastery's text, its template filled from the
 * item (Renderer.item._enhanceItem_getItemPropertyTypeEntries). */
const defEntries = (
  item: ItemData,
  def: Pick<ItemPropertyDef, 'entries' | 'entriesTemplate'>,
  style: ItemStyle,
  audit?: Audit,
  where = '',
): Entry[] =>
  def.entriesTemplate
    ? (walkEntryStrings(structuredClone(def.entriesTemplate), (s) =>
        applyTemplate(item, s, { style, audit, where }),
      ) as Entry[])
    : structuredClone(def.entries ?? []);

const FOCUS: Record<string, Record<'group' | 'item', [string, string]>> = {
  arcane: {
    group: [
      'An arcane focus is a special item—an orb, a crystal, a rod, a specially constructed staff, a wand-like length of wood, or some similar item—designed to channel the power of arcane spells. A {@class sorcerer}, {@class warlock}, or {@class wizard} can use such an item as a spellcasting focus.',
      'An Arcane Focus takes a specific form and is bejeweled or carved to channel arcane magic. A {@class Sorcerer|XPHB}, {@class Warlock|XPHB}, or {@class Wizard|XPHB} can use such an item as a {@variantrule Spellcasting Focus|XPHB}.',
    ],
    item: [
      'An arcane focus is a special item designed to channel the power of arcane spells. A {@class sorcerer}, {@class warlock}, or {@class wizard} can use such an item as a spellcasting focus.',
      'An Arcane Focus takes a specific form and is bejeweled or carved to channel arcane magic. A {@class Sorcerer|XPHB}, {@class Warlock|XPHB}, or {@class Wizard|XPHB} can use such an item as a {@variantrule Spellcasting Focus|XPHB}.',
    ],
  },
  druid: {
    group: [
      'A druidic focus might be a sprig of mistletoe or holly, a wand or scepter made of yew or another special wood, a staff drawn whole out of a living tree, or a totem object incorporating feathers, fur, bones, and teeth from sacred animals. A {@class druid} can use such an object as a spellcasting focus.',
      'A Druidic Focus takes a specific form and is carved, tied with ribbon, or painted to channel primal magic. A {@class Druid|XPHB} or {@class Ranger|XPHB} can use such an object as a {@variantrule Spellcasting Focus|XPHB}.',
    ],
    item: [
      'A {@class druid} can use this object as a spellcasting focus.',
      'A Druidic Focus takes a specific form and is carved, tied with ribbon, or painted to channel primal magic. A {@class Druid|XPHB} or {@class Ranger|XPHB} can use such an object as a {@variantrule Spellcasting Focus|XPHB}.',
    ],
  },
  holy: {
    group: [
      'A holy symbol is a representation of a god or pantheon. It might be an amulet depicting a symbol representing a deity, the same symbol carefully engraved or inlaid as an emblem on a shield, or a tiny box holding a fragment of a sacred relic. A cleric or paladin can use a holy symbol as a spellcasting focus. To use the symbol in this way, the caster must hold it in hand, wear it visibly, or bear it on a shield.',
      'A Holy Symbol takes a specific form and is bejeweled or painted to channel divine magic. A {@class Cleric|XPHB} or {@class Paladin|XPHB} can use a Holy Symbol as a {@variantrule Spellcasting Focus|XPHB}.',
    ],
    item: [
      'A holy symbol is a representation of a god or pantheon. A {@class cleric} or {@class paladin} can use a holy symbol as a spellcasting focus. To use the symbol in this way, the caster must hold it in hand, wear it visibly, or bear it on a shield.',
      'A Holy Symbol takes a specific form and is bejeweled or painted to channel divine magic. A {@class Cleric|XPHB} or {@class Paladin|XPHB} can use a Holy Symbol as a {@variantrule Spellcasting Focus|XPHB}.',
    ],
  },
};

const TOOLS = new Set(['T', 'AT', 'INS', 'GS']);
const XGE_PAGES: Record<string, number> = { INS: 83, GS: 81 };

/** Everything Renderer.item.enhanceItem adds to an item's text. `audit`
 * notes an unknown property or mastery, a type or property whose `_copy`
 * wasn't resolved, and templates left as written (src/core/audit.ts). */
export function itemText(
  item: ItemData,
  {
    style,
    lookups,
    audit,
    excluded,
  }: {
    style: ItemStyle;
    lookups: ItemLookups;
    audit?: Audit;
    /** The host's blocklist: a generic variant's base items leave out the
     * pairs it hides (exclude.ts). */
    excluded?: Excluded;
  },
): ItemText {
  const note = (
    kind:
      | 'item-property-unknown'
      | 'item-mastery-unknown'
      | 'item-type-copy-unresolved',
    where: string,
    detail: string,
  ) => audit?.note({ kind, record: auditRecord(item), where, detail });
  // Already through upstream's enhanceItem (a record taken from the site's
  // own lists, not its data file): the text is built, so take it as it is.
  // enhanceItem returns early on such an item too.
  if (item._isEnhanced)
    return {
      entries: italicizeNames(item, item._fullEntries ?? item.entries ?? []),
      additionalEntries: italicizeNames(
        item,
        item._fullAdditionalEntries ?? item.additionalEntries ?? [],
      ),
      ...(item.additionalSources
        ? { additionalSources: item.additionalSources }
        : {}),
    };
  const copied = (def: ItemPropertyDef | undefined, where: string) => {
    const meta = def?._copy as { abbreviation?: string; source?: string };
    if (meta)
      note(
        'item-type-copy-unresolved',
        where,
        `_copy ${meta.abbreviation}|${meta.source ?? 'PHB'}`,
      );
  };
  const abv = item.type?.split('|')[0].trim();
  const classic = style === 'classic';
  let full = item._fullEntries ? structuredClone(item._fullEntries) : null;
  const add = (e: Entry) =>
    (full ??= structuredClone(item.entries ?? [])).push(e);
  let extra: Entry[] | null = null;
  const addExtra = (e: Entry) =>
    (extra ??= structuredClone(item.additionalEntries ?? [])).push(e);

  const typeDef = item.type ? lookups.type(item.type) : undefined;
  if (audit)
    for (const uid of [item.type, item.typeAlt])
      if (uid) copied(lookups.type(uid), `type ${uid}`);
  if (typeDef?.entries || typeDef?.entriesTemplate)
    for (const e of defEntries(
      item,
      typeDef,
      style,
      audit,
      `type ${item.type}`,
    ))
      add(wrap(e, 'type'));

  for (const p of item.property ?? []) {
    const uid = typeof p === 'string' ? p : p.uid;
    const def = lookups.property(uid);
    if (!def) note('item-property-unknown', 'property', uid);
    copied(def, `property ${uid}`);
    if (def?.entries || def?.entriesTemplate)
      for (const e of defEntries(item, def, style, audit, `property ${uid}`))
        add(wrap(e, 'property'));
  }

  if (abv === 'LA' || abv === 'MA' || abv === 'HA') {
    if (item.stealth)
      add(
        wrap(
          classic
            ? 'The wearer has disadvantage on Dexterity ({@skill Stealth}) checks.'
            : 'The wearer has {@variantrule Disadvantage|XPHB} on Dexterity ({@skill Stealth|XPHB}) checks.',
          'type',
        ),
      );
    if (abv === 'HA' && item.strength)
      add(
        wrap(
          `If the wearer has a Strength score lower than ${item.strength}, their speed is reduced by 10 feet.`,
          'type',
        ),
      );
  }

  if (abv === 'SCF' && item.scfType) {
    const group = item._isItemGroup ? 'group' : 'item';
    // Upstream gives one setting book's arcane focus groups no text.
    const skip =
      group === 'group' && item.scfType === 'arcane' && item.source === 'ERLW';
    const text = FOCUS[item.scfType]?.[group][classic ? 0 : 1];
    if (text && !skip) add(wrap(text, 'type.SCF'));
  }

  for (const m of item.mastery ?? []) {
    const uid = typeof m === 'string' ? m : m.uid;
    const def = lookups.mastery(uid);
    if (!def) note('item-mastery-unknown', 'mastery', uid);
    if (!def?.entries && !def?.entriesTemplate) continue;
    add(
      wrap(
        {
          type: 'entries',
          name: `Mastery: ${def.name}`,
          source: def.source,
          page: def.page,
          entries: defEntries(item, def, style, audit, `mastery ${uid}`),
        },
        'mastery',
      ),
    );
  }

  if (item.type && TOOLS.has(item.type)) {
    addExtra(wrap({ type: 'hr' }, 'type'));
    addExtra(
      wrap(
        '{@note See the {@variantrule Tool Proficiencies|XGE} entry for more information.}',
        'type',
      ),
    );
  }

  let additionalSources = item.additionalSources;
  const xge = item.type ? XGE_PAGES[item.type] : undefined;
  if (xge) {
    additionalSources = [...(additionalSources ?? [])];
    if (!additionalSources.some((s) => s.source === 'XGE' && s.page === xge))
      additionalSources.push({ source: 'XGE', page: xge });
  }

  const fromType = lookups.typeAdditionalEntries(item.type);
  if (fromType)
    addExtra(
      wrap({ type: 'entries', entries: structuredClone(fromType) }, 'type'),
    );

  if (item._isItemGroup && item.items?.length && !item.itemsHidden) {
    add(
      wrap(
        'Multiple variations of this item exist, as listed below:',
        'magicvariant',
      ),
    );
    add(
      wrap(
        {
          type: 'list',
          items: item.items.map((it) =>
            typeof it === 'string'
              ? `{@item ${it}}`
              : `{@item ${it.name}|${it.source}}`,
          ),
        },
        'magicvariant',
      ),
    );
  }

  // Ours, not upstream's: the customized site leaves blocklisted pairs out
  // too, so the list never names an item the site hides.
  const shown = excluded
    ? item.variants?.filter(
        ({ specificVariant }) =>
          !itemIsExcluded(specificVariant as ExcludableItem, excluded),
      )
    : item.variants;
  if (shown?.length) {
    // SortUtil.ascSortLower: a missing name or source sorts first.
    const lower = (a?: string, b?: string) => {
      const [x, y] = [a, b].map((s) => (s ? s.toLowerCase() : ''));
      return x === y ? 0 : x < y ? -1 : 1;
    };
    const variants = [...shown].sort(
      (a, b) =>
        lower(a.base.name, b.base.name) || lower(a.base.source, b.base.source),
    );
    add(
      wrap(
        {
          type: 'entries',
          name: 'Base items',
          entries: [
            'This item variant can be applied to the following base items:',
            {
              type: 'list',
              items: variants.map(
                ({ base, specificVariant: sv }) =>
                  `{@item ${base.name}|${base.source}} ({@item ${sv.name}|${sv.source}})`,
              ),
            },
          ],
        },
        'magicvariant',
      ),
    );
  }

  const entries: Entry[] = full ?? item.entries ?? [];
  const additionalEntries: Entry[] = extra ?? item.additionalEntries ?? [];
  return {
    entries: italicizeNames(item, entries),
    additionalEntries: italicizeNames(item, additionalEntries),
    ...(additionalSources ? { additionalSources } : {}),
  };
}

// --- The item's name in italics -----------------------------------------------

const RENDER_SKIP = new Set([...WALK_SKIP, 'data']);

/** A magic item's name, and a specific variant's generic name, in italics
 * wherever the text says it, as upstream's getRenderedEntries does. */
function italicizeNames(item: ItemData, entries: Entry[]): Entry[] {
  const mundane =
    item.rarity === 'none' ||
    item.rarity === 'unknown' ||
    item._category === 'Basic';
  if (mundane || !entries.length) return entries;
  let out = walkEntryStrings(
    entries,
    (s) => italicizeName(s, item.name, !!item.sentient),
    RENDER_SKIP,
  );
  if (item._variantName != null)
    out = walkEntryStrings(
      out,
      (s) => italicizeName(s, item._variantName!, !!item.sentient),
      RENDER_SKIP,
    );
  return out as Entry[];
}

/** Renderer.item._getRenderedEntries_handlerConvertNamesToItalics, as
 * written: matches end at a word break outside tags, counted in characters
 * of the text so far (where an earlier match counts as one). Only a sentient
 * item's name must match case. */
export function italicizeName(
  str: string,
  name: string,
  sentient: boolean,
): string {
  const cased = (s: string) => (sentient ? s : s.toLowerCase());
  const target = cased(name);
  const targets = [target, toPlural(target), target.replace(/ \(.*$/, '')];
  const lengths = [name.length, ...targets.slice(1).map((t) => t.length)];
  const stack: string[] = [];
  let depth = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === '{' && str[i + 1] === '@') depth++;
    else if (c === '}' && depth) depth--;
    stack.push(c);
    if (depth) continue;
    if (!(str[i + 1] == null || /\W/.test(str[i + 1]))) continue;
    for (let t = 0; t < targets.length; t++) {
      const tail = stack.slice(-lengths[t]).join('');
      if (cased(tail) !== targets[t]) continue;
      stack.splice(stack.length - lengths[t], lengths[t], `{@i ${tail}}`);
      break;
    }
  }
  return stack.join('');
}

// --- After the text ---------------------------------------------------------

/** "{@note See also: {@deck Deck of Many Things|dmg}.}", one line each for
 * the deck and vehicle links some items carry. */
export const seeAlso = (item: ItemData): string[] =>
  [
    seeAlsoNote(item.seeAlsoDeck, 'deck'),
    seeAlsoNote(item.seeAlsoVehicle, 'vehicle'),
  ].filter(Boolean);

/** The loot tables an item is found on, sorted as upstream sorts them. */
export const lootTables = (item: ItemData): string[] =>
  [...(item.lootTables ?? [])].sort((a, b) => {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    return x === y ? 0 : y < x ? 1 : -1;
  });
