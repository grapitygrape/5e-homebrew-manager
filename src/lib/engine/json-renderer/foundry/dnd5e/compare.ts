// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/compare.ts — how close an exported document is to a reference.
 *
 * INTENT
 *   The exporter's quality bar is the official compendia, so it needs a
 *   measure: for each field that changes how a document plays (level, range,
 *   area, duration, components, each activity's rolls and saves, the
 *   conditions it applies) do ours and the reference agree? `compareSpells`
 *   pairs documents by name and tallies disagreements per field, which says
 *   where the exporter is weakest. Descriptions and art aren't compared.
 *
 * REUSE NOTES
 *   - Pure; takes `toObject()` data from both sides. Effect keys dnd5e 6
 *     renamed compare by their new name (`shimKey`, side-data.ts).
 *   - Values are normalised before comparing ("60" and 60 agree; an empty
 *     string and null agree), so only real differences count.
 */
import { shimKey } from './side-data.ts';

type Raw = Record<string, unknown>;
const o = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
/** A list field, also when a pack stored it as an object keyed "0", "1"… */
const list = (v: unknown): Raw[] =>
  Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : [];

/** A container's capacity in dnd5e 6's shape (`weight`, `volume`,
 * `count`) or the older one (`type` and `value`), as "weight:30". */
const capacityOf = (v: unknown): string => {
  const c = o(v);
  if (c.type)
    return c.value == null
      ? ''
      : `${c.type === 'items' ? 'count' : String(c.type)}:${String(c.value)}`;
  const weight = o(c.weight).value;
  const volume = o(c.volume).value;
  return [
    weight != null ? `weight:${String(weight)}` : '',
    volume != null ? `volume:${String(volume)}` : '',
    c.count != null ? `count:${String(c.count)}` : '',
  ]
    .filter(Boolean)
    .join(',');
};
const norm = (v: unknown): string =>
  v == null || v === '' ? '' : String(v).toLowerCase();
const sortedList = (v: unknown): string =>
  Array.isArray(v) ? [...v].map(String).sort().join(',') : norm(v);

function part(p: unknown): string {
  const x = o(p);
  if (o(x.custom).enabled) return `custom ${norm(o(x.custom).formula)}`;
  const sc = o(x.scaling);
  const scaling = sc.mode ? ` +${sc.number ?? 1}/${sc.mode}` : '';
  // A flat amount's missing die is 0 or null in the packs; dnd5e reads both
  // as none.
  return `${x.number || ''}d${x.denomination || ''}${x.bonus ? `+${norm(x.bonus)}` : ''} ${sortedList(x.types)}${scaling}`;
}

/** What dnd5e makes of a weapon's blank attack type, by weapon type
 * (`DND5E.weaponTypeMap`). */
const WEAPON_ATTACK: Record<string, string> = {
  simpleM: 'melee',
  martialM: 'melee',
  simpleR: 'ranged',
  martialR: 'ranged',
  siege: 'ranged',
};

/**
 * An attack's type as it plays: dnd5e fills a blank one when it prepares
 * the activity (from a weapon's type, else melee), so a blank and that
 * value are the same attack. The official packs write either.
 */
function attackKind(a: Raw, item?: Raw): string {
  const set = norm(o(o(a.attack).type).value);
  if (set) return set;
  const weapon =
    item?.type === 'weapon'
      ? WEAPON_ATTACK[String(o(o(item.system).type).value)]
      : undefined;
  return weapon ?? 'melee';
}

/** One activity as the things that make it play the same. */
function activityKey(a: Raw): Record<string, string> {
  const out: Record<string, string> = { type: norm(a.type) };
  const parts = o(a.damage).parts;
  if (Array.isArray(parts) && parts.length)
    out.damage = parts.map(part).join(' + ');
  if (a.type === 'save') {
    out.save = sortedList(o(a.save).ability);
    out.onSave = norm(o(a.damage).onSave);
  }
  if (a.type === 'attack') out.attack = attackKind(a);
  if (a.type === 'heal') out.healing = part(a.healing);
  return out;
}

/** Field → [ours, reference] for every field that disagrees, and how many fields were checked. */
export function compareSpell(
  ours: Raw,
  ref: Raw,
): { diffs: Record<string, [string, string]>; checked: number } {
  const a = o(ours.system);
  const b = o(ref.system);
  const fields: Record<string, (s: Raw) => string> = {
    level: (s) => norm(s.level),
    school: (s) => norm(s.school),
    'activation.type': (s) => norm(o(s.activation).type),
    'activation.value': (s) =>
      ['minute', 'hour', 'day'].includes(String(o(s.activation).type))
        ? norm(o(s.activation).value)
        : '',
    'range.units': (s) => norm(o(s.range).units),
    'range.value': (s) =>
      o(s.range).units === 'ft' || o(s.range).units === 'mi'
        ? norm(o(s.range).value)
        : '',
    'duration.units': (s) => norm(o(s.duration).units),
    'duration.value': (s) => norm(o(s.duration).value),
    'template.type': (s) => norm(o(o(s.target).template).type),
    'template.size': (s) =>
      o(o(s.target).template).type ? norm(o(o(s.target).template).size) : '',
    'affects.type': (s) => norm(o(o(s.target).affects).type),
    'affects.count': (s) => norm(o(o(s.target).affects).count),
    properties: (s) =>
      sortedList(
        (s.properties as unknown[] | undefined)?.filter((p) =>
          ['vocal', 'somatic', 'material', 'concentration', 'ritual'].includes(
            String(p),
          ),
        ),
      ),
    'materials.consumed': (s) => norm(Boolean(o(s.materials).consumed)),
    // Not compared: materials.cost. We record a component's price; the official packs leave it 0.
  };
  const out: Record<string, [string, string]> = {};
  let checked = Object.keys(fields).length + 2; // + activity types + conditions
  for (const [k, f] of Object.entries(fields)) {
    const x = f(a);
    const y = f(b);
    if (x !== y) out[k] = [x, y];
  }
  // Activities: compared by type, in order within a type.
  const acts = (s: Raw) =>
    Object.values(o(s.activities)).map((v) => activityKey(o(v)));
  const ax = acts(a);
  const bx = acts(b);
  const types = (l: Record<string, string>[]) =>
    l
      .map((x) => x.type)
      .sort()
      .join(',');
  if (types(ax) !== types(bx)) out['activities'] = [types(ax), types(bx)];
  for (const t of new Set([...ax, ...bx].map((x) => x.type))) {
    const xa = ax.filter((x) => x.type === t);
    const xb = bx.filter((x) => x.type === t);
    for (let i = 0; i < Math.min(xa.length, xb.length); i++)
      for (const k of new Set([...Object.keys(xa[i]), ...Object.keys(xb[i])])) {
        if (k === 'type') continue;
        checked++;
        if ((xa[i][k] ?? '') !== (xb[i][k] ?? ''))
          out[`${t}.${k}`] = [xa[i][k] ?? '', xb[i][k] ?? ''];
      }
  }
  const statuses = (d: Raw) =>
    sortedList(list(d.effects).flatMap((e) => (e.statuses as string[]) ?? []));
  if (statuses(ours) !== statuses(ref))
    out.conditions = [statuses(ours), statuses(ref)];
  return { diffs: out, checked };
}

