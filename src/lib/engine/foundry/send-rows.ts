/**
 * engine/foundry/send-rows.ts: what Send to Foundry lists to pick from. A row
 * is what goes as one: a spell, a class with its features, a book.
 *
 * INTENT
 *   The exporter makes documents and the translation asks about records;
 *   neither is what a GM would call an entry. A row says which of both are
 *   its own, and holds a hash of its text, so the page, the send and the log
 *   of what was sent (send-log.ts) mean the same thing by an entry.
 *
 * WHICH ROW A DOCUMENT IS IN
 *   Its record's family (engine/intake/families.ts), else the class, subclass,
 *   species or background its record names, else a row of its own. A trait
 *   that several species have, as a race's in each of its subraces, is in no
 *   row, so it goes with whichever of them goes. The
 *   conditions of a book are one journal, so one row, and so are a book's
 *   chapters, and so are the tables nobody rolls on. A document that names no entry (a spell choice's helper, a
 *   deck's cards, an item another entry brings, a copy of an official feature its
 *   classes list) is in no row: it goes when
 *   something that goes links to it.
 *
 * WHICH ROW AN OBJECT OF THE FILE IS IN
 *   `rowAt`, for what is under the editor's cursor: a feature or a side-data
 *   entry stands for the whole row. It may be half written, so any field can
 *   be missing or of another kind.
 *
 * REUSE NOTES
 *   - Pure. `packs` is a trial build: the whole book, no world, and a made-up
 *     id for each compendium, without which links in the text are plain text.
 *   - The rows of a build with the translation have its documents, but take
 *     the hashes from the trial build: what the file says, not what was added.
 *   - A row's hash is of its text and the creator's own Foundry data for it,
 *     never of its documents: an app update builds those differently.
 */
import { isObj, type Obj } from '../../util.ts';
import type { SavedEdit } from './saved-edits.ts';
import { plainTables } from '../json-renderer/foundry/index.ts';
import { RULE_KINDS } from '../json-renderer/foundry/dnd5e/journal-links.ts';
import { subraceName } from '../json-renderer/race/resolve.ts';
import { CREATURE_PARTS, leadsOf, mayShare, SIDE_ARRAY, sourceOf, type IntakeFamily } from '../intake/families.ts';
import { appliedHash, sameRecord, type IntakeOverlay } from '../intake/overlay.ts';
import { sideKey } from '../intake/reading.ts';
import { recordKeyId, valueHash, type IntakeRecordKey } from '../intake/state.ts';

export type SendGroup =
  | 'item'
  | 'spell'
  | 'creature'
  | 'vehicle'
  | 'trap'
  | 'feature'
  | 'species'
  | 'background'
  | 'feat'
  | 'charoption'
  | 'facility'
  | 'reward'
  | 'table'
  | 'rule'
  | 'deck'
  | 'book';

/** The picker's headings, in its order. */
export const SEND_GROUPS: readonly { id: SendGroup; label: string }[] = [
  { id: 'item', label: 'Items' },
  { id: 'spell', label: 'Spells' },
  { id: 'creature', label: 'Creatures' },
  { id: 'vehicle', label: 'Vehicles' },
  { id: 'trap', label: 'Traps, hazards and objects' },
  { id: 'feature', label: 'Classes and subclasses' },
  { id: 'species', label: 'Species' },
  { id: 'background', label: 'Backgrounds' },
  { id: 'feat', label: 'Feats and options' },
  { id: 'charoption', label: 'Character options' },
  { id: 'facility', label: 'Bastion facilities' },
  { id: 'reward', label: 'Rewards and boons' },
  { id: 'table', label: 'Tables' },
  { id: 'rule', label: 'Rules and lore' },
  { id: 'deck', label: 'Decks' },
  { id: 'book', label: 'Books' },
];

/** The part of an exported compendium the rows are read from. */
export interface BuiltPack {
  key: string;
  documents: { name: string; data: Obj; record?: object }[];
}

