"""One-step book conversion: PDF + markdown export -> homebrew (+ checks, + Foundry files).

    python convert_book.py book.json              # convert, check, write the report (and the Foundry files if enabled)
    python convert_book.py book.json --compare    # also compare the last Foundry run with foundry.reference
    python convert_book.py book.json --dump       # also write every stage's intermediate JSON to the cache folder
    python convert_book.py --help-config          # every setting, its default and what it does

Everything book-specific lives in the config (init_book.py writes a first draft). The run writes:
  <output.file>               the brew
  <output.file>.report.md     what the converter did, and a "needs your attention" list to read first
  <foundry.slug>-*.json       Foundry files, with foundry.enabled (copied to foundry.moduleDir with the JS tools)
"""
import collections, copy, json, os, pickle, re, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bookconfig


# ------------------------------------------------------------------ report
class Report:
    """Collects every stage's log. `attention` items go to the top of the report."""

    def __init__(self, title):
        self.title, self.sections, self.attention, self.counts = title, [], [], {}

    def section(self, name, lines, note=None, code=False):
        lines = [': '.join(str(y) for y in x) if isinstance(x, tuple) else str(x) for x in lines]
        self.sections.append((name, lines, note, code))

    def need(self, text):
        self.attention.append(text)

    def write(self, path):
        out = [f'# Conversion report: {self.title}', '', time.strftime('Built %Y-%m-%d %H:%M'), '']
        if self.counts:
            out += ['| What | Count |', '| --- | --- |'] + [f'| {k} | {v} |' for k, v in self.counts.items()] + ['']
        out += ['## Needs your attention', '']
        out += [f'- {x}' for x in self.attention] or ['Nothing.']
        out.append('')
        for name, lines, note, code in self.sections:
            out += [f'## {name}', '']
            if note:
                out += [note, '']
            if code and lines:
                out += ['```'] + lines + ['```']
            else:
                out += [f'- {x}' for x in lines] if lines else ['(nothing)']
            out.append('')
        open(path, 'w', encoding='utf-8').write('\n'.join(out))


def say(msg):
    print(msg, flush=True)


# ------------------------------------------------------------------ setup
def ensure_refnames(data_dir):
    """tagger.py needs refnames.json (SRD names); build it from the site data the first time."""
    p = os.path.join(HERE, 'refnames.json')
    if os.path.exists(p):
        return
    say(f'building refnames.json from {data_dir}')
    import make_refnames
    make_refnames.build(data_dir)


def cached(cfg, name, key, fn):
    """Slow PDF passes are cached per PDF (size + modification time) in output.cache."""
    p = cfg.cache(name + '.pkl')
    if os.path.exists(p):
        try:
            k, v = pickle.load(open(p, 'rb'))
            if k == key:
                return v
        except Exception:
            pass
    v = fn()
    pickle.dump((key, v), open(p, 'wb'))
    return v


# ------------------------------------------------------------------ the conversion
ABIL6 = ('str', 'dex', 'con', 'int', 'wis', 'cha')


