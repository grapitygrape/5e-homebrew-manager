/**
 * engine/intake/reading.ts — which exported document each record became,
 * and the exporter's reading of it as the prompt shows it.
 *
 * INTENT
 *   The gate, the prompt and the dry run all need "this record's document".
 *   The exporter is to put a `record` key on each exported document
 *   (PIPELINE.md section 4); until it does, this tags every record with a
 *   marker in the file's own side-data shape (`markerSideData`): an entry
 *   keyed like the record that only adds a flag. The exporter's side-data
 *   merge matches it exactly as it will match the accepted proposal, and
 *   copies the flag onto the document (or, for a creature's trait or
 *   action, onto that item of the actor). A record whose marker lands
 *   nowhere has no document of its own (folded into another, or a kind the
 *   exporter doesn't write).
 *
 * REUSE NOTES
 *   - Pure. `withSideData` works on a clone.
 *   - When the exporter sets `ExportedDocument.record` (a `recordKeyId`
 *     string or a key object), `readExport` uses it and the markers are only
 *     a fallback for actors' items.
 */
import { isObj, type Obj } from '../../util.ts';
import { recordKeyId, type IntakeRecordKey } from './state.ts';
import { subraceName } from '../json-renderer/race/resolve.ts';
import { leadsOf, ownersFirst, type IntakeFamily } from './families.ts';
import { shieldBonus } from '../json-renderer/foundry/dnd5e/creature-gear.ts';
import { UNLINKED_PACK } from '../json-renderer/foundry/dnd5e/ids.ts';
import { FLAG_SCOPE } from '../json-renderer/foundry/dnd5e/spell.ts';

/** The flag scope the markers use. */
export const INTAKE_FLAG = 'hbm-intake';

const MATCH_FIELDS = [
  'name',
  'source',
  'className',
  'classSource',
  'level',
  'subclassShortName',
  'subclassSource',
  'raceName',
  'raceSource',
  'monsterName',
  'monsterSource',
  'backgroundName',
  'backgroundSource',
] as const;

/** The record a side-data entry is keyed to: a subrace's is its species', "Elf (Sun)". */
export const sideKey = (key: IntakeRecordKey): IntakeRecordKey =>
  key.prop === 'subrace'
    ? { prop: 'race', name: subraceName(key.raceName ?? '', key.name), source: key.source || (key.raceSource ?? '') }
    : key;

/** A side-data entry's keys for a record (everything in `sideKey` but `prop`). */
export const sideEntryKeys = (key: IntakeRecordKey): Obj => keyFields(sideKey(key));

/** What a record's key says of it, beside `prop`. */
export function keyFields(key: IntakeRecordKey): Obj {
  const out: Obj = {};
  for (const f of MATCH_FIELDS) if (key[f] !== undefined && key[f] !== '') out[f] = key[f];
  return out;
}

/** One flag-only side-data entry per record, by array. None for one that shares an earlier one's text: their document is that one's. */
export function markerSideData(families: IntakeFamily[]): Record<string, Obj[]> {
  const out: Record<string, Obj[]> = {};
  const leads = leadsOf(families);
  for (const f of ownersFirst(families))
    for (const r of f.records) {
      if (!r.sideKey || leads.has(r.id)) continue;
      (out[r.sideKey] ??= []).push({
        ...sideEntryKeys(r.key),
        flags: { [INTAKE_FLAG]: { record: r.id } },
        _merge: { flags: true },
      });
    }
  return out;
}

/**
 * A clone of `brew` with side-data entries put in front of its own (so they
 * are matched first). Today's stand-in for the exporter's coming option to
 * take extra side-data arrays.
 */
export function withSideData(brew: Obj, ...extra: Record<string, Obj[]>[]): Obj {
  const out = structuredClone(brew);
  for (const arrays of [...extra].reverse())
    for (const [key, entries] of Object.entries(arrays)) {
      if (!entries.length) continue;
      const have = Array.isArray(out[key]) ? (out[key] as unknown[]) : [];
      out[key] = [...structuredClone(entries), ...have];
    }
  return out;
}

/** An exported document, as `exportForFoundry` returns it. */
export interface ExportedDoc {
  name: string;
  data: Obj & { _id: string };
  notes: string[];
  /** Structured gaps, once the exporter writes them. */
  gaps?: { kind: string; text: string }[];
  /** The later levels a class lists the feature at again, saying the same. */
  repeats?: number[];
  /** The record it came from, once the exporter writes it. */
  record?: string | IntakeRecordKey;
}

