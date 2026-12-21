/**
 * convert/statblock.ts — stat blocks in book markdown → site monsters.
 *
 * A port of the Python toolkit's statblock.py. Both layouts:
 * - 2014: name, italic type line, Armor Class / Hit Points / Speed, the STR..CHA
 *   table, labelled fields up to Challenge (and Proficiency Bonus), then traits
 *   and action sections.
 * - 2024: "AC n Initiative +n (n) HP n (dice) Speed …", an ability table with
 *   MOD and SAVE columns, Skills / Resistances / Immunities (damage; conditions)
 *   / Gear / Senses / Languages / CR n (XP n; PB +n). Lore sections ("Combat
 *   Tactics") may sit between the creature's heading and its stat block.
 *
 * The Python module kept its state in globals (the warnings, the hit die of the
 * block being read, the book's own section names); here it lives in a
 * StatblockReader, one per book.
 */
import {
  abilityMod,
  lstrip,
  rstrip,
  signed,
  splitKeep,
  strip,
  title,
} from './py.ts';
import { headingName, stripMd } from './lines.ts';
import { closeMatches } from './similar.ts';
import { spellKey } from './refs.ts';
import { diceText, spellLink, Tagger } from './tagger.ts';

export const SIZES: Record<string, string> = {
  tiny: 'T',
  small: 'S',
  medium: 'M',
  large: 'L',
  huge: 'H',
  gargantuan: 'G',
};
const ALIGN: Record<string, string[]> = {
  'lawful good': ['L', 'G'],
  'neutral good': ['N', 'G'],
  'chaotic good': ['C', 'G'],
  'lawful neutral': ['L', 'N'],
  'chaotic neutral': ['C', 'N'],
  'lawful evil': ['L', 'E'],
  'neutral evil': ['N', 'E'],
  'chaotic evil': ['C', 'E'],
  neutral: ['N'],
  unaligned: ['U'],
  'any alignment': ['A'],
  'any evil alignment': ['L', 'NX', 'C', 'E'],
  'any chaotic alignment': ['C', 'G', 'NY', 'E'],
  'any non-good alignment': ['L', 'NX', 'C', 'NY', 'E'],
  'any non-lawful alignment': ['NX', 'C', 'G', 'NY', 'E'],
};
const SECTION_NAMES: Record<string, string> = {
  actions: 'action',
  action: 'action',
  'bonus actions': 'bonus',
  'actions bonus': 'bonus',
  'bonus action': 'bonus',
  reactions: 'reaction',
  reaction: 'reaction',
  'legendary actions': 'legendary',
  'mythic actions': 'mythic',
  traits: 'trait',
};
const LABELS = [
  'Armor Class',
  'Hit Points',
  'Speed',
  'Saving Throws',
  'Skills',
  'Damage Vulnerabilities',
  'Damage Resistances',
  'Damage Immunities',
  'Condition Immunities',
  'Senses',
  'Languages',
  'Challenge',
  'Proficiency Bonus',
  'Condition Resistances',
];
const ABIL_RE =
  /(?:\b(?:STR|DEX|CON|INT|WIS|CHA)\b\s*)?(\d{1,2})\s*\(\s*([+\-−–]?)\s*(\d{1,2})\s*\)/g;
export const ABIL6 = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
const DAMAGE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
];
const SKILLS = [
  'acrobatics',
  'animal handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight of hand',
  'stealth',
  'survival',
];
const ARMOR_ALIAS: Record<string, string> = {
  leather: 'leather armor',
  'leather armour': 'leather armor',
  'studded leather': 'studded leather armor',
  'studded leather armour': 'studded leather armor',
  hide: 'hide armor',
  'hide armour': 'hide armor',
  chainmail: 'chain mail',
  chain: 'chain mail',
  splint: 'splint armor',
  'splint armour': 'splint armor',
  plate: 'plate armor',
  'plate armour': 'plate armor',
  scale: 'scale mail',
  padded: 'padded armor',
  'padded armour': 'padded armor',
  'ring mail': 'ring mail',
  'chain shirt': 'chain shirt',
  breastplate: 'breastplate',
  'half plate': 'half plate armor',
  'half plate armour': 'half plate armor',
  'robe of the archmage': 'robe of the archmagi',
};
const NOT_ITEMS: Record<string, string> = {
  'natural armour': 'natural armor',
  'unarmoured defense': 'unarmored defense',
  'unarmoured defence': 'unarmored defense',
};