def convert(cfg, rep, dump=False):
    ensure_refnames(cfg.path('inputs.data'))
    from mclib import T, S, B, find_heading
    import cleanup as C, pdfgeom, repair as R, modifications as M, entities as E, prune as PR

    SRC = cfg['book.source']
    T.LOCAL_SOURCE = SRC
    T.XREF = dict(cfg['tagger.superscripts']); T.IRREGULAR = dict(cfg['tagger.irregularPlurals'])
    T.set_edition(cfg['book.edition'])   # 2024 books link to XPHB / XMM / XDMG
    DATA = cfg.path('inputs.data')
    OFF = cfg['pageOffset']
    pdf = cfg.path('inputs.pdf')
    pdf_text = open(cfg.path('inputs.pdfText'), encoding='utf-8').read()
    pdf_key = (os.path.getsize(pdf), int(os.path.getmtime(pdf)))
    import pypdf
    npages = len(pypdf.PdfReader(pdf).pages)

    def stage(name, obj):
        if dump:
            json.dump(obj, open(cfg.cache(f'stage-{name}.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

    # -- markdown cleanup
    say('cleanup')
    txt = open(cfg.path('inputs.markdown'), encoding='utf-8').read()
    txt = C.generic(txt)
    for g in cfg['cleanup.glyphBullets']:
        txt = C.glyph_bullets(txt, g)
    txt = C.join_split_list_items(txt)
    txt = C.normalise_labels(txt)
    txt = C.apply_fixes(txt, [tuple(f) for f in cfg['cleanup.fixes']])
    if cfg['output.cleanMarkdown']:
        open(cfg.path('output.cleanMarkdown'), 'w', encoding='utf-8').write(txt)
    L = txt.split('\n')
    rep.section('Markdown cleanup', C.LOG)

    # -- pages and outline
    if cfg['inputs.meta']:
        PDFPAGE = C.pages_from_meta(L, cfg.path('inputs.meta'))
        # the markdown's own page markers win where the two disagree: marker's _meta.json can drift by whole
        # chapters (one bestiary: 20+ pages off for 5,000 lines) while a marker is the page itself
        MK = C.pages_from_markers(L)
        if max(MK) > 1:
            off = [i for i in range(len(L)) if abs(MK[i] - PDFPAGE[i]) > 1 and MK[i] > 1]
            if off:
                for i in off:
                    PDFPAGE[i] = MK[i]
                rep.section('Page numbers', [f'{len(off)} markdown lines took their page from the page markers, not inputs.meta '
                                             f'(lines {off[0] + 1}-{off[-1] + 1})'])
    else:
        PDFPAGE = C.pages_from_markers(L)
        if max(PDFPAGE) == 1:
            rep.need('no page numbers: the markdown has no <span id="page-N"> markers and inputs.meta is not set')
    ol = json.load(open(cfg.path('inputs.outline'), encoding='utf-8'))
    B.anchor_outline(L, ol, PDFPAGE)
    L, PDFPAGE, inserted = B.insert_missing_headings(L, ol, PDFPAGE)
    misses = B.anchor_outline(L, ol, PDFPAGE)
    PAGE = [max(1, p + OFF) for p in PDFPAGE]
    rep.section('Headings added from the PDF outline', inserted)
    rep.section('Outline entries not found in the markdown', misses)
    if len(misses) > max(5, len(ol) // 10):
        rep.need(f'{len(misses)} of {len(ol)} PDF bookmarks were not found in the markdown: check inputs.meta and pageOffset.')

    # -- creatures
    say('creatures')
    blocks = S.find_statblocks(L)
    names = [S.clean_name(L[n]) for (n, a, c) in blocks]
    for nm in names:
        T.LOCAL_NAMES[nm.lower()] = nm
    monsters, spans = [], []
    for bi, ((n, a, c), nm) in enumerate(zip(blocks, names)):
        nxt = blocks[bi + 1][0] if bi + 1 < len(blocks) else len(L)
        end, why = S.body_extent(L, c + 1, nxt)
        mon = {'name': nm, 'source': SRC}
        mon.update(S.parse_header(L[n:c + 1], nm))
        body, imgs = S.parse_body(L[c + 1:end], nm)
        mon.update(body)
        if '_condres' in mon:   # no site field for condition resistances: shown as the first trait
            mon.setdefault('trait', []).insert(0, {'name': 'Condition Resistances', 'entries': [T.convert(mon.pop('_condres').strip(' .').capitalize() + '.')]})
        mon['page'] = PAGE[n]
        monsters.append(mon)
        spans.append({'name': nm, 'start': n, 'hdr': a, 'end': end, 'why': why})
    # two stat blocks with one name: a two-column page can put the next creature's heading between a creature's
    # own heading and its stat block. The body says which creature it is ("The apprentice casts ..."): the heading
    # above whose last word that is names it
    seen = {}
    for k, m in enumerate(monsters):
        seen.setdefault(m['name'].lower(), []).append(k)
    for nm, ks in seen.items():
        if len(ks) < 2:
            continue
        for k in ks:
            m, sp = monsters[k], spans[k]
            body = ' '.join(L[sp['hdr']:sp['end']])
            subj = collections.Counter(w.lower() for w in re.findall(r"\b[Tt]he ([a-z][a-z-]+)(?:'s)? (?:casts|makes|can|has|is|uses|takes|chooses|targets|teleports|regains)\b", body)).most_common(1)
            if not subj or subj[0][0] in m['name'].lower().split():
                continue
            cand = next((S.strip_md(L[i]).lstrip('# ').strip() for i in range(sp['start'] - 1, max(0, sp['start'] - 60), -1)
                         if L[i].startswith('#') and S.strip_md(L[i]).lstrip('# ').strip().lower().split()[-1:] == [subj[0][0]]), None)
            if cand:
                S.WARN.append(f"{m['name']}: renamed {cand!r} (its stat block calls it \"the {subj[0][0]}\"; the heading above it names another creature)")
                m['name'] = sp['name'] = cand
                T.LOCAL_NAMES[cand.lower()] = cand
    dup = [n for n, c in collections.Counter(m['name'] for m in monsters).items() if c > 1]
    for n in dup:
        rep.need(f'two stat blocks are both named {n!r}: rename one with a cleanup.fixes entry on its heading')
    hp_of = lambda m: str(m['hp'].get('average') or (re.match(r'\d+', m['hp'].get('special', '')) or [''])[0]) if m.get('_v2024') else str(m['hp'].get('average', ''))
    # keyed by position: a book can print two stat blocks with one name
    hits = [(k, PDFPAGE[s['start']] if not m.get('_v2024') else PDFPAGE[s['hdr']], hp_of(m)) for k, (m, s) in enumerate(zip(monsters, spans))]
    geo = pdfgeom.ability_scores(pdf, [h for h, m in zip(hits, monsters) if not m.get('_v2024')]) if monsters else {}
    geo24 = pdfgeom.ability_table_2024(pdf, [h for h, m in zip(hits, monsters) if m.get('_v2024')],
                                       {k: [m.get(a) for a in ABIL6] for k, m in enumerate(monsters) if m.get('_v2024') and None not in [m.get(a) for a in ABIL6]}) if monsters else {}
    pages_txt = pdf_text.split('\f')
    for m, (k, pno, hp) in zip(monsters, hits):
        # what the markdown lost from a 2024 stat block, read from the page text around "AC n": the type line above it,
        # the "CR n (XP n; PB +n)" below it
        if 'type' in m and 'cr' in m:
            continue
        for p in (pno, pno + 1, pno - 1):
            tl = pages_txt[p - 1].split('\n') if 1 <= p <= len(pages_txt) else []
            ac0 = (m.get('ac') or [''])[0]
            ac0 = ac0.get('ac', '') if isinstance(ac0, dict) else ac0
            at = next((i for i, l in enumerate(tl) if re.search(r'(?:^|\s{2})(?:AC|Armou?r Class) %s\b' % re.escape(str(ac0)), l)), None)
            if at is None:
                continue
            if 'type' not in m:
                ty = next((re.sub(r'\s{2,}.*', '', tl[i].strip()) for i in range(at - 1, max(-1, at - 5), -1)
                           if re.match(r'(?i)(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b', tl[i].strip())), None)
                if ty:
                    m.update(S.parse_type_line(ty, m['name']))
                    S.WARN[:] = [w for w in S.WARN if w != f"{m['name']}: no type line"] + [f"{m['name']}: type line {ty!r} taken from the PDF text"]
            if 'cr' not in m:
                rx = r'\b(?:CR|Challenge)\s+([\d/½¼⅛]+)\s*\((?:XP )?([\d,]+)(?: XP)?(?:,? or ([\d,]+) in lair)?'
                cm = next((re.search(rx, l) for l in tl[at:at + 60] if re.search(rx, l)), None)
                if cm:
                    crv = cm.group(1).replace('½', '1/2').replace('¼', '1/4').replace('⅛', '1/8')
                    m['cr'] = {'cr': crv, 'xpLair': int(cm.group(3).replace(',', ''))} if cm.group(3) else crv
                    S.WARN[:] = [w for w in S.WARN if not w.startswith(f"{m['name']}: missing cr") and not w.startswith(f"{m['name']}: CR unparsed")] \
                        + [f"{m['name']}: CR {crv} taken from the PDF text"]
            break
    ab_log = []
    for k, m in enumerate(monsters):
        if m.pop('_v2024', None):   # 2024 stat block: the page also gives the saves
            g, saves = geo24.get(k, (None, None))
            if g and None in [m.get(k) for k in ABIL6]:
                m.update(dict(zip(ABIL6, g)))
                sv = {k: f'{v:+d}' for k, sc, v in zip(ABIL6, g, saves) if v != (sc - 10) // 2}
                if sv:
                    m['save'] = sv
                ab_log.append(f"{m['name']}: taken from the page {g}, saves {sv or 'none'}")
                continue
        else:
            g = geo.get(k)
        md = [m.get(k) for k in ABIL6]
        if g is None:
            ab_log.append(f"{m['name']}: not found on the page")
            if None in md:
                rep.need(f"{m['name']}: no ability scores in the markdown or on the PDF page")
        elif None in md:
            m.update(dict(zip(ABIL6, g)))
            ab_log.append(f"{m['name']}: taken from the page {g}")
        elif md != g:
            ab_log.append(f"{m['name']}: MISMATCH markdown {md} vs page {g}")
            rep.need(f"{m['name']}: ability scores differ between the markdown and the PDF page")
    rep.section('Ability scores read from the page', ab_log)
    rep.section('Stat block parser warnings', S.WARN)
    serious = [w for w in S.WARN if re.search(r'no Challenge line$|no type line|no name line|missing speed|missing cr|mismatch', w)]
    if serious:
        rep.need(f'{len(serious)} stat block warning(s) (no type line, no Challenge line, ability modifier mismatches...): '
                 'see "Stat block parser warnings"; most are markdown damage a cleanup.fixes entry repairs')
    repairs = R.repair_monsters(monsters, txt)
    repairs += R.complete_from_pdf(monsters, pdf_text, pdf_pages={m['name']: PDFPAGE[s['start']] for m, s in zip(monsters, spans)})
    rep.section('Stat block repairs', repairs)
    stage('creatures', monsters)

    # -- creatures built from other creatures
    say('modification boxes')
    BASE = M.load_base_index([os.path.join(DATA, b) for b in cfg['bases']])
    for m in monsters:
        BASE.setdefault(m['name'].lower(), m)
    mod_section = None
    if cfg['modifications.section']:
        try:
            mod_section = find_heading(L, cfg['modifications.section'])
        except KeyError:
            rep.need(f"modifications.section {cfg['modifications.section']!r} is not a heading in the markdown")

    def box(b, whole=False):
        start_at = mod_section if b.get('inSection') and mod_section is not None else 0
        s = next(i for i in range(start_at, len(L)) if re.search(b['start'], L[i]))
        e = next(i for i in range(s + 1, len(L)) if re.search(b.get('stop', r'^#'), L[i]))
        lines = L[s:e]
        if b.get('sentence') and not whole:
            lines = [re.search(b['start'] + '.*', lines[0]).group(0)]
        return s, lines

    mod_monsters, mod_log, mod_pos = [], [], {}
    boxes = cfg['modifications.boxes']
    for b in boxes:
        try:
            s, lines = box(b)
        except (StopIteration, AttributeError):
            mod_log.append((b['name'], None, ['box not found']))
            rep.need(f"modification box {b['name']!r}: start pattern {b['start']!r} not found")
            continue
        mon, left = M.draft_copy(b['name'], lines, BASE, SRC, PAGE[s], base=BASE.get(b['base']) if b.get('base') else None)
        if mon:
            mod_monsters.append(mon)
            mod_pos[s + len(lines)] = (s + len(lines), b['name'])
        mod_log.append((b['name'], mon['_copy']['name'] if mon else None, left))

    named = []
    if cfg['modifications.namedNpcs']:
        named = M.find_named_npcs(L, BASE, skip_names=[m['name'] for m in monsters + mod_monsters], source=SRC, page_of=lambda i: PAGE[i])
        for i, mon in named:
            mod_monsters.append(mon)
            mod_pos[i + 1] = (i + 1, mon['name'])
            mod_log.append((mon['name'], mon['_copy']['name'], []))

    for vs in cfg['variantSets']:
        try:
            a = find_heading(L, vs['heading'])
        except KeyError:
            rep.need(f"variantSets: heading {vs['heading']!r} not found")
            continue
        heads = [i for i in range(a + 1, len(L)) if L[i].startswith('#')]
        for k, h in enumerate(heads):
            if re.search(vs['stop'], L[h]):
                break
            sub = re.sub(r'\s*\(.*\)$', '', S.strip_md(L[h]).strip())
            e = heads[k + 1] if k + 1 < len(heads) else len(L)
            mon, left = M.draft_copy(f"{vs['base']} ({sub})", L[h + 1:e], BASE, SRC, PAGE[h], base=BASE[vs['base'].lower()])
            mon['_copy']['source'] = SRC
            if '*' in mon['_copy'].get('_mod', {}):   # keep the base name in the text ("the ghoul" reads right)
                del mon['_copy']['_mod']['*']
            mod_monsters.append(mon)
            mod_log.append((mon['name'], vs['base'], left))
    rep.section('Creatures built from other creatures', [f"{nm} <- {b}" + (f" | not used: {' / '.join(x[:90] for x in left)}" if left else '') for nm, b, left in mod_log],
                'Sentences under "not used" became the creature\'s description if they read as prose; check the rest by hand.')
    stage('modifications', mod_monsters)

    def section_range(key):   # "end": null runs to sections.bookEnd, or to the end of the book
        sec = cfg['sections.' + key]
        a = find_heading(L, sec['start'])
        if sec.get('end'):
            return a, find_heading(L, sec['end'], a)
        return a, (find_heading(L, cfg['sections.bookEnd'], a) if cfg['sections.bookEnd'] else len(L))

    # -- spells
    spells, spell_spans = [], {}
    if cfg['sections.spells']:
        say('spells')
        a, b = section_range('spells')
        spells, spell_spans = E.parse_spells(L, a, b, SRC, lambda i: PAGE[i], pdf_text=pdf_text)
        T.SPELLS.update({s['name'].lower(): (s['name'], SRC) for s in spells})
        rep.section('Spell tables completed from the PDF', R.complete_tables_from_pdf(spells, pdf_text))
        stage('spells', spells)

    # -- items
    items, magicvariants, item_spans = [], [], {}
    if cfg['sections.items']:
        say('items')
        a, b = section_range('items')
        items, magicvariants, item_spans, warn = E.parse_items(L, a, b, SRC, lambda i: PAGE[i], E.load_base_items(os.path.join(DATA, 'items-base.json')))
        fixed = R.complete_from_pdf(items + [v['inherits'] | {'name': v['name']} for v in magicvariants] + spells, pdf_text,
                                    pdf_pages={x['name']: x['page'] - OFF for x in items + spells} | {v['name']: v['inherits']['page'] - OFF for v in magicvariants})
        fixed += R.complete_tables_from_pdf([items, magicvariants], pdf_text)
        rep.section('Item parser notes and repairs', list(warn) + list(fixed))
        stage('items', {'item': items, 'magicvariant': magicvariants})
    rep.section('Spell and item parser notes', E.WARN)

    # -- gear
    gear_log = []
    if cfg['gear']:
        say('gear')
        base_items = {b['name'].lower(): b for b in json.load(open(os.path.join(DATA, 'items-base.json'), encoding='utf-8'))['baseitem'] if b.get('source') == 'PHB'}
        index = M.load_item_index(os.path.join(DATA, 'items.json'), os.path.join(DATA, 'items-base.json'), items, SRC, cfg['book.edition'])

        def add_gear(mon, text, base=None):
            gear, missing = M.gear_from_text(text, index, subject=mon['name'] if base is not None else None)
            if gear:
                mon['gear'] = sorted(set(mon.get('gear', []) + gear))
                if base is not None:   # a copy of an unarmoured creature that wears armour: the armour sets its AC
                    bac = base.get('ac', [10])[0]
                    if isinstance(bac, int) or not any('armor' in str(f) and 'natural' not in str(f) for f in (bac.get('from') or [])):
                        ac = M.armor_class_from_gear(gear, base_items, items, mon.get('dex', base.get('dex', 10)))
                        if ac:
                            mon['ac'] = ac
            gear_log.extend(f"{mon['name']}: not an item: {x}" for x in missing)

        for m in monsters:
            if m.get('_gearText'):   # 2024 stat block "Gear" line: a plain list of items
                add_gear(m, 'carries ' + m['_gearText'])
            for e in m.get('trait', []):
                if re.match(r'(?i)special equipment', e.get('name', '')):
                    add_gear(m, ' '.join(x for x in e['entries'] if isinstance(x, str)))
        for i, m in named:
            add_gear(m, S.strip_md(L[i]), base=BASE.get(m['_copy']['name'].lower()))
        for b in boxes:
            m = next((x for x in mod_monsters if x['name'] == b['name']), None)
            if m:
                try:
                    add_gear(m, ' '.join(box(b, whole=True)[1]), base=BASE.get(m['_copy']['name'].lower()))
                except (StopIteration, AttributeError):
                    pass
        for m in monsters + mod_monsters:   # "Captain Vale's spellbook contains ...": the NPC carries a spellbook
            if re.search(re.escape(m['name']) + r"['’]s spellbook", txt) and 'spellbook|phb' in index.values():
                m['gear'] = sorted(set(m.get('gear', []) + ['spellbook|phb']))
        rep.section('Gear', [f"{m['name']}: {', '.join(m['gear'])}" for m in monsters + mod_monsters if m.get('gear')] + gear_log)
    for m in monsters:
        if m.pop('_gearText', None) and not cfg['gear']:
            pass   # gear off: the Gear line is dropped (the items stay in the book text)

    # every creature the book defines, modification boxes included, links from the text and the tables
    for m in mod_monsters:
        T.LOCAL_NAMES.setdefault(m['name'].lower(), m['name'])

    # -- backgrounds
    E.PDF_PAGE_SHIFT[0] = OFF
    titled = cached(cfg, 'dn-tables', pdf_key, lambda: [dict(t, die=int(str(t['die']).lstrip('d')), head=t['head'].replace('’', "'"))
                                                         for t in pdfgeom.dn_tables(pdf, range(1, npages + 1), titled=True)])
    backgrounds, background_fluff, bg_spans, bg_intro, bg_a = [], [], {}, [], None
    if cfg['sections.backgrounds']:
        say('backgrounds')
        bg_a, bg_b = section_range('backgrounds')
        backgrounds, background_fluff, bg_spans, warn = E.parse_backgrounds(L, bg_a, bg_b, SRC, lambda i: PAGE[i], titled)
        fixed = R.complete_tables_from_pdf(backgrounds, pdf_text)
        hoist_log = []
        bg_intro = E.hoist_preceding_text([b for b in backgrounds if '_copy' not in b], pdf_text, hoist_log)
        rep.section('Backgrounds', list(warn) + list(fixed) + hoist_log)
        for bgd in backgrounds:   # a section title as a name: the markdown dropped the background's own heading
            if re.match(r'(?i)(suggested characteristics|personality traits?|ideals?|bonds?|flaws?|feature\b|variant\b(?!.*\())', bgd['name']):
                rep.need(f"background named {bgd['name']!r} (page {bgd.get('page')}): the markdown probably lost the background's heading; "
                         "add it with a cleanup.fixes entry")
        stage('backgrounds', {'background': backgrounds, 'backgroundFluff': background_fluff})

    # -- the book text
    say('book text')
    end_line = len(L)
    if cfg['sections.bookEnd']:
        end_line = find_heading(L, cfg['sections.bookEnd'])
    toc = None
    if cfg['sections.tableOfContents']:
        try:
            toc = find_heading(L, cfg['sections.tableOfContents'])
        except KeyError:
            rep.need(f"sections.tableOfContents {cfg['sections.tableOfContents']!r} is not a heading")
    chapters = [(o['title'].replace(' :', ':'), o['line'], o['page']) for o in ol if o['depth'] == 0 and o['line'] is not None and o['line'] < end_line]
    if cfg['sections.frontMatter']:
        chapters = [('Front Matter', 0, ol[0]['page'] if ol else 1)] + chapters
    chapters.sort(key=lambda c: c[1])
    ends = [c[1] for c in chapters[1:]] + [end_line]
    skip = {s['start']: (s['end'], s['name']) for s in spans}
    skip.update({k: (v[0], v[1], 'spell') for k, v in spell_spans.items()})
    skip.update({k: (v[0], v[1], 'item') for k, v in item_spans.items()})
    skip.update({k: (v[0], v[1], 'background') for k, v in bg_spans.items()})
    skip.update(mod_pos)
    data, book_log = [], []
    for (name, st, pg), en in zip(chapters, ends):
        if name == 'Front Matter' and toc is not None:
            en = min(en, toc)
        sub = {o['title'] for o in ol if o['depth'] == 1 and o['line'] is not None and st <= o['line'] < en}
        blk = B.tokenize(L, st + (1 if name != 'Front Matter' else 0), en, skip)
        blk = B.swap_titled_tables(blk, titled, (PAGE[st], PAGE[min(en, len(PAGE) - 1)]), OFF, book_log)
        sec = B.build_chapter(name, blk, {B.norm(x) for x in sub}, {'source': SRC, 'images': [], 'md_tables': [], 'chapter_pdf': [], 'skip_headings': set()})
        sec['page'] = PAGE[st]
        if bg_intro and bg_a is not None and st <= bg_a < en:   # a chapter intro the markdown put inside the first background
            sec['entries'][0:0] = bg_intro
        data.append(sec)
    contents = []
    for sec in data:
        c = {'name': sec['name']}
        seen, hh = {}, []
        for h in [x['name'] for x in sec['entries'] if isinstance(x, dict) and x.get('type') == 'entries' and x.get('name')]:
            if h in seen:
                seen[h] += 1
                hh.append({'header': h, 'index': seen[h]})
            else:
                seen[h] = 0
                hh.append(h)
        if hh:
            c['headers'] = hh
        m = re.match(r'(Chapter|Appendix|Part) (\w+)', sec['name'])
        if m:
            c['ordinal'] = {'type': m.group(1).lower(), 'identifier': int(m.group(2)) if m.group(2).isdigit() else m.group(2)}
            c['name'] = re.sub(r'^(Chapter|Appendix|Part) \w+:\s*', '', sec['name'])
        contents.append(c)
    filled = R.complete_tables_from_pdf(data, pdf_text)
    rep.section('Book text: tables', book_log + [f'{len(filled)} table cells completed from the PDF text'])
    rep.section('Book text: builder warnings', B.WARN[:200])

    # -- roll tables
    if cfg['rollTables.enabled']:
        say('roll tables (page geometry; slow the first time)')
        ocr = cfg['rollTables.ocr'] and shutil.which('tesseract') is not None
        if cfg['rollTables.ocr'] and not ocr:
            rep.need('rollTables.ocr is on but tesseract is not installed: tables printed into the page art were skipped')
        tables = cached(cfg, f'roll-tables-ocr{int(ocr)}', pdf_key, lambda: pdfgeom.roll_tables(pdf, range(1, npages + 1), ocr=ocr))
        roll_log = []
        B.place_roll_tables(data, tables, convert=T.convert, log=roll_log, elsewhere=backgrounds + items + spells)
        rep.section('Roll tables', roll_log)
        for x in roll_log:
            if 'OCR' in x or 'no place found' in x:
                rep.need(x)
    stage('book', data)

    # -- creature descriptions
    def walk(e, fn):
        if isinstance(e, dict):
            fn(e)
            for x in e.get('entries', []):
                walk(x, fn)
    fluff = []
    own = {m['name'] for m in monsters}
    for sec in data:
        def visit(x):
            if isinstance(x, dict) and x.get('type') == 'entries':
                sbs = []
                walk(x, lambda e: sbs.append(e['name']) if e.get('type') == 'statblock' and e.get('tag') == 'creature' else None)
                if len(sbs) == 1 and not any(f['name'] == sbs[0] for f in fluff):
                    ent = [y for y in x['entries'] if not (isinstance(y, dict) and y.get('type') == 'statblock')]
                    if ent and sbs[0] in own:
                        fluff.append({'name': sbs[0], 'source': SRC, 'entries': copy.deepcopy(ent)})
                for y in x.get('entries', []):
                    visit(y)
        for x in sec['entries']:
            visit(x)
    for nm, b, left in mod_log:   # prose sentences of a modification box are the creature's description
        prose = [x for x in left if not re.search(r'saving throw|hit points|\bDC\b|damage|attack|\bspeed\b|replace target|not found|no base', x)]
        if prose and not any(f['name'] == nm for f in fluff):
            fluff.append({'name': nm, 'source': SRC, 'entries': [T.convert(' '.join(prose))]})
    all_monsters = monsters + mod_monsters
    for f in fluff:
        m = next((m for m in all_monsters if m['name'] == f['name']), None)
        if m:
            m['hasFluff'] = True
    for m in all_monsters:
        for k in ('senses', 'languages'):
            if k in m:
                m[k] = [re.sub(r'\bft$', 'ft.', x.strip()) for x in m[k]]

    # -- assemble
    now = int(time.time())
    src = {'json': SRC, 'abbreviation': cfg['book.abbreviation'], 'full': cfg['book.full'], 'version': cfg['book.version'],
           'authors': cfg['book.authors'], 'convertedBy': cfg['book.convertedBy']}
    if cfg['book.url']:
        src['url'] = cfg['book.url']
    if cfg['book.color']:
        src['color'] = cfg['book.color']
    brew = {'$schema': 'https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew-fast/homebrew.json',
            '_meta': {'sources': [src], 'dateAdded': now, 'dateLastModified': now, 'edition': cfg['book.edition'], 'status': 'wip'}}
    head = {'name': cfg['book.title'], 'id': SRC, 'source': SRC, 'group': 'homebrew'}
    head['published'] = cfg['book.published'] or time.strftime('%Y-%m-%d')   # the schema needs one for books and adventures
    if not cfg['book.published']:
        rep.section('Book', [f"book.published not set: {head['published']} (today) used"])
    if cfg['book.authors']:
        head['author'] = ', '.join(cfg['book.authors'])
    if cfg['book.type'] == 'adventure':
        head['storyline'] = cfg['book.storyline'] or (cfg['book.authors'] or [cfg['book.title']])[0]   # required; the publisher by default
        if cfg['book.level']:
            head['level'] = cfg['book.level']
        else:
            rep.need('book.level is not set: an adventure needs its character levels ({"start": 1, "end": 5}) to pass the schema')
        head['contents'] = contents
        brew['adventure'] = [head]
        brew['adventureData'] = [{'id': SRC, 'source': SRC, 'data': data}]
    else:
        head['contents'] = contents
        brew['book'] = [head]
        brew['bookData'] = [{'id': SRC, 'source': SRC, 'data': data}]
    for k, v in (('monster', all_monsters), ('monsterFluff', fluff), ('spell', spells), ('item', items), ('magicvariant', magicvariants),
                 ('background', backgrounds), ('backgroundFluff', background_fluff)):
        if v:
            brew[k] = v
    for it in items:   # the book's own items, for italic item names in the text
        T.ITEMS[it['name'].lower()] = (it['name'], SRC)
    retagged = T.retag(brew)
    PR.prune_empty(brew)
    unresolved = sorted(set(T.UNRESOLVED))
    rep.section('Links the tagger could not resolve', unresolved, 'fuzzy:X->Y means X was linked to Y by a close match: check those.')
    rep.counts.update({'creatures': len(all_monsters), 'creature descriptions': len(fluff), 'spells': len(spells), 'items': len(items),
                       'magic variants': len(magicvariants), 'backgrounds': len(backgrounds), 'chapters': len(data),
                       'tags added after parsing': retagged})
    return brew


# ------------------------------------------------------------------ checks
def run_checks(cfg, rep, brew_path):
    tools = HERE
    if cfg['checks.validate'] and shutil.which('node'):
        say('schema validation')
        schema = os.path.join(cfg.path('checks.site'), 'node_modules', '5etools-utils', 'schema', 'brew') if cfg['checks.site'] else None
        r = subprocess.run(['node', os.path.join(tools, 'validate.mjs'), brew_path] + ([schema] if schema and os.path.isdir(schema) else []), capture_output=True, text=True)
        out = (r.stdout + r.stderr).strip().split('\n')
        rep.section('Schema validation', out[-20:], code=True)
        if r.returncode != 0 or not any('VALID' == l.strip() for l in out):
            rep.need('the brew does not pass schema validation (see "Schema validation")')
        rep.counts['schema'] = 'valid' if r.returncode == 0 and any(l.strip() == 'VALID' for l in out) else 'INVALID'
    elif cfg['checks.validate']:
        rep.need('checks.validate is on but Node is not installed')
    if cfg['checks.site']:
        site = cfg.path('checks.site')
        test = os.path.join(site, 'test', 'test-homebrew-tags.js')
        if not os.path.exists(test):
            rep.need(f'checks.site: {test} not found')
            return
        say('site tag tests')
        env = dict(os.environ, NODE_OPTIONS=f"--import={os.path.join(tools, 'polyfill.mjs')}")
        r = subprocess.run(['node', 'test/test-homebrew-tags.js', '--file', brew_path], cwd=site, capture_output=True, text=True, env=env)
        out = r.stdout + r.stderr
        passed = out.count('passed!')
        errs = re.findall(r'Error messages for (\w+):\s*\n\s*\n?(.*?)(?=\n\s*Run duration|\nError messages|\Z)', out, re.S)
        lines = [f'{passed} tests passed'] + [f'{k}: ' + re.sub(r'\s+', ' ', v)[:400] for k, v in errs]
        rep.section('Site tag tests', lines, 'An error about index-sources.json at the end is the test harness, not the brew.')
        rep.counts['site tag tests passed'] = passed
        for k, v in errs:
            rep.need(f'site test {k}: ' + re.sub(r'\s+', ' ', v)[:200])


# ------------------------------------------------------------------ Foundry
FOUNDRY_JS = ['creature-import-audit.js', 'creature-refine.js', 'creature-sidedata.js', 'entity-import.js', 'actor-summary.js', 'journal-import.js', 'pipeline.js']


def foundry_files(cfg, rep, brew_path):
    say('Foundry files')
    fdir = os.path.join(HERE, '..', 'foundry')
    sys.path.insert(0, fdir)
    import prepare_brew, foundry_entities
    slug = cfg['foundry.slug']
    out = {k: cfg.out(f'{slug}-{k}.json') for k in ('brew', 'foundry', 'entities', 'pipeline')}
    shutil.copyfile(brew_path, out['brew'])
    prepare_brew.main(brew_path, out['foundry'], [os.path.join(cfg.path('inputs.data'), b) for b in cfg['bases']])
    foundry_entities.main(brew_path, out['entities'], cfg.path('inputs.data'))
    pipe = {'label': cfg['foundry.label'], 'slug': slug, 'title': cfg['book.title'], 'source': cfg['book.source'],
            'files': {k: os.path.basename(v) for k, v in out.items() if k != 'pipeline'},
            'creaturePacks': cfg['foundry.creaturePacks'], 'spellPacks': cfg['foundry.spellPacks'], 'itemPacks': cfg['foundry.itemPacks']}
    if cfg['foundry.artMap']:
        pipe['artMap'] = os.path.basename(cfg['foundry.artMap'])
    json.dump(pipe, open(out['pipeline'], 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    lines = [f'{k}: {v}' for k, v in out.items()]
    mod = cfg.path('foundry.moduleDir')
    if mod:
        if not os.path.isdir(mod):
            rep.need(f'foundry.moduleDir {mod} does not exist')
        else:
            for f in list(out.values()) + [os.path.join(fdir, j) for j in FOUNDRY_JS] + ([cfg.path('foundry.artMap')] if cfg['foundry.artMap'] else []):
                shutil.copy2(f, os.path.join(mod, os.path.basename(f)))
            lines.append(f'copied to {mod} with the Foundry tools')
    lines.append('In Foundry (GM, browser console):')
    lines.append(f'eval(await fetch("/modules/dmm-creature-proto/pipeline.js").then(r => r.text())); '
                 f'await HbmPipeline.run("/modules/dmm-creature-proto/{slug}-pipeline.json")')
    rep.section('Foundry', lines, 'HbmPipeline.run builds every compendium; add { replace: true } to rebuild over an earlier run.')


def compare(cfg, rep):
    ref = cfg['foundry.reference']
    if not ref:
        rep.need('--compare needs foundry.reference')
        return
    mod = cfg.path('foundry.moduleDir')
    ours_dir = os.path.join(mod, 'out') if mod else cfg.path('output.dir')
    slug = cfg['foundry.slug']
    fdir = os.path.join(HERE, '..', 'foundry')
    jobs = [('actors', 'compare_actors.py', 'summary'), ('items', 'compare_items.py', 'items'), ('spells', 'compare_items.py', 'spells'),
            ('tables', 'compare_tables.py', 'tables'), ('journal', 'compare_journal.py', 'journal')]
    for key, script, ours in jobs:
        if key not in ref:
            continue
        mine = os.path.join(ours_dir, f'{slug}-{ours}.json')
        theirs = ref[key] if os.path.isabs(ref[key]) else os.path.join(cfg.base, ref[key])
        if not os.path.exists(mine):
            rep.need(f'compare {key}: {mine} not found (run HbmPipeline in Foundry first)')
            continue
        extra = ['--subs', ref['subs'] if os.path.isabs(ref['subs']) else os.path.join(cfg.base, ref['subs'])] if key == 'actors' and ref.get('subs') else []
        r = subprocess.run([sys.executable, os.path.join(fdir, script), mine, theirs] + extra, capture_output=True, text=True)
        path = cfg.out(f'{slug}-compare-{key}.txt')
        open(path, 'w', encoding='utf-8').write(r.stdout + r.stderr)
        rep.section(f'Compared with the reference: {key}', (r.stdout.rstrip().split('\n'))[:40], f'Full report: {os.path.basename(path)}', code=True)


# ------------------------------------------------------------------ main
def main(argv):
    if '--help-config' in argv:
        print(bookconfig.help_text())
        return 0
    args = [a for a in argv if not a.startswith('--')]
    if not args:
        print(__doc__)
        return 2
    try:
        cfg = bookconfig.Book(args[0])
    except bookconfig.ConfigError as e:
        print('config error:', e)
        return 2
    t0 = time.time()
    rep = Report(cfg['book.title'])
    brew = convert(cfg, rep, dump='--dump' in argv)
    path = cfg.out(cfg['output.file'])
    json.dump(brew, open(path, 'w', encoding='utf-8'), indent='\t', ensure_ascii=False)
    say(f'wrote {path}')
    if '--no-checks' not in argv:
        run_checks(cfg, rep, path)
    if cfg['foundry.enabled']:
        foundry_files(cfg, rep, path)
    if '--compare' in argv:
        compare(cfg, rep)
    rep.counts['seconds'] = round(time.time() - t0)
    rp = path[:-5] + '.report.md' if path.endswith('.json') else path + '.report.md'
    rep.write(rp)
    say(f'wrote {rp}')
    say(f"{len(rep.attention)} item(s) need your attention" + (':' if rep.attention else '.'))
    for x in rep.attention[:15]:
        say('  - ' + x[:160])
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
