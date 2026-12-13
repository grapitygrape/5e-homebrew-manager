"""Field-level comparison of the creatures in two site conversions of the same book.

    python compare_brew.py <ours.json> <reference.json>
Matches creatures by name and reports every header field that differs, entries missing or added per section,
entry text that differs (similarity < 0.97) and spell lists. Use it against an existing conversion (the site's own
homebrew repository often has one) to find parser errors; differences that are the reference's own corrections of
source misprints are expected and should be checked against the PDF, not "fixed".
"""
import json, re, sys, difflib
ours = json.load(open(sys.argv[1]))
ours = ours['monster'] if isinstance(ours, dict) else ours
gid = {m['name']: m for m in json.load(open(sys.argv[2]))['monster']}
ALIAS = {}   # their name -> ours, for creatures the two conversions name differently


def plain(x):
    s = json.dumps(x, ensure_ascii=False, sort_keys=True) if not isinstance(x, str) else x
    s = re.sub(r'\{@\w+ ([^|}]*)[^}]*\}', r'\1', s)
    return re.sub(r'\s+', ' ', s).lower()


def names(m, k):
    return [e.get('name') for e in m.get(k, []) or []]


FIELDS = ['size', 'type', 'alignment', 'ac', 'hp', 'speed', 'str', 'dex', 'con', 'int', 'wis', 'cha', 'save', 'skill', 'senses', 'passive',
          'resist', 'immune', 'vulnerable', 'conditionImmune', 'languages', 'cr']
tot = {}
for m in ours:
    g = gid.get(m['name'])
    if not g:
        print('##', m['name'], ': not in the reference'); continue
    if '_copy' in g or '_copy' in m:
        print('##', m['name'], ': _copy (ours %s, theirs %s)' % ('_copy' in m, '_copy' in g)); continue
    diffs = []
    for f in FIELDS:
        a, b = m.get(f), g.get(f)
        if plain(a) != plain(b):
            diffs.append(f'{f}: ours {plain(a)[:90]} | reference {plain(b)[:90]}')
    for k in ('trait', 'action', 'bonus', 'reaction', 'legendary', 'mythic'):
        if names(m, k) != names(g, k):
            diffs.append(f'{k} names: ours {names(m, k)} | reference {names(g, k)}')
        else:
            for ea, eb in zip(m.get(k, []), g.get(k, [])):
                r = difflib.SequenceMatcher(None, plain(ea.get('entries')), plain(eb.get('entries'))).ratio()
                if r < 0.97:
                    diffs.append(f"{k}/{ea['name']} text {r:.2f}")
    sa, sb = m.get('spellcasting'), g.get('spellcasting')
    if bool(sa) != bool(sb):
        diffs.append(f'spellcasting ours {bool(sa)} reference {bool(sb)}')
    elif sa:
        for x, y in zip(sa, sb):
            for key in ('will', 'daily', 'spells'):
                if plain(x.get(key)) != plain(y.get(key)):
                    diffs.append(f'spell {key}: ours {plain(x.get(key))[:150]} | reference {plain(y.get(key))[:150]}')
    for d in diffs:
        tot[d.split(':')[0].split(' ')[0]] = tot.get(d.split(':')[0].split(' ')[0], 0) + 1
    print('##', m['name'], 'OK' if not diffs else '')
    for d in diffs:
        print('   ', d)
print('TOTAL by field', tot)
