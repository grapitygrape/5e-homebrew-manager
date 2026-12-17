/**
 * convert/modifications.ts — creatures built from other creatures.
 *
 * A port of the Python toolkit's modifications.py (and convert_book.py's
 * "modification boxes" stage). Adventures describe many NPCs and variants as
 * a change list on another creature:
 *
 *     Captain Vale uses the game statistics of a mage. He has darkvision 60
 *     ft. and 52 hit points. ...
 *
 * `draftCopy` turns one such box into a site `_copy` with `_mod` operations
 * and returns every sentence it could not turn into data (for the report and
 * the creature's description); `findNamedNpcs` turns one-sentence NPCs
 * ("Mara Holt is a human bandit.") into plain copies; `draftChangeList`
 * reads a creature written as changes to another ("Replace the Giant Rat's
 * Keen Smell trait with the Cold Blood trait", decision 69). The creatures
 * that can be copied (the site bestiaries' records) come in from the caller.
 */
import { findHeading, isHeading, norm, stripMd } from './lines.ts';
import { abilityMod, strip, title } from './py.ts';
import type { Report } from './report.ts';
import {
  SPELL_LINE,
  StatblockReader,
  crValue,
  pyRepr,
  type Monster,
} from './statblock.ts';
import { Tagger } from './tagger.ts';

type J = Record<string, unknown>;

const ABIL: Record<string, string> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};
/** Each skill's ability. */
const SKILL_ABIL: Record<string, string> = {
  acrobatics: 'dex',
  'animal handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight of hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
};
const DIE_AVG: Record<number, number> = {
  4: 2.5,
  6: 3.5,
  8: 4.5,
  10: 5.5,
  12: 6.5,
  20: 10.5,
};

/** A word character as Python's re sees one (letters and digits of any script). */
const W = '[\\p{L}\\p{N}_]';
/** Python's \b (Unicode), for patterns built with the "u" flag. */
const B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;
/** A string as a literal in a pattern (valid with the "u" flag). */
export const escapeRe = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const deepCopy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** str.split() */
const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);
const isUpper = (c: string | undefined): boolean => !!c && /\p{Lu}/u.test(c);
const isLower = (c: string | undefined): boolean => !!c && /\p{Ll}/u.test(c);
const arr = (x: unknown): J[] => (Array.isArray(x) ? (x as J[]) : []);
/** Python's round(): half to even. */
const pyRound = (x: number): number => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
};
/** json.dumps (ensure_ascii): non-ASCII characters as \uXXXX, as the Python's text replacement saw them. */
const asciiJson = (x: unknown): string =>
  JSON.stringify(x).replace(
    /[\u0080-￿]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );

/** The creatures boxes may copy: lowercase name → record, the first of a name, `_copy` records left out. */
export type BaseIndex = Map<string, Monster>;

export function loadBaseIndex(creatures: Iterable<Monster>): BaseIndex {
  const idx: BaseIndex = new Map();
  for (const m of creatures) {
    if ('_copy' in m) continue;
    const k = String(m.name).toLowerCase();
    if (!idx.has(k)) idx.set(k, m);
  }
  return idx;
}

const byLength = (idx: BaseIndex): string[] =>
  [...idx.keys()].sort((a, b) => b.length - a.length);

/**
 * The creature named after "statistics of/for a", else the first creature
 * name (or its plural) in the text. Longest name wins: "veteran" over "vet".
 */
export function findBase(text: string, idx: BaseIndex): Monster | null {
  const low = text.toLowerCase();
  const names = byLength(idx);
  const m =
    /statistics (?:of|for) (?:a |an |the )?(?:medium-sized |human |elf |elvish )?/.exec(
      low,
    );
  if (m) {
    const rest = low.slice(m.index + m[0].length);
    for (const n of names) if (rest.startsWith(n)) return idx.get(n)!;
  }
  let best: [number, string] | null = null;
  for (const n of names)
    for (const form of [
      n,
      `${n}s`,
      n.endsWith('f') ? `${n.slice(0, -1)}ves` : `${n}es`,
    ]) {
      const p = new RegExp(B + escapeRe(form) + B, 'u').exec(low);
      if (p && (!best || p.index < best[0])) best = [p.index, n];
    }
  return best ? idx.get(best[1])! : null;
}

export type ModBlock =
  | { kind: 'entry'; name: string; body: string[]; section?: string }
  | { kind: 'field'; label: string; value: string }
  | { kind: 'para'; text: string }
  | { kind: 'spells'; line: string };

const ENTRY =
  /^(?:[-*]\s+)?(?:\*\*\*|\*\*|\*)\s*([A-Z][^*]{1,70}?)\s*(?:\*\*\*|\*\*|\*)?\s*\.?\s*(?:\*\*\*|\*\*|\*)\.?\s*(.*)$/;
const FIELD =
  /^(?:-\s+)?(Senses|Damage Resistances|Damage Immunities|Damage Vulnerabilities|Condition Immunities|Languages|Skills|Saving Throws|Speed|Armor Class|Hit Points|Challenge)\s+(.*)$/;
