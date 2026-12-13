"""Compare two compendia of spells or items field by field (summaries from actor-summary.js HbmSummary.ofItemPack).

    python compare_items.py <ours.json> <reference.json> [max details per category]
"""
import json, re, sys, collections
ours = json.load(open(sys.argv[1]))
off = json.load(open(sys.argv[2]))
kind = 'entries'
n = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
O = {n(i['name']): i for i in ours}
F = {}
for i in off:
    F.setdefault(n(i['name']), i)
stats, detail = collections.Counter(), collections.defaultdict(list)
match = [k for k in O if k in F]
print(f'{kind}: ours {len(O)}, official {len(F)}, matched {len(match)}')
print('  ours only:', [O[k]['name'] for k in O if k not in F])
print('  official only:', [F[k]['name'] for k in F if k not in O][:40])
FIELDS = ['type', 'level', 'school', 'components', 'act', 'range', 'duration', 'target', 'material', 'rarity', 'attune', 'magical',
          'armor', 'baseItem', 'itemType', 'dmgBase', 'magicBonus', 'chargesMax', 'uses']
def norm_field(f, v, item):
    if f == 'magicBonus' and v not in (None, ''):
        return str(v).lstrip('+')           # "+2" and 2 are the same bonus
    if f == 'armor' and item.get('type') == 'weapon':
        return None                         # a weapon's armor value is the schema's default (10), not data
    if f == 'uses' and isinstance(v, str):
        return re.sub(r'\s+', '', v)        # "1d6 + 4" and "1d6+4"
    return v


for k in match:
    a, b = O[k], F[k]
    for f in FIELDS:
        av, bv = norm_field(f, a.get(f), a), norm_field(f, b.get(f), b)
        if av in (None, '', []) and bv in (None, '', []):
            continue
        stats[f + ':t'] += 1
        if json.dumps(av, sort_keys=True) == json.dumps(bv, sort_keys=True):
            stats[f + ':s'] += 1
        else:
            detail[f].append(f"{a['name']}: ours {a.get(f)} | official {b.get(f)}")
    ta, tb = sorted(x['type'] for x in a['acts']), sorted(x['type'] for x in b['acts'])
    stats['activity types:t'] += 1; stats['activity types:s'] += ta == tb
    if ta != tb: detail['activity types'].append(f"{a['name']}: ours {ta} | official {tb}")
    dn = lambda acts: sorted((d['f'].replace(' ', ''), d['t']) for x in acts for d in x['dmg'] if d['f'] != '(base)')
    if dn(a['acts']) or dn(b['acts']):
        stats['damage:t'] += 1; stats['damage:s'] += dn(a['acts']) == dn(b['acts'])
        if dn(a['acts']) != dn(b['acts']): detail['damage'].append(f"{a['name']}: ours {dn(a['acts'])} | official {dn(b['acts'])}")
    sv = lambda acts: sorted((x['save']['ab'], str(x['save']['dc'])) for x in acts if x['save'])
    if sv(a['acts']) or sv(b['acts']):
        stats['save:t'] += 1; stats['save:s'] += sv(a['acts']) == sv(b['acts'])
        if sv(a['acts']) != sv(b['acts']): detail['save'].append(f"{a['name']}: ours {sv(a['acts'])} | official {sv(b['acts'])}")
    stats['effects ours'] += a['effects'] + sum(x['effects'] for x in a['acts'])
    stats['effects official'] += b['effects'] + sum(x['effects'] for x in b['acts'])
    stats['desc length ours'] += a['desc']; stats['desc length official'] += b['desc']
    stats['icon ours (not default)'] += not re.search(r'icons/svg|mystery-man', a['img'] or '')
    stats['icon official (not default)'] += not re.search(r'icons/svg|mystery-man', b['img'] or '')
for k in sorted({x.rsplit(':', 1)[0] for x in stats if x.endswith((':t', ':s'))}):
    print(f"  {k:18} {stats[k + ':s']:3}/{stats[k + ':t']:<3}")
for k in [x for x in stats if not x.endswith((':t', ':s'))]:
    print(f'  {k}: {stats[k]}')
for k, v in detail.items():
    print(f'== {k} ({len(v)})')
    for x in v[:int(sys.argv[3]) if len(sys.argv) > 3 else 10]:
        print('   ', x[:220])
