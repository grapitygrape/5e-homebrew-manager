"""Markdown chapter ranges -> site bookData entries."""
import re, unicodedata
import tagger as T
import statblock as S
import pdftables as P

WARN = []
norm = lambda s: re.sub(r'[^a-z0-9]', '', re.sub(r'<[^>]+>', '', s).lower())


def clean_inline(s):
    s = re.sub(r'<span[^>]*></span>', '', s)
    s = re.sub(r'<sup>(.*?)</sup>', r'\1', s)
    s = re.sub(r'</?sup>|</?sub>|</?br/?>', '', s)
    s = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', s)
    s = re.sub(r'\[([^\]]+)\]\((https?://[^)]+)\)', r'{@link \1|\2}', s)
    return s.strip()


def md_table(lines):
    rows = []
    for l in lines:
        if re.match(r'^\|?\s*:?-{3,}', l.replace('|', '').strip() + '---') and set(l.replace('|', '').strip()) <= set('-: '):
            continue
        cells = [c.strip() for c in l.strip().strip('|').split('|')]
        rows.append(cells)
    if not rows:
        return None
    width = max(len(r) for r in rows)
    rows = [r + [''] * (width - len(r)) for r in rows]
    # drop empty columns
    keep = [i for i in range(width) if any(r[i] for r in rows)]
    rows = [[r[i] for i in keep] for r in rows]
    return rows


def tokenize(L, a, b, skip_spans):
    """Yield blocks for lines [a,b). skip_spans: dict start->(end, monster name)."""
    i = a
    para = []
    out = []
    emitted = set()

    def flush():
        if para:
            out.append(('p', ' '.join(x.strip() for x in para)))
            para.clear()
    while i < b:
        if i in skip_spans and i not in emitted:
            # (end, name[, tag]): replace lines [i, end) with a statblock embed of `tag` (default creature).
            # end == i inserts the embed and keeps the lines (a prose box that also has a converted entity).
            flush()
            end, nm, *tag = skip_spans[i]
            out.append(('statblock', nm) + tuple(tag))
            emitted.add(i)
            if end > i:
                i = end
            continue
        l = L[i]
        s = l.strip()
        if not s:
            flush()
            i += 1
            continue
        if s.startswith('!['):
            flush()
            out.append(('img', re.search(r'\(([^)]*)\)', s).group(1)))
            i += 1
            continue
        if s.startswith('#'):
            flush()
            lvl = len(s) - len(s.lstrip('#'))
            out.append(('h', lvl, clean_inline(s.lstrip('#').strip())))
            i += 1
            continue
        if s.startswith('|'):
            flush()
            j = i
            while j < b and L[j].strip().startswith('|'):
                j += 1
            out.append(('table', md_table(L[i:j])))
            i = j
            continue
        if re.match(r'^\s*[-*•]\s+', l) and not re.match(r'^\*\*', s):
            flush()
            items = []
            while i < b and (re.match(r'^\s*[-*•]\s+', L[i]) and not L[i].strip().startswith('**')):
                ind = len(L[i]) - len(L[i].lstrip())
                txt = re.sub(r'^\s*[-*•]\s+', '', L[i]).strip()
                if ind >= 2 and items:
                    items[-1] += ' ' + txt          # marker nests wrapped continuations
                else:
                    items.append(txt)
                i += 1
                while i < b and not L[i].strip():
                    i += 1
                    if i < b and not re.match(r'^\s*[-*•]\s+', L[i]):
                        i -= 1
                        break
            out.append(('list', items))
            continue
        if s.startswith('>'):
            flush()
            q = []
            while i < b and (L[i].strip().startswith('>') or (L[i].strip() == '' and i + 1 < b and L[i + 1].strip().startswith('>'))):
                if L[i].strip():
                    q.append(L[i].strip().lstrip('>').strip())
                i += 1
            out.append(('quote', [x for x in q if x]))
            continue
        para.append(s)
        i += 1
    flush()
    return out


def conv(s):
    return T.convert(clean_inline(s))


BOLD_LEAD = re.compile(r'^\*\*\*?([^*]{1,80}?)\*?\*\*\*?\s*([.:!?]?)\s*(.*)$')


def para_entry(s):
    m = BOLD_LEAD.match(s)
    if m:
        name, punct, rest = m.groups()
        name = name.strip()
        if (name.endswith(('.', ':', '!', '?')) or punct) and rest:
            return {'type': 'entries', 'name': name.rstrip('.:'), 'entries': [conv(rest)]}
    return conv(s)


def list_entry(items):
    out = []
    for it in items:
        m = BOLD_LEAD.match(it)
        if m and (m.group(1).strip().endswith(('.', ':', '!', '?')) or m.group(2)) and m.group(3):
            out.append({'type': 'item', 'name': clean_inline(m.group(1)).strip().rstrip('.:') + '.', 'entry': conv(m.group(3))})
        else:
            out.append(conv(it))
    return {'type': 'list', 'items': out}


