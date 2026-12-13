"""Generic repairs for statblocks that a column or page break cut apart. Found by the Foundry audit of the Bestiary:
Foundry made each fragment its own option, so the defects became visible there first.

    repair_monsters(monsters, corpus_text) -> list of (creature, what) fixes

1. List continuation: a list item followed by a string that starts lowercase (inside the list, or right after it)
   is one item split by a break. The string is appended to the item.
2. Doubled numbers: "5 5 ({@damage 2d4})" → "5 ({@damage 2d4})".
3. Hyphenation left by line breaks: "suc-ceed" → "succeed", only when the joined word appears elsewhere in the book
   and the hyphenated form doesn't (so real compounds like "half-orc" stay).
4. Rolled-table rows parsed as entries of their own ("1: Magical Attack", "1-4") after the entry that rolls them
   → folded into that entry as a named list.
5. Spellcasting header that swallowed its spell list ("...(spell save {@dc 16}): 2/day each: {@spell bane}, ...")
   → the list moves to will/daily.
"""
import re
from collections import Counter
import tagger as T

_HYPH = re.compile(r'\b([A-Za-z]{2,})-([a-z]{2,})\b')


def _words(corpus):
    return Counter(w.lower() for w in re.findall(r"[A-Za-z]+(?:-[A-Za-z]+)*", corpus))


def _fix_str(s, words, log, who):
    t = re.sub(r'\b(\d+) \1 \(', r'\1 (', s)
    if t != s:
        log.append((who, 'doubled number'))

    def hy(m):
        joined = (m.group(1) + m.group(2)).lower()
        if words.get(joined, 0) > 0 and words.get(m.group(0).lower(), 0) <= 1:
            log.append((who, 'hyphenation %s' % m.group(0)))
            return m.group(1) + m.group(2)
        return m.group(0)
    return _HYPH.sub(hy, t)


def _join_continuations(entries, log, who):
    out = []
    for e in entries:
        prev = out[-1] if out else None
        if isinstance(e, str) and re.match(r'[a-z]', e) and isinstance(prev, dict) and prev.get('type') == 'list' and prev.get('items'):
            last = prev['items'][-1]
            if isinstance(last, dict):
                last['entry'] = (last.get('entry', '') + ' ' + e).strip()
            else:
                prev['items'][-1] = last + ' ' + e
            log.append((who, 'list continuation after list'))
            continue
        if isinstance(e, dict) and e.get('type') == 'list':
            items = []
            for it in e.get('items', []):
                if isinstance(it, str) and re.match(r'[a-z]', it) and items:
                    p = items[-1]
                    if isinstance(p, dict):
                        p['entry'] = (p.get('entry', '') + ' ' + it).strip()
                    else:
                        items[-1] = p + ' ' + it
                    log.append((who, 'list continuation inside list'))
                    continue
                items.append(it)
            e['items'] = items
        if isinstance(e, dict) and isinstance(e.get('entries'), list):
            e['entries'] = _join_continuations(e['entries'], log, who)
        out.append(e)
    return out


def _walk_strings(x, fn):
    if isinstance(x, str):
        return fn(x)
    if isinstance(x, list):
        return [_walk_strings(y, fn) for y in x]
    if isinstance(x, dict):
        return {k: (_walk_strings(v, fn) if k in ('entries', 'entry', 'items', 'headerEntries', 'footerEntries', 'will', 'daily') else v) for k, v in x.items()}
    return x


_SC_INLINE = re.compile(r':\s*((?:at will|\d+/day(?: each)?)\s*:\s*(?:\{@spell [^}]+\}(?:,\s*)?)+)\s*$', re.I)


def _fix_spellcasting(sc, log, who):
    hs = sc.get('headerEntries') or []
    if not hs:
        return
    m = _SC_INLINE.search(hs[-1])
    if not m:
        return
    hs[-1] = hs[-1][:m.start()] + ':'
    for part in re.finditer(r'(at will|\d+/day(?: each)?)\s*:\s*((?:\{@spell [^}]+\}(?:,\s*)?)+)', m.group(1), re.I):
        key, spells = part.group(1).lower(), re.findall(r'\{@spell [^}]+\}', part.group(2))
        if key == 'at will':
            sc['will'] = spells + sc.get('will', [])
        else:
            n = re.match(r'\d+', key).group(0) + ('e' if 'each' in key else '')
            sc.setdefault('daily', {})[n] = spells + sc.get('daily', {}).get(n, [])
    log.append((who, 'spell list moved out of the spellcasting header'))


_ROW = re.compile(r'^\d+(?:\s*[-–]\s*\d+)?(?::|\.|$)')


def _fold_rows(entries, log, who):
    out = []
    for e in entries:
        name = e.get('name', '') if isinstance(e, dict) else ''
        if name and _ROW.match(name) and out and not _ROW.match(out[-1].get('name', '')):
            parent = out[-1]
            ents = parent.setdefault('entries', [])
            if not (ents and isinstance(ents[-1], dict) and ents[-1].get('type') == 'list'):
                ents.append({'type': 'list', 'style': 'list-hang-notitle', 'items': []})
            text = ' '.join(x for x in e.get('entries', []) if isinstance(x, str))
            ents[-1]['items'].append({'type': 'item', 'name': name if name[-1:] in '.!?' else name + '.', 'entry': text})
            log.append((who, 'table rows folded into %s' % parent.get('name')))
            continue
        out.append(e)
    return out