export interface SendRow {
  id: string;
  group: SendGroup;
  name: string;
  /** The brew list its record is in, and the record, to preview; no record for a book or a kind of rule. */
  prop: string;
  entity?: Obj;
  /** What the translation asks about, by `recordKeyId`; empty when it asks about nothing. */
  records: string[];
  /** Its documents, by `docKey`, the entry's own first. */
  docs: string[];
  /** Of its text as the file has it, without the translation. */
  hash: string;
  /**
   * The book and rules its documents name as their source ("TTR 2014"). They come from the file's
   * first source and its edition, which its text doesn't have. Unset: they name none, as a table's.
   */
  source?: string;
}

/** A document in an export: its compendium's type key and its id. */
export const docKey = (pack: string, id: string): string => `${pack}|${id}`;

const FLAGS = 'foundry-homebrew-bridge';

/** The group a compendium's own rows go under. */
const PACK_GROUP: Readonly<Record<string, SendGroup>> = {
  spell: 'spell',
  class: 'feature',
  monster: 'creature',
  vehicle: 'vehicle',
  vehicleUpgrade: 'vehicle',
  trap: 'trap',
  object: 'trap',
  item: 'item',
  feat: 'feat',
  optionalfeature: 'feat',
  charoption: 'charoption',
  facility: 'facility',
  reward: 'reward',
  boon: 'reward',
  background: 'background',
  race: 'species',
  table: 'table',
  variantrule: 'rule',
  deck: 'deck',
  book: 'book',
  adventure: 'book',
};

const RULE_NAMES: Readonly<Record<string, string>> = {
  condition: 'Conditions',
  disease: 'Diseases',
  status: 'Statuses',
  variantrule: 'Variant rules',
  action: 'Actions',
  cult: 'Cults',
  deity: 'Deities',
  language: 'Languages',
  itemGroup: 'Item groups',
  table: 'Tables without dice',
};

/** Groups whose entries can have a page in the book's one Spell Lists journal. */
const LISTS_SPELLS: ReadonlySet<SendGroup> = new Set(['feature', 'species', 'background', 'feat']);

/** The Spell Lists journal goes along with it (`goingDocuments`), though it's in no row. */
export const listsSpells = (row: SendRow): boolean => LISTS_SPELLS.has(row.group);

const low = (v: unknown): string => String(v ?? '').toLowerCase();
const list = (brew: Obj, prop: string): Obj[] => (Array.isArray(brew[prop]) ? (brew[prop] as unknown[]).filter(isObj) : []);
const idOf = (d: { data: Obj }): string => String(d.data._id ?? '');
const flagsOf = (d: { data: Obj }): Obj => {
  const flags = isObj(d.data.flags) ? d.data.flags[FLAGS] : undefined;
  return isObj(flags) ? flags : {};
};
const same = (rec: Obj, name: unknown, source: unknown): boolean => low(rec.name) === low(name) && low(rec.source) === low(source);

/** The ids of the documents a document links to. */
const LINK = /Compendium\.[\w-]+\.[\w-]+\.(?:Item|Actor|JournalEntry|RollTable)\.([A-Za-z0-9]{16})/g;
/** What the exporter links to for a document whose compendium it doesn't know. */
const NOWHERE = 'Compendium.world.unlinked.';
/** `live`: only those that say in which compendium it is. */
const linksOf = (d: { data: Obj }, live = false): Set<string> => {
  const own = idOf(d);
  const found = [...JSON.stringify(d.data).matchAll(LINK)].filter((m) => !live || !m[0].startsWith(NOWHERE));
  return new Set(found.map((m) => m[1]).filter((id) => id !== own));
};

/** The ids of the rows that aren't one record's. */
const bookRow = (made: string, id: unknown): string => `${made}:${low(id)}`;
const ruleRow = (kind: string): string => `rule:${kind}`;
const deckRow = (name: unknown, source: unknown): string => `deck:${low(name)}|${low(source)}`;