export interface CompareReport {
  /** Documents paired by name. */
  compared: number;
  /** Ours with no reference of that name, and the reverse. */
  onlyOurs: string[];
  onlyReference: string[];
  /** Paired documents that agree on every compared field. */
  identical: number;
  /** Share of all compared fields that agree, 0–1. */
  agreement: number;
  /** Field → how many documents disagree on it, worst first. */
  byField: [string, number][];
  /** Every disagreement, per document. */
  diffs: { name: string; fields: Record<string, [string, string]> }[];
}

const key = (d: Raw): string =>
  String(d.name ?? '')
    .toLowerCase()
    .replace(/[’']/g, "'");

export function compareSpells(ours: Raw[], reference: Raw[]): CompareReport {
  return compareAll(ours, reference, key, compareSpell);
}

/** Pair documents by `pairKey` and tally what `compareOne` finds. */
function compareAll(
  ours: Raw[],
  reference: Raw[],
  pairKey: (d: Raw) => string,
  compareOne: (
    ours: Raw,
    ref: Raw,
  ) => { diffs: Record<string, [string, string]>; checked: number },
): CompareReport {
  const refs = new Map(reference.map((d) => [pairKey(d), d]));
  const mine = new Map(ours.map((d) => [pairKey(d), d]));
  const diffs: CompareReport['diffs'] = [];
  let identical = 0;
  let checked = 0;
  let disagree = 0;
  const tally = new Map<string, number>();
  for (const [k, d] of mine) {
    const r = refs.get(k);
    if (!r) continue;
    const { diffs: fields, checked: n } = compareOne(d, r);
    checked += n;
    disagree += Object.keys(fields).length;
    if (!Object.keys(fields).length) identical++;
    else diffs.push({ name: String(d.name), fields });
    for (const f of Object.keys(fields)) tally.set(f, (tally.get(f) ?? 0) + 1);
  }
  return {
    compared: [...mine.keys()].filter((k) => refs.has(k)).length,
    onlyOurs: [...mine.keys()].filter((k) => !refs.has(k)),
    onlyReference: [...refs.keys()].filter((k) => !mine.has(k)),
    identical,
    agreement: checked ? 1 - disagree / checked : 1,
    byField: [...tally.entries()].sort((x, y) => y[1] - x[1]),
    diffs,
  };
}

// --- Classes -----------------------------------------------------------------

const advList = (d: Raw): Raw[] => {
  const a = o(d.system).advancement;
  return (Array.isArray(a) ? a : Object.values(o(a))).map(o);
};

/** A document's id from a compendium UUID (`Compendium.pack.Item.<id>`). */
const uuidId = (uuid: unknown): string =>
  String(uuid ?? '')
    .split('.')
    .pop() ?? '';

/**
 * One class, subclass or class feature against the reference: the class
 * data (its starting equipment and wealth included), and every advancement by type and level. Granted items compare by the
 * names they point at (`names` looks up a UUID's document in its own set).
 */
export function compareClassDoc(
  ours: Raw,
  ref: Raw,
  names: { ours: Map<string, string>; ref: Map<string, string> },
): { diffs: Record<string, [string, string]>; checked: number } {
  const a = o(ours.system);
  const b = o(ref.system);
  const fields: Record<string, (s: Raw) => string> = {
    identifier: (s) => norm(s.identifier),
    classIdentifier: (s) => norm(s.classIdentifier),
    'hd.denomination': (s) => norm(o(s.hd).denomination),
    'primaryAbility.value': (s) => sortedList(o(s.primaryAbility).value),
    'primaryAbility.all': (s) =>
      o(s.primaryAbility).value ? norm(Boolean(o(s.primaryAbility).all)) : '',
    'spellcasting.progression': (s) =>
      norm(o(s.spellcasting).progression).replace(/^none$/, ''),
    'spellcasting.ability': (s) => norm(o(s.spellcasting).ability),
    'spellcasting.prepared': (s) =>
      norm(Boolean(o(o(s.spellcasting).preparation).formula)),
    'type.value': (s) => norm(o(s.type).value),
    'prerequisites.level': (s) => norm(o(s.prerequisites).level),
    startingEquipment: (s) => equipmentKey(s),
    wealth: (s) => norm(s.wealth).replace(/\s+/g, ''),
    // A feature's uses and what it does.
    'uses.max': (s) =>
      ours.type === 'feat' ? norm(o(s.uses).max).replace(/\s+/g, '') : '',
    'uses.recovery': (s) =>
      ours.type === 'feat'
        ? sortedList(list(o(s.uses).recovery).map((r) => r.period))
        : '',
    activities: (s) =>
      ours.type === 'feat'
        ? sortedList(Object.values(o(s.activities)).map((x) => o(x).type))
        : '',
  };
  const out: Record<string, [string, string]> = {};
  let checked = 0;
  for (const [k, f] of Object.entries(fields)) {
    const x = f(a);
    const y = f(b);
    if (!x && !y) continue;
    checked++;
    if (x !== y) out[k] = [x, y];
  }
  // Advancements, as one comparable line per (type, level, what it does).
  const lines = (d: Raw, lookup: Map<string, string>): Map<string, string> => {
    const m = new Map<string, string>();
    for (const adv of advList(d)) {
      const c = o(adv.configuration);
      // An ItemChoice has no level of its own: its first choice's.
      const lvl =
        adv.level ??
        (adv.type === 'ItemChoice'
          ? (Object.entries(o(c.choices)).find(([, x]) => o(x).count)?.[0] ??
            '')
          : '');
      let k = `${adv.type}@${lvl}`;
      let v = '';
      switch (adv.type) {
        case 'ItemGrant':
          v = list(c.items)
            .map((i) => (lookup.get(uuidId(o(i).uuid)) ?? '?').toLowerCase())
            .sort()
            .join(', ');
          break;
        case 'Trait':
          {
            // What kind of trait: the first key's prefix ("skills", "weapon").
            const first =
              [
                ...((c.grants as string[]) ?? []),
                ...list(c.choices).flatMap((ch) => (ch.pool as string[]) ?? []),
              ][0] ?? '';
            k += `:${norm(adv.classRestriction)}:${first.split(':')[0]}`;
          }
          v = `${sortedList(c.grants)} | ${list(c.choices)
            .map((ch) => `${ch.count}×${sortedList(ch.pool)}`)
            .join(' ')}`;
          break;
        case 'ScaleValue':
          k += `:${Object.entries(o(c.scale))
            .map(
              ([l, x]) =>
                `${l}=${o(x).value ?? `${o(x).number ?? ''}d${o(x).faces ?? ''}`}`,
            )
            .join(',')}`;
          v = norm(c.type === 'usage' ? 'number' : c.type);
          break;
        case 'AbilityScoreImprovement':
          v = `${c.points}/${c.cap}`;
          break;
        case 'ItemChoice': {
          // What it chooses from and how many at which levels (the pool
          // depends on what else the export holds).
          const r = o(c.restriction);
          const counts = Object.entries(o(c.choices))
            .filter(([, x]) => o(x).count)
            .map(([l, x]) => `${l}:${o(x).count}`)
            .join(',');
          v = `${norm(c.type)}|${norm(r.type)}|${norm(r.subtype)}|${norm(r.level)}|${sortedList(r.list)}|${counts}`;
          break;
        }
      }
      // Two of the same type at a level (a class's own and its multiclass traits) keep apart.
      while (m.has(k)) k += '+';
      m.set(k, v);
    }
    return m;
  };
  const la = lines(ours, names.ours);
  const lb = lines(ref, names.ref);
  for (const k of new Set([...la.keys(), ...lb.keys()])) {
    checked++;
    const x = la.get(k);
    const y = lb.get(k);
    if (x !== y) out[`adv ${k}`] = [x ?? '(none)', y ?? '(none)'];
  }
  return { diffs: out, checked };
}

/**
 * Classes, subclasses and their features against a reference compendium.
 * Classes and subclasses pair by type and name; a feature by its name and the
 * class or subclass whose advancement grants it.
 */
export function compareClasses(ours: Raw[], reference: Raw[]): CompareReport {
  const kinds = new Set(['class', 'subclass', 'feat']);
  const pairKeys = (docs: Raw[]) => {
    const owner = new Map<string, string>();
    for (const d of docs)
      if (d.type === 'class' || d.type === 'subclass')
        for (const adv of advList(d))
          if (adv.type === 'ItemGrant')
            for (const i of list(o(adv.configuration).items))
              owner.set(uuidId(o(i).uuid), key(d));
    // An option a choice offers belongs to the class, subclass or feature
    // whose choice it is.
    for (const d of docs)
      for (const adv of advList(d))
        if (adv.type === 'ItemChoice')
          for (const i of list(o(adv.configuration).pool))
            if (!owner.has(uuidId(o(i).uuid)))
              owner.set(uuidId(o(i).uuid), key(d));
    return (d: Raw) =>
      d.type === 'feat'
        ? `feat:${key(d)}:${owner.get(String(d._id)) ?? norm(o(d.system).requirements)}`
        : `${d.type}:${key(d)}`;
  };
  const names = {
    ours: new Map(ours.map((d) => [String(d._id), String(d.name)])),
    ref: new Map(reference.map((d) => [String(d._id), String(d.name)])),
  };
  const oursKey = pairKeys(ours);
  const refKey = pairKeys(reference);
  const tag = new Map<Raw, string>([
    ...ours.map((d) => [d, oursKey(d)] as [Raw, string]),
    ...reference.map((d) => [d, refKey(d)] as [Raw, string]),
  ]);
  return compareAll(
    ours.filter((d) => kinds.has(String(d.type))),
    reference.filter((d) => kinds.has(String(d.type))),
    (d) => tag.get(d) ?? '',
    (x, y) => compareClassDoc(x, y, names),
  );
}

// --- Creatures ---------------------------------------------------------------

const MOVES = ['walk', 'fly', 'swim', 'climb', 'burrow'];
const SENSES = ['darkvision', 'blindsight', 'tremorsense', 'truesight'];
const num = (v: unknown): string =>
  v == null || v === '' ? '' : String(Number(v));

/**
 * One NPC actor against the reference: size, type, alignment and CR; each
 * ability with its save proficiency; each skill either side is proficient
 * in; Armor Class (unless the reference works it out from armor items),
 * Hit Points and their formula; speeds and hover; senses; damage and
 * condition immunities; languages and telepathy; initiative, legendary
 * actions and the lair. Older documents (most of the 2014 pack) are read as
 * dnd5e migrates them.
 */
export function compareCreature(
  ours: Raw,
  ref: Raw,
): { diffs: Record<string, [string, string]>; checked: number } {
  const diffs: Record<string, [string, string]> = {};
  let checked = 0;
  const check = (field: string, a: string, b: string) => {
    checked++;
    if (a !== b) diffs[field] = [a, b];
  };
  const s = [o(ours.system), o(ref.system)];
  const at = (path: string) =>
    s.map((x) => path.split('.').reduce<unknown>((v, k) => o(v)[k], x)) as [
      unknown,
      unknown,
    ];
  const same = (field: string, path: string, f = norm) => {
    const [a, b] = at(path);
    check(field, f(a), f(b));
  };
  same('size', 'traits.size');
  same('type', 'details.type.value');
  same('subtype', 'details.type.subtype');
  same('swarm', 'details.type.swarm');
  same('alignment', 'details.alignment');
  same('cr', 'details.cr', num);
  for (const a of ['str', 'dex', 'con', 'int', 'wis', 'cha']) {
    same(`abilities.${a}`, `abilities.${a}.value`, num);
    same(`save.${a}`, `abilities.${a}.proficient`, (v) => num(v ?? 0));
  }
  const skills = new Set(
    s.flatMap((x) =>
      Object.entries(o(x.skills))
        .filter(([, v]) => Number(o(v).value) > 0)
        .map(([k]) => k),
    ),
  );
  for (const k of skills)
    same(`skill.${k}`, `skills.${k}.value`, (v) => num(v ?? 0));
  const [, refAc] = at('attributes.ac');
  if (o(refAc).calc !== 'default' || o(refAc).flat != null)
    same('ac', 'attributes.ac.flat', num);
  same('hp', 'attributes.hp.max', num);
  same('hp.formula', 'attributes.hp.formula', (v) =>
    norm(v).replace(/\s+/g, ''),
  );
  // No speed and a speed of 0 move the same.
  for (const m of MOVES)
    same(`speed.${m}`, `attributes.movement.${m}`, (v) =>
      num(v) === '0' ? '' : num(v),
    );
  same('hover', 'attributes.movement.hover', (v) => String(!!v));
  // Documents stored before dnd5e 5 (most of the 2014 pack) keep senses
  // beside `ranges` and telepathy in the custom languages; dnd5e moves
  // them on load.
  const legacy = (x: Raw) => o(o(x.attributes).senses);
  for (const x of SENSES) {
    const [a, b] = s.map((y) => o(legacy(y).ranges)[x] ?? legacy(y)[x]);
    const f = (v: unknown) => (num(v) === '0' ? '' : num(v));
    check(`senses.${x}`, f(a), f(b));
  }
  for (const t of ['di', 'dr', 'dv', 'ci'])
    same(t, `traits.${t}.value`, sortedList);
  same('languages', 'traits.languages.value', sortedList);
  const [ta, tb] = s.map((x) => {
    const l = o(o(x.traits).languages);
    const v = o(o(l.communication).telepathy).value;
    return v ?? /telepathy (\d+)/i.exec(String(l.custom ?? ''))?.[1];
  });
  check('telepathy', num(ta), num(tb));
  same('initiative', 'attributes.init.bonus', (v) =>
    norm(v).replace(/\s+/g, '').replace(/^0$/, ''),
  );
  same('legendary', 'resources.legact.max', (v) => num(v ?? 0));
  same('legendaryResistance', 'resources.legres.max', (v) => num(v ?? 0));
  same('lair', 'resources.lair.value', (v) => String(!!v));
  same('lair.initiative', 'resources.lair.initiative', num);

  // Its traits and actions, by name: what kind of item, what it does.
  const features = (d: Raw) =>
    new Map(
      (Array.isArray(d.items) ? d.items : [])
        .map(o)
        .filter((i) => i.type === 'feat' || i.type === 'weapon')
        .map((i) => [key(i), i] as const),
    );
  const [mine, theirs] = [features(ours), features(ref)];
  const lists: Record<string, [string[], string[]]> = {};
  const itemCheck = (field: string, name: string, a: string, b: string) => {
    checked++;
    if (a === b) return;
    const l = (lists[field] ??= [[], []]);
    l[0].push(`${name}: ${a}`);
    l[1].push(`${name}: ${b}`);
  };
  for (const [k, i] of mine) {
    const j = theirs.get(k);
    if (!j) continue;
    const ka = featureKey(i);
    const kb = featureKey(j);
    for (const f of Object.keys({ ...ka, ...kb }))
      itemCheck(`item.${f}`, String(i.name), ka[f] ?? '', kb[f] ?? '');
  }
  const missing = [...theirs.keys()].filter((k) => !mine.has(k)).sort();
  const extra = [...mine.keys()].filter((k) => !theirs.has(k)).sort();
  check('items.missing', '', missing.join(', '));
  check('items.extra', extra.join(', '), '');
  for (const [f, [a, b]] of Object.entries(lists))
    diffs[f] = [a.join('; '), b.join('; ')];
  return { diffs, checked };
}

/** A trait's or action's item as what makes it play the same. */
function featureKey(i: Raw): Record<string, string> {
  const sys = o(i.system);
  const acts = Object.values(o(sys.activities)).map(o);
  const out: Record<string, string> = {
    type: norm(i.type),
    activities: acts
      .map((a) => norm(a.type))
      .sort()
      .join(','),
  };
  const first = acts[0];
  if (first) {
    const act = o(first.activation);
    out.activation = `${norm(act.type)}${act.type === 'legendary' ? num(act.value ?? 1) : ''}`;
  }
  const base = o(o(sys.damage).base);
  const damage = [
    ...(i.type === 'weapon' && base.denomination ? [part(base)] : []),
    ...acts.flatMap((a) =>
      Array.isArray(o(a.damage).parts)
        ? (o(a.damage).parts as unknown[]).map(part)
        : [],
    ),
  ];
  if (damage.length) out.damage = damage.join(' + ');
  const save = acts.find((a) => a.type === 'save');
  if (save) {
    out.save = sortedList(o(save.save).ability);
    out.onSave = norm(o(save.damage).onSave);
  }
  const casts = acts.filter((a) => a.type === 'cast');
  if (casts.length)
    out.casts = casts
      .map((a) => {
        const sp = o(a.spell);
        const u = o(a.uses);
        return `${String(sp.uuid ?? '')
          .split('.')
          .pop()}@${num(sp.level)}${u.max ? ` ${norm(u.max)}/day` : ''}`;
      })
      .sort()
      .join(', ');
  const attack = acts.find((a) => a.type === 'attack');
  if (attack) out.attack = attackKind(attack, i);
  const uses = o(sys.uses);
  const rec = (Array.isArray(uses.recovery) ? uses.recovery : []).map(o)[0];
  if (uses.max || rec)
    out.uses = `${norm(uses.max)}/${norm(rec?.period)}${rec?.formula ? ` ${norm(rec.formula)}` : ''}`;
  return out;
}

/** NPC actors against a reference compendium, paired by name. */
export function compareCreatures(ours: Raw[], reference: Raw[]): CompareReport {
  return compareAll(
    ours,
    reference.filter((d) => d.type === 'npc'),
    key,
    compareCreature,
  );
}

// --- Items -------------------------------------------------------------------

const COINS: Record<string, number> = {
  pp: 1000,
  gp: 100,
  ep: 50,
  sp: 10,
  cp: 1,
};

/** A price in copper pieces, so 15 gp and 150 sp agree. */
const priceCp = (p: unknown): string => {
  const x = o(p);
  const v =
    Number(x.value ?? 0) * (COINS[String(x.denomination ?? 'gp')] ?? 100);
  return v ? String(Math.round(v)) : '';
};

const dmg = (p: unknown): string => {
  const x = o(p);
  return x.denomination
    ? `${x.number ?? ''}d${x.denomination}${x.bonus ? `+${norm(x.bonus)}` : ''} ${sortedList(x.types)}`.trim()
    : '';
};

/**
 * One item against the reference: its type, what it costs and weighs, its
 * rarity, attunement and properties, a weapon's damage, range and mastery,
 * armor's AC, charges, a container's capacity, its activities by type, and
 * what its effects change.
 */
export function compareItem(
  ours: Raw,
  ref: Raw,
): { diffs: Record<string, [string, string]>; checked: number } {
  const fields: Record<string, (d: Raw, s: Raw) => string> = {
    type: (d) => norm(d.type),
    'type.value': (_, s) => norm(o(s.type).value),
    'type.baseItem': (_, s) => norm(o(s.type).baseItem),
    rarity: (_, s) => norm(s.rarity),
    attunement: (_, s) => norm(s.attunement),
    price: (_, s) => priceCp(s.price),
    weight: (_, s) => norm(o(s.weight).value || ''),
    properties: (_, s) => sortedList(s.properties),
    magicalBonus: (_, s) => norm(s.magicalBonus ?? o(s.armor).magicalBonus),
    'uses.max': (_, s) => norm(o(s.uses).max),
    'uses.recovery': (_, s) =>
      sortedList(
        (Array.isArray(o(s.uses).recovery)
          ? (o(s.uses).recovery as Raw[])
          : []
        ).map((x) =>
          `${norm(x.period)} ${norm(x.formula).replace(/\s+/g, '')}`.trim(),
        ),
      ),
  };
  const weapon: typeof fields = {
    'damage.base': (_, s) => dmg(o(s.damage).base),
    // Left out, dnd5e rolls a versatile weapon's die one size up.
    'damage.versatile': (_, s) => {
      const v = o(o(s.damage).versatile);
      const base = o(o(s.damage).base);
      const props = Array.isArray(s.properties) ? s.properties : [];
      const die = v.denomination
        ? Number(v.denomination)
        : props.includes('ver') && base.denomination
          ? Number(base.denomination) + 2
          : 0;
      return die ? `d${die}` : '';
    },
    'range.value': (_, s) => norm(o(s.range).value),
    'range.long': (_, s) => norm(o(s.range).long),
    mastery: (_, s) => norm(s.mastery),
    ammunition: (_, s) => norm(o(s.ammunition).type),
  };
  const armor: typeof fields = {
    'armor.value': (_, s) => norm(o(s.armor).value),
    'armor.dex': (_, s) => norm(o(s.armor).dex),
    strength: (_, s) => norm(s.strength),
  };
  const container: typeof fields = {
    capacity: (_, s) => capacityOf(s.capacity),
  };
  const a = o(ours.system);
  const b = o(ref.system);
  const all = {
    ...fields,
    ...(ours.type === 'weapon' || ref.type === 'weapon' ? weapon : {}),
    ...(o(a.armor).value || o(b.armor).value ? armor : {}),
    ...(ours.type === 'container' || ref.type === 'container' ? container : {}),
  };
  const out: Record<string, [string, string]> = {};
  for (const [k, f] of Object.entries(all)) {
    const x = f(ours, a);
    const y = f(ref, b);
    if (x !== y) out[k] = [x, y];
  }
  const types = (s: Raw) =>
    Object.values(o(s.activities))
      .map((v) => norm(o(v).type))
      .sort()
      .join(',');
  if (types(a) !== types(b)) out.activities = [types(a), types(b)];
  if (effectsKey(ours) !== effectsKey(ref))
    out.effects = [effectsKey(ours), effectsKey(ref)];
  return { diffs: out, checked: Object.keys(all).length + 2 };
}

/** Items against a reference compendium, paired by name. */
export function compareItems(ours: Raw[], reference: Raw[]): CompareReport {
  const ITEM_TYPES = [
    'weapon',
    'equipment',
    'consumable',
    'tool',
    'container',
    'loot',
  ];
  return compareAll(
    ours,
    reference.filter((d) => ITEM_TYPES.includes(String(d.type))),
    key,
    compareItem,
  );
}

/** Advancement of one type, as a list (dnd5e keeps a map; the compendia a list). */
const advancementOf = (s: Raw, type: string): Raw[] =>
  (Array.isArray(s.advancement)
    ? (s.advancement as Raw[])
    : Object.values(o(s.advancement)).map(o)
  ).filter((a) => a.type === type);

/** Ability score increases: points, the most on one, what's locked or fixed, the maximum. */
const asiKey = (s: Raw): string =>
  advancementOf(s, 'AbilityScoreImprovement')
    .map((a) => {
      const c = o(a.configuration);
      const fixed = Object.entries(o(c.fixed))
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}${v}`)
        .sort();
      // With nothing to spend, the cap means nothing.
      const cap = Number(c.points) ? norm(c.cap) : '';
      return `${norm(c.points)}/${cap} fixed:${fixed} locked:${sortedList(c.locked)} max:${norm(c.max)}`;
    })
    .join('|');

/** Every Trait's grants, or its choices, across advancements (how they're split varies). */
/** Spells granted or chosen: each spell ItemGrant by level, how many and
 * their uses; each spell ItemChoice by its counts, level, lists, schools
 * and uses. Empty when neither side has any. */
const spellAdvKey = (s: Raw): string => {
  const uses = (c: Raw) => {
    const u = o(o(c.spell).uses);
    return `${norm(u.max)}/${norm(u.per)}`;
  };
  // A grant of spells: its items are in a spell compendium (dnd5e's 2014
  // compendium gives every grant a spell configuration).
  const spellItems = (c: Raw) =>
    list(c.items).filter((i) =>
      /^Compendium\.[^.]+\.[^.]*spells[^.]*\./i.test(String(o(i).uuid)),
    );
  const grants = advancementOf(s, 'ItemGrant')
    .filter((a) => spellItems(o(a.configuration)).length)
    .map((a) => {
      const c = o(a.configuration);
      return `grant@${norm(a.level)}:${spellItems(c).length}:${uses(c)}`;
    });
  const choices = advancementOf(s, 'ItemChoice')
    .filter((a) => o(a.configuration).type === 'spell')
    .map((a) => {
      const c = o(a.configuration);
      const r = o(c.restriction);
      const counts = Object.entries(o(c.choices))
        .filter(([, x]) => o(x).count)
        .map(([l, x]) => `${l}:${o(x).count}`)
        .join(',');
      return `choice@${counts}:${norm(r.level)}:${sortedList(r.list)}:${sortedList(r.school)}:${uses(c)}`;
    });
  return [...grants, ...choices].sort().join(' ');
};

const traitKey = (s: Raw, part: 'grants' | 'choices'): string =>
  advancementOf(s, 'Trait')
    .flatMap((a) => {
      const c = o(a.configuration);
      return part === 'grants'
        ? ((c.grants as unknown[]) ?? []).map(String)
        : ((c.choices as unknown[]) ?? []).map(
            (x) => `${norm(o(x).count)}[${sortedList(o(x).pool)}]`,
          );
    })
    .sort()
    .join(',');

/** What an item's effects change, as "key=value" (conditions by status). */
const effectsKey = (d: Raw): string =>
  list(d.effects)
    .flatMap((e) => {
      const changes = (o(e.system).changes ?? e.changes ?? []) as Raw[];
      // A key dnd5e 6 renamed is read by its new name, as dnd5e applies it
      // (`system.bonuses.msak.attack` is `system.rolls.attack.msak.bonus`);
      // senses and speeds then compare without dnd5e 6's nesting
      // ("senses.ranges.darkvision"). "+2" and 2 are the same change.
      return changes.map((c) => {
        const key = norm(shimKey(String(c.key ?? ''))?.key ?? c.key)
          .replace('.senses.ranges.', '.senses.')
          .replace('.movement.speeds.', '.movement.');
        // What an enchantment puts in the item's description is the document's
        // own text (the reference embeds itself there): only whether it adds
        // to the item's or takes its place is a difference.
        const value = norm(c.value);
        if (e.type === 'enchantment' && key === 'system.description.value')
          return `${key}=${value.includes('{}') ? '{}' : ''}text`;
        return `${key}=${value.replace(/^\+/, '')}`;
      });
    })
    .sort()
    .join(',');

const activityTypes = (s: Raw): string =>
  Object.values(o(s.activities))
    .map((v) => norm(o(v).type))
    .sort()
    .join(',');

function compareFields(
  ours: Raw,
  ref: Raw,
  fields: Record<string, (d: Raw, s: Raw) => string>,
): { diffs: Record<string, [string, string]>; checked: number } {
  const out: Record<string, [string, string]> = {};
  for (const [k, f] of Object.entries(fields)) {
    const x = f(ours, o(ours.system));
    const y = f(ref, o(ref.system));
    if (x !== y) out[k] = [x, y];
  }
  return { diffs: out, checked: Object.keys(fields).length };
}

/**
 * One feat against the reference: its category, prerequisites, ability
 * score increase, proficiencies, uses, activities by type and what its
 * effects change.
 */
export function compareFeat(ours: Raw, ref: Raw) {
  return compareFields(ours, ref, {
    'type.value': (_, s) => norm(o(s.type).value),
    'type.subtype': (_, s) => norm(o(s.type).subtype),
    'prerequisites.level': (_, s) => norm(o(s.prerequisites).level),
    'prerequisites.repeatable': (_, s) =>
      String(!!o(s.prerequisites).repeatable),
    'prerequisites.items': (_, s) => sortedList(o(s.prerequisites).items),
    requirements: (_, s) => requirementsKey(s.requirements),
    'advancement.asi': (_, s) => asiKey(s),
    'advancement.trait.grants': (_, s) => traitKey(s, 'grants'),
    'advancement.trait.choices': (_, s) => traitKey(s, 'choices'),
    'uses.max': (_, s) => norm(o(s.uses).max),
    activities: (_, s) => activityTypes(s),
    effects: (d) => effectsKey(d),
    'advancement.spells': (_, s) => spellAdvKey(s),
  });
}

export function compareFeats(ours: Raw[], reference: Raw[]): CompareReport {
  return compareAll(
    ours,
    reference.filter((d) => d.type === 'feat'),
    key,
    compareFeat,
  );
}

/** A feat's requirements without a class's level ("Warlock 5, Pact of the
 * Blade" is "warlock, pact of the blade"): the level is the prerequisite
 * level, compared on its own, and the export names only the class. */
const CLASS_LEVEL =
  /\b(artificer|barbarian|bard|cleric|druid|fighter|monk|paladin|ranger|rogue|sorcerer|warlock|wizard) \d+\b/g;
const requirementsKey = (v: unknown): string =>
  norm(v).replace(CLASS_LEVEL, '$1');

/** A starting equipment entry list without its groups, as "type:count:key". */
const equipmentKey = (s: Raw): string =>
  list(s.startingEquipment)
    .filter((e) => e.type !== 'AND' && e.type !== 'OR')
    // A linked item by its id: the same item may sit in the system's
    // compendium or a module's.
    .map((e) => {
      const k = e.type === 'linked' ? String(e.key).split('.').pop() : e.key;
      return `${norm(e.type)}:${norm(e.count)}:${norm(k)}`;
    })
    .sort()
    .join(',');

/**
 * One background against the reference: its ability score increase,
 * proficiencies, the items it grants (its feat), its starting equipment and
 * the coin offered instead.
 */
/** Documents' names by id, so a grant of a side's own document compares by name. */
const namesById = (docs: Raw[]) =>
  new Map(docs.map((d) => [String(d._id), key(d)]));

/** What a document's ItemGrants grant: names for its side's own documents, else UUIDs. */
const grantsKey = (s: Raw, byId = new Map<string, string>()): string =>
  advancementOf(s, 'ItemGrant')
    .flatMap((a) =>
      list(o(a.configuration).items).map((i) => {
        const uuid = String(o(i).uuid);
        // "Compendium.dnd5e.spells.Item.<id>" is "Compendium.dnd5e.spells.<id>".
        return (
          byId.get(uuid.split('.').pop() ?? '') ??
          uuid.replace(/^(Compendium\.[^.]+\.[^.]+)\.Item\./, '$1.')
        );
      }),
    )
    .sort()
    .join(',');

export function compareBackground(
  ours: Raw,
  ref: Raw,
  names: { ours?: Map<string, string>; ref?: Map<string, string> } = {},
) {
  const out = compareFields(ours, ref, {
    'advancement.asi': (_, s) => asiKey(s),
    'advancement.trait.grants': (_, s) => traitKey(s, 'grants'),
    'advancement.trait.choices': (_, s) => traitKey(s, 'choices'),
    startingEquipment: (_, s) => equipmentKey(s),
    wealth: (_, s) => norm(s.wealth),
  });
  const x = grantsKey(o(ours.system), names.ours);
  const y = grantsKey(o(ref.system), names.ref);
  if (x !== y) out.diffs['advancement.grants'] = [x, y];
  return { diffs: out.diffs, checked: out.checked + 1 };
}

/** Backgrounds, paired by name; a 2014 background's feature compares by name. */
export function compareBackgrounds(
  ours: Raw[],
  reference: Raw[],
): CompareReport {
  const names = { ours: namesById(ours), ref: namesById(reference) };
  return compareAll(
    ours.filter((d) => d.type === 'background'),
    reference.filter((d) => d.type === 'background'),
    key,
    (a, b) => compareBackground(a, b, names),
  );
}

/** A species' speeds and senses: dnd5e 6 nests them, older documents don't. */
const raceSpeed = (s: Raw, mode: string): string => {
  const m = o(s.movement);
  return norm(o(m.speeds)[mode] ?? m[mode]);
};
const raceSense = (s: Raw, sense: string): string => {
  const x = o(s.senses);
  return norm(o(x.ranges)[sense] ?? x[sense]);
};

/**
 * Species against a reference compendium, paired by name: size, speeds,
 * senses, creature type, ability scores, proficiencies, and the traits it
 * grants by name (each side's own trait documents); and each trait as a
 * feat (`compareFeat`: its uses, activities and effects).
 */
export function compareRaces(ours: Raw[], reference: Raw[]): CompareReport {
  const ourNames = namesById(ours);
  const refNames = namesById(reference);
  const granted = grantsKey;
  const fields: Record<string, (s: Raw) => string> = {
    sizes: (s) =>
      sortedList(o(advancementOf(s, 'Size')[0]?.configuration).sizes),
    'type.value': (s) => norm(o(s.type).value),
    ...Object.fromEntries(
      ['walk', 'fly', 'swim', 'climb', 'burrow'].map((m) => [
        `movement.${m}`,
        (s: Raw) => raceSpeed(s, m),
      ]),
    ),
    darkvision: (s) => raceSense(s, 'darkvision'),
    'advancement.asi': (s) => asiKey(s),
    'advancement.trait.grants': (s) => traitKey(s, 'grants'),
    'advancement.trait.choices': (s) => traitKey(s, 'choices'),
    'advancement.spells': (s) => spellAdvKey(s),
    // The character levels it grants items at ("0,5": Draconic Flight
    // comes at 5).
    'advancement.grantLevels': (s) =>
      sortedList([
        ...new Set(
          advancementOf(s, 'ItemGrant').map((a) => Number(a.level ?? 0)),
        ),
      ]),
  };
  // The site names a subrace "Dwarf (Hill)"; dnd5e's 2014 compendium "Hill Dwarf".
  const pairKey = (d: Raw) =>
    key(d).replace(/^([^(;]+?) \(([^);]+)\)$/, '$2 $1');
  // Species and their traits (feats of type "race"), each its own way.
  const kept = (d: Raw) =>
    d.type === 'race' ||
    (d.type === 'feat' && o(o(d.system).type).value === 'race');
  return compareAll(
    ours.filter(kept),
    reference.filter(kept),
    pairKey,
    (a, b) => {
      if (a.type !== 'race' || b.type !== 'race') return compareFeat(a, b);
      const out = compareFields(a, b, {
        ...Object.fromEntries(
          Object.entries(fields).map(([k, f]) => [k, (_: Raw, s: Raw) => f(s)]),
        ),
      });
      const x = granted(o(a.system), ourNames);
      const y = granted(o(b.system), refNames);
      if (x !== y) out.diffs['advancement.traits'] = [x, y];
      return { diffs: out.diffs, checked: out.checked + 1 };
    },
  );
}

// --- Roll tables and journals ------------------------------------------------

/** Description text as it reads: links, rule references and rolls by their
 * words, tags dropped, quotes and dashes plain. */
const plainHtml = (v: unknown): string =>
  String(v ?? '')
    .replace(
      /&amp;Reference\[([^\]\s]+)[^\]]*\](?:\{([^}]*)\})?/g,
      (_, n, t) => t ?? n,
    )
    .replace(/@UUID\[[^\]]*\](?:\{([^}]*)\})?/g, '$1')
    .replace(/\[\[\/damage ([^\]\s]+)(?: type=(\w+))?[^\]]*\]\]/g, (_, r, t) =>
      t ? `${r} ${t}` : r,
    )
    .replace(
      /\[\[\/\w+ ([^\]\s#]+)[^\]]*\]\](?:\{([^}]*)\})?/g,
      (_, r, t) => t ?? r,
    )
    .replace(/<\/?(?:p|li|ul|ol|table|tr|td|th|br|h\d)\b[^>]*>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const resultsOf = (d: Raw): Raw[] =>
  (Array.isArray(d.results) ? d.results : []).map(o);

/**
 * Roll tables against a reference, paired by name (the site's "Section;
 * Caption" names by their caption): the formula, each result's range and
 * kind, and the results' text.
 */
export function compareTables(ours: Raw[], reference: Raw[]): CompareReport {
  // A table inside a record is named after it ("Iron Flask"); the
  // reference may add what it holds ("Iron Flask Contents").
  const short = (d: Raw) => key(d).split('; ').pop() ?? '';
  const mine = [...new Set(ours.map(short))].sort(
    (x, y) => y.length - x.length,
  );
  const pairKey = (d: Raw) => {
    const k = short(d);
    return mine.includes(k)
      ? k
      : (mine.find((m) => k.startsWith(`${m} `)) ?? k);
  };
  return compareAll(ours, reference, pairKey, (a, b) =>
    compareFields(a, b, {
      formula: (d) => norm(d.formula).replace(/\s/g, ''),
      results: (d) => String(resultsOf(d).length),
      ranges: (d) =>
        resultsOf(d)
          .map((r) => (Array.isArray(r.range) ? r.range.join('-') : ''))
          .join(','),
      'results.type': (d) =>
        resultsOf(d)
          .map((r) => norm(r.type))
          .join(','),
      'results.text': (d) =>
        resultsOf(d)
          .map((r) => plainHtml(r.type === 'document' ? r.name : r.description))
          .join(' / '),
      replacement: (d) => String(d.replacement !== false),
    }),
  );
}

const pagesOf = (docs: Raw[]): Raw[] =>
  docs.flatMap((d) =>
    (Array.isArray(d.pages) ? d.pages : []).map((p) => ({
      ...o(p),
      entry: d.name,
    })),
  );

/**
 * Journal pages against a reference, paired by name across every entry
 * (a condition's page wherever either side files it): the page type, the
 * rule type, and the text as it reads.
 */
export function compareJournalPages(
  ours: Raw[],
  reference: Raw[],
): CompareReport {
  return compareAll(pagesOf(ours), pagesOf(reference), key, (a, b) =>
    compareFields(a, b, {
      type: (d) => norm(d.type),
      'system.type': (_, s) => norm(s.type),
      text: (d) => plainHtml(o(d.text).content),
    }),
  );
}
