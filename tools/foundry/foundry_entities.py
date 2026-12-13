"""Prepare a converted book's non-creature entities for Foundry.

    python foundry_entities.py <brew.json> <out.json> --data <5e/data>

Writes {"spell": [...], "item": [...], "background": [...], "rolltable": [...]}:
- item: the book's items, plus every magic variant expanded into one specific item per base item it applies to
  ("Flametongue (Longsword)"), with the base weapon's stats and the variant's bonus, rarity and text: Neptunium can't
  import a generic "Weapon (any sword)" usefully, and a GM wants the club in the item list;
- background: "Variant X (Y)" `_copy` backgrounds resolved, the variant's own text appended as an entries block;
- rolltable: every dN table in the book (adventure or book text, items, spells, backgrounds) as a Foundry RollTable
  definition {name, formula, description, results: [{range: [lo, hi], text}]}. Names come from the table caption,
  else the column label, else the section it sits in. Tables whose rows don't cover 1..N are reported, not written.
"""
import copy, json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from prepare_brew import classic_tags

SIZES = {4, 6, 8, 10, 12, 20, 100}


def plain(s):
    """Site markup -> readable text with simple HTML emphasis (RollTable results show HTML)."""
    s = re.sub(r'\{@(?:b|bold) ([^}]*)\}', r'<strong>\1</strong>', str(s))
    s = re.sub(r'\{@(?:i|italic) ([^}]*)\}', r'<em>\1</em>', s)
    s = re.sub(r'\{@h\}', 'Hit: ', s)
    s = re.sub(r'\{@hit (\d+)\}', r'+\1', s)
    s = re.sub(r'\{@dc (\d+)\}', r'DC \1', s)
    s = re.sub(r'\{@(?:damage|dice) ([^}|]*)[^}]*\}', r'[[/r \1]]', s)
    s = re.sub(r'\{@\w+ ([^}|]*)(?:\|[^}|]*)?(?:\|([^}]*))?\}', lambda m: m.group(2) or m.group(1), s)
    return s


def cell_text(c):
    if isinstance(c, str):
        return plain(c)
    if isinstance(c, dict):
        if c.get('type') == 'cell':
            r = c.get('roll', {})
            return str(r.get('exact', f"{r.get('min')}-{r.get('max')}"))
        return plain(' '.join(cell_text(x) for x in c.get('entries', [])) if 'entries' in c else c.get('entry', ''))
    return str(c)


def roll_range(c, zero=False):
    t = cell_text(c).replace('–', '-').strip()
    m = re.fullmatch(r'(\d+)(?:\s*-\s*(\d+))?', t)
    if not m:
        return None
    lo, hi = int(m.group(1)), int(m.group(2) or m.group(1))
    if not zero:
        lo = lo or 100
        if hi == 0:
            hi = 100
    return [lo, hi]


def walk_tables(x, path, out):
    """Every table with the names of the sections around it (innermost last)."""
    if isinstance(x, dict):
        if x.get('type') == 'table':
            out.append((x, path))
        p2 = path + [x['name']] if x.get('name') and x.get('type') != 'table' else path
        for k in ('entries', 'items', 'data', 'entriesHigherLevel'):
            if isinstance(x.get(k), list):
                walk_tables(x[k], p2, out)
    elif isinstance(x, list):
        for v in x:
            walk_tables(v, path, out)


def undie(s):
    return re.sub(r'\s*\((?:1)?d\d+\)\s*$', '', s or '').strip()


