/**
 * engine/build/item-request.ts — what an item request says besides the
 * guides: which magic items code found in each section, and the codes, base
 * items and tag sources of the book's rules. Pure.
 */
import { isObj, type Obj } from '../../util.ts';
import { itemLineUnder } from '../convert/expected.ts';
import { headingName, isHeading, norm, stripMd } from '../convert/lines.ts';
import type { OutlineSection } from './outline.ts';
import type { BuildItemPassage, BuildSource, SectionType } from './types.ts';

/** The magic items code found in one section. */
export interface SectionItems {
  list: { name: string; page?: number; lost?: true }[];
  /** The section isn't sorted as items: only these are asked of it as items. */
  only?: true;
}

/**
 * The magic items in each outline section, by section id. Read off the
 * outline's own lines; `passages` (the converter's) give the printed pages,
 * and the items whose name the export lost, which go to the section they
 * follow.
 */
export function sectionItems(
  outline: readonly OutlineSection[],
  lines: string[],
  passages: readonly BuildItemPassage[] = [],
  types: Readonly<Record<string, SectionType>> = {},
): Record<string, SectionItems> {
  const out: Record<string, SectionItems> = {};
  const add = (id: string, item: SectionItems['list'][number]): void => {
    (out[id] ??= { list: [], ...(types[id] === 'item' ? {} : { only: true as const }) }).list.push(item);
  };
  const pageOf = new Map(passages.map((p) => [norm(p.name), p.page]));
  for (const s of outline)
    for (let i = s.start; i < s.end; i++) {
      if (!isHeading(lines[i]) || itemLineUnder(lines, i, lines.length) == null) continue;
      const name = headingName(stripMd(lines[i]));
      const page = pageOf.get(norm(name));
      add(s.id, { name, ...(page === undefined ? {} : { page }) });
    }
  for (const p of passages) {
    if (p.after === undefined) continue;
    const after = norm(p.after);
    const at = outline.find((s) => lines.slice(s.start, s.end).some((l) => isHeading(l) && norm(stripMd(l)) === after));
    if (at) add(at.id, { name: p.name, page: p.page, lost: true });
  }
  return out;
}

/** What a request says at the head of a section about the items in it. */
export function itemNote({ list, only }: SectionItems): string {
  const named = (x: SectionItems['list'][number]): string => (x.page === undefined ? x.name : `${x.name} (page ${x.page})`);
  const lost = list.filter((x) => x.lost);
  return [
    `Magic items here: ${list.map(named).join('; ')}.` +
      (only ? ' Convert only these; the rest of the section is asked apart.' : ''),
    ...lost.map(
      (x) =>
        `The export lost the name and type line of ${named(x)}. Part of its text may stand at the end of another item here; the PDF page has all of it. Make it a record of its own.`,
    ),
  ].join('\n');
}

/**
 * The sections of `ids`, and with each the ones after it that are the rest of
 * its item: sorted as items, right after it, with no item of their own (a
 * table of its rarities under its own heading).
 */
export function withItemRest(
  ids: readonly string[],
  outline: readonly OutlineSection[],
  types: Readonly<Record<string, SectionType>>,
  items: Readonly<Record<string, SectionItems>>,
): string[] {
  const want = new Set(ids);
  outline.forEach((s, i) => {
    if (i && types[s.id] === 'item' && !items[s.id] && types[outline[i - 1].id] === 'item' && want.has(outline[i - 1].id)) want.add(s.id);
  });
  return outline.filter((s) => want.has(s.id)).map((s) => s.id);
}

/** The columns of the base item tables, as the records' own fields. */
const WEAPON = ['type', 'weaponCategory', 'dmg1', 'dmg2', 'dmgType', 'property', 'range', 'mastery', 'weight'];
const ARMOR = ['type', 'ac', 'strength', 'stealth', 'weight'];
const OTHER = ['type', 'weight'];
/** Flags of a base item that say nothing of its kind. */
const NO_KIND = new Set(['srd', 'srd52', 'basicRules', 'basicRules2024', 'hasFluff', 'hasFluffImages', 'stealth']);

const cell = (v: unknown): string =>
  v === undefined ? '-' : Array.isArray(v) ? v.map((x) => (isObj(x) ? String(x.uid) : String(x))).join(', ') : String(v);

/**
 * The facts of the book's rules an item record needs: type codes, the core
 * books' weapons, armor and instruments with their statistics (from the
 * site's items-base.json, or the SRD's), the kinds a variant can require, and
 * the source each tag takes.
 */
export function itemFacts(source: BuildSource, baseItems: readonly Obj[]): string {
  const one = source.rules === '2024';
  const [P, D] = one ? ['XPHB', 'XDMG'] : ['PHB', 'DMG'];
  const p = one ? '|XPHB' : '';
  const kind = (b: Obj): string => String(b.type ?? '').split('|')[0];
  const own = baseItems.filter((b) => (b.source === P || b.source === D) && !b.packContents);
  const table = (title: string, all: string[], list: Obj[]): string[] => {
    if (!list.length) return [];
    // a column no item fills (mastery, in 2014) is left out
    const cols = all.filter((c) => list.some((b) => b[c] !== undefined));
    return [
      title,
      ['baseItem', ...cols].join('; '),
      ...list.map((b) => [`${String(b.name)}|${String(b.source)}`.toLowerCase(), ...cols.map((c) => cell(b[c]))].join('; ')),
    ];
  };
  const of = (...kinds: string[]): Obj[] => own.filter((b) => kinds.includes(kind(b)));
  const flags = [
    ...new Set(of('M', 'R', 'LA', 'MA', 'HA', 'A', 'AF').flatMap((b) => Object.keys(b).filter((k) => b[k] === true && !NO_KIND.has(k)))),
  ];
  return [
    `=== ITEM FACTS FOR THIS BOOK'S RULES (${source.rules}; where the guides differ, these win) ===`,
    `TYPE CODES: P${p} potion; RG|${D} ring; RD|${D} rod; WD|${D} wand; SC|${one ? 'XPHB' : 'DMG'} scroll; M${p} melee weapon; R${p} ranged weapon; A${p} ammunition; LA${p}, MA${p}, HA${p} light, medium, heavy armor; S${p} shield; INS${p} instrument; SCF${p} spellcasting focus; AT${p} artisan's tools; G${p} adventuring gear. A magicvariant's own "type" is GV|${D}.`,
    ...table('WEAPONS (the fields an item of that base repeats; "-" is none, property and mastery are arrays, weight is a number)', WEAPON, of('M', 'R')),
    ...table('ARMOR (ac and weight are numbers, strength a string)', ARMOR, of('LA', 'MA', 'HA', 'S')),
    ...table('INSTRUMENTS', OTHER, of('INS')),
    ...(flags.length
      ? [
          `KINDS for a variant's "requires", each as {"sword": true}: ${flags.join(', ')}. Also {"type": "HA${p}"}, {"weaponCategory": "martial"}, {"dmgType": "B"}, or one base item as {"name": "Mace", "source": "${P}"}.`,
        ]
      : []),
    `TAGS: {@spell fireball${p}}, {@condition poisoned${p}}, {@item longsword|${P}}, {@creature mage${one ? '|XMM' : ''}}, {@damage 2d6}, {@dice 1d6}, {@dc 15}, {@hit 5}, {@i italics}, {@b bold}; other shown words go last, {@spell fireball${p || '|'}|a ball of fire}. An item of this book: {@item name|${source.json}}. Fields take bare names in lower case: ${one ? '"fireball|xphb"' : '"fireball"'}.`,
    '=== END ITEM FACTS ===',
    '',
  ].join('\n');
}
