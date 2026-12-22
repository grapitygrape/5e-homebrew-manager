/**
 * convert/items.ts — the book's magic items.
 *
 * A port of entities.py's parse_items, _item_numbers and load_base_items. An
 * item is a heading followed by an italic type line ("*Weapon (longsword),
 * rare (requires attunement)*"). The type line gives the rarity, attunement
 * and the base item, whose statistics (damage, properties, armor class,
 * weight) come from the site's items-base.json. The line may also separate its
 * parts with periods, print attunement without parentheses, run into the
 * description or be split over lines (readTypeLine). "Weapon (any sword)" makes a
 * magic variant that applies to every matching base item, as do several base
 * items ("Weapon (mace or flail)") and a kind of armor ("Armor (light)"). The
 * text gives the numbers a host can use: attack and spell bonuses, charges and
 * their recharge, resistances, and the spells the item casts by how often.
 */
import { entriesFrom } from './book.ts';
import {
  headingName,
  isHeading,
  isQuoteOrAttribution,
  norm,
  pdfNameFinder,
  plainLine,
  stripMd,
} from './lines.ts';
import { itemLineUnder } from './expected.ts';
import type { Edition } from './refs.ts';
import { joinLines } from './roll-tables.ts';
import { StatblockReader } from './statblock.ts';
import type { Tagger } from './tagger.ts';

type Obj = Record<string, unknown>;

/** A record of the site's items-base.json (only the fields copied here are read). */
export type BaseItem = Obj & { name: string; source: string; type?: string };

export interface ItemJson extends Obj {
  name: string;
  source: string;
  page: number;
  rarity: string;
  entries?: unknown[];
}

export interface MagicVariantJson extends Obj {
  name: string;
  type: string;
  requires: Obj[];
  inherits: Obj;
}

const RARITY =
  '(common|uncommon|rare|very rare|legendary|artifact|varies|rarity varies|unknown(?: \\(magic\\))?)';
const TYPE_LINE = new RegExp(
  `^\\*\\s*(?<kind>[A-Za-z][A-Za-z ,]*?(?:\\s*\\([^)]*\\))?)\\s*,\\s*(?<rarity>${RARITY})\\s*(?<att>\\(requires attunement[^)]*\\))?\\s*\\*\\s*$`,
  'i',
);
const TYPE_LINE_ALT = new RegExp(
  `^\\*\\s*(?<rarity>${RARITY}) (?<kind>weapon|armou?r|wondrous item|ring|rod|staff|wand)\\s*(?<any>\\([^)]*\\))?\\s*(?<att>\\(requires attunement[^)]*\\))?\\s*\\*\\s*$`,
  'i',
);
/**
 * A type line set another way: periods between its parts, attunement without
 * parentheses, or put together from several lines. The kind must be one the
 * rules have, since any sentence could have the shape otherwise.
 */