def _roll_range(c):
    m = re.fullmatch(r'\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*', str(c))
    return (int(m.group(1)), int(m.group(2) or m.group(1))) if m else None


def continues_table(prev, t):
    """t carries on the dice table prev: same column labels, and its first roll follows prev's last one."""
    if not (isinstance(prev, dict) and prev.get('type') == 'table' and prev.get('colLabels') == t.get('colLabels')
            and re.fullmatch(r'd\d+', str((t.get('colLabels') or [''])[0])) and prev.get('rows') and t.get('rows')):
        return False
    a, b = _roll_range(prev['rows'][-1][0]), _roll_range(t['rows'][0][0])
    return bool(a and b and b[0] == a[1] + 1)


def table_entry(rows, caption=None):
    if not rows or len(rows) < 2:
        return None
    head = rows[0]
    body = rows[1:]
    # headerless numbered table (marker puts the separator under the first data row): "| 1 | The target takes ... |"
    if re.fullmatch(r'\d+(?:\s*[-–]\s*\d+)?', head[0].strip() or 'x') and all(re.fullmatch(r'\d+(?:\s*[-–]\s*\d+)?', (r[0] or '').strip()) for r in body if r and any(r)):
        top = max(int(re.split(r'\s*[-–]\s*', (r[0] or '0').strip())[-1] or 0) for r in rows if r and (r[0] or '').strip())
        n = top if top in (4, 6, 8, 10, 12, 20, 100) else len(rows)
        head = ['d%d' % n if n in (4, 6, 8, 10, 12, 20, 100) else '#'] + [''] * (len(head) - 1)
        body = rows
    # "d6 Hook" glued header
    if len(head) >= 1 and re.match(r'^d\d+\s+\w+', head[0]) and (len(head) == 1 or not head[1]):
        d, h = head[0].split(None, 1)
        head = [d, h] + head[2:]
    t = {'type': 'table'}
    if caption:
        t['caption'] = caption
    t['colLabels'] = [conv(h) for h in head]
    t['colStyles'] = ['col-2 text-center' if re.match(r'^d\d+$', head[0]) and i == 0 else '' for i in range(len(head))]
    if not any(t['colStyles']):
        del t['colStyles']
    # row-number cells "1 - 7" -> "1-7" (the site's dice-table test reads ranges without spaces)
    body = [[re.sub(r'^(\d+)\s*[-–]\s*(\d+)$', r'\1-\2', (r[0] or '').strip())] + r[1:] if r else r for r in body]
    t['rows'] = [[conv(c) for c in r] for r in body]
    if re.match(r'^d\d+$', head[0]) and len(head) >= 2:
        fixed, renumbered = [], False
        for k, r in enumerate(body):
            if not any(r):
                continue
            c0 = r[0].strip()
            if re.fullmatch(r'\d+(?:\s*[-–]\s*\d+)?', c0):
                # "| 10 | Barkskin spell ..." between 75-76 and 77-78: a number from the previous row's sentence
                prv = _roll_range(fixed[-1][0]) if fixed else None
                nxt = next((_roll_range(x[0]) for x in body[k + 1:] if x and (x[0] or '').strip()), None)
                cur = _roll_range(c0)
                if prv and nxt and cur and cur[0] != prv[1] + 1 and nxt[0] == prv[1] + 1 and len(fixed[-1]) == len(r):
                    fixed[-1] = [fixed[-1][0]] + [(x + ' ' + (c0 + ' ' if j == 0 else '') + y).strip() for j, (x, y) in enumerate(zip(fixed[-1][1:], r[1:]))]
                    continue
                fixed.append(r)
                continue
            first = next((x.strip() for x in r[1:] if x.strip()), '')
            last = next((x.strip() for x in reversed(fixed[-1][1:]) if x.strip()), '') if fixed else ''
            prv = _roll_range(fixed[-1][0]) if fixed else None
            nxt = next((_roll_range(x[0]) for x in body[k + 1:] if x and (x[0] or '').strip()), None)
            if not c0 and fixed and len(r) == len(fixed[-1]) and (re.match(r'[a-z0-9(]', first) and not re.search(r'[.!?)"”]$', last)
                                                                    or prv and nxt and nxt[0] == prv[1] + 1):
                # a row's sentence carried on to a line with no roll
                fixed[-1] = [fixed[-1][0]] + [(x + ' ' + y).strip() for x, y in zip(fixed[-1][1:], r[1:])]
                continue
            renumbered = True
            m = re.match(r'^(\d+)\s+(.*)$', c0)
            num = m.group(1) if m else str(len(fixed) + 1)
            rest = (m.group(2) if m else c0)
            txt = (rest + ' ' + ' '.join(r[1:])).strip()
            txt = re.sub(r'\s+\.\s*', '. ', txt)
            fixed.append([num, txt])
        if fixed != body and not renumbered:   # only continuation lines joined
            t['rows'] = [[conv(c) for c in r] for r in fixed]
        elif fixed != body:
            WARN.append(f'renumbered md d-table {head[:2]}')
            t['rows'] = [[conv(c) for c in r] for r in fixed]
            t['colLabels'] = [conv(head[0]), conv(head[1])]
            t['colStyles'] = ['col-2 text-center', 'col-10']
    return t