/** The book and rules a document names as its source; '' for none. */
function namedSource({ system }: Obj): string {
  const source = isObj(system) && isObj(system.source) ? system.source : {};
  return [source.book, source.rules].filter(Boolean).join(' ');
}

/** Where a document belongs, before the rows are made: the row's id and what a new one is made from. */
interface Place {
  id: string;
  group: SendGroup;
  name: string;
  prop: string;
  entity?: Obj;
  records?: string[];
  /** The text it hashes; unset: its documents. */
  text?: unknown;
}

/** The entry a part's record names: a feature's class or subclass, a trait's species, a background's feature. */
function ownerOf(r: Partial<IntakeRecordKey>): { id: string; name: string; prop: string; group: SendGroup } | null {
  if (r.prop === 'race') return { id: `species:${low(r.name)}|${low(r.source)}`, name: r.name ?? '', prop: 'race', group: 'species' };
  if (r.raceName) return { id: `species:${low(r.raceName)}|${low(r.raceSource)}`, name: r.raceName, prop: 'race', group: 'species' };
  if (r.backgroundName)
    return { id: `background:${low(r.backgroundName)}|${low(r.backgroundSource)}`, name: r.backgroundName, prop: 'background', group: 'background' };
  if (r.subclassShortName)
    return {
      id: `subclass:${low(r.className)}|${low(r.subclassShortName)}|${low(r.subclassSource)}`,
      name: `${r.subclassShortName} (${r.className})`,
      prop: 'subclass',
      group: 'feature',
    };
  if (r.className && r.prop !== 'subclass')
    return { id: `class:${low(r.className)}|${low(r.classSource)}`, name: r.className, prop: 'class', group: 'feature' };
  return null;
}

