/**
 * convert/config-check.ts — is a book config usable, before converting?
 *
 * A book config (the toolkit's `book.json`, drafted by `draftBookConfig`)
 * says everything book-specific about a conversion. A creator edits it by
 * hand or in Build New Source's form, so before the converter runs, this
 * check says what is wrong with it in plain words: a setting that is
 * missing, misspelt (with the setting it probably meant) or has a value the
 * converter can't use. It also returns the config with every default filled
 * in, so the caller reads one complete config.
 *
 * The port of the Python toolkit's `bookconfig.py`: its settings table
 * (`FIELDS`, here `BOOK_CONFIG_FIELDS`, which is also where draft-config.ts's
 * `BOOK_CONFIG_DEFAULTS` comes from) and the checks its `Book` class makes.
 * Where the toolkit stops at the first problem, this lists them all; it also
 * checks the shape of each value against its default and a few values the
 * toolkit only describes (edition, dates, colours, level ranges, the lists
 * of fixes, boxes and variant groups). Paths aren't checked: whether a file
 * exists is the caller's business.
 */

/** A field that has no default: the config must give it. */
export const REQUIRED: unique symbol = Symbol('required');

/** One setting: its dotted key, its default (or REQUIRED) and what it is for. */
export type ConfigField = [key: string, def: unknown, help: string];

/**
 * Every setting a book config may have (bookconfig.py FIELDS), in the
 * toolkit's order, and the converter's own: `sections.chapterLevel` and
 * `sections.indexDepth` (a book without bookmarks, decision 54).
 */