def pdf_table_entry(pt, caption=None):
    rows = []
    titled = pt['head'] not in ('Personality Trait', 'Bond', 'Flaw', 'Trap', 'Effect')
    for k, txt in pt['rows']:
        ttl, rest = P.split_title(txt) if titled else (None, txt)
        cell = '{@b %s} %s' % (ttl, conv(rest)) if ttl else conv(txt)
        rows.append([k.replace(' ', ''), cell])
    return {'type': 'table', 'caption': caption, 'colLabels': [pt['die'], pt['head']],
            'colStyles': ['col-1 text-center', 'col-11'], 'rows': rows} if caption else \
        {'type': 'table', 'colLabels': [pt['die'], pt['head']], 'colStyles': ['col-1 text-center', 'col-11'], 'rows': rows}


def recipe_entries(r, name):
    out = [conv(p) for p in r['intro']]
    meta = r['meta']
    if 'Game' in meta:
        out.append({'type': 'table', 'colLabels': ['Game', 'Time', 'Difficulty'], 'colStyles': ['col-5', 'col-4', 'col-3'],
                    'rows': [[conv(meta['Game']), conv(meta['Time']), conv(meta['Difficulty'])]]})
        out.append({'type': 'inset', 'entries': ['{@i %s}' % meta['flavour']]} if False else '{@i %s}' % meta['flavour'])
    else:
        WARN.append(f'recipe {name}: meta unparsed {meta}')
    out.append({'type': 'entries', 'name': 'Ingredients', 'entries': [{'type': 'list', 'columns': 2, 'items': [conv(x) for x in r['ingredients']]}]})
    for lab, txt in r['sections']:
        bullets = [x.strip() for x in txt.split('•')]
        body = [conv(bullets[0])] if bullets[0] else []
        if len(bullets) > 1:
            # last bullet may carry trailing prose after its first sentence
            items = []
            tail = None
            for bi, x in enumerate(bullets[1:]):
                if bi == len(bullets) - 2:
                    m = re.match(r'^(.*?[.!])\s+((?:Portions|On a|The |If ).*)$', x)
                    if m:
                        x, tail = m.group(1), m.group(2)
                items.append(conv(x))
            body.append({'type': 'list', 'items': items})
            if tail:
                body.append(conv(tail))
        out.append({'type': 'entries', 'name': lab, 'entries': body} if lab else body[0] if len(body) == 1 else {'type': 'entries', 'entries': body})
    return out


KL_LABELS = ['Kingdom Locations', 'Environment & Type of Lair', 'Environment', 'Type of Lair']


def kingdom_box(s):
    s = clean_inline(s)
    pat = '(' + '|'.join(re.escape(x) for x in KL_LABELS) + '):'
    parts = re.split(pat, s)
    items = []
    for i in range(1, len(parts) - 1, 2):
        items.append({'type': 'item', 'name': parts[i] + ':', 'entry': conv(parts[i + 1].strip())})
    return {'type': 'list', 'style': 'list-hang-notitle', 'items': items}


def pick_pdf_table(rows, ctx):
    rem = ctx['chapter_pdf']
    if not rem:
        return None
    cells = {norm(c)[:12] for r in rows for c in r if len(norm(c)) >= 6}
    for i, t in enumerate(rem):
        titles = {norm(P.split_title(x)[0] or x)[:12] for _, x in t['rows']} | {norm(x)[:12] for _, x in t['rows']}
        if cells & titles:
            t = rem.pop(i)
            nmd = sum(1 for r in rows[1:] if any(r))
            if len(t['rows']) < min(nmd, 6):
                WARN.append(f"pdf table p{t['page']} has {len(t['rows'])} rows < md {nmd}; keeping md")
                return None
            return t
    head = ' '.join(rows[0])
    if re.match(r'^\s*(d\d+|Adventure Hooks)', head):
        hw = re.sub(r'^\s*d\d+\s*', '', head).strip().split(' ')[0].lower() if re.match(r'^\s*d\d+', head) else 'hook'
        same = [t for t in rem if t['head'].lower().startswith(hw[:4])] if hw else rem
        if not same:
            return None
        t = same[0]
        rem.remove(t)
        nmd = sum(1 for r in rows[1:] if any(r))
        if len(t['rows']) < min(nmd, 6):
            WARN.append(f"pdf table p{t['page']} has {len(t['rows'])} rows < md {nmd}; keeping md")
            return None
        WARN.append(f'md d-table {head[:30]!r} matched by order to pdf p{t["page"]}')
        return t
    return None


