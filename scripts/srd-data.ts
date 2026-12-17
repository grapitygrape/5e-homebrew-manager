/**
 * srd-data.ts — writes the converter's bundled SRD data (roadmap SETUP-1).
 *
 *   npm run srd:data -- [<site data folder>]   (default ../5e/data)
 *
 * A creator has no site checkout, so the converter falls back to this file
 * for the names it links (creatures, spells, items, conditions), the base
 * items it reads statistics from and the base creatures boxes copy. Only
 * what the SRD 5.1 and 5.2 hold (the entries the site marks `srd` and
 * `srd52`), with the attribution their CC-BY-4.0 licence asks for. Writes
 * src/lib/engine/convert/srd-data.json; don't edit that by hand.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SRD_ATTRIBUTION } from '../src/lib/engine/convert/srd.ts';

type Rec = Record<string, unknown> & { name: string; source: string };

const dataDir = process.argv[2] ?? '../5e/data';
const OUT = new URL('../src/lib/engine/convert/srd-data.json', import.meta.url);

const list = (file: string, key: string): Rec[] =>
  (JSON.parse(readFileSync(join(dataDir, file), 'utf8'))[key] ?? []) as Rec[];
const inSrd = (r: Rec): boolean => !!r.srd || !!r.srd52;
const from = (rs: Rec[], sources: string[]): Rec[] =>
  rs.filter((r) => inSrd(r) && sources.includes(r.source));
const names = (rs: Rec[]): [string, string][] =>
  rs.map((r) => [r.name, r.source]);

// What a copy of a creature doesn't need: the site's own bookkeeping.
const DROP = [
  'page',
  'srd',
  'srd52',
  'basicRules',
  'basicRules2024',
  'otherSources',
  'reprintedAs',
  'hasFluff',
  'hasFluffImages',
  'hasToken',
  'tokenCredit',
  'soundClip',
  'altArt',
];
const trim = (r: Rec): Rec =>
  Object.fromEntries(
    Object.entries(r).filter(([k]) => !DROP.includes(k)),
  ) as Rec;

const mm = list('bestiary/bestiary-mm.json', 'monster');
const xmm = list('bestiary/bestiary-xmm.json', 'monster');
const items = list('items.json', 'item');
const base = list('items-base.json', 'baseitem');
const conditions = list('conditionsdiseases.json', 'condition');

const data = {
  attribution: SRD_ATTRIBUTION,
  refs: {
    creatures: names(from(mm, ['MM'])),
    spells: names(from(list('spells/spells-phb.json', 'spell'), ['PHB'])),
    items: names([
      ...from(items, ['DMG', 'PHB']),
      ...from(base, ['PHB', 'DMG']),
    ]),
    creatures2024: names(from(xmm, ['XMM'])),
    spells2024: names(from(list('spells/spells-xphb.json', 'spell'), ['XPHB'])),
    items2024: names([
      ...from(items, ['XDMG', 'XPHB']),
      ...from(base, ['XPHB', 'XDMG']),
    ]),
    conditions: from(conditions, ['PHB']).map((c) => c.name),
  },
  baseItems: base.filter(inSrd).map(trim),
  baseCreatures: [...from(mm, ['MM']), ...from(xmm, ['XMM'])].map(trim),
  // Gear only looks items up by name and source.
  siteItems: items
    .filter(inSrd)
    .map((r) => ({ name: r.name, source: r.source })),
};

// One record per line: a regenerated file diffs by record.
const lines = (rs: unknown[]): string =>
  `[\n${rs.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`;
const text = [
  '{',
  `  "attribution": ${JSON.stringify(data.attribution)},`,
  `  "refs": ${JSON.stringify(data.refs)},`,
  `  "baseItems": ${lines(data.baseItems)},`,
  `  "baseCreatures": ${lines(data.baseCreatures)},`,
  `  "siteItems": ${lines(data.siteItems)}`,
  '}',
  '',
].join('\n');
writeFileSync(OUT, text);
const r = data.refs;
console.log(
  `srd-data.json: ${r.creatures.length}+${r.creatures2024.length} creature names, ${r.spells.length}+${r.spells2024.length} spells, ` +
    `${r.items.length}+${r.items2024.length} items, ${r.conditions.length} conditions; ${data.baseItems.length} base items, ` +
    `${data.baseCreatures.length} base creatures (${(text.length / 1024) | 0} KB)`,
);