export interface ExportLike {
  packs: { key: string; documents: ExportedDoc[] }[];
  failed: { key: string; name: string; error: string }[];
}

/** One record's document: the item (or an actor's item), its notes. */
export interface RecordDoc {
  /** The pack it's in (`spell`, `class`, `monster`…). */
  pack: string;
  /** The document's data; for a creature's part, the item on the actor. */
  data: Obj;
  notes: string[];
  gaps?: { kind: string; text: string }[];
  /** For a creature's part: the actor. */
  actor?: Obj;
  /** For a creature: the "Summon" feature its own record gives. */
  summon?: Obj;
  /** For a feature: the later levels its class lists it at again, saying the same. */
  repeats?: number[];
}

export interface ExportReading {
  byRecord: Map<string, RecordDoc>;
  /** Every document and embedded item by id, for names in advancement. */
  names: Map<string, string>;
}

const flagOf = (data: unknown): string | undefined => {
  if (!isObj(data) || !isObj(data.flags)) return undefined;
  const f = data.flags[INTAKE_FLAG];
  return isObj(f) && typeof f.record === 'string' ? f.record : undefined;
};

/** Notes the markers caused ("side data (…): flags"), dropped; others kept. */
function cleanNotes(notes: string[]): string[] {
  const out: string[] = [];
  for (const n of notes) {
    const m = /^(.*?side data \([^)]*\): )(.*)$/.exec(n);
    if (!m) {
      out.push(n);
      continue;
    }
    const rest = m[2]
      .split(', ')
      .filter((x) => x !== 'flags')
      .join(', ');
    if (rest) out.push(m[1] + rest);
  }
  return out;
}

/** Strip the markers' flag from a document (and its items), in place. */
export function stripMarkers(data: Obj): void {
  if (isObj(data.flags)) {
    delete data.flags[INTAKE_FLAG];
    if (!Object.keys(data.flags).length) delete data.flags;
  }
  for (const i of Array.isArray(data.items) ? data.items : []) if (isObj(i)) stripMarkers(i);
}

/** Which record each document came from, and what the exporter made of it. */
export function readExport(exp: ExportLike): ExportReading {
  const byRecord = new Map<string, RecordDoc>();
  const names = new Map<string, string>();
  for (const pack of exp.packs)
    for (const doc of pack.documents) {
      const data = doc.data;
      names.set(String(data._id), doc.name);
      // The marker first (it is keyed exactly as the families are), then
      // the exporter's own record key.
      const own =
        flagOf(data) ??
        (typeof doc.record === 'string'
          ? doc.record
          : isObj(doc.record)
            ? recordKeyId(doc.record as IntakeRecordKey)
            : undefined);
      const notes = cleanNotes(doc.notes);
      // A creature's "Summon" feature has its creature's key, and comes after it.
      const creature = own && data.type === 'feat' ? byRecord.get(own) : undefined;
      if (creature?.data.type === 'npc') creature.summon = data;
      // A table in a record's text is a document of its own, not the record's.
      // A trap's, hazard's or object's is the feature of its text, which has the marker; one with no text is its actor.
      const onFeature = !flagOf(data) && trapKind(data);
      if (own && !byRecord.has(own) && pack.key !== 'table' && !onFeature)
        byRecord.set(own, { pack: pack.key, data, notes, gaps: doc.gaps, ...(doc.repeats && { repeats: doc.repeats }) });
      for (const item of Array.isArray(data.items) ? data.items : []) {
        if (!isObj(item)) continue;
        names.set(String(item._id), String(item.name));
        const id = flagOf(item);
        if (!id || byRecord.has(id)) continue;
        const prefix = `${String(item.name)}: `;
        byRecord.set(id, {
          pack: pack.key,
          data: item,
          actor: data,
          notes: [
            ...notes.filter((n) => n.startsWith(prefix)).map((n) => n.slice(prefix.length)),
            // What its fields say of an object's numbers in words is for its own record.
            ...(onFeature && id === own ? notes.filter((n) => /^(?:Armor Class|Hit Points): /.test(n)) : []),
          ],
          gaps: doc.gaps?.filter((g) => g.text.startsWith(prefix)),
        });
      }
    }
  return { byRecord, names };
}

