/**
 * convert/refs.ts — the names the converter links text to.
 *
 * Bold creature names, italic spell and item names and condition words become
 * site tags when the name is known: the core books' names (RefNames, built
 * from the site's data) and the book's own creatures, spells and items as the
 * converter finds them.
 *
 * Edition: a 2014 book ('classic') links to PHB/MM/DMG first; a 2024 book
 * ('one') links to XPHB/XMM/XDMG first and to the 2014 books only for names the
 * 2024 books don't have.
 */

export type Edition = 'classic' | 'one';

/** [name, source] pairs by kind, as tools/conversion/make_refnames.py writes refnames.json. */
export interface RefNames {
  creatures: [string, string][];
  spells: [string, string][];
  items: [string, string][];
  creatures2024?: [string, string][];
  spells2024?: [string, string][];
  items2024?: [string, string][];
  conditions: string[];
}

/** lowercase name → [name as printed, source] */
export type NameTable = Map<string, [string, string]>;

export interface RefIndex {
  edition: Edition;
  spells: NameTable;
  creatures: NameTable;
  items: NameTable;
  /** Condition names, lowercase. */
  conditions: string[];
  /** '|XPHB' for a 2024 book: conditions link to the 2024 rules. */
  conditionSource: string;
}

export function buildRefIndex(
  ref: RefNames,
  edition: Edition = 'classic',
): RefIndex {
  const spells: NameTable = new Map();
  // PHB spells win over XGE/TCE ones of the same name.
  for (const [n, s] of ref.spells)
    if (s === 'PHB') spells.set(n.toLowerCase(), [n, s]);
  for (const [n, s] of ref.spells)
    if (!spells.has(n.toLowerCase())) spells.set(n.toLowerCase(), [n, s]);
  const creatures: NameTable = new Map(
    ref.creatures.map(([n, s]) => [n.toLowerCase(), [n, s]]),
  );
  const items: NameTable = new Map();
  for (const [n, s] of ref.items)
    if (!items.has(n.toLowerCase())) items.set(n.toLowerCase(), [n, s]);
  if (edition === 'one') {
    for (const [list, table] of [
      [ref.spells2024, spells],
      [ref.creatures2024, creatures],
      [ref.items2024, items],
    ] as const) {
      for (const [n, s] of list ?? []) table.set(n.toLowerCase(), [n, s]);
    }
  }
  return {
    edition,
    spells,
    creatures,
    items,
    conditions: [...ref.conditions.map((c) => c.toLowerCase()), 'exhaustion'],
    conditionSource: edition === 'one' ? '|XPHB' : '',
  };
}

const CONDITIONS_2014 = [
  'Blinded',
  'Charmed',
  'Deafened',
  'Exhaustion',
  'Frightened',
  'Grappled',
  'Incapacitated',
  'Invisible',
  'Paralyzed',
  'Petrified',
  'Poisoned',
  'Prone',
  'Restrained',
  'Stunned',
  'Unconscious',
];

/**
 * RefNames from a site checkout's data folder, as make_refnames.py
 * builds refnames.json: the 2014 books (PHB, MM, DMG; XGE/TCE spells) and the
 * 2024 books (XPHB, XMM, XDMG). `readJson` reads a path under data/ and
 * returns null for a file the checkout doesn't have.
 */
export async function refNamesFromSite(
  readJson: (relPath: string) => Promise<Record<string, unknown> | null>,
): Promise<RefNames> {
  const names = async (
    path: string,
    key: string,
    sources?: string[],
  ): Promise<[string, string][]> => {
    const doc = await readJson(path);
    const list = (doc?.[key] ?? []) as { name: string; source: string }[];
    return list
      .filter((x) => !sources || sources.includes(x.source))
      .map((x) => [x.name, x.source]);
  };
  const conditions = (await readJson('conditionsdiseases.json'))?.condition as
    { name: string; source: string }[] | undefined;
  return {
    creatures: await names('bestiary/bestiary-mm.json', 'monster'),
    spells: [
      ...(await names('spells/spells-phb.json', 'spell')),
      ...(await names('spells/spells-xge.json', 'spell')),
      ...(await names('spells/spells-tce.json', 'spell')),
    ],
    items: [
      ...(await names('items.json', 'item', ['DMG', 'PHB'])),
      ...(await names('items-base.json', 'baseitem', ['PHB', 'DMG'])),
    ],
    creatures2024: await names('bestiary/bestiary-xmm.json', 'monster'),
    spells2024: await names('spells/spells-xphb.json', 'spell'),
    items2024: [
      ...(await names('items.json', 'item', ['XDMG', 'XPHB'])),
      ...(await names('items-base.json', 'baseitem', ['XPHB', 'XDMG'])),
    ],
    conditions: conditions
      ? conditions.filter((c) => c.source === 'PHB').map((c) => c.name)
      : CONDITIONS_2014,
  };
}

const inventorNames = new WeakMap<NameTable, Map<string, string>>();

/**
 * A name in British spelling as the site (American) spells it, word by word:
 * -our → -or ("armour"), -ise/-ised/-ising/-isation → -ize…, -yse → -yze,
 * -tre → -ter ("centre"), defence/offence/licence → -se, grey → gray. Only
 * for looking a name up: a word that isn't British comes out wrong
 * ("four" → "for"), so a caller uses it only when the name as printed isn't
 * found.
 */
export function americanSpelling(name: string): string {
  return name.replace(/\p{L}+/gu, (w) => {
    const lw = w.toLowerCase();
    const am =
      lw === 'grey'
        ? 'gray'
        : /^(defen|offen|licen|preten)ce$/.test(lw)
          ? `${lw.slice(0, -2)}se`
          : lw
              .replace(/(?<=\p{L}{2})our$/u, 'or')
              .replace(/(?<=\p{L}{2})is(e|es|ed|ing|ation|ations)$/u, 'iz$1')
              .replace(/(?<=\p{L}{2})ys(e|es|ed|ing)$/u, 'yz$1')
              .replace(/(?<=\p{L}{2})tre(s?)$/u, 'ter$1');
    return am === lw ? w : w === lw ? am : w[0] + am.slice(1);
  });
}

/**
 * The key of a spell in `index`: `name` itself, or the spell the site names after
 * its inventor ("<name>'s acid arrow") when `name` is the name without it, as the
 * SRD prints it; the SRD also adds "arcane" to a few ("arcane hand" for
 * "<name>'s hand"). A name in British spelling ("mage armour") finds the
 * site's ("mage armor", `americanSpelling`). `name` is lowercase.
 */
export function spellKey(index: RefIndex, name: string): string {
  const key = spellKeyAsSpelled(index, name);
  if (index.spells.has(key)) return key;
  const am = americanSpelling(name);
  if (am === name) return key;
  const k = spellKeyAsSpelled(index, am);
  return index.spells.has(k) ? k : key;
}

function spellKeyAsSpelled(index: RefIndex, name: string): string {
  if (index.spells.has(name)) return name;
  let bare = inventorNames.get(index.spells);
  if (!bare) {
    bare = new Map();
    for (const k of index.spells.keys()) {
      const m = /^[a-z]+'s (.+)$/.exec(k);
      if (m && !index.spells.has(m[1])) bare.set(m[1], bare.has(m[1]) ? '' : k);
    }
    inventorNames.set(index.spells, bare);
  }
  return bare.get(name) || bare.get(name.replace(/^arcane /, '')) || name;
}
