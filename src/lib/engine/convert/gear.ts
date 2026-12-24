/**
 * convert/gear.ts — what a creature wears, wields or carries, as site `gear`.
 *
 * A port of the Python toolkit's modifications.py `load_item_index`,
 * `gear_from_text` and `armor_class_from_gear`, and convert_book.py's "gear"
 * stage. The phrases after "wields", "wears", "carries" and "holds" are read
 * against an index of item names: the book's own items first, then the core
 * books' (the 2024 ones first for a 2024 book). "+N <base item>" and the
 * known variant names ("holy avenger longsword") become the core variants.
 * A copy of an unarmoured creature that puts on armour takes its AC from it.
 * The site's item records come in from the caller.
 *
 * Three cases the toolkit misses are read here (decision 49): a name printed
 * without its apostrophe ("travelers cloak"), the item before "and" and the
 * next verb ("wears chain mail and wields a longsword"), and "X's spellbook"
 * as the spellbook the index finds (the book's own, else the edition's)
 * rather than always the 2014 one.
 */
import { stripMd } from './lines.ts';
import { escapeRe } from './modifications.ts';
import type { BaseItem } from './items.ts';
import type { Edition } from './refs.ts';
import type { Report } from './report.ts';
import type { Monster } from './statblock.ts';

type J = Record<string, unknown>;
/** A site or book item record: what the index reads of it. */
export type GearItem = J & { name: string; source?: string };

/** Lowercase item name → uid ("name|source"), and where "+1 longsword"-style variants live. */
export interface ItemIndex {
  names: Map<string, string>;
  /** The same names without apostrophes ("travelers cloak"), for text that drops them. */
  bare: Map<string, string>;
  /** "dmg", or "xdmg" for a 2024 book. */
  magicSrc: string;
}

