// Generated copy of 5etools-rebuild src/core/tags.ts. Edit it there and re-sync (SYNCED.json says how).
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
  inlineText,
  text,
  type Inline,
  type RefNode,
  type StyleNode,
} from './doc.ts';
import { LINK_TAGS, type LinkTagDef } from './tag-registry.ts';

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
    } else out.push(text(seg));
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
  const orParse = (raw: string | undefined, fallback: string) =>
    raw ? parseInline(raw) : [text(fallback)];

  switch (tag) {
    // --- formatting ----------------------------------------------------------
    case 'b':
    case 'bold':
      return [styled('strong', first)];
    case 'i':
    case 'italic':
    case 'comic':
    case 'comicH1':
    case 'comicH2':
    case 'comicH3':
    case 'comicH4':
    case 'comicNote':
      return [styled('em', first)];
    case 'u':
    case 'underline':
      return [styled('underline', first)];
    case 'u2':
    case 'underlineDouble':
      return [styled('underline', first, true)];
    case 's':
    case 'strike':
      return [styled('strike', first)];
    case 's2':
    case 'strikeDouble':
      return [styled('strike', first, true)];
    case 'code':
      return [styled('code', first)];
    case 'kbd':
      return [styled('kbd', first)];
    case 'sup':
      return [styled('sup', first)];
    case 'sub':
      return [styled('sub', first)];
    case 'note':
      return [styled('note', first)];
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
        { kind: 'dice', roll: first, children: parseInline(parts[1] || first) },
      ];
    case 'scaledice':
    case 'scaledamage': {
      // {@scaledice base|levels|increment}: what shows, and rolls, is the increment.
      const step = parts[parts.length - 1] || first;
      return [{ kind: 'dice', roll: step, children: parseInline(step) }];
    }
    case 'hit':
    case 'd20':
      return [text(signedNumber(first))];
    case 'initiative':
      return orParse(parts[1], signedNumber(first));
    case 'dc':
      return [text('DC '), ...parseInline(first)];
    case 'chance':
      return orParse(parts[1], `${first} percent`);
    case 'recharge':
      return [text(rechargeLabel(first))];
    case 'coinflip':
      return orParse(first, 'flip a coin');
    case 'ability':
      return orParse(parts[1], abilityScore(first));
    case 'savingThrow':
    case 'skillCheck':
      return orParse(parts[1], signedTail(first));

    // --- statblock shorthands (2014 + 2024) ----------------------------------
    case 'atk':
      return [em(attackLabel(first))];
    case 'atkr':
      return [em(attackRollLabel(first))];
    case 'h':
      return [em('Hit:'), text(' ')];
    case 'm':
    case 'hom':
      return [em('Miss:'), text(' ')];
    case 'hitYourSpellAttack':
      return orParse(first, 'your spell attack modifier');
    case 'dcYourSpellSave':
      return orParse(first, 'your spell save DC');
    case 'actSave':
      return [em(`${abilityName(first)} Saving Throw:`)];
    case 'actSaveFail':
      return [em(`Failure${first ? ` (${first})` : ''}:`)];
    case 'actSaveFailBy':
      return [em(`Failure by ${first} or More:`)];
    case 'actSaveSuccess':
      return [em('Success:')];
    case 'actSaveSuccessOrFail':
      return [em('Failure or Success:')];
    case 'actTrigger':
      return [em('Trigger:')];
    case 'actResponse':
      return [em(`Response${first ? ` (${first})` : ''}:`)];

    // --- external links ------------------------------------------------------
    case 'link': {
      const url = (parts[1] ?? '').trim();
      return /^https?:\/\//.test(url)
        ? [{ kind: 'link', href: url, children: parseInline(first) }]
        : parseInline(first);
    }
    case 'unit':
      return parts[1]
        ? [...parseInline(first), text(` ${parts[1]}`)]
        : parseInline(first);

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

function attackLabel(kind: string): string {
  switch (kind) {
    case 'mw':
      return 'Melee Weapon Attack:';
    case 'rw':
      return 'Ranged Weapon Attack:';
    case 'ms':
      return 'Melee Spell Attack:';
    case 'rs':
      return 'Ranged Spell Attack:';
    case 'mw,rw':
    case 'm,r':
      return 'Melee or Ranged Weapon Attack:';
    case 'ms,rs':
      return 'Melee or Ranged Spell Attack:';
    default:
      return 'Attack:';
  }
}

/** 2024-style attack rolls: {@atkr m}, {@atkr r}, {@atkr m,r}. */
function attackRollLabel(kind: string): string {
  switch (kind) {
    case 'm':
      return 'Melee Attack Roll:';
    case 'r':
      return 'Ranged Attack Roll:';
    case 'm,r':
      return 'Melee or Ranged Attack Roll:';
    default:
      return 'Attack Roll:';
  }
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

/** "{@savingThrow str 5}" → "+5" (renders the trailing bonus, signed). */
function signedTail(raw: string): string {
  const m = /(-?\d+)\s*$/.exec(raw);
  return m ? signedNumber(m[1]) : raw;
}

function signedNumber(raw: string): string {
  const n = parseInt(raw, 10);
  if (Number.isNaN(n)) return raw;
  return n >= 0 ? `+${n}` : `${n}`;
}

/** "{@recharge}" → "(Recharge 6)"; "{@recharge 5}" → "(Recharge 5–6)". */
function rechargeLabel(raw: string): string {
  const n = parseInt(raw, 10);
  if (Number.isNaN(n) || n >= 6) return '(Recharge 6)';
  return `(Recharge ${n}–6)`;
}