def last_text_holder(e):
    """Find the last plain-string paragraph in document order (skipping location boxes/statblocks)."""
    if not isinstance(e, dict) or 'entries' not in e:
        return None
    for i in range(len(e['entries']) - 1, -1, -1):
        x = e['entries'][i]
        if isinstance(x, str):
            return e['entries'], i
        if isinstance(x, dict) and x.get('type') in ('entries', 'section'):
            r = last_text_holder(x)
            if r:
                return r
            continue
        if isinstance(x, dict) and x.get('type') in ('statblock', 'image') or (isinstance(x, dict) and x.get('style') == 'list-hang-notitle'):
            continue
        return None
    return None


def build_chapter(name, blocks, l1_titles, ctx):
    """blocks from tokenize; l1_titles: set of normalized headings that open a level-1 subsection."""
    root = {'type': 'section', 'name': name, 'entries': []}
    l1 = None
    l2 = None
    last_para_holder = None

    def target():
        return (l2 or l1 or root)['entries']

    pend_quote = None
    for bi, blk in enumerate(blocks):
        kind = blk[0]
        if kind in ('h', 'p') and re.fullmatch(r'd\d+ (Hook|Book|Event|Trap|Effect)s?', S.strip_md(blk[-1]).strip()):
            nxt = blocks[bi + 1] if bi + 1 < len(blocks) else None
            if nxt and nxt[0] == 'p' and re.match(r'^1\s', nxt[1]) and ctx['chapter_pdf']:
                pt = ctx['chapter_pdf'].pop(0)
                target().append(pdf_table_entry(pt))
                ctx['drop_next'] = True
                WARN.append(f"{name}: hooks flattened to a paragraph in md; replaced from PDF p{pt['page']}")
            continue
        if ctx.pop('drop_next', False):
            continue
        if kind == 'p' and re.fullmatch(r'\*[^*]{3,60}\*', blk[1].strip()):
            cands = [t for t in ctx['chapter_pdf'] if t['head'] not in ('Hook',)]
            if cands:
                ctx['chapter_pdf'].remove(cands[0])
                target().append(pdf_table_entry(cands[0], caption=blk[1].strip('* ')))
                WARN.append(f"{name}: md lost table under caption {blk[1]!r}; inserted PDF p{cands[0]['page']}")
                continue
        if kind == 'h':
            txt = S.strip_md(blk[2]).strip()
            n = norm(txt)
            if not n or n == norm(name) and l1 is None and l2 is None:
                continue
            if n in ctx['skip_headings']:
                continue
            if n in l1_titles or txt.lower().startswith('lair'):
                l1 = {'type': 'entries', 'name': re.sub(r'\s+', ' ', txt.replace(' – ', ': ')).replace('Lair :', 'Lair:'), 'entries': []}
                root['entries'].append(l1)
                l2 = None
            else:
                l2 = {'type': 'entries', 'name': txt, 'entries': []}
                (l1 or root)['entries'].append(l2)
            continue
        if kind == 'pdftable':
            target().append(blk[1])
            continue
        if kind == 'statblock':
            target().append({'type': 'statblock', 'tag': blk[2] if len(blk) > 2 else 'creature', 'name': blk[1], 'source': ctx['source']})
            continue
        if kind == 'img':
            ctx['images'].append((name, (l1 or {}).get('name'), blk[1]))
            continue
        if kind == 'p':
            s = blk[1]
            if s.startswith('Kingdom Locations'):
                target().append(kingdom_box(s))
                continue
            # attribution line for a preceding quote: "- Someone -"
            m = re.match(r'^[-–]\s*(.+?)\s*[-–]$', s)
            if m and target() and isinstance(target()[-1], str) and target()[-1].startswith(('"', '“')):
                q = target().pop()
                target().append({'type': 'quote', 'entries': [q.strip('"“” ')], 'by': conv(m.group(1))})
                continue
            prev = target()[-1] if target() else None
            # rejoin paragraphs split by a column/page break, an image, a heading or the location box
            if s[:1].islower() or s[:1] in '(,;':
                holder = last_text_holder(root)
                if holder is not None:
                    lst, idx = holder
                    if not re.search(r'[.!?:)”"’]\}?$', lst[idx]):
                        lst[idx] = lst[idx] + ' ' + conv(s)
                        WARN.append(f'{name}: rejoined split paragraph: ...{s[:40]!r}')
                        continue
            if isinstance(prev, dict) and prev.get('type') == 'list' and prev.get('style') != 'list-hang-notitle' and s[:1].islower():
                it = prev['items'][-1]
                if isinstance(it, dict):
                    it['entry'] += ' ' + conv(s)
                else:
                    prev['items'][-1] = it + ' ' + conv(s)
                continue
            target().append(para_entry(s))
            continue
        if kind == 'list' and len(blk[1]) == 1 and re.search(r'[-–]\s*$', blk[1][0]) and target() and isinstance(target()[-1], str) and target()[-1].startswith(('"', '“')):
            q = target().pop()
            target().append({'type': 'quote', 'entries': [q.strip('"“” ')], 'by': conv(re.sub(r'<[^>]+>', '', blk[1][0]).strip(' -–'))})
            continue
        if kind == 'list':
            if 'Adventure Hooks' in blk[1][0] and ctx['chapter_pdf']:
                pt = ctx['chapter_pdf'].pop(0)
                target().append({'type': 'entries', 'name': 'Adventure Hooks', 'entries': [pdf_table_entry(pt)]})
                WARN.append(f"{name}: hooks were a flattened md list; replaced from PDF p{pt['page']}")
                continue
            target().append(list_entry(blk[1]))
            continue
        if kind == 'quote':
            target().append({'type': 'inset', 'entries': [para_entry(x) for x in blk[1]]} if len(blk[1]) > 1 else para_entry(blk[1][0]))
            continue
        if kind == 'table':
            rows = blk[1]
            pt = pick_pdf_table(rows, ctx)
            if pt:
                target().append(pdf_table_entry(pt))
                continue
            te = table_entry(rows)
            if te:
                prev = target()[-1] if target() else None
                if continues_table(prev, te):   # a dice table split by a page break: one table
                    prev['rows'].extend(te['rows'])
                    WARN.append(f"joined a dice table continued after a page break: {te['colLabels'][:2]}")
                else:
                    target().append(te)
                ctx['md_tables'].append((name, rows[0][:3]))
            continue
    # drop empty subsections
    def prune(e):
        if isinstance(e, dict) and 'entries' in e:
            e['entries'] = [prune(x) for x in e['entries'] if not (isinstance(x, dict) and x.get('type') in ('entries',) and not x.get('entries'))]
        return e
    def prune2(e):
        if isinstance(e, dict) and 'entries' in e:
            e['entries'] = [prune2(x) for x in e['entries']]
            e['entries'] = [x for x in e['entries'] if not (isinstance(x, dict) and x.get('type') == 'entries' and not x.get('entries'))]
        return e
    return prune2(prune(root))


