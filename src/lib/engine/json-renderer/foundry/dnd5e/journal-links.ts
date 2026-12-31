// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/journal-links.ts — links between the documents an
 * export writes, in journal pages and roll tables.
 *
 * INTENT
 *   A book's text links to its own chapters and headings (`{@book}`,
 *   `{@adventure}`, `{@area}`), to the file's tables, rules and decks,
 *   and to spells and gear. In Foundry those are `@UUID[…]{text}` links.
 *   This finds each tag's target and swaps it in around the renderer:
 *   the tag becomes a placeholder before the text is printed, and the
 *   link replaces the placeholder after, so the renderer stays the one
 *   place that prints text.
 *
 * WHAT LINKS WHERE
 *   - `{@book}`, `{@adventure}`, `{@area}` to the file's own books: the
 *     page, and the heading's anchor when the target is a heading; a
 *     chapter or section with no pages, its entry (journal-layout.ts).
 *   - `{@table}` (a roll table, or a page of the Tables journal),
 *     `{@deck}`, `{@variantrule}`, `{@condition}`,
 *     `{@disease}`, `{@status}` to the file's own records, in the export's
 *     compendia (`ctx.packs`, else `world.unlinked`, noted). Conditions
 *     the file doesn't define stay dnd5e's `&Reference`.
 *   - `{@action}`, `{@cult}`, `{@deity}` and `{@language}` to the file's own,
 *     a page beside the rules; `{@item}` naming an item group, to the group's.
 *   - `{@card}` to its page in the Cards compendium (`ctx.packs.card`),
 *     when a deck the export writes holds it: the file's, or one a card
 *     tag brings from a dependency or the site (`decksToWrite`); the deck
 *     its set names, else the first that holds it (deck.ts).
 *   - `{@spell}`, `{@item}`, `{@creature}`, `{@feat}`, `{@background}`,
 *     `{@race}`, `{@optfeature}`, `{@class}` and `{@subclass}` to the
 *     file's own record, in the export's compendium for its type
 *     (`ctx.packs.spell`, `.monster`…, else `world.unlinked`, noted), by
 *     the id that type's writer gives it (`ownRecordLink`).
 *   - Otherwise to the world's compendia (`world.compendium`), when they
 *     have it: spells, gear, species, backgrounds and classes by name and
 *     item type; a creature only when the world reports its Actor
 *     compendia too (type "npc", reported by bridge 1.16 and later); with
 *     an older bridge a creature the file lacks stays text. Feats and optional features
 *     share dnd5e's "feat" type with class features and monster features,
 *     so they link only to the file's own. Anything else stays text.
 *   - A record only in a dependency isn't in this export's compendia: it
 *     links through the world's compendia, where its own export put it.
 *
 * OTHER DOCUMENTS
 *   Spells, items, creatures, classes and the rest print their text with
 *   the plain renderer. `linkDescriptions` then swaps in the same links
 *   there: each string of a document's record that holds a tag is printed
 *   both ways, and the plain print in the document's descriptions becomes
 *   the linked one.
 *
 * REUSE NOTES
 *   - Pure. Ids come from here (`tableId`, `rulePageId`, …), so a writer
 *     and a link to its documents agree.
 */
import { renderEntry, resolveFile } from '../../api/index.ts';
import { resolveBooks, type BookFile } from '../../adventurebook/resolve.ts';
import { LINK_TAGS, splitLinkTag } from '../../core/tag-registry.ts';
import { isRollTable, readRollTable } from '../read/table.ts';
import { untag } from '../read/text.ts';
import type { Entity } from '../entity.ts';
import { compendiumUuid, stableId, UNLINKED_PACK } from './ids.ts';
import { backgroundId } from './background.ts';
import { classId, subclassId } from './class.ts';
import { creatureId } from './creature.ts';
import { cardKey } from '../../deck/resolve.ts';
import {
  CARD_PACK_KEY,
  cardPageId,
  cardsAt,
  deckEntryId,
  decksToWrite,
} from './deck.ts';
import { featId } from './feat.ts';
import { itemExported, itemId } from './item.ts';
import { isGenericVariant, variantId } from './magic-variant.ts';
import { optionalFeatureId } from './optionalfeature.ts';
import { rewardId } from './reward.ts';
import { charoptionId } from './charoption.ts';
import { facilityId } from './facility.ts';
import { loreEntries, WRITES_LORE } from './lore.ts';
import { lineageId, raceId, speciesName } from './race.ts';
import { spellId } from './spell.ts';
import { trapId } from './trap.ts';
import { vehicleId, vehicleUpgradeId } from './vehicle.ts';
import type { ExportFiles } from './index.ts';
import {
  landingOf,
  planBook,
  type BookPlan,
  type Landing,
} from './journal-layout.ts';
import {
  findGear,
  findInCompendium,
  GEAR_TYPES,
  type LinkEntry,
  renamed,
  replacementNamed,
} from './links.ts';
import type { ExportedPack, FoundryExportContext } from './types.ts';