const TYPE_LINE_LOOSE = new RegExp(
  `^(?<kind>(?:weapons?|armou?rs?|wond(?:er|r)ous items?|rings?|rods?|staffs?|wands?|potions?|scrolls?|shields?|(?:musical )?instruments?)(?:\\s*\\([^)]*\\))?)\\s*[,.;]\\s*(?<rarity>${RARITY})(?:\\s*[,.;]?\\s*(?<att>\\(requires attunement[^)]*\\)|requires attunement[^().]*))?\\s*\\.?$`,
  'i',
);
/** A line that starts with words in italics, and what follows them. */
const ITALIC_START = /^\*(?!\*)([^*]+)\*(?!\*)\s*(.*)$/;
/** Attunement on its own, in or out of italics, at the start of the text after a type line. */
const ATTUNEMENT = /^[*_]*(\(requires attunement[^)]*\))[*_]*\s*/i;
/** How a description starts: a capital or a number, after any quote or emphasis mark. */
const TEXT_START = /^[*_"'“‘([]*[\p{Lu}\d]/u;

/** Item kinds that aren't a base item: their type, and for a shield or staff the base item. */
const KIND: Record<string, Obj> = {
  potion: { type: 'P' },
  ring: { type: 'RG|DMG' },
  rod: { type: 'RD|DMG' },
  wand: { type: 'WD|DMG' },
  scroll: { type: 'SC|DMG' },
  'wondrous item': { wondrous: true },
  shield: { type: 'S', baseItem: 'shield|phb' },
  staff: { type: 'M', staff: true, baseItem: 'quarterstaff|phb' },
};
/** "Weapon (any sword)" → the magic variant's `requires`. */
const ANY: Record<string, Obj[]> = {
  sword: [{ sword: true }],
  axe: [{ axe: true }],
  bow: [{ bow: true }],
  crossbow: [{ crossbow: true }],
  'bow or crossbow': [{ bow: true }, { crossbow: true }],
  'arrow or bolt': [{ arrow: true }, { bolt: true }],
  arrow: [{ arrow: true }],
  ammunition: [{ type: 'A' }, { type: 'AF|DMG' }],
  'melee bludgeoning weapon': [{ type: 'M', dmgType: 'B' }],
  'melee weapon': [{ type: 'M' }],
  weapon: [{ weapon: true }],
  'simple weapon': [{ weaponCategory: 'simple' }],
  'martial weapon': [{ weaponCategory: 'martial' }],
  armor: [{ armor: true }],
  'heavy armor': [{ type: 'HA' }],
  'medium or heavy': [{ type: 'MA' }, { type: 'HA' }],
};
/** Classes an attunement line names, for reqAttuneTags (the toolkit's list had only the spellcasting ones). */
const CLASSES = [
  'artificer',
  'barbarian',
  'bard',
  'cleric',
  'druid',
  'fighter',
  'monk',
  'paladin',
  'ranger',
  'rogue',
  'sorcerer',
  'warlock',
  'wizard',
];
/** Short base item names a type line uses. */
const BASE_ALIAS: Record<string, string> = {
  plate: 'plate armor',
  leather: 'leather armor',
  splint: 'splint armor',
  chainmail: 'chain mail',
};

/** Kinds of armor a type line names: "Armor (light)", "Armor (medium or heavy)". */
const ARMOR_KIND: Record<string, string> = {
  light: 'LA',
  medium: 'MA',
  heavy: 'HA',
};

/**
 * What a type line that names several base items ("weapon (mace or flail)")
 * or a kind of armor ("armor (light)") applies to, as the site's variants
 * write it; null for one base item, or when any name in it isn't known. The
 * site only applies a 2024 variant to 2024 base items, so they are the ones
 * of the book's edition.
 */
function namedRequires(
  kind: string,
  baseItems: Map<string, BaseItem>,
  edition?: Edition,
): Obj[] | null {
  const m = /^(weapon|armor)\s*\(([^)]*)\)$/.exec(kind);
  if (!m) return null;
  const names = m[2]
    .split(/\s*,\s*(?:(?:or|and)\s+)?|\s+(?:or|and)\s+/)
    .map((n) => n.trim())
    .filter(Boolean);
  const armor = names.map(
    (n) => m[1] === 'armor' && ARMOR_KIND[n.replace(/ armor$/, '')],
  );
  if (armor.length && armor.every(Boolean))
    return armor.map((type) => ({
      type: edition === 'one' ? `${type}|XPHB` : type,
    }));
  if (names.length < 2) return null;
  // A book says "studded leather"; the base item is "Studded Leather Armor".
  const bases = names.map(
    (n) => baseItems.get(BASE_ALIAS[n] ?? n) ?? baseItems.get(`${n} armor`),
  );
  return bases.every((b) => !!b)
    ? bases.map((b) => ({ name: b!.name, source: b!.source }))
    : null;
}

/** An item's type line as read. */
interface TypeLine {
  kind: string;
  rarity: string;
  /** "(requires attunement by a wizard)", in parentheses or not. */
  att?: string;
  /** "(any …)" after "rare weapon". */
  any?: string;
  /** The line after its last one. */
  end: number;
  /** The start of the description, when it follows on the same line. */
  rest: string;
}