def anchor_outline(L, outline, pdf_page=None, window=1):
    """Anchor PDF bookmarks to markdown heading lines.

    With pdf_page (PDF page per line, e.g. from cleanup.pages_from_meta or the
    <span id="page-N"> markers) each bookmark is matched only against headings on
    its own page +-window, so reading-order scrambles and repeated titles
    ("Overview", "Area Details") cannot pull the anchor into another chapter.
    Without it, fall back to the forward search (exact title, then containment).
    Sets o['line'] (None when unmatched) and returns the unmatched titles."""
    def n(s):
        s = re.sub(r'<[^>]+>', '', s); s = re.sub(r'[*#_|]', '', s)
        return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', s).lower())
    heads = [(i, n(l)) for i, l in enumerate(L) if l.startswith('#')]
    used, pos = set(), 0
    if pdf_page is not None:
        # exact titles first, so a prefix match ("Millbrook" for "Millbrook Chapel") can't take another bookmark's heading
        for o in outline:
            t = n(re.sub(r'\s+', ' ', o['title']))
            o['_exact'] = next((i for i, h in heads if h == t and abs(pdf_page[i] - o['page']) <= window), None) if t else None
        taken = {o['_exact'] for o in outline if o['_exact'] is not None}
    for o in outline:
        o['title'] = re.sub(r'\s+', ' ', o['title']).strip()
        t = n(o['title'])
        o['line'] = None
        exact = o.pop('_exact', None)
        if not t:
            continue
        if pdf_page is not None:
            near = [(i, h) for i, h in heads if abs(pdf_page[i] - o['page']) <= window and i not in used]
            hit = next((i for i, h in near if h == t), None)
            if hit is None:
                hit = next((i for i, h in near if len(t) > 6 and i not in taken and (h.startswith(t) or t.startswith(h) and len(h) > 6)), None)
        else:
            hit = next((i for i, h in heads if i >= pos and h == t), None)
            if hit is None:
                hit = next((i for i, h in heads if i >= pos and len(t) > 6 and (t in h or h in t and len(h) > 6)), None)
        if hit is not None:
            o['line'] = hit
            used.add(hit)
            pos = hit + 1
    return [o['title'] for o in outline if o['line'] is None]


