// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/variant-side-data.ts — Foundry side data for a generic
 * magic variant, put on the item it enchants.
 *
 * INTENT
 *   A variant ("a flame-wreathed blade any sword can become") is written as
 *   a document that enchants a real weapon or armor (`magic-variant.ts`).
 *   Side data for it, a file's own or the LLM intake's, was written for the
 *   import tool, which gives it to every specific item made from the
 *   variant: it describes the enchanted item, not the document that
 *   enchants. Put on the document itself it replaced the enchant activity
 *   and the enchantment, and what it added worked for whoever held the
 *   document and never reached a weapon.
 *
 * RULES
 *   - Our enchant activity and enchantment stay. `side-data.ts`'s
 *     `applySideData` runs, with all its rules (`_merge`, ids, old shapes),
 *     on the enchanted item as far as the variant says what it is; what comes
 *     out goes where dnd5e keeps it:
 *     - activities: riders of the enchantment, which dnd5e copies onto the
 *       item it's applied to (`EnchantmentData#collectRiders`), with the
 *       effects they apply. Whoever isn't attuned can't use them, unless the
 *       side data says who can. A weapon's plain attack ("type": "attack",
 *       nothing more) is left out: the enchanted weapon has its own.
 *     - effects no activity applies: rider effects. One an activity applies
 *       isn't also always on (`transfer`), as dnd5e itself has it.
 *     - system fields: changes the enchantment makes, in place of ours for
 *       the same field; and on the document, which shows what it makes.
 *       What each item has for itself (how many, equipped, attuned) is noted.
 *     - `img` and `entries`: both on the document and as changes.
 *   - An enchant activity in the side data that can't be used on a magic item
 *     (no `restrictions.allowMagical`, no `enchant.self`) is the creator's
 *     own version of ours: it can't be a power of the enchanted item, which
 *     is magical by then. Its fields, its enchantment's changes and the
 *     riders it lists win over ours; what it doesn't list stays on the
 *     document. More of its enchantments ("+1", "+2") are more choices.
 *   - An enchantment nothing applies is changes for ours.
 *   - Uses read from the text only are dropped when an activity of the side
 *     data counts the same uses itself and none spends the item's.
 *
 * REUSE NOTES
 *   - Mutates the document it's given. `apply` is `applySideData`, passed in
 *     so the two files don't import each other's functions in a circle.
 */
import type { SideData } from '../read/side-data.ts';
import { change, flagRiders, riderVisibility } from './magic-variant.ts';
import type { SideDataOptions, SideDataResult } from './side-data.ts';

type Raw = Record<string, unknown>;
type Change = { key: string; value: unknown; type: string } & Raw;
type Doc = Raw & { _id: string };

