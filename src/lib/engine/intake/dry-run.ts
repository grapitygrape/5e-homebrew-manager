/**
 * engine/intake/dry-run.ts — stage 4 of a reply's checks: export the brew
 * with the proposals applied, and say per record what changed.
 *
 * INTENT
 *   The exporter is the judge of whether side data applies: a proposal whose
 *   entry matches no document, or that the exporter notes it can't read, is
 *   caught here, as is one that loses something the document had and the
 *   reply didn't mean to change (`lostParts`). The before/after lines ("save | action | Wis save DC
 *   spellcasting | applies Cursed") are what review shows beside the quotes.
 *
 * REUSE NOTES
 *   - Pure: the exporter is passed in (`Exporter`, a brew in, an export out),
 *     so the engine doesn't choose its options (site files, world).
 *   - Every export here carries the record markers (reading.ts), so each
 *     document is found by record.
 */
import { isObj, type Obj } from '../../util.ts';
import type { IntakeFamily } from './families.ts';
import { applyIntakeOverlay, emptyOverlay, overlayRecord, withAccepted } from './overlay.ts';
import {
  markerSideData,
  sideKey,
  creatureNumbers,
  facilityNumbers,
  vehicleNumbers,
  trapKind,
  trapNumbers,
  readExport,
  withSideData,
  type ExportLike,
  type ExportReading,
  type RecordDoc,
} from './reading.ts';
import type { CheckedRecord } from './reply.ts';
import type { IntakeOverlay } from './overlay.ts';

export type Exporter = (brew: Obj) => ExportLike;

/** An export with every record's marker, read by record. */
export function markedExport(
  brew: Obj,
  families: IntakeFamily[],
  exporter: Exporter,
): { exp: ExportLike; reading: ExportReading } {
  const exp = exporter(withSideData(brew, markerSideData(families)));
  return { exp, reading: readExport(exp) };
}

/** The brew with an overlay applied, exported with markers. */
export function overlayExport(
  brew: Obj,
  overlay: IntakeOverlay,
  families: IntakeFamily[],
  exporter: Exporter,
): { exp: ExportLike; reading: ExportReading } {
  return markedExport(applyIntakeOverlay(brew, overlay).brew, families, exporter);
}

// ---- lines ---------------------------------------------------------------------

const dice = (p: Obj): string => {
  if (isObj(p.custom) && p.custom.enabled) return String(p.custom.formula ?? '');
  const n = p.number ? String(p.number) : '';
  const d = p.denomination ? `d${String(p.denomination)}` : '';
  const b = p.bonus ? `${n || d ? ' + ' : ''}${String(p.bonus)}` : '';
  return `${n}${d}${b}` || '0';
};