// prettier-ignore
export const BOOK_CONFIG_FIELDS: readonly ConfigField[] = [
  ['book.title', REQUIRED, 'The book\'s title, as printed ("The Sunken Abbey").'],
  ['book.source', REQUIRED, 'Site source id: letters and digits only, unique on the site ("SunkenAbbeyXYZ").'],
  ['book.abbreviation', REQUIRED, 'Short source label shown in lists ("SAb").'],
  ['book.full', null, 'Full source name shown on the site; default: the title.'],
  ['book.authors', [], 'Publisher or authors.'],
  ['book.url', null, 'Publisher URL.'],
  ['book.color', null, 'Source colour on the site, hex without "#".'],
  ['book.type', 'book', '"adventure" (adventure + adventureData) or "book" (book + bookData).'],
  ['book.published', null, 'Publication date, YYYY-MM-DD (default: the date of the conversion).'],
  ['book.storyline', null, 'Adventure storyline (adventures only; default: the first author).'],
  ['book.level', null, 'Adventure level range {"start": 1, "end": 13} (adventures only).'],
  ['book.edition', 'classic', '"classic" (2014 rules) or "one" (2024 rules).'],
  ['book.version', '1.0.0', 'Brew version.'],
  ['book.convertedBy', [], 'Converter credit; empty names no one.'],
  ['inputs.pdf', REQUIRED, 'The book PDF.'],
  ['inputs.markdown', REQUIRED, 'The markdown export (the raw one, before any hand edits).'],
  ['inputs.meta', null, "marker's <Book>_meta.json; gives page numbers when the markdown has no page markers."],
  ['inputs.outline', 'outline.json', 'PDF bookmarks.'],
  ['inputs.pdfText', null, 'The PDF\'s reading-order text; default: <pdf>.pdf.txt next to the PDF.'],
  ['inputs.data', '../5e/data', 'The site data folder (SRD creatures, items, spells).'],
  ['output.dir', '.', 'Where the brew, the report and the Foundry files go.'],
  ['output.file', null, 'Brew file name; default: "<first author>; <title>.json".'],
  ['output.cleanMarkdown', null, 'Also write the cleaned markdown here (handy for searching what the parser saw).'],
  ['output.cache', '.cache', 'Cache for the slow PDF passes (page-geometry tables); delete it to recompute.'],
  ['pageOffset', 0, 'printed page = PDF page + pageOffset (a book whose page 1 is PDF page 3 has -2).'],
  ['cleanup.glyphBullets', [], 'Letters a dingbat font exported as bullets ("<sup>h</sup>") -> list items.'],
  ['tagger.superscripts', {}, "Book codes printed after a name (\"**name**XX\") -> source id; the book's own code maps to book.source."],
  ['tagger.irregularPlurals', {}, 'Irregular plurals of the book\'s creature names: {"plural": "singular"}.'],
  ['cleanup.fixes', [], 'Book-specific text fixes: [find, replace, expected count, reason]. A count mismatch stops the build.'],
  ['bases', ['bestiary/bestiary-mm.json'], 'Site bestiaries that "uses the game statistics of a ..." boxes may copy (relative to inputs.data).'],
  ['sections.spells', null, 'The spell chapter: {"start": heading, "end": next heading, or null to the end of the book}.'],
  ['sections.items', null, 'Not used any more: magic items are found by their type lines, anywhere in the book. Older configs may still name it.'],
  ['sections.backgrounds', null, 'The backgrounds chapter: {"start": heading, "end": next heading, or null}.'],
  ['sections.bookEnd', null, 'First heading after the book text (often "Open Game License"); default: end of file.'],
  ['sections.tableOfContents', null, 'The table of contents heading; front matter stops there.'],
  ['sections.frontMatter', true, 'Keep the text before chapter 1 as a "Front Matter" chapter.'],
  ['sections.chapterLevel', null, 'Without PDF bookmarks: the heading level (count of #) that starts a chapter; default: the headings that read as chapters ("Chapter 1", "Part II", "Appendix A") when there are two, else the highest level that appears more than once.'],
  ['sections.indexDepth', 2, 'How many levels deep the table of contents goes, with or without bookmarks: 1 chapters only, 2 also their sections, 3 also the subsections in those.'],
  ['modifications.section', null, 'Heading of a chapter that holds many boxes (boxes marked "inSection" are searched from there).'],
  ['modifications.boxes', [], 'Creatures built from another creature\'s statistics: {"name", "start": regex, "stop": regex, "base": creature (optional, else read from the text), "inSection": bool, "sentence": bool (only the sentence from the match on)}.'],
  ['modifications.namedNpcs', true, 'One-sentence NPCs ("Mara Holt is a human bandit.") become copies of the base creature.'],
  ['variantSets', [], 'Variant groups: {"heading": "Variant: Ghoul Mutations", "base": "Ghoul", "stop": regex}; each sub-heading becomes "<base> (<variant>)".'],
  ['gear', true, 'Read what creatures wear, wield or carry into the site "gear".'],
  ['rollTables.enabled', true, 'Read every roll table from the page geometry and put it in its section.'],
  ['rollTables.ocr', true, 'OCR roll-table text that is part of the page art (needs tesseract).'],
  ['checks.validate', true, 'Schema-validate the brew.'],
  ['checks.site', null, 'The site checkout ("../5e"): runs its tag tests on the brew.'],
  ['foundry.enabled', false, 'Write the Foundry files.'],
  ['foundry.label', null, 'Compendium label prefix in Foundry; default: the title.'],
  ['foundry.slug', null, 'File name stem for the Foundry files; default: from the source id.'],
  ['foundry.moduleDir', null, 'Foundry module folder to copy the files into.'],
  ['foundry.creaturePacks', ['dnd5e.monsters'], "Packs that creature links fall back to after the book's own."],
  ['foundry.spellPacks', ['dnd5e.spells'], "Packs that spell links fall back to after the book's own."],
  ['foundry.itemPacks', ['dnd5e.items'], "Packs that item links and gear fall back to after the book's own."],
  ['foundry.artMap', null, 'Art map JSON for the creatures, served from the module folder.'],
  ['foundry.reference', null, 'Another conversion to compare with: {"actors", "items", "spells", "tables", "journal", "subs"}.'],
];

const FIELD_BY_KEY = new Map(BOOK_CONFIG_FIELDS.map((f) => [f[0], f]));