def insert_missing_headings(L, outline, pdf_page, levels=('#', '##', '###')):
    """Bookmarks whose title is artwork (decorative location titles, chapter title
    pages) have no markdown heading. Insert one before the first heading on the
    bookmark's PDF page. Run anchor_outline first; re-run it after.
    Returns (L, pdf_page, log)."""
    todo = [o for o in outline if o.get('line') is None]
    ins = []
    for o in todo:
        first = next((i for i in range(len(L)) if pdf_page[i] == o['page'] and L[i].startswith('#')), None)
        if first is None:
            first = next((i for i in range(len(L)) if pdf_page[i] == o['page']), None)
        if first is not None:
            ins.append((first, o))
    L, pdf_page = list(L), list(pdf_page)
    log = []
    for first, o in sorted(ins, key=lambda x: -x[0]):
        lv = levels[min(o['depth'], len(levels) - 1)]
        L[first:first] = [lv + ' ' + o['title'], '']
        pdf_page[first:first] = [o['page'], o['page']]
        log.append(f"inserted '{o['title']}' (p{o['page']}) before: {L[first + 2][:50]}")
    return L, pdf_page, log[::-1]


def swap_titled_tables(blocks, pdf_tables, pages, page_shift=0, log=None):
    """A heading "Mutations (1d20)" whose rows the markdown flattened or truncated: replace the blocks
    under it (up to the next heading) with the PDF table of the same title printed on the same pages
    (pdftables.titled_tables). pages: (first, last) printed page of the chapter. Uses each table once."""
    out, i, used = [], 0, set()
    while i < len(blocks):
        b = blocks[i]
        if b[0] == 'h':
            m = re.match(r'^(.*?)\s*\((?:1)?d(\d+)\)\s*$', S.strip_md(b[2]).strip())
            if m:
                cand = [t for t in pdf_tables if id(t) not in used and t['head'].lower() == m.group(1).lower().replace('’', "'")
                        and int(t['die']) == int(m.group(2)) and pages[0] - 1 <= t['page'] + page_shift <= pages[1] + 1]
                j = i + 1
                while j < len(blocks) and blocks[j][0] in ('p', 'table', 'list'):
                    j += 1
                md_tbl = next((blocks[k][1] for k in range(i + 1, j) if blocks[k][0] == 'table'), None)
                if cand and md_tbl:
                    # the reading-order text interleaves two-column tables; only trust it when it agrees with the markdown rows
                    def pre(x):
                        return re.sub(r'[^a-z]', '', S.strip_md(x).lower())[:18]
                    md_rows = [r for r in md_tbl if r and re.fullmatch(r'\d+(?:\s*[-–]\s*\d+)?', (r[0] or '').strip())]
                    agree = sum(1 for (k2, v), r in zip(cand[0]['rows'], md_rows) if pre(v) and pre(' '.join(r[1:])).startswith(pre(v)[:12]))
                    if len(md_rows) == len(cand[0]['rows']) and agree < 0.8 * len(md_rows):
                        if log is not None:
                            log.append(f"table '{cand[0]['head']}': PDF text disagrees with the markdown ({agree}/{len(md_rows)} rows), kept the markdown")
                        cand = []
                if not cand and not md_tbl:
                    # flattened rows in the markdown: "1 **Name**. text 2 **Name**. text ..."
                    txt = ' '.join(blocks[k][1] if blocks[k][0] == 'p' else ' '.join(blocks[k][1]) for k in range(i + 1, j))
                    parts = re.split(r'(?:(?<=^)|(?<=[.!?)"”*] ))(\d+(?:\s*[-–]\s*\d+)?) (?=\S)', txt)
                    rows = [[parts[q].replace('–', '-'), parts[q + 1].strip()] for q in range(1, len(parts) - 1, 2)]
                    nums = [int(r[0].split('-')[-1]) for r in rows]
                    if rows and nums == sorted(nums) and nums[-1] == int(m.group(2)) and int(rows[0][0].split('-')[0]) == 1:
                        pre_txt = parts[0].strip()
                        out.append(b)
                        if pre_txt:
                            out.append(('p', pre_txt))
                        out.append(('pdftable', {'type': 'table', 'colLabels': [f"d{m.group(2)}", m.group(1)],
                                                 'colStyles': ['col-2 text-center', 'col-10'], 'rows': [[k, conv(v)] for k, v in rows]}))
                        if log is not None:
                            log.append(f"table '{m.group(1)} (d{m.group(2)})' rebuilt from flattened markdown rows ({len(rows)} rows)")
                        i = j
                        continue
                if cand:
                    t = cand[0]
                    used.add(id(t))
                    out.append(b)
                    # an intro sentence between the title and row 1 is read into row 1: keep it as a paragraph instead
                    intro = [blocks[k][1] for k in range(i + 1, j) if blocks[k][0] == 'p']
                    rows = [list(r) for r in t['rows']]
                    for p_ in intro:
                        pp = S.strip_md(p_).strip()
                        if pp and S.strip_md(rows[0][1]).replace('’', "'").startswith(pp.replace('’', "'")[:40][2:]) or pp and pp[2:40] in rows[0][1][:60]:
                            k0 = rows[0][1].find(pp[-25:])
                            if k0 >= 0:
                                rows[0][1] = rows[0][1][k0 + 25:].strip()
                            out.append(('p', p_))
                    t = dict(t, rows=rows)
                    out.append(('pdftable', {'type': 'table', 'colLabels': [f"d{t['die']}", t['head']],
                                             'colStyles': ['col-2 text-center', 'col-10'], 'rows': [[k, conv(v)] for k, v in t['rows']]}))
                    if log is not None:
                        log.append(f"table '{t['head']} (d{t['die']})' from the PDF p{t['page']} ({j - i - 1} markdown blocks replaced)")
                    i = j
                    continue
        out.append(b)
        i += 1
    return out