/** One activity as a line: type, timing, roll, damage, what it spends and applies. */
export function activityLine(a: Obj, doc: Obj): string {
  const act = isObj(a.activation) ? a.activation : {};
  const bits = [
    `${String(a.type)}${a.name ? ` "${String(a.name)}"` : ''}`,
    `${act.value && Number(act.value) !== 1 ? `${String(act.value)} ` : ''}${String(act.type || '-')}${act.override ? '*' : ''}${act.condition ? ` (${String(act.condition)})` : ''}`,
  ];
  const tgt = isObj(a.target) && isObj(a.target.affects) ? a.target.affects : undefined;
  if (tgt?.type) bits.push(`${tgt.count ? `${String(tgt.count)} ` : ''}${String(tgt.type)}`);
  if (Array.isArray(a.profiles) && a.profiles.length)
    bits.push(`summons ${a.profiles.filter(isObj).map((p) => String(p.name || p.uuid || '?')).join(', ')}`);
  const given = Object.entries(isObj(a.bonuses) ? a.bonuses : {}).filter(([, v]) => v);
  if (given.length) bits.push(`gives it ${given.map(([k, v]) => `${k} ${String(v)}`).join(', ')}`);
  const matched = Object.entries(isObj(a.match) ? a.match : {}).filter(([, v]) => v === true).map(([k]) => k);
  if (matched.length) bits.push(`with the user's ${matched.join(', ')}`);
  const spell = isObj(a.spell) ? a.spell : undefined;
  if (spell?.uuid) bits.push(`casts ${String(spell.uuid).split('.').pop()}`);
  const atk = isObj(a.attack) ? a.attack : undefined;
  if (atk) {
    const t = isObj(atk.type) ? atk.type : {};
    bits.push(`${String(t.value ?? '')} ${String(t.classification ?? '')} attack, ${String(atk.ability || 'item ability')}${atk.bonus ? ` +${String(atk.bonus)}` : ''}`);
  }
  const save = isObj(a.save) ? a.save : undefined;
  if (save) {
    const dc = isObj(save.dc) ? save.dc : {};
    bits.push(`${([] as unknown[]).concat(save.ability ?? []).join('/')} save DC ${String(dc.calculation || dc.formula || '?')}`);
  }
  const check = isObj(a.check) ? a.check : undefined;
  if (check) {
    const dc = isObj(check.dc) ? check.dc : {};
    bits.push(`${(Array.isArray(check.associated) ? check.associated : []).join('/')} check DC ${String(dc.calculation || dc.formula || '?')}`);
  }
  const dmg = isObj(a.damage) ? a.damage : undefined;
  const parts = dmg && Array.isArray(dmg.parts) ? dmg.parts.filter(isObj) : [];
  if (parts.length)
    bits.push(
      parts
        .map((p) => `${dice(p)} ${(Array.isArray(p.types) ? p.types : []).join('/') || '(type?)'}${isObj(p.scaling) && p.scaling.mode ? ` +${String(p.scaling.number ?? 1)}/step` : ''}`)
        .join(' + ') +
        (dmg?.onSave ? ` (${String(dmg.onSave)} on save)` : '') +
        (dmg?.includeBase ? ' +base' : ''),
    );
  if (isObj(a.healing)) bits.push(`heal ${dice(a.healing)} ${(Array.isArray(a.healing.types) ? a.healing.types : []).join('/')}`);
  if (isObj(a.roll) && a.roll.formula) bits.push(`roll ${String(a.roll.formula)}`);
  if (a.type === 'enchant') {
    const r = isObj(a.restrictions) ? a.restrictions : {};
    const only = [r.categories, r.properties].flatMap((v) => (Array.isArray(v) ? v.map(String) : []));
    bits.push(isObj(a.enchant) && a.enchant.self ? 'enchants itself' : `enchants ${r.allowMagical ? '' : 'a nonmagical '}${String(r.type || 'item')}${only.length ? ` (${only.join('/')})` : ''}`);
  }
  const cons = isObj(a.consumption) ? a.consumption : {};
  const spends = (Array.isArray(cons.targets) ? cons.targets.filter(isObj) : []).map(
    (t) => `${String(t.type)} ${String(t.value ?? '')}${isObj(t.scaling) && t.scaling.mode ? ' (scales)' : ''}`,
  );
  if (spends.length) bits.push(`spends ${spends.join(', ')}`);
  if (doc.type === 'spell' && cons.spellSlot === false) bits.push('no slot');
  const uses = isObj(a.uses) ? a.uses : {};
  if (uses.max) bits.push(`uses ${String(uses.max)}`);
  const effects = Array.isArray(doc.effects) ? doc.effects.filter(isObj) : [];
  const applied = (Array.isArray(a.effects) ? a.effects.filter(isObj) : []).map(
    (r) => String(effects.find((e) => e._id === r._id)?.name ?? `missing effect ${String(r._id)}`),
  );
  if (applied.length) bits.push(`applies ${applied.join(', ')}`);
  return bits.join(' | ');
}