/** A line without its heading marks and page anchors: marker can set the type line as a heading ("##### *Wondrous Item, Rare*"). */
const unhead = (s: string): string =>
  s
    .trim()
    .replace(/^#+\s*/, '')
    .replace(/^(?:<span[^>]*><\/span>)+/, '');

/** The first line from `k` that isn't blank, at most two blank lines on; null when there is none before `b`. */
function nextLine(L: string[], k: number, b: number): number | null {
  for (let n = k; n < Math.min(k + 3, b); n++) if (L[n].trim()) return n;
  return null;
}

/**
 * The type line that starts at line `k`, or null. Besides "*Weapon
 * (longsword), rare (requires attunement)*" on a line of its own, a book can
 * run it into the description ("*Ring, rare* This band …") or an export can
 * split it over lines ("*Weapon (longsword),*" then "*rare*").
 */
export function readTypeLine(
  L: string[],
  k: number,
  b = L.length,
): TypeLine | null {
  const line = unhead(L[k]);
  let m = TYPE_LINE.exec(line) ?? TYPE_LINE_ALT.exec(line);
  let end = k + 1;
  let rest = '';
  if (!m) {
    let run = '';
    // the first line, then up to two more in italics that finish it
    for (let n: number | null = k, i = 0; n != null && i < 3 && !m; i++) {
      const it = ITALIC_START.exec(unhead(L[n]));
      if (!it) return null;
      const part = it[1].trim();
      const comma =
        run &&
        !/(?:[,.;]|\bvery)$/i.test(run) &&
        new RegExp(`^${RARITY}\\b`, 'i').test(part);
      run += (run ? (comma ? ', ' : ' ') : '') + part;
      rest = it[2];
      // attunement printed after the italics
      const att = ATTUNEMENT.exec(rest);
      if (att) {
        run += ` ${att[1]}`;
        rest = rest.slice(att[0].length);
      }
      m = TYPE_LINE_LOOSE.exec(run);
      end = n + 1;
      // text after the italics ends the type line; a heading is one of its own
      if (rest || isHeading(L[k])) break;
      n = nextLine(L, end, b);
    }
    if (!m || (rest && !TEXT_START.test(rest))) return null;
  }
  const g = m.groups!;
  let att: string | undefined = g.att;
  if (!att && !rest) {
    // attunement alone on the line after
    const n = nextLine(L, end, b);
    const own = n == null ? null : ATTUNEMENT.exec(unhead(L[n]));
    if (n != null && own && !unhead(L[n]).slice(own[0].length)) {
      att = own[1];
      end = n + 1;
    }
  }
  return { kind: g.kind, rarity: g.rarity, att, any: g.any, end, rest };
}

/** The most lines of a description looked for in the PDF's text, after a type line marker lost. */
const LOST_LINES = 12;

/**
 * Items whose name and type line marker both lost (a picture in their place),
 * once the PDF's bookmarks gave the name its heading back: the type line the
 * PDF prints right under that name goes under the heading, in `L` and `pages`.
 * So does the start of the description, when the PDF prints lines between the
 * type line and the first text the markdown has. A line that looks like a type
 * line but can't be read goes in as printed, for the report to tell. `heads`
 * are the headings added from the bookmarks. Returns the names and type lines.
 */
export function restoreTypeLines(
  L: string[],
  pages: number[],
  heads: number[],
  pageTexts: string[],
): string[] {
  const done: string[] = [];
  const text = plainLine(L.join(' '));
  for (const h of [...heads].sort((x, y) => y - x)) {
    let end = h + 1;
    while (end < L.length && !isHeading(L[end])) end++;
    if (itemLineUnder(L, h, end) != null) continue;
    const name = norm(stripMd(L[h]));
    for (const page of [pages[h], pages[h] + 1]) {
      const pdf = (pageTexts[page - 1] ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      // the name can be on the page twice: over its item and under its picture
      const at = pdf.findIndex((l, i) => {
        if (norm(l) !== name || pdf[i + 1]?.includes('*')) return false;
        const as = asItalics(pdf, i);
        return itemLineUnder(as, 0, as.length) === 1;
      });
      if (at < 0) continue;
      const read = readTypeLine(asItalics(pdf, at), 1);
      const count = read ? read.end - 1 : 1;
      const line = pdf.slice(at + 1, at + 1 + count).join(' ');
      const add = ['', `*${line}*`];
      // the description's lines before the first the markdown has
      const from = at + 1 + count;
      let k = h + 1;
      while (k < end && (!L[k].trim() || /^!\[/.test(stripMd(L[k])))) k++;
      const first = k < end ? plainLine(L[k]).slice(0, 24) : '';
      const to =
        first.length < 12
          ? -1
          : pdf.findIndex(
              (l, i) =>
                i >= from &&
                i <= from + LOST_LINES &&
                plainLine(l).startsWith(first),
            );
      const lost = pdf.slice(from, Math.max(from, to));
      if (lost.length && !lost.some((l) => text.includes(plainLine(l))))
        add.push('', joinLines(lost).replace(/’/g, "'"));
      L.splice(h + 1, 0, ...add);
      pages.splice(h + 1, 0, ...add.map(() => page));
      done.unshift(`${stripMd(L[h])}: ${line}`);
      break;
    }
  }
  return done;
}

/** A line of the PDF's text as a heading, with the next three in italics: how the markdown would have them. */
const asItalics = (pdf: string[], i: number): string[] => [
  `# ${pdf[i]}`,
  ...pdf.slice(i + 1, i + 4).map((l) => `*${l}*`),
];

/** The base items of one source by lowercase name: the 2014 ones unless told (the Python toolkit's base: PHB versions only). */
export function baseItemIndex(
  baseitem: BaseItem[],
  source = 'PHB',
): Map<string, BaseItem> {
  const out = new Map<string, BaseItem>();
  for (const b of baseitem)
    if (b.source === source) out.set(b.name.toLowerCase(), b);
  return out;
}

/** The numbers an item's text states, set on `it`. `spells` is the tagger's spell names (lowercase → [name, source]). */
export function itemNumbers(
  it: Obj,
  text: string,
  spells: Map<string, [string, string]>,
): void {
  let m = /\+(\d) bonus to attack(?: rolls)? and damage rolls/.exec(text);
  if (m) it.bonusWeapon = `+${m[1]}`;
  m = /\+(\d) bonus to (?:your )?spell attack rolls/.exec(text);
  if (m) it.bonusSpellAttack = `+${m[1]}`;
  m =
    /\+(\d) bonus to (?:your )?(?:spell )?save DCs?|\+(\d) bonus to (?:the )?saving throw DCs? of (?:your )?spells|\+(\d) bonus to (?:your )?spell attack rolls and (?:to )?(?:your )?spell save DC/.exec(
      text,
    );
  if (m) it.bonusSpellSaveDc = `+${m[1] ?? m[2] ?? m[3]}`;
  m =
    /\b(?:has|holds) (\d+) charges|can have a maximum of (\d+) charges|can hold up to (\d+) charges/.exec(
      text,
    );
  if (m) {
    it.charges = Number(m.slice(1).find((g) => g));
    if (
      /daily at dawn|each day at dawn|at dawn/.test(text) &&
      !/charges are lost|loses? all (?:of )?its charges/.test(text)
    ) {
      it.recharge = 'dawn';
      const rm = /regains? (\d+d\d+(?: ?\+ ?\d+)?) expended charges/.exec(text);
      if (rm) it.rechargeAmount = `{@dice ${rm[1].replaceAll(' ', '')}}`;
    }
  }
  m = /resistance to ([a-z ,]+?) damage/.exec(text);
  if (m && text.toLowerCase().includes('you have resistance'))
    it.resist = StatblockReader.splitList(m[1]);
  m = /immune to ([a-z ,]+?)(?: and the ([a-z]+) condition)/.exec(text);
  if (m)
    it.conditionImmune = [
      ...(m[1].includes('disease') ? ['disease'] : []),
      m[2],
    ];

  // The spells the item casts, by how often (a host turns attachedSpells into cast activities).
  const key = (s: string) => {
    const hit = spells.get(s.trim().toLowerCase());
    if (!hit) return null;
    const [n, src] = hit;
    return n.toLowerCase() + (src === 'PHB' ? '' : `|${src.toLowerCase()}`);
  };
  const att: {
    will?: string[];
    other?: string[];
    charges?: Record<string, string[]>;
    daily?: Record<string, string[]>;
  } = {};
  const push = (group: 'charges' | 'daily', k: string, v: string) =>
    ((att[group] ??= {})[k] ??= []).push(v);
  for (const sent of text.split(/(?<=[.!?])\s+(?=[A-Z*])/)) {
    if (!/\bcast/.test(sent)) continue;
    const will = /at will/i.test(sent);
    const day =
      /(?:once|1\/day) (?:per|each) day|once per day|once each day|\bdaily\b/i.test(
        sent,
      );
    const three = /(?:three|3) times (?:per|each) day/i.test(sent);
    const expend = /expend (\d+) charges?/.exec(sent);
    for (const sm of sent.matchAll(
      /\*([a-z][a-z '/,-]+?)[.,;]?\*\s*(?:\((\d+) charges?\))?/g,
    )) {
      // "create food and water" is one spell; "haste and slow" two
      const parts: string[] = [];
      for (const x of sm[1].split(/,\s*(?:or |and )?/))
        parts.push(...(key(x) ? [x] : x.split(/\s+or\s+|\s+and\s+/)));
      for (const x of parts) {
        const k = key(x);
        if (!k) continue;
        if (sm[2]) push('charges', sm[2], k);
        else if (will) (att.will ??= []).push(k);
        else if (expend) push('charges', expend[1], k);
        else if (three) push('daily', '3e', k);
        else if (day) push('daily', '1e', k);
        else (att.other ??= []).push(k);
      }
    }
  }
  const keys = Object.keys(att);
  if (keys.length === 1 && keys[0] === 'other')
    it.attachedSpells = [...new Set(att.other)].sort();
  else if (keys.length) it.attachedSpells = att;
}

export interface ParseItemsOptions {
  source: string;
  pageOf: (line: number) => number;
  tagger: Tagger;
  /** baseItemIndex of the site's items-base.json; without it base items get no statistics. */
  baseItems?: Map<string, BaseItem>;
  /** The base items of the book's edition, for a variant that names some. */
  editionBaseItems?: Map<string, BaseItem>;
  edition?: Edition;
  /** Notes for the report. */
  warn?: string[];
  /** The PDF's text, for a name heading marker lost. */
  pdfText?: string;
}

export interface ParsedItems {
  items: ItemJson[];
  magicvariants: MagicVariantJson[];
  /** Heading line → [end line, item name], so the book text can embed the item. */
  spans: Map<number, [number, string]>;
}

/** Magic items between lines a and b. */
export function parseItems(
  L: string[],
  a: number,
  b: number,
  opts: ParseItemsOptions,
): ParsedItems {
  const { source, tagger } = opts;
  const baseItems = opts.baseItems ?? new Map<string, BaseItem>();
  const warn = opts.warn ?? [];
  const spells = tagger.index.spells as Map<string, [string, string]>;
  const items: ItemJson[] = [];
  const magicvariants: MagicVariantJson[] = [];
  const spans = new Map<number, [number, string]>();
  // Every type line by its first line; a heading that is part of one is no item's name.
  const typeLines = new Map<number, TypeLine>();
  const heads: number[] = [];
  for (let i = a; i < b; i++) {
    const t = L[i].trim() ? readTypeLine(L, i, b) : null;
    if (t) {
      typeLines.set(i, t);
      i = t.end - 1;
    } else if (isHeading(L[i])) heads.push(i);
  }
  const captions = new Set(
    heads.map((h) => stripMd(L[h]).trim().toLowerCase()),
  );
  /** The type line right after a heading. */
  const typeLineAfter = (i: number): number | null => {
    for (let k = i + 1; k < Math.min(i + 4, b); k++)
      if (L[k].trim()) return typeLines.has(k) ? k : null;
    return null;
  };

  // A type line no heading claims is an item whose name heading marker lost (often a picture in its place):
  // the PDF's text names it, when it can, and it stops the item above from taking its text.
  const virtual = new Map<number, string>();
  const claimed = new Set(heads.map(typeLineAfter));
  const fromPdf = pdfNameFinder(opts.pdfText);
  for (const [k, t] of typeLines) {
    if (claimed.has(k)) continue;
    let body = t.end;
    while (body < b && (!L[body].trim() || /^!\[/.test(L[body].trim()))) body++;
    const start = t.rest || L[body];
    const name = t.rest || body < b ? fromPdf(L[k], start) : null;
    if (name) virtual.set(k, name);
  }
  heads.push(...virtual.keys());
  heads.sort((x, y) => x - y);

  heads.forEach((i, hi) => {
    const j = virtual.has(i) ? i : typeLineAfter(i);
    const g = j != null ? typeLines.get(j) : null;
    if (!g) return;
    const nm = virtual.get(i) ?? headingName(stripMd(L[i]));
    const end = hi + 1 < heads.length ? heads[hi + 1] : b;
    // image captions repeating another item's name are left out, as are sidebar quotes
    const lines: string[] = g.rest ? [g.rest, ''] : [];
    for (let k = g.end; k < end; k++)
      if (
        !isQuoteOrAttribution(L, k) &&
        !captions.has(stripMd(L[k]).trim().toLowerCase())
      )
        lines.push(L[k]);
    const entries = entriesFrom(lines, 0, lines.length, {
      name: nm,
      tagger,
      source,
      warn,
    });
    const text = lines.map((l) => l.trim()).join(' ');
    const kind = g.kind
      .trim()
      .toLowerCase()
      .replaceAll('armour', 'armor')
      // as some books print it: "Wonderous Item", "Weapons (shortsword)"
      .replace(/^wonderous\b/, 'wondrous')
      .replace(/^(weapon|armor)s\b/, '$1');
    const instrument = /^(?:musical )?instruments?\s*(?:\(([^)]*)\))?$/.exec(
      kind,
    );
    const rarity = g.rarity.toLowerCase().replaceAll('rarity varies', 'varies');
    const it: ItemJson = { name: nm, source, page: opts.pageOf(i), rarity };
    if (g.att) {
      // a 2024 book capitalizes it ("Requires Attunement by a Wizard"): the words after it stay as printed
      const a2 = g.att.replace(/^\(?requires attunement\s*|\)$/gi, '').trim();
      it.reqAttune = a2 || true;
      if (/spellcaster/i.test(a2)) it.reqAttuneTags = [{ spellcasting: true }];
      else {
        const cl = CLASSES.filter((c) =>
          new RegExp(`\\b${c}\\b`, 'i').test(a2),
        );
        if (cl.length) it.reqAttuneTags = cl.map((c) => ({ class: c }));
      }
    }
    // "Weapon (any sword)"; "Armor (any)" alone is any armor, "Weapon (any)" any weapon
    const ANY_RE = /^(weapon|armor)\s*\(any(?: ([^)]*))?\)$/;
    const anym =
      ANY_RE.exec(kind) ??
      (/^(weapon|armor)$/.test(kind) && g.any
        ? ANY_RE.exec(`${kind} ${g.any}`)
        : null);
    const named = anym
      ? null
      : namedRequires(kind, opts.editionBaseItems ?? baseItems, opts.edition);
    if (anym || named) {
      const what = (anym?.[2] ?? anym?.[1] ?? '').trim();
      let req = named ?? ANY[what];
      if (!req) {
        warn.push(`${nm}: no requires mapping for "any ${what}"`);
        req = anym?.[1] === 'weapon' ? [{ weapon: true }] : [{ armor: true }];
      }
      const inh: Obj = {
        namePrefix: `${nm} `,
        source,
        page: it.page,
        rarity,
        entries,
      };
      if ('reqAttune' in it) inh.reqAttune = it.reqAttune;
      // (the toolkit dropped the tags here; the site's variants keep them, as Holy Avenger's paladin)
      if (it.reqAttuneTags) inh.reqAttuneTags = it.reqAttuneTags;
      itemNumbers(inh, text, spells);
      magicvariants.push({
        name: nm,
        type: 'GV|DMG',
        requires: req,
        inherits: inh,
      });
      spans.set(i, [end, nm]);
      return;
    }
    const basem = /^(weapon|armor)\s*\(([^)]*)\)$/.exec(kind);
    let bname = (basem ? basem[2] : kind).trim();
    bname = BASE_ALIAS[bname] ?? bname;
    if (
      kind === 'potion' ||
      (/\b(consume|ingest|drink)/.test(text) &&
        kind === 'wondrous item' &&
        /pouch|vial|dose/.test(text))
    )
      it.miscTags = ['CNS'];
    if (kind in KIND) {
      Object.assign(it, KIND[kind]);
      const bi = baseItems.get(String(it.baseItem ?? '').split('|')[0]);
      for (const k of [
        'weaponCategory',
        'dmg1',
        'dmg2',
        'dmgType',
        'property',
        'ac',
        'weight',
      ])
        if (bi && k in bi) it[k] = bi[k];
    } else if (baseItems.has(bname)) {
      const bi = baseItems.get(bname)!;
      it.baseItem = `${bi.name.toLowerCase()}|phb`;
      it.type = bi.type;
      // (no weapon/armor flags: the schema allows them only on generic items without a type)
      for (const k of [
        'weaponCategory',
        'dmg1',
        'dmg2',
        'dmgType',
        'property',
        'range',
        'ac',
        'strength',
        'stealth',
        'weight',
      ])
        if (k in bi) it[k] = bi[k];
    } else if (instrument) {
      // As the site writes them: a wondrous instrument, of a base item when the line names one it knows.
      it.type = opts.edition === 'one' ? 'INS|XPHB' : 'INS';
      it.wondrous = true;
      const base = instrument[1]?.trim();
      const bi = (opts.editionBaseItems ?? baseItems).get(base ?? '');
      if (bi && /^INS\b/.test(bi.type ?? '')) {
        it.baseItem = `${bi.name}|${bi.source}`.toLowerCase();
        if ('weight' in bi) it.weight = bi.weight;
      } else if (base) warn.push(`${nm}: no one base item for "${base}"`);
    } else {
      warn.push(`${nm}: item kind "${kind}" not mapped`);
      it.wondrous = true;
    }
    itemNumbers(it, text, spells);
    it.entries = entries;
    items.push(it);
    spans.set(i, [end, nm]);
  });
  return { items, magicvariants, spans };
}
