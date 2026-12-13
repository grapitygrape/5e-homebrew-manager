"""Start a new book: prepare the inputs and write a first-draft config for convert_book.py.

    python init_book.py <book.pdf> <markdown export: file or folder> [--out book.json] [--data ../5e/data]

It writes, next to the config:
  <pdf name>.pdf.txt   the PDF's reading-order text (pdftotext; pypdf if pdftotext isn't installed)
  outline.json         the PDF bookmarks
  book.json            the draft config: every guess is marked with a // comment saying what to check
and builds tools/conversion/refnames.json from the site data the first time.

Nothing here is final: read book.json top to bottom (two minutes), fix what the comments flag, then run
    python convert_book.py book.json
and read the "Needs your attention" list at the top of the report.
"""
import collections, glob, json, os, re, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def find_markdown(p):
    """The raw export if there is one (PDF converter writes <Book>.raw.md beside the cleaned <Book>.md)."""
    if os.path.isfile(p):
        folder, md = os.path.dirname(os.path.abspath(p)), os.path.abspath(p)
        raw = md[:-3] + '.raw.md' if not md.endswith('.raw.md') else md
        md = raw if os.path.exists(raw) else md
    else:
        folder = os.path.abspath(p)
        cands = glob.glob(os.path.join(glob.escape(folder), '**', '*.raw.md'), recursive=True) or glob.glob(os.path.join(glob.escape(folder), '**', '*.md'), recursive=True)
        if not cands:
            raise SystemExit(f'no markdown file in {p}')
        md = max(cands, key=os.path.getsize)
    meta = glob.glob(os.path.join(glob.escape(os.path.dirname(md)), '*_meta.json')) or glob.glob(os.path.join(glob.escape(folder), '**', '*_meta.json'), recursive=True)
    return md, (meta[0] if meta else None)


def pdf_text(pdf, out):
    if shutil.which('pdftotext'):
        subprocess.run(['pdftotext', pdf, out], check=True)
        return 'pdftotext'
    import pypdf   # same page separators as pdftotext (form feeds); the layout differs a little
    r = pypdf.PdfReader(pdf)
    open(out, 'w', encoding='utf-8').write('\f'.join((p.extract_text() or '') for p in r.pages))
    return 'pypdf (install poppler\'s pdftotext for better reading order)'


def guess_offset(txt):
    """printed page - PDF page, from page numbers printed alone at the top or bottom of a page (or after a running title)."""
    diffs = collections.Counter()
    for i, page in enumerate(txt.split('\f')):
        lines = [l.strip() for l in page.split('\n') if l.strip()]
        for l in lines[-3:] + lines[:2]:
            m = re.fullmatch(r'(?:.*\D\s)?(\d{1,3})|[-–—]\s*(\d{1,3})\s*[-–—]', l)
            n = m and int(m.group(1) or m.group(2))
            if n and 0 < n <= i + 30:
                diffs[n - (i + 1)] += 1
    if not diffs:
        return 0, 0
    off, n = diffs.most_common(1)[0]
    return (off, n) if n >= 5 else (0, n)   # too few printed numbers to trust


def camel(title):
    words = re.findall(r'[A-Za-z0-9]+', re.sub(r"['’]", '', title))
    return ''.join(w[:1].upper() + w[1:] for w in words)


def initials(title):
    small = {'of', 'the', 'and', 'a', 'an', 'to', 'in', 'for', 'on'}
    return ''.join(w[0].upper() if w.lower() not in small else w[0].lower() for w in re.findall(r'[A-Za-z0-9]+', title))[:8]


def heading_texts(lines):
    out = []
    for i, l in enumerate(lines):
        if l.lstrip().startswith('#'):
            t = re.sub(r'<[^>]+>|[*_#]', '', l).strip()
            out.append((i, len(l) - len(l.lstrip('#')), t))
    return out


def norm(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())


def find_section(outline, heads, lines, rx, proof, min_hits=2):
    """The bookmark whose title matches rx, is a heading in the markdown, and whose text up to the next bookmark at
    the same or a higher level shows `proof` at least min_hits times ("Skill Proficiencies" for backgrounds: an
    adventure's "Background" section is a story, not a character background). When several qualify ("Appendix B:
    Magic Items and Spells" and its "Spells" part), the shortest wins. The last section of a book has no end
    (None: to the end of the book)."""
    hpos = {}
    for i, _, t in heads:
        hpos.setdefault(norm(t), i)
    best = None
    for k, o in enumerate(outline):
        if not (re.search(rx, o['title'], re.I) and norm(o['title']) in hpos):
            continue
        end = next((o2['title'] for o2 in outline[k + 1:] if o2['depth'] <= o['depth'] and norm(o2['title']) in hpos
                    and hpos[norm(o2['title'])] > hpos[norm(o['title'])]), None)
        a = hpos[norm(o['title'])]
        b = hpos[norm(end)] if end else len(lines)
        if len(re.findall(proof, '\n'.join(lines[a:b]), re.I | re.M)) >= min_hits and (best is None or b - a < best[0]):
            best = (b - a, {'start': o['title'], 'end': end})
    return best[1] if best else None