type Obj = Record<string, unknown>;

const lower = (s: unknown) => String(s ?? '').toLowerCase();

/** A roll table's id, from its source and name. */
export const tableId = (source: string, name: string): string =>
  stableId(`table:${lower(source)}:${lower(name)}`);

/** A deck's roll table id. */
export const deckId = (source: string, name: string): string =>
  stableId(`deck:${lower(source)}:${lower(name)}`);

/** The rule journals: one entry for each kind, a page for each record. The
 * kinds dnd5e has no document for (a deity, a language) are pages here too. */
export const RULE_KINDS = [
  'condition',
  'disease',
  'status',
  'variantrule',
  'action',
  'cult',
  'deity',
  'language',
  'itemGroup',
] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

/** The brew key the rules compendium is keyed by in `ctx.packs`. */
export const RULES_PACK_KEY = 'variantrule';

/** A kind of rule, or the tables that aren't rolled on, which have an entry
 * of their own beside them. */
export type RuleEntryKind = RuleKind | 'table';

export const rulesEntryId = (kind: RuleEntryKind): string =>
  stableId(`rules:${kind}`);

export const rulePageId = (
  kind: RuleEntryKind,
  source: string,
  name: string,
): string => stableId(`${kind}:${lower(source)}:${lower(name)}`);

/** What tells a record of its kind and source from the others: a deity's
 * pantheon too, as two can have a god of the same name. */
export const rulePageName = (kind: RuleKind, rec: Entity): string =>
  kind === 'deity' && rec.pantheon
    ? `${str(rec.name)}|${str(rec.pantheon)}`
    : str(rec.name);

/** A journal page's UUID; the entry's when the landing has no page. */
export const pageUuid = (pack: string | undefined, at: Landing): string => {
  const entry = compendiumUuid(pack, at.entryId, 'JournalEntry');
  if (!at.pageId) return entry;
  return `${entry}.JournalEntryPage.${at.pageId}${at.anchor ? `#${at.anchor}` : ''}`;
};

/** The file's books and adventures, planned once. */
const PLANS = new WeakMap<object, BookPlan[]>();
export function filePlans(brew: Obj): BookPlan[] {
  let plans = PLANS.get(brew);
  if (!plans) {
    plans = resolveBooks([brew as BookFile]).map(planBook);
    PLANS.set(brew, plans);
  }
  return plans;
}

/** A link into one of the export's own compendia: its brew key in
 * `ctx.packs`, the document's id and kind. */
export interface OwnTarget {
  key: string;
  id: string;
  documentName: 'Item' | 'Actor';
}

/** The file's records by prop, resolved as the writers get them, keyed by
 * lower-case name and source. A record still holding `_copy` isn't
 * written, so it isn't here. */
export type FileRecords = (prop: string) => Map<string, Entity>;
const RECORDS = new WeakMap<
  object,
  { files?: ExportFiles; get: FileRecords }
>();
export function fileRecords(brew: Obj, files?: ExportFiles): FileRecords {
  const held = RECORDS.get(brew);
  if (held && held.files === files) return held.get;
  let lib: ReturnType<typeof resolveFile> | undefined;
  const byProp = new Map<string, Map<string, Entity>>();
  const get: FileRecords = (prop) => {
    let map = byProp.get(prop);
    if (!map) {
      map = new Map();
      lib ??= resolveFile(brew, files);
      for (const rec of lib.records(prop) as Entity[]) {
        const k = `${lower(rec.name)}|${lower(rec.source)}`;
        if (!rec._copy && !map.has(k)) map.set(k, rec);
      }
      byProp.set(prop, map);
    }
    return map;
  };
  RECORDS.set(brew, { files, get });
  return get;
}

