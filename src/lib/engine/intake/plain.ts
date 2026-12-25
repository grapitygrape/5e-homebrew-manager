/**
 * engine/intake/plain.ts — a Foundry document in a creator's words, for the
 * Send to Foundry page's "In Foundry" column: its charges, each button, each
 * effect. dry-run.ts's lines say the same in the system's own terms, for the
 * report. Pure.
 */
import { isObj, type Obj } from '../../util.ts';

export interface PlainPart {
  label: string;
  value: string;
}

const ABILITY: Record<string, string> = {
  str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma',
};
const TIMING: Record<string, string> = {
  action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction', minute: 'minute', hour: 'hour', day: 'day',
  legendary: 'Legendary Action', lair: 'Lair Action', turnStart: 'At the start of a turn', turnEnd: 'At the end of a turn',
  encounter: 'When combat starts', shortRest: 'On a Short Rest', longRest: 'On a Long Rest',
};
const PERIOD: Record<string, string> = {
  lr: 'a Long Rest', sr: 'a Short Rest', day: 'a day', dawn: 'dawn', dusk: 'dusk', turn: 'each turn', turnStart: 'the start of a turn', turnEnd: 'the end of a turn', round: 'each round',
};
const BUTTON: Record<string, string> = {
  attack: 'Attack', cast: 'Cast a spell', check: 'Check', damage: 'Damage', enchant: 'Enchant an item', forward: 'Use another button', heal: 'Healing', save: 'Save', summon: 'Summon', transform: 'Transform', utility: 'Use',
};

const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objs = (v: unknown): Obj[] => list(v).filter(isObj);
const str = (v: unknown): string => (v == null ? '' : String(v));
const upper = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
const words = (s: string): string => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase();
const many = (n: string, unit: string): string => `${n} ${unit}${n === '1' ? '' : 's'}`;

function dice(p: Obj): string {
  const custom = obj(p.custom);
  if (custom.enabled) return str(custom.formula);
  const roll = p.number && p.denomination ? `${str(p.number)}d${str(p.denomination)}` : '';
  return [roll, str(p.bonus)].filter(Boolean).join(' + ').replace('+ -', '- ');
}

/** A formula on the character's numbers reads as "by formula": its terms are the system's. */
const shown = (v: string): string => (v.includes('@') || v.length > 40 ? 'by formula' : v);
const damage = (p: Obj): string => [shown(dice(p)), list(p.types).map((t) => (t === 'temphp' ? 'temporary hit points' : str(t))).join(' or ')].filter(Boolean).join(' ');

function timing(a: Obj): string {
  const act = obj(a.activation);
  const type = str(act.type);
  const n = str(act.value);
  if (['minute', 'hour', 'day'].includes(type)) return many(n || '1', TIMING[type]);
  return TIMING[type] ?? '';
}

function duration(d: Obj): string {
  const units = str(d.units);
  const n = str(d.value);
  if (d.expiry) return `until ${words(str(d.expiry))}`;
  if (!n || !units || ['inst', 'spec', 'perm'].includes(units)) return '';
  return `for ${many(n, units.replace(/s$/, ''))}`;
}

function reach(a: Obj): string {
  const t = obj(obj(a.target).template);
  if (t.type && t.size) return `${str(t.size)}-foot ${words(str(t.type))}${t.width ? `, ${str(t.width)} feet wide` : ''}`;
  const r = obj(a.range);
  return r.value ? `${str(r.value)} feet away` : '';
}

function cost(a: Obj): string {
  return objs(obj(a.consumption).targets)
    .filter((t) => t.type === 'itemUses')
    .map((t) => {
      const n = str(t.value) || '1';
      return n.startsWith('-') ? `gives back ${many(n.slice(1), 'charge')}` : `spends ${many(n, 'charge')}`;
    })
    .join(', ');
}

const dcOf = (dc: Obj): string => {
  const f = str(dc.formula);
  if (dc.calculation === 'spellcasting') return "the user's own spell save DC";
  if (dc.calculation) return `a DC from ${ABILITY[str(dc.calculation)] ?? str(dc.calculation)}`;
  return f ? `DC ${f}` : 'no DC';
};

function button(a: Obj): string {
  const bits: string[] = [timing(a), cost(a)];
  const atk = obj(obj(a.attack).type);
  if (a.type === 'attack') bits.push(`${str(atk.value) || 'melee'} ${atk.classification === 'spell' ? 'spell ' : ''}attack`);
  if (a.type === 'save') {
    const save = obj(a.save);
    bits.push(`${list(save.ability).map((x) => ABILITY[str(x)] ?? str(x)).join(' or ')} save, ${dcOf(obj(save.dc))}`);
  }
  if (a.type === 'check') {
    const check = obj(a.check);
    bits.push(`${ABILITY[str(check.ability)] ?? 'ability'} check, ${dcOf(obj(check.dc))}`);
  }
  const spell = obj(a.spell);
  if (a.type === 'cast') bits.push(`casts ${str(spell.name) || 'a spell'}`);
  const parts = objs(obj(a.damage).parts).map(damage).filter(Boolean);
  if (parts.length) {
    const onSave = str(obj(a.damage).onSave);
    bits.push(`${parts.join(' + ')}${a.type === 'save' ? (onSave === 'half' ? ', half on a success' : onSave === 'full' ? ', in full either way' : ', none on a success') : ''}`);
  }
  if (a.type === 'heal') bits.push(`gives ${damage(obj(a.healing)).replace(/ healing$/, ' hit points')}`);
  const roll = obj(a.roll);
  if (roll.formula) bits.push(`rolls ${str(roll.formula)}`);
  bits.push(reach(a), duration(obj(a.duration)));
  if (obj(a.duration).concentration) bits.push('needs concentration');
  return upper(bits.filter(Boolean).join(', '));
}

