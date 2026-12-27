// Generated copy, edits will be replaced.
/**
 * src/foundry/read/equipment.ts — a record's starting equipment, as data.
 *
 * INTENT
 *   Backgrounds and classes list what a character starts with the same way:
 *   groups, each either fixed (`_`) or a choice between options (`a`, `b`…,
 *   or `A`/`B` in 2024 records), each option a list of items, coin,
 *   categories ("a gaming set"), or plain words. `readStartingEquipment`
 *   reads that into a small tree (all of / one of / a leaf) so a writer
 *   never parses site data.
 *
 * WHAT IT READS
 *   - Items as name, source and count: "arrows (20)" is 20 arrows; an
 *     item holding coin (`containsValue`) is the item and the coin.
 *   - Coin (`value`) in copper pieces.
 *   - A category (`equipmentType`) by the site's name for it; several
 *     (`equipmentTypes`) as a choice between them.
 *   - Words (`special`) as words: no system can give them as items.
 *   - A choice whose one option is only coin ("or 50 GP", the 2024
 *     records' last option), when it is the whole list, is `wealthCp`; the other options are then
 *     given (one) or chosen between (several).
 *   - A class's `goldAlternative` ("{@dice 5d4 × 10}", the 2014 rules'
 *     starting gold) as a formula, through `readGoldAlternative`.
 *
 * REUSE NOTES
 *   - Pure. What it can't read goes to `notes`.
 */
type Raw = Record<string, unknown>;

export type EquipmentNode =
  | { kind: 'all'; children: EquipmentNode[] }
  | { kind: 'one'; options: EquipmentNode[] }
  | { kind: 'item'; name: string; source?: string; count: number }
  | { kind: 'currency'; cp: number }
  | { kind: 'category'; type: string; count: number }
  | { kind: 'words'; text: string; count: number };

export interface StartingEquipmentReading {
  /** Everything given, in order (choices included as `one`). */
  entries: EquipmentNode[];
  /** Coin offered instead of the equipment, in copper pieces. */
  wealthCp?: number;
}

const count = (x: Raw): number =>
  typeof x.quantity === 'number' && x.quantity > 0 ? x.quantity : 1;

/** "arrows (20)|xphb" → arrows, xphb, 20. */
function itemRef(ref: string, n: number): EquipmentNode {
  const [full, source] = ref.split('|');
  const m = /^(.*?)\s*\((\d+)\)$/.exec(full.trim());
  return {
    kind: 'item',
    name: (m ? m[1] : full).trim(),
    ...(source && { source: source.trim() }),
    count: n * (m ? Number(m[2]) : 1),
  };
}

function readLeaf(x: unknown, notes: string[]): EquipmentNode[] {
  if (typeof x === 'string') return [itemRef(x, 1)];
  if (!x || typeof x !== 'object') return [];
  const o = x as Raw;
  if (typeof o.item === 'string') {
    const out = [itemRef(o.item, count(o))];
    if (typeof o.containsValue === 'number')
      out.push({ kind: 'currency', cp: o.containsValue });
    if (o.worthValue != null)
      notes.push(`startingEquipment: "${o.item}"'s worth isn't exported`);
    return out;
  }
  if (typeof o.value === 'number') return [{ kind: 'currency', cp: o.value }];
  if (typeof o.equipmentType === 'string')
    return [{ kind: 'category', type: o.equipmentType, count: count(o) }];
  if (Array.isArray(o.equipmentTypes))
    return [
      {
        kind: 'one',
        options: o.equipmentTypes.map((t) => ({
          kind: 'category' as const,
          type: String(t),
          count: count(o),
        })),
      },
    ];
  if (typeof o.special === 'string')
    return [
      { kind: 'words', text: o.special, count: count(o) },
      ...(typeof o.containsValue === 'number'
        ? [{ kind: 'currency' as const, cp: o.containsValue }]
        : []),
    ];
  notes.push(`startingEquipment: an entry with ${Object.keys(o).join(', ')}`);
  return [];
}

const all = (children: EquipmentNode[]): EquipmentNode =>
  children.length === 1 ? children[0] : { kind: 'all', children };

const onlyCoin = (list: unknown[]) =>
  list.length === 1 &&
  typeof (list[0] as Raw)?.value === 'number' &&
  Object.keys(list[0] as Raw).length === 1;

/** "{@dice 5d4 × 10|5d4 × 10|Starting Gold}" → "5d4 * 10" (gold pieces). */
export function readGoldAlternative(text: unknown): string {
  if (typeof text !== 'string') return '';
  const m = /\{@dice ([^|}]+)/.exec(text);
  return (m ? m[1] : text).replace(/[×x]/g, '*').replace(/\s+/g, ' ').trim();
}

export function readStartingEquipment(
  list: unknown,
  notes: string[],
): StartingEquipmentReading {
  const out: StartingEquipmentReading = { entries: [] };
  const groups = (Array.isArray(list) ? list : []).filter(
    (g) =>
      g &&
      typeof g === 'object' &&
      Object.values(g).some((v) => Array.isArray(v) && v.length),
  );
  for (const group of groups) {
    const options = Object.entries(group as Raw)
      .filter(([, v]) => Array.isArray(v))
      .map(([k, v]) => [k, v as unknown[]] as const);
    const fixed = options.find(([k]) => k === '_');
    if (fixed) {
      out.entries.push(...fixed[1].flatMap((x) => readLeaf(x, notes)));
      continue;
    }
    // "(A) this gear, (B) that gear, or (C) 155 GP": the coin is wealth,
    // and the gear is given (one option) or chosen (several). Beside other
    // groups the coin stands in for this one's gear alone, so it stays an
    // option: wealth would replace everything.
    const coin = options.filter(([, v]) => onlyCoin(v));
    const rest = options.filter(([, v]) => !onlyCoin(v));
    const choice = coin.length === 1 && rest.length && groups.length === 1;
    if (choice) out.wealthCp = (coin[0][1][0] as Raw).value as number;
    const gear = choice ? rest : options;
    if (gear.length === 1)
      out.entries.push(...gear[0][1].flatMap((x) => readLeaf(x, notes)));
    else
      out.entries.push({
        kind: 'one',
        options: gear.map(([, v]) => all(v.flatMap((x) => readLeaf(x, notes)))),
      });
  }
  return out;
}