/** An item name without its apostrophes: "traveler's cloak" → "travelers cloak". */
const unApostrophe = (s: string): string => s.replace(/['’]/g, '');

const ITEM_ALIAS: Record<string, string> = {
  'robe of the archmage': 'robe of the archmagi',
  'staff of woodlands': 'staff of the woodlands',
};

/**
 * The gear index: the book's own items first, then the core books' items
 * and base items. A 2024 book (edition "one") takes XDMG/XPHB first and the
 * 2014 books as a fallback; a 2014 book takes DMG/PHB first, then XDMG items.
 */
export function loadItemIndex(
  siteItems: GearItem[],
  baseItems: GearItem[],
  ownItems: GearItem[],
  ownSource: string,
  edition: Edition = 'classic',
): ItemIndex {
  const one = edition === 'one';
  const names = new Map<string, string>();
  for (const it of ownItems)
    names.set(it.name.toLowerCase(), `${it.name.toLowerCase()}|${ownSource}`);
  const groups: [string[], GearItem[][]][] = one
    ? [
        [
          ['XDMG', 'XPHB'],
          [siteItems, baseItems],
        ],
        [
          ['DMG', 'PHB'],
          [siteItems, baseItems],
        ],
      ]
    : [
        [
          ['DMG', 'PHB'],
          [siteItems, baseItems],
        ],
        [['XDMG'], [siteItems]],
      ];
  for (const [srcs, lists] of groups)
    for (const list of lists)
      for (const it of list)
        if (typeof it.source === 'string' && srcs.includes(it.source)) {
          const k = it.name.toLowerCase();
          if (!names.has(k)) names.set(k, `${k}|${it.source.toLowerCase()}`);
        }
  const bare = new Map<string, string>();
  for (const [k, uid] of names) {
    const b = unApostrophe(k);
    if (!bare.has(b)) bare.set(b, uid);
  }
  return { names, bare, magicSrc: one ? 'xdmg' : 'dmg' };
}

const VARIANT_PREFIX = [
  'holy avenger',
  'vorpal',
  'flame tongue',
  'frost brand',
  'dragon slayer',
  'giant slayer',
  'sword of sharpness',
  'dancing',
  'defender',
  'luck blade',
  'sword of wounding',
  'sword of life stealing',
  'mace of disruption',
];

/** A word character as Python's re sees one; its \b for "u" patterns. */
const W = '[\\p{L}\\p{N}_]';
const B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;
const VERBS = new RegExp(
  `${B}(?:wields?|wears?|carries|carrying|wearing|wielding|holds?)\\s+`,
  'u',
);
const PRONOUN = new RegExp(`^(?:he|she|it|they|this|these)${B}`, 'iu');
/** str.split() */
const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);
/** str.rstrip(chars) */
const rstrip = (s: string, chars: string): string => {
  let e = s.length;
  while (e > 0 && chars.includes(s[e - 1])) e--;
  return s.slice(0, e);
};
/** str.strip(chars) */
const stripChars = (s: string, chars: string): string => {
  let a = 0;
  while (a < s.length && chars.includes(s[a])) a++;
  return rstrip(s.slice(a), chars);
};

/**
 * "wields a +3 Longsword, wears a +3 breastplate and the Captain's Badge" →
 * item uids, and the phrases that named no item. Only items in the index,
 * "+N <base item>" and known variant names ("holy avenger longsword") count.
 * With a `subject` (the creature's name), only sentences about it are read:
 * one that names it in its first four words, or starts with a pronoun.
 */
export function gearFromText(
  text: string,
  index: ItemIndex,
  subject?: string | null,
): [string[], string[]] {
  const t = stripMd(text);
  const out: string[] = [];
  const missing: string[] = [];
  const resolve = (p0: string): string | undefined => {
    const p = ITEM_ALIAS[p0] ?? p0;
    // a name printed without its apostrophe ("travelers cloak") still matches
    let uid = index.names.get(p) ?? index.bare.get(unApostrophe(p));
    if (!uid) {
      const pm = /^\+(\p{Nd}) (.+)$/u.exec(p);
      if (pm && index.names.has(pm[2]))
        uid = `+${pm[1]} ${pm[2]}|${index.magicSrc}`;
    }
    if (
      !uid &&
      VARIANT_PREFIX.some((v) => p.startsWith(v)) &&
      index.names.has(words(p).at(-1)!)
    )
      uid = `${p}|${index.magicSrc}`;
    return uid;
  };
  const subjectWords = subject
    ? (subject.toLowerCase().match(/[a-z']+/g) ?? []).filter(
        (w) => w.length > 3,
      )
    : [];
  for (const sent of t.split(/(?<=[.;])\s+/)) {
    if (subject) {
      const lead = words(sent).slice(0, 4).join(' ').toLowerCase();
      if (!(
        subjectWords.some((w) => lead.includes(rstrip(w, "'s"))) ||
        PRONOUN.test(sent.trim())
      ))
        continue;
    }
    const segs = sent.split(VERBS);
    if (segs.length < 2) continue;
    for (const seg0 of segs.slice(1)) {
      // "wears chain mail and wields …": the "and" before the next verb isn't part of the item
      const seg = seg0.split(/[.;]/)[0].replace(/(?:,\s*|\s+)and\s*$/i, '');
      for (const part0 of seg.split(/,\s*(?:and\s+)?/)) {
        const part = stripChars(
          part0
            .trim()
            .replace(/^(?:and\s+)?(?:an?|the|his|her|its|their)\s+/i, ''),
          ' .',
        ).toLowerCase();
        if (!part || /^(?:\{@dice )?\d+d\d+/.test(part)) continue;
        let pieces: string[];
        if (resolve(part)) pieces = [part];
        else {
          // "amulet of proof against detection and location and a ring of protection": longest names first
          const toks = part
            .split(/\s+and\s+/)
            .map((x) => x.trim().replace(/^(?:an?|the)\s+/, ''));
          pieces = [];
          let k = 0;
          while (k < toks.length)
            for (let j = toks.length; j > k; j--) {
              const cand = toks.slice(k, j).join(' and ');
              if (resolve(cand) || j === k + 1) {
                pieces.push(cand);
                k = j;
                break;
              }
            }
        }
        for (const p of pieces) {
          const uid = resolve(p);
          if (uid && !out.includes(uid)) out.push(uid);
          else if (!uid && p) missing.push(p);
        }
      }
    }
  }
  return [out, missing];
}

/** AC by armour type from the base item's AC and the wearer's Dexterity modifier. */
const ARMOR_AC: Record<string, (b: number, dex: number) => number> = {
  LA: (b, dex) => b + dex,
  MA: (b, dex) => b + Math.min(dex, 2),
  HA: (b) => b,
};

/**
 * The AC the first base armour in `gear` gives, for a copy of an unarmoured
 * creature that wears it. The book's own armour gives none here: its record is
 * the model's (`ownArmorClass`). `baseItems` is the PHB base items by lowercase name.
 */
export function armorClassFromGear(
  gear: string[],
  baseItems: Map<string, BaseItem>,
  dex: number,
): J[] | null {
  for (const uid of gear) {
    const b = baseItems.get(uid.split('|')[0]);
    if (b && typeof b.type === 'string' && b.type in ARMOR_AC && b.ac)
      return [
        {
          ac: ARMOR_AC[b.type](Number(b.ac), Math.floor((dex - 10) / 2)),
          from: [`{@item ${uid}}`],
        },
      ];
  }
  return null;
}

/** Copies of unarmoured creatures that carry the book's own items, by name: one can be armour. */
export type OwnGear = Record<string, { gear: string[]; dex: number }>;

/** Once the book's items have records: a creature in `wearers` takes its AC from the armour among them. */
export function ownArmorClass(wearers: OwnGear, monsters: J[], items: J[]): void {
  for (const [name, { gear, dex }] of Object.entries(wearers)) {
    const mon = monsters.find((m) => m.name === name);
    if (!mon || mon.ac) continue;
    for (const uid of gear) {
      const it = items.find((x) => String(x.name).toLowerCase() === uid.split('|')[0]);
      const ac = ARMOR_AC[String(it?.type ?? '').split('|')[0]];
      if (!ac || typeof it?.ac !== 'number') continue;
      mon.ac = [{ ac: ac(it.ac, Math.floor((dex - 10) / 2)), from: [`{@item ${uid}}`] }];
      break;
    }
  }
}

/** Python's sorted(set(...)) of strings (code point order). */
const sortedSet = (xs: string[]): string[] =>
  [...new Set(xs)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

export interface GearInput {
  /** The book's parsed stat blocks (their 2024 "Gear" line, `_gearText`, and "Special Equipment" traits). */
  monsters: Monster[];
  /** Every creature built from another (boxes, named NPCs, variant sets), in order. */
  modMonsters: Monster[];
  /** One-sentence NPCs: the line that names each, and its creature. */
  named: [number, Monster][];
  /** Each modification box that was found: the creature's name and the box's whole lines. */
  boxes: { name: string; lines: string[] }[];
  /** The creatures copies are built from, by lowercase name. */
  bases: Map<string, Monster>;
  L: string[];
  /** The book's markdown as the converter read it ("X's spellbook"). */
  text: string;
  /** The names of the book's own items. */
  items: GearItem[];
  /** The site's items.json `item` records. */
  siteItems: GearItem[];
  /** The site's items-base.json `baseitem` records. */
  baseItems: BaseItem[];
  source: string;
  edition?: Edition;
  report: Report;
}

/**
 * convert_book.py's "gear" stage: sets `gear` (and a copy's armoured `ac`) on
 * the creatures; reports section "Gear". Returns the copies whose AC may come
 * from the book's own armour.
 */
export function readGear(input: GearInput): OwnGear {
  const wearers: OwnGear = {};
  const own = `|${input.source}`;
  const { monsters, modMonsters, report } = input;
  const baseItems = new Map<string, BaseItem>();
  for (const b of input.baseItems)
    if (b.source === 'PHB') baseItems.set(b.name.toLowerCase(), b);
  const index = loadItemIndex(
    input.siteItems,
    input.baseItems,
    input.items,
    input.source,
    input.edition,
  );
  const log: string[] = [];
  // `base`: the creature a copy is built from; given, only sentences about the copy are read
  const addGear = (mon: Monster, text: string, base?: Monster | null) => {
    const copy = base != null;
    const [gear, missing] = gearFromText(
      text,
      index,
      copy ? String(mon.name) : null,
    );
    if (gear.length) {
      mon.gear = sortedSet([...((mon.gear as string[]) ?? []), ...gear]);
      if (base) {
        // a copy of an unarmoured creature that wears armour: the armour sets its AC
        const bac = ((base.ac as unknown[]) ?? [10])[0];
        const from =
          bac && typeof bac === 'object' ? ((bac as J).from as unknown[]) : [];
        if (
          typeof bac === 'number' ||
          !(from ?? []).some((f) => {
            const s = String(f);
            return s.includes('armor') && !s.includes('natural');
          })
        ) {
          const dex = Number(mon.dex ?? base.dex ?? 10);
          const ac = armorClassFromGear(gear, baseItems, dex);
          if (ac) mon.ac = ac;
          else if (gear.some((g) => g.endsWith(own)))
            wearers[String(mon.name)] = {
              gear: gear.filter((g) => g.endsWith(own)),
              dex,
            };
        }
      }
    }
    log.push(...missing.map((x) => `${String(mon.name)}: not an item: ${x}`));
  };
  const baseOf = (m: Monster) =>
    input.bases.get(String((m._copy as J).name).toLowerCase()) ?? null;

  for (const m of monsters) {
    // 2024 stat block "Gear" line: a plain list of items
    if (m._gearText) addGear(m, `carries ${String(m._gearText)}`);
    for (const e of (m.trait as J[] | undefined) ?? [])
      if (/^special equipment/i.test(String(e.name ?? '')))
        addGear(
          m,
          ((e.entries as unknown[]) ?? [])
            .filter((x) => typeof x === 'string')
            .join(' '),
        );
  }
  for (const [i, m] of input.named) addGear(m, stripMd(input.L[i]), baseOf(m));
  for (const b of input.boxes) {
    const m = modMonsters.find((x) => x.name === b.name);
    if (m) addGear(m, b.lines.join(' '), baseOf(m));
  }
  // "Captain Vale's spellbook contains ...": the NPC carries a spellbook, the
  // one the index finds: the book's own, else the edition's core books'
  const spellbook = index.names.get('spellbook');
  for (const m of [...monsters, ...modMonsters])
    if (
      spellbook &&
      new RegExp(`${escapeRe(String(m.name))}['’]s spellbook`, 'u').test(
        input.text,
      )
    )
      m.gear = sortedSet([...((m.gear as string[]) ?? []), spellbook]);
  report.section('Gear', [
    ...[...monsters, ...modMonsters]
      .filter((m) => (m.gear as string[] | undefined)?.length)
      .map((m) => `${String(m.name)}: ${(m.gear as string[]).join(', ')}`),
    ...log,
  ]);
  return wearers;
}