/** Every entry of the file that becomes something in Foundry. */
export function sendRows(brew: Obj, families: IntakeFamily[], packs: BuiltPack[]): SendRow[] {
  const byId = new Map(families.map((f) => [f.id, f]));
  const familyOf = new Map(families.flatMap((f) => f.records.map((r) => [r.id, f] as const)));
  const linked = new Set(packs.flatMap((p) => p.documents.flatMap((d) => [...linksOf(d)])));
  const entity = (prop: string, name: unknown, source: unknown): Obj | undefined => list(brew, prop).find((r) => same(r, name, source));

  /** The creator's side data, by its array and name. */
  const side = new Map<string, Obj[]>();
  for (const prop of new Set(Object.values(SIDE_ARRAY)))
    for (const e of list(brew, prop)) {
      const at = `${prop}|${low(e.name)}`;
      side.set(at, [...(side.get(at) ?? []), e]);
    }
  const sideOf = (of: IntakeRecordKey): Obj[] => {
    const key = sideKey(of);
    return (side.get(`${SIDE_ARRAY[key.prop]}|${low(key.name)}`) ?? []).filter((e) => sameRecord(key, e));
  };

  const leads = leadsOf(families);
  /** A subrace's race, when the file has it: its traits are translated there. */
  const raceOf = (f: IntakeFamily): IntakeFamily | undefined => (f.base ? byId.get(`species:${low(f.base.name)}|${low(f.base.source)}`) : undefined);
  /** What the translation asks about for it: a subrace has its race's traits too, and what it shares is asked about where it stands first. */
  const asked = (f: IntakeFamily): string[] => {
    const race = raceOf(f);
    return [...new Set([...f.records.flatMap((r) => [r.id, ...(leads.has(r.id) ? [leads.get(r.id)!.id] : [])]), ...(race && race !== f ? asked(race) : [])])];
  };
  const textOf = (f: IntakeFamily): unknown[] => {
    const race = raceOf(f);
    // A copy says what it copies, too.
    return [...f.records.map((r) => [r.hash, r.inline ?? null, sideOf(r.key), ...(mayShare(f) && r.ownText ? [r.ownText] : [])]), ...(race && race !== f ? textOf(race) : [])];
  };

  const familyPlace = (f: IntakeFamily): Place => {
    const { key } = f.records[0];
    return {
      id: f.id,
      group: f.kind,
      name: key.prop === 'subclass' ? `${key.name} (${key.className})` : key.name,
      prop: key.prop,
      // Two races can have a subrace of one name.
      entity: key.prop === 'subrace' ? list(brew, 'subrace').find((s) => sameRecord(key, s)) : entity(key.prop, key.name, key.source),
      records: asked(f),
      text: textOf(f),
    };
  };

  /** A race that is only sent as its subraces, by its family → the first of them, which has what isn't any one's. */
  const firstOf = new Map<string, IntakeFamily>();
  for (const f of families) {
    const race = raceOf(f);
    if (race && race !== f && !firstOf.has(race.id)) firstOf.set(race.id, f);
  }

  /**
   * The species and backgrounds that bring each trait or feature: their own
   * document links to it, or to one that does. Only for those a subrace or a
   * copy is among: any other has its traits to itself.
   */
  const holders = new Map<string, IntakeFamily[]>();
  const all = new Map(packs.flatMap((p) => p.documents.map((d) => [idOf(d), d] as const)));
  const propOf = (d: BuiltPack['documents'][number]): unknown => (d.record as IntakeRecordKey | undefined)?.prop;
  for (const d of all.values()) {
    if (propOf(d) !== 'race' && propOf(d) !== 'background') continue;
    const r = d.record as IntakeRecordKey;
    const f = byId.get(`${propOf(d) === 'race' ? 'species' : 'background'}:${low(r.name)}|${low(r.source)}`);
    if (!f) continue;
    const reached = new Set([idOf(d)]);
    // A set takes what is added while it's walked.
    for (const id of reached)
      for (const to of linksOf(all.get(id)!)) if (all.has(to) && /^(race|background)Feature$/.test(String(propOf(all.get(to)!)))) reached.add(to);
    reached.delete(idOf(d));
    for (const id of reached) holders.set(id, [...(holders.get(id) ?? []), f]);
  }

  const place = (pack: string, d: BuiltPack['documents'][number]): Place | null => {
    const group = PACK_GROUP[pack];
    const r = d.record as IntakeRecordKey | undefined;
    if (r) {
      const by = holders.get(idOf(d)) ?? [];
      if (by.some(mayShare)) return by.length > 1 ? null : familyPlace(by[0]);
      const owner = ownerOf(r);
      const family = familyOf.get(recordKeyId(r)) ?? (owner && byId.get(owner.id));
      if (family) return familyPlace(firstOf.get(family.id) ?? family);
      if (owner) {
        const its = entity(owner.prop, owner.name, r.source);
        // A copy of an official feature a class here lists.
        if (!its && /^(class|subclass)Feature$/.test(r.prop) && linked.has(idOf(d))) return null;
        return { ...owner, entity: its };
      }
      if ((r.prop === 'item' || r.prop === 'optionalfeature') && pack !== 'table' && linked.has(idOf(d))) return null;
      if (!group) return null;
      // A table group's tables are one entry; a table inside a record that has no row goes by its own name.
      const grouped = pack !== 'table' || r.prop === 'table' || r.prop === 'tableGroup';
      const name = grouped ? r.name : d.name;
      const raw = grouped ? entity(r.prop, r.name, r.source) : undefined;
      return {
        id: `${grouped ? r.prop : 'table'}:${low(name)}|${low(r.source)}${r.prop === 'subclass' ? `|${low(r.className)}` : ''}`,
        group,
        name,
        prop: r.prop,
        entity: raw,
        ...(pack === 'table' && raw && { text: raw }),
      };
    }
    const flags = flagsOf(d);
    const made = String(flags.exporter ?? '').split('@')[0];
    if (made === 'book' || made === 'adventure') {
      const index = list(brew, made).filter((b) => low(b.id) === low(flags.book));
      return {
        id: bookRow(made, flags.book),
        group: 'book',
        name: String(index[0]?.name ?? flags.book),
        prop: made,
        text: [index, list(brew, `${made}Data`).filter((b) => low(b.id) === low(flags.book))],
      };
    }
    if (made === 'rules') {
      const kind = String(flags.kind);
      const id = ruleRow(kind);
      const name = RULE_NAMES[kind] ?? d.name;
      // The tables nobody rolls on are one journal beside the rules; the list also has the ones that are rolled on.
      if (kind === 'table') return { id, group: 'table', name, prop: kind, text: plainTables((prop) => list(brew, prop)).map((t) => [t.name, t.table]) };
      return { id, group: 'rule', name, prop: kind, text: list(brew, kind) };
    }
    if (made === 'deck') {
      const deck = entity('deck', flags.name, flags.source);
      return {
        id: deckRow(flags.name, flags.source),
        group: 'deck',
        name: String(flags.name),
        prop: 'deck',
        entity: deck,
        ...(deck && { text: [deck, list(brew, 'card').filter((c) => low(c.set) === low(flags.name))] }),
      };
    }
    if (made === 'table')
      return { id: `table:${low(flags.name)}|${low(flags.source)}`, group: 'table', name: String(flags.name), prop: 'table' };
    return null;
  };

  const rows = new Map<string, { at: Place; docs: { key: string; own: boolean; data: Obj }[] }>();
  for (const p of packs)
    for (const d of p.documents) {
      const at = place(p.key, d);
      if (!at) continue;
      const row = rows.get(at.id) ?? { at, docs: [] };
      if (!rows.has(at.id)) rows.set(at.id, row);
      const r = d.record as IntakeRecordKey | undefined;
      const own = p.key !== 'table' && !!r && r.prop === sideKey({ prop: at.prop, name: '', source: '' }).prop;
      // The entry's document names it better than a part's record does ("Beeswax Waxborn").
      if (own && (!at.text || at.prop === 'subrace')) row.at = { ...row.at, name: d.name };
      row.docs.push({ key: docKey(p.key, idOf(d)), own, data: d.data });
    }
  const order = SEND_GROUPS.map((g) => g.id);
  return [...rows.values()]
    .map(({ at, docs }): SendRow => {
      const sorted = [...docs.filter((d) => d.own), ...docs.filter((d) => !d.own)];
      // The entry's own first: a feature can be of another edition than its class.
      const source = [...new Set(sorted.map((d) => namedSource(d.data)).filter(Boolean))].join(', ');
      return {
        id: at.id,
        group: at.group,
        name: at.name,
        prop: at.prop,
        ...(at.entity && { entity: at.entity }),
        records: at.records ?? [],
        docs: [...new Set(sorted.map((d) => d.key))],
        hash: valueHash(at.text ?? sorted.map((d) => d.data)),
        ...(source && { source }),
      };
    })
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

/** What names a record besides its prop, name and source (`IntakeRecordKey`), by prop. */
const NAMED_BY: Readonly<Record<string, readonly (keyof IntakeRecordKey)[]>> = {
  classFeature: ['className', 'classSource', 'level'],
  subclass: ['className', 'classSource'],
  subclassFeature: ['className', 'classSource', 'level', 'subclassShortName', 'subclassSource'],
  raceFeature: ['raceName', 'raceSource'],
  subrace: ['raceName', 'raceSource'],
  backgroundFeature: ['backgroundName', 'backgroundSource'],
  ...Object.fromEntries(CREATURE_PARTS.map((p) => [p, ['monsterName', 'monsterSource']])),
};

/** The record prop each side-data array is for. */
const SIDE_OF: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(SIDE_ARRAY).map(([prop, array]) => [array, prop]));