const str = (v: unknown) => String(v ?? '');

/**
 * The document that the file's own record a tag names is written as, by
 * the id its type's writer gives it, or null when the file writes none.
 * `name` and `source` as `splitLinkTag` reads them; `parts` the tag's
 * pipe-separated parts.
 */
export function ownRecordLink(
  records: FileRecords,
  tag: string,
  name: string,
  source: string,
  parts: string[],
): OwnTarget | null {
  const find = (prop: string, n = name, s = source) =>
    records(prop).get(`${lower(n)}|${lower(s)}`);
  const item = (key: string, id: string): OwnTarget => ({
    key,
    id,
    documentName: 'Item',
  });
  switch (tag) {
    case 'spell': {
      const r = find('spell');
      return r ? item('spell', spellId(str(r.source), str(r.name))) : null;
    }
    case 'item': {
      for (const prop of ['item', 'baseitem', 'magicvariant']) {
        const r = find(prop);
        if (!r) continue;
        if (!itemExported(r)) return null;
        const [s, n] = [str(r.source), str(r.name)];
        return item(
          'item',
          isGenericVariant(r) ? variantId(s, n) : itemId(s, n),
        );
      }
      return null;
    }
    case 'creature': {
      const r = find('monster');
      return r
        ? {
            key: 'monster',
            id: creatureId(str(r.source), str(r.name)),
            documentName: 'Actor',
          }
        : null;
    }
    case 'vehicle': {
      const r = find('vehicle');
      return r
        ? {
            key: 'vehicle',
            id: vehicleId(str(r.source), str(r.name)),
            documentName: 'Actor',
          }
        : null;
    }
    case 'trap':
    case 'hazard':
    case 'object': {
      const r = find(tag);
      return r
        ? {
            key: tag === 'object' ? 'object' : 'trap',
            id: trapId(str(r.source), str(r.name), tag),
            documentName: 'Actor',
          }
        : null;
    }
    case 'vehupgrade': {
      const r = find('vehicleUpgrade');
      return r
        ? item('vehicleUpgrade', vehicleUpgradeId(str(r.source), str(r.name)))
        : null;
    }
    case 'feat': {
      const r = find('feat');
      return r ? item('feat', featId(str(r.source), str(r.name))) : null;
    }
    case 'optfeature': {
      const r = find('optionalfeature');
      return r
        ? item('optionalfeature', optionalFeatureId(str(r.source), str(r.name)))
        : null;
    }
    case 'charoption': {
      const r = find('charoption');
      return r
        ? item('charoption', charoptionId(str(r.source), str(r.name)))
        : null;
    }
    case 'facility': {
      const r = find('facility');
      return r
        ? item('facility', facilityId(str(r.source), str(r.name)))
        : null;
    }
    case 'reward':
    case 'boon': {
      const r = find(tag);
      return r ? item(tag, rewardId(str(r.source), str(r.name), tag)) : null;
    }
    case 'background': {
      const r = find('background');
      return r
        ? item('background', backgroundId(str(r.source), str(r.name)))
        : null;
    }
    case 'race': {
      const r = find('race');
      // A race with subraces is the site's overview of them: not written.
      if (!r || r._isBaseRace === true) return null;
      // A version of a species the file writes is a lineage of it.
      if (typeof r._versionBase_name === 'string') {
        const base = find(
          'race',
          r._versionBase_name,
          str(r._versionBase_source ?? r.source),
        );
        if (base && base._isBaseRace !== true)
          return item('race', lineageId(str(base.source), str(r.name)));
      }
      return item(
        'race',
        raceId({ source: str(r.source), name: speciesName(r) }),
      );
    }
    case 'class':
    case 'subclass': {
      // {@class Name|Source|Display|Subclass|SubclassSource};
      // {@subclass ShortName|Class|ClassSource|Source|Display}.
      const [cName, cSource, scName, scSource] =
        tag === 'class'
          ? [name, source, parts[3], parts[4] || source]
          : [parts[1] ?? '', parts[2] || 'PHB', name, source];
      if (scName) {
        const sc = [...records('subclass').values()].find(
          (r) =>
            lower(r.shortName || r.name) === lower(scName) &&
            lower(r.source) === lower(scSource) &&
            lower(r.className) === lower(cName) &&
            lower(r.classSource) === lower(cSource),
        );
        if (sc)
          return item(
            'class',
            subclassId({
              classSource: str(sc.classSource),
              className: str(sc.className),
              source: str(sc.source),
              shortName: str(sc.shortName || sc.name),
            }),
          );
        if (tag === 'subclass') return null;
      }
      const r = find('class', cName, cSource);
      return r
        ? item('class', classId({ source: str(r.source), name: str(r.name) }))
        : null;
    }
    default:
      return null;
  }
}