/** A copy of a default, so a caller that changes the config doesn't change the table. */
const copy = <T>(v: T): T =>
  v === null || typeof v !== 'object'
    ? v
    : (JSON.parse(JSON.stringify(v)) as T);

/** A setting's default (a fresh copy); undefined for a required setting or an unknown key. */
export function configDefault(key: string): unknown {
  const f = FIELD_BY_KEY.get(key);
  return !f || f[1] === REQUIRED ? undefined : copy(f[1]);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function getKey(d: unknown, key: string): [unknown, boolean] {
  let cur = d;
  for (const k of key.split('.')) {
    if (!isObj(cur) || !(k in cur)) return [undefined, false];
    cur = cur[k];
  }
  return [cur, true];
}

function setKey(d: Obj, key: string, v: unknown): void {
  const ks = key.split('.');
  let cur = d;
  for (const k of ks.slice(0, -1)) {
    if (!isObj(cur[k])) cur[k] = {};
    cur = cur[k] as Obj;
  }
  cur[ks[ks.length - 1]] = v;
}

/** Edit distance (insertions, deletions, substitutions), for "did you mean". */
function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = cur;
  }
  return prev[b.length];
}

/**
 * The known setting an unknown key most likely meant: the nearest by spelling
 * ("book.sorce" → "book.source"), or one with the same last part in another
 * group ("spells" → "sections.spells"). Null when nothing is close.
 */
export function nearestConfigKey(key: string): string | null {
  const low = key.toLowerCase();
  const leaf = low.split('.').pop()!;
  let best: string | null = null;
  let bestScore = Infinity;
  for (const [k] of BOOK_CONFIG_FIELDS) {
    const kl = k.toLowerCase();
    const score = Math.min(
      distance(low, kl),
      distance(leaf, kl.split('.').pop()!) + 1,
    );
    if (score < bestScore) {
      bestScore = score;
      best = k;
    }
  }
  return bestScore <= Math.max(2, Math.floor(leaf.length / 3)) ? best : null;
}

/** A problem with one setting: `field` is its dotted key ("book.source"). */
export interface ConfigProblem {
  field: string;
  text: string;
}

export interface ConfigCheck {
  /** The config with every default filled in (and the derived ones: book.full, output.file, …). */
  config: Obj;
  /** What stops the conversion. */
  errors: ConfigProblem[];
  /** What is probably wrong but doesn't stop it. */
  warnings: ConfigProblem[];
}

const typeName = (v: unknown): string =>
  v === null
    ? 'null'
    : Array.isArray(v)
      ? 'a list'
      : isObj(v)
        ? 'an object'
        : `a ${typeof v}`;

/** A heading section: {"start": heading, "end": heading or null}. */
const isSection = (v: unknown): boolean =>
  isObj(v) &&
  typeof v.start === 'string' &&
  (v.end === undefined || v.end === null || typeof v.end === 'string');

