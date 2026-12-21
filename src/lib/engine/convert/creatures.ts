/**
 * convert/creatures.ts — every stat block in the book, read and checked.
 *
 * The creature stage of the Python toolkit's convert_book.py (retired):
 * 1. find the stat blocks and read them (statblock.ts); the book's creature
 *    names become link targets for the rest of the text;
 * 2. a book's condition resistances (no site field) become the first trait;
 * 3. two stat blocks with one name: the body says which creature it is
 *    ("The apprentice casts …"), so the heading above with that word names it;
 * 4. what the markdown lost, read from the PDF: a 2024 block's type line and
 *    CR from the page text, ability scores (and 2024 saves) from the page's
 *    word positions;
 * 5. repairs for text a break cut apart (repair.ts).
 */
import { abilityMod, mostCommon, signed, lstrip } from './py.ts';
import { stripMd } from './lines.ts';
import {
  abilityScores,
  abilityTable2024,
  type PageHit,
  type WordsOf,
} from './geometry.ts';
import { completeFromPdf, repairMonsters } from './repair.ts';
import { ABIL6, StatblockReader, pyRepr, type Monster } from './statblock.ts';
import type { Report } from './report.ts';
import type { Tagger } from './tagger.ts';

export interface CreatureSpan {
  name: string;
  start: number;
  hdr: number;
  end: number;
  why: string;
  /**
   * Where the stat block itself starts, when the creature's heading is followed by its description
   * and lore sections before the block (a 2024 book whose block lost its own name line): the book
   * text keeps those lines and embeds the block under the heading.
   */
  lore?: number;
}

/**
 * The first line of the stat block whose AC line is `ac`: back over its type line, images, page
 * markers, an italic line and blank lines. null when that reaches the heading at line `name`, or
 * there is no prose between the two.
 */
