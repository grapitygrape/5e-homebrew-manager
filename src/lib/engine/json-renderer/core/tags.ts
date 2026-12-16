// Generated copy, edits will be replaced.
/**
 * src/core/tags.ts — 5etools inline `{@tag ...}` enrichers read into nodes.
 *
 * INTENT
 *   Read every inline enricher 5etools homebrew actually uses into the inline
 *   nodes of core/doc.ts, with upstream's wording ("DC 15", "Melee Weapon
 *   Attack:"). Pure; no DOM. Link-tag pipe semantics (which slot is the
 *   source, which is display text) come from tag-registry.ts, which the
 *   manager's link audit shares.
 *
 * COVERAGE
 *   - Enrichers: formatting ({@b}/{@i}/{@u}/{@s}/{@code}/{@note}/
 *     {@color}/{@highlight}/…), dice ({@dice}/{@damage}/{@scaledice}/{@chance}/
 *     {@ability}/{@savingThrow}/{@skillCheck}), 2014 & 2024 statblock shorthands
 *     ({@atk}/{@atkr}/{@h}/{@actSave}/{@actTrigger}/…), and references
 *     ({@link}/{@filter}/{@book}/{@adventure}/{@quickref}/{@area}/{@footnote}).
 *   - Nesting: {@b {@item x}} becomes nested nodes, and pipes inside a nested
 *     tag don't split the outer one.
 *   - No-arg tags ({@h}, {@hitYourSpellAttack}, {@coinflip}) are recognised.
 *   - {@condition x|SRC|display} & friends: slot 1 is the SOURCE, not display
 *     text, so `{@condition dazed|MyBrew}` reads "dazed".
 *
 * REUSE NOTES
 *   - Cross-links become ref nodes; each output's `href` option decides where
 *     they point.
 *   - Unknown tags degrade to their first pipe part (never throw, never leak braces).
 */
import {
  AREA_TAG,
  inlineText,
  text,
  type Inline,
  type RefNode,
  type StyleNode,
} from './doc.ts';
import { toPlural, toTitleCase } from './case.ts';
import { isKnownTag, LINK_TAGS, type LinkTagDef } from './tag-registry.ts';

// --- reading tags into nodes -------------------------------------------------

/** A string's inline tags as nodes. Never throws: an unknown tag becomes its
 * first pipe slot, and an unclosed one stays as text. */
export function parseInline(str: unknown): Inline[] {
  const s = typeof str === 'string' ? str : String(str ?? '');
  const out: Inline[] = [];
  for (const seg of splitByTags(s)) {
    if (!seg) continue;
    if (seg.startsWith('{@') && seg.endsWith('}')) {
      const body = seg.slice(2, -1);
      const space = body.search(/\s/);
      const tag = space < 0 ? body : body.slice(0, space);
      const inner = space < 0 ? '' : body.slice(space + 1);
      out.push(...tagNodes(tag, splitByPipe(inner)));
    } else out.push(...textNodes(seg));
  }
  return out;
}

/** HTML entities data sometimes holds, as upstream's HTML shows them. */
const ENTITIES: Record<string, string> = {
  nbsp: '\u00a0',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  times: '\u00d7',
  minus: '\u2212',
  deg: '\u00b0',
  frac12: '\u00bd',
};

/** Plain text, with HTML entities decoded and each `<br>` a line break, as
 * upstream's HTML renders them (decision 33). Other markup stays as text. */
function textNodes(seg: string): Inline[] {
  return seg
    .split(/<br\s*\/?>/i)
    .flatMap((part, i): Inline[] => [
      ...(i ? [{ kind: 'break' as const }] : []),
      ...(part ? [text(decodeEntities(part))] : []),
    ]);
}

/** Named and numeric HTML entities decoded; unknown ones left as written. */
export const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]\w*);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code =
        e[1] === 'x' || e[1] === 'X'
          ? parseInt(e.slice(2), 16)
          : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** The tags in a string (nested ones too) that upstream's renderer throws
 * on, as written. We render them anyway (parseInline never throws); the
 * audit lists them (src/core/audit.ts `tag-upstream-throws`). Two cases:
 * a tag name upstream doesn't know (a typo such as `{@ceature …}`, or a bare
 * `{@ …}`: "Unhandled tag"), and a `{@filter}` filter part without "="
 * (Renderer.getFilterSubhashes reads its missing value), unless it's a box
 * flag ("fb…") or "hash" or "preserve", which upstream reads before the
 * value. */
