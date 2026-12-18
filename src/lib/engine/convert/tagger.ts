/**
 * convert/tagger.ts — book text to site text: markdown emphasis and
 * {@tag}s.
 *
 * A port of the Python toolkit's tagger.py. Bold creature names become
 * {@creature}, italic spell and item names {@spell}/{@item}, dice {@damage} or
 * {@dice}, "DC 15" {@dc 15}, condition words {@condition}, attack lead-ins
 * {@atk}/{@hit} (2014) or {@atkr}/{@actSave} (2024). What isn't a known name
 * stays emphasis: {@b …}, {@i …}.
 *
 * The Python module kept its state in globals; here it lives in a Tagger, one
 * per conversion: the reference names, the book's own creatures as the
 * converter finds them, and what couldn't be resolved.
 */
import {
  buildRefIndex,
  type Edition,
  type NameTable,
  type RefIndex,
  type RefNames,
} from './refs.ts';
import { closeMatches } from './similar.ts';
import { americanSpelling, spellKey } from './refs.ts';

/** A word after "N (XdY)" that keeps it damage: a damage type, "damage", or a word that joins more of it ("plus", "and"). */
const NOT_A_COUNT =
  /^(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder|damage|extra|additional|points?|plus|and|or|to|of|in|on|at|for|if|when|while|this|that|which|the|a|an)$/i;

const DAMAGE_TYPES =
  'acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder';
const ABIL = 'Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma';

const escapeRx = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isUpper = (s: string): boolean =>
  s === s.toUpperCase() && s !== s.toLowerCase();
/** Python's str.rstrip(chars). */
const rstrip = (s: string, chars: string): string => {
  let e = s.length;
  while (e > 0 && chars.includes(s[e - 1])) e--;
  return s.slice(0, e);
};
const strip = (s: string, chars: string): string => {
  let b = 0;
  while (b < s.length && chars.includes(s[b])) b++;
  return rstrip(s.slice(b), chars);
};
const dice = (s: string): string =>
  s.replace(/[−–]/g, '-').replace(/\s+/g, ' ').trim();
/** Dice as the site writes them: "2d6 − 1" → "2d6 - 1". */
export const diceText = dice;

/**
 * A spell link: the site's name (`key`, lowercase) and its source as the tag
 * writes it ('' for the default, PHB). When the book prints the spell in
 * other words than the site's name, case aside ("acid arrow" for a spell the
 * site names after its inventor, "mage armour" in British spelling), the
 * book's words are the display text (decisions 58 and 66):
 * `{@spell <site name>|<source>|<book's words>}`. A misprint the converter
 * corrects is passed as the site's name, without `words`.
 */
export function spellLink(key: string, source: string, words?: string): string {
  if (words && words.toLowerCase() !== key)
    return `{@spell ${key}|${source}|${words}}`;
  return source ? `{@spell ${key}|${source}}` : `{@spell ${key}}`;
}

export interface TaggerOptions {
  refs: RefNames;
  edition?: Edition;
  /** The book's source id: tags to its own creatures carry it. */
  localSource?: string;
  /**
   * Book codes a book prints after a name to say which book it's in ("**name**XX")
   * → that book's source id. The book's own code maps to `localSource`. None by
   * default, and then no superscripts are read.
   */
  superscripts?: Record<string, string>;
  /** Irregular plurals of the book's creature names: plural → singular. */
  irregularPlurals?: Record<string, string>;
  /** Converted sibling books: source id → lowercase name → name. */
  foreign?: Record<string, Record<string, string>>;
  /** Names that look like creature references but have no stat block. */
  notCreatures?: Iterable<string>;
}

export class Tagger {
  readonly index: RefIndex;
  readonly localSource: string | undefined;
  /** lowercase name or plural → the book's creature name. */
  readonly localNames = new Map<string, string>();
  readonly superscripts: Record<string, string>;
  readonly irregular: Record<string, string>;
  readonly foreign: Record<string, Record<string, string>>;
  readonly notCreatures: Set<string>;
  /** References the tagger couldn't resolve (and fuzzy matches it made), for the report. */
  readonly unresolved: string[] = [];

