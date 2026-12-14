// Generated copy, edits will be replaced.
/**
 * src/foundry/read/additional-spells.ts — the spells a feat, species or
 * feature lets you cast, as data.
 *
 * INTENT
 *   The site writes them in `additionalSpells`: spells cast at will
 *   ("innate": a cantrip, "Mage Armor on yourself at will"), so many times
 *   a day or per rest, known, prepared, from a character level on, or
 *   chosen from a list. `readAdditionalSpells` reads the named ones, so a
 *   writer can give each a way to cast it.
 *
 * WHAT IT READS
 *   - The first alternative only (several are a choice: noted).
 *   - `innate`, `known` and `prepared`, at every level key ("_" is from
 *     the start, a number is a character level), as `atWill`, `daily`
 *     (with how many, "1e" each), `rest` (a short or long rest), or a
 *     `pb` count (Proficiency Bonus times).
 *   - A choice ({ choose: "level=0|class=Wizard" }) is noted, not read;
 *     `expanded` spells (added to a class's list) aren't cast from here.
 *
 * REUSE NOTES
 *   - Pure.
 */
type Raw = Record<string, unknown>;

export interface FeatureSpell {
  /** As written, lower case: "mage armor". */
  name: string;
  source?: string;
  /** The character level it comes at (0: from the start). */
  level: number;
  /** How it's cast: at will (or a known cantrip), so many a day or per rest. */
  use:
    | { kind: 'atWill' }
    | { kind: 'daily' | 'rest'; count: number | 'pb'; each: boolean }
    | { kind: 'ritual' };
  /** Known or prepared rather than innate: cast with spell slots too. */
  slots: boolean;
}

export interface AdditionalSpellsReading {
  spells: FeatureSpell[];
  /** The spellcasting ability, or the abilities to choose from ("int"…). */
  ability: string[];
  notes: string[];
}

const ref = (s: string) => {
  const [name, source] = s.split('|');
  return {
    name: name.split('#')[0].trim().toLowerCase(),
    ...(source && { source: source.trim().toLowerCase() }),
  };
};

export function readAdditionalSpells(rec: Raw): AdditionalSpellsReading {
  const notes: string[] = [];
  const spells: FeatureSpell[] = [];
  const blocks = (
    Array.isArray(rec.additionalSpells) ? rec.additionalSpells : []
  ) as Raw[];
  if (!blocks.length) return { spells, ability: [], notes };
  if (blocks.length > 1)
    notes.push(
      `additionalSpells: a choice of ${blocks.length} sets; the first is read`,
    );
  let chose = 0;
  const add = (
    list: unknown,
    level: number,
    use: FeatureSpell['use'],
    slots: boolean,
  ) => {
    for (const x of Array.isArray(list) ? list : [])
      if (typeof x === 'string') spells.push({ ...ref(x), level, use, slots });
      else chose++;
  };
  const block = blocks[0];
  const ab = block.ability as unknown;
  const ability =
    typeof ab === 'string'
      ? [ab]
      : Array.isArray((ab as Raw | undefined)?.choose)
        ? ((ab as Raw).choose as unknown[]).map(String)
        : [];
  for (const kind of ['innate', 'known', 'prepared'] as const) {
    const byLevel = (block[kind] ?? {}) as Raw;
    const slots = kind !== 'innate';
    for (const [key, v] of Object.entries(byLevel)) {
      const level = key === '_' ? 0 : Number.parseInt(key, 10);
      if (!Number.isFinite(level)) continue; // "s1"…: by spell level, a list
      if (Array.isArray(v)) {
        add(v, level, { kind: 'atWill' }, slots);
        continue;
      }
      const o = (v ?? {}) as Raw;
      add(o.will, level, { kind: 'atWill' }, slots);
      add(o._, level, { kind: 'atWill' }, slots);
      add(o.ritual, level, { kind: 'ritual' }, slots);
      for (const period of ['daily', 'rest'] as const)
        for (const [n, list] of Object.entries((o[period] ?? {}) as Raw)) {
          const count = n === 'pb' ? 'pb' : Number.parseInt(n, 10);
          if (count !== 'pb' && !Number.isFinite(count)) continue;
          add(
            list,
            level,
            { kind: period, count, each: n.endsWith('e') },
            slots,
          );
        }
      for (const k of Object.keys(o))
        if (!['will', '_', 'ritual', 'daily', 'rest'].includes(k))
          notes.push(`additionalSpells: "${k}" spells aren't read`);
    }
  }
  if (chose) notes.push(`additionalSpells: ${chose} spell choices aren't read`);
  if (block.expanded)
    notes.push("additionalSpells: expanded spell lists aren't exported");
  // From the start first, then by the level they come at.
  spells.sort((a, b) => a.level - b.level);
  return { spells, ability, notes };
}