export function loreStart(
  L: string[],
  name: number,
  ac: number,
): number | null {
  const plain = (l: string) =>
    l.replace(/<span id="[^"]*"><\/span>/g, '').trim();
  let t = ac;
  while (t - 1 > name) {
    const s = plain(L[t - 1]);
    const st = stripMd(s);
    if (
      !s ||
      s.startsWith('![') ||
      /^\*[^*]+\*$/.test(s) ||
      /^(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b/i.test(st)
    )
      t--;
    else break;
  }
  if (t - 1 <= name) return null;
  // prose between the heading and the block: a paragraph, not only headings
  const prose = L.slice(name + 1, t).some((l) => {
    const s = plain(l);
    return s.length >= 60 && !s.startsWith('#') && !s.startsWith('|');
  });
  return prose ? t : null;
}

export interface CreatureInput {
  L: string[];
  source: string;
  /** Printed page per line. */
  pages: number[];
  /** PDF page per line. */
  pdfPages: number[];
  tagger: Tagger;
  reader: StatblockReader;
  report: Report;
  /** The PDF's text, pages separated by form feeds. */
  pdfText?: string;
  /** The PDF's words by page. */
  words?: WordsOf;
  /** The whole cleaned markdown, for the hyphenation word counts. */
  corpus: string;
}

const SERIOUS =
  /no Challenge line$|no type line|no name line|missing speed|missing cr|mismatch/;

export function parseCreatures(input: CreatureInput): {
  monsters: Monster[];
  spans: CreatureSpan[];
} {
  const { L, source, tagger, reader, report } = input;
  const warn = reader.warn;
  const blocks = reader.findStatblocks(L);
  const names = blocks.map(([n]) => StatblockReader.cleanName(L[n]));
  for (const nm of names) tagger.localNames.set(nm.toLowerCase(), nm);
  const monsters: Monster[] = [];
  const spans: CreatureSpan[] = [];
  blocks.forEach(([n, a, c], bi) => {
    const nm = names[bi];
    const nxt = bi + 1 < blocks.length ? blocks[bi + 1][0] : L.length;
    const [end, why] = reader.bodyExtent(L, c + 1, nxt);
    const mon: Monster = { name: nm, source };
    Object.assign(mon, reader.parseHeader(L.slice(n, c + 1), nm));
    const [body] = reader.parseBody(L.slice(c + 1, end), nm);
    Object.assign(mon, body);
    if ('_condres' in mon) {
      // no site field for condition resistances: shown as the first trait
      const text = String(mon._condres)
        .trim()
        .replace(/^[ .]+|[ .]+$/g, '');
      delete mon._condres;
      ((mon.trait ??= []) as unknown[]).unshift({
        name: 'Condition Resistances',
        entries: [
          tagger.convert(
            `${text.slice(0, 1).toUpperCase()}${text.slice(1).toLowerCase()}.`,
          ),
        ],
      });
    }
    mon.page = input.pages[n];
    monsters.push(mon);
    const lore = loreStart(L, n, a);
    spans.push({
      name: nm,
      start: n,
      hdr: a,
      end,
      why,
      ...(lore != null && { lore }),
    });
  });

  // Two stat blocks with one name: a two-column page can put the next creature's heading between a creature's own
  // heading and its stat block. The body says which creature it is: the heading above whose last word that is names it.
  const seen = new Map<string, number[]>();
  monsters.forEach((m, k) =>
    seen.set((m.name as string).toLowerCase(), [
      ...(seen.get((m.name as string).toLowerCase()) ?? []),
      k,
    ]),
  );
  for (const ks of seen.values()) {
    if (ks.length < 2) continue;
    for (const k of ks) {
      const m = monsters[k];
      const sp = spans[k];
      const body = L.slice(sp.hdr, sp.end).join(' ');
      const subj = mostCommon(
        [
          ...body.matchAll(
            /\b[Tt]he ([a-z][a-z-]+)(?:'s)? (?:casts|makes|can|has|is|uses|takes|chooses|targets|teleports|regains)\b/g,
          ),
        ].map((x) => x[1].toLowerCase()),
      );
      if (
        !subj ||
        (m.name as string).toLowerCase().split(/\s+/).includes(subj[0])
      )
        continue;
      let cand: string | undefined;
      for (let i = sp.start - 1; i > Math.max(0, sp.start - 60); i--) {
        if (!L[i].startsWith('#')) continue;
        const h = lstrip(stripMd(L[i]), '# ').trim();
        if (h.toLowerCase().split(/\s+/).slice(-1)[0] === subj[0]) {
          cand = h;
          break;
        }
      }
      if (cand) {
        warn.push(
          `${m.name}: renamed ${pyRepr(cand)} (its stat block calls it "the ${subj[0]}"; the heading above it names another creature)`,
        );
        m.name = sp.name = cand;
        tagger.localNames.set(cand.toLowerCase(), cand);
      }
    }
  }
  const counts = new Map<string, number>();
  for (const m of monsters)
    counts.set(m.name as string, (counts.get(m.name as string) ?? 0) + 1);
  for (const [n, c] of counts)
    if (c > 1)
      report.need(
        `two stat blocks are both named ${pyRepr(n)}: rename one with a cleanup.fixes entry on its heading`,
      );

  // What the markdown lost, from the PDF.
  // A formula's first number ("5 + 10 for each spell level") still picks the block on a shared page.
  const hpOf = (m: Monster) => {
    const hp = m.hp as { average?: number; special?: string };
    return String(hp.average || (/^\d+/.exec(hp.special ?? '') ?? [''])[0]);
  };
  const hits: PageHit[] = monsters.map((m, k) => [
    k,
    m._v2024 ? input.pdfPages[spans[k].hdr] : input.pdfPages[spans[k].start],
    hpOf(m),
  ]);
  const words = input.words;
  const geo =
    words && monsters.length
      ? abilityScores(
          words,
          hits.filter((_, k) => !monsters[k]._v2024),
        )
      : new Map<number, number[]>();
  const expect = new Map<number, number[]>();
  monsters.forEach((m, k) => {
    const sc = ABIL6.map((a) => m[a] as number | undefined);
    if (m._v2024 && !sc.includes(undefined)) expect.set(k, sc as number[]);
  });
  const geo24 =
    words && monsters.length
      ? abilityTable2024(
          words,
          hits.filter((_, k) => monsters[k]._v2024),
          expect,
        )
      : new Map<number, [number[], number[]]>();

  if (input.pdfText != null) {
    const pagesTxt = input.pdfText.split('\f');
    monsters.forEach((m, k) => {
      // a 2024 stat block's type line above "AC n" and its "CR n (XP n; PB +n)" below, read from the page text
      if ('type' in m && 'cr' in m) return;
      const pno = hits[k][1];
      for (const p of [pno, pno + 1, pno - 1]) {
        const tl =
          p >= 1 && p <= pagesTxt.length ? pagesTxt[p - 1].split('\n') : [];
        let ac0 = ((m.ac as unknown[]) ?? [''])[0] as unknown;
        if (ac0 && typeof ac0 === 'object')
          ac0 = (ac0 as { ac?: number }).ac ?? '';
        const acRx = new RegExp(
          `(?:^|\\s{2})(?:AC|Armou?r Class) ${escapeRx(String(ac0))}\\b`,
        );
        const at = tl.findIndex((l) => acRx.test(l));
        if (at < 0) continue;
        if (!('type' in m)) {
          let ty: string | undefined;
          for (let i = at - 1; i > Math.max(-1, at - 5); i--) {
            if (
              /^(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b/i.test(
                tl[i].trim(),
              )
            ) {
              ty = tl[i].trim().replace(/\s{2,}.*/, '');
              break;
            }
          }
          if (ty) {
            Object.assign(m, reader.parseTypeLine(ty, m.name as string));
            replaceWarnings(
              warn,
              (w) => w !== `${m.name}: no type line`,
              `${m.name}: type line ${pyRepr(ty)} taken from the PDF text`,
            );
          }
        }
        if (!('cr' in m)) {
          const rx =
            /\b(?:CR|Challenge)\s+([\d/½¼⅛]+)\s*\((?:XP )?([\d,]+)(?: XP)?(?:,? or ([\d,]+) in lair)?/;
          const line = tl.slice(at, at + 60).find((l) => rx.test(l));
          const cm = line ? rx.exec(line) : null;
          if (cm) {
            const crv = cm[1]
              .replace('½', '1/2')
              .replace('¼', '1/4')
              .replace('⅛', '1/8');
            m.cr = cm[3]
              ? { cr: crv, xpLair: Number(cm[3].replace(/,/g, '')) }
              : crv;
            replaceWarnings(
              warn,
              (w) =>
                !w.startsWith(`${m.name}: missing cr`) &&
                !w.startsWith(`${m.name}: CR unparsed`),
              `${m.name}: CR ${crv} taken from the PDF text`,
            );
          }
        }
        break;
      }
    });
  }

  const abLog: string[] = [];
  monsters.forEach((m, k) => {
    let g: number[] | undefined;
    if (m._v2024) {
      delete m._v2024;
      // a 2024 stat block: the page also gives the saves
      const got = geo24.get(k);
      if (got && ABIL6.some((a) => m[a] == null)) {
        const [sc, saves] = got;
        ABIL6.forEach((a, i) => (m[a] = sc[i]));
        const sv: Record<string, string> = {};
        ABIL6.forEach((a, i) => {
          if (saves[i] !== abilityMod(sc[i])) sv[a] = signed(saves[i]);
        });
        if (Object.keys(sv).length) m.save = sv;
        abLog.push(
          `${m.name}: taken from the page [${sc.join(', ')}], saves ${
            Object.entries(sv)
              .map(([a, v]) => `${a} ${v}`)
              .join(', ') || 'none'
          }`,
        );
        return;
      }
      g = got?.[0];
    } else g = geo.get(k);
    const md = ABIL6.map((a) => m[a] as number | undefined);
    if (g == null) {
      abLog.push(`${m.name}: not found on the page`);
      if (md.includes(undefined)) {
        const text = 'no ability scores in the markdown or on the PDF page';
        report.needFor(`${m.name}: ${text}`, [
          { prop: 'monster', name: String(m.name), text, tone: 'issue' },
        ]);
      }
    } else if (md.includes(undefined)) {
      ABIL6.forEach((a, i) => (m[a] = g![i]));
      abLog.push(`${m.name}: taken from the page [${g.join(', ')}]`);
    } else if (md.some((v, i) => v !== g![i])) {
      abLog.push(
        `${m.name}: MISMATCH markdown [${md.join(', ')}] vs page [${g.join(', ')}]`,
      );
      const text = `ability scores differ: markdown [${md.join(', ')}], PDF page [${g.join(', ')}]`;
      report.needFor(
        `${m.name}: ability scores differ between the markdown and the PDF page`,
        [{ prop: 'monster', name: String(m.name), text, tone: 'issue' }],
      );
    }
  });
  report.section('Ability scores read from the page', abLog);
  report.section('Stat block parser warnings', [...warn]);
  const serious = warn.filter((w) => SERIOUS.test(w));
  // Each warning names its creature ("Mire Hulk: no type line"), so each goes on its record.
  if (serious.length)
    report.needFor(
      `${serious.length} stat block warning(s) (no type line, no Challenge line, ...): see "Stat block parser warnings"; most are markdown damage a cleanup.fixes entry repairs`,
      serious.flatMap((w) => {
        const at = w.indexOf(': ');
        return at > 0
          ? [
              {
                prop: 'monster' as const,
                name: w.slice(0, at),
                text: w.slice(at + 2),
                tone: 'issue' as const,
              },
            ]
          : [];
      }),
    );
  const repairs: string[] = repairMonsters(monsters, input.corpus).map(
    ([who, what]) => `${who}: ${what}`,
  );
  if (input.pdfText != null) {
    const pdfPages = new Map(
      monsters.map((m, k) => [
        m.name as string,
        input.pdfPages[spans[k].start],
      ]),
    );
    repairs.push(...completeFromPdf(monsters, input.pdfText, tagger, pdfPages));
  }
  report.section('Stat block repairs', repairs);
  return { monsters, spans };
}

function replaceWarnings(
  warn: string[],
  keep: (w: string) => boolean,
  add: string,
): void {
  const kept = warn.filter(keep);
  warn.length = 0;
  warn.push(...kept, add);
}

const escapeRx = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