/** The entry that holds a top-level object of the file; none when it goes nowhere. */
export function rowAt(rows: SendRow[], prop: string, entity: Obj): SendRow | undefined {
  const key = { prop, name: String(entity.name ?? ''), source: sourceOf(entity), ...Object.fromEntries((NAMED_BY[prop] ?? []).map((f) => [f, entity[f]])) };
  const id = recordKeyId(key as IntakeRecordKey);
  const held = rows.find((r) => r.records.includes(id));
  if (held) return held;
  const own = rows.find(
    (r) =>
      r.prop === prop &&
      // A subrace is told by its race too, which its record has.
      prop !== 'subrace' &&
      r.entity &&
      low(entity.name) === low(r.entity.name) &&
      low(sourceOf(entity)) === low(sourceOf(r.entity)) &&
      (prop !== 'subclass' || (low(r.entity.className) === low(entity.className) && low(r.entity.classSource) === low(entity.classSource))),
  );
  if (own) return own;
  const byId = (rowId: string) => rows.find((r) => r.id === rowId);
  if (prop === 'card') return byId(deckRow(entity.set, entity.source));
  if (SIDE_OF[prop]) return rowAt(rows, SIDE_OF[prop], entity);
  const book = /^(book|adventure)(Data)?$/.exec(prop)?.[1];
  if (book) return byId(bookRow(book, entity.id));
  if (RULE_KINDS.some((k) => k === prop)) return byId(ruleRow(prop));
  // Tables nobody rolls on are one journal, those of a group too.
  if (prop === 'table' || prop === 'tableGroup') {
    const written = Array.isArray(entity.tables) ? { ...entity, tables: entity.tables.filter(isObj) } : entity;
    return plainTables((p) => (p === prop ? [written] : [])).length ? byId(ruleRow('table')) : undefined;
  }
  if (prop === 'subrace') {
    // The species it is merged into, else the one it is added to.
    const { name, source, raceName, raceSource } = entity as Record<string, string | undefined>;
    const merged = ownerOf({ prop: 'race', name: subraceName(String(raceName), name), source: source || raceSource });
    const base = ownerOf({ raceName, raceSource });
    return byId(merged!.id) ?? (base ? byId(base.id) : undefined);
  }
  // A feature of something the file doesn't have.
  const owner = ownerOf(key as IntakeRecordKey);
  return owner ? byId(owner.id) : undefined;
}

