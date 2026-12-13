"""Generic markdown cleanup for marker / PDF converter exports.

Every function takes and returns the whole markdown text (or the line list) and
appends what it did to LOG, so the build can print a fix report.

Book-specific fixes stay in the build script as (find, replace, count, reason).
Use apply_fixes() for those: it fails loudly when a count differs.
"""
import json, re

LOG = []


def _log(what, n):
    if n:
        LOG.append((what, n))


def apply_fixes(txt, fixes):
    """fixes: [(find, replace, expected_count or None, reason)]."""
    for a, b, n, why in fixes:
        c = txt.count(a)
        LOG.append(('book fix: ' + why, c))
        if n is not None and c != n:
            print('FIX MISMATCH', why, 'expected', n, 'found', c)
        txt = txt.replace(a, b)
    return txt


# ---- glyph bullets -------------------------------------------------------
# Some books set bullets in a dingbat font. marker exports the glyph's letter:
# One book prints "h" (as "<sup>h</sup>" or a bare " h ").
# Several bullets end up on one line, so the list has to be split back out.
def glyph_bullets(txt, glyph='h'):
    sup = '<sup>%s</sup>' % glyph
    bare = re.compile(r'(?:(?<=^)|(?<=[.!?"”’)*:;] ))%s (?=["“*A-Z0-9])' % re.escape(glyph))
    out, n = [], 0
    for line in txt.split('\n'):
        body = line[2:] if line.startswith('- ') else line
        marked = body.replace(sup, '\x00')
        marked = bare.sub('\x00', marked)
        if '\x00' not in marked:
            out.append(line)
            continue
        parts = [p.strip() for p in marked.split('\x00')]
        head, items = parts[0], [p for p in parts[1:] if p]
        n += len(items)
        if head:
            out.append(('- ' if line.startswith('- ') else '') + head)
            out.append('')
        out.extend('- ' + p for p in items)
    _log('glyph bullets "%s" split into list items' % glyph, n)
    return '\n'.join(out)


def join_split_list_items(txt):
    """marker breaks a long list item across lines and starts the rest with "- ":
    '- ... (see chapter' / '- 6) keep rooms here'. Join when the previous item has no
    closing punctuation and the next one starts in lowercase or with a digit + ')'."""
    L = txt.split('\n')
    out, n = [], 0
    for l in L:
        if out and l.startswith('- ') and out[-1].startswith('- ') and \
                not re.search(r'[.!?:"”)]\s*$', out[-1]) and re.match(r'- (?:[a-z]|\d+\))', l):
            out[-1] = out[-1].rstrip() + ' ' + l[2:]
            n += 1
            continue
        out.append(l)
    _log('list items split by a line break rejoined', n)
    return '\n'.join(out)


# ---- stat block and spell labels ----------------------------------------
LABEL_SPELLING = [
    (r'\bArmour Class\b', 'Armor Class'),
]


def normalise_labels(txt):
    """British label spellings break label matching. Only labels change; prose
    (natural armour, defence) is source text and stays as printed."""
    for a, b in LABEL_SPELLING:
        txt, k = re.subn(a, b, txt)
        _log(f'label {a} -> {b}', k)
    # "Casting Time**:** 1 action": the colon alone was bold
    txt, k = re.subn(r'^(Casting Time|Range|Components|Duration|Researching the Spell|Available for)\*\*:\*\*', r'**\1:**', txt, flags=re.M)
    _log('spell labels with a bold colon', k)
    txt, k = re.subn(r'(?<=\S) (Range|Components|Duration)\*\*:\*\*', r'\n\n**\1:**', txt)
    _log('spell labels glued onto the previous line', k)
    txt, k = re.subn(r'^(Casting Time|Range|Components|Duration):(?!\*)', r'**\1:**', txt, flags=re.M)
    _log('plain spell labels made bold', k)
    # heading markers on stat block fields: "#### **Armor Class** 12"
    txt, k = re.subn(r'^#{1,6} (\*\*(?:Armor Class|Hit Points|Speed|Skills|Saving Throws|Senses|Languages|Challenge)\*\*)', r'\1', txt, flags=re.M)
    _log('heading markers on stat block fields', k)
    return txt


