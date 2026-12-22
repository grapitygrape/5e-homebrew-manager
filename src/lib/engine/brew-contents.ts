/**
 * engine/brew-contents - what a homebrew file holds, in words. The Files list
 * shows the main types in one line ("4 classes · 304 spells") and leaves the
 * supporting data (lore, features, Foundry data) for a row's details.
 *
 * Counts come in as the file has them: by array key, `{ monster: 3 }`.
 */
import { typeLabelFor } from './audit/type-schema.ts';
import { formatNumber, isObj } from '../util.ts';

export interface ContentCount {
  /** The group, or the array key when it stands alone. */
  key: string;
  count: number;
  label: string;
}

/** Singular and plural, in the words Choose Content uses. */
const MAIN: Readonly<Record<string, readonly [string, string]>> = {
  class: ['class', 'classes'],
  subclass: ['subclass', 'subclasses'],
  race: ['race', 'races'],
  background: ['background', 'backgrounds'],
  feat: ['feat', 'feats'],
  optionalfeature: ['optional feature', 'optional features'],
  charoption: ['character option', 'character options'],
  spell: ['spell', 'spells'],
  psionic: ['psionic', 'psionics'],
  item: ['item', 'items'],
  monster: ['creature', 'creatures'],
  object: ['object', 'objects'],
  vehicle: ['vehicle', 'vehicles'],
  trap: ['trap or hazard', 'traps and hazards'],
  condition: ['condition', 'conditions'],
  reward: ['reward', 'rewards'],
  deity: ['deity', 'deities'],
  cult: ['cult', 'cults'],
  boon: ['boon', 'boons'],
  language: ['language', 'languages'],
  action: ['action', 'actions'],
  facility: ['bastion facility', 'bastion facilities'],
  recipe: ['recipe', 'recipes'],
  deck: ['deck', 'decks'],
  table: ['table', 'tables'],
  variantrule: ['rule', 'rules'],
  adventure: ['adventure', 'adventures'],
  book: ['book', 'books'],
};

/** Types counted with another one. */
const COUNTED_AS: Readonly<Record<string, string>> = {
  baseitem: 'item',
  magicvariant: 'item',
  subrace: 'race',
  disease: 'condition',
  status: 'condition',
  hazard: 'trap',
  vehicleUpgrade: 'vehicle',
};

const LINE_MAX = 6;

const groupOf = (prop: string): string | null => {
  const key = COUNTED_AS[prop] ?? prop;
  return Object.hasOwn(MAIN, key) ? key : null;
};

/** The main types: classes first, since they're what a class book is, then the largest. */
export function mainContents(counts: Record<string, number>): ContentCount[] {
  const totals = new Map<string, number>();
  for (const [prop, n] of Object.entries(counts)) {
    const key = groupOf(prop);
    if (key) totals.set(key, (totals.get(key) ?? 0) + n);
  }
  return [...totals]
    .map(([key, count]) => ({ key, count, label: MAIN[key][count === 1 ? 0 : 1] }))
    .sort((a, b) => Number(b.key === 'class') - Number(a.key === 'class') || b.count - a.count);
}

/** One line of the main types, `LINE_MAX` at most; '' when there are none. */
export function contentsLine(counts: Record<string, number>): string {
  const all = mainContents(counts);
  const shown = all.slice(0, LINE_MAX).map((c) => `${formatNumber(c.count)} ${c.label}`);
  if (all.length > LINE_MAX) shown.push(`+${all.length - LINE_MAX} more`);
  return shown.join(' · ');
}

const pluralOf = (word: string): string =>
  word.endsWith('s') ? word : word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`;

/** A type's name mid-sentence: "creature lore", "Foundry item data", "item properties". */
function typeWords(prop: string, count = 2): string {
  const base = (p: string) => MAIN[p]?.[0] ?? typeLabelFor(p).toLowerCase();
  const lower = (p: string) => p.charAt(0).toLowerCase() + p.slice(1);
  if (prop.endsWith('Fluff')) return `${base(prop.slice(0, -5))} lore`;
  if (prop.endsWith('Data')) return `${base(prop.slice(0, -4))} text`;
  if (/^foundry[A-Z]/.test(prop)) return `Foundry ${base(lower(prop.slice(7)))} data`;
  return count === 1 ? base(prop) : pluralOf(base(prop));
}

/** What the line leaves out: the main types past its limit, then supporting data. */
export function otherContents(counts: Record<string, number>): ContentCount[] {
  const supporting = Object.entries(counts)
    .filter(([prop]) => !groupOf(prop))
    .map(([prop, count]) => ({ key: prop, count, label: typeWords(prop, count) }));
  return [...mainContents(counts).slice(LINE_MAX), ...supporting];
}

/** Equal as JSON, whatever order the keys are in. */
function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((k) => Object.hasOwn(b, k) && sameJson(a[k], b[k]))
    );
  }
  return a === b;
}

/** The types that differ between two copies of a file, in words. Key order isn't a difference. */
export function changedTypes(
  local: Record<string, unknown>,
  repo: Record<string, unknown>,
): string[] {
  const props = new Set([...Object.keys(local), ...Object.keys(repo)]);
  return [...props]
    .filter((p) => !sameJson(local[p], repo[p]))
    .map((p) => (p === '_meta' ? 'source details' : (MAIN[p]?.[1] ?? typeWords(p))));
}
