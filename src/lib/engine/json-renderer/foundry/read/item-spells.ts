// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-spells.ts — the spells an item lets its user cast.
 *
 * INTENT
 *   A wand, staff, ring or cloak that casts spells says which in
 *   `attachedSpells`, by how they're used: at will, so many a day, for so
 *   many charges. This reads that field into one list, so a writer (dnd5e's
 *   cast activities, say) only maps it. The save DC or level it casts at,
 *   and a limit only the text gives, are a model's to read.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data.
 *   - `notes` lists what the field leaves open.
 */
import type { Entity } from '../entity.ts';

/** How an item's spell is paid for. */
export type ItemSpellUse =
  | { kind: 'will' }
  /** Expends this many of the item's charges. */
  | { kind: 'charges'; cost: number }
  /**
   * So many uses, back at dawn (`day`), after a rest (`rest`) or never
   * (`limited`); each spell its own, or one pool the item's spells share.
   */
  | {
      kind: 'uses';
      uses: number;
      period: 'day' | 'rest' | 'limited';
      each: boolean;
      /** The item's charges are this spell's count, and nothing else's. */
      whole?: boolean;
    }
  /** Paid from a named resource the item keeps ("resource" spells). */
  | { kind: 'resource'; cost: number; resource: string };

export interface ItemSpell {
  name: string;
  /** The spell's source as the item names it (lowercase allowed); '' if none. */
  source: string;
  use: ItemSpellUse;
  /** The ability it is cast with, when the field names one ("con"). */
  ability?: string;
  /** The level it casts at, when the field says ("fireball|xphb#5"). */
  level?: number;
}

export interface ItemSpellsReading {
  spells: ItemSpell[];
  /** A potion: it's cast by drinking it, which the rules version may time differently. */
  potion: boolean;
  notes: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").trim();

/** "fireball|xphb#5": a spell, its source, and the level the item casts it at. */
function ref(s: string): { name: string; source: string; level?: number } {
  const [head, at] = s.split('#');
  const [name, source = ''] = head.split('|');
  const level = Number(at);
  return {
    name: name.trim(),
    source: source.trim(),
    ...(at && Number.isInteger(level) && { level }),
  };
}

export function readItemSpells(rec: Entity): ItemSpellsReading {
  const notes: string[] = [];
  const spells: ItemSpell[] = [];
  const att = rec.attachedSpells as unknown;
  const potion = /^P(\||$)/.test(String(rec.type ?? ''));
  if (!att) return { spells, potion, notes };

  // One ability; a choice between several is the user's own.
  const named = (att as Record<string, unknown>).ability;
  const ability = typeof named === 'string' ? named : '';
  const add = (s: string, use: ItemSpellUse) => {
    const r = ref(s);
    if (!spells.some((x) => norm(x.name) === norm(r.name)))
      spells.push({ ...r, use, ...(ability && { ability }) });
  };
  // Spells listed with no use of any kind.
  const unsaid: string[] = [];
  const free = (list: unknown, said = false) => {
    for (const s of Array.isArray(list) ? list.map(String) : []) {
      if (!said) unsaid.push(ref(s).name);
      add(s, { kind: 'will' });
    }
  };
  if (Array.isArray(att)) free(att);
  else if (typeof att === 'object') {
    const a = att as Record<string, unknown>;
    const lists = (v: unknown) =>
      Object.entries((v ?? {}) as Record<string, string[]>);
    const PERIOD = { daily: 'day', rest: 'rest', limited: 'limited' } as const;
    for (const key of ['daily', 'rest', 'limited'] as const)
      for (const [k, names] of lists(a[key])) {
        const each = k.endsWith('e');
        for (const s of names)
          add(s, {
            kind: 'uses',
            uses: parseInt(k, 10),
            period: PERIOD[key],
            each,
          });
      }
    for (const [k, names] of lists(a.charges))
      for (const s of names) add(s, { kind: 'charges', cost: Number(k) });
    for (const [k, names] of lists(a.resource))
      for (const s of names)
        add(s, {
          kind: 'resource',
          cost: Number(k),
          resource: String(a.resourceName ?? ''),
        });
    free(a.will, true);
    free(a.ritual, true);
    free(a.other);
    if (a.ritual) notes.push('ritual spells are cast as at will');
  }
  if (unsaid.length)
    notes.push(
      `casting ${unsaid.join(' or ')} takes nothing here: the record doesn't say what it takes`,
    );
  // One spell, counted as often as the item has charges: they are its count.
  const [only] = spells;
  if (
    spells.length === 1 &&
    only.use.kind === 'uses' &&
    rec.charges != null &&
    only.use.uses === Number(rec.charges)
  )
    only.use.whole = true;
  return { spells, potion, notes };
}