def guess_level(text):
    """An adventure's level range from its first pages: "for 2nd- to 4th-level characters", "characters of 5th
    level", "levels 1-3". None when the book doesn't say."""
    head = re.sub(r'\s+', ' ', '\f'.join(text.split('\f')[:10]))
    o = r'(\d+)(?:st|nd|rd|th)?'
    for rx in (o + r'\s*-?\s*(?:to|through|-|–)\s*' + o + r'[- ]level', r'levels? ' + o + r'\s*(?:to|through|-|–)\s*' + o,
               o + r'[- ]level (?:characters|party|adventurers|heroes)', r'characters of ' + o + r'[- ]level'):
        m = re.search(rx, head, re.I)
        if m:
            nums = [int(g) for g in m.groups() if g]
            if all(1 <= n <= 20 for n in nums):
                return {'start': nums[0], 'end': nums[-1]}
    return None


def guess_type(text, lines):
    """adventure, or book (rules, setting, bestiary): an adventure says who it is for in its first pages."""
    pages = text.split('\f')
    if len(re.findall(r'Armor Class|\bAC\s+\d', text)) > 0.3 * len(pages):   # a stat block on most pages: a bestiary
        return 'book'
    head = '\f'.join(pages[:8])
    if re.search(r'adventure for|\b\d+(?:st|nd|rd|th)[- ]level characters|characters of \d+(?:st|nd|rd|th)[- ]level|for (?:a party of )?\w+ to \w+ (?:player )?characters', head, re.I):
        return 'adventure'
    if any(re.match(r'#+\s*\**\s*(adventure (summary|background|hooks?|overview)|running (the|this) adventure)\b', l, re.I) for l in lines):
        return 'adventure'
    return 'book'


def guess_edition(lines):
    """'one' (2024 rules) when the stat blocks are the 2024 kind ("AC 15  Initiative +2 (12)", "CR 3 (XP 700; PB +2)")
    or the text uses 2024 attack wording, else 'classic' (2014)."""
    new = sum(1 for l in lines if re.search(r'\bAC\**\s*\d+\s*\**Initiative\b', l) or re.search(r'\bCR\**\s*[\d/]+\s*\(XP [\d,]+; PB', l))
    new += sum(1 for l in lines if re.search(r'(Melee|Ranged) Attack Roll:\s*\+\d', l))
    old = sum(1 for l in lines if re.search(r'Armor Class\**\s*\d|Challenge\**\s*[\d/]+\s*\(', l))
    old += sum(1 for l in lines if re.search(r'(Melee|Ranged) (Weapon|Spell) Attack:', l))
    return 'one' if new > old else 'classic'


def suggest_boxes(lines, heads):
    """"X uses the game statistics of a ..." and "... with the following changes/modifications" boxes."""
    boxes, seen = [], set()
    hpos = [h for h in heads]
    labels = {'actions', 'bonus actions', 'reactions', 'legendary actions', 'lair actions', 'mythic actions', 'traits', 'regional effects'}
    for i, l in enumerate(lines):
        if not (re.search(r'uses? the (?:game )?statistics of (?:a|an|the)\b', l, re.I)
                or re.search(r'statistics of', l, re.I) and re.search(r'with (?:the following|these) (?:changes|modifications)', l, re.I)):
            continue
        # a box under its own creature heading (level 3 or deeper; a chapter heading names no creature)
        above = [h for h in hpos if h[0] <= i and i - h[0] <= 12 and h[2].lower() not in labels and h[1] >= 3]
        if above:
            hi, level, t = above[-1]
            name = re.sub(r'^Variant:\s*', '', t)
            box = {'name': name, 'start': '^' + '#' * level + ' ' + re.escape(t).replace('\\ ', ' ')}
        else:
            m = re.match(r"^\W*(?:An? |The )?([A-Z][\w'’ -]{2,40}?) uses? the (?:game )?statistics", re.sub(r'[*_]', '', l))
            if not m:
                continue
            name = m.group(1).strip()
            # a creature's name, not a sentence ("Another creature can't use the game statistics ...")
            if not all(w[:1].isupper() or w in ('of', 'the', 'de', 'von') for w in name.split()) or re.search(r"n't|\b(?:can|cannot|may|must)\b", name):
                continue
            box = {'name': name, 'start': re.escape(re.sub(r'[*_]', '', l)[:m.end()].strip()).replace('\\ ', ' '), 'sentence': True}
        if name not in seen:
            seen.add(name)
            boxes.append(box)
    return boxes