// ---- the reading the prompt shows --------------------------------------------

/**
 * dnd5e's defaults, which a reading leaves out: [the object the field is in
 * ('' for anywhere), the field, its default]. By place, since one name has
 * several: a template is in feet but a range is "self", so a range says its
 * feet; a save is shown to players and a utility's roll isn't. An attack's
 * `includeBase` is always said (its default is true).
 */
const DEFAULTS: [string, string, unknown][] = [
  ['', 'spellSlot', true],
  ['duration', 'units', 'inst'],
  ['template', 'units', 'ft'],
  ['target', 'prompt', true],
  ['roll', 'prompt', false],
  ['roll', 'visible', false],
  ['save', 'visible', true],
  ['check', 'visible', true],
  ['scaling', 'number', 1],
  ['', 'phase', 'initial'],
  ['', 'override', false],
  ['', 'choice', false],
  ['', 'contiguous', false],
  ['', 'concentration', false],
  ['', 'allowed', false],
  ['', 'flat', false],
  ['', 'enabled', false],
  ['', 'spent', 0],
];
const SKIP = new Set(['sort', 'chatFlavor', 'img', 'description', 'flags', '_stats', 'visibility']);
const empty = (v: unknown) =>
  v === '' || v === null || v === undefined ||
  (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);

/** A value without dnd5e's defaults and empty fields. `place`: the field it is in. */
export function pruneDefaults(v: unknown, place = ''): unknown {
  if (Array.isArray(v)) return v.map((x) => pruneDefaults(x)).filter((x) => !empty(x));
  if (!isObj(v)) return v;
  const out: Obj = {};
  for (const [k, x] of Object.entries(v)) {
    if (SKIP.has(k)) continue;
    if (DEFAULTS.some(([at, dk, dv]) => (!at || at === place) && dk === k && dv === x)) continue;
    const y = pruneDefaults(x, k);
    if (empty(y) && !(k === 'parts' && Array.isArray(y))) continue;
    out[k] = y;
  }
  return out;
}

/** The spell a cast names by tag: how one read without a world is linked until the book is sent. */
export const taggedSpell = (a: unknown): string | undefined =>
  isObj(a) && a.type === 'cast' && isObj(a.spell) ? /^@spell\[([^|\]]+)/.exec(String(a.spell.uuid ?? ''))?.[1] : undefined;