def repair_monsters(monsters, corpus_text):
    words = _words(corpus_text)
    log = []
    for m in monsters:
        who = m.get('name')
        for sec in ('trait', 'action', 'bonus', 'reaction', 'legendary', 'mythic'):
            if isinstance(m.get(sec), list):
                m[sec] = _fold_rows(m[sec], log, who)
            for e in m.get(sec) or []:
                if isinstance(e.get('entries'), list):
                    e['entries'] = _join_continuations(e['entries'], log, who)
                    e['entries'] = _walk_strings(e['entries'], lambda s: _fix_str(s, words, log, who))
        for sc in m.get('spellcasting') or []:
            _fix_spellcasting(sc, log, who)
    return log


def complete_from_pdf(monsters, pdf_text, max_add=160, pdf_pages=None):
    """An entry that stops mid-sentence ("... range 30/120 ft.,") lost its tail at a
    column or page break in the markdown. Find the cut-off text in the PDF's
    reading-order text (pdftotext) and append the words up to the end of the sentence.
    Only short tails are added and every addition is logged for review.
    pdf_pages: {monster name: PDF page}; the search is then limited to that page +-1
    (pdftotext separates pages with form feeds), which keeps repeated wording unique."""
    import re as _re
    def norm(t):
        return _re.sub(r'\s+', ' ', t.replace('\u2019', "'").replace('\u2013', '-').replace('\u2212', '-'))
    pages = pdf_text.split('\f')
    whole = norm(pdf_text)
    log = []

    ATK = {'mw': 'Melee Weapon Attack:', 'rw': 'Ranged Weapon Attack:', 'mw,rw': 'Melee or Ranged Weapon Attack:',
           'ms': 'Melee Spell Attack:', 'rs': 'Ranged Spell Attack:'}

    def plain(s):   # back to the printed wording, so the text can be found in the PDF
        s = _re.sub(r'\{@atk ([^}]*)\}', lambda m: ATK.get(m.group(1), ''), s)
        s = _re.sub(r'\{@hit (\d+)\}', r'+\1', s)
        s = s.replace('{@h}', 'Hit: ')
        s = _re.sub(r'\{@dc (\d+)\}', r'DC \1', s)
        s = _re.sub(r'\{@\w+ ([^|}]*)[^}]*\}', r'\1', s)
        return _re.sub(r'\s+', ' ', s)

    names = set()

    def fix(lst, who, flat):
        for i, e in enumerate(lst):
            if not isinstance(e, str) or _re.search(r'[.!?:)"”]\s*$', e):
                continue
            key = plain(e)[-90:].strip()
            p = flat.find(key)
            if p < 0 or flat.find(key, p + 1) >= 0:
                log.append(f'{who}: cut off mid-sentence; ' + ('not found in the PDF text' if p < 0 else 'ambiguous in the PDF text') + f': "...{key[-40:]}"')
                continue
            rest = flat[p + len(key):p + len(key) + max_add]
            m = _re.match(r'(.*?[.!?])(?:\s|$)(?!Hit:|Miss:)', rest)   # an attack runs on through "one target. Hit: ..." 
            if not m:
                continue
            add = m.group(1).strip()
            if _re.search(r'\b(?:Actions|Reactions|Bonus Actions|Legendary Actions|Traits)\b', add) or add.rstrip('.').lower() in names:
                # ran on into the next section, or the next entry's name ("... one Stinger attack" + "Bite.")
                log.append(f'{who}: cut off mid-sentence; the PDF text runs on into the next section: "...{key[-40:]}"')
                continue
            conv = T.convert(add)
            conv = _re.sub(r'(^|\. )Hit: ', r'\1{@h}', conv)
            lst[i] = e.rstrip() + ' ' + conv
            log.append(f'{who}: completed "...{e[-30:]}" + "{add.strip()[:80]}"')

    if not isinstance(monsters, list) or (monsters and 'name' not in monsters[0]):
        monsters = [monsters]
    for m in monsters:
        if not any(k in m for k in ('trait', 'action', 'bonus', 'reaction', 'legendary', 'mythic')):
            # any other entity (item, spell, background): walk every 'entries' list
            pg = (pdf_pages or {}).get(m.get('name'))
            flat = norm(' '.join(pages[max(0, pg - 2):pg + 1])) if pg else whole
            def walk(x, who):
                if isinstance(x, dict):
                    if isinstance(x.get('entries'), list):
                        fix(x['entries'], who, flat)
                    for k, v in x.items():
                        if k != 'entries' or not isinstance(v, list):
                            walk(v, who)
                        else:
                            for e in v:
                                walk(e, who)
                elif isinstance(x, list):
                    for e in x:
                        walk(e, who)
            walk(m, m.get('name'))
            continue
        pg = (pdf_pages or {}).get(m['name'])
        flat = norm(' '.join(pages[max(0, pg - 2):pg + 1])) if pg else whole
        names.clear()
        names.update(str(e.get('name', '')).split(' (')[0].strip(' .').lower() for k in ('trait', 'action', 'bonus', 'reaction', 'legendary', 'mythic', 'spellcasting') for e in m.get(k) or [])
        for k in ('trait', 'action', 'bonus', 'reaction', 'legendary', 'mythic'):
            for ent in m.get(k) or []:
                fix(ent.get('entries', []), f"{m['name']}/{ent.get('name')}", flat)
    return log