/** A document as lines: its type and uses, each activity, each effect. */
export function documentLines(doc: RecordDoc | undefined): string[] {
  if (!doc) return ['(no document)'];
  const d = doc.data;
  const s = isObj(d.system) ? d.system : {};
  const t = isObj(s.type) && s.type.value ? `/${String(s.type.value)}` : '';
  const u = isObj(s.uses) && s.uses.max
    ? ` uses ${String(s.uses.max)}${(Array.isArray(s.uses.recovery) ? s.uses.recovery.filter(isObj) : []).map((x) => ` per ${String(x.period)}`).join('')}`
    : '';
  const lines = [`${String(d.type)}${t}${u}`];
  if (d.type === 'vehicle')
    lines[0] += `: ${Object.entries(vehicleNumbers(d)).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(', ')}`;
  if (d.type === 'facility') lines[0] += `: ${Object.entries(facilityNumbers(d)).map(([k, v]) => `${k} ${String(v)}`).join(', ')}`;
  if (d.type === 'npc') {
    const n = creatureNumbers(d);
    lines[0] += `: Armor Class ${String(n.armorClass)}, ${String(n.hitPoints)} hit points${n.challengeRating == null ? '' : `, Challenge Rating ${String(n.challengeRating)}`}`;
  }
  if (doc.actor && trapKind(doc.actor)) {
    const n = trapNumbers(doc.actor);
    if (n.armorClass) lines[0] += `, Armor Class ${String(n.armorClass)}`;
    if (n.hitPoints) lines[0] += `, ${String(n.hitPoints)} hit points`;
  }
  if (doc.summon) lines.push(`  "${String(doc.summon.name)}"`, ...documentLines({ ...doc, data: doc.summon, summon: undefined }).map((l) => `  ${l}`));
  for (const a of Object.values(isObj(s.activities) ? s.activities : {})) if (isObj(a)) lines.push(`  ${activityLine(a, d)}`);
  for (const e of Array.isArray(d.effects) ? d.effects.filter(isObj) : []) {
    const sys = isObj(e.system) ? e.system : {};
    const ch = (Array.isArray(sys.changes) ? sys.changes.filter(isObj) : []).map((c) => `${String(c.key)} ${String(c.type ?? c.mode)} ${isObj(c.value) ? JSON.stringify(c.value) : String(c.value)}${c.replacement ? ` (the ${String(c.replacement)}'s)` : ''}`);
    const dur = isObj(e.duration) && e.duration.value ? ` for ${String(e.duration.value)} ${String(e.duration.units ?? '')}` : '';
    lines.push(`  ${e.type === 'enchantment' ? 'enchantment' : 'effect'} "${String(e.name)}"${Array.isArray(e.statuses) && e.statuses.length ? ` [${e.statuses.join(',')}]` : ''}${ch.length ? ` ${ch.join('; ')}` : ''}${dur}${e.transfer ? ' (transfer)' : ''}`);
  }
  if (isObj(s.spellcasting) && s.spellcasting.progression && s.spellcasting.progression !== 'none') lines.push(`  spell slots: ${String(s.spellcasting.progression)}${s.spellcasting.ability ? ` (${String(s.spellcasting.ability)})` : ''}`);
  const adv = isObj(s.advancement) ? Object.values(s.advancement).filter(isObj) : [];
  for (const a of adv) {
    const c = isObj(a.configuration) ? a.configuration : {};
    if (a.type === 'ScaleValue') lines.push(`  scale ${String(c.identifier ?? '?')}`);
    if (a.type === 'ItemChoice' && isObj(c.choices)) {
      const at = Object.entries(c.choices).flatMap(([l, x]) => (isObj(x) && x.count ? [`${String(x.count)} @${l}`] : []));
      lines.push(`  choice "${String(a.title || a.name || '')}": ${at.join(', ')} of ${Array.isArray(c.pool) && c.pool.length ? c.pool.length : 'any'}`);
    }
    if (a.type === 'Trait') {
      const grants = [...(Array.isArray(c.grants) ? c.grants : []), ...(Array.isArray(c.choices) ? c.choices.filter(isObj).flatMap((x) => (Array.isArray(x.pool) ? x.pool : [])) : [])];
      lines.push(`  advancement Trait${a.level !== undefined ? ` @${String(a.level)}` : ''}: ${grants.join(', ')}`);
    }
  }
  return lines;
}

// ---- what a proposal may not lose --------------------------------------------------

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const blank = (v: unknown) => v == null || v === '' || v === false || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);
/** Where an activity or effect sits, not what it does. */
const PLACE = new Set(['_id', 'sort', 'flags', '_stats']);

/**
 * The fields under `before` that say something and that `after` says
 * otherwise, though `asked` (what the reply wrote) doesn't touch them.
 */
function lostFields(before: Obj, after: Obj, asked: Obj, path = ''): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(before)) {
    const now = after[k];
    if ((!path && PLACE.has(k)) || blank(v) || same(v, now)) continue;
    // A list that only grew has lost nothing, nor has one whose entries did (an enchantment's riders).
    const held = (x: unknown, y: unknown) =>
      same(x, y) || (isObj(x) && isObj(y) && !!x._id && x._id === y._id && !lostFields(x, y, {}).length);
    if (Array.isArray(v) && Array.isArray(now) && v.every((x) => now.some((y) => held(x, y)))) continue;
    const at = path ? `${path}.${k}` : k;
    if (!(k in asked)) out.push(...(isObj(v) && isObj(after[k]) ? lostFields(v, after[k] as Obj, {}, at) : [at]));
    else if (isObj(v) && isObj(asked[k]) && isObj(after[k])) out.push(...lostFields(v, after[k] as Obj, asked[k] as Obj, at));
  }
  return out;
}

