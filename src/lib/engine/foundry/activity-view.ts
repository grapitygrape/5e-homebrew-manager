/**
 * engine/foundry/activity-view.ts — dnd5e activities and effects as short
 * readable lines, for showing a file's `foundryActivities` beside a Foundry
 * copy's. Pure.
 *
 * Works on whole activities (a copy's `raw`) and on sparse ones (the file's
 * side data, or a copy from a module before 1.12.0): a field that isn't there
 * makes no line, since Plutonium fills it from dnd5e's defaults.
 */
import { isObj, type Obj } from '../../util.ts';
import {
  formatUses,
  partFormula,
} from '../../../../foundry-homebrew-bridge/scripts/lib/facts.js';

export interface ItemView {
  title: string;
  lines: string[];
}

const ACTIVATION: Record<string, string> = {
  action: 'action',
  bonus: 'bonus action',
  reaction: 'reaction',
  minute: 'minute',
  hour: 'hour',
  day: 'day',
  longRest: 'long rest',
  shortRest: 'short rest',
  legendary: 'legendary action',
  mythic: 'mythic action',
  lair: 'lair action',
  crew: 'crew action',
  special: 'special',
};

/** Range units that mean nothing without a distance in front of them. */
const DISTANCE_UNITS = new Set(['ft', 'mi', 'm', 'km']);

const TYPE_LABEL: Record<string, string> = {
  attack: 'Attack',
  cast: 'Cast',
  check: 'Check',
  damage: 'Damage',
  enchant: 'Enchant',
  forward: 'Forward',
  heal: 'Heal',
  order: 'Order',
  save: 'Save',
  summon: 'Summon',
  teleport: 'Teleport',
  transform: 'Transform',
  utility: 'Utility',
};

// Change modes as numbers (before Foundry 14) or names.
const MODES: Record<string, string> = {
  0: 'custom',
  1: 'multiply',
  2: 'add',
  3: 'downgrade',
  4: 'upgrade',
  5: 'override',
};

const list = (v: unknown): Obj[] =>
  Array.isArray(v) ? v.filter(isObj) : isObj(v) ? Object.values(v).filter(isObj) : [];
const strings = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter(
    (s): s is string => typeof s === 'string' && s !== '',
  );
const set = (v: unknown): boolean => v !== undefined && v !== null && v !== '';

function part(p: unknown): string | undefined {
  if (!isObj(p)) return undefined;
  const formula = partFormula(p);
  if (!formula) return undefined;
  const types = strings(p.types).join('/');
  const scaling = isObj(p.scaling) && set(p.scaling.mode) ? p.scaling : null;
  const scale = scaling
    ? ` (+${set(scaling.formula) ? scaling.formula : `${scaling.number ?? 1} dice`} per ${scaling.mode === 'half' ? '2 levels' : 'level'})`
    : '';
  return `${formula}${types ? ` ${types}` : ''}${scale}`;
}

function activation(a: Obj): string | undefined {
  const act = isObj(a.activation) ? a.activation : null;
  if (!act || !set(act.type)) return undefined;
  const label = ACTIVATION[String(act.type)] ?? String(act.type);
  // dnd5e reads an empty count as one; only "special" has no count.
  const count = set(act.value) ? act.value : String(act.type) in ACTIVATION && act.type !== 'special' ? 1 : null;
  const value = count === null ? '' : `${count} `;
  const condition = set(act.condition) ? `, ${act.condition}` : '';
  return `Activation: ${value}${label}${condition}`;
}

function range(a: Obj): string | undefined {
  const r = isObj(a.range) ? a.range : null;
  if (!r) return undefined;
  // A melee weapon keeps its distance in `reach`; a ranged one adds `long`.
  const near = set(r.value) ? r.value : set(r.reach) ? r.reach : null;
  const dist = near === null ? '' : set(r.long) && r.long !== near ? `${near}/${r.long} ` : `${near} `;
  const bits = [
    set(r.units) && (dist || !DISTANCE_UNITS.has(String(r.units))) ? `${dist}${r.units}` : '',
    set(r.special) ? String(r.special) : '',
  ].filter(Boolean);
  return bits.length ? `Range: ${bits.join(', ')}` : undefined;
}

function target(a: Obj): string | undefined {
  const t = isObj(a.target) ? a.target : null;
  if (!t) return undefined;
  const tpl = isObj(t.template) && set(t.template.type) ? t.template : null;
  const aff = isObj(t.affects) && set(t.affects.type) ? t.affects : null;
  const bits = [
    tpl ? `${set(tpl.size) ? `${tpl.size}-${tpl.units ?? 'ft'} ` : ''}${tpl.type}` : '',
    aff ? `${set(aff.count) ? `${aff.count} ` : ''}${aff.type}${set(aff.special) ? ` (${aff.special})` : ''}` : '',
  ].filter(Boolean);
  return bits.length ? `Target: ${bits.join(', ')}` : undefined;
}