def complete_tables_from_pdf(obj, pdf_text, min_len=25, max_add=700):
    """marker truncates long table cells to the width of the markdown column
    ("The target takes 20d6 psychic damage on a failed save, or half as").
    For every table cell that stops mid-sentence, find it in the PDF reading-order
    text and extend it up to where the next row's cell starts (or to the end of
    the sentence when there is no next row). Works on the whole brew; logs every change."""
    import re as _re
    def norm(t):
        t = t.replace('­', '').replace('’', "'").replace('–', '-').replace('−', '-')
        return _re.sub(r'\s+', ' ', t)
    flat = norm(pdf_text)
    def plain(s):
        return norm(_re.sub(r'\{@\w+ ([^|}]*)[^}]*\}', r'\1', s))
    log = []

    def cell_text(c):
        return c if isinstance(c, str) else None

    def walk(x):
        if isinstance(x, dict):
            if x.get('type') == 'table' and x.get('rows'):
                fix(x)
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    def fill_gaps(tb):
        # a dN table with a missing row number (marker dropped the row): recover it from the PDF text between its neighbours
        lab = str((tb.get('colLabels') or [''])[0])
        if not _re.fullmatch(r'd\d+', lab):
            return
        rows = tb['rows']
        def rng(r):
            p = _re.split(r'\s*[-–]\s*', str(r[0]).strip())
            return int(p[0]), int(p[-1])
        try:
            spans = [rng(r) for r in rows]
        except ValueError:
            return
        k = 0
        while k < len(rows) - 1:
            lo_next = spans[k + 1][0]
            if lo_next > spans[k][1] + 1 and lo_next - spans[k][1] == 2:
                missing = spans[k][1] + 1
                a_key, b_key = plain(rows[k][-1])[-40:], plain(rows[k + 1][-1])[:30]
                p = flat.find(a_key)
                q = flat.find(b_key, p + 1) if p >= 0 else -1
                if p >= 0 and 0 < q - p < 600:
                    mid = flat[p + len(a_key):q].strip()
                    mid = _re.sub(r'^\s*' + str(missing) + r'\s+|\s+' + str(spans[k + 1][0]) + r'\s*$', '', ' ' + mid + ' ').strip()
                    mid = _re.sub(r'(?:^|\s)' + str(missing) + r'(?=\s)', ' ', mid).strip()
                    if mid and len(mid) < 400:
                        rows.insert(k + 1, [str(missing)] + [''] * (len(rows[k]) - 2) + [T.convert(mid)])
                        spans.insert(k + 1, (missing, missing))
                        log.append(f'table row {missing} recovered from the PDF: "{mid[:70]}"')
            k += 1

    def fix(tb):
        fill_gaps(tb)
        rows = tb['rows']
        ncol = max(len(r) for r in rows if isinstance(r, list))
        for ci in range(ncol):
            for ri, r in enumerate(rows):
                if not isinstance(r, list) or ci >= len(r):
                    continue
                c = cell_text(r[ci])
                if not c or len(c) < min_len or _re.search(r'[.!?:)"”]\s*$', c):
                    continue
                key = plain(c)[-60:].strip()
                p = flat.find(key)
                if p < 0 or flat.find(key, p + 1) >= 0:
                    continue
                after = flat[p + len(key):p + len(key) + max_add]
                nxt = None
                if ri + 1 < len(rows) and isinstance(rows[ri + 1], list) and ci < len(rows[ri + 1]) and cell_text(rows[ri + 1][ci]):
                    nk = plain(rows[ri + 1][ci])[:30]
                    q = after.find(nk) if nk else -1
                    if q >= 0:
                        nxt = after[:q]
                        nxt = _re.sub(r'\s+\S{1,6}\s*$', '', nxt) if _re.search(r'\s\d+(?:[-–]\d+)?\s*$', nxt) else nxt   # drop the next row's number
                if nxt is None:
                    m = _re.match(r'(.*?[.!?])(?:\s|$)', after)
                    nxt = m.group(1) if m else None
                # never run into the next row or the next table: a bare row number or a "Title (1dN)" heading ends the cell
                if nxt:
                    stop = _re.search(r'\s\d{1,3}\s|\s[A-Z][\w\'’ ]{1,40} \((?:1)?d\d+\)', ' ' + nxt + ' ')
                    if stop:
                        nxt = (' ' + nxt)[:stop.start()]
                if not nxt or not nxt.strip():
                    continue
                add = nxt.strip()
                r[ci] = c.rstrip() + ' ' + T.convert(add)
                log.append(f'table cell completed: "...{c[-30:]}" + "{add[:70]}"')
    walk(obj)
    return log