def rolltables(brew):
    """dN tables -> RollTable definitions. Names: the table's own caption or column label, prefixed by the entity
    for entity tables ("Noble Ideal"), and by the nearest distinct enclosing section when two tables would share
    a name ("Old Keep: Random Encounters"). A table printed twice (an appendix and a background) is kept once."""
    found = []
    for d in brew.get('adventureData', []) + brew.get('bookData', []):
        walk_tables(d.get('data', []), [], found)
    ent_found = []
    for key in ('background', 'item', 'spell'):
        for e in brew.get(key, []):
            walk_tables(e.get('entries', []), [e['name']], ent_found)
    tables, skipped, seen_rows = [], [], {}
    for t, path, entity in [(t, p, True) for t, p in ent_found] + [(t, p, False) for t, p in found]:
        labels = [cell_text(c) for c in t.get('colLabels', [])]
        lab0 = (labels[0] if labels else '').strip()
        zero = False
        m = re.match(r'^(?:1)?d(\d+)$', lab0)
        if not m:
            m = re.match(r'^\{@dice 1d(\d+)-1', (t.get('colLabels') or [''])[0])
            zero = bool(m)
        rows = t.get('rows', [])
        if not m or not rows:
            continue
        die = int(m.group(1))
        res = []
        for r in rows:
            rg = roll_range(r[0], zero) if r else None
            if not rg:
                res = None
                break
            res.append({'range': rg, 'text': ' — '.join(x for x in (cell_text(c) for c in r[1:]) if x),
                        'entry': ' — '.join(c for c in r[1:] if isinstance(c, str) and c)})
        if not res:
            continue
        covered = sorted(n for r in res for n in range(r['range'][0], r['range'][1] + 1))
        want = list(range(0, die)) if zero else list(range(1, die + 1))
        missing = sorted(set(want) - set(covered))
        if len(covered) != len(set(covered)) or set(covered) - set(want) or len(missing) > 1:
            skipped.append(f"{t.get('caption') or path[-1] if path else '?'}: rows don't cover the die")
            continue
        sig = tuple(r['text'][:40] for r in res)
        if sig in seen_rows:
            continue
        label = undie(t.get('caption') or (labels[1] if len(labels) > 1 else ''))
        if not re.search(r'[A-Za-z]{3}', label):   # a header read from page art ("f l p") names nothing
            label = ''
        ctx = undie(path[-1]) if path else ''
        if entity:
            ent = path[0]
            generic = ('personality trait', 'ideal', 'bond', 'flaw', 'defining event', 'effect', 'result', '')
            name = f'{ent} {label}'.strip() if label.lower() in generic[:5] else label or ent
        else:
            name = label if label and label.lower() not in ('effect', 'result', 'encounter') else ctx or 'Table'
        tb = {'name': name, 'formula': f'1d{die}' + ('-1' if zero else ''), 'path': path, 'results': res}
        if missing:
            tb['description'] = f'The book prints no row for {missing[0]}.'
        seen_rows[sig] = tb
        tables.append(tb)
    # names shared by several tables get the nearest enclosing section that tells them apart
    by = {}
    for tb in tables:
        by.setdefault(tb['name'], []).append(tb)
    for nm, group in by.items():
        if len(group) < 2:
            continue
        for tb in group:
            for anc in reversed(tb['path'][:-1] if undie(tb['path'][-1]) == nm else tb['path']):
                a = re.sub(r'^(Chapter|Appendix) \w+:\s*', '', undie(anc))
                if a and a != nm and all(a not in (o['path'] or []) for o in group if o is not tb):
                    tb['name'] = f'{a}: {nm}'
                    break
    # a row that only names an encounter ("Uninvited Guests") gets the encounter's description from the book text,
    # found as the paragraph led by that name in italics or bold, nearest the table first (same chapter)
    leads = []
    def collect(x, chap):
        if isinstance(x, dict):
            for k in ('entries', 'items', 'data'):
                if isinstance(x.get(k), list):
                    collect(x[k], chap)
        elif isinstance(x, list):
            for v in x:
                if isinstance(v, str):
                    # one paragraph can hold two led entries ("{@i Uninvited Guests}. ... {@i Wandered into the Garden}. ...")
                    for part in re.split(r'(?<=[.!?])\s+(?=\{@i [A-Z][^}]{2,40}\}\s*[.!])', v):
                        m = re.match(r'^\{@[ib] ([^}]+?)[.!]?\}\s*[.!]?\s*(.+)', part)
                        if m:
                            leads.append((chap, key(m.group(1)), part))
                else:
                    collect(v, chap)
    def key(s):
        return re.sub(r'[^a-z0-9]+', ' ', s.lower().replace('’', "'")).strip()
    for d in brew.get('adventureData', []) + brew.get('bookData', []):
        for sec in d.get('data', []):
            collect(sec, sec.get('name'))
    for tb in tables:
        chap = tb['path'][0] if tb['path'] else None
        for r in tb['results']:
            k = key(re.sub(r'<[^>]+>', '', r['text']))
            if not k or len(k.split()) > 6:
                continue
            hits = [v for c, n, v in leads if n == k]
            near = [v for c, n, v in leads if n == k and c == chap]
            if near or hits:
                r['entry'] = (near or hits)[0]
    for tb in tables:
        tb.pop('path')
    return tables, skipped