/** A path without its last extension (Python's os.path.splitext: a leading dot isn't one). */
function withoutExt(p: string): string {
  const name = p.slice(Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')) + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 && /[^.]/.test(name.slice(0, dot))
    ? p.slice(0, p.length - name.length + dot)
    : p;
}

/** "SunkenAbbeyXYZ" → "sunken-abbey-xyz" (an acronym stays one word), as bookconfig.py names the Foundry files. */
export const foundrySlug = (source: string): string =>
  source
    .replace(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g, '-')
    .toLowerCase();

/**
 * Check a book config as read from its JSON (comments already stripped):
 * unknown settings (with the nearest known one), required ones, and values
 * the converter can't use. Keys starting with "_" or "//" are notes and are
 * skipped, as in the toolkit. Returns the config with its defaults applied
 * (a copy: `raw` isn't changed), its errors and its warnings.
 */
export function checkBookConfig(raw: unknown): ConfigCheck {
  const errors: ConfigProblem[] = [];
  const warnings: ConfigProblem[] = [];
  const err = (field: string, text: string) => errors.push({ field, text });
  const warn = (field: string, text: string) => warnings.push({ field, text });
  if (!isObj(raw)) {
    err('', `the config must be a JSON object, not ${typeName(raw)}`);
    return { config: {}, errors, warnings };
  }
  const config = copy(raw);

  // unknown settings (a group is walked when a known setting lives under it)
  const known = [...FIELD_BY_KEY.keys()];
  const walk = (d: Obj, pre: string) => {
    for (const [k, v] of Object.entries(d)) {
      if (k.startsWith('_') || k.startsWith('//')) continue;
      const key = pre + k;
      if (FIELD_BY_KEY.has(key)) continue;
      if (known.some((f) => f.startsWith(key + '.'))) {
        if (isObj(v)) walk(v, key + '.');
        else
          err(
            key,
            `must be a group of settings (an object), not ${typeName(v)}`,
          );
      } else {
        const near = nearestConfigKey(key);
        err(key, `unknown setting${near ? `; did you mean "${near}"?` : ''}`);
      }
    }
  };
  walk(config, '');

  // required settings, then each value's shape against its default
  for (const [key, def] of BOOK_CONFIG_FIELDS) {
    const [v, has] = getKey(config, key);
    if (def === REQUIRED) {
      if (!has) err(key, 'required setting is missing');
      else if (key.startsWith('book.') && (typeof v !== 'string' || !v.trim()))
        err(key, 'must be some text');
      else if (v !== null && typeof v !== 'string')
        err(key, `must be a path (text) or null, not ${typeName(v)}`);
      continue;
    }
    if (!has || v === null || def === null) continue;
    const want = typeName(def);
    if (key === 'pageOffset') {
      if (!Number.isInteger(v))
        err(key, `must be a whole number, not ${JSON.stringify(v)}`);
    } else if (typeName(v) !== want)
      err(key, `must be ${want}, not ${typeName(v)}`);
  }

  // values
  const val = (k: string) => getKey(config, k)[0];
  const source = val('book.source');
  if (typeof source === 'string' && source && !/^[A-Za-z0-9]+$/.test(source))
    err('book.source', `must be letters and digits only: "${source}"`);
  const type = val('book.type');
  if (type !== undefined && type !== 'adventure' && type !== 'book')
    err(
      'book.type',
      `must be "adventure" or "book", not ${JSON.stringify(type)}`,
    );
  const edition = val('book.edition');
  if (edition !== undefined && edition !== 'classic' && edition !== 'one')
    err(
      'book.edition',
      `must be "classic" (2014 rules) or "one" (2024 rules), not ${JSON.stringify(edition)}`,
    );
  const published = val('book.published');
  if (
    published != null &&
    (typeof published !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(published))
  )
    err(
      'book.published',
      `must be a date as YYYY-MM-DD, not ${JSON.stringify(published)}`,
    );
  const color = val('book.color');
  if (
    color != null &&
    (typeof color !== 'string' || !/^[0-9A-Fa-f]{6}$/.test(color))
  )
    warn(
      'book.color',
      `should be six hex digits without "#", not ${JSON.stringify(color)}`,
    );
  const level = val('book.level');
  if (level != null) {
    if (
      !isObj(level) ||
      !Number.isInteger(level.start) ||
      !Number.isInteger(level.end)
    )
      err('book.level', 'must be {"start": level, "end": level}');
    else if ((level.start as number) > (level.end as number))
      err(
        'book.level',
        `starts after it ends (${String(level.start)} to ${String(level.end)})`,
      );
  }
  if (type !== 'adventure') {
    if (level != null)
      warn('book.level', 'is for adventures only; a book ignores it');
    if (val('book.storyline') != null)
      warn('book.storyline', 'is for adventures only; a book ignores it');
  }
  const authors = val('book.authors');
  if (Array.isArray(authors) && authors.some((a) => typeof a !== 'string'))
    err('book.authors', 'must be a list of names');
  for (const s of ['spells', 'items', 'backgrounds']) {
    const v = val(`sections.${s}`);
    if (v != null && !isSection(v))
      err(
        `sections.${s}`,
        'must be {"start": heading, "end": heading or null}',
      );
  }
  for (const s of ['bookEnd', 'tableOfContents', 'section']) {
    const key = s === 'section' ? 'modifications.section' : `sections.${s}`;
    const v = val(key);
    if (v != null && typeof v !== 'string')
      err(key, 'must be a heading (text)');
  }
  const chapterLevel = val('sections.chapterLevel');
  if (
    chapterLevel != null &&
    !(
      Number.isInteger(chapterLevel) &&
      (chapterLevel as number) >= 1 &&
      (chapterLevel as number) <= 6
    )
  )
    err(
      'sections.chapterLevel',
      `must be a heading level from 1 to 6 (or null to pick one), not ${JSON.stringify(chapterLevel)}`,
    );
  const indexDepth = val('sections.indexDepth');
  if (
    indexDepth != null &&
    !(
      Number.isInteger(indexDepth) &&
      (indexDepth as number) >= 1 &&
      (indexDepth as number) <= 3
    )
  )
    err(
      'sections.indexDepth',
      `must be 1, 2 or 3, not ${JSON.stringify(indexDepth)}`,
    );
  const fixes = val('cleanup.fixes');
  if (Array.isArray(fixes))
    fixes.forEach((f, i) => {
      if (
        !Array.isArray(f) ||
        f.length !== 4 ||
        typeof f[0] !== 'string' ||
        typeof f[1] !== 'string' ||
        !(f[2] === null || Number.isInteger(f[2])) ||
        typeof f[3] !== 'string'
      )
        err(
          `cleanup.fixes.${i}`,
          'must be [find, replace, expected count or null, reason]',
        );
      else if (!f[0]) err(`cleanup.fixes.${i}`, 'finds nothing (empty text)');
    });
  const boxes = val('modifications.boxes');
  if (Array.isArray(boxes))
    boxes.forEach((b, i) => {
      if (
        !isObj(b) ||
        typeof b.name !== 'string' ||
        typeof b.start !== 'string'
      )
        err(
          `modifications.boxes.${i}`,
          'must have a "name" and a "start" (text)',
        );
      else
        for (const k of ['start', 'stop'] as const)
          if (typeof b[k] === 'string')
            try {
              new RegExp(b[k] as string);
            } catch {
              err(
                `modifications.boxes.${i}.${k}`,
                `isn't a valid pattern: ${String(b[k])}`,
              );
            }
    });
  const sets = val('variantSets');
  if (Array.isArray(sets))
    sets.forEach((s, i) => {
      if (
        !isObj(s) ||
        typeof s.heading !== 'string' ||
        typeof s.base !== 'string'
      )
        err(`variantSets.${i}`, 'must have a "heading" and a "base" (text)');
    });
  for (const key of [
    'bases',
    'cleanup.glyphBullets',
    'foundry.creaturePacks',
    'foundry.spellPacks',
    'foundry.itemPacks',
  ]) {
    const v = val(key);
    if (Array.isArray(v) && v.some((x) => typeof x !== 'string'))
      err(key, 'must be a list of text');
  }

  // defaults, then the derived ones (bookconfig.py Book.__init__)
  for (const [key, def] of BOOK_CONFIG_FIELDS)
    if (def !== REQUIRED && def !== null && !getKey(config, key)[1])
      setKey(config, key, copy(def));
  const title = val('book.title');
  if (typeof title === 'string') {
    if (!val('book.full')) setKey(config, 'book.full', title);
    if (!val('output.file')) {
      const who = (
        Array.isArray(authors) && authors.length ? authors[0] : 'Unknown'
      ) as string;
      setKey(config, 'output.file', `${who}; ${title}.json`);
    }
    if (!val('foundry.label')) setKey(config, 'foundry.label', title);
  }
  const pdf = val('inputs.pdf');
  if (typeof pdf === 'string' && pdf && !val('inputs.pdfText'))
    setKey(config, 'inputs.pdfText', `${withoutExt(pdf)}.pdf.txt`);
  if (typeof source === 'string' && source && !val('foundry.slug'))
    setKey(config, 'foundry.slug', foundrySlug(source));
  return { config, errors, warnings };
}