/** The dnd5e document type each tag looks for in the world's compendia
 * when the file lacks the record (by name). A creature looks for an "npc"
 * actor, which the bridge doesn't report yet. Feats and optional features
 * share dnd5e's "feat" type with class and monster features, so they link
 * only to the file's own. Gear (`{@item}`) goes through `findGear`. */
const WORLD_TYPE: Record<string, string> = {
  spell: 'spell',
  creature: 'npc',
  background: 'background',
  race: 'race',
  subclass: 'subclass',
};

/** The types a tag's replacement can have (the GM's, `world.replacements`). */
const replacedTypes = (tag: string): string[] =>
  tag === 'item'
    ? GEAR_TYPES
    : tag === 'feat'
      ? ['feat']
      : WORLD_TYPE[tag]
        ? [WORLD_TYPE[tag]]
        : [];

export interface FileLinks {
  /** A tag's `@UUID` target and display text, or null for plain text. */
  resolve(tag: string, inner: string): { uuid: string; text: string } | null;
  /** Compendia a link pointed at `world.unlinked` for, by brew key. */
  unlinked: Set<string>;
}

/** Links for a file's own records, its books and the world's compendia.
 * `files` are the files its records resolve with (`exportForFoundry`'s). */
export function fileLinks(
  brew: Obj,
  ctx: FoundryExportContext,
  files?: ExportFiles,
): FileLinks {
  const unlinked = new Set<string>();
  const records = fileRecords(brew, files);
  const pack = (key: string) => {
    const p = ctx.packs?.[key];
    if (!p) unlinked.add(key);
    return p;
  };
  const has = (prop: string, name: string, source: string) =>
    ctx.hasRecord?.(prop, name, source) ?? false;
  const rulesPage = (kind: RuleEntryKind, source: string, name: string) =>
    pageUuid(pack(RULES_PACK_KEY), {
      entryId: rulesEntryId(kind),
      pageId: rulePageId(kind, source, name),
    });
  // Each card the decks the export writes hold, at its page.
  let cards: Map<string, Entity> | undefined;
  const cardAt = (name: string, set: string, source: string) => {
    cards ??= cardsAt(
      decksToWrite(brew, files)
        .map((d) => d.deck)
        .filter((d) => !d._copy),
    );
    const deck = cards.get(cardKey(name, set, source));
    if (!deck) return undefined;
    const entryId = deckEntryId(str(deck.source), str(deck.name));
    const card = (deck.cards as Entity[]).find(
      (c) => cardKey(c.name, c.set, c.source) === cardKey(name, set, source),
    )!;
    return { entryId, pageId: cardPageId(entryId, card) };
  };
  return {
    unlinked,
    resolve(tag, inner) {
      const parts = inner.split('|').map((p) => p.trim());
      if (tag === 'book' || tag === 'adventure') {
        const plan = filePlans(brew).find(
          (b) => b.prop === tag && lower(b.id) === lower(parts[1]),
        );
        if (!plan) return null;
        const chapter = parts[2] ? Number(parts[2]) : undefined;
        const at = landingOf(
          plan,
          Number.isInteger(chapter) ? chapter : undefined,
          parts[3],
          parts[4] ? Number(parts[4]) || 0 : 0,
        );
        return at
          ? { uuid: pageUuid(pack(tag), at), text: untag(parts[0]) }
          : null;
      }
      if (tag === 'area') {
        for (const plan of filePlans(brew)) {
          const at = plan.areas.get(parts[1] ?? '');
          if (!at) continue;
          const flags = parts[2] ?? '';
          const text = flags.includes('x')
            ? untag(parts[0])
            : `${flags.includes('u') ? 'A' : 'a'}rea ${untag(parts[0])}`;
          return { uuid: pageUuid(pack(plan.prop), at), text };
        }
        return null;
      }
      const def = LINK_TAGS[tag];
      if (!def) return null;
      const { name, source, display, effectiveDefault } = splitLinkTag(
        def,
        inner,
      );
      const src = source ?? effectiveDefault ?? '';
      const text = untag(display);
      const ownLink = (n: string, s: string) => {
        const own = ownRecordLink(records, tag, n, s, parts);
        return own && compendiumUuid(pack(own.key), own.id, own.documentName);
      };
      // A world's entry, by its own name when it stands in for the tag's.
      const world = (hit: LinkEntry | undefined) =>
        hit
          ? {
              uuid: hit.uuid,
              text: hit.replaces ? renamed(text, name, hit.name) : text,
            }
          : null;
      const rule = replacementNamed(ctx, name, src);
      if (rule?.entry && replacedTypes(tag).includes(rule.entry.type))
        return world({ ...rule.entry, replaces: name });
      const instead = rule && ownLink(rule.to.name, rule.to.source);
      if (instead)
        return { uuid: instead, text: renamed(text, name, rule.to.name) };
      const own = ownLink(name, src);
      if (own) return { uuid: own, text };
      switch (tag) {
        case 'table': {
          const t = records('table').get(`${lower(name)}|${lower(src)}`);
          if (!t) return null;
          // One that isn't rolled on is a page beside the rules.
          const uuid = isRollTable(readRollTable(t))
            ? compendiumUuid(pack('table'), tableId(src, name), 'RollTable')
            : rulesPage('table', src, name);
          return { uuid, text };
        }
        case 'deck':
          return has('deck', name, src)
            ? {
                uuid: compendiumUuid(
                  pack('deck'),
                  deckId(src, name),
                  'RollTable',
                ),
                text,
              }
            : null;
        case 'card': {
          const at = cardAt(name, parts[1] || 'none', src);
          return at ? { uuid: pageUuid(pack(CARD_PACK_KEY), at), text } : null;
        }
        case 'variantrule':
        case 'condition':
        case 'disease':
        case 'status':
        case 'action':
        case 'cult':
        case 'language':
          return has(tag, name, src)
            ? { uuid: rulesPage(tag, src, name), text }
            : null;
        case 'deity': {
          // {@deity Name|Pantheon|Source}; the site's own default pantheon.
          const pantheon = lower(parts[1] || 'Forgotten Realms');
          const named = (ctx.records?.('deity') ?? []).filter(
            (d) =>
              !d._copy &&
              lower(d.name) === lower(name) &&
              lower(d.source) === lower(src),
          );
          const r =
            named.find((d) => lower(d.pantheon) === pantheon) ??
            (named.length === 1 ? named[0] : undefined);
          return r
            ? { uuid: rulesPage(tag, src, rulePageName(tag, r)), text }
            : null;
        }
        case 'item':
          return has('itemGroup', name, src)
            ? { uuid: rulesPage('itemGroup', src, name), text }
            : world(findGear(ctx, name, src));
        case 'class': {
          // A class tag naming a subclass shows the subclass: link it, by
          // the name shown ("Fiend Patron"), else its short name; one the
          // world lacks goes to its class, as the site's link does.
          const hit =
            (parts[3] &&
              (findInCompendium(ctx, 'subclass', text) ??
                findInCompendium(ctx, 'subclass', parts[3]))) ||
            findInCompendium(ctx, 'class', name);
          return hit ? { uuid: hit.uuid, text } : null;
        }
        default: {
          const type = WORLD_TYPE[tag];
          return type ? world(findInCompendium(ctx, type, name, src)) : null;
        }
      }
    },
  };
}