/** The object of the file an entry is about, the other way round from `rowAt`: its own, else the first that belongs to it. */
export function objectAt<T extends { type: string; entity: Obj }>(rows: SendRow[], id: string, objects: readonly T[]): T | undefined {
  const row = rows.find((r) => r.id === id);
  if (!row) return undefined;
  const isIts = ({ type, entity }: T): boolean => rowAt(rows, type, entity)?.id === id;
  const isNamed = ({ type, entity }: T): boolean => type === row.prop && low(entity.name) === low(row.entity?.name);
  return objects.find((o) => isNamed(o) && isIts(o)) ?? objects.find(isIts);
}

/** A build's documents by `docKey`, and which go along with others: those in no row that they link to, and so on. */
function carried(rows: SendRow[], packs: BuiltPack[]) {
  const inRow = new Set(rows.flatMap((r) => r.docs));
  const docs = new Map<string, BuiltPack['documents'][number]>();
  const loose = new Map<string, string[]>();
  for (const p of packs)
    for (const doc of p.documents) {
      const id = idOf(doc);
      const key = docKey(p.key, id);
      docs.set(key, doc);
      if (!inRow.has(key)) loose.set(id, [...(loose.get(id) ?? []), key]);
    }
  const withThose = (start: Iterable<string>): Set<string> => {
    const out = new Set(start);
    // A set takes what is added while it's walked.
    for (const key of out) {
      const doc = docs.get(key);
      if (doc) for (const id of linksOf(doc)) for (const l of loose.get(id) ?? []) out.add(l);
    }
    return out;
  };
  return { docs, withThose };
}