export const NEW_AC = /^\|?\s*\*\*AC\*\*\s*\d|^\|?\s*AC\s+\d+\s+Initiative\b/;
const NEW_CR = /\*\*(?:CR|Challenge)\*\*\s*[\d½¼⅛/]|^\s*CR\s+[\d½¼⅛/]+\s*\(XP/;
/** A challenge rating printed as a dash (a summoned creature's): it has none, and the site leaves `cr` out. */
const NO_CR = /^[-—–−]+(?![\d½¼⅛])/;
const LORE_HEADINGS =
  /combat tactics|tactics$|harvestable|components|lore|knowledge|encounters?$|lair|variants?$|^appendix|sidebar|roleplaying|treasure/;
const NEW_LABELS = [
  'AC',
  'Initiative',
  'HP',
  'Speed',
  'Skills',
  'Vulnerabilities',
  'Resistances',
  'Immunities',
  'Gear',
  'Senses',
  'Languages',
  'CR',
];
const PB_OF_CR: [number, number][] = [
  [0, 2],
  [5, 3],
  [9, 4],
  [13, 5],
  [17, 6],
  [21, 7],
  [25, 8],
  [29, 9],
];
const SIZE_START =
  /^\W*(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b/i;
const SPAN = /<span id="[^"]*"><\/span>/g;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;

export const SPELL_LINE =
  /^\s*(?:[-*]\s*)?\**\s*(at will|cantrips?|\d+\/day(?: each)?|\d+(?:st|nd|rd|th)(?: level)?(?= ?\(| level)|\d+\/rest)[^:]*:/i;
const STD_LEG = /can take (\d+) legendary actions/i;

/** Names books print for a spell that the site spells otherwise (typos and stray marks). */
const SPELL_ALIAS: Record<string, string> = {
  'magic hand': 'mage hand',
  'mage armor\\': 'mage armor',
  pass: 'pass without trace',
  'stoneskin\\': 'stoneskin',
};

/** A monster as the parser builds it; fields starting with "_" are working notes the converter removes. */
export type Monster = Record<string, unknown> & { name?: string };

/** "1/2" → 0.5 */
export function crValue(cr: string): number {
  if (cr.includes('/')) {
    const [a, b] = cr.split('/').map(Number);
    return b ? a / b : 0;
  }
  const n = Number(cr);
  return Number.isFinite(n) ? n : 0;
}

/** The proficiency bonus for a challenge rating. */
export const pbOfCr = (cr: string): number =>
  [...PB_OF_CR].reverse().find(([c]) => crValue(cr) >= c)![1];

const num = (x: string): number =>
  Number(x.replace(/\s/g, '').replace(/[−–]/g, '-'));

/** "Armor Class 15 (natural armor)" and the other labels split one at a time: label → text up to the next label. */
function fieldsOf(
  flat: string,
  labels: RegExp,
  stripChars: string,
): Record<string, string> {
  const pieces = splitKeep(flat, labels);
  const f: Record<string, string> = {};
  for (let i = 1; i < pieces.length - 1; i += 2)
    if (!(pieces[i] in f)) f[pieces[i]] = strip(pieces[i + 1], stripChars);
  return f;
}

export class StatblockReader {
  readonly warn: string[] = [];
  /** A book's own kinds of action ("Epic Actions") found as stat block headings → the section they go in. */
  readonly customSections = new Map<string, string>();
  private hpDie: number | null = null;

  readonly tagger: Tagger;

  constructor(tagger: Tagger) {
    this.tagger = tagger;
  }

  private get conditions(): string[] {
    return this.tagger.index.conditions;
  }

  parseTypeLine(input: string, name: string): Monster {
    let s = strip(stripMd(input), ' ,');
    // "Medium humanoid (any alignment)": the alignment in the parentheses, no comma
    if (!s.includes(',')) {
      s = s.replace(
        /^(.*?)\s*\(((?:any|unaligned|typically|usually|generally|often|lawful|chaotic|neutral|good|evil)[^)]*?)\)\s*$/i,
        '$1, $2',
      );
    }
    const m =
      /^(swarm of )?(tiny|small|medium|large|huge|gargantuan)(?:\s+or\s+(tiny|small|medium|large|huge|gargantuan))?\s+(.+?)(?:\s*\(([^)]*)\))?\s*,\s*(.+)$/i.exec(
        s,
      );
    if (!m) {
      const m3 =
        /^(swarm of )?(tiny|small|medium|large|huge|gargantuan)(?:\s+or\s+(tiny|small|medium|large|huge|gargantuan))?\s+(?:swarm of (tiny|small|medium|large|huge|gargantuan)\s+)?([a-z]+?)s?(?:\s*\(([^)]*)\))?\s*$/i.exec(
          s,
        );
      if (m3) {
        // no alignment printed (2024 books may leave it out)
        const [, , sz, sz2, swsz, typRaw, tags] = m3;
        const typ =
          (
            {
              monstrositie: 'monstrosity',
              monstrosities: 'monstrosity',
            } as Record<string, string>
          )[typRaw.toLowerCase()] ?? typRaw.toLowerCase();
        const tobj: Record<string, unknown> = { type: typ };
        if (swsz) tobj.swarmSize = SIZES[swsz.toLowerCase()];
        if (tags)
          tobj.tags = tags
            .split(',')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean);
        return {
          size: [
            SIZES[sz.toLowerCase()],
            ...(sz2 ? [SIZES[sz2.toLowerCase()]] : []),
          ],
          type: Object.keys(tobj).length > 1 ? tobj : tobj.type,
        };
      }
      const m2 = /^(?:great\s+)?(\w+)(?:\s*\(([^)]*)\))?\s*,\s*(.+)$/i.exec(s);
      if (m2 && this.hpDie) {
        this.warn.push(
          `${name}: type line ${pyRepr(s)} has no size; size from hit die d${this.hpDie}`,
        );
        const sz = (
          {
            6: 'small',
            8: 'medium',
            10: 'large',
            12: 'huge',
            20: 'gargantuan',
            4: 'tiny',
          } as Record<number, string>
        )[this.hpDie];
        return this.parseTypeLine(
          `${sz} ${m2[1]}${m2[2] ? ` (${m2[2]})` : ''}, ${m2[3]}`,
          name,
        );
      }
      this.warn.push(`${name}: type line unparsed: ${pyRepr(s)}`);
      return {};
    }
    const out: Monster = {};
    const [, , sz, sz2, typRaw, tags, alRaw] = m;
    out.size = [
      SIZES[sz.toLowerCase()],
      ...(sz2 ? [SIZES[sz2.toLowerCase()]] : []),
    ];
    const typ = typRaw.trim().toLowerCase();
    let tobj: Record<string, unknown> = { type: typ };
    const sm = /^swarm of (tiny|small|medium|large|huge) (\w+)/.exec(typ);
    if (sm) {
      let t = sm[2];
      t = t.endsWith('s') && t !== 'fiends' ? t.slice(0, -1) : t;
      tobj = {
        type: sm[2] === 'beasts' ? 'beast' : t,
        swarmSize: SIZES[sm[1]],
      };
    }
    if (tags)
      tobj.tags = tags
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
    out.type = Object.keys(tobj).length > 1 ? tobj : tobj.type;
    let al = alRaw.trim().toLowerCase();
    let prefix = '';
    for (const p of ['generally ', 'typically ', 'usually ', 'often ']) {
      if (al.startsWith(p)) {
        prefix = p;
        al = al.slice(p.length);
      }
    }
    if (al in ALIGN) out.alignment = ALIGN[al];
    else {
      this.warn.push(`${name}: alignment ${pyRepr(al)} -> special`);
      out.alignment = [{ special: al }];
    }
    if (prefix) out.alignmentPrefix = prefix;
    return out;
  }

  static splitList(s: string): string[] {
    return s
      .split(/,\s*(?:and\s+)?|\s+and\s+/)
      .filter((p) => p.trim())
      .map((p) => rstrip(p.trim(), '.').toLowerCase());
  }

  parseDamage(input: string, key: string, name: string): unknown[] {
    const s = rstrip(input.trim(), '.');
    const out: unknown[] = [];
    for (const part of s
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)) {
      if (/\b(from|that|while|except|if|when)\b/.test(part)) {
        const m = /^(.*?)\s+((?:from|that|while|except|if|when)\b.*)$/.exec(
          part,
        );
        const types = m
          ? StatblockReader.splitList(m[1]).filter((t) =>
              DAMAGE_TYPES.includes(t),
            )
          : [];
        if (m && types.length)
          out.push({ [key]: types, note: m[2], cond: true });
        else out.push({ special: part });
      } else {
        for (const t of StatblockReader.splitList(part)) {
          if (DAMAGE_TYPES.includes(t)) out.push(t);
          else {
            this.warn.push(`${name}: ${key} item ${pyRepr(t)} -> special`);
            out.push({ special: t });
          }
        }
      }
    }
    return out;
  }

  parseSpeed(input: string, name: string): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    let s = rstrip(input.split('ft ').join('ft. '), '.');
    s = s.replace(/\b(\d+)\s*(?:feet|foot)\b/gi, '$1 ft.');
    s = s
      .replace(/\bswimming\b/gi, 'swim')
      .replace(/\bflying\b/gi, 'fly')
      .replace(/\bclimbing\b/gi, 'climb');
    s = s.replace(
      /(\d+(?:[.,]\d+)?)\s*m\b/g,
      (_m, v: string) =>
        `${pyRound(Number(v.replace(',', '.')) / 1.5) * 5} ft.`,
    );
    s = s.replace(/(?<=ft\.) (?=(?:fly|swim|climb|burrow) \d)/g, ', '); // "30 ft. climb 30 ft." (missing comma)
    for (const part of s
      .split(/,(?![^()]*\))/)
      .map((p) => p.trim())
      .filter(Boolean)) {
      const m =
        /^(walk|fly|swim|climb|burrow)?\s*(\d+)\s*ft\.?\s*(\(.*\))?/i.exec(
          part,
        );
      if (!m) {
        this.warn.push(`${name}: speed part ${pyRepr(part)}`);
        continue;
      }
      const mode = (m[1] ?? 'walk').toLowerCase();
      const val = Number(m[2]);
      const cond = m[3];
      if (cond && cond.toLowerCase().includes('hover')) out.canHover = true;
      out[mode] = cond ? { number: val, condition: cond } : val;
    }
    if (!('walk' in out)) out.walk = 0;
    return out;
  }

  parseAc(input: string, _name: string): unknown[] {
    const s = input.trim();
    // "12 (15 with mage armour)": the second value is its own AC entry, as in the SRD mage
    const mw =
      /^(\d+)\s*\((\d+) with (?:the )?(mage armou?r|barkskin|shield of faith)\)\s*$/i.exec(
        s,
      );
    if (mw) {
      const sp = mw[3].toLowerCase().startsWith('mage')
        ? 'mage armor'
        : mw[3].toLowerCase();
      return [
        Number(mw[1]),
        {
          ac: Number(mw[2]),
          // "mage armour": the book's words (decision 66)
          condition: `with ${spellLink(sp, '', mw[3])}`,
          braces: true,
        },
      ];
    }
    const m = /^(\d+)\s*(?:\((.*)\))?\s*(.*)$/.exec(s);
    if (!m) return [{ special: s }];
    const [, ac, frm, rest] = m;
    const obj: Record<string, unknown> = { ac: Number(ac) };
    const items = this.tagger.index.items;
    if (frm) {
      const from: string[] = [];
      for (let f of frm.split(',').map((x) => x.trim())) {
        f = NOT_ITEMS[f.toLowerCase()] ?? f;
        f = f.replace(/\bmage armour\b/gi, (w) =>
          spellLink('mage armor', '', w),
        );
        const low = ARMOR_ALIAS[f.toLowerCase()] ?? f.toLowerCase();
        const pm = /^([+]\d) (.+)$/.exec(low);
        if (pm && items.has(ARMOR_ALIAS[pm[2]] ?? pm[2])) {
          from.push(`{@item ${pm[1]} ${ARMOR_ALIAS[pm[2]] ?? pm[2]}|dmg}`);
          continue;
        }
        const hit = items.get(low);
        if (hit) from.push(`{@item ${low}|${hit[1].toLowerCase()}}`);
        else from.push(f);
      }
      obj.from = from;
    }
    if (strip(rest, ' -—|')) obj.condition = rest.trim();
    return Object.keys(obj).length > 1 ? [obj] : [Number(ac)];
  }

  /** 2024 stat block header. */
  parseHeader2024(linesIn: string[], name: string): Monster {
    const mon: Monster = { _v2024: true };
    let acAt = linesIn.findIndex((l) => NEW_AC.test(l.trim()));
    if (acAt < 0) acAt = 1;
    // the type line is just above the AC line (the name may be far above, past lore sections)
    const typeLine =
      [...linesIn.slice(1, acAt)]
        .reverse()
        .find((l) => SIZE_START.test(lstrip(stripMd(l), '# '))) ?? null;
    const lines = [
      linesIn[0],
      ...(typeLine != null ? [typeLine] : []),
      ...linesIn.slice(acAt),
    ];
    const hd = /HP\**\s*\d+\s*\(\d+d(\d+)/.exec(lines.join(' '));
    this.hpDie = hd ? Number(hd[1]) : null;
    if (typeLine != null)
      Object.assign(
        mon,
        this.parseTypeLine(lstrip(stripMd(typeLine), '# '), name),
      );
    else this.warn.push(`${name}: no type line`);
    // abilities: STR score MOD SAVE, in a table or in text
    const flatAll = lines
      .slice(1)
      .map((l) => l.replace(IMAGE, ' '))
      .join(' ');
    const ab = [
      ...flatAll.matchAll(
        /\b(STR|DEX|CON|INT|WIS|CHA)\b[\s|*]*(\d{1,2})[\s|*]*([+\-−–]\s*\d+)[\s|*]*([+\-−–]\s*\d+)/g,
      ),
    ];
    const saves: Record<string, string> = {};
    for (const [, kRaw, score, mod, save] of ab) {
      const k = kRaw.toLowerCase();
      mon[k] = Number(score);
      if (num(mod) !== abilityMod(Number(score)))
        this.warn.push(
          `${name}: ${k} ${score} mod mismatch (${num(mod)} vs ${abilityMod(Number(score))})`,
        );
      if (num(save) !== num(mod)) saves[k] = signed(num(save));
    }
    if (ab.length > 0 && ab.length < 6)
      this.warn.push(`${name}: only ${ab.length} ability scores found`);
    if (Object.keys(saves).length) mon.save = saves;
    let flat = lines
      .slice(1)
      .filter(
        (l, i) => !l.trim().startsWith('|') && !(typeLine != null && i === 0),
      )
      .map(stripMd)
      .join(' ')
      .replace(/\s+/g, ' ');
    flat = flat.replace(/\bChallenge\b(?=\s*[\d½¼⅛/]+\s*\(XP)/g, 'CR'); // some 2024 books keep the old label
    const f = fieldsOf(
      flat,
      new RegExp(`\\b(${NEW_LABELS.join('|')})\\b`),
      ' .:;',
    );
    if ('AC' in f) mon.ac = this.parseAc(f.AC, name);
    const hp = f.HP ?? '';
    const hm = /^(\d+)\s*\(([^)]+)\)\s*$/.exec(hp);
    mon.hp = hm
      ? { average: Number(hm[1]), formula: diceText(hm[2]) }
      : { special: hp };
    if ('Speed' in f) mon.speed = this.parseSpeed(f.Speed, name);
    const cr = f.CR ?? '';
    const cm = /^([\d/½¼⅛]+)/.exec(cr);
    let pb: number | null = null;
    if (cm) {
      const crv = cm[1]
        .replace('½', '1/2')
        .replace('¼', '1/4')
        .replace('⅛', '1/8');
      const lair = /([\d,]+) in lair/.exec(cr);
      mon.cr = lair
        ? { cr: crv, xpLair: Number(lair[1].replace(/,/g, '')) }
        : crv;
      const pbm = /PB \+?(\d+)/.exec(cr);
      pb = pbm ? Number(pbm[1]) : pbOfCr(crv);
    } else if (!NO_CR.test(cr.trim()))
      this.warn.push(`${name}: CR unparsed ${pyRepr(cr)}`);
    if ('Initiative' in f && 'dex' in mon) {
      const im = /^([+\-−–]?\d+)/.exec(f.Initiative.replace(/ /g, ''));
      if (im) {
        const init = num(im[1]);
        const dmod = abilityMod(mon.dex as number);
        const k = [1, 2].find((x) => pb && init === dmod + x * pb);
        if (k) mon.initiative = { proficiency: k };
        else if (init !== dmod) mon.initiative = init;
      }
    }
    if ('Skills' in f) {
      const sk: Record<string, string> = {};
      for (const [, k, v] of f.Skills.replace(/,/g, ' ').matchAll(
        /([A-Za-z ]+?)\s*\+\s*(\d+)/g,
      )) {
        const key = k.trim().toLowerCase();
        if (SKILLS.includes(key)) sk[key] = `+${v}`;
      }
      mon.skill = sk;
    }
    const conds = this.conditions;
    for (const [lab, key] of [
      ['Vulnerabilities', 'vulnerable'],
      ['Resistances', 'resist'],
      ['Immunities', 'immune'],
    ] as const) {
      if (!(lab in f)) continue;
      // "Bludgeoning, Necrotic; Charmed, Frightened": each word sorted by what it is; a word that is neither a
      // damage type nor a condition (a book's own condition) goes with its neighbours
      const dmg: string[] = [];
      const cond: string[] = [];
      f[lab].split(';').forEach((part, pi) => {
        const toks = part
          .split(/,(?![^()]*\))|\band\b/)
          .filter((t) => strip(t, ' .'))
          .map((t) => t.trim());
        const kinds = toks.map((t) =>
          conds.includes(strip(t.toLowerCase(), ' .'))
            ? 'c'
            : DAMAGE_TYPES.some((d) => t.toLowerCase().includes(d)) ||
                t.toLowerCase().includes('nonmagical')
              ? 'd'
              : '?',
        );
        const side =
          (kinds.includes('c') && !kinds.includes('d')) ||
          (pi > 0 && !kinds.includes('d'))
            ? 'c'
            : 'd';
        toks.forEach((t, i) =>
          ((kinds[i] !== '?' ? kinds[i] : side) === 'c' ? cond : dmg).push(
            strip(t, ' .'),
          ),
        );
      });
      if (dmg.length)
        mon[key] = this.parseDamage(dmg.join(', ').toLowerCase(), key, name);
      if (cond.length) {
        // a book's own condition isn't one the schema knows: kept as text
        if (key === 'immune')
          mon.conditionImmune = cond.map((c) =>
            conds.includes(c.toLowerCase()) ? c.toLowerCase() : { special: c },
          );
        else mon._condres = cond.join(', ');
      }
    }
    if ('Gear' in f) mon._gearText = f.Gear;
    if ('Senses' in f) {
      const sen = f.Senses;
      const pm = /Passive Perception\s*(\d+)/i.exec(sen);
      if (pm) mon.passive = Number(pm[1]);
      const others = sen
        .replace(/Passive Perception\s*\d+/gi, '')
        .split(/[,;]/)
        .filter((x) => strip(x, ' .,;'))
        .map((x) => x.trim());
      if (others.length)
        mon.senses = others.map((o) =>
          strip(o, ' .').replace(/(\d+)\s*(?:feet|ft)\b\.?/g, '$1 ft.'),
        );
    }
    if ('Languages' in f) {
      const lg = f.Languages.trim();
      if (strip(lg, '-—– ') && lg.toLowerCase() !== 'none')
        mon.languages = lg
          .split(/[,;](?![^()]*\))/)
          .filter((x) => x.trim())
          .map((x) => x.trim());
    }
    const noCr = NO_CR.test(cr.trim());
    for (const need of ['ac', 'hp', 'speed', 'cr'])
      if (!(need in mon) && !(need === 'cr' && noCr))
        this.warn.push(`${name}: missing ${need}`);
    return mon;
  }

  /** lines: the markdown lines from the name line to the Challenge (or PB) line. */
  parseHeader(linesIn: string[], name: string): Monster {
    if (linesIn.some((l) => NEW_AC.test(l.trim())))
      return this.parseHeader2024(linesIn, name);
    const mon: Monster = {};
    let typeLine: string | null = null;
    const m =
      /\*(?:\s*)((?:swarm of )?(?:tiny|small|medium|large|huge|gargantuan)\b[^*]*)\*/i.exec(
        linesIn[0],
      );
    if (m) typeLine = m[1];
    else
      typeLine =
        linesIn.slice(1, 6).find((l) => SIZE_START.test(stripMd(l))) ?? null;
    const hd = /Hit Points\**\s*\**\s*\d+\s*\(\d+d(\d+)/.exec(
      linesIn.join(' '),
    );
    this.hpDie = hd ? Number(hd[1]) : null;
    if (typeLine != null)
      Object.assign(mon, this.parseTypeLine(typeLine, name));
    else this.warn.push(`${name}: no type line`);
    const lines = linesIn.map((l) => l.replace(IMAGE, ' '));
    const typeFlat = stripMd(typeLine ?? '@@');
    let flat = lines
      .slice(1)
      .filter((l) => stripMd(l) !== typeFlat)
      .map(stripMd)
      .join(' ');
    if (typeLine != null && flat.includes(stripMd(typeLine)))
      flat = flat.replace(stripMd(typeLine), ' ');
    const ab = [...flat.matchAll(ABIL_RE)];
    if (ab.length >= 6) {
      // The bracketed number isn't checked against the score: where it differs, the book printed the
      // save there (proficiency and other bonuses in), not a misprint. The modifier follows from the score.
      ABIL6.forEach((k, i) => {
        mon[k] = Number(ab[i][1]);
      });
    } else this.warn.push(`${name}: only ${ab.length} ability scores found`);
    flat = flat.replace(ABIL_RE, ' ');
    flat = flat.replace(
      /\b(STR|DEX|CON|INT|WIS|CHA)\b(?![\s,]*[+\-−]\s*\d)/g,
      ' ',
    ); // keep "CHA +6" in saving throws
    const fields = fieldsOf(
      flat,
      new RegExp(`\\b(${LABELS.join('|')})\\b:?`),
      ' .:',
    );
    if ('Armor Class' in fields)
      mon.ac = this.parseAc(fields['Armor Class'], name);
    const hp = fields['Hit Points'] ?? '';
    const hm = /^(\d+)\s*\(([^)]+)\)\s*$/.exec(hp);
    mon.hp = hm
      ? { average: Number(hm[1]), formula: diceText(hm[2]) }
      : { special: hp };
    if ('Speed' in fields) mon.speed = this.parseSpeed(fields.Speed, name);
    if ('Saving Throws' in fields) {
      const save: Record<string, string> = {};
      for (const [, k, v] of fields['Saving Throws'].matchAll(
        /(Str|Dex|Con|Int|Wis|Cha)\w*[\s,]*\+\s*(\d+)/gi,
      ))
        save[k.toLowerCase().slice(0, 3)] = `+${v}`;
      mon.save = save;
    }
    if ('Skills' in fields) {
      const sk: Record<string, string> = {};
      for (const [, kRaw, v] of fields.Skills.replace(/,/g, ' ').matchAll(
        /([A-Za-z ]+?)\s*\(?\+\s*(\d+)\)?/g,
      )) {
        let k = kRaw.trim().toLowerCase();
        if (!SKILLS.includes(k)) {
          const c = closeMatches(k, SKILLS, 1, 0.7);
          this.warn.push(
            `${name}: skill ${pyRepr(k)} -> ${c.length ? c[0] : 'DROPPED'} (source typo)`,
          );
          if (!c.length) continue;
          k = c[0];
        }
        sk[k] = `+${v}`;
      }
      mon.skill = sk;
    }
    for (const [lab, key] of [
      ['Damage Vulnerabilities', 'vulnerable'],
      ['Damage Resistances', 'resist'],
      ['Damage Immunities', 'immune'],
    ] as const) {
      if (lab in fields && strip(fields[lab], '-— '))
        mon[key] = this.parseDamage(fields[lab], key, name);
    }
    if ('Condition Immunities' in fields) {
      const conds = this.conditions;
      const ci: unknown[] = [];
      const toks = StatblockReader.splitList(
        fields['Condition Immunities'],
      ).flatMap((t) => {
        const words = t.split(/\s+/).filter(Boolean);
        return words.every((x) => conds.includes(x)) ? words : [t];
      });
      for (const c of toks) {
        if (conds.includes(c)) ci.push(c);
        else if (c) {
          this.warn.push(`${name}: condition immunity ${pyRepr(c)} -> special`);
          ci.push({ special: c });
        }
      }
      mon.conditionImmune = ci;
    }
    if ('Condition Resistances' in fields)
      mon._condres = fields['Condition Resistances'];
    if ('Senses' in fields) {
      const sen = fields.Senses;
      const pm = /passive Perception\s*(\d+)/i.exec(sen);
      if (pm) mon.passive = Number(pm[1]);
      const others = sen
        .replace(/passive Perception\s*\d+/gi, '')
        .split(',')
        .filter((x) => strip(x, ' .,'))
        .map((x) => x.trim().split('true sight').join('truesight'));
      if (others.length)
        mon.senses = others.map((o) =>
          strip(o, ' .').replace(/(\d+)\s*(?:feet|ft)\b\.?/g, '$1 ft.'),
        );
    }
    if ('Languages' in fields) {
      const lg = fields.Languages.trim();
      if (lg && strip(lg, '-—– ') !== '')
        mon.languages = lg
          .split(/,(?![^()]*\))/)
          .filter((x) => x.trim())
          .map((x) => x.trim());
    }
    if ('Challenge' in fields) {
      const cm = /^([\d/½¼⅛]+)/.exec(fields.Challenge.trim());
      const cr = cm
        ? cm[1].replace('½', '1/2').replace('¼', '1/4').replace('⅛', '1/8')
        : null;
      if (cr) mon.cr = cr;
      else if (!NO_CR.test(fields.Challenge.trim()))
        this.warn.push(`${name}: CR unparsed ${pyRepr(fields.Challenge)}`);
    }
    const pb = fields['Proficiency Bonus'] ?? '';
    if (pb && !/^\+?\d+$/.test(pb.trim())) mon.pbNote = pb.trim();
    const noCr = NO_CR.test((fields.Challenge ?? '').trim());
    for (const need of ['ac', 'hp', 'speed', 'cr'])
      if (!(need in mon) && !(need === 'cr' && noCr))
        this.warn.push(`${name}: missing ${need}`);
    return mon;
  }

  /** "**Name.** text" → [name, text], or null when the line doesn't start an entry. */
  static entryStart(line: string): [string, string] | null {
    const s = line.trim();
    // an export that lost the bold: "*Multiattack.* The ooze ...", "*Tentacle. Melee Weapon Attack:* your ..."
    const it =
      /^\*(?![*\s])([A-Z][^*.]{0,59}?)\.(?:\s+([^*]+?))?\*(?!\*)\s+(\S.*)$/.exec(
        s,
      );
    if (it) return [it[1].trim(), it[2] ? `*${it[2]}* ${it[3]}` : it[3]];
    if (!(
      s.startsWith('**') ||
      s.startsWith('- **') ||
      s.startsWith('* **') ||
      s.startsWith('***')
    ))
      return null;
    const m = /^(?:[-*]\s+)?\*\*\*?([^*]+?)\*\*\*?([.!:]?)\s*(.*)$/.exec(s);
    if (!m) return null;
    let [, nm, punct, rest] = m;
    nm = nm.trim();
    if (/[.!:?]$/.test(nm) || punct || rest.startsWith('.')) {
      nm = rstrip(nm, '.:').trim();
      rest = lstrip(rest, '.').trim();
      return nm.length > 90 ? null : [nm, rest];
    }
    return null;
  }

  /** The section a line opens ("action", "legendary", "custom:epic actions"), or null. */
  sectionOf(line: string): string | null {
    const s = strip(stripMd(line).toLowerCase(), ' :');
    const t = line.trim();
    if (this.customSections.has(s) && t.startsWith('#')) return `custom:${s}`;
    // a book's own kind of action as a heading ("## Epic Actions"): one entry with its sub-entries.
    // Lair actions belong to a legendary group, not the stat block.
    if (
      t.startsWith('#') &&
      /^[a-z]+ actions$/.test(s) &&
      !(s in SECTION_NAMES) &&
      s !== 'lair actions'
    ) {
      this.customSections.set(s, 'action');
      return `custom:${s}`;
    }
    if (t.startsWith('#') || /^[A-Za-z ]+$/.test(t) || t.startsWith('**'))
      return SECTION_NAMES[s] ?? null;
    return null;
  }

  /** [name line, AC line, header end line] for each stat block. */
  findStatblocks(L: string[]): [number, number, number][] {
    const out: [number, number, number][] = [];
    const headKey = (l: string) =>
      stripMd(l.replace(SPAN, ''))
        .trim()
        .toLowerCase()
        .replace(/\s*\(.*?\)\s*/g, '');
    // a heading the book repeats ("Combat Tactics", "Harvestable Components (Rare)") is a section, not a name
    const hcount = new Map<string, number>();
    for (const l of L)
      if (l.trimStart().startsWith('#'))
        hcount.set(headKey(l), (hcount.get(headKey(l)) ?? 0) + 1);
    const repeated = new Set(
      [...hcount].filter(([, n]) => n >= 3).map(([k]) => k),
    );
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      const newStyle = NEW_AC.test(l.trim());
      if (!newStyle) {
        if (
          !/Armor Class\**\s*\|?\s*\**\s*\d/.test(l) &&
          !/^\|?\s*\**Armor Class/.test(l.trim())
        )
          continue;
        if (
          !/Armor Class \d+ \+ PB|Armor Class\** \d/.test(l) &&
          !l.slice(0, 40).includes('Armor Class')
        )
          continue;
        // a table row naming Armor Class with no value after it (a book's table of terms: "| Armor Class | AC |
        // A measure of defenses …") is no stat block
        if (l.trim().startsWith('|')) {
          const cells = l.split('|').map((c) => stripMd(c).trim());
          const at = cells.findIndex((c) => /^Armor Class\b/.test(c));
          if (
            at >= 0 &&
            !/\d/.test(cells[at]) &&
            !/^\d/.test(cells[at + 1] ?? '')
          )
            continue;
        }
      }
      // look back for the name line
      let nameIdx: number | null = null;
      for (let j = i - 1; j >= Math.max(0, i - 10); j--) {
        const s = L[j].replace(SPAN, '').trim();
        if (!s || s.startsWith('![') || /^\*[^*]+\*$/.test(s)) continue;
        const st = stripMd(s);
        if (
          (/^(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b/i.test(
            st,
          ) &&
            !s.startsWith('#')) ||
          (s.startsWith('#') &&
            /^(tiny|small|medium|large|huge|gargantuan)\b/i.test(st))
        )
          continue;
        // a section heading ("#### Reactions") sits between a name and its block when marker loses the columns
        if (s.startsWith('#') && SECTION_NAMES[strip(st.toLowerCase(), ' :')])
          continue;
        // a field of the block above ("**Speed** 30 ft."): two blocks side by side, and this one's name is lost
        const bold = /^\*\*([^*]+?)\**:?\*\*/.exec(s);
        if (bold && LABELS.includes(strip(bold[1], ' .:'))) break;
        if (s.startsWith('#') || bold || /^\*\*[^*]+\*\*.*$/.test(s))
          nameIdx = j;
        break;
      }
      if (nameIdx == null && newStyle) {
        // 2024 books put lore sections between the creature's heading and its stat block: the nearest heading
        // above that isn't one of those names the creature
        for (let j = i - 1; j > Math.max(0, i - 200); j--) {
          const t = L[j].trim();
          if (!t.startsWith('#')) continue;
          const ht = stripMd(t.replace(SPAN, '')).trim().toLowerCase();
          if (
            !LORE_HEADINGS.test(ht) &&
            !repeated.has(ht.replace(/\s*\(.*?\)\s*/g, '')) &&
            !/^(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b/i.test(
              ht,
            )
          ) {
            nameIdx = j;
            break;
          }
        }
      }
      if (nameIdx == null) {
        this.warn.push(`AC at line ${i + 1} with no name line`);
        continue;
      }
      // header end: the Challenge line (+PB on a following line); a summon's is "—"
      const lim = Math.min(L.length, i + 45);
      let k = i;
      while (
        k < lim &&
        !/Challenge\**\s*\**\s*(?:[\d½¼⅛]|[—–-]\s*(?:\*|$))/.test(L[k]) &&
        !/^\|\s*Challenge/.test(L[k]) &&
        !(newStyle && NEW_CR.test(L[k]))
      )
        k++;
      if (k >= lim && newStyle) {
        // no CR printed: the header ends before the first section heading
        const k2 = range(i, lim).find((x) =>
          /^#+\s*\**(Traits|Actions|Bonus Actions|Reactions|Legendary Actions)\b/.test(
            L[x].trim(),
          ),
        );
        if (k2) {
          this.warn.push(`line ${i + 1}: no CR line`);
          k = k2 - 1;
        }
      }
      if (
        k >= lim &&
        !newStyle &&
        L.slice(i, i + 14).filter((x) => /Hit Points|Speed/.test(x)).length >= 2
      ) {
        // the Challenge line (and often the ability table) lost from the markdown: the header ends before the
        // first entry or section; the converter reads the CR and the scores from the PDF
        const k2 = range(i + 1, lim).find(
          (x) =>
            /^#+\s*\**(Actions|Reactions|Bonus Actions|Legendary Actions)\b/.test(
              L[x].trim(),
            ) ||
            /^\*{2,3}_?[A-Z][^*]{0,60}?(?:\.\*{2,3}|\*{2,3}\.)\s/.test(
              L[x].trim(),
            ),
        );
        if (k2) {
          this.warn.push(
            `line ${i + 1}: no Challenge line, stat block read up to the first entry`,
          );
          k = k2 - 1;
        }
      }
      if (k >= lim) {
        this.warn.push(`line ${i + 1}: no Challenge line`);
        continue;
      }
      if (!L[k].includes('Proficiency') && !newStyle) {
        for (let k2 = k + 1; k2 < k + 4; k2++) {
          if ((L[k2] ?? '').includes('Proficiency Bonus')) {
            k = k2;
            break;
          }
        }
      }
      out.push([nameIdx, i, k]);
    }
    return out;
  }

  /** Where a stat block's body ends: [end line (exclusive), why]. */
  bodyExtent(L: string[], start: number, stopAt: number): [number, string] {
    let cur = 'trait';
    let lastText = '';
    let nLeg = 0;
    for (let i = start; i < stopAt; i++) {
      const s = L[i].trim();
      if (!s || s.startsWith('![')) continue;
      const sec = this.sectionOf(s);
      if (sec) {
        cur = sec.startsWith('custom:') ? 'trait' : sec;
        lastText = sec.startsWith('custom:') ? 'custom:' : '';
        continue;
      }
      if (s.startsWith('#')) return [i, 'heading'];
      if (s.startsWith('>') || s.startsWith('|')) return [i, 'quote/table'];
      if (StatblockReader.entryStart(s)) {
        if (cur === 'legendary') nLeg++;
        lastText = s;
        continue;
      }
      if (SPELL_LINE.test(s) || /^[-*]\s/.test(s)) {
        lastText = s;
        continue;
      }
      if (cur === 'legendary' && nLeg === 0 && STD_LEG.test(s)) {
        lastText = s;
        continue;
      }
      const mech =
        /saving throw|hit points|\bDC ?\d|damage|\bthe target|On a (failure|success)|\bits turns?\b|bonus action|\breaction\b/.test(
          s,
        );
      if (
        lastText &&
        (!/[.!?)”"]\**$/.test(lastText) ||
          lastText.endsWith(':') ||
          isLower(s[0]) ||
          mech)
      ) {
        lastText = s;
        continue;
      }
      return [i, 'prose'];
    }
    return [stopAt, 'next'];
  }

  static cleanName(line: string): string {
    // a type line exported on the name line: "### **Bog Crawler** *Large beast, unaligned*"
    let n = line.replace(
      /\s*\*\s*(?:swarm of )?(?:tiny|small|medium|large|huge|gargantuan)\b[^*]*,[^*]*\*\s*$/i,
      '',
    );
    n = stripMd(n)
      .replace(/\s*\\?\*$/, '')
      .trim();
    // marker can join the block's first section heading to the name: "Giant Venus Fly Rat Actions"
    n =
      n.replace(
        /\s+(?:bonus |legendary |mythic )?(?:actions|reactions|traits)$/i,
        '',
      ) || n;
    return headingName(n);
  }

  parseSpellList(txtIn: string): [string, string[]] {
    const txt = txtIn.trim().replace(/^[-*]\s*/, '');
    const colon = txt.indexOf(':');
    const head = colon < 0 ? txt : txt.slice(0, colon);
    const rest = colon < 0 ? '' : txt.slice(colon + 1);
    const out: string[] = [];
    const spells = this.tagger.index.spells;
    for (const part of rest.split(/,(?![^()]*\))/)) {
      let p = part
        .trim()
        .replace(/[\\*.]+$/, '')
        .trim();
      p = p.replace(/^[\\*]+/, '*');
      if (!p) continue;
      const m = /^\**\*?([^*(]+?)\*?\**\s*(\(.*\))?\s*\**$/.exec(p);
      const nm = strip((m ? m[1] : p).trim(), '*');
      const extra = m && m[2] ? ` ${m[2]}` : '';
      const bare = strip(nm.toLowerCase(), '\\* ');
      // the SRD's name for a spell the site names after its inventor, and a British
      // spelling ("mage armour"), find it through spellKey
      const alias = SPELL_ALIAS[bare] ?? bare;
      const key = spellKey(this.tagger.index, alias);
      const hit = spells.get(key);
      if (hit)
        out.push(
          spellLink(
            key,
            hit[1] === 'PHB' ? '' : hit[1].toLowerCase(),
            // the book's words, when the site names the spell after its inventor or the book
            // spells it the British way; a misprint shows the corrected name (decision 66)
            key === alias || alias !== bare ? undefined : nm,
          ) + extra,
        );
      else {
        this.tagger.unresolved.push(`spell:${nm}`);
        out.push(`{@i ${nm}}${extra}`);
      }
    }
    return [stripMd(head).toLowerCase(), out];
  }

  buildSpellcasting(
    entry: BodyEntry,
    displayAs: string,
  ): Record<string, unknown> {
    const t = this.tagger;
    const head = (entry.entries as string[]).join(' ');
    const sc: Record<string, unknown> = {
      name: entry.name,
      type: 'spellcasting',
      headerEntries: [t.convert(head)],
    };
    const am = /(Intelligence|Wisdom|Charisma)/.exec(head);
    if (am) sc.ability = am[1].slice(0, 3).toLowerCase();
    const sub = (k: string) => (sc[k] ??= {}) as Record<string, unknown>;
    for (const line of entry._spells ?? []) {
      const [key, spells] = this.parseSpellList(line);
      if (key.startsWith('at will')) sc.will = spells;
      else if (/^\d+\/day/.test(key))
        sub('daily')[
          /^(\d+)/.exec(key)![1] + (key.includes('each') ? 'e' : '')
        ] = spells;
      else if (/^\d+\/rest/.test(key))
        sub('rest')[
          /^(\d+)/.exec(key)![1] + (key.includes('each') ? 'e' : '')
        ] = spells;
      else if (key.startsWith('cantrip')) sub('spells')['0'] = { spells };
      else {
        const lv = /^(\d+)/.exec(key)![1];
        const sl = /(\d+)\s*slot/.exec(line);
        const d: Record<string, unknown> = { spells };
        if (sl) d.slots = Number(sl[1]);
        sub('spells')[lv] = d;
      }
    }
    if (displayAs !== 'trait') sc.displayAs = displayAs;
    if (entry._after?.length)
      sc.footerEntries = entry._after.map((x) => t.convert(x));
    return sc;
  }

  toList(items: string[]): Record<string, unknown> {
    const t = this.tagger;
    return {
      type: 'list',
      style: 'list-hang-notitle',
      items: items.map((it) => {
        const h = StatblockReader.entryStart(it);
        return h
          ? { type: 'item', name: rstrip(h[0], '.'), entry: t.convert(h[1]) }
          : t.convert(it.replace(/^[-*]\s+/, ''));
      }),
    };
  }

  /** The traits and action sections below the header. Returns the fields and the images found. */
  parseBody(linesIn: string[], name: string): [Monster, string[]] {
    const t = this.tagger;
    // two entries run together on one line ("... damage. **Loathsome Presence.** Wisdom Saving Throw ..."): one each
    const lines = linesIn.flatMap((l) =>
      l.split(
        /(?<=[.!?)])\s+(?=\*\*(?:[A-Z][\p{L}\p{N}_’'-]*)(?: [\p{L}\p{N}_’'/;()–-]+){0,8}\.\*\*\s)/u,
      ),
    );
    const secs = new Map<string, BodyEntry[]>();
    const push = (sec: string, e: BodyEntry) => {
      if (!secs.has(sec)) secs.set(sec, []);
      secs.get(sec)!.push(e);
    };
    let cur = 'trait';
    let entry: BodyEntry | null = null;
    const legIntro: string[] = [];
    const images: string[] = [];
    for (const raw of lines) {
      let s = raw.replace(SPAN, '').trim(); // page markers
      if (!s) continue;
      if (s.startsWith('![')) {
        const im = /\(([^)]+)\)/.exec(s);
        if (im) images.push(im[1]);
        continue;
      }
      const sec = this.sectionOf(s);
      if (sec && sec.startsWith('custom:')) {
        cur = this.customSections.get(sec.slice(7))!;
        entry = { name: title(stripMd(s)), entries: [], _custom: true };
        push(cur, entry);
        continue;
      }
      if (sec) {
        cur = sec;
        entry = null;
        continue;
      }
      if (entry?._custom && StatblockReader.entryStart(s) && !entry._closed) {
        const h = StatblockReader.entryStart(s)!;
        const sub: BodyEntry = { name: h[0], entries: h[1] ? [h[1]] : [] };
        (entry._subs ??= []).push(sub);
        entry._cur = sub;
        continue;
      }
      if (
        entry?._custom &&
        entry._cur &&
        !SPELL_LINE.test(s) &&
        !s.startsWith('- ')
      ) {
        entry._cur.entries.push(s);
        continue;
      }
      if (entry?._custom && entry._cur && SPELL_LINE.test(s)) {
        (entry._cur._spells ??= []).push(s);
        continue;
      }
      if (
        entry &&
        entry.name.toLowerCase().includes('spellcasting') &&
        /\*\*\s*(?:At Will|\d+\/Day)|At Will:|\d+\/Day Each:/.test(s)
      ) {
        // 2024 spell lists: "**At Will:** Mage Hand, Minor Illusion **1/Day Each:** Major Image", sometimes in the
        // same paragraph as the spellcasting sentence
        s = s.replace(
          /\*\*\s*((?:at will|\d+\/day(?: each)?|\d+\/rest(?: each)?|cantrips?)\b[^*:]*?)\s*:?\s*\*\*\s*:?/gi,
          '$1:',
        );
        const m = /(?:^|\s)(?=(?:at will|\d+\/day(?: each)?)\s*:)/i.exec(s);
        if (m && m.index > 0 && !entry._spells?.length) {
          entry.entries.push(s.slice(0, m.index).trim());
          s = s.slice(m.index).trim();
        }
        (entry._spells ??= []).push(
          ...s
            .split(/\s+(?=\d+\/day(?: each)?\s*:|at will\s*:)/i)
            .map((p) => p.trim())
            .filter(Boolean),
        );
        continue;
      }
      if (
        cur === 'legendary' &&
        entry == null &&
        !StatblockReader.entryStart(s)
      ) {
        legIntro.push(s);
        continue;
      }
      const h = StatblockReader.entryStart(s);
      const isBullet = /^[-*]\s/.test(s);
      if (h && !(isBullet && cur !== 'legendary' && entry != null)) {
        entry = { name: h[0], entries: h[1] ? [h[1]] : [] };
        push(cur, entry);
        continue;
      }
      if (entry == null) {
        entry = { name: '', entries: [] };
        push(cur, entry);
        this.warn.push(
          `${name}: orphan text in ${cur}: ${pyRepr(s.slice(0, 60))}`,
        );
      }
      if (SPELL_LINE.test(s)) {
        for (let p of s.split(/\s+(?=\d+\/day(?: each)?:|At will:)/)) {
          const fm = /\\\*\s*\\?\*?\s*([A-Z].*)$/.exec(p);
          if (fm) {
            (entry._after ??= []).push(`*${fm[1].trim()}`);
            p = p.slice(0, fm.index);
          }
          (entry._spells ??= []).push(p);
        }
        continue;
      }
      if (isBullet && entry._spells?.length) {
        // a list after the spell lists: shown below them
        (entry._after ??= []).push(s);
        continue;
      }
      if (isBullet) {
        if (entry._inlist == null) {
          entry._inlist = entry.entries.length;
          entry.entries.push({ _list: [] });
        }
        (entry.entries[entry._inlist] as { _list: string[] })._list.push(s);
        continue;
      }
      if (entry._spells?.length) {
        (entry._after ??= []).push(s);
        continue;
      }
      // a sentence split by a column or page break: "... plus 7" + "(2d6) necrotic damage."
      const last =
        entry.entries.length &&
        typeof entry.entries[entry.entries.length - 1] === 'string'
          ? (entry.entries[entry.entries.length - 1] as string)
          : null;
      if (
        last != null &&
        !/[.!?:]\**$/.test(last.trim()) &&
        (isLower(s[0]) || s[0] === '(')
      ) {
        entry.entries[entry.entries.length - 1] = `${last.trimEnd()} ${s}`;
        continue;
      }
      entry.entries.push(s);
    }

    const mon: Monster = {};
    const conv = (x: string | { _list: string[] }) =>
      typeof x === 'string' ? t.convert(x) : this.toList(x._list);
    for (const [sec, ents] of secs) {
      const out: Record<string, unknown>[] = [];
      for (const e of ents) {
        if (
          e.name.toLowerCase().includes('spellcasting') &&
          e._spells?.length
        ) {
          ((mon.spellcasting ??= []) as unknown[]).push(
            this.buildSpellcasting(e, sec),
          );
          continue;
        }
        if (e._custom) {
          const items = (e._subs ?? []).map((sub) => ({
            type: 'item',
            name: `${t.convert(sub.name, false)}.`,
            entries: [
              ...sub.entries.map(conv),
              ...(sub._spells ?? []).map((x) => t.convert(x)),
            ],
          }));
          out.push({
            name: e.name,
            entries: [
              ...e.entries.map(conv),
              { type: 'list', style: 'list-hang-notitle', items },
            ],
          });
          continue;
        }
        const ee = [
          ...e.entries.map(conv),
          ...[...(e._spells ?? []), ...(e._after ?? [])].map((x) =>
            t.convert(x),
          ),
        ];
        out.push(
          e.name
            ? { name: Tagger.recharge(t.convert(e.name, false)), entries: ee }
            : { entries: ee },
        );
      }
      if (out.length) mon[sec] = out;
    }
    if (legIntro.length) {
      const txt = legIntro.join(' ');
      const m = STD_LEG.exec(txt);
      const std =
        m &&
        /only at the end of another creature/.test(txt) &&
        txt.length < 330;
      if (m && Number(m[1]) !== 3) mon.legendaryActions = Number(m[1]);
      if (!std) mon.legendaryHeader = [t.convert(txt)];
    }
    return [mon, images];
  }
}

/** An entry while the body is read: text lines (or a list) and the spell lines and text after them. */
interface BodyEntry {
  name: string;
  entries: (string | { _list: string[] })[];
  _custom?: boolean;
  _closed?: boolean;
  _subs?: BodyEntry[];
  _cur?: BodyEntry;
  _spells?: string[];
  _after?: string[];
  _inlist?: number;
}

const range = (a: number, b: number): number[] =>
  Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
const isLower = (c: string | undefined): boolean =>
  !!c && c.toLowerCase() === c && c.toUpperCase() !== c;
/** Python's round(): half to even. */
const pyRound = (x: number): number => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
};
/** Python's repr() of a string, for warnings that read like the toolkit's. */
export function pyRepr(s: string): string {
  return s.includes("'") && !s.includes('"')
    ? `"${s}"`
    : `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}