def expand_variants(brew, base_items):
    out = []
    for v in brew.get('magicvariant', []):
        inh = v['inherits']
        for b in base_items:
            if b.get('source') != 'PHB' or b.get('age') or b.get('packContents'):
                continue
            ok = any(all((b.get(k) == val) for k, val in req.items()) for req in v.get('requires', []))
            if not ok or re.search(r'\(\d+\)$', b['name']):
                continue
            it = {k: copy.deepcopy(val) for k, val in b.items() if k not in ('srd', 'basicRules', 'referenceSources', 'reprintedAs', 'hasFluffImages',
                                                                            'page', 'source', 'name', 'value', 'rarity', 'additionalSources', 'hbmPrice')}
            it.update({'name': f"{v['name']} ({b['name']})", 'source': inh['source'], 'page': inh.get('page'), 'rarity': inh.get('rarity', 'unknown'),
                       'baseItem': f"{b['name'].lower()}|phb", 'entries': copy.deepcopy(inh.get('entries', []))})
            for k in ('reqAttune', 'reqAttuneTags', 'bonusWeapon', 'bonusAc', 'bonusSpellAttack', 'charges', 'recharge', 'rechargeAmount', 'attachedSpells'):
                if k in inh:
                    it[k] = copy.deepcopy(inh[k])
            it['entries'] = [re.sub(r'\{=bonusWeapon\}', inh.get('bonusWeapon', ''), e) if isinstance(e, str) else e for e in it['entries']]
            out.append(it)
    return out


def resolve_backgrounds(brew):
    own = {b['name']: b for b in brew.get('background', []) if '_copy' not in b}
    fluff = {f['name']: f for f in brew.get('backgroundFluff', [])}
    out = []
    for b in brew.get('background', []):
        if '_copy' not in b:
            out.append(copy.deepcopy(b))
            continue
        base = copy.deepcopy(own[b['_copy']['name']])
        base['name'] = b['name']
        extra = fluff.get(b['name'], {}).get('entries', [])
        if extra:
            base['entries'] = base.get('entries', []) + [{'type': 'entries', 'name': re.sub(r'^Variant .*?\((.*)\)$', r'Variant: \1', b['name']), 'entries': extra}]
        out.append(base)
    return out


def main(src, dst, data):
    brew = json.load(open(src, encoding='utf-8'))
    base_items = json.load(open(data + '/items-base.json', encoding='utf-8'))['baseitem']
    variants = expand_variants(brew, base_items)
    tables, skipped = rolltables(brew)
    out = {'spell': brew.get('spell', []), 'item': brew.get('item', []) + variants, 'background': resolve_backgrounds(brew), 'rolltable': tables}
    out = classic_tags(out)   # 2024 tags in the wording the Foundry tools read
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False)
    print(f"{len(out['spell'])} spells, {len(brew.get('item', []))} items + {len(variants)} expanded variants, "
          f"{len(out['background'])} backgrounds, {len(tables)} roll tables")
    for s in skipped:
        print('  table skipped:', s)


if __name__ == '__main__':
    a = sys.argv[1:]
    data = a[a.index('--data') + 1] if '--data' in a else '../5e/data'
    pos = [x for i, x in enumerate(a) if x != '--data' and (i == 0 or a[i - 1] != '--data')]
    main(pos[0], pos[1], data)