const byId = (v: unknown): Map<string, Obj> => {
  const list = Array.isArray(v) ? v : isObj(v) ? Object.values(v) : [];
  return new Map(list.filter(isObj).map((x) => [String(x._id ?? ''), x]));
};
/** An effect with its changes where the reply writes them, without what Foundry fills in on each. */
const flat = (e: Obj): Obj => {
  const changes = isObj(e.system) ? e.system.changes : e.changes;
  const said = (c: Obj) => Object.fromEntries(Object.entries(c).filter(([k, v]) => v != null && !(k === 'phase' && v === 'initial')).sort());
  return { ...e, changes: Array.isArray(changes) ? changes.map((c) => (isObj(c) ? said(c) : c)) : changes, system: undefined };
};

/**
 * What the document had before a proposal and lacks after, that the reply
 * neither changed, dropped nor put in `leftOut`: an activity or effect gone,
 * a field of one reset, its uses or properties gone. The merge's fault, not
 * the model's, but the proposal is wrong until it's mended.
 *
 * `rated`: the replies give its creature a Challenge Rating, whose proficiency
 * bonus dnd5e adds to its saves, skills, attacks and DCs, so the exporter
 * writes less beside them.
 */
export function lostParts(before: RecordDoc, after: RecordDoc, r: CheckedRecord, rated = false): string[] {
  const out: string[] = [];
  const b = isObj(before.data.system) ? before.data.system : {};
  const a = isObj(after.data.system) ? after.data.system : {};
  // A type that holds neither loses them; the reply had to say so (reply.ts).
  const holds = !['loot', 'container'].includes(String(after.data.type));
  const full = (id: unknown) => String(id ?? '').slice(0, 16).padEnd(16, 'x');
  const linked = (acts: unknown) => new Set([...byId(acts).values()].flatMap((x) => [...byId(x.effects).keys()]));
  const droppedEffects = new Set((r.proposed.effects ?? []).filter((x) => x.drop).map((x) => full(x.foundryId)));
  const dropped = new Set([...droppedEffects, ...(r.proposed.activities ?? []).filter((x) => x.drop).map((x) => full(x.foundryId))]);
  const rides = (ids: unknown) => (Array.isArray(ids) ? ids.filter((id) => !dropped.has(String(id))) : ids);
  // An effect only activities the reply dropped or changed applied goes with them.
  const [did, does] = [linked(b.activities), linked(a.activities)];
  const parts = (what: string, was: Map<string, Obj>, now: Map<string, Obj>, asked: Obj[]) => {
    for (let [id, x] of was) {
      const ask = asked.find((y) => full(y.foundryId) === id);
      // A variant's own enchantment holds the fields a reply gives, as changes.
      if (ask?.drop || (x.type === 'enchantment' && r.proposed.system)) continue;
      // One an activity applies now isn't switched on by hand any more.
      if (ask?.transfer === false) x = { ...x, disabled: undefined };
      // An effect ends on a turn or a rest, or after a length of time: the one replaces the other.
      if (isObj(ask?.duration) && isObj(x.duration))
        x = { ...x, duration: ask.duration.expiry ? { ...x.duration, value: undefined, units: undefined } : { ...x.duration, expiry: undefined } };
      // It can't apply an effect the reply dropped.
      if (Array.isArray(x.effects) && droppedEffects.size) x = { ...x, effects: x.effects.filter((e) => !(isObj(e) && droppedEffects.has(String(e._id)))) };
      // Nor add to what it enchants a part the reply dropped.
      if (x.type === 'enchant' && Array.isArray(x.effects)) x = { ...x, effects: x.effects.map((e) => (isObj(e) && isObj(e.riders) ? { ...e, riders: { ...e.riders, activity: rides(e.riders.activity), effect: rides(e.riders.effect) } } : e)) };
      const label = `${what} "${String(x.name || x.type || id)}"`;
      const y = now.get(id);
      // The one under its id may be another: it is where its like is.
      if (!ask && [...now.values()].some((z) => !lostFields(x, z, {}).length)) continue;
      if (!y || (!ask && (y.type !== x.type || y.name !== x.name))) {
        out.push(`${label} is gone`);
        continue;
      }
      if (rated && isObj(x.attack)) x = { ...x, attack: { ...x.attack, bonus: undefined } };
      if (rated && isObj(x.save)) x = { ...x, save: { ...x.save, dc: undefined } };
      // Another type keeps only what every activity has.
      if (ask?.type && x.type && ask.type !== x.type) continue;
      for (const f of lostFields(x, y, ask ?? {})) out.push(`${label} lost its ${f}`);
    }
  };
  if (holds) parts('activity', byId(b.activities), byId(a.activities), r.proposed.activities ?? []);
  const were = new Map([...byId(before.data.effects)].map(([k, v]) => [k, flat(v)]));
  const are = new Map([...byId(after.data.effects)].map(([k, v]) => [k, flat(v)]));
  // The exporter leaves out what another effect already does (the light a reply
  // wrote under its own name): that change isn't lost, wherever it is now. One
  // that was always on has to be still.
  for (const [id, x] of were) {
    if (!x.transfer && did.has(id) && !does.has(id)) {
      were.delete(id);
      continue;
    }
    if (x.type === 'enchantment' || !Array.isArray(x.changes) || !x.changes.length) continue;
    const others = [...are].filter(([k, y]) => k !== id && (x.disabled || !x.transfer || (y.transfer && !y.disabled)));
    const left = x.changes.filter(
      (c) => !others.some(([, y]) => Array.isArray(y.changes) && y.changes.some((d) => isObj(c) && isObj(d) && ['key', 'value', 'type'].every((k) => same(c[k], d[k])))),
    );
    if (left.length === x.changes.length) continue;
    if (left.length) were.set(id, { ...x, changes: left });
    else were.delete(id);
  }
  parts('effect', were, are, r.proposed.effects ?? []);
  const system = r.proposed.system ?? {};
  const retyped = before.data.type !== after.data.type;
  const uses = isObj(b.uses) ? b.uses : {};
  // (The one use of something used up goes when it isn't used up any more.)
  if (holds && uses.max && !(retyped && uses.autoDestroy) && !('uses' in system) && !(isObj(a.uses) && a.uses.max)) out.push('its uses are gone');
  // What every item has; and, while it is still the same type, the rest.
  const kept = Object.entries(b).filter(
    ([k]) => !['activities', 'uses', 'description', 'source', 'type'].includes(k) && (!retyped || ['properties', 'price', 'weight', 'rarity', 'attunement', 'quantity'].includes(k)),
  );
  const asked = isObj(system) ? { ...system } : {};
  delete asked.properties;
  // A creature's are named by themselves (reply.ts).
  if (r.key.prop === 'monster') asked.attributes = { ...(isObj(asked.attributes) ? asked.attributes : {}), hp: true, ac: true, ...(rated ? { init: true } : {}) };
  if (r.key.prop === 'monster' && rated) asked.abilities = asked.skills = true;
  if (r.key.prop === 'vehicle') Object.assign(asked, { attributes: true, details: true, traits: true, crew: true, passengers: true });
  // The advancements are written from the record's fields, so a field the reply corrects changes them.
  if (r.native?.length) asked.advancement = true;
  // A feature granted again brings its own Expertise each time.
  if (isObj(asked.prerequisites) && asked.prerequisites.repeatable === true) asked.advancement = true;
  // So do a class's equipment and spell slots.
  for (const n of r.native ?? []) {
    // And a species' senses and speeds.
    if (/^(darkvision|blindsight|tremorsense|truesight)$/.test(n.field)) asked.senses = true;
    if (n.field === 'speed' || n.field.startsWith('speed.')) asked.movement = true;
    if (n.field.startsWith('startingEquipment')) asked.startingEquipment = asked.wealth = true;
    if (n.field === 'casterProgression' || n.field === 'spellcastingAbility') asked.spellcasting = true;
  }
  for (const f of lostFields(Object.fromEntries(kept), a, asked)) out.push(`it lost its ${f}`);
  return out;
}

