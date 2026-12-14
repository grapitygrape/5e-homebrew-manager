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
 *   - Pure; takes `toObject()` data from both sides.
 *   - Values are normalised before comparing ("60" and 60 agree; an empty
 *     string and null agree), so only real differences count.
 */

type Raw = Record<string, unknown>;
const o = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const norm = (v: unknown): string =>
  v == null || v === '' ? '' : String(v).toLowerCase();
const sortedList = (v: unknown): string =>
  Array.isArray(v) ? [...v].map(String).sort().join(',') : norm(v);

function part(p: unknown): string {
  const x = o(p);
  if (o(x.custom).enabled) return `custom ${norm(o(x.custom).formula)}`;
  const sc = o(x.scaling);
  const scaling = sc.mode ? ` +${sc.number ?? 1}/${sc.mode}` : '';
  return `${x.number ?? ''}d${x.denomination ?? ''}${x.bonus ? `+${norm(x.bonus)}` : ''} ${sortedList(x.types)}${scaling}`;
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
  if (a.type === 'attack') out.attack = norm(o(o(o(a.attack).type)).value);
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
    sortedList(
      ((d.effects as Raw[]) ?? []).flatMap(
        (e) => (e.statuses as string[]) ?? [],
      ),
    );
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
 * data, and every advancement by type and level. Granted items compare by the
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
      const lvl = adv.level ?? '';
      let k = `${adv.type}@${lvl}`;
      let v = '';
      switch (adv.type) {
        case 'ItemGrant':
          v = ((c.items as Raw[]) ?? [])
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
                ...((c.choices as Raw[]) ?? []).flatMap(
                  (ch) => (ch.pool as string[]) ?? [],
                ),
              ][0] ?? '';
            k += `:${norm(adv.classRestriction)}:${first.split(':')[0]}`;
          }
          v = `${sortedList(c.grants)} | ${((c.choices as Raw[]) ?? [])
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
            for (const i of (o(adv.configuration).items as Raw[]) ?? [])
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
 * condition immunities; languages and telepathy; initiative and legendary
 * actions.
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
  for (const m of MOVES) same(`speed.${m}`, `attributes.movement.${m}`, num);
  same('hover', 'attributes.movement.hover', (v) => String(!!v));
  for (const x of SENSES)
    same(`senses.${x}`, `attributes.senses.ranges.${x}`, num);
  for (const t of ['di', 'dr', 'dv', 'ci'])
    same(t, `traits.${t}.value`, sortedList);
  same('languages', 'traits.languages.value', sortedList);
  same('telepathy', 'traits.languages.communication.telepathy.value', num);
  same('initiative', 'attributes.init.bonus', (v) =>
    norm(v).replace(/\s+/g, ''),
  );
  same('legendary', 'resources.legact.max', (v) => num(v ?? 0));
  same('legendaryResistance', 'resources.legres.max', (v) => num(v ?? 0));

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
  if (attack) out.attack = norm(o(o(attack.attack).type).value);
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
