"""Shared helpers for the converter: section lookup and generic md->entries."""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tagger as T, statblock as S, book as B, pdftables as P

norm = B.norm


def is_heading(l):
    return l.lstrip().startswith('#')


def find_heading(L, text, start=0, end=None, exact=True):
    t = norm(text)
    end = end or len(L)
    for i in range(start, end):
        if is_heading(L[i]):
            n = norm(S.strip_md(L[i]))
            if (n == t) if exact else (t in n):
                return i
    raise KeyError(text)


def entries_from(L, a, b, ctx=None, name='x', l1=()):
    ctx = ctx if ctx is not None else {}
    ctx.setdefault('source', T.LOCAL_SOURCE)
    for k, v in (('images', []), ('md_tables', []), ('chapter_pdf', []), ('skip_headings', set()), ('skip', {})):
        ctx.setdefault(k, v)
    blocks = B.tokenize(L, a, b, ctx['skip'])
    sec = B.build_chapter(name, blocks, {norm(x) for x in l1}, ctx)
    return sec['entries']


TRAIT = re.compile(r'\*([A-Z][^*]{1,70}?)\.?\*\.?\s+')


def italic_traits(L, a, b):
    """'*Name.* text' paragraphs -> [{'name','paras','bullets'}]; several traits may share one line."""
    out = []
    for l in L[a:b]:
        s = l.strip()
        if not s or s.startswith(('#', '![', '<span', '|')):
            continue
        if s.startswith(('- ', '• ')) and out:
            out[-1]['bullets'].append(s[2:].strip())
            continue
        ms = list(TRAIT.finditer(s))
        ms = [m for m in ms if m.start() == 0 or s[m.start() - 2:m.start()].strip().endswith(('.', '!', '?', ')'))]
        if ms and ms[0].start() == 0:
            for k, m in enumerate(ms):
                end = ms[k + 1].start() if k + 1 < len(ms) else len(s)
                out.append({'name': m.group(1).strip().rstrip('.'), 'paras': [s[m.end():end].strip()], 'bullets': []})
        elif out and not s.startswith(('"', '>', '“')):
            out[-1]['paras'].append(s)
    return out


def trait_entries(tr):
    ents = []
    for t in tr:
        e = [T.convert(p) for p in t['paras'] if p]
        if t['bullets']:
            e.insert(1 if e else 0, {'type': 'list', 'items': [T.convert(x) for x in t['bullets']]})
        ents.append({'type': 'entries', 'name': t['name'], 'entries': e})
    return ents


def level_of(text, default):
    m = re.search(r'(?:at|starting at|beginning at|when you reach|reach) (\d+)(?:st|nd|rd|th) level', text, re.I)
    return int(m.group(1)) if m else default