// A tag, with at most one level of tags inside it.
const TAG = /\{@(\w+) ((?:[^{}]|\{[^{}]*\})*)\}/g;
// Placeholders: private-use characters the renderer prints as they are.
const TOKEN = /(\d+)/g;

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Entries printed as Foundry HTML, with every tag `links` resolves as an
 * `@UUID` link. */
export function linkedHtml(entries: unknown, links: FileLinks): string {
  const out: string[] = [];
  const swap = (s: string): string =>
    s.replace(TAG, (m, tag: string, inner: string) => {
      const hit = links.resolve(tag, inner);
      // A tag it doesn't link may hold one it does ({@b see {@book …}}).
      if (!hit) return inner.includes('{@') ? `{@${tag} ${swap(inner)}}` : m;
      out.push(`@UUID[${hit.uuid}]{${escape(hit.text)}}`);
      return `${out.length - 1}`;
    });
  const walk = (n: unknown): unknown =>
    typeof n === 'string'
      ? swap(n)
      : Array.isArray(n)
        ? n.map(walk)
        : n && typeof n === 'object'
          ? Object.fromEntries(
              Object.entries(n).map(([k, v]) => [
                k,
                k === 'type' || k === 'id' || k === 'source' ? v : walk(v),
              ]),
            )
          : n;
  const html = renderEntry(walk(entries), 'foundry');
  return html.replace(TOKEN, (_m, i: string) => out[Number(i)] ?? '');
}