/** "STR and CON 16 (+3)": the scores a short stat block of changes sets. */
const SCORES =
  /^((?:STR|DEX|CON|INT|WIS|CHA)(?:\s*(?:,|and|&)\s*(?:STR|DEX|CON|INT|WIS|CHA))*)\s+(\d+)\s*\(/;
const SIZE_LINE =
  /^(?:swarm of )?(?:tiny|small|medium|large|huge|gargantuan)\b/i;
/** A stat block section in a box, as a heading or a line of its own. */
const BOX_SECTION =
  /^(?:#+\s*)?\**(Actions|Bonus Actions|Reactions|Legendary Actions)\**:?$/i;
const SECTION_PROP: Record<string, string> = {
  actions: 'action',
  'bonus actions': 'bonus',
  reactions: 'reaction',
  'legendary actions': 'legendary',
};

/**
 * A box's lines as named entries ("*Breach.* ..."), stat fields ("- Senses
 * ...", "**Hit Points** 69 (8d10 + 24)"), spell list lines and paragraphs.
 * An entry after a section ("Bonus Actions") carries the section's property.
 */
export function splitBlocks(lines: string[]): ModBlock[] {
  const out: ModBlock[] = [];
  let section: string | undefined;
  for (const raw of lines) {
    const l = raw.trim();
    const sec = BOX_SECTION.exec(l);
    if (sec) {
      section = SECTION_PROP[sec[1].toLowerCase()];
      continue;
    }
    if (!l || /^["“>!]/.test(l) || /^#+\s/.test(l) || /^[—–] ?[A-Z]/.test(l))
      continue;
    // a bold label with no period is a field ("**Speed** 25 ft."); "**Bite.**" is an entry
    const label = /^\*\*[A-Z][A-Za-z ]+\*\*\s/.test(l);
    const fm =
      (l.startsWith('*') && !label) || l.startsWith('- *')
        ? null
        : FIELD.exec(stripMd(l));
    if (fm) {
      out.push({ kind: 'field', label: fm[1], value: fm[2].trim() });
      continue;
    }
    const sm = label ? SCORES.exec(stripMd(l)) : null;
    if (sm) {
      out.push({ kind: 'field', label: sm[1], value: sm[2] });
      continue;
    }
    if (/^\*[^*]+\*$/.test(l) && SIZE_LINE.test(stripMd(l))) {
      out.push({ kind: 'field', label: 'Type', value: stripMd(l).trim() });
      continue;
    }
    if (SPELL_LINE.test(l)) {
      out.push({ kind: 'spells', line: l });
      continue;
    }
    const em =
      ENTRY.exec(l) ?? /^-\s+((?:Innate )?Spellcasting)\.\s+(.*)$/.exec(l);
    if (em && !/^(personality trait|ideal|bond|flaw)$/i.test(em[1].trim())) {
      const rest = em[2].trim();
      out.push({
        kind: 'entry',
        name: em[1].trim().replace(/\.+$/, ''),
        body: rest ? [rest] : [],
        ...(section ? { section } : {}),
      });
      continue;
    }
    const last = out.at(-1);
    if (
      last?.kind === 'entry' &&
      (l.startsWith('- ') ||
        isLower(l[0]) ||
        /^On a (failed|successful)/.test(l) ||
        /saving throw|hit points|\bdamage\b|\battack\b|\btarget\b|\bmovement\b|\baction\b|\bDC \d/.test(
          l,
        ))
    ) {
      last.body.push(l.replace(/^-\s+/, ''));
      continue;
    }
    out.push({ kind: 'para', text: l.replace(/^-\s+/, '') });
  }
  return out;
}

/** The section of the base creature that has an entry of this name (or starting with it). */
export function whichProp(base: Monster, name: string): string | null {
  for (const k of ['trait', 'action', 'bonus', 'reaction', 'legendary'])
    if (
      arr(base[k]).some((e) =>
        String(e.name ?? '')
          .toLowerCase()
          .startsWith(name.toLowerCase()),
      )
    )
      return k;
  return null;
}

/** Hit points with the base's hit die and Constitution, when they give the average exactly. */
export function copyHp(base: Monster, avg: number): J {
  const f = String((base.hp as J | undefined)?.formula ?? '');
  const m = /^(\d+)d(\d+)/.exec(f);
  if (!m) return { special: String(avg) };
  const die = Number(m[2]);
  const con = abilityMod(typeof base.con === 'number' ? base.con : 10);
  const per = DIE_AVG[die] + con;
  const n = pyRound(avg / per);
  if (n > 0 && Math.trunc(n * DIE_AVG[die]) + n * con === avg)
    return {
      average: avg,
      formula:
        `${n}d${die}` +
        (con > 0 ? ` + ${n * con}` : con < 0 ? ` - ${-n * con}` : ''),
    };
  return { special: `${avg}` };
}

/** What draftCopy needs besides the box. */
export interface DraftContext {
  idx: BaseIndex;
  source: string;
  tagger: Tagger;
  reader: StatblockReader;
}

/** The proficiency bonus the Python used for a skill a box adds. */
function skillPb(mon: J, base: J): number {
  const cr = 'cr' in mon ? mon.cr : base.cr;
  const crText =
    cr && typeof cr === 'object' ? JSON.stringify(cr) : String(cr ?? 'None');
  if (crText.includes('/')) return 2;
  const y =
    base.cr && typeof base.cr === 'object'
      ? String((base.cr as J).cr)
      : String('cr' in mon ? mon.cr : (base.cr ?? '1'));
  return 2 + Math.floor(Math.max(0, Math.trunc(crValue(y)) - 1) / 4);
}

/**
 * One box (its markdown lines) as a `_copy` of its base creature. Returns the
 * creature (null when no base creature was found) and the sentences that
 * didn't become data.
 */
export function draftCopy(
  name: string,
  lines: string[],
  ctx: DraftContext,
  page?: number,
  baseIn?: Monster | null,
): [Monster | null, string[]] {
  const { idx, tagger, reader } = ctx;
  const text = lines.map(stripMd).join(' ');
  const base = baseIn ?? findBase(text, idx);
  if (!base) return [null, ['no base creature found']];
  const mon: Monster = { name, source: ctx.source };
  if (page) mon.page = page;
  const mod: J = {};
  const left: string[] = [];
  const bname = String(base.name);
  const joined = lines.join(' ');
  const nameWords = words(name);
  const named =
    nameWords.some(
      (w) =>
        [...w].length > 3 &&
        isUpper(w[0]) &&
        new RegExp(`(?<![Tt]he )(?<![Aa] )${B}${escapeRe(w)}${B}`, 'u').test(
          joined,
        ),
    ) &&
    !new RegExp(
      `${B}(an?|the|these|each) ${escapeRe(name.toLowerCase())}`,
      'iu',
    ).test(joined) &&
    !new RegExp(
      `${B}(an?|the) ${escapeRe((nameWords.at(-1) ?? '').toLowerCase())}s?${B}`,
      'iu',
    ).test(joined);
  if (named) {
    mon.isNpc = true;
    mon.isNamedCreature = true;
  }
  if (name.toLowerCase() !== bname.toLowerCase())
    mod['*'] = {
      mode: 'replaceTxt',
      replace: `the ${bname.toLowerCase()}`,
      with: named ? name : `the ${name.toLowerCase()}`,
      flags: 'i',
    };
  const push = (prop: string, op: J) => ((mod[prop] ??= []) as J[]).push(op);
  const senses = () =>
    (mod.senses ??= { mode: 'appendArr', items: [] }) as { items: string[] };
  const blocks = splitBlocks(lines);

  // sentence rules
  const replaceTargets: string[] = [];
  let placeIn: string | null = null;
  const spellsLines: string[] = [];
  for (const b of blocks) {
    if (b.kind === 'spells') {
      spellsLines.push(b.line);
      continue;
    }
    if (b.kind !== 'para') continue;
    for (const sent of b.text.split(/(?<=[.!?*])\s+(?=\*?[A-Z])/)) {
      const s = stripMd(sent).trim();
      let done = false;
      if (/statistics (?:of|for)|^Use the/i.test(s)) done = true;
      let m = /creature type (?:is|changed to|becomes) ([\p{L}\p{N}_]+)/iu.exec(
        s,
      );
      if (m) {
        mon.type = m[1].toLowerCase();
        done = true;
      }
      m = /challenge rating (?:to|of|is) (\d+(?:\/\d)?)/i.exec(s);
      if (m) {
        mon.cr = m[1];
        done = true;
      }
      m = /(\d+) hit points/.exec(s);
      if (m) {
        mon.hp = copyHp(base, Number(m[1]));
        done = true;
      }
      for (const x of s.matchAll(
        /\b(darkvision|blindsight|tremorsense|truesight) (\d+) (?:ft|feet)/gi,
      )) {
        senses().items.push(`${x[1].toLowerCase()} ${x[2]} ft.`);
        done = true;
      }
      m = /(resistance|immunity) to ([a-z ,]+?) damage/i.exec(s);
      if (m) {
        const key = m[1].toLowerCase() === 'resistance' ? 'resist' : 'immune';
        mon[key] = [
          ...arr(base[key]),
          ...StatblockReader.splitList(m[2].replaceAll(' and ', ', ')),
        ];
        done = true;
      }
      for (const x of s.matchAll(
        /\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?: score of| score)? (\d+)\b/g,
      )) {
        mon[ABIL[x[1].toLowerCase()]] = Number(x[2]);
        done = true;
      }
      m = /proficient in ([A-Za-z ,]+)/.exec(s);
      if (m) {
        const sk = StatblockReader.splitList(m[1]).filter(
          (x) => x in SKILL_ABIL,
        );
        if (sk.length) {
          const pb = skillPb(mon, base);
          const score = (ab: string) => {
            const v = ab in mon ? mon[ab] : (base[ab] ?? 10);
            return typeof v === 'number' ? v : 10;
          };
          mon.skill = {
            ...((base.skill as J | undefined) ?? {}),
            ...Object.fromEntries(
              sk.map((k) => [k, `+${pb + abilityMod(score(SKILL_ABIL[k]))}`]),
            ),
          };
          done = true;
        }
      }
      m = /speaks? ([A-Z][A-Za-z ,]+?)(?:\.|$)/.exec(s);
      if (m && !done) {
        mon.languages = m[1]
          .split(/,| and /)
          .map((x) => x.trim())
          .filter(Boolean);
        done = true;
      }
      m =
        /(?:a |an )?(swim|climb|fly|burrow)(?:ming|ing)?(?: and (swim|climb|fly|burrow)(?:ming|ing)?)? speed of (\d+) feet/i.exec(
          s,
        );
      if (m) {
        const sp: J = { ...((base.speed as J | undefined) ?? {}) };
        for (const k of [m[1], m[2]].filter(Boolean))
          sp[k.toLowerCase()] = Number(m[3]);
        mon.speed = sp;
        done = true;
      }
      if (/\breplac|in place of/i.test(s)) {
        const targets = [...sent.matchAll(/\*([^*]+)\*/g)].map((x) =>
          strip(x[1], ' .'),
        );
        for (const t of targets)
          replaceTargets.push(
            ...t
              .split(/,| and /)
              .map((y) => y.trim())
              .filter(Boolean),
          );
        if (targets.length) done = true;
        if (/actions?/.test(s) && !/traits?/.test(s)) placeIn = 'action';
      }
      const g =
        /gains the ((?:\*?[A-Z][\p{L}\p{N}_' ]+\*?(?:,| and)? ?)+) traits?/u.exec(
          sent,
        );
      const g2 =
        /the ([\p{L}\p{N}_][\p{L}\p{N}_ ]*?) attack as per the ([\p{L}\p{N}_]+)/u.exec(
          s,
        );
      if (g || g2) {
        const donorTxt = s.toLowerCase();
        const donors = [...idx]
          .filter(
            ([k, v]) =>
              new RegExp(B + escapeRe(k) + B, 'u').test(donorTxt) && v !== base,
          )
          .map(([, v]) => v);
        const want: [string, string][] = g
          ? g[1]
              .split(/,| and /)
              .map((x) => strip(x, ' *'))
              .filter(Boolean)
              .map((x) => ['trait', x])
          : [];
        if (g2) want.push(['action', title(g2[1].trim())]);
        for (const [prop, nm] of want) {
          let got: J | undefined;
          for (const d of donors) {
            got = arr(d[prop]).find(
              (e) => String(e.name ?? '').toLowerCase() === nm.toLowerCase(),
            );
            if (got) break;
          }
          if (got) push(prop, { mode: 'appendArr', items: deepCopy(got) });
          else
            left.push(
              `"${nm}" (${prop}) not found on [${donors.map((d) => pyRepr(String(d.name))).join(', ')}]`,
            );
        }
        done = true;
      }
      if (
        /following (additional )?(traits?|actions?|abilities|changes)|has the following|with the following/i.test(
          s,
        )
      ) {
        if (/actions?/i.test(s) && !/traits?/i.test(s)) placeIn = 'action';
        done = true;
      }
      if (!done) left.push(s);
    }
  }

  // fields from list lines ("- Senses truesight 120 ft.")
  for (const b of blocks) {
    if (b.kind !== 'field') continue;
    if (b.label === 'Type') {
      const t = reader.parseTypeLine(b.value, name);
      for (const k of ['size', 'type', 'alignment'])
        if (k in t && JSON.stringify(t[k]) !== JSON.stringify(base[k]))
          mon[k] = t[k];
      continue;
    }
    if (/^[A-Z]{3}\b/.test(b.label)) {
      for (const ab of b.label.match(/STR|DEX|CON|INT|WIS|CHA/g) ?? [])
        mon[ab.toLowerCase()] = Number(b.value);
      continue;
    }
    // parseHeader reads the first line as the name line
    const hdr = reader.parseHeader([name, `**${b.label}** ${b.value}`], name);
    const own = (
      { 'Armor Class': 'ac', 'Hit Points': 'hp', Challenge: 'cr' } as Record<
        string,
        string
      >
    )[b.label];
    if (own && own in hdr) mon[own] = hdr[own];
    for (const [k, v] of Object.entries(hdr)) {
      if (k === 'senses') senses().items.push(...(v as string[]));
      else if (
        [
          'resist',
          'immune',
          'vulnerable',
          'conditionImmune',
          'languages',
          'skill',
          'save',
          'speed',
        ].includes(k)
      )
        mon[k] = v;
    }
  }

  // entries
  let fresh: [string, string[], string | undefined][] = blocks.flatMap((b) =>
    b.kind === 'entry'
      ? [[b.name, b.body, b.section] as [string, string[], string | undefined]]
      : [],
  );
  const spellEntry = fresh.find((e) =>
    e[0].toLowerCase().includes('spellcasting'),
  );
  if (spellEntry || spellsLines.length) {
    const head = spellEntry ? spellEntry[1].join(' ') : '';
    const baseSc = arr(base.spellcasting);
    if (!spellEntry && baseSc.length) {
      let sc = deepCopy(baseSc[0]);
      const tmp = reader.buildSpellcasting(
        { name: String(sc.name), entries: [''], _spells: spellsLines },
        'trait',
      );
      for (const k of ['spells', 'will', 'daily']) {
        delete sc[k];
        if (k in tmp) sc[k] = tmp[k];
      }
      const star = mod['*'] as { replace: string; with: string } | undefined;
      if (star)
        sc = JSON.parse(
          asciiJson(sc).replace(
            new RegExp(B + escapeRe(star.replace) + B, 'giu'),
            () => star.with,
          ),
        ) as J;
      mon.spellcasting = [sc];
    } else
      mon.spellcasting = [
        reader.buildSpellcasting(
          {
            name: spellEntry ? spellEntry[0] : 'Spellcasting',
            entries: [head],
            _spells: spellsLines,
          },
          'trait',
        ),
      ];
    fresh = fresh.filter((e) => e !== spellEntry);
  }
  const atk = (b: string) =>
    b
      .replace(
        /^[\s*.]*((?:Melee or Ranged|Melee|Ranged) (?:Weapon|Spell) Attack)[\s*]*:[\s*]*/,
        '*$1:* ',
      )
      .replace(/[\s*]*\bHit\b[\s*]*:[\s*]*/g, ' *Hit:* ')
      .replaceAll('  ', ' ');
  for (const [nm, body0, section] of fresh) {
    let body = body0;
    const isAttack =
      /(Melee|Ranged) (Weapon|Spell) Attack/.test(body.join(' ')) ||
      /Attack:?$/.test(nm);
    let nmClean = strip(
      nm.replace(/\s*(Melee|Ranged) (Weapon|Spell) Attack:?$/, ''),
      ' .',
    );
    if (/(Melee|Ranged) (Weapon|Spell) Attack/.test(nm))
      body = [
        /((?:Melee|Ranged) (?:Weapon|Spell) Attack.*)$/.exec(nm)![1] +
          ' ' +
          body.join(' '),
      ];
    const conv = body.map((b) => tagger.convert(atk(b)));
    nmClean = Tagger.recharge(nmClean);
    const entry = { name: nmClean, entries: conv };
    const bare = nmClean.replace(/\s*\{@recharge.*/, '').toLowerCase();
    let rep = replaceTargets.find((r) => r.toLowerCase() === bare);
    if (
      rep === undefined &&
      replaceTargets.length === 1 &&
      whichProp(base, replaceTargets[0]) === (isAttack ? 'action' : 'trait')
    ) {
      // "Replace the Petrifying Gaze trait with the following: *Radiant Gaze*": one target, differently named
      // replacement. With several new entries, the one sharing a word with the target, else the first.
      const tw = new Set(words(replaceTargets[0].toLowerCase()));
      const pick =
        fresh.find((e) => words(e[0].toLowerCase()).some((w) => tw.has(w))) ??
        fresh[0];
      if (pick[0] === nm) rep = replaceTargets[0];
    }
    if (section && rep === undefined) {
      // a short stat block of changes: an entry the base has is replaced in place, a new one goes in its section
      const has = whichProp(base, bare);
      const old = has
        ? arr(base[has]).find((e) =>
            String(e.name ?? '')
              .toLowerCase()
              .startsWith(bare),
          )
        : undefined;
      if (has && old)
        push(has, {
          mode: 'replaceArr',
          replace: String(old.name),
          items: entry,
        });
      else push(section, { mode: 'appendArr', items: entry });
      continue;
    }
    const prop = rep ? whichProp(base, rep) : null;
    if (rep && prop) {
      push(prop, { mode: 'replaceArr', replace: rep, items: entry });
      replaceTargets.splice(replaceTargets.indexOf(rep), 1);
      continue;
    }
    const plain = stripMd(body.join(' '));
    if (/^as a bonus action\b/i.test(plain)) {
      push('bonus', { mode: 'appendArr', items: entry });
      continue;
    }
    if (
      /^as a reaction\b|^(when|if) .{0,80}\bcan use (its|their) reaction/i.test(
        plain,
      )
    ) {
      push('reaction', { mode: 'appendArr', items: entry });
      continue;
    }
    const target =
      placeIn ??
      (isAttack ||
      nmClean.includes('{@recharge') ||
      /^(The|A|An) [\p{L}\p{N}_ ]+ (targets|magically forces|spews|utilises|can use)/u.test(
        body.join(' '),
      )
        ? 'action'
        : 'trait');
    push(target, { mode: 'appendArr', items: entry });
  }
  // stat changes stated inside the new traits ("It has AC 18", "It has a swimming speed of 30 feet"):
  // keep the trait text, and apply the number so the creature's sheet matches
  for (const [, body] of fresh) {
    const t = stripMd(body.join(' '));
    let m = /\bhas (?:an )?AC (\d+)/.exec(t);
    if (m) mon.ac = [Number(m[1])];
    for (const x of t.matchAll(
      /(swim|climb|fly|burrow)(?:ming|ing)? speed of (\d+) feet/gi,
    )) {
      const sp: J = {
        ...((mon.speed as J | undefined) ??
          (base.speed as J | undefined) ??
          {}),
      };
      sp[x[1].toLowerCase()] = Number(x[2]);
      mon.speed = sp;
    }
    for (const x of t.matchAll(
      /\b(darkvision|blindsight|tremorsense|truesight)(?: with a radius of| to a range of| out to)? (\d+) (?:ft|feet)/gi,
    ))
      senses().items.push(`${x[1].toLowerCase()} ${x[2]} ft.`);
    m =
      /immune to (?:the )?([a-z ,]+?) conditions?(?: and ([a-z ,]+?) damage)?/.exec(
        t,
      );
    if (m) {
      mon.conditionImmune = [
        ...arr(base.conditionImmune),
        ...StatblockReader.splitList(m[1]),
      ];
      if (m[2])
        mon.immune = [...arr(base.immune), ...StatblockReader.splitList(m[2])];
    }
  }
  // replaced entries with no same-named replacement: remove them
  for (const r of replaceTargets) {
    const prop = whichProp(base, r);
    if (prop) push(prop, { mode: 'removeArr', names: r });
    else left.push(`replace target "${r}" is not on the ${bname}`);
  }
  for (const [k, v] of Object.entries(mod))
    if (Array.isArray(v) && v.length === 1) mod[k] = v[0];
  mon._copy = {
    name: bname,
    source: base.source ?? 'MM',
    ...(Object.keys(mod).length ? { _mod: mod } : {}),
  };
  return [mon, left];
}

/**
 * The stat block section a change list's noun names ("Bite and Claw
 * actions", "Skitter Bonus Action"), longest first; `nounProp` gives the
 * creature section it is.
 */
const NOUN =
  /\s*\b(legendary actions?|bonus actions?|reactions?|actions?|traits?|features?|abilities|ability)$/i;
const nounProp = (n: string | undefined | null): string | null => {
  if (!n) return null;
  const w = n.toLowerCase();
  for (const k of ['legendary', 'bonus', 'reaction', 'action'])
    if (w.startsWith(k)) return k;
  return 'trait';
};
/** A creature's name in the possessive: "the Giant Rat's". */
const POSS = `(?:the )?((?:(?! with ).)+?)['’]s`;
/** The opening of a creature written as changes to another (decision 69): "Replace the Giant Rat's Keen Smell trait with …". */
export const CHANGE_LIST =
  /^(?:replace|remove|add|give)\b[^.]*?(?:['’]s\s|\bto (?:the|an?) )/i;

/** One change of a change list: entries of the base replaced, removed or added. */
export interface ChangeOp {
  op: 'replace' | 'remove' | 'add';
  /** The base creature's entries it names (replace, remove). */
  old: string[];
  /** The new entries it names; null: "the following" (the entries after it, in order). */
  new: string[] | null;
  /** The section its noun names ("Bonus Actions": bonus), when it names one. */
  prop: string | null;
}

/** "A, B and C Bonus Actions" → the names and the section the noun names. */
function nameList(s: string): [string[], string | null] {
  let t = s.trim().replace(/^(?:the|its|their|a|an)\s+/i, '');
  const nm = NOUN.exec(t);
  const prop = nm ? nounProp(nm[1]) : null;
  if (nm) t = t.slice(0, nm.index);
  const names = t
    .split(/\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+/)
    .map((x) =>
      strip(
        x.replace(/^(?:the|its|their|a|an)\s+/i, '').replace(NOUN, ''),
        ' .:*',
      ),
    )
    .filter(Boolean);
  return [names, prop];
}

/**
 * A change list's text (plain, one paragraph or several) as changes:
 * "Replace the Giant Rat's Keen Smell trait with the Cold Blood trait, and
 * replace its Bite action with Frost Bite." The creature it names comes back
 * as `base`; the sentences that aren't changes come back in `left`.
 */
export function readChangeList(text: string): {
  base: string | null;
  ops: ChangeOp[];
  left: string[];
} {
  let base: string | null = null;
  const ops: ChangeOp[] = [];
  const left: string[] = [];
  const who = (s: string | undefined) => {
    if (s && base == null) base = s.trim();
  };
  for (const sent of text.split(/(?<=[.!?:])\s+(?=[A-Z])/)) {
    const clauses = sent
      .split(
        /\s*;\s*|,?\s+and\s+(?=(?:replace|remove|add|give)\b)|,\s+(?=(?:replace|remove|add|give)\b)/i,
      )
      .map((c) => strip(c, ' .:'))
      .filter(Boolean);
    for (const c of clauses) {
      let m = new RegExp(
        `^replace (?:its|their|${POSS}) (.+?) with (?:the following(?: (?:additional )?(.+))?|(.+))$`,
        'i',
      ).exec(c);
      if (m) {
        who(m[1]);
        const [old, p1] = nameList(m[2]);
        const [nw, p2] = m[4] ? nameList(m[4]) : [null, nounProp(m[3])];
        ops.push({ op: 'replace', old, new: nw, prop: p1 ?? p2 });
        continue;
      }
      m = new RegExp(`^remove (?:its|their|${POSS}) (.+)$`, 'i').exec(c);
      if (m) {
        who(m[1]);
        const [old, prop] = nameList(m[2]);
        ops.push({ op: 'remove', old, new: [], prop });
        continue;
      }
      m =
        /^(?:add|give it|it (?:has|gains)|they (?:have|gain)) (?:the following(?: additional)? (.+)|(.+?))$/i.exec(
          c,
        );
      if (m) {
        let rest = m[2];
        if (rest) {
          // "Add the Pack Tactics trait to the Giant Rat's traits" / "… to the Giant Rat"
          const to = /^(.+?) to (?:the )?(.+?)(?:['’]s (?:.+))?$/i.exec(rest);
          if (to) {
            who(to[2]);
            rest = to[1];
          }
        }
        if (rest && !NOUN.test(rest)) {
          left.push(c);
          continue;
        }
        const [nw, prop] = rest ? nameList(rest) : [null, nounProp(m[1])];
        ops.push({ op: 'add', old: [], new: nw, prop });
        continue;
      }
      left.push(c);
    }
  }
  return { base, ops, left };
}

/** The creature a change list's text names ("the Giant Rat's"), or null. */
export const changeListBase = (lines: string[]): string | null =>
  readChangeList(lines.map((l) => stripMd(l)).join(' ')).base;

const STAT_LABEL =
  /^#+\s*(traits|actions|bonus actions|reactions|legendary actions)\s*$/i;
const IMAGE_LINE = /^\s*(?:<span[^>]*><\/span>\s*)*!\[/;

/**
 * Where a change list's box ends: from its first line `c`, through the
 * change sentences and the entries after them ("**Cold Blood.** …"), up to
 * the next heading (a stat block section's own heading, "#### Bonus Actions",
 * stays in), image or `stop`, without the blank lines at its end.
 */
export function changeListEnd(L: string[], c: number, stop = L.length): number {
  let end = c + 1;
  for (let i = c + 1; i < stop; i++) {
    const l = L[i].trim();
    if (!l) continue;
    if (IMAGE_LINE.test(l)) break;
    if (l.startsWith('#') && !STAT_LABEL.test(l)) break;
    end = i + 1;
  }
  return end;
}

/** The base's entry an old name means: its own name, or one starting with it (or it with the name: "Pack Tactic" for "Pack Tactics"). */
function baseEntry(base: Monster, name: string): [string, string] | null {
  const want = norm(name);
  const props = ['trait', 'action', 'bonus', 'reaction', 'legendary'];
  const nameOf = (e: J) =>
    String(e.name ?? '').replace(/\s*\{@recharge[^}]*\}/, '');
  for (const exact of [true, false])
    for (const k of props)
      for (const e of arr(base[k])) {
        const n = norm(nameOf(e));
        if (
          exact
            ? n === want
            : want && n && (n.startsWith(want) || want.startsWith(n))
        )
          return [k, String(e.name)];
      }
  return null;
}

/** The section a new entry no change names goes in: what its text says it is. */
function guessProp(e: J): string {
  const ents = Array.isArray(e.entries) ? (e.entries as unknown[]) : [];
  const lead = typeof ents[0] === 'string' ? ents[0] : '';
  if (/^as a bonus action\b|^.{0,120}\bthis bonus action\b/i.test(lead))
    return 'bonus';
  if (
    /^as a reaction\b|^(?:when|if) .{0,80}\bcan use (?:its|their) reaction|\bthis reaction\b/i.test(
      lead,
    )
  )
    return 'reaction';
  if (/\{@atkr? |\{@recharge/.test(String(e.name ?? '') + lead))
    return 'action';
  return 'trait';
}

/**
 * A creature written as changes to another (decision 69): a box whose text
 * is a change list ("Replace the Giant Rat's Keen Smell trait with the Cold
 * Blood trait …") and the entries that follow it, as a `_copy` of the base
 * with those entries replaced, removed or added in the base's own sections.
 * Returns the creature and the sentences that didn't become data.
 */
export function draftChangeList(
  name: string,
  lines: string[],
  base: Monster,
  ctx: DraftContext,
  page?: number,
): [Monster, string[]] {
  const { reader } = ctx;
  const bname = String(base.name);
  // the change sentences, then the entries
  const first = lines.findIndex((l) => StatblockReader.entryStart(l) != null);
  const textLines = first < 0 ? lines : lines.slice(0, first);
  const entryLines = first < 0 ? [] : lines.slice(first);
  const changes = readChangeList(
    textLines
      .map((l) => stripMd(l))
      .filter((l) => l && !l.startsWith('!'))
      .join(' '),
  );
  const left = [...changes.left];
  const [parsed] = reader.parseBody(entryLines, name);
  const explicit = entryLines.some((l) => STAT_LABEL.test(l.trim()));
  const fresh: { prop: string | null; entry: J; used: boolean }[] = [];
  for (const k of ['trait', 'action', 'bonus', 'reaction', 'legendary'])
    for (const e of arr(parsed[k]))
      fresh.push({ prop: explicit ? k : null, entry: e, used: false });
  if (parsed.spellcasting)
    left.push('a spellcasting entry in a change list is not read');

  const mon: Monster = { name, source: ctx.source };
  if (page) mon.page = page;
  const mod: J = {};
  if (name.toLowerCase() !== bname.toLowerCase())
    mod['*'] = {
      mode: 'replaceTxt',
      replace: `the ${bname.toLowerCase()}`,
      with: `the ${name.toLowerCase()}`,
      flags: 'i',
    };
  const push = (prop: string, op: J) => ((mod[prop] ??= []) as J[]).push(op);
  const bare = (e: J) =>
    norm(String(e.name ?? '').replace(/\s*\{@recharge.*/, ''));
  const take = (n: string): J | null => {
    const want = norm(n);
    const f =
      fresh.find((x) => !x.used && bare(x.entry) === want) ??
      fresh.find((x) => {
        const h = bare(x.entry);
        return !x.used && !!want && (h.startsWith(want) || want.startsWith(h));
      });
    if (!f) return null;
    f.used = true;
    return f.entry;
  };
  const next = (): J | null => {
    const f = fresh.find((x) => !x.used);
    if (!f) return null;
    f.used = true;
    return f.entry;
  };
  const gone = (old: string): [string, string] | null => {
    const be = baseEntry(base, old);
    if (!be) left.push(`replace target "${old}" is not on the ${bname}`);
    return be;
  };

  for (const op of changes.ops) {
    if (op.op === 'remove') {
      for (const o of op.old) {
        const be = gone(o);
        if (be) push(be[0], { mode: 'removeArr', names: be[1] });
      }
      continue;
    }
    if (op.op === 'add') {
      const got: J[] = [];
      if (op.new)
        for (const n of op.new) {
          const e = take(n);
          if (e) got.push(e);
          else left.push(`no entry "${n}" follows the changes`);
        }
      else for (let e = next(); e; e = next()) got.push(e);
      for (const e of got)
        push(op.prop ?? guessProp(e), { mode: 'appendArr', items: e });
      continue;
    }
    // replace: each old entry by the new one in its place, the last by the rest; old ones left over are removed
    const olds = op.old.map((o) => gone(o));
    const got: J[] = [];
    if (op.new)
      for (const n of op.new) {
        const e = take(n);
        if (e) got.push(e);
        else left.push(`no entry "${n}" follows the changes`);
      }
    else
      for (let k = 0; k < Math.max(1, olds.length); k++) {
        const e = next();
        if (e) got.push(e);
      }
    olds.forEach((be, k) => {
      const items =
        k === olds.length - 1 ? got.slice(k) : got[k] ? [got[k]] : [];
      if (!be)
        // an old entry the base doesn't have: its replacement is added
        for (const e of items)
          push(op.prop ?? guessProp(e), { mode: 'appendArr', items: e });
      else if (!items.length) push(be[0], { mode: 'removeArr', names: be[1] });
      else
        push(be[0], {
          mode: 'replaceArr',
          replace: be[1],
          items: items.length === 1 ? items[0] : items,
        });
    });
  }
  for (const f of fresh)
    if (!f.used)
      push(f.prop ?? guessProp(f.entry), { mode: 'appendArr', items: f.entry });
  for (const [k, v] of Object.entries(mod))
    if (Array.isArray(v) && v.length === 1) mod[k] = v[0];
  mon._copy = {
    name: bname,
    source: base.source ?? 'MM',
    ...(Object.keys(mod).length ? { _mod: mod } : {}),
  };
  return [mon, left];
}

const TITLES =
  '(?:Lieutenant|Captain|Commander|Lord|Lady|Sir|Dame|Brother|Sister|Father|Mother|Master|Mistress)\\s+';
const PARTICLES = [
  'of',
  'the',
  'de',
  'di',
  'da',
  'del',
  'von',
  'van',
  'du',
  'la',
  'le',
];
/**
 * Words that open a sentence without naming anyone: "There is a rat in the
 * cellar" is not an NPC called There. (The Python toolkit made one; this is
 * where the port deliberately differs.)
 */
const NOT_NAMES = new Set([
  'there',
  'here',
  'this',
  'that',
  'it',
  'he',
  'she',
  'they',
  'what',
  'which',
  'who',
]);

/**
 * NPCs given as one sentence: "Mara Holt is a human **bandit**." → a pure
 * `_copy` of that creature, named after the NPC, with the race as a type tag.
 * Returns [line, creature] pairs. Names that already have a creature are
 * skipped; a title is dropped when two words remain.
 */
export function findNamedNpcs(
  L: string[],
  idx: BaseIndex,
  opts: {
    skipNames?: Iterable<string>;
    source: string;
    pageOf?: (i: number) => number;
  },
): [number, Monster][] {
  const names = byLength(idx);
  if (!names.length) return [];
  const pat = new RegExp(
    `^([A-Z][\\p{L}\\p{N}_'’ -]{2,40}?),? (?:is|was) an? ((?:[a-z-]+ ){0,2}?)(${names.map(escapeRe).join('|')})(?<=${W})(?! of)(?=[ .,])`,
    'iu',
  );
  const titles = new RegExp(`^${TITLES}`, 'u');
  const out: [number, Monster][] = [];
  const seen = new Set([...(opts.skipNames ?? [])].map((n) => n.toLowerCase()));
  L.forEach((l, i) => {
    const m = pat.exec(stripMd(l).trim());
    if (!m || !isUpper(m[1][0])) return;
    let name = m[1].trim();
    const short = name.replace(titles, '');
    if (short !== name && words(short).length >= 2) name = short;
    if (seen.has(name.toLowerCase()) || name.toLowerCase().startsWith('the '))
      return;
    // a proper name: "Mara Holt", "Captain Vale"; not "A stone one is a type of gargoyle"
    const ws = words(name);
    if (
      ws[0] === 'A' ||
      ws[0] === 'An' ||
      ws.some((w) => isLower(w[0]) && !PARTICLES.includes(w)) ||
      (ws.length === 1 && NOT_NAMES.has(ws[0].toLowerCase()))
    )
      return;
    seen.add(name.toLowerCase());
    const base = idx.get(m[3].toLowerCase())!;
    const mon: Monster = {
      name,
      source: opts.source,
      isNpc: true,
      isNamedCreature: true,
    };
    if (opts.pageOf) mon.page = opts.pageOf(i);
    const race = m[2].trim();
    const btype = base.type;
    if (
      race &&
      (btype === 'humanoid' ||
        (btype &&
          typeof btype === 'object' &&
          (btype as J).type === 'humanoid'))
    )
      mon.type = { type: 'humanoid', tags: [race.toLowerCase()] };
    mon._copy = {
      name: base.name,
      source: base.source ?? 'MM',
      _mod: {
        '*': {
          mode: 'replaceTxt',
          replace: `the ${String(base.name).toLowerCase()}`,
          with: name,
          flags: 'i',
        },
      },
    };
    out.push([i, mon]);
  });
  return out;
}

/** A box in the book config's `modifications.boxes`: where a creature built from another is described. */
export interface ModBox {
  /** The creature's name. */
  name: string;
  /** Pattern (a regular expression) of the box's first line. */
  start: string;
  /** Pattern of the first line after the box (default: the next heading). */
  stop?: string | null;
  /** The base creature's name, when the box doesn't say it plainly. */
  base?: string | null;
  /** Searched from `modifications.section` on. */
  inSection?: boolean;
  /** Only the sentence from the start pattern on. */
  sentence?: boolean;
}

/** A book config's `variantSets` entry: each heading under `heading` (up to `stop`) is a variant of `base`. */
export interface VariantSet {
  heading: string;
  base: string;
  stop: string;
}

/** A line of the report's "Creatures built from other creatures": the creature, its base, and the sentences not used. */
export interface ModLogEntry {
  name: string;
  base: string | null;
  left: string[];
}

export interface ModificationsInput {
  L: string[];
  /** The book's own creatures (parsed stat blocks): they can be copied too, and keep their names. */
  monsters: Monster[];
  /** The site bestiaries' creatures. */
  baseCreatures: Iterable<Monster>;
  source: string;
  pageOf: (i: number) => number;
  boxes?: ModBox[];
  /** Heading of the chapter that holds the boxes marked `inSection`. */
  section?: string | null;
  /** One-sentence NPCs (default true). */
  namedNpcs?: boolean;
  variantSets?: VariantSet[];
  tagger: Tagger;
  reader: StatblockReader;
  report: Report;
}

export interface ModificationsResult {
  monsters: Monster[];
  /** Per creature, the sentences that didn't become data (they become its description). */
  log: ModLogEntry[];
  /**
   * Where the book text puts each creature: after the line before `line` (a
   * box's end, a named NPC's sentence); with `end`, in place of the lines
   * from `line` up to `end` (a change list, its heading when the heading is
   * the creature's name: the box is its stat block).
   */
  spans: { line: number; name: string; end?: number }[];
  /** The creatures written as change lists: like a stat block's, their description is the text of the section that holds them (monsterFluff). */
  changeLists: string[];
  /** The one-sentence NPCs: the line that names each, and its creature (the gear stage reads the line). */
  named: [number, Monster][];
  /** Each box that was found: the creature's name and the box's whole lines, sentence boxes included (for the gear stage). */
  boxText: { name: string; lines: string[] }[];
  /** The lines [start, end) of each box that made a creature: a short stat block of changes there is read. */
  boxLines: [number, number][];
  /** The creatures copies are built from, by lowercase name: the site's, then the book's own. */
  bases: BaseIndex;
}

/** convert_book.py's "modification boxes" stage: boxes, named NPCs and variant sets, in that order. */
export function buildModifications(
  input: ModificationsInput,
): ModificationsResult {
  const { L, source, pageOf, report } = input;
  const idx = loadBaseIndex(input.baseCreatures);
  for (const m of input.monsters) {
    const k = String(m.name).toLowerCase();
    if (!idx.has(k)) idx.set(k, m);
  }
  const ctx: DraftContext = {
    idx,
    source,
    tagger: input.tagger,
    reader: input.reader,
  };
  let modSection: number | null = null;
  if (input.section)
    try {
      modSection = findHeading(L, input.section);
    } catch {
      report.need(
        `modifications.section ${pyRepr(input.section)} is not a heading in the markdown`,
      );
    }

  const boxText: { name: string; lines: string[] }[] = [];
  const box = (b: ModBox): [number, string[], string[]] | null => {
    const startAt = b.inSection && modSection !== null ? modSection : 0;
    const start = new RegExp(b.start);
    const s = L.findIndex((l, i) => i >= startAt && start.test(l));
    if (s < 0) return null;
    const stop = new RegExp(b.stop ?? '^#');
    // with no stop after it, the box runs to the end of the text
    const found = L.findIndex((l, i) => i > s && stop.test(l));
    const e = found < 0 ? L.length : found;
    const whole = L.slice(s, e);
    const lines = b.sentence
      ? [new RegExp(`${b.start}.*`).exec(whole[0])![0]]
      : whole;
    return [s, lines, whole];
  };

  const monsters: Monster[] = [];
  const boxLines: [number, number][] = [];
  const log: ModLogEntry[] = [];
  const spans: { line: number; name: string; end?: number }[] = [];
  const changeLists: string[] = [];
  /** The book's own creatures: a change list's base is one of these first ("Replace the Giant Rat's …" right after its own stat block). */
  const own = loadBaseIndex(input.monsters);
  /** A box that is a change list (decision 69): the creature, the box's place taken by its embed. */
  const changeList = (b: ModBox, s: number, whole: string[]): boolean => {
    const c = whole.findIndex((l) => CHANGE_LIST.test(stripMd(l)));
    if (
      c < 0 ||
      b.sentence ||
      /statistics (?:of|for)/i.test(whole.map(stripMd).join(' '))
    )
      return false;
    const at = s + c;
    const end = changeListEnd(L, at, b.stop ? s + whole.length : L.length);
    const lines = L.slice(at, end);
    const k = lines.findIndex((l) => StatblockReader.entryStart(l) != null);
    const named = changeListBase(k < 0 ? lines : lines.slice(0, k));
    const base =
      (b.base ? idx.get(b.base.toLowerCase()) : undefined) ??
      (named
        ? (own.get(named.toLowerCase()) ?? idx.get(named.toLowerCase()))
        : undefined);
    boxText.push({ name: b.name, lines: L.slice(s, end) });
    if (!base) {
      const why = named
        ? `base creature ${pyRepr(named)} not found`
        : 'no base creature found';
      log.push({ name: b.name, base: null, left: [why] });
      report.need(`modification box ${pyRepr(b.name)}: ${why}`);
      return true;
    }
    const [mon, left] = draftChangeList(b.name, lines, base, ctx, pageOf(at));
    monsters.push(mon);
    boxLines.push([s, end]);
    changeLists.push(b.name);
    // the creature's own heading right above the changes goes with them, as a stat block's name does
    let from = at;
    let h = at - 1;
    while (h >= 0 && !L[h].trim()) h--;
    if (h >= 0 && isHeading(L[h]) && norm(stripMd(L[h])) === norm(b.name))
      from = h;
    spans.push({ line: from, name: b.name, end });
    log.push({ name: b.name, base: String(base.name), left });
    return true;
  };
  for (const b of input.boxes ?? []) {
    const found = box(b);
    if (!found) {
      log.push({ name: b.name, base: null, left: ['box not found'] });
      report.need(
        `modification box ${pyRepr(b.name)}: start pattern ${pyRepr(b.start)} not found`,
      );
      continue;
    }
    const [s, lines, whole] = found;
    if (changeList(b, s, whole)) continue;
    boxText.push({ name: b.name, lines: whole });
    const [mon, left] = draftCopy(
      b.name,
      lines,
      ctx,
      pageOf(s),
      b.base ? idx.get(b.base.toLowerCase()) : null,
    );
    if (mon) {
      monsters.push(mon);
      boxLines.push([s, s + whole.length]);
      spans.push({ line: s + lines.length, name: b.name });
    }
    log.push({
      name: b.name,
      base: mon ? String((mon._copy as J).name) : null,
      left,
    });
  }

  const named: [number, Monster][] = [];
  if (input.namedNpcs !== false)
    for (const [i, mon] of findNamedNpcs(L, idx, {
      skipNames: [...input.monsters, ...monsters].map((m) => String(m.name)),
      source,
      pageOf,
    })) {
      named.push([i, mon]);
      monsters.push(mon);
      spans.push({ line: i + 1, name: String(mon.name) });
      log.push({
        name: String(mon.name),
        base: String((mon._copy as J).name),
        left: [],
      });
    }

  for (const vs of input.variantSets ?? []) {
    let a: number;
    try {
      a = findHeading(L, vs.heading);
    } catch {
      report.need(`variantSets: heading ${pyRepr(vs.heading)} not found`);
      continue;
    }
    const base = idx.get(vs.base.toLowerCase());
    if (!base) {
      report.need(`variantSets: base creature ${pyRepr(vs.base)} not found`);
      continue;
    }
    const heads: number[] = [];
    for (let i = a + 1; i < L.length; i++)
      if (L[i].startsWith('#')) heads.push(i);
    const stop = new RegExp(vs.stop);
    for (const [k, h] of heads.entries()) {
      if (stop.test(L[h])) break;
      const sub = stripMd(L[h])
        .trim()
        .replace(/\s*\(.*\)$/, '');
      const e = k + 1 < heads.length ? heads[k + 1] : L.length;
      const [mon, left] = draftCopy(
        `${vs.base} (${sub})`,
        L.slice(h + 1, e),
        ctx,
        pageOf(h),
        base,
      );
      const copy = mon!._copy as J;
      copy.source = source;
      // keep the base name in the text ("the ghoul" reads right)
      if (copy._mod && '*' in (copy._mod as J)) delete (copy._mod as J)['*'];
      monsters.push(mon!);
      log.push({ name: String(mon!.name), base: vs.base, left });
    }
  }
  report.section(
    'Creatures built from other creatures',
    log.map(
      ({ name, base, left }) =>
        `${name} <- ${base ?? 'None'}` +
        (left.length
          ? ` | not used: ${left.map((x) => [...x].slice(0, 90).join('')).join(' / ')}`
          : ''),
    ),
  );
  return {
    monsters,
    log,
    spans,
    changeLists,
    named,
    boxText,
    boxLines,
    bases: idx,
  };
}

/** The toolkit's last pass over every creature: a sense or language ending "ft" gets its period. */
export function periodAfterFt(monsters: Monster[]): void {
  for (const m of monsters)
    for (const k of ['senses', 'languages'])
      if (Array.isArray(m[k]))
        m[k] = (m[k] as unknown[]).map((x) =>
          typeof x === 'string' ? x.trim().replace(/\bft$/, 'ft.') : x,
        );
}
