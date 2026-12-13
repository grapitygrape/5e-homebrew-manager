"""Geometry-based dN table extraction (pdfplumber). Handles 2-column pages and vertically centred row numbers,
which defeat both the markdown export and reading-order pdftotext."""
import re
import pdfplumber

HEADS = ('Personality Trait', 'Ideal', 'Bond', 'Flaw', 'Hook', 'Effect', 'Event', 'Trap', 'Book', 'Rumors', 'Rumor')


def dn_tables(pdf_path, pages, titled=False):
    """titled=True also reads tables headed "Title (1dN)" (the number column sits under the title's first word)."""
    out = []
    with pdfplumber.open(pdf_path) as pdf:
        for pno in pages:
            page = pdf.pages[pno - 1].dedupe_chars()
            words = page.extract_words(keep_blank_chars=False, use_text_flow=False, extra_attrs=['size'])
            mid = page.width / 2
            cands = []
            for i, w in enumerate(words):
                m = re.fullmatch(r'd(\d+)', w['text'])
                if m:   # "d6 Personality Trait"
                    same = [x for x in words if abs(x['top'] - w['top']) < 2 and x['x0'] > w['x1'] and x['x0'] - w['x1'] < 60]
                    if not same:
                        continue
                    head = ' '.join(x['text'] for x in sorted(same, key=lambda x: x['x0']))
                    hv = next((h for h in HEADS if head.startswith(h)), None)
                    if hv:
                        cands.append((w, int(m.group(1)), hv))
                    continue
                m = re.fullmatch(r'\((?:1)?d(\d+)\)', w['text'])
                if m and titled:   # "Personality Trait (1d8)": the title is the run of words to its left on the same line
                    left_words = sorted([x for x in words if abs(x['top'] - w['top']) < 2 and x['x1'] <= w['x0'] + 1], key=lambda x: -x['x0'])
                    run, edge = [], w['x0']
                    for x in left_words:
                        if edge - x['x1'] > 12:
                            break
                        run.append(x)
                        edge = x['x0']
                    if run:
                        anchor = min(run, key=lambda x: x['x0'])
                        cands.append((anchor, int(m.group(1)), ' '.join(x['text'] for x in sorted(run, key=lambda x: x['x0']))))
            for w, n, hv in cands:
                left = w['x0'] - 4
                right = mid if w['x0'] < mid else page.width
                below = [x for x in words if x['top'] > w['bottom'] + 1 and left <= x['x0'] < right - 2]
                nums = sorted([x for x in below if re.fullmatch(r'\d{1,2}', x['text']) and x['x0'] < w['x0'] + 14], key=lambda x: x['top'])
                # keep the first run 1..n
                seq, want = [], 1
                for x in nums:
                    if int(x['text']) == want:
                        seq.append(x)
                        want += 1
                    if want > n:
                        break
                if len(seq) < n:
                    continue
                numset = {id(x) for x in seq}
                txt = [x for x in below if id(x) not in numset and x['x0'] >= w['x0'] + 10]
                lh = 12
                ylo, yhi = seq[0]['top'] - 3 * lh, seq[-1]['top'] + 3 * lh
                ylo = max(ylo, w['bottom'] + 1)
                body_size = sorted(x['size'] for x in txt)[len(txt) // 2] if txt else 0
                txt = [x for x in txt if ylo <= x['top'] <= yhi and x['size'] <= body_size + 0.6]   # drop the next table's title
                # cluster into lines
                lines = []
                for x in sorted(txt, key=lambda x: (round(x['top']), x['x0'])):
                    if lines and abs(lines[-1]['top'] - x['top']) < 3:
                        lines[-1]['words'].append(x)
                    else:
                        lines.append({'top': x['top'], 'words': [x]})
                # the table ends at the first paragraph gap beyond the last number, and starts after the last gap
                # above the first number (an intro sentence between the title and row 1 is not part of row 1)
                if len(lines) > 2:
                    gaps = sorted(lines[j + 1]['top'] - lines[j]['top'] for j in range(len(lines) - 1))
                    lg = gaps[len(gaps) // 2]
                    keep = [ln for ln in lines if seq[0]['top'] - 2 <= ln['top'] <= seq[-1]['top'] + 2]
                    if keep:
                        below_last = [ln for ln in lines if ln['top'] > seq[-1]['top'] + 2]
                        prev = max(k2['top'] for k2 in keep)
                        for ln in below_last:
                            if ln['top'] - prev > 1.6 * lg:
                                break
                            keep.append(ln); prev = ln['top']
                        above = sorted([ln for ln in lines if ln['top'] < seq[0]['top'] - 2], key=lambda x: -x['top'])
                        prev = min(k2['top'] for k2 in keep)
                        for ln in above:
                            if prev - ln['top'] > 1.6 * lg:
                                break
                            keep.append(ln); prev = ln['top']
                        lines = sorted(keep, key=lambda x: x['top'])
                rows = {k: [] for k in range(n)}
                for ln in lines:
                    k = min(range(n), key=lambda k: abs(seq[k]['top'] - ln['top']))
                    if abs(seq[k]['top'] - ln['top']) > 3 * lh:
                        continue
                    rows[k].append(' '.join(x['text'] for x in sorted(ln['words'], key=lambda x: x['x0'])))
                # Row numbers are vertically centred, so "nearest number" can misassign the lines of a tall row
                # (the next row then starts mid-sentence). Then split at the largest gap between row numbers.
                if any(rows[k] and rows[k][0][:1].islower() for k in range(n)):
                    alt = {k: [] for k in range(n)}
                    bounds = []
                    for k in range(n - 1):
                        span = [ln for ln in lines if seq[k]['top'] - 2 <= ln['top'] <= seq[k + 1]['top'] + 2]
                        cut = (seq[k]['top'] + seq[k + 1]['top']) / 2
                        gaps = [(span[j + 1]['top'] - span[j]['top'], (span[j + 1]['top'] + span[j]['top']) / 2) for j in range(len(span) - 1)]
                        if gaps:
                            cut = max(gaps)[1]
                        bounds.append(cut)
                    for ln in lines:
                        if not (seq[0]['top'] - 3 * lh <= ln['top'] <= seq[-1]['top'] + 3 * lh):
                            continue
                        alt[sum(1 for b in bounds if ln['top'] > b)].append(' '.join(x['text'] for x in sorted(ln['words'], key=lambda x: x['x0'])))
                    if not any(alt[k] and alt[k][0][:1].islower() for k in range(n)):
                        rows = alt
                res = []
                for k in range(n):
                    s = ''
                    for l in rows[k]:
                        s = (s[:-1] + l) if s.endswith('-') else (s + ' ' + l).strip()
                    res.append((str(k + 1), s))
                if all(r[1] for r in res):
                    out.append({'page': pno, 'die': 'd%d' % n, 'head': hv, 'rows': res, 'col': 0 if w['x0'] < mid else 1, 'top': w['top']})
    return out


ABIL = ('STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA')


def ability_scores(pdf_path, page_hits):
    """Read ability scores straight from page geometry when the markdown lost the
    STR..CHA table (marker drops or moves it in two-column stat blocks).

    page_hits: [(name, pdf_page, hp_text)] where hp_text is the printed Hit Points
    value ("5 (2d6 - 2)") used to find the right stat block on a page that holds two.
    Returns {name: [str, dex, con, int, wis, cha]} for the ones it could read."""
    out = {}
    with pdfplumber.open(pdf_path) as pdf:
        for name, pno, hp in page_hits:
            for p in (pno, pno + 1, pno - 1):
                if not 1 <= p <= len(pdf.pages):
                    continue
                page = pdf.pages[p - 1].dedupe_chars()
                words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
                # the stat block: the "Hit" word followed by "Points" and the HP value
                hp_num = re.match(r'\d+', hp or '')
                anchor = None
                for i, w in enumerate(words[:-2]):
                    if w['text'] == 'Hit' and words[i + 1]['text'] == 'Points' and (not hp_num or words[i + 2]['text'] == hp_num.group(0)):
                        anchor = w
                        break
                if not anchor:
                    continue
                heads = [w for w in words if w['text'] in ABIL and w['top'] > anchor['top'] and abs(w['x0'] - anchor['x0']) < 260]
                rows = {}
                for w in heads:
                    rows.setdefault(round(w['top'] / 3), []).append(w)
                row = next((sorted(r, key=lambda w: w['x0']) for k, r in sorted(rows.items())
                            if len({w['text'] for w in r}) >= 5), None)
                if not row:
                    continue
                top = row[0]['top']
                vals = [w for w in words if top + 4 < w['top'] < top + 30 and re.fullmatch(r'\d{1,2}', w['text'])]
                scores = []
                for h in row:
                    cx = (h['x0'] + h['x1']) / 2
                    best = min(vals, key=lambda w: abs((w['x0'] + w['x1']) / 2 - cx - 6), default=None)
                    scores.append(int(best['text']) if best and abs((best['x0'] + best['x1']) / 2 - cx) < 25 else None)
                if len(row) == 6 and None not in scores:
                    out[name] = scores
                    break
    return out


def ability_table_2024(pdf_path, page_hits, expect=None):
    """The 2024 stat block's ability table, read from page geometry: each of STR..CHA is followed on its row by the
    score, the modifier and the save. page_hits: [(name, pdf_page, hp_text)] as for ability_scores().
    expect: {name: scores the markdown has}; another stat block with the same HP on a neighbouring page loses to the
    one that agrees. Returns {name: ([str..cha scores], [str..cha saves])} for the ones it could read."""
    out = {}
    expect = expect or {}
    num = lambda t: int(t.replace('−', '-').replace('–', '-'))
    with pdfplumber.open(pdf_path) as pdf:
        for name, pno, hp in page_hits:
            for p in (pno, pno + 1, pno - 1):
                if not 1 <= p <= len(pdf.pages):
                    continue
                words = pdf.pages[p - 1].dedupe_chars().extract_words(keep_blank_chars=False, use_text_flow=False)
                hp_num = re.match(r'\d+', hp or '')
                anchor = next((w for i, w in enumerate(words[:-1]) if w['text'] in ('HP', 'HP:') and (not hp_num or words[i + 1]['text'] == hp_num.group(0))), None)
                if not anchor:
                    continue
                # STR is the first one below the HP line in the same column; the rest sit on its row and the next,
                # to its right (a page with two stat blocks side by side has another STR..CHA table)
                strs = [w for w in words if w['text'] == 'STR' and anchor['top'] < w['top'] < anchor['top'] + 120 and abs(w['x0'] - anchor['x0']) < 40]
                if not strs:
                    continue
                st = min(strs, key=lambda w: w['top'])
                labels = {'STR': st}
                for w in words:
                    if w['text'] in ABIL and w['text'] != 'STR' and st['top'] - 3 < w['top'] < st['top'] + 30 and st['x0'] - 20 < w['x0'] < st['x0'] + 260:
                        if w['text'] not in labels or w['top'] < labels[w['text']]['top']:
                            labels[w['text']] = w
                if len(labels) < 6:
                    continue
                scores, saves = [], []
                for k in ('STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'):
                    h = labels[k]
                    nxt = min((l['x0'] for l in labels.values() if abs(l['top'] - h['top']) < 3 and l['x0'] > h['x0']), default=h['x0'] + 90)
                    row = sorted((w for w in words if abs(w['top'] - h['top']) < 3 and h['x1'] <= w['x0'] < nxt
                                  and re.fullmatch(r'[+\-−–]?\d{1,2}', w['text'])), key=lambda w: w['x0'])
                    if len(row) < 3:
                        break
                    scores.append(num(row[0]['text']))
                    saves.append(num(row[2]['text']))
                if len(scores) == 6:
                    if name not in out:
                        out[name] = (scores, saves)
                    if scores == expect.get(name) or name not in expect:
                        out[name] = (scores, saves)
                        break
    return out


ROLL = re.compile(r'^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$')


def _merge_ranges(words):
    """"1", "-", "7" printed as three words -> one "1-7" word."""
    out, i = [], 0
    ws = sorted(words, key=lambda x: (round(x['top']), x['x0']))
    while i < len(ws):
        w = ws[i]
        if i + 2 < len(ws) and re.fullmatch(r'\d{1,3}', w['text']) and ws[i + 1]['text'] in '-–' and re.fullmatch(r'\d{1,3}', ws[i + 2]['text']) \
                and abs(ws[i + 2]['top'] - w['top']) < 2 and ws[i + 2]['x0'] - w['x1'] < 16:
            out.append(dict(w, text=f"{w['text']}-{ws[i + 2]['text']}", x1=ws[i + 2]['x1']))
            i += 3
            continue
        out.append(w)
        i += 1
    return out


def ocr_lines(pdf_path, pno, bbox, dpi=400):
    """Text lines inside bbox (PDF points) read by tesseract from the rendered page, for text the PDF only has as
    an image (some tables are printed into the page's background art). Returns [{'top', 'x0', 'text'}] in points."""
    import subprocess, tempfile, os
    from PIL import Image
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(['pdftoppm', '-f', str(pno), '-l', str(pno), '-r', str(dpi), '-png', pdf_path, td + '/p'], check=True)
        png = next(os.path.join(td, f) for f in os.listdir(td) if f.endswith('.png'))
        im = Image.open(png)
        s = dpi / 72
        x0, top, x1, bottom = bbox
        im.crop((int(x0 * s), int(top * s), int(x1 * s), int(bottom * s))).convert('L').save(td + '/c.png')
        tsv = subprocess.run(['tesseract', td + '/c.png', '-', '--psm', '4', 'tsv'], capture_output=True, text=True).stdout
    lines = {}
    for row in tsv.splitlines()[1:]:
        f = row.split('\t')
        if len(f) < 12 or not f[11].strip() or float(f[10]) < 30:
            continue
        key = (f[2], f[3], f[4])
        y = top + int(f[7]) / s
        ln = lines.setdefault(key, {'top': y, 'x0': x0 + int(f[6]) / s, 'words': []})
        ln['top'] = min(ln['top'], y)
        ln['words'].append(f[11])
    return [{'top': l['top'], 'x0': l['x0'], 'text': ' '.join(l['words'])} for l in sorted(lines.values(), key=lambda l: l['top'])]


def roll_tables(pdf_path, pages, ocr=True, untitled=True):
    """Roll tables headed "Title (dN)" / "Title (1dN)" in any layout the printed book uses: rows in one column,
    split over two side-by-side roll columns ("00-03 ... 48-51 | 52-55 ... 96-99"), or continued in the page's
    other column. Rows are single numbers or ranges; "00" is the d100 zero ("00-03"), "97-00" ends at 100.
    A row's bold lead-in becomes its name ("Rampant Mutation!"). When a row's text is part of the page art,
    the text comes from OCR (ocr=True) and the row is marked 'ocr'.
    Returns [{'page', 'head', 'die', 'zero': bool, 'rows': [{'lo', 'hi', 'name', 'text', 'ocr'}]}]."""
    out = []
    with pdfplumber.open(pdf_path) as pdf:
        for pno in pages:
            page = pdf.pages[pno - 1].dedupe_chars()
            words = page.extract_words(keep_blank_chars=False, use_text_flow=False, extra_attrs=['size', 'fontname'])
            if not words:
                continue
            body = sorted(w['size'] for w in words)[len(words) // 2]
            mid = page.width / 2
            rolls = [w for w in _merge_ranges([w for w in words if w['size'] <= body + 2]) if ROLL.match(w['text'])]
            # roll columns: centres that line up with at least two other roll words
            cols = []
            for w in rolls:
                c = (w['x0'] + w['x1']) / 2
                if sum(1 for v in rolls if abs((v['x0'] + v['x1']) / 2 - c) < 5 or abs(v['x0'] - w['x0']) < 3) >= 3:
                    cols.append(w)
            used = set()
            for t in words:
                m = re.fullmatch(r'\((?:1)?d(\d+)\)', t['text'])
                if not m or t['size'] < body + 4:
                    continue
                die = int(m.group(1))
                left = sorted([x for x in words if abs(x['top'] - t['top']) < 3 and x['x1'] <= t['x0'] + 1], key=lambda x: -x['x0'])
                run, edge = [], t['x0']
                for x in left:
                    if edge - x['x1'] > 14:
                        break
                    run.append(x)
                    edge = x['x0']
                head = ' '.join(x['text'] for x in sorted(run, key=lambda x: x['x0']))
                if not head:
                    continue
                cand = [w for w in cols if w['top'] > t['top'] + 2 or (w['x0'] > mid) != (t['x0'] > mid)]
                last = die - 1 if any(ROLL.match(w['text']).group(1) in ('0', '00') for w in cand) and die == 100 else die
                seq, gaps = _roll_sequence(cand, t, mid, last)
                zero = bool(seq) and seq[0][0] == 0
                if not seq or seq[-1][1] < last:
                    continue
                tb = _roll_rows(pdf_path, pno, page, words, seq, head, die, zero, mid, cols, ocr)
                tb['gaps'] = gaps
                used.update(id(w) for _, _, w in seq)
                out.append(tb)
            if not untitled:
                continue
            # untitled tables: a run 1..N (N a die size) of roll numbers under a heading or an introducing sentence
            for w1 in sorted([w for w in cols if w['text'] == '1' and id(w) not in used], key=lambda w: (w['x0'] > mid, w['top'])):
                if id(w1) in used:
                    continue
                t = dict(w1, top=w1['top'] - 1)
                pool = [w for w in cols if (id(w) not in used and w['top'] >= w1['top'] - 1 or (w['x0'] > mid) != (w1['x0'] > mid))
                        and (w is w1 or ROLL.match(w['text']).group(1) not in ('0', '00', '1'))]   # the run starts at w1
                seq, _ = _roll_sequence(pool, t, mid, 100, allow_gap=False)
                if not seq or seq[0][2] is not w1 or len(seq) < 3 or seq[-1][1] not in (4, 6, 8, 10, 12, 20):
                    continue
                die = seq[-1][1]
                # a numbered column headed "Level" (exhaustion levels, spell levels) is a lookup, not a roll
                if any(re.fullmatch(r'Levels?|Lvl|Tier|Rank', x['text']) and 0 < w1['top'] - x['top'] < 25 and abs(x['x0'] - w1['x0']) < 30 for x in words):
                    continue
                # the heading: nearest bold or larger line above, in the same page column, else the sentence ending in ':'
                above = [x for x in words if w1['top'] - 160 < x['top'] < w1['top'] - 2 and (x['x0'] > mid) == (w1['x0'] > mid) and id(x) not in used]
                lines = {}
                for x in above:
                    lines.setdefault(round(x['top']), []).append(x)
                head, hsize = [], None
                for top in sorted(lines, reverse=True):
                    ws = sorted(lines[top], key=lambda x: x['x0'])
                    is_head = ws[0]['size'] > body + 1 or all('Bold' in x.get('fontname', '') for x in ws)
                    if is_head and (hsize is None or abs(ws[0]['size'] - hsize) < 0.5):
                        head.insert(0, ' '.join(x['text'] for x in ws))   # a heading set on two lines
                        hsize = ws[0]['size']
                    elif head:
                        break
                head = ' '.join(head)
                if not head:
                    continue
                tb = _roll_rows(pdf_path, pno, page, words, seq, head, die, False, mid, cols, ocr)
                if sum(1 for r in tb['rows'] if r['text'] or r['name']) < len(tb['rows']):
                    continue
                tb['gaps'], tb['untitled'] = [], True
                used.update(id(w) for _, _, w in seq)
                out.append(tb)
    return out


def _roll_sequence(cand, t, mid, last, allow_gap=True):
    """The rows of one table: from the row nearest below the title t, each next number just below in the same roll
    column, else at the top of a roll column to the right (or in the other page column). One missing row is allowed."""
    seq, nxt, cur, gaps = [], None, None, []
    while True:
        opts = []
        for w in cand:
            rm = ROLL.match(w['text'])
            lo, hi = int(rm.group(1)), int(rm.group(2) or rm.group(1))
            if hi == 0 and lo > 0:
                hi = 100
            gap = allow_gap and nxt is not None and lo == nxt + 1 and not gaps
            if (lo not in (0, 1) if nxt is None else lo != nxt and not gap) or hi < lo or hi > last or any(w is s2[2] for s2 in seq):
                continue
            c = (w['x0'] + w['x1']) / 2
            if cur is None:   # the first row: nearest below the title in its own page column, else the other column's
                if w['top'] <= t['top']:
                    continue
                same = (w['x0'] > mid) == (t['x0'] > mid)
                score = (0 if same else 1, w['top'] - t['top'])
            else:             # the next row: just below in the same roll column, else the top of a column to the right
                cc = (cur['x0'] + cur['x1']) / 2
                dy = w['top'] - cur['top']
                if abs(c - cc) < 8 and 0 < dy < 80:
                    score = (0, dy)
                elif c > cc + 30 and (w['top'] < cur['top'] or abs(c - cc) > 0):
                    score = (1, abs(w['top'] - seq[0][2]['top']) if (c < mid) == (cc < mid) else 100 + w['top'])
                else:
                    continue
            opts.append(((gap,) + score, lo, hi, w))
        if not opts:
            break
        sc, lo, hi, w = min(opts, key=lambda o: o[0])
        if sc[0]:
            gaps.append(nxt)
        seq.append((lo, hi, w))
        cur, nxt = w, hi + 1
        if nxt > last:
            break
    return seq, gaps


def ocr_needed(lines, r):
    return len(lines) < len(r['items']) * 0.6


def _roll_rows(pdf_path, pno, page, words, seq, head, die, zero, mid, cols, ocr):
    roll_ids = {id(w) for _, _, w in seq}
    # group the sequence into runs per roll column
    runs = []
    for lo, hi, w in seq:
        c = (w['x0'] + w['x1']) / 2
        if runs and abs(runs[-1]['c'] - c) < 8 and w['top'] > runs[-1]['items'][-1][2]['top']:
            runs[-1]['items'].append((lo, hi, w))
        else:
            runs.append({'c': c, 'items': [(lo, hi, w)]})
    rows = []
    for r in runs:
        first = r['items'][0][2]
        x_left = max(w['x1'] for _, _, w in r['items']) + 2
        right_cols = [w['x0'] for r2 in runs if r2 is not r for _, _, w in r2['items']
                      if w['x0'] > x_left + 20 and first['top'] - 20 <= w['top'] <= r['items'][-1][2]['top'] + 20]
        x_right = min(right_cols) - 2 if right_cols else (mid if first['x0'] < mid else page.width) - 4
        if x_right - x_left < 60 and first['x0'] < mid and not right_cols:
            x_right = page.width - 30
        y0, y1 = first['top'] - 30, r['items'][-1][2]['top'] + 40
        rsize = first['size']
        txt = [x for x in words if id(x) not in roll_ids and x_left <= x['x0'] < x_right and y0 <= x['top'] <= y1 and abs(x['size'] - rsize) <= 1.1]
        # prose beside or above the table: a line with words in the roll column itself is not a row
        prose_tops = [x['top'] for x in words if id(x) not in roll_ids and first['x0'] - 15 <= x['x0'] < x_left - 1
                      and abs(x['size'] - rsize) <= 0.6 and not ROLL.match(x['text']) and y0 <= x['top'] <= y1]
        txt = [x for x in txt if not any(abs(x['top'] - pt) < 3 for pt in prose_tops)]
        lines = []
        for x in sorted(txt, key=lambda x: (round(x['top']), x['x0'])):
            if lines and abs(lines[-1]['top'] - x['top']) < 3:
                lines[-1]['words'].append(x)
            else:
                lines.append({'top': x['top'], 'words': [x]})
        # lines above the first row and below the last one belong to the table only in the rows' own type size
        # (an introducing sentence in body size sits right above row 1)
        on_rows = [x['size'] for ln in lines for x in ln['words'] if any(abs(ln['top'] - w['top']) < 3 for _, _, w in r['items'])]
        if on_rows and not ocr_needed(lines, r):
            rs = sorted(on_rows)[len(on_rows) // 2]
            t0, t1 = r['items'][0][2]['top'], r['items'][-1][2]['top']
            lines = [ln for ln in lines if t0 - 3 <= ln['top'] <= t1 + 3 or abs(sorted(x['size'] for x in ln['words'])[len(ln['words']) // 2] - rs) <= 0.3]
        # a row's words run together; a word far to the right is another text block (a sidebar, the next column)
        for ln in lines:
            ws = sorted(ln['words'], key=lambda x: x['x0'])
            keep = [ws[0]]
            for x in ws[1:]:
                if x['x0'] - keep[-1]['x1'] > 14:
                    break
                keep.append(x)
            ln['words'] = keep
        lines = [ln for ln in lines if ln['words'][0]['x0'] < x_left + 40]
        used_ocr = False
        if ocr and len(lines) < len(r['items']) * 0.6:
            lines = [dict(l) for l in ocr_lines(pdf_path, pno, (x_left, max(0, first['top'] - 8), page.width - 30, r['items'][-1][2]['top'] + 40))]
            used_ocr = True
            lines = [l for l in lines if len(l['text'].replace(' ', '')) > 2]
            for l in lines:
                l['text'] = re.sub(r'(^|\s)\|(?=\s)', r'\1I', l['text'])   # OCR reads a capital I as a bar
                l['words'] = [{'text': t, 'fontname': '', 'x0': 0} for t in l['text'].split()]
            for l in lines:   # OCR noise at a line's ends: stray 1-3 letter fragments from the art
                w = l['words']
                while w and re.fullmatch(r'[^\w“"(]{0,2}|[a-z]{1,2}|[A-Za-z]{1,3}[^\w\s]?', w[-1]['text']) and len(w) > 1 and re.search(r'[.!?”]$', w[-2]['text']):
                    w.pop()
                while len(w) > 1 and re.fullmatch(r'[^\w“"]+|[a-z]{1,2}|[A-Z][a-z]?', w[0]['text']) and w[1]['text'][:1].isupper():
                    w.pop(0)
        tops = [w['top'] for _, _, w in r['items']]
        # keep lines inside the run (with a paragraph-gap trim after the last row)
        if len(lines) > 1:
            gaps = sorted(lines[j + 1]['top'] - lines[j]['top'] for j in range(len(lines) - 1))
            lg = max(gaps[len(gaps) // 2], 8)
            keep = [ln for ln in lines if tops[0] - 2 * lg <= ln['top'] <= tops[-1] + 2]
            prev = max([k['top'] for k in keep], default=tops[-1])
            for ln in [ln for ln in lines if ln['top'] > tops[-1] + 2]:
                if ln['top'] - prev > 1.6 * lg:
                    break
                keep.append(ln)
                prev = ln['top']
            lines = sorted(keep, key=lambda l: l['top'])
        # boundaries between rows: the widest gap between the lines between two row numbers (numbers are centred)
        bounds = []
        for k in range(len(tops) - 1):
            span = [ln['top'] for ln in lines if tops[k] - 2 <= ln['top'] <= tops[k + 1] + 2]
            cut = (tops[k] + tops[k + 1]) / 2
            g = [(span[j + 1] - span[j], (span[j + 1] + span[j]) / 2) for j in range(len(span) - 1)]
            if g and max(g)[0] > 1.25 * min(x[0] for x in g):
                cut = max(g)[1]
            bounds.append(cut)
        texts = [[] for _ in tops]
        for ln in lines:
            texts[sum(1 for b in bounds if ln['top'] > b)].extend(ln['words'])
        for (lo, hi, _), ws in zip(r['items'], texts):
            name, body_words, in_name = [], [], True
            for w in ws:
                f = w.get('fontname') or ''
                if in_name and 'Bold' in f:
                    name.append(w['text'])
                    continue
                in_name = False
                # keep emphasis inside the row as markdown: bold creature names, italic spell and item names
                style = '**' if 'Bold' in f else '*' if re.search(r'Ital|Ita\b|Oblique', f) else ''
                body_words.append((style, w['text']))
            parts, cur_style = [], ''
            for style, word in body_words:
                if style != cur_style:
                    if cur_style:
                        parts[-1] += cur_style
                    if style:
                        word = style + word
                    cur_style = style
                parts.append(word)
            if cur_style and parts:
                parts[-1] += cur_style
            text = ' '.join(parts)
            text = re.sub(r'(\w)- (\w)', r'\1\2', text)
            text = re.sub(r'([“"(]) ', r'\1', re.sub(r' ([.,;:!?”)])', r'\1', text))
            nm = ' '.join(name).strip()
            m2 = re.match(r'^([.!?:])\s*', text)
            if nm and m2:
                nm += m2.group(1) if m2.group(1) in '!?' else ''
                text = text[m2.end():]
            if nm and not text:
                text, nm = nm, ''
            rows.append({'lo': lo, 'hi': hi, 'name': nm.rstrip('.'), 'text': text.strip(), 'ocr': used_ocr})
    rows.sort(key=lambda r: r['lo'])
    return {'page': pno, 'head': head, 'die': die, 'zero': zero, 'rows': rows}