def suggest_variant_sets(lines, heads):
    out = []
    for k, (i, level, t) in enumerate(heads):
        if re.match(r'Variants?:', t) and k + 2 < len(heads) and heads[k + 1][1] > level and heads[k + 2][1] > level:
            out.append({'heading': t, 'base': '?', 'stop': '^#{1,%d} ' % level})
    return out


def main(argv):
    args = [a for a in argv if not a.startswith('--')]
    opts = {a.split('=')[0]: (a.split('=', 1)[1] if '=' in a else argv[argv.index(a) + 1] if argv.index(a) + 1 < len(argv) else None)
            for a in argv if a.startswith('--')}
    if len(args) < 2:
        print(__doc__)
        return 2
    pdf, md_in = os.path.abspath(args[0]), args[1]
    cfg_path = os.path.abspath(opts.get('--out') or 'book.json')
    work = os.path.dirname(cfg_path)
    os.makedirs(work, exist_ok=True)
    data = os.path.abspath(opts.get('--data') or os.path.join(work, '..', '5e', 'data'))
    rel = lambda p: os.path.relpath(p, work).replace('\\', '/') if p else None
    if os.path.exists(cfg_path) and '--force' not in argv:
        raise SystemExit(f'{cfg_path} exists; pass --force to overwrite it')

    md, meta = find_markdown(md_in)
    print('markdown:', md, '\nmeta:', meta)
    txt_path = os.path.join(work, os.path.splitext(os.path.basename(pdf))[0] + '.pdf.txt')
    how = pdf_text(pdf, txt_path)
    print('pdf text:', txt_path, f'({how})')
    import make_outline
    ol = make_outline.outline(pdf)
    json.dump(ol, open(os.path.join(work, 'outline.json'), 'w'), indent=0)
    print('outline:', len(ol), 'bookmarks')
    if os.path.isdir(data) and not os.path.exists(os.path.join(HERE, 'refnames.json')):
        import make_refnames
        print('refnames.json:', make_refnames.build(data))

    import pypdf
    info = pypdf.PdfReader(pdf).metadata or {}
    title = re.sub(r'\s+', ' ', (info.get('/Title') or '').strip() or os.path.splitext(os.path.basename(pdf))[0].replace('_', ' ')).strip()
    title = re.sub(r'\s*\((?:small|print|web|screen|low[- ]?res|hi[- ]?res|compressed|v?\d[\d.]*)\)\s*$', '', title, flags=re.I)   # file-name tags
    author = (info.get('/Author') or '').strip()
    pd = re.match(r'D:(\d{4})(\d{2})(\d{2})', str(info.get('/CreationDate') or ''))
    published = f'{pd.group(1)}-{pd.group(2)}-{pd.group(3)}' if pd else None
    text = open(txt_path, encoding='utf-8').read()
    off, votes = guess_offset(text)
    lines = open(md, encoding='utf-8').read().replace('\r\n', '\n').split('\n')
    heads = heading_texts(lines)
    glyphs = [g for g, n in collections.Counter(re.findall(r'(?m)^\s*<sup>([a-z])</sup>', '\n'.join(lines))).most_common(2) if n >= 10]
    adventure = guess_type(text, lines) == 'adventure'
    sections = {k: v for k, v in (('spells', find_section(ol, heads, lines, r'\bspells\b', r'Casting Time')),
                                  ('items', find_section(ol, heads, lines, r'magic items?|treasures?$|\bitems?\b',
                                                        r'^\W*(?:wondrous item|weapon|armor|potion|ring|rod|staff|wand|scroll)\b[^\n]{0,80}\b(?:common|uncommon|rare|very rare|legendary|artifact)\b', 1)),
                                  ('backgrounds', find_section(ol, heads, lines, r'backgrounds?\b', r'Skill Proficienc', 1))) if v}
    end = next((t for _, _, t in heads if re.match(r'(open game license|ogl|legal)', t, re.I)), None)
    toc = next((t for _, _, t in heads if re.fullmatch(r'(table of )?contents', t, re.I)), None)
    boxes = suggest_boxes(lines, heads)
    variants = suggest_variant_sets(lines, heads)

    C = []   # the config, written by hand so the comments sit next to their settings
    j = lambda v: json.dumps(v, ensure_ascii=False)
    C.append(f'// {title}: draft config written by init_book.py. Check every line marked CHECK, then:')
    C.append(f'//   python tools/conversion/convert_book.py {os.path.basename(cfg_path)}')
    C.append(f'// All settings: python tools/conversion/convert_book.py --help-config')
    C.append('{')
    C.append('  "book": {')
    C.append(f'    "title": {j(title)},')
    C.append(f'    // CHECK: must be unique on the site; add a suffix if the site already has this book (e.g. "...XYZ")')
    C.append(f'    "source": {j(camel(title))},')
    C.append(f'    "abbreviation": {j(initials(title))},')
    C.append(f'    "authors": {j([author] if author else [])},  // CHECK: publisher')
    if published:
        C.append(f'    "published": {j(published)},  // CHECK: the date the PDF was made; use the release date if you know it')
    C.append(f'    // CHECK: "adventure" (chapters, a story) or "book" (rules, bestiary, setting)')
    C.append(f'    "type": {j("adventure" if adventure else "book")},')
    if adventure:
        level = guess_level(text)
        C.append(f'    "level": {j(level)},' + ('  // CHECK: the adventure\'s character levels' if level else
                 '  // CHECK: required for an adventure: {"start": 1, "end": 5}'))
    edition = guess_edition(lines)
    C.append(f'    // CHECK: "classic" (2014 rules: Armor Class / Challenge stat blocks) or "one" (2024 rules: AC / Initiative / CR stat blocks)')
    C.append(f'    "edition": {j(edition)}')
    C.append('  },')
    C.append('  "inputs": {')
    C.append(f'    "pdf": {j(rel(pdf))},')
    C.append(f'    "markdown": {j(rel(md))},')
    C.append(f'    "meta": {j(rel(meta))},' if meta else '    // no _meta.json found: page numbers come from <span id="page-N"> markers in the markdown')
    C.append('    "outline": "outline.json",')
    C.append(f'    "pdfText": {j(rel(txt_path))},')
    C.append(f'    "data": {j(rel(data))}{"" if os.path.isdir(data) else "  // CHECK: folder not found"}')
    C.append('  },')
    C.append(f'  // CHECK: guessed from {votes} printed page numbers; printed page = PDF page + pageOffset' if votes >= 5 else
             f'  // CHECK: could not tell from the printed page numbers ({votes} found); printed page = PDF page + pageOffset')
    C.append(f'  "pageOffset": {off},')
    C.append('  "cleanup": {')
    C.append(f'    "glyphBullets": {j(glyphs)},' + ('  // dingbat bullets exported as <sup>X</sup>' if glyphs else ''))
    C.append('    // book-specific text fixes: ["find", "replace", expected count, "reason"]')
    C.append('    "fixes": []')
    C.append('  },')
    C.append('  // CHECK: headings in the markdown that start and end each chapter (remove the ones this book lacks)')
    C.append('  "sections": {')
    sec_lines = [f'    {j(k)}: {j(v)}' for k, v in sections.items()]
    if end:
        sec_lines.append(f'    "bookEnd": {j(end)}')
    if toc:
        sec_lines.append(f'    "tableOfContents": {j(toc)}')
    C.append(',\n'.join(sec_lines))
    C.append('  },')
    C.append('  "modifications": {')
    C.append(f'    // {len(boxes)} creature(s) built from another creature\'s statistics were found. CHECK each: "name" is what the')
    C.append('    // creature is called; "stop" (a regex, default "^#") ends the box; "base" forces the SRD creature when the text is unclear;')
    C.append('    // "inSection": true searches from modifications.section (a chapter with many boxes).')
    C.append('    "boxes": [')
    C.append(',\n'.join(f'      {j(b)}' for b in boxes))
    C.append('    ]')
    C.append('  },')
    if variants:
        C.append('  // CHECK: variant groups found. To use one, set "base" to the creature the variants modify and move it into the list:')
        for v in variants:
            C.append(f'  //   {j(dict(v, base="<creature>"))}')
    C.append('  "variantSets": [],')
    site = os.path.dirname(data)
    if os.path.exists(os.path.join(site, 'test', 'test-homebrew-tags.js')):
        C.append(f'  "checks": {{"validate": true, "site": {j(rel(site))}}},  // the site checkout: schema and tag tests')
    else:
        C.append('  "checks": {"validate": true, "site": null},  // CHECK: the site checkout ("../5e") for its tag tests')
    C.append('  "foundry": {')
    C.append('    "enabled": true,')
    C.append(f'    "label": {j(title + " (XYZ)")},')
    C.append('    "moduleDir": null  // CHECK: e.g. "E:/Foundry v14/Data/modules/hbm-creature-proto" to copy the files there')
    C.append('  }')
    C.append('}')
    open(cfg_path, 'w', encoding='utf-8').write('\n'.join(C) + '\n')
    import bookconfig
    try:
        bookconfig.Book(cfg_path)
        ok = 'loads cleanly'
    except bookconfig.ConfigError as e:
        ok = f'needs a fix before it loads: {e}'
    print(f'\nwrote {cfg_path} ({ok})')
    print(f'  title {title!r}, {"adventure" if adventure else "book"}, edition {edition!r}, pageOffset {off} ({votes} page numbers), '
          f'sections {list(sections)}, {len(boxes)} modification box(es), {len(variants)} variant group(s)')
    print('next: read the CHECK comments in the config, then run convert_book.py on it')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