def generic(txt):
    """The fixes every marker export so far has needed."""
    txt = txt.replace('\r\n', '\n')
    txt, k = re.subn(r'\n\n[A-Z]\n\n', '\n\n', txt); _log('drop-cap letters', k)
    txt, k = re.subn(r'(?m)^\s*•\s*', '- ', txt); _log('• bullets', k)
    txt = re.sub(r'(?m)^- \*• ', '- *', txt)
    txt = re.sub(r'(?m)^(- \*\*)•\s*', r'\1', txt)
    txt, k = re.subn(r'(?m)^(Actions|Bonus Actions|Reactions|Legendary Actions)\s+(\*\*)', r'\1\n\n\2', txt); _log('section label glued to first entry', k)
    txt, k = re.subn(r'(?<=[.!?)]) (\*\*[A-Z][^*\n]{1,60}?(?:\*\*\.|\.\*\*) ?(?:[A-Z]|\*Melee|\*Ranged))', r'\n\n\1', txt); _log('entry glued to the previous one', k)
    txt, k = re.subn(r'(\*)\s+(\d+/day(?: each)?:|At will:)', r'\1\n\n\2', txt); _log('spell levels glued on one line', k)
    txt, k = re.subn(r'(?m)^>\s*(\*\*[^*]+\*\*\s*[.(])', r'\1', txt); _log('> on stat block entries', k)
    # slot lines glued: "... spike growth 3rd (3 slots): conjure animals"
    txt, k = re.subn(r'(?<=[a-z)*]) (\d(?:st|nd|rd|th) (?:level )?\(\d+ slots?\):)', r'\n\n\1', txt); _log('spell slot lines glued on one line', k)
    # numbered options exported as a bare "- 1." line before the bold option name
    txt, k = re.subn(r'(?m)^- (\d+)\.\s*\n+\*\*([^*\n]+?)\.?\*\*\.?', r'- **\1. \2.**', txt); _log('numbered option split from its name', k)
    # spell-level labels glued anywhere on a line: "...prepared: Cantrips (at will): light", "spare the dying 1st Level (4 slots): bless"
    txt, k = re.subn(r'(\d+/day(?: each)?) [-–—] ', r'\1: ', txt); _log('"1/day each -" written with a dash', k)
    txt, k = re.subn(r'\bAt-will\b', 'At will', txt); _log('"At-will" label', k)
    lvl = r'(?:Cantrips \(at[ -]will\)|At[ -]will|\d+/day(?: each)?|\d(?:st|nd|rd|th)(?: [Ll]evel)? \(\d+ slots?\))'
    txt, k = re.subn(r'(?m)(^|(?<=[a-z),.*:] ))(' + lvl + r') [-–—] (?=\*?[a-z])', r'\1\2: ', txt); _log('spell-level label followed by a dash instead of a colon', k)
    txt, k = re.subn(r'(?<=[a-z),.*:]) +(' + lvl + r':)', r'\n\n\1', txt); _log('spell-level label glued into a line', k)
    # a footnote glued to the last spell line: "*foresight*  \*spells found in Appendix D"
    txt, k = re.subn(r'(?m)^(' + lvl + r':[^\n]*?\S)\s{2,}(\\?\*[A-Za-z][^\n]*)$', r'\1\n\n\2', txt); _log('footnote glued to a spell line', k)
    # a spell list broken after a comma: "...mage armour (self only),\n\nminor illusion"
    txt, k = re.subn(r'(?m)^(' + lvl + r':[^\n]*,)\n\n(?=[a-z*])', r'\1 ', txt); _log('spell list broken after a comma', k)
    txt, k = re.subn(r'\[(\d+)\}', r'[\1]', txt); _log('"[4}" keyed-area typo', k)
    # inline attack written inside one emphasis: "*Whirling Blade. Melee Weapon Attack:* +5" -> name and label separately
    txt, k = re.subn(r'\*([A-Z][^*\n]{1,40}?)\.\s+((?:Melee or Ranged|Melee|Ranged) (?:Weapon|Spell) Attack:?)\*', r'*\1.* *\2*', txt)
    _log('attack name and attack label in one emphasis', k)
    return txt


# ---- page numbers without span markers ------------------------------------
def pages_from_meta(L, meta_path, offset=0):
    """marker drops <span id="page-N"> markers in some exports. Its _meta.json still
    lists every heading with its page_id (0-based PDF page). Anchor the headings to
    lines in order and carry the page forward. Returns PDF page (1-based) per line."""
    toc = json.load(open(meta_path, encoding='utf-8'))['table_of_contents']
    def n(s):
        return re.sub(r'[^a-z0-9]', '', re.sub(r'<[^>]+>|[*#_]', '', s).lower())
    heads = [(i, n(l)) for i, l in enumerate(L) if l.startswith('#')]
    anchors, pos, miss = [], 0, 0
    for t in toc:
        k = n(t['title'])
        if not k:
            continue
        hit = next((j for j in range(pos, min(pos + 40, len(heads))) if heads[j][1] == k or (len(k) > 12 and heads[j][1].startswith(k[:25]))), None)
        if hit is None:
            miss += 1
            continue
        anchors.append((heads[hit][0], t['page_id'] + 1))
        pos = hit + 1
    page, out, a = 1, [], 0
    for i in range(len(L)):
        while a < len(anchors) and anchors[a][0] <= i:
            page = anchors[a][1]
            a += 1
        out.append(page + offset)
    LOG.append(('page numbers from _meta.json headings (anchored / unanchored)', f'{len(anchors)}/{miss}'))
    return out


def pages_from_markers(L):
    """Exports that keep marker's <span id="page-N-..."> markers or image names (_page_N_Picture_M; N is the 0-based PDF
    page): the page of each line, carried forward from the last marker. The markers stay in the text."""
    page, out, seen = 1, [], 0
    for l in L:
        m = None
        for m in re.finditer(r'<span id="page-(\d+)(?:-\d+)?"|_page_(\d+)_Picture', l):
            pass
        out.append(page)
        if m:
            page = int(m.group(1) or m.group(2)) + 1
            seen += 1
    LOG.append(('page numbers from <span id="page-N"> markers', seen))
    return out