const isObject = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): Raw[] =>
  (Array.isArray(v) ? v : []).filter(isObject);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const at = (o: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>((v, k) => (isObject(v) ? v[k] : v?.[k as never]), o);

function setAt(o: Raw, path: string, v: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  for (const k of keys) o = (isObject(o[k]) ? o[k] : (o[k] = {})) as Raw;
  o[last] = v;
}

const refs = (a: Raw): string[] => list(a.effects).map((e) => String(e._id));
const changesOf = (e: Raw): Change[] =>
  list((e.system as Raw | undefined)?.changes) as Change[];

/** An enchant activity that makes a plain item the magic one, not a power
 * that magic item has. */
const makes = (a: Raw): boolean =>
  a.type === 'enchant' &&
  at(a, 'enchant.self') !== true &&
  at(a, 'restrictions.allowMagical') !== true;

const empty = (v: unknown): boolean =>
  v == null || v === '' || (Array.isArray(v) && !v.length);

/** A weapon's plain attack: nothing the weapon's own doesn't do. */
function plainAttack(a: Raw): boolean {
  const attack = (a.attack ?? {}) as Raw;
  return (
    a.type === 'attack' &&
    !a.name &&
    ['', 'action'].includes(String(at(a, 'activation.type') ?? '')) &&
    empty(at(a, 'activation.condition')) &&
    empty(attack.bonus) &&
    empty(attack.ability) &&
    empty(attack.abilities) &&
    empty(at(attack, 'critical.threshold')) &&
    !attack.flat &&
    at(a, 'damage.includeBase') !== false &&
    empty(at(a, 'damage.parts')) &&
    empty(at(a, 'damage.critical.bonus')) &&
    empty(a.effects) &&
    empty(at(a, 'consumption.targets')) &&
    empty(at(a, 'uses.max')) &&
    at(a, 'range.override') !== true &&
    empty(at(a, 'range.value')) &&
    empty(at(a, 'target.template.type'))
  );
}

/** What each item has for itself, or the document for itself. */
const PER_ITEM = ['quantity', 'equipped', 'attuned', 'identified', 'container'];
const OWN = ['activities', 'source', 'identifier', ...PER_ITEM];

/** The fields of `after` that `before` doesn't have the same, as paths. */
function differs(before: unknown, after: Raw, path = ''): [string, unknown][] {
  return Object.entries(after).flatMap(([k, v]): [string, unknown][] => {
    const old = isObject(before) ? before[k] : undefined;
    if (JSON.stringify(v) === JSON.stringify(old)) return [];
    if (isObject(v)) return differs(old, v, `${path}${k}.`);
    return empty(old) && (empty(v) || v === false) ? [] : [[path + k, v]];
  });
}

/** A field's new value as the enchantment's change. */
const asChange = (path: string, v: unknown): Change =>
  change(
    `system.${path}`,
    path === 'description.value'
      ? `{}<hr>${String(v)}`
      : Array.isArray(v)
        ? v
        : String(v ?? ''),
    'override',
  );

/** "system.uses.recovery.0.period" and the like as one list: the item
 * enchanted has no first recovery to change. */
function wholeRecovery(changes: Change[]): Change[] {
  const recovery: Raw[] = [];
  const rest = changes.filter((c) => {
    const m = /^system\.uses\.recovery\.(\d+)\.(\w+)$/.exec(c.key);
    if (m) (recovery[Number(m[1])] ??= {})[m[2]] = c.value;
    return !m;
  });
  return recovery.length
    ? [
        ...rest,
        change('system.uses.recovery', recovery.filter(Boolean), 'override'),
      ]
    : rest;
}

/** Changes over ours: one for the same field replaces ours, except in a list
 * of properties, which each add to. */
function mergeChanges(enchantment: Raw, theirs: Change[]): void {
  const system = enchantment.system as Raw;
  const added = wholeRecovery(theirs);
  const keys = new Set(added.map((c) => c.key));
  const same = (a: Change, b: Change) =>
    a.key === b.key && a.type === b.type && a.value === b.value;
  // dnd5e's new name for a field we write by its old one.
  if (keys.has('system.rarities')) keys.add('system.rarity');
  system.changes = [
    ...changesOf(enchantment).filter((c) =>
      c.key === 'system.properties'
        ? !added.some((t) => same(c, t))
        : !keys.has(c.key),
    ),
    ...added,
  ];
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * Side data merged into a variant's document, or undefined when the document
 * has no enchantment to put it on.
 */
export function applyVariantSideData(
  d: Doc,
  side: SideData,
  opts: SideDataOptions,
  apply: (d: Doc, side: SideData, opts: SideDataOptions) => SideDataResult,
): SideDataResult | undefined {
  const system = d.system as Raw;
  const ours = Object.values((system.activities ?? {}) as Record<string, Raw>);
  const enchants = ours.filter(makes);
  const link = list(enchants[0]?.effects)[0];
  const enchantment = list(d.effects).find(
    (e) => e.type === 'enchantment' && e._id === link?._id,
  );
  if (!link || !enchantment) return undefined;

  // The enchanted item as far as the variant says what it is.
  const fields = clone(system);
  delete fields.activities;
  for (const c of changesOf(enchantment))
    if (
      c.key.startsWith('system.') &&
      ['override', 'upgrade'].includes(c.type) &&
      c.key !== 'system.description.value'
    )
      setAt(fields, c.key.slice(7), clone(c.value));
  const item: Doc = {
    _id: d._id,
    name: d.name,
    type: d.type,
    system: {
      ...clone(fields),
      activities: Object.fromEntries(
        ours.filter((a) => !makes(a)).map((a) => [a._id, a]),
      ),
    },
    effects: list(d.effects).filter((e) => e !== enchantment),
  };
  const { type, ...given } = side;
  const out = apply(item, given, { ...opts, prop: 'item' });
  if (out.ignored) return out;
  const { notes } = out;
  if (typeof type === 'string' && type && type !== d.type)
    notes.push(
      `side data: type "${type}" isn't read: a variant keeps the type of what it enchants (${String(d.type)})`,
    );

  const kept = new Set(ours.map((a) => a._id));
  const all = Object.values(
    (item.system as Raw).activities as Record<string, Raw>,
  );
  const makers = all.filter(makes);
  const plain = all.filter(
    (a) => d.type === 'weapon' && !kept.has(a._id) && plainAttack(a),
  );
  const acts = all.filter((a) => !makers.includes(a) && !plain.includes(a));
  if (plain.length)
    notes.push(
      "side data: a plain attack isn't added: the enchanted weapon has its own",
    );
  const effects = list(item.effects);
  const applied = new Set(acts.flatMap(refs));
  const enchantments = effects.filter((e) => e.type === 'enchantment');
  const base = effects.filter((e) => e.type !== 'enchantment');
  for (const e of base) if (applied.has(String(e._id))) e.transfer = false;

  // The creator's own enchant activity, over ours.
  const [maker, ...others] = makers;
  const profiles = maker ? list(maker.effects) : [];
  const chosen = (profiles[0]?.riders ?? {}) as Raw;
  const theirs = enchantments.find((e) => e._id === profiles[0]?._id);
  const own = [
    ...(theirs ? [theirs] : []),
    // One nothing applies.
    ...enchantments.filter(
      (e) =>
        !applied.has(String(e._id)) &&
        !makers.some((m) => refs(m).includes(String(e._id))),
    ),
  ];
  if (maker) {
    const { _id, sort, effects: _, restrictions, ...rest } = maker;
    Object.assign(enchants[0], rest);
    Object.assign(
      enchants[0].restrictions as Raw,
      Object.fromEntries(
        Object.entries((restrictions ?? {}) as Raw).filter(
          ([, v]) => !empty(v),
        ),
      ),
    );
  }

  // The enchantment's changes: the side data's fields, then its enchantments'.
  const changed = differs(fields, item.system as Raw);
  const perItem = changed.filter(([k]) => PER_ITEM.includes(k.split('.')[0]));
  if (perItem.length)
    notes.push(
      `side data: ${perItem.map(([k]) => k).join(', ')} isn't written: each enchanted item has its own`,
    );
  const theirFields = changed.filter(([k]) => !OWN.includes(k.split('.')[0]));
  const had = new Set((fields.properties ?? []) as unknown[]);
  mergeChanges(
    enchantment,
    theirFields.flatMap(([k, v]) =>
      k === 'properties'
        ? (v as string[])
            .filter((p) => !had.has(p))
            .map((p) => change('system.properties', p, 'add'))
        : k === 'uses.spent'
          ? []
          : [asChange(k, v)],
    ),
  );
  for (const [k, v] of theirFields) setAt(system, k, v);
  const { identifier } = item.system as Raw;
  if (identifier !== undefined) system.identifier = identifier;
  for (const e of own) {
    mergeChanges(enchantment, changesOf(e));
    for (const k of ['img', 'description'])
      if (e[k] != null) enchantment[k] = e[k];
  }
  if (typeof item.img === 'string') {
    d.img = item.img;
    mergeChanges(enchantment, [change('img', item.img, 'override')]);
  }
  if (isObject(item.flags)) d.flags = { ...(d.flags as Raw), ...item.flags };

  // The riders: what the creator's own enchantment lists, else all of them.
  const ids = (k: string, from: string) => {
    const nested = own.flatMap((e) => at(e, `system.rider.${from}`) ?? []);
    return [
      ...(Array.isArray(chosen[k]) ? (chosen[k] as unknown[]) : []),
      ...(nested as unknown[]),
    ].map((id) => String(id).replace(/^\.ActiveEffect\./, ''));
  };
  const listed = {
    activity: ids('activity', 'activities'),
    effect: ids('effect', 'effects'),
    item: ids('item', 'items'),
  };
  const explicit = listed.activity.length + listed.effect.length > 0;
  const rides = (e: Raw, k: 'activity' | 'effect', oursToo: boolean) =>
    !explicit || oursToo || listed[k].includes(String(e._id));
  const oldEffects = new Set(list(d.effects).map((e) => e._id));
  const riders = {
    activity: acts
      .filter((a) => rides(a, 'activity', kept.has(a._id)))
      .map((a) => a._id),
    effect: base
      .filter((e) => explicit || !applied.has(String(e._id)))
      .filter((e) => rides(e, 'effect', oldEffects.has(e._id)))
      .map((e) => e._id),
    item: listed.item,
  };
  const attunement = changesOf(enchantment).find(
    (c) => c.key === 'system.attunement',
  )?.value;
  for (const a of acts)
    if (riders.activity.includes(a._id))
      a.visibility ??= riderVisibility(attunement);
  for (const a of enchants) list(a.effects)[0].riders = clone(riders);
  if (profiles.length > 1)
    (enchants[0].effects as Raw[]).push(...profiles.slice(1));

  // A count the text gives, which an activity of the side data keeps itself.
  const spends = acts.some((a) =>
    list(at(a, 'consumption.targets')).some(
      (t) => t.type === 'itemUses' && !t.target,
    ),
  );
  const max = changesOf(enchantment).find((c) => c.key === 'system.uses.max');
  if (
    max &&
    !spends &&
    opts.record?.charges == null &&
    !theirFields.some(([k]) => k.startsWith('uses.')) &&
    acts.some(
      (a) =>
        !kept.has(a._id) &&
        String(at(a, 'uses.max') ?? '') === String(max.value),
    )
  )
    (enchantment.system as Raw).changes = changesOf(enchantment).filter(
      (c) => !c.key.startsWith('system.uses.'),
    );

  const inOrder = [...enchants, ...others, ...acts];
  inOrder.forEach((a, i) => (a.sort = i * 100000));
  system.activities = Object.fromEntries(inOrder.map((a) => [a._id, a]));
  d.effects = [
    enchantment,
    ...enchantments.filter((e) => !own.includes(e)),
    ...base,
  ];
  flagRiders(d);

  out.applied = out.applied.map((s) => s.replace(' in place of ours (0)', ''));
  out.applied.push(
    `on the item it enchants (${[
      plural(riders.activity.length, 'activity', 'activities'),
      plural(riders.effect.length, 'effect'),
      plural(changesOf(enchantment).length, 'change'),
    ].join(', ')})`,
  );
  return out;
}