/** Notes for links that point at `world.unlinked`. */
export const unlinkedNotes = (links: FileLinks): string[] =>
  [...links.unlinked].map(
    (key) =>
      `links to the export's ${key} compendium point at ${UNLINKED_PACK}: the export wasn't told its id`,
  );

/** One paragraph's inside, without its <p>. */
const inner = (html: string) => {
  const m = /^<p>([\s\S]*)<\/p>$/.exec(html);
  return m && !m[1].includes('<p>') ? m[1] : html;
};

/** Record keys whose strings aren't text. */
const NOT_TEXT = new Set(['type', 'id', 'source', 'name', 'page', 'srd']);

/**
 * The descriptions of an export's Item and Actor documents with the links a
 * journal page gets (`linkedHtml`): `{@adventure}`, `{@creature}`,
 * `{@spell}`… to the file's own documents and the world's compendia. Each
 * string of a pack's records (`origin.record`) that holds a tag is printed
 * plain and linked; the plain print is replaced in the pack's descriptions
 * (an item's, an actor's biography and its items'). A short print is
 * replaced only as a whole element's text. Links to `world.unlinked` are
 * left as text. Call it before `origin` is dropped.
 */
export function linkDescriptions(
  packs: ExportedPack[],
  brew: Obj,
  ctx: FoundryExportContext,
  files?: ExportFiles,
): void {
  let links: FileLinks | undefined;
  for (const pack of packs) {
    if (pack.documentName !== 'Item' && pack.documentName !== 'Actor') continue;
    const swaps = new Map<string, string>();
    const collect = (n: unknown): void => {
      if (typeof n === 'string') {
        if (!n.includes('{@') || swaps.has(n)) return;
        links ??= fileLinks(brew, ctx, files);
        const plain = inner(renderEntry(n, 'foundry'));
        const linked = inner(linkedHtml(n, links));
        if (plain !== linked && !linked.includes(UNLINKED_PACK))
          swaps.set(plain, linked);
      } else if (Array.isArray(n)) n.forEach(collect);
      else if (n && typeof n === 'object')
        for (const [k, v] of Object.entries(n))
          if (!NOT_TEXT.has(k)) collect(v);
    };
    for (const { origin } of pack.documents) {
      collect(origin?.record);
      // Lore is mostly beside the record, in the file's fluff.
      if (origin && WRITES_LORE.has(origin.prop))
        collect(loreEntries(origin.record as Entity, origin.prop, ctx));
    }
    const plains = [...swaps.keys()].filter((p) => p.trim());
    if (!plains.length) continue;
    // One pass, longest first, so a link is never made inside another.
    const rx = new RegExp(
      plains
        .sort((a, b) => b.length - a.length)
        .map((p) => {
          const e = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return p.length >= 20 ? e : `(?<=>)${e}(?=<)`;
        })
        .join('|'),
      'g',
    );
    const link = (html: string): string =>
      html.replace(rx, (m) => swaps.get(m) ?? m);
    const at = (holder: unknown, key: string) => {
      const o = holder as Record<string, Record<string, unknown>> | undefined;
      const d = o?.[key];
      if (d && typeof d.value === 'string') d.value = link(d.value);
    };
    for (const doc of pack.documents) {
      const sys = doc.data.system as Record<string, unknown> | undefined;
      at(sys, 'description');
      at(sys?.details, 'biography');
      for (const item of (doc.data.items as Obj[] | undefined) ?? [])
        at(item.system, 'description');
    }
  }
}