/** One consumption target in words, after dnd5e's consumption types. */
function consumed(t: Obj): string {
  const n = set(t.value) ? String(t.value) : '1';
  const target = set(t.target) ? String(t.target) : '';
  switch (t.type) {
    case 'activityUses':
      return `${n} of this activity's uses`;
    case 'itemUses':
      return target ? `${n} of another item's uses (${target})` : `${n} of the item's uses`;
    case 'material':
      return `${n} of another item (${target || 'not set'})`;
    case 'hitDice':
      return `${n} hit ${n === '1' ? 'die' : 'dice'}${target ? ` (${target})` : ''}`;
    case 'spellSlots':
      return `${n} spell slot${n === '1' ? '' : 's'}${target ? ` of level ${target}` : ''}`;
    case 'attribute':
      return `${n} from ${target || 'an attribute'}`;
    default:
      return [t.type, target, n].filter(Boolean).join(' ');
  }
}

/** Effect names an activity applies, found by `foundryId` (side data) or `_id` (Foundry). */
function applied(a: Obj, effects: Obj[]): string | undefined {
  const names = list(a.effects).map((ref) => {
    const id = ref.foundryId ?? ref._id;
    const e = effects.find((x) => (x.foundryId ?? x._id) === id);
    return String(e?.name ?? id ?? '?');
  });
  return names.length ? `Applies: ${names.join(', ')}` : undefined;
}

/** One activity as a title and lines. `effects` names the effects it applies. */
export function viewActivity(a: Obj, effects: Obj[] = [], names: Record<string, string> = {}): ItemView {
  const type = String(a.type ?? '');
  const lines: (string | undefined)[] = [activation(a), range(a), target(a)];

  if (isObj(a.attack)) {
    const t = isObj(a.attack.type) ? a.attack.type : {};
    const kind = [t.value, t.classification].filter(set).join(' ');
    const bonus = set(a.attack.bonus) ? `, ${a.attack.bonus} to hit` : '';
    if (kind || bonus) lines.push(`Attack: ${kind || 'attack'}${bonus}`);
  }
  if (isObj(a.save)) {
    const abilities = strings(a.save.ability).map((s) => s.toUpperCase()).join(' or ');
    const dc = isObj(a.save.dc)
      ? set(a.save.dc.formula)
        ? ` DC ${a.save.dc.formula}`
        : set(a.save.dc.calculation)
          ? ` DC from ${a.save.dc.calculation}`
          : ''
      : '';
    if (abilities || dc) lines.push(`Save: ${abilities || '?'}${dc}`);
  }
  if (isObj(a.check)) {
    const what = [...strings(a.check.ability), ...strings(a.check.associated)].join(', ');
    if (what) lines.push(`Check: ${what}`);
  }
  if (isObj(a.damage)) {
    const parts = list(a.damage.parts).map(part).filter(Boolean);
    if (parts.length) lines.push(`Damage: ${parts.join(' + ')}`);
    if (set(a.damage.onSave)) lines.push(`On a save: ${a.damage.onSave} damage`);
  }
  const heal = part(a.healing);
  if (heal) lines.push(`Healing: ${heal}`);
  lines.push(applied(a, effects));

  const uses = isObj(a.uses) ? formatUses(a.uses) : undefined;
  if (uses) lines.push(`Uses: ${uses}`);
  if (isObj(a.consumption)) {
    const targets = list(a.consumption.targets).map(consumed);
    if (targets.length) lines.push(`Consumes: ${targets.join(', ')}`);
  }
  // Summon and transform keep their profiles at the top of the activity.
  const ref = (uuid: unknown) => {
    const id = String(uuid);
    const tag = /^@\w+\[([^|\]]+)\|([^\]]+)\]$/.exec(id);
    return names[id] ?? (tag ? `${tag[1]} (${tag[2]})` : id);
  };
  const profiles = list(a.profiles)
    .map((p) => (set(p.name) ? String(p.name) : set(p.uuid) ? ref(p.uuid) : ''))
    .filter(Boolean);
  if (profiles.length) lines.push(`Profiles: ${profiles.join(', ')}`);
  if (isObj(a.spell) && set(a.spell.uuid)) lines.push(`Casts: ${ref(a.spell.uuid)}`);

  const label = TYPE_LABEL[type] ?? (type || 'Activity');
  const name = set(a.name) && a.name !== label ? `: ${a.name}` : '';
  return { title: `${label}${name}`, lines: lines.filter((l): l is string => !!l) };
}

/** One effect as a title and lines: its changes, statuses and duration. */
export function viewEffect(e: Obj): ItemView {
  const system = isObj(e.system) ? e.system : {};
  const changes = list(e.changes ?? system.changes).map((c) => {
    const mode = MODES[String(c.mode ?? c.type)] ?? String(c.mode ?? c.type ?? '');
    return `${c.key} ${mode} ${c.value ?? ''}`.trim();
  });
  const lines = changes.map((c) => `Change: ${c}`);
  const statuses = strings(e.statuses);
  if (statuses.length) lines.push(`Statuses: ${statuses.join(', ')}`);
  const d = isObj(e.duration) ? e.duration : null;
  if (d) {
    const len = set(d.value) && set(d.units) ? `${d.value} ${d.units}` : set(d.seconds) ? `${d.seconds} seconds` : set(d.rounds) ? `${d.rounds} rounds` : '';
    if (len) lines.push(`Duration: ${len}`);
  }
  if (e.type === 'enchantment') lines.push('Enchantment');
  return { title: String(e.name ?? 'Effect'), lines };
}