// ---- the dry run ------------------------------------------------------------------

export interface DryRunRecord {
  before: string[];
  after: string[];
  /** The exporter's side-data notes on the record after. */
  notes: string[];
  /** Why the proposal didn't apply, when it didn't. */
  errors: string[];
  /** What it drops that the exporter writes all the same. */
  stays: string[];
}

/**
 * Export the brew with `records` (checked proposals) applied over `base`
 * (the overlay accepted so far), and compare each record's document with
 * `before`.
 */
export function dryRun(
  brew: Obj,
  families: IntakeFamily[],
  records: CheckedRecord[],
  exporter: Exporter,
  opts: { base?: IntakeOverlay; before?: ExportReading; dnd5e?: string } = {},
): Map<string, DryRunRecord> {
  const base = opts.base ?? emptyOverlay();
  const before = opts.before ?? overlayExport(brew, base, families, exporter).reading;
  const proposals = records
    .filter((r) => r.verdict === 'change')
    .map((r) => overlayRecord(r, { hash: '', call: '', dnd5e: opts.dnd5e ?? '', at: '' }));
  const after = overlayExport(brew, withAccepted(base, proposals), families, exporter);
  const out = new Map<string, DryRunRecord>();
  /** Records of this one's name without a document (a feature listed again at a later level): their failures aren't its. */
  const twins = (r: CheckedRecord): number =>
    families.flatMap((f) => f.records).filter((x) => x.id !== r.id && x.sideKey === r.side!.array && x.key.name.toLowerCase() === r.key.name.toLowerCase() && !after.reading.byRecord.get(x.id)).length;
  let unanswered: ReturnType<typeof overlayExport>['exp'] | undefined;
  /** The species a trait belongs to, when it was answered too: the spells of its fields sit on the trait that names them. */
  const fieldsOf = (r: CheckedRecord) =>
    r.key.prop === 'raceFeature'
      ? records.map((x) => ({ key: sideKey(x.key), native: x.native })).find(({ key }) => key.prop === 'race' && key.name === r.key.raceName && key.source === r.key.raceSource)
      : undefined;
  const ratings = new Set(
    records
      .filter((r) => r.key.prop === 'monster' && r.proposed.system?.cr != null)
      .map((r) => `${r.key.name}|${r.key.source}`),
  );
  for (const r of records) {
    const rated = ratings.has(r.key.prop === 'monster' ? `${r.key.name}|${r.key.source}` : `${String(r.key.monsterName)}|${String(r.key.monsterSource)}`);
    const b = before.byRecord.get(r.id);
    const a = after.reading.byRecord.get(r.id);
    const notes = (a?.notes ?? []).filter((n) => /side data/.test(n));
    const errors: string[] = [];
    if (r.verdict === 'change' && r.side) {
      if (!a) errors.push("dry run: the side data matched no document");
      const mine = (exp: typeof after.exp) => exp.failed.filter((f) => f.key === r.side!.array && String(f.name).toLowerCase() === r.key.name.toLowerCase());
      let failed = mine(after.exp);
      // Side data of the creator's own that fits no record failed before, too: no fault of the reply's.
      if (failed.length > (a ? twins(r) : 0)) {
        const had = mine((unanswered ??= overlayExport(brew, base, families, exporter).exp)).map((f) => String(f.error));
        failed = failed.filter((f) => !had.includes(String(f.error)));
      }
      if (failed.length > (a ? twins(r) : 0)) for (const f of failed) errors.push(`dry run: ${f.error}`);
      for (const n of notes)
        if (/activities on a loot item|not applied|doesn't have$|left out, as Foundry drops/.test(n) && !b?.notes.includes(n)) errors.push(`dry run: ${n}`);
      // One asked again is compared with its first answer.
      if (a && b && !base.records[r.id])
        for (const l of lostParts(b, a, r.native?.length || !fieldsOf(r)?.native?.length ? r : { ...r, native: fieldsOf(r)!.native }, rated)) errors.push(`dry run: ${l}, though the reply doesn't change it`);
    }
    const now = a ? [...(isObj(a.data.system) ? byId(a.data.system.activities) : []), ...byId(a.data.effects)] : [];
    const stays = [...(r.proposed.activities ?? []), ...(r.proposed.effects ?? [])]
      .filter((x) => x.drop)
      .flatMap((x) => now.filter(([id]) => id === String(x.foundryId ?? '').slice(0, 16).padEnd(16, 'x')).map(([, y]) => String(y.name || y.type)));
    out.set(r.id, { before: documentLines(b), after: documentLines(a), notes, errors, stays });
  }
  return out;
}