def roll_table_entry(t, convert=None):
    """A pdfgeom.roll_tables table as a site table. Zero-based d100 tables ("00-03" ... "96-99") roll 1d100-1."""
    die = t['die']
    w = 2 if die == 100 else 1
    def label(r):
        f = (lambda n: f'{n:02d}') if t.get('zero') else str
        hi = '00' if r['hi'] == 100 and not t.get('zero') else f(r['hi'])
        return f(r['lo']) if r['lo'] == r['hi'] else f"{f(r['lo'])}-{hi}"
    rows = []
    for r in t['rows']:
        text = r['text']
        if r['name']:
            nm = r['name'] if r['name'][-1] in '!?.' else r['name'] + '.'
            text = f"**{nm}** {text}".strip()
        rows.append([label(r), convert(text) if convert else text])
    col = '{@dice 1d100-1|d100}' if t.get('zero') else f'd{die}'
    return {'type': 'table', 'colLabels': [col, re.sub(r'\s*\((?:1)?d\d+\)$', '', t['head'])],
            'colStyles': [f'col-{w} text-center', f'col-{12 - w}'], 'rows': rows}


def _plain(s):
    s = re.sub(r'\{@\w+ ([^}|]*)[^}]*\}', r'\1', str(s))
    return re.sub(r'[^a-z0-9]+', ' ', s.lower().replace('’', "'")).strip()


def _cells(x):
    if isinstance(x, str):
        return [x]
    if isinstance(x, dict):
        if x.get('type') == 'table':
            return [c for r in x.get('rows', []) + [x.get('colLabels', [])] for c in r if isinstance(c, str)]
        return [c for k in ('entries', 'items') for e in x.get(k, []) for c in _cells(e)]
    if isinstance(x, list):
        return [c for e in x for c in _cells(e)]
    return []


