"""Extract dN tables and recipe boxes from pdftotext (reading-order) output."""
import re

ITEM_RE = re.compile(r'^(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)$')


def pages(path):
    return open(path, encoding='utf-8').read().split('\f')


def dn_tables(pgs):
    out = []
    for pi, p in enumerate(pgs):
        for m in re.finditer(r'(?m)^(d\d+)\n\n(\w[\w ]*)\n', p):
            die, head = m.group(1), m.group(2)
            rest = p[m.end():].split('\n')
            rows = []
            cur = None
            i = 0
            while i < len(rest):
                line = rest[i].strip()
                if ITEM_RE.match(line) and (cur is None or cur[1]):
                    cur = [line.replace('–', '-'), []]
                    rows.append(cur)
                    i += 1
                    continue
                if not line:
                    if cur is not None and cur[1]:
                        # blank after text: next must be an item number, else stop
                        j = i + 1
                        while j < len(rest) and not rest[j].strip():
                            j += 1
                        if j < len(rest) and ITEM_RE.match(rest[j].strip()):
                            i = j
                            continue
                        break
                    i += 1
                    continue
                if cur is None:
                    break
                cur[1].append(line)
                i += 1
            rows = [(k, join_lines(v)) for k, v in rows]
            out.append({'page': pi + 1, 'die': die, 'head': head, 'rows': rows})
    return out


def join_lines(lines):
    s = ''
    for l in lines:
        l = l.strip()
        if not s:
            s = l
        elif s.endswith('-') and not s.endswith(' -') and l[:1].islower():
            s = s[:-1] + l
        else:
            s += ' ' + l
    return s.replace('­', '').strip()


def split_title(text):
    m = re.match(r'^(.{2,80}?[.!?])\s+(.*)$', text)
    if m and len(m.group(1).split()) <= 10:
        return m.group(1), m.group(2)
    return None, text


LABELS = ['Preparation:', 'Warning:', 'Effect:', 'Adverse Effect:', 'Adverse Effects:']


def recipe(pgs, first, last, title):
    """Parse a recipe from pdf pages [first,last] (1-based)."""
    txt = '\n'.join(pgs[first - 1:last])
    txt = re.sub(r'(?m)^\s*-\s*\d+\s*-\s*$', '', txt)          # page numbers
    txt = re.sub(r'(?m)^(Here Come the Monster|﻿)\s*$', '', txt)
    lines = [l.rstrip() for l in txt.split('\n')]
    norm = lambda s: re.sub(r'\W', '', s.lower())
    t = norm(title)
    idx = [i for i, l in enumerate(lines) if norm(l) == t]
    if not idx:
        return None, 'title not found'
    start = idx[0]
    # intro: from first title to box title (second occurrence)
    box = idx[1] if len(idx) > 1 else None
    intro = lines[start + 1:box] if box else []
    body = lines[box + 1:] if box else lines[start + 1:]
    for bi, l in enumerate(body):
        if re.match(r'^d\d+$', l.strip()):
            cut = bi - 1 if bi and body[bi - 1].strip() and not body[bi - 1].startswith('‐') else bi
            body = body[:cut]
            break
    ingredients, rest, meta = [], [], []
    stage = 'meta'
    for l in body:
        s = l.strip()
        if stage == 'meta':
            if s == 'Ingredients':
                stage = 'body'
                continue
            meta.append(s)
            continue
        if re.match(r'^[‐\-–]\s+\S', s) and len(s) < 60:
            ingredients.append(re.sub(r'^[‐\-–]\s+', '', s))
            continue
        rest.append(s)
    # meta: Game / Time / Difficulty: x / <game value> / <time value> / <flavour>
    mparas = [join_lines(p.split('\n')) for p in '\n'.join(meta).split('\n\n') if p.strip()]
    mparas = [p for p in mparas if p not in ('Game', 'Time')]
    diff = next((p for p in mparas if p.startswith('Difficulty')), None)
    vals = [p for p in mparas if not p.startswith('Difficulty')]
    meta_obj = {'Difficulty': diff.split(':', 1)[1].strip() if diff else ''}
    if len(vals) >= 3:
        meta_obj['Game'], meta_obj['Time'], meta_obj['flavour'] = vals[0], vals[1], ' '.join(vals[2:])
    else:
        meta_obj['raw'] = vals
    # body text: join, then split at labels
    btxt = join_lines([x for x in rest if x])
    pat = '(' + '|'.join(re.escape(x) for x in LABELS) + ')'
    parts = re.split(pat, btxt)
    sections = []
    lead = parts[0].strip()
    if lead:
        sections.append((None, lead))
    for i in range(1, len(parts) - 1, 2):
        sections.append((parts[i].rstrip(':'), parts[i + 1].strip()))
    ipars = [join_lines(p.split('\n')) for p in '\n'.join(intro).split('\n\n') if p.strip()]
    return {'intro': ipars, 'meta': meta_obj, 'ingredients': ingredients, 'sections': sections}, None


def titled_tables(pages):
    """Tables headed "Title (1dN)" / "Title (dN)" in pdftotext reading order:

        Personality Trait (1d8)
        1

        I consider myself a renowned monster slayer, ...

        2
        ...

    pages: list of page texts (pages(path)). Returns [{'page', 'head', 'die', 'rows': [(num, text)]}]
    with exactly N rows numbered 1..N (or ranges covering 1..N); anything else is dropped."""
    out = []
    for pi, txt in enumerate(pages):
        lines = txt.split('\n')
        for i, l in enumerate(lines):
            m = re.match(r'^(.{2,60}?)\s*\((?:1)?d(\d+)\)\s*$', l.strip())
            if not m:
                continue
            die = int(m.group(2))
            rows, cur, num, expect = [], [], None, 1
            for l2 in lines[i + 1:]:
                s = l2.strip()
                rm = re.fullmatch(r'(\d+)(?:\s*[-–]\s*(\d+))?', s)
                if rm and int(rm.group(1)) == expect:
                    if num is not None:
                        rows.append((num, ' '.join(cur).strip()))
                    num, cur = s.replace('–', '-'), []
                    expect = int(rm.group(2) or rm.group(1)) + 1
                    continue
                if re.match(r'^.{2,60}?\s*\((?:1)?d\d+\)\s*$', s):
                    break
                if num is not None:
                    if not s and cur and expect > die:   # last row: ends at its paragraph break
                        break
                    if s:
                        cur.append(s)
            if num is not None and cur:
                rows.append((num, ' '.join(cur).strip()))
            if rows and expect - 1 == die:
                out.append({'page': pi + 1, 'head': m.group(1).strip(), 'die': die,
                            'rows': [(k, re.sub(r'\s+', ' ', v.replace('­', ''))) for k, v in rows]})
    return out