const signed = (v: string): string => (v.includes('@') ? 'by formula' : /^[+-]/.test(v) ? v : `+${v}`);

function change(c: Obj): string {
  const key = str(c.key).replace(/^system\./, '');
  const v = isObj(c.value) ? '' : str(c.value);
  if (/attributes\.ac\.bonus$/.test(key)) return `${signed(v)} AC`;
  if (/traits\.dr\.value$/.test(key)) return `resistance to ${v}`;
  if (/traits\.di\.value$/.test(key)) return `immunity to ${v}`;
  if (/traits\.dv\.value$/.test(key)) return `vulnerable to ${v}`;
  if (/traits\.ci\.value$/.test(key)) return `can't be ${v}`;
  const speed = /movement\.(?:speeds\.)?(walk|fly|swim|climb|burrow)$/.exec(key);
  if (speed) return `${speed[1]} speed ${/@attributes\.movement/.test(v) ? 'equal to walking speed' : v}`;
  const ability = /abilities\.(\w{3})\.value$/.exec(key);
  if (ability) return `${ABILITY[ability[1]] ?? ability[1]} ${c.type === 'add' ? signed(v) : v}`;
  const save = /abilities\.(\w{3})\.save/.exec(key);
  if (save) return `${ABILITY[save[1]] ?? save[1]} saves ${signed(v)}`;
  if (key === 'magicalBonus') return `${signed(v)} to attack and damage`;
  const tail = key.split('.').filter((k) => !['value', 'bonus', 'roll', 'attributes', 'traits', 'mode'].includes(k)).slice(-2);
  return `${words(tail.join(' '))}${v ? ` ${shown(v)}` : ''}`;
}

function effect(e: Obj): string {
  const system = obj(e.system);
  // An enchantment rewrites the item it goes on; its bonus is the part a player looks for.
  if (e.type === 'enchantment') {
    const bonus = objs(system.changes ?? e.changes).find((c) => /magicalBonus$/.test(str(c.key)));
    return upper([bonus ? `${signed(str(bonus.value))} to attack and damage` : '', 'goes on the item you pick'].filter(Boolean).join(', '));
  }
  const does = [
    ...list(e.statuses).map((s) => upper(words(str(s)))),
    ...objs(system.changes ?? e.changes).map(change),
  ].filter(Boolean);
  const when = e.transfer ? (e.disabled ? 'switch it on when it applies' : 'always on') : duration(obj(e.duration));
  return upper([does.join(', ') || 'a marker, nothing changes on the sheet', when].filter(Boolean).join(', '));
}

function recovery(uses: Obj): string {
  return objs(uses.recovery)
    .map((r) => {
      const at = PERIOD[str(r.period)] ?? words(str(r.period));
      if (r.type === 'formula') return `${str(r.formula)} back at ${at}`;
      if (r.type === 'loseAll') return `gone at ${at}`;
      return `all back at ${at}`;
    })
    .join(', ');
}

/** What the document gives a player: its charges and bonuses, each button, each effect. */
export function plainParts(doc: Obj): PlainPart[] {
  const s = obj(doc.system);
  const out: PlainPart[] = [];
  if (s.attunement === 'required') out.push({ label: 'Attunement', value: 'Required' });
  if (s.magicalBonus) out.push({ label: 'Bonus', value: `${signed(str(s.magicalBonus))} ${doc.type === 'weapon' ? 'to attack and damage' : ''}`.trim() });
  const armor = obj(s.armor);
  if (armor.value) out.push({ label: 'Armor Class', value: obj(s.type).value === 'shield' ? signed(str(armor.value)) : str(armor.value) });
  const base = damage(obj(obj(s.damage).base));
  if (base) out.push({ label: 'Damage', value: base });
  const uses = obj(s.uses);
  if (uses.max) out.push({ label: 'Charges', value: [str(uses.max), recovery(uses)].filter(Boolean).join(', ') });
  const acts = isObj(s.activities) ? Object.values(s.activities).filter(isObj) : [];
  for (const a of acts) out.push({ label: str(a.name) || BUTTON[str(a.type)] || upper(str(a.type)), value: button(a) || 'A button, no roll' });
  for (const e of objs(doc.effects)) out.push({ label: str(e.name), value: effect(e) });
  if (!acts.length) out.push({ label: 'Buttons', value: 'None' });
  return out;
}