  constructor(opts: TaggerOptions) {
    this.index = buildRefIndex(opts.refs, opts.edition ?? 'classic');
    this.localSource = opts.localSource;
    this.superscripts = opts.superscripts ?? {};
    this.irregular = opts.irregularPlurals ?? {};
    this.foreign = opts.foreign ?? {};
    this.notCreatures = new Set(opts.notCreatures ?? []);
  }

  get edition(): Edition {
    return this.index.edition;
  }

  /** Add the book's own spells or items, so later text links to them. */
  addNames(
    kind: 'spells' | 'items' | 'creatures',
    names: Iterable<string>,
    source: string,
  ): void {
    const table: NameTable = this.index[kind];
    for (const n of names) table.set(n.toLowerCase(), [n, source]);
  }

  /** The book's own creature for a name or plural, exact or a close match. */
  localCreature(name: string): string | null {
    let k = strip(name.toLowerCase().replace(/[^a-z' -]/g, ''), ' -');
    k = this.irregular[k] ?? k;
    if (this.notCreatures.has(k)) return null;
    for (const cand of [
      k,
      rstrip(k, 's'),
      k.endsWith('es') ? k.slice(0, -2) : k,
      k.endsWith('ies') ? `${k.slice(0, -3)}y` : k,
    ]) {
      const hit = this.localNames.get(cand);
      if (hit) return hit;
    }
    const close = closeMatches(k, this.localNames.keys(), 1, 0.86);
    if (close.length) {
      const c = this.localNames.get(close[0])!;
      this.unresolved.push(`fuzzy:${name}->${c}`);
      return c;
    }
    return null;
  }

  private spellTag(xs: string): string | null {
    const k = spellKey(this.index, xs.toLowerCase());
    const hit = this.index.spells.get(k);
    if (!hit) return null;
    const s = hit[1];
    return spellLink(
      k,
      s === 'PHB' ? '' : isUpper(s) ? s.toLowerCase() : s,
      xs,
    );
  }

  /** Markdown emphasis to tags: bold creatures, italic spells and items, the rest {@b}/{@i}. */
  tagEmphasis(text: string): string {
    const L = this.localSource;
    let t = text.replace(/\*\*\*([^*]+)\*\*\*/g, '**$1**');
    // Punctuation inside the emphasis ("*dispel magic.*") belongs to the sentence.
    t = t.replace(/(?<!\*)\*([^*\n]+?)([.,;:!?])\*(?!\*)/g, '*$1*$2');

    // Bold + superscript book code: **name**XX
    const codes = Object.keys(this.superscripts).map(escapeRx).join('|');
    if (codes) t = this.tagSuperscripts(t, codes);

    const { creatures } = this.index;
    t = t.replace(/\*\*([^*]+?)\*\*/g, (_m, x: string) => {
      const xs = rstrip(x.trim(), '.,');
      if (/^[-–—]/.test(xs)) return `{@b ${x}}`; // a quote's attribution ("— River")
      const hit = creatures.get(xs.toLowerCase());
      if (hit)
        return hit[1] === 'MM'
          ? `{@creature ${xs}}`
          : `{@creature ${xs}|${hit[1]}}`;
      const sing = creatures.get(rstrip(xs.toLowerCase(), 's'));
      if (sing) return `{@creature ${sing[0].toLowerCase()}||${xs}}`;
      const canon = this.localCreature(xs);
      if (canon)
        return `{@creature ${canon}|${L}${canon.toLowerCase() === xs.toLowerCase() ? '' : `|${xs}`}}`;
      return `{@b ${x}}`;
    });

    t = t.replace(/(?<![*\w])\*([^*\n]+?)\*(?![*\w])/g, (_m, x: string) => {
      const xs = rstrip(x.trim(), '.,');
      if (xs.includes(',')) {
        const parts = xs
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        const tags = parts.map((p) => this.spellTag(p));
        if (tags.every(Boolean)) return tags.join(', ');
      }
      // a spell's name, or its name in British spelling ("mage armour", decision 66)
      const low = xs.toLowerCase();
      if (
        this.index.spells.has(low) ||
        this.index.spells.has(americanSpelling(low))
      )
        return this.spellTag(xs)!;
      const item = this.index.items.get(xs.toLowerCase());
      if (item) return `{@item ${xs.toLowerCase()}|${item[1].toLowerCase()}}`;
      return `{@i ${x}}`;
    });
    t = t.replace(/(?<![*\\])\*([A-Za-z][^*\n]{0,60}?)\*(?=\w)/g, '{@i $1}'); // italics glued to a suffix
    t = t.replace(/\\\*/g, '*');
    return t.replace(/\*\*/g, '').replace(/\{@b \}/g, '');
  }

  /** "**name**XX", "*name*XX" and a bare "name XX": book codes printed after a name (`superscripts`). */
  private tagSuperscripts(text: string, codes: string): string {
    const L = this.localSource;
    const local = Object.keys(this.superscripts).filter(
      (c) => this.superscripts[c] === L,
    );
    let t = text.replace(
      new RegExp(`\\*\\*([^*]+?)\\*\\*\\s?(${codes})\\b`, 'g'),
      (_m, raw: string, abbr: string) => {
        const name = raw.trim();
        const src = this.superscripts[abbr];
        if (src === L) {
          const canon = this.localCreature(name);
          if (canon)
            return `{@creature ${canon}|${L}${canon.toLowerCase() === name.toLowerCase() ? '' : `|${name}`}}`;
        }
        if (src && src !== L) {
          const names = this.foreign[src];
          if (!names) return `{@creature ${name}|${src}}`;
          const k = name.toLowerCase().trim();
          for (const cand of [
            k,
            rstrip(k, 's'),
            k.endsWith('es') ? k.slice(0, -2) : k,
            this.irregular[k] ?? k,
          ]) {
            if (cand in names) {
              const c = names[cand];
              return `{@creature ${c}|${src}${c.toLowerCase() === k ? '' : `|${name}`}}`;
            }
          }
          this.unresolved.push(`${name}[${abbr}->${src}]`);
          return `{@b ${name}}`;
        }
        this.unresolved.push(`${name}[${abbr}]`);
        return `{@b ${name}}`;
      },
    );
    // Italic refs with a book code: italics (no cross-book target).
    t = t.replace(
      new RegExp(`(?<![*\\w])\\*([^*\\n]+?)\\*\\s?(${codes})\\b`, 'g'),
      (_m, x: string, abbr: string) => {
        this.unresolved.push(`${x}[${abbr}]`);
        return `{@i ${x}}`;
      },
    );
    // A bare "name XX" with the book's own code (the bold was lost in the export): the last word is the creature.
    // (The Python version replaced the words before it too.)
    for (const code of local) {
      t = t.replace(
        new RegExp(`\\b([A-Za-z][\\w' -]{2,30}?) ${escapeRx(code)}\\b`, 'g'),
        (m, words: string) => {
          const parts = words.split(/\s+/).filter(Boolean);
          if (parts.length > 4) return m;
          const last = parts[parts.length - 1];
          const canon = this.localCreature(last);
          return canon
            ? `${words.slice(0, words.lastIndexOf(last))}{@creature ${canon}|${L}|${last}}`
            : m;
        },
      );
    }
    return t;
  }

  /** "Melee Attack Roll: +17", "Intelligence Saving Throw: DC 25", "Failure:", "Trigger:" (2024 stat blocks). */
  tag2024(text: string): string {
    const kinds: Record<string, string> = {
      melee: 'm',
      ranged: 'r',
      'melee or ranged': 'm,r',
    };
    let t = text.replace(
      /(?:\{@i\s*)?\b(Melee or Ranged|Melee|Ranged) Attack Roll:?\}?:?\s*\+?\s*(\d+)/g,
      (_m, k: string, n: string) =>
        `{@atkr ${kinds[k.toLowerCase()]}} {@hit ${n}}`,
    );
    t = t.replace(
      new RegExp(
        `(?:\\{@i\\s*)?\\b(${ABIL})(?: or (${ABIL}))? Saving Throw:?\\}?:?\\s*\\{?@?(?:dc )?DC?\\s*(\\d+)\\}?`,
        'g',
      ),
      (_m, a: string, b: string | undefined, dc: string) =>
        `{@actSave ${a.slice(0, 3).toLowerCase()}${b ? `,${b.slice(0, 3).toLowerCase()}` : ''}} {@dc ${dc}}`,
    );
    if (t.includes('{@actSave')) {
      t = t.replace(
        /(?:\{@i\s*)?\bFailure or Success:\}?\s*/g,
        '{@actSaveSuccessOrFail} ',
      );
      t = t.replace(
        /(?:\{@i\s*)?(?<![\w{])(?:First )?Failure:\}?\s*/g,
        '{@actSaveFail} ',
      );
      t = t.replace(
        /(?:\{@i\s*)?(?<![\w{])Success:\}?\s*/g,
        '{@actSaveSuccess} ',
      );
    }
    t = t.replace(/^(?:\{@i\s*)?Trigger:\}?\s*/, '{@actTrigger} ');
    if (t.startsWith('{@actTrigger}'))
      t = t.replace(/(?:\{@i\s*)?\bResponse\s*[:—–]\}?\s*/g, '{@actResponse} ');
    if (t.includes('{@atkr')) {
      t = t.replace(/(?:\{@i\s*)?\bHit or Miss:\}?\s*/g, '{@hom}');
      t = t.replace(/(?:\{@i\s*)?\bMiss:\}?\s*/g, '{@m}');
    }
    return t;
  }

  /** Attack lead-ins, damage and other dice, DCs, counted creatures, conditions. */
  tagMechanics(text: string, conditions = true): string {
    let t = /\d\s*[−–]\s*\d/.test(text) ? text.replace(/[−–]/g, '-') : text;
    t = this.tag2024(t);
    const atk: Record<string, string> = {
      'Melee Weapon Attack': 'mw',
      'Ranged Weapon Attack': 'rw',
      'Melee or Ranged Weapon Attack': 'mw,rw',
      'Melee Spell Attack': 'ms',
      'Ranged Spell Attack': 'rs',
      'Melee or Ranged Spell Attack': 'ms,rs',
    };
    t = t.replace(
      /(?:\{@i\s*)?(Melee or Ranged Weapon Attack|Melee Weapon Attack|Ranged Weapon Attack|Melee or Ranged Spell Attack|Melee Spell Attack|Ranged Spell Attack):?\}?:?\s*(?:\+?\s*(\d+)|(your spell attack modifier))\s*to hit/g,
      // a summon's: "your spell attack modifier to hit", as the site writes it
      (_m, k: string, n: string | undefined) =>
        `{@atk ${atk[k]}} ${n ? `{@hit ${n}}` : '{@hitYourSpellAttack}'} to hit`,
    );
    if (t.includes('{@atk'))
      t = t.replace(/\{@i\s*Hit:?\s*\}:?\s*|\bHit:\s*/g, '{@h}');
    // "11 (2d6 + 4)" is damage; dice that restore hit points or count things are dice, as the site
    // tags them ("regains 10 ({@dice 3d6}) hit points", "3 ({@dice 1d6}) goblins", "6 ({@dice 2d6}) days")
    t = t.replace(
      /(\d+)\s*\((\d+d\d+(?:\s*[+-]\s*\d+)?)\)(?=(?:\s+(?:[*_]+|\{@[bi] )?([A-Za-z]+))?)/g,
      (_m, n: string, d: string, next?: string) =>
        `${n} ({@${next && !NOT_A_COUNT.test(next) ? 'dice' : 'damage'} ${dice(d)}})`,
    );
    // Bare dice before "<type> damage" (or "damage"): "takes 10d6 lightning damage"
    t = t.replace(
      new RegExp(
        `(?<![{@\\w])(\\d+d\\d+(?:\\s*[+-]\\s*\\d+)?)(?![^{]*\\})(?=\\s+(?:(?:${DAMAGE_TYPES})\\s+)?damage\\b|\\s+(?:extra\\s+)?(?:${DAMAGE_TYPES})\\b)`,
        'gi',
      ),
      (_m, d: string) => `{@damage ${dice(d)}}`,
    );
    t = t.replace(
      /(?<=damage increases by )(\d+d\d+)(?![^{]*\})/g,
      '{@damage $1}',
    );
    t = t.replace(
      /(?<![{@\w])(\d+d\d+(?:\s*[+-]\s*\d+)?)(?![^{]*\})/g,
      (_m, d: string) => `{@dice ${dice(d)}}`,
    );
    t = t.replace(/\bDC\s*(\d+)/g, '{@dc $1}');
    t = this.countedCreatures(t);
    if (conditions) {
      for (const c of this.index.conditions) {
        t = t.replace(
          new RegExp(`(?<![{@\\w|])\\b(${escapeRx(c)})\\b(?![^{]*\\})`, 'gi'),
          (_m, w: string) =>
            `{@condition ${w.toLowerCase()}${this.index.conditionSource}}`,
        );
      }
    }
    return t;
  }

  /** "worgs" → {@creature worg||worgs}; the book's own creatures first, exact names only. */
  creatureRef(words: string): string | null {
    const xs = words.trim();
    const k = xs.toLowerCase();
    const forms = [
      k,
      k.endsWith('s') ? k.slice(0, -1) : null,
      k.endsWith('es') ? k.slice(0, -2) : null,
      k.endsWith('ies') ? `${k.slice(0, -3)}y` : null,
      k.endsWith('ves') ? `${k.slice(0, -3)}f` : null,
      k.replace(/men$/, 'man'),
    ];
    const local = forms.find((f) => f && this.localNames.has(f));
    if (local) {
      const canon = this.localNames.get(local)!;
      return `{@creature ${canon}|${this.localSource}${canon.toLowerCase() === k ? '' : `|${xs}`}}`;
    }
    for (const cand of forms) {
      if (!cand) continue;
      const hit = this.index.creatures.get(cand);
      if (!hit) continue;
      const s = hit[1] === 'MM' ? '' : hit[1];
      return `{@creature ${hit[0].toLowerCase()}${s || cand !== k ? `|${s}` : ''}${cand !== k ? `|${xs}` : ''}}`;
    }
    return null;
  }

  /** Encounter counts: "7 (2d6) worgs" — the dice are a count, not damage, and the creature is linked. */
  countedCreatures(text: string): string {
    let t = text.replace(
      /(\d+ \()?\{@(?:damage|dice) ([^}|]+)\}\)? ((?:[a-z][a-z'-]+ ?){1,4})(?=[\s,.;:)]|$)/g,
      (m, lead: string | undefined, d: string, rest: string) => {
        const words = rest.split(/\s+/).filter(Boolean);
        for (let n = Math.min(4, words.length); n > 0; n--) {
          const phrase = words.slice(0, n).join(' ');
          const ref = this.creatureRef(phrase);
          if (ref)
            return `${lead ?? ''}{@dice ${d}}${lead ? ')' : ''} ${ref}${rest.slice(phrase.length)}`;
        }
        return m;
      },
    );
    // The count of a creature already linked: "2 ({@damage 1d4}) {@creature …}"
    t = t.replace(
      /(\d+ \()?\{@damage ([^}|]+)\}(\)? \{@creature )/g,
      '$1{@dice $2}$3',
    );
    return t;
  }

  /** "Breath (Recharge 5–6)" → "Breath {@recharge 5}" */
  static recharge(name: string): string {
    const m = /\s*\(Recharge\s*(\d)\s*[-–]?\s*(\d)?\)/i.exec(name);
    if (!m) return name;
    return (
      name.slice(0, m.index) +
      (m[1] !== '6' ? ` {@recharge ${m[1]}}` : ' {@recharge}')
    );
  }

  /** 2024 labels without their emphasis, so tag2024 sees the words. */
  static plain2024Labels(text: string): string {
    if (!text.includes('*')) return text;
    return text.replace(
      new RegExp(
        `(?<!\\*)\\*{1,2}((?:Trigger|Response|Failure|Success|Failure or Success|Hit|Miss|Hit or Miss)\\s*[:—–](?:\\s*(?:${ABIL}) Saving Throw:)?|(?:Melee|Ranged|Melee or Ranged) Attack Roll:|(?:${ABIL}) Saving Throw:)\\*{1,2}(?!\\*)`,
        'g',
      ),
      '$1',
    );
  }

  /** A line of book text as site text. */
  convert(text: string, mechanics = true): string {
    let t = text;
    if (mechanics && this.edition === 'one') t = Tagger.plain2024Labels(t);
    t = this.tagEmphasis(t);
    if (mechanics) t = this.tagMechanics(t);
    return t.replace(/\s+/g, ' ').trim();
  }

  /**
   * After everything is parsed: {@i name} → {@spell}/{@item} for spells and
   * items the book defines later than the text that names them, italic runs of
   * spells → one tag each. Returns the number of tags changed.
   */
  retag(obj: unknown): number {
    let n = 0;
    const { spells, items } = this.index;
    /** The spell `k`, or the one it names in British spelling, with the book's words when they differ (decision 66); null for neither. */
    const spell = (k: string, words: string) => {
      const key = spells.has(k) ? k : americanSpelling(k);
      const hit = spells.get(key);
      if (!hit) return null;
      return spellLink(key, hit[1] === 'PHB' ? '' : hit[1], words);
    };
    const item = (k: string) =>
      [k, k.replace(/^(\w+?)s\b/, '$1'), k.replace(/^(\w+?)es\b/, '$1')].find(
        (c) => items.has(c),
      ) ?? null;
    const SEP = /,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+/;
    const fix = (s: string) =>
      s.replace(/\{@i ([^}|]+)\}/g, (m, rawIn: string) => {
        const raw = rawIn.trim();
        const k = rstrip(raw.toLowerCase(), '*\\ ');
        const one = spell(k, rstrip(raw, '*\\ '));
        if (one) {
          n++;
          return one;
        }
        const parts = k
          .split(SEP)
          .map((x) => x.trim())
          .filter(Boolean);
        const printed = raw
          .split(SEP)
          .map((x) => rstrip(x.trim(), '*\\ '))
          .filter(Boolean);
        const tags = parts.map((x, i) =>
          spell(x, printed.length === parts.length ? printed[i] : x),
        );
        if (parts.length > 1 && tags.every(Boolean)) {
          n++;
          const seps = raw.match(new RegExp(SEP.source, 'g')) ?? [];
          return tags.map((t, i) => t + (seps[i] ?? '')).join('');
        }
        const it = item(k);
        if (it) {
          const src = items.get(it)![1];
          n++;
          return `{@item ${it}|${src !== this.localSource ? src.toLowerCase() : src}${it === k ? '' : `|${raw}`}}`;
        }
        return m;
      });
    const walk = (x: unknown): unknown => {
      if (typeof x === 'string') return fix(x);
      if (Array.isArray(x)) return x.map(walk);
      if (x && typeof x === 'object') {
        for (const [k, v] of Object.entries(x))
          (x as Record<string, unknown>)[k] = walk(v);
        return x;
      }
      return x;
    };
    walk(obj);
    return n;
  }
}

/**
 * The tagger's unresolved names as report lines, each once, with a count when
 * it repeats. Loose matches ("fuzzy:") are left out: they did resolve. So is
 * a name `output` (the finished records as JSON) no longer holds as plain
 * `{@i …}` or `{@b …}`: the retag at the end linked it once the book's own
 * spells were known.
 */
export function unresolvedLines(
  unresolved: string[],
  output?: string,
): string[] {
  const counts = new Map<string, number>();
  const plain = (name: string): boolean =>
    output == null ||
    output.includes(`{@i ${name}}`) ||
    output.includes(`{@b ${name}}`);
  for (const u of unresolved) {
    if (u.startsWith('fuzzy:')) continue;
    const spell = /^spell:(.*)$/.exec(u);
    const marked = /^(.*)\[([^\]]+?)(?:->[^\]]*)?\]$/.exec(u);
    const name = spell ? spell[1] : marked ? marked[1] : null;
    if (name != null && !plain(name)) continue;
    const line = spell
      ? `spell '${spell[1]}' in a stat block's spellcasting`
      : marked
        ? `'${marked[1]}', marked ${marked[2]}`
        : u;
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  return [...counts].map(([l, n]) => (n > 1 ? `${l} (${n} times)` : l));
}