def place_roll_tables(data, tables, convert=None, log=None, elsewhere=()):
    """Put every roll table read from the page geometry (pdfgeom.roll_tables) into the book text, replacing what the
    markdown made of it: a table whose header row is really row 1, a two-roll-column table flattened side by side,
    rows run together into one paragraph, or nothing at all (a table printed into the page art).
    - The section is the one named "Head (dN)" / "Head"; a section that already holds a table with the same rolls
      and the same row texts is left alone.
    - Text that repeats the rows (3+ row texts) is removed from the whole book first; the table goes where the
      first removed piece was, else at the end of the section, else after the paragraph that introduces it
      ("roll ... on the table below"), as a captioned table.
    - Tables that live in an entity (`elsewhere`: backgrounds, items) are skipped.
    Returns the list of tables placed."""
    log = log if log is not None else []
    placed, made = [], set()
    other = {_plain(c) for c in _cells(list(elsewhere))}
    for t in tables:
        keys = [_plain(((r['name'] + ' ') if r['name'] else '') + r['text'])[:40] for r in t['rows']]
        keys = [k for k in keys if len(k) > 6]
        if sum(1 for k in keys if any(k[:25] in o for o in other)) >= min(3, len(keys)):
            continue   # an entity's table (a background's Personality Trait)
        new = roll_table_entry(t, convert)
        made.add(id(new))
        head = _plain(t['head'])
        # 1. find sections by name
        secs = []
        def find(x, parent):
            if isinstance(x, dict):
                nm = _plain(x.get('name', ''))
                if x.get('type') in ('entries', 'section', 'inset') and (nm == head or re.sub(r' 1?d\d+$', '', nm) == head):
                    secs.append(x)
                for k in ('entries', 'items', 'data'):
                    if isinstance(x.get(k), list):
                        find(x[k], x)
            elif isinstance(x, list):
                for e in x:
                    find(e, parent)
        find(data, None)
        # prefer a section whose name carries the die
        secs.sort(key=lambda s: 0 if re.search(r'\(1?d%d\)' % t['die'], s.get('name', '')) else 1)
        # 2. already right?
        def good_table(x):
            if not (isinstance(x, dict) and x.get('type') == 'table'):
                return False
            lab = _plain((x.get('colLabels') or [''])[0])
            if not re.fullmatch(r'(1)?d%d' % t['die'] + r'|dice 1d100 1 d100', lab) or len(x.get('rows', [])) != len(t['rows']):
                return False
            txt = {_plain(' '.join(c for c in r[1:] if isinstance(c, str)))[:25] for r in x['rows']}
            return all(k[:25] in txt for k in keys)
        if secs and any(good_table(e) for e in _cells_objs(secs[0])):
            log.append(f"roll table {t['head']} (d{t['die']}, p{t['page']}): the book text already has it")
            continue
        # 3. remove what repeats the rows
        removed_at, removed = [], []
        def prune(lst, owner):
            i = 0
            while i < len(lst):
                x = lst[i]
                cells = [_plain(c) for c in _cells(x)]
                joined = ' '.join(cells)
                hits = sum(1 for k in keys if k[:25] in joined)
                ws = joined.split()
                sh = [' '.join(ws[j:j + 4]) for j in range(len(ws) - 3)]
                cover = sum(1 for g in sh if g in row_text) / len(sh) if sh else 0
                if isinstance(x, str) and len(ws) >= 6 and cover >= 0.7 and in_section[0]:
                    hits = max(hits, len(keys))   # a run of row text, whatever row it starts with
                small = isinstance(x, str) or (isinstance(x, dict) and x.get('type') in ('table', 'list') and id(x) not in made)
                if isinstance(x, dict) and x.get('type') == 'table' and small:
                    # a table is this one only if its roll labels are too (Inner City and Outer City share row names)
                    labs = {_plain(c) for r in x.get('rows', []) + [x.get('colLabels', [])] for c in r[:3] if isinstance(c, str) and re.fullmatch(r'[\d\s–-]+', c)}
                    small = len(labs & ours) >= len(ours) // 2
                if small and hits >= min(3, len(keys)) and (isinstance(x, str) or hits >= len(keys) // 2):
                    removed_at.append((lst, i))
                    removed.append(joined[:90])
                    lst.pop(i)
                    continue
                if isinstance(x, dict):
                    for k in ('entries', 'items', 'data'):
                        if isinstance(x.get(k), list):
                            prune(x[k], x)
                i += 1
        ours = {_plain(r) for r in (row[0] for row in new['rows'])}
        row_text = ' '.join(_plain(f"{r['lo']} {r['name']} {r['text']}") for r in t['rows'])
        in_section = [True]
        if secs:
            prune(secs[0]['entries'], secs[0])
        inside = len(removed_at)
        in_section[0] = not secs
        prune(data, None)
        if inside:   # where the section's own copy was
            lst, i = removed_at[0]
            lst.insert(i, new)
            where = 'replaced ' + ' | '.join(removed)
        elif removed_at and not secs:
            lst, i = removed_at[0]
            lst.insert(i, new)
            where = 'replaced ' + ' | '.join(removed)
        elif secs:
            ents = secs[0]['entries']
            spot = next((j + 1 for j, e in enumerate(ents) if isinstance(e, str) and (e.rstrip().endswith(':') or re.search(r'\btable\b', e))), None)
            if removed:
                log.append(f"roll table {t['head']}: dropped stray copies outside its section: " + ' | '.join(removed))
            if spot is not None:
                ents.insert(spot, new)
                where = 'after the introduction in ' + secs[0]['name']
            else:
                ents.append(new)
                where = 'appended to ' + secs[0]['name']
        else:
            spot = None
            def intro(x):
                nonlocal spot
                if spot:
                    return
                if isinstance(x, dict):
                    for k in ('entries', 'items', 'data'):
                        v = x.get(k)
                        if isinstance(v, list):
                            for j, e in enumerate(v):
                                if isinstance(e, str) and re.search(r'table below', e, re.I) and re.search(r'\b%s' % re.escape(head.split()[0][:6]), _plain(e)):
                                    spot = (v, j + 1)
                                    return
                                intro(e)
                elif isinstance(x, list):
                    for e in x:
                        intro(e)
            intro({'entries': data})
            if not spot:
                log.append(f"roll table {t['head']} (d{t['die']}, p{t['page']}): no place found")
                continue
            new['caption'] = f"{t['head']} (d{t['die']})"
            spot[0].insert(spot[1], new)
            where = 'after its introduction'
        if any(r.get('ocr') for r in t['rows']):
            where += ', text read by OCR from the page art: proofread'
        if t.get('gaps'):
            where += f", rows {t['gaps']} not printed"
        log.append(f"roll table {t['head']} (d{t['die']}, p{t['page']}): {where}")
        placed.append(t)
    return placed


def _cells_objs(sec):
    out = []
    def w(x):
        if isinstance(x, dict):
            out.append(x)
            for k in ('entries', 'items'):
                for e in x.get(k, []) if isinstance(x.get(k), list) else []:
                    w(e)
    w(sec)
    return out