/** The documents that go with these rows ticked, by `docKey`. */
export function goingDocuments(rows: SendRow[], ticked: ReadonlySet<string>, packs: BuiltPack[]): Set<string> {
  const picked = rows.filter((r) => ticked.has(r.id));
  const { docs, withThose } = carried(rows, packs);
  const lists = picked.some(listsSpells) ? [...docs.keys()].filter((key) => key.startsWith('spellList|')) : [];
  return withThose([...picked.flatMap((r) => r.docs), ...lists]);
}

/** What a build makes of a row. */
export interface Reach {
  /** Its documents and those that go along with them, by `docKey`, its own first. */
  docs: string[];
  /** The ids of the build's other documents they link to, where the link has a compendium to go to. */
  links: Set<string>;
}

export function reachOf(rows: SendRow[], wanted: ReadonlySet<string>, packs: BuiltPack[]): Map<string, Reach> {
  const { docs, withThose } = carried(rows, packs);
  const ids = new Set([...docs.values()].map(idOf));
  return new Map(
    rows
      .filter((r) => wanted.has(r.id))
      .map((r) => {
        const own = [...withThose(r.docs)];
        const mine = new Set(own.map((key) => key.slice(key.indexOf('|') + 1)));
        const linked = own.flatMap((key) => (docs.has(key) ? [...linksOf(docs.get(key)!, true)] : []));
        return [r.id, { docs: own, links: new Set(linked.filter((id) => ids.has(id) && !mine.has(id))) }];
      }),
  );
}

/**
 * The documents that are one entry's: those of its row, and those nobody else
 * brings along (a deck's cards). What another entry has too, or what goes with
 * many as a journal does, only goes along with it.
 */
export function ownDocuments(row: SendRow, rows: SendRow[], packs: BuiltPack[]): Set<string> {
  const every = reachOf(rows, new Set(rows.map((r) => r.id)), packs);
  const own = new Set(every.get(row.id)?.docs ?? row.docs);
  for (const [id, { docs }] of every) if (id !== row.id) for (const key of docs) if (!row.docs.includes(key)) own.delete(key);
  return own;
}

/** The rows a ticked one links to that neither go nor are in the world (`inWorld`: document ids), and the ticked rows that link to each. */
export function missingLinks(
  rows: SendRow[],
  ticked: ReadonlySet<string>,
  packs: BuiltPack[],
  inWorld: ReadonlySet<string>,
): { row: SendRow; from: string[] }[] {
  const docs = new Map(packs.flatMap((p) => p.documents.map((d) => [docKey(p.key, idOf(d)), d] as const)));
  const target = new Map(rows.filter((r) => !ticked.has(r.id)).flatMap((r) => r.docs.map((key) => [key.slice(key.indexOf('|') + 1), r] as const)));
  const out = new Map<string, { row: SendRow; from: string[] }>();
  for (const from of rows.filter((r) => ticked.has(r.id)))
    for (const id of new Set(from.docs.flatMap((key) => [...(docs.has(key) ? linksOf(docs.get(key)!) : [])]))) {
      const row = target.get(id);
      if (!row || inWorld.has(id)) continue;
      const found = out.get(row.id) ?? { row, from: [] };
      if (!found.from.includes(from.name)) found.from.push(from.name);
      out.set(row.id, found);
    }
  return [...out.values()];
}

/** Whether an edit is of this row: of a document of its own, or of one in no row (what several share) that was saved from it. */
export const isEditOf = (row: SendRow, e: SavedEdit): boolean => row.docs.includes(e.doc) || e.row === row.id;

/** What a send of this row now would carry: its text, its accepted translation and the edits saved from Foundry. */
export const versionHash = (row: SendRow, overlay: IntakeOverlay, edits: readonly SavedEdit[] = []): string =>
  valueHash([
    row.hash,
    ...row.records.map((id) => (overlay.records[id] ? appliedHash(overlay.records[id]) : null)),
    // Nothing at all without one: every book sent before there were any would read as changed.
    ...edits
      .filter((e) => isEditOf(row, e))
      .map((e) => [e.doc, e.part.map((p) => [p.kind, p.id]), e.changes.map((c) => [c.path, c.now ?? null])]),
  ]);