export function tagsUpstreamThrowsOn(str: string): string[] {
  const out: string[] = [];
  for (const seg of splitByTags(str)) {
    if (!seg.startsWith('{@') || !seg.endsWith('}')) continue;
    const body = seg.slice(2, -1);
    const space = body.search(/\s/);
    const tag = space < 0 ? body : body.slice(0, space);
    const inner = space < 0 ? '' : body.slice(space + 1);
    if (!isKnownTag(tag)) out.push(seg);
    else if (
      tag === 'filter' &&
      splitByPipe(inner)
        .slice(2)
        .some((f) => {
          const name = f.split('=')[0].trim();
          return (
            !f.includes('=') &&
            !name.startsWith('fb') &&
            name !== 'hash' &&
            name !== 'preserve'
          );
        })
    )
      out.push(seg);
    out.push(...tagsUpstreamThrowsOn(inner));
  }
  return out;
}

/** Text and whole tags, in order. A tag keeps the tags nested inside it. */
function splitByTags(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{' && s[i + 1] === '@') {
      if (depth === 0) {
        out.push(s.slice(start, i));
        start = i;
      }
      depth++;
      i++;
    } else if (s[i] === '}' && depth > 0 && --depth === 0) {
      out.push(s.slice(start, i + 1));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/** A tag body's pipe slots, ignoring pipes inside nested tags. */
function splitByPipe(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') depth = Math.max(0, depth - 1);
    else if (s[i] === '|' && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

const styled = (
  kind: StyleNode['kind'],
  raw: string,
  double?: boolean,
): StyleNode => ({
  kind,
  children: parseInline(raw),
  ...(double ? { double } : {}),
});
const em = (s: string): StyleNode => ({ kind: 'em', children: [text(s)] });

function tagNodes(tag: string, parts: string[]): Inline[] {
  const link = LINK_TAGS[tag];
  if (link) return [refNode(tag, link, parts)];

  const first = parts[0] ?? '';
  // Formatting tags show their whole text, pipes and all ({@i Rank Two |
  // 300 PEX}), as upstream's renderer does.
  const whole = parts.join('|');
  const orParse = (raw: string | undefined, fallback: string) =>
    raw ? parseInline(raw) : [text(fallback)];

  switch (tag) {
    // --- formatting ----------------------------------------------------------
    case 'b':
    case 'bold':
      return [styled('strong', whole)];
    case 'i':
    case 'italic':
      return [styled('em', whole)];
    // Upstream sets these in a comic font (ve-rd__comic), not in italics;
    // the font is the host's to pick, so the words stay plain.
    case 'comic':
    case 'comicH1':
    case 'comicH2':
    case 'comicH3':
    case 'comicH4':
    case 'comicNote':
      return parseInline(whole);
    case 'u':
    case 'underline':
      return [styled('underline', whole)];
    case 'u2':
    case 'underlineDouble':
      return [styled('underline', whole, true)];
    case 's':
    case 'strike':
      return [styled('strike', whole)];
    case 's2':
    case 'strikeDouble':
      return [styled('strike', whole, true)];
    case 'code':
      return [styled('code', whole)];
    case 'kbd':
      return [styled('kbd', whole)];
    case 'sup':
      return [styled('sup', whole)];
    case 'sub':
      return [styled('sub', whole)];
    case 'note':
      return [styled('note', whole)];
    case 'highlight':
      return [styled('mark', first)];
    case 'tip':
      return parts[1]
        ? [{ kind: 'tip', title: parts[1], children: parseInline(first) }]
        : parseInline(first);
    case 'color': {
      const hex = (parts[1] ?? '').replace(/^#/, '');
      return /^[0-9a-fA-F]{3,8}$/.test(hex)
        ? [{ kind: 'color', color: `#${hex}`, children: parseInline(first) }]
        : parseInline(first);
    }

    // --- dice & rolls --------------------------------------------------------
    case 'dice':
    case 'damage':
    case 'autodice':
      return [
        {
          kind: 'dice',
          roll: first,
          ...(tag === 'damage' && { damage: true }),
          children: parseInline(diceDisplay(first, parts[1], true)),
        },
      ];
    case 'scaledice':
    case 'scaledamage': {
      // {@scaledice base|levels|increment}: what shows, and rolls, is the increment.
      const step = parts[parts.length - 1] || first;
      return [
        {
          kind: 'dice',
          roll: step,
          ...(tag === 'scaledamage' && { damage: true }),
          children: parseInline(step),
        },
      ];
    }
    case 'hit':
    case 'd20':
    case 'initiative':
      return parseInline(diceDisplay(first, parts[1]) || d20Mod(first));
    case 'cite':
      // {@cite name|source|display}: a citation, shown by its display text.
      return parseInline(parts[2] || first);
    case 'dc':
      return [text('DC '), ...parseInline(first)];
    case 'chance':
      return orParse(diceDisplay(first, parts[1]), `${first} percent`);
    case 'recharge': {
      // The "m" flag drops the brackets, for a name that has its own.
      const label = rechargeLabel(first);
      return [text(parts[1]?.includes('m') ? label.slice(1, -1) : label)];
    }
    case 'coinflip':
      return orParse(first, 'flip a coin');
    case 'ability':
      return orParse(parts[1], abilityScore(first));
    case 'savingThrow':
    case 'skillCheck':
      return parseInline(parts[1] || checkBonus(tag, first));

    // --- statblock shorthands (2014 + 2024) ----------------------------------
    case 'atk':
    case 'atkr':
      return [em(attackTagToFull(first, tag === 'atkr'))];
    case 'h':
      return [em('Hit:'), text(' ')];
    case 'm':
      return [em('Miss:'), text(' ')];
    case 'hom':
      return [em('Hit or Miss:'), text(' ')];
    case 'hitYourSpellAttack':
      return orParse(first, 'your spell attack modifier');
    case 'dcYourSpellSave':
      return orParse(first, 'your spell save DC');
    case 'actSave':
      return [em(`${abilityName(first)} Saving Throw:`)];
    case 'actSaveFail':
      // {@actSaveFail 2}: "Second Failure:".
      return [
        em(`${first ? `${toTitleCase(ordinalWord(first))} ` : ''}Failure:`),
      ];
    case 'actSaveFailBy':
      return [em(`Failure by ${first} or More:`)];
    case 'actSaveSuccess':
      return [em('Success:')];
    case 'actSaveSuccessOrFail':
      return [em('Failure or Success:')];
    case 'actTrigger':
      return [em('Trigger:')];
    case 'actResponse':
      // {@actResponse d}: a dash, for a save that follows.
      return [em(`Response${first.includes('d') ? '\u2014' : ':'}`)];

    // --- external links ------------------------------------------------------
    case 'link': {
      const url = (parts[1] ?? '').trim();
      return /^https?:\/\//.test(url)
        ? [{ kind: 'link', href: url, children: parseInline(first) }]
        : parseInline(first);
    }
    // {@area text|id|flags}: "area 6", "Area 6" with flag u, the text alone
    // with x (Renderer.tag.TagArea).
    // A reference to the entry with that `id`, linked by book outputs.
    case 'area': {
      const flags = parts[2] ?? '';
      return [
        {
          kind: 'ref',
          tag: AREA_TAG,
          name: (parts[1] ?? '').trim(),
          parts: parts.map((p) => p.trim()),
          children: parseInline(
            flags.includes('x')
              ? first
              : `${flags.includes('u') ? 'A' : 'a'}rea ${first}`,
          ),
        },
      ];
    }
    // {@book Display|ID|…}: its display text, trimmed (UidUtil.unpackUidAdventureBook).
    case 'book':
    case 'adventure':
      return parseInline(first.trim());
    case 'homebrew':
      // The new text; "[...]" marks text the homebrew removed.
      return parseInline(first || '[...]');
    // {@unit amount|single|plural}: the unit alone, singular or plural by
    // the amount (a recipe's "{=amount1/c} large {@unit {=amount1}|egg|eggs}").
    case 'unit': {
      const [amount, single = '', plural] = parts;
      const n = Number(amount);
      return parseInline(
        isNaN(n) || !amount.trim()
          ? single
          : n > 1
            ? plural || toPlural(single)
            : single,
      );
    }

    default:
      // style, font, filter, book, … and unknown tags: the first slot.
      return parseInline(first);
  }
}

function refNode(tag: string, def: LinkTagDef, parts: string[]): RefNode {
  const slot = (i: number | undefined) =>
    i == null ? '' : (parts[i] ?? '').trim();
  const name = inlineText(parseInline(slot(0)));
  const source =
    slot(def.sourceIdx) ||
    (def.sourceFallbackIdx != null ? slot(def.sourceFallbackIdx) : '') ||
    def.defaultSource;
  const display = slot(def.displayIdx ?? def.sourceIdx + 1);
  return {
    kind: 'ref',
    tag,
    name,
    ...(source ? { source } : {}),
    parts: parts.map((p) => p.trim()),
    children: parseInline(display || slot(0)),
  };
}

/** Upstream's Renderer.attackTagToFull: "mw,rw" → "Melee or Ranged Weapon
 * Attack:", a letter shared with a later group shown only there; with
 * `isRoll` ({@atkr}), "… Attack Roll:". */
function attackTagToFull(tags: string, isRoll: boolean): string {
  const groups = tags
    .toLowerCase()
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean)
    .map((g) => [...g]);
  const seen = new Set(groups.at(-1));
  for (let i = groups.length - 2; i >= 0; i--)
    groups[i] = groups[i].filter((c) => !seen.has(c) && !!seen.add(c));
  const part = (g: string[]) => {
    const type = g.includes('m')
      ? 'Melee '
      : g.includes('r')
        ? 'Ranged '
        : g.includes('g')
          ? 'Magical '
          : g.includes('a')
            ? 'Area '
            : '';
    const method = g.includes('w')
      ? 'Weapon '
      : g.includes('s')
        ? 'Spell '
        : g.includes('p')
          ? 'Power '
          : '';
    return type + method;
  };
  // "Melee  or Ranged": upstream's double space, which HTML collapses.
  const label = `${groups.map(part).join(' or ')}Attack${isRoll ? ' Roll' : ''}:`;
  return label.replace(/ {2,}/g, ' ');
}

/** What a dice-family tag shows (upstream's Renderer.utils.getTagEntry):
 * its display text, else (with `isDice`) its roll, summon levels in words;
 * dice also show ";" as "/" and a prompt as "(𝑛)". */
function diceDisplay(
  roll: string,
  display: string | undefined,
  isDice = false,
): string {
  let out = display || undefined;
  for (const [variable, words] of [
    ['summonSpellLevel', "the spell's level"],
    ['summonClassLevel', 'your class level'],
  ])
    if ((out ?? roll).includes(variable))
      out = (out ?? roll).replaceAll(variable, words);
  if (!isDice) return out ?? '';
  if (!out && roll.includes(';')) out = roll.replace(/;/g, '/');
  if ((out ?? roll).includes('#$'))
    out = (out ?? roll).replace(/#\$prompt_number[^$]*\$#/g, '(𝑛)');
  return out || roll;
}

/** A d20 tag's modifier: "{@hit 5}" → "+5", "{@hit -1}" → "-1". */
function d20Mod(raw: string): string {
  const n = Number(raw);
  if (!Number.isNaN(n)) return `${n >= 0 ? '+' : ''}${n}`;
  return /^\s+[-+]/.test(raw) ? raw : `+${raw}`;
}

/** Upstream's Parser.numberToText in its ordinal form: "2" → "second",
 * "21" → "twenty-first". */
function ordinalWord(raw: string): string {
  const n = Math.abs(Number(raw));
  if (!Number.isInteger(n) || n >= 100) return raw;
  const ones =
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
      ' ',
    );
  const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(
    ' ',
  );
  const ordinal = (word: string, k: number) =>
    k === 1
      ? 'first'
      : k === 2
        ? 'second'
        : k === 3
          ? 'third'
          : word.endsWith('y')
            ? `${word.slice(0, -1)}ieth`
            : word.endsWith('ve')
              ? `${word.slice(0, -2)}fth`
              : `${word}th`;
  const sign = Number(raw) < 0 ? 'negative ' : '';
  if (n < 20) return sign + ordinal(ones[n], n);
  const ten = tens[Math.floor(n / 10) - 2];
  return n % 10
    ? `${sign}${ten}-${ordinal(ones[n % 10], n % 10)}`
    : sign + ordinal(ten, n);
}

const ABILITY_NAMES: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
const abilityName = (abbr: string): string =>
  ABILITY_NAMES[abbr.toLowerCase().trim()] ?? abbr;

/** "{@ability str 20}" → "20 (+5)". */
function abilityScore(raw: string): string {
  const m = /(-?\d+)\s*$/.exec(raw);
  if (!m) return raw;
  const score = parseInt(m[1], 10);
  const mod = Math.floor((score - 10) / 2);
  return `${score} (${mod >= 0 ? '+' : ''}${mod})`;
}

/** What {@savingThrow str 5} and {@skillCheck perception 5} show: "+5".
 * A bonus that isn't a number shows as written ("+0 plus PB × 2"); a
 * skill check's "#$…$#" prompt gets a "+". */
function checkBonus(tag: string, raw: string): string {
  const bonus = raw.split(' ').filter(Boolean).slice(1).join(' ');
  const n = Number(bonus);
  if (!Number.isNaN(n)) return `${n >= 0 ? '+' : '-'}${Math.abs(n)}`;
  return tag === 'skillCheck' && bonus.startsWith('#$') ? `+${bonus}` : bonus;
}

/** "{@recharge}" → "(Recharge 6)"; "{@recharge 5}" → "(Recharge 5–6)". */
function rechargeLabel(raw: string): string {
  const n = parseInt(raw, 10);
  if (Number.isNaN(n) || n >= 6) return '(Recharge 6)';
  return `(Recharge ${n}–6)`;
}