/** "wall of force" as the book prints it. */
const spellTitle = (s: string): string =>
  s.replace(/(^|[\s(/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/ (A|An|And|From|In|Of|On|Or|The|To|With)(?= )/g, (w) => w.toLowerCase());

/**
 * A cast's spell with its name beside the link: an id says nothing about which
 * spell it is. One of the book's own has no link until it is sent, and says so.
 */
export function namedSpell(spell: Obj, names: ReadonlyMap<string, string>): Obj {
  const uuid = String(spell.uuid ?? '');
  // Read without a world: linked by its tag until the book is sent.
  const tagged = /^@spell\[([^|\]]+)/.exec(uuid)?.[1];
  if (tagged) return { name: spellTitle(tagged), ...spell };
  const name = names.get(uuid) ?? names.get(uuid.split('.').pop() ?? '');
  if (!uuid || !name) return spell;
  const own = uuid.startsWith(`Compendium.${UNLINKED_PACK}.`);
  return { name, ...spell, uuid: own ? "this book's own spell, linked when it is sent" : uuid };
}

const TRAPS: ReadonlySet<unknown> = new Set(['trap', 'hazard', 'object']);
/** Which of the three an actor is, a trap, a hazard or an object; undefined for any other. */
export function trapKind(actor: Obj | undefined): string | undefined {
  const flags = isObj(actor?.flags) ? actor.flags[FLAG_SCOPE] : undefined;
  const kind = String(isObj(flags) ? flags.exporter : '').split('@')[0];
  return TRAPS.has(kind) ? kind : undefined;
}

/** The Armor Class and hit points a trap's, hazard's or object's actor has, without the ones it lacks. */
export function trapNumbers(actor: Obj): Obj {
  const s = isObj(actor.system) ? actor.system : {};
  const at = isObj(s.attributes) ? s.attributes : {};
  const ac = isObj(at.ac) ? at.ac.flat : null;
  const hp = isObj(at.hp) ? at.hp.max : null;
  const traits = isObj(s.traits) ? s.traits : {};
  const set = (v: unknown): unknown[] => (isObj(v) && Array.isArray(v.value) ? v.value : []);
  const immune = [...set(traits.di), ...set(traits.ci)];
  return { ...(ac ? { armorClass: ac } : {}), ...(hp ? { hitPoints: hp } : {}), ...(immune.length ? { immuneTo: immune } : {}) };
}

/** A creature's document in short: what its own record is asked about. */
export function creatureNumbers(doc: Obj): Obj {
  const s = isObj(doc.system) ? doc.system : {};
  const at = isObj(s.attributes) ? s.attributes : {};
  const cr = isObj(s.details) ? s.details.cr : undefined;
  // Its number is written without the shield it holds, which dnd5e adds.
  const flat = isObj(at.ac) ? Number(at.ac.flat) : 0;
  return {
    armorClass: (flat && flat + shieldBonus((Array.isArray(doc.items) ? doc.items : []) as never)) || '10 + its Dexterity modifier',
    hitPoints: (isObj(at.hp) && at.hp.max) || 0,
    ...(cr == null ? {} : { challengeRating: cr }),
  };
}

/** A vehicle's document in short: the fields its own record may set, as a reply gives them. */
export function vehicleNumbers(doc: Obj): Obj {
  const s = isObj(doc.system) ? doc.system : {};
  const of = (v: unknown, k: string): unknown => (isObj(v) ? v[k] : undefined);
  const at = isObj(s.attributes) ? s.attributes : {};
  const cargo = of(at.capacity, 'cargo');
  const acts = isObj(at.actions) ? at.actions : {};
  const ways = (v: unknown) => Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter(([k, x]) => ['walk', 'fly', 'swim', 'climb', 'burrow', 'land', 'water', 'air'].includes(k) && x != null && x !== '').map(([k, x]) => [k, Number(x)]));
  const all: Obj = {
    kind: of(s.details, 'type'),
    size: of(s.traits, 'size'),
    ac: of(at.ac, 'flat'),
    hp: of(at.hp, 'max'),
    dt: of(at.hp, 'dt'),
    mt: of(at.hp, 'mt'),
    crew: of(s.crew, 'max'),
    passengers: of(s.passengers, 'max'),
    cargo: of(cargo, 'value') == null ? undefined : { value: of(cargo, 'value'), units: of(cargo, 'units') },
    price: of(at.price, 'value') ? `${String(of(at.price, 'value'))} ${String(of(at.price, 'denomination'))}` : undefined,
    speed: ways(at.movement),
    hover: of(at.movement, 'hover') === true ? true : undefined,
    pace: ways(of(at.travel, 'speeds')),
    actions: acts.stations === false && isObj(acts.thresholds) ? Object.values(acts.thresholds).slice(0, Number(acts.max) || 0) : undefined,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v != null && !(isObj(v) && !Object.keys(v).length)));
}

/** What a bastion facility's sheet counts, as a reply gives it. */
export function facilityNumbers(doc: Obj): Obj {
  const s = isObj(doc.system) ? doc.system : {};
  const of = (v: unknown, k: string): unknown => (isObj(v) ? v[k] : undefined);
  const all: Obj = {
    level: s.level,
    size: s.size,
    order: s.order,
    enlargeable: s.enlargeable,
    hirelings: of(s.hirelings, 'max'),
    defenders: of(s.defenders, 'max'),
    stock: of(of(s.trade, 'stock'), 'max'),
    creatures: of(of(s.trade, 'creatures'), 'max'),
    profit: of(s.trade, 'profit'),
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
}

/** The exporter's reading of a document, compact: activities with their
 * ids, effects, uses, advancement by item name. */
export function readingOf(doc: RecordDoc, names: ReadonlyMap<string, string>): Obj {
  const d = doc.data;
  const s = isObj(d.system) ? d.system : {};
  const out: Obj = { type: d.type };
  if (d.type === 'npc') return { ...out, ...creatureNumbers(d) };
  if (d.type === 'vehicle') return { ...out, ...vehicleNumbers(d) };
  if (doc.actor && trapKind(doc.actor)) out.sheet = trapNumbers(doc.actor);
  if (d.type === 'facility') Object.assign(out, facilityNumbers(d));
  if (isObj(s.type)) {
    const t = pruneDefaults(s.type);
    if (!empty(t)) out.subtype = t;
  }
  // Its own damage, bonus and armor too: an activity that deals the weapon's
  // dice as another type needs to know them.
  if (typeof s.quantity === 'number' && s.quantity > 1) out.quantity = s.quantity;
  for (const k of ['uses', 'damage', 'magicalBonus', 'armor', 'attunement', 'activation', 'range', 'target', 'duration', 'properties', 'identifier', ...(doc.actor?.type === 'vehicle' ? ['hp', 'crew', 'cover', 'speed'] : [])]) {
    const v = pruneDefaults(s[k], k);
    if (!empty(v)) out[k] = v;
  }
  const acts: Obj[] = [];
  for (const a of Object.values(isObj(s.activities) ? s.activities : {})) {
    if (!isObj(a)) continue;
    const { _id, ...rest } = pruneDefaults(a) as Obj;
    // A cast without an override takes the spell's own casting time, whatever stands here.
    if (a.type === 'cast' && isObj(a.activation) && !a.activation.override) delete rest.activation;
    if (a.type === 'cast' && isObj(rest.spell)) rest.spell = namedSpell(rest.spell, names);
    acts.push({ id: a._id, ...rest });
  }
  out.activities = acts;
  const effects = Array.isArray(d.effects) ? d.effects.filter(isObj) : [];
  if (effects.length)
    out.effects = effects.map((e) =>
      pruneDefaults({
        id: e._id,
        name: e.name,
        statuses: e.statuses,
        changes: isObj(e.system) ? e.system.changes : e.changes,
        duration: e.duration,
        transfer: e.transfer,
        ...(e.disabled === true ? { disabled: true } : {}),
      }),
    );
  const adv = isObj(s.advancement) ? Object.values(s.advancement) : Array.isArray(s.advancement) ? s.advancement : [];
  if (adv.length)
    out.advancement = adv.filter(isObj).map((a) => advancementLine(a, names));
  return out;
}

/** The spells a class's or subclass's document puts on the sheet, a line for each level: "level 7: fear, 1 use per long rest without a slot". */
export function grantedSpells(doc: RecordDoc | undefined, names: ReadonlyMap<string, string>): string[] {
  const s = doc && isObj(doc.data.system) ? doc.data.system : {};
  const adv = isObj(s.advancement) ? Object.values(s.advancement).filter(isObj) : [];
  return adv.flatMap((a) => {
    const c = isObj(a.configuration) ? a.configuration : {};
    if (a.type !== 'ItemGrant' || !isObj(c.spell)) return [];
    const spells = (Array.isArray(c.items) ? c.items : []).filter(isObj).map((x) => {
      const uuid = String(x.uuid ?? '');
      return /^@spell\[([^|\]]+)/.exec(uuid)?.[1] ?? names.get(uuid.split('.').pop() ?? '') ?? uuid;
    });
    const uses = isObj(c.spell.uses) ? c.spell.uses : {};
    const per: Record<string, string> = { sr: 'short rest', lr: 'long rest', day: 'day' };
    return spells.length ? [`level ${String(a.level ?? '?')}: ${spells.join(', ')}${uses.max ? `, ${String(uses.max)} free use${uses.max === '1' ? '' : 's'} per ${per[String(uses.per)] ?? String(uses.per)}` : ''}`] : [];
  });
}

function advancementLine(a: Obj, names: ReadonlyMap<string, string>): string {
  const c = isObj(a.configuration) ? a.configuration : {};
  const items = [...(Array.isArray(c.items) ? c.items : []), ...(Array.isArray(c.pool) ? c.pool : [])];
  const uuids = items.filter(isObj).map((x) => String(x.uuid ?? ''));
  const what = uuids.length
    ? uuids.map((u) => names.get(u.split('.').pop() ?? '') ?? u.split('.').slice(-1)[0]).join(', ')
    : JSON.stringify(pruneDefaults(c)).slice(0, 200);
  const level = a.level !== undefined ? ` @${String(a.level)}` : '';
  const title = typeof a.title === 'string' && a.title ? ` ${a.title}` : '';
  return `${String(a.type)}${level}${title}: ${what}`;
}
