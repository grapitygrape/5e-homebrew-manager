"""Compare two sets of Foundry actors field by field (e.g. our import + refine against a publisher's official module).

    python compare_actors.py <ours-summary.json> <reference-summary.json> [max details per category] [-v] [--subs subs.json]
The summaries come from actor-summary.js (HbmSummary.ofPack / HbmSummary.ofAdventure). --subs maps a world's spell
substitutions (Homebrew Manager Bridge: substitute -> replaced spell) so spell lists compare as printed.
"""
import json, re, sys, collections
ours = {a['name']: a for a in json.load(open(sys.argv[1]))}
off = {a['name']: a for a in json.load(open(sys.argv[2]))}
ALIAS = {}   # our name -> reference name, when the reference titles a creature differently
for a in list(off):
    if a.startswith('The ') and a[4:] not in off:
        ALIAS[a[4:]] = a
VERBOSE = '-v' in sys.argv


def norm_name(n):
    n = re.sub(r'\s*\{@recharge[^}]*\}|\s*\((?:recharge|costs?|\d+/day)[^)]*\)', '', n, flags=re.I)
    return re.sub(r'[^a-z0-9]', '', n.lower())


stats = collections.Counter()
detail = collections.defaultdict(list)
pairs = [(n, ALIAS.get(n, n)) for n in ours if ALIAS.get(n, n) in off]
print('matched', len(pairs), 'of ours', len(ours), '| official only:', sorted(set(off) - {p[1] for p in pairs})[:200] if VERBOSE else len(set(off) - {p[1] for p in pairs}))
print('ours only:', sorted(set(ours) - {p[0] for p in pairs}))
for on, fn in pairs:
    a, b = ours[on], off[fn]
    def cmp(key, x, y):
        stats[key + ':total'] += 1
        if x == y:
            stats[key + ':same'] += 1
        else:
            detail[key].append(f'{on}: ours {x} | official {y}')
    cmp('ac', a['ac']['value'], b['ac']['value'])
    cmp('hp', a['hp']['max'], b['hp']['max'])
    cmp('hp formula', (a['hp']['formula'] or '').replace(' ', ''), (b['hp']['formula'] or '').replace(' ', ''))
    cmp('abilities', {k: a['abil'][k] for k in ('str', 'dex', 'con', 'int', 'wis', 'cha')}, {k: b['abil'][k] for k in ('str', 'dex', 'con', 'int', 'wis', 'cha')})
    cmp('cr', a['cr'], b['cr'])
    cmp('type', a['type'], b['type'])
    cmp('size', a['size'], b['size'])
    cmp('movement', {k: v for k, v in a['mov'].items() if k in ('walk', 'fly', 'swim', 'climb', 'burrow')}, {k: v for k, v in b['mov'].items() if k in ('walk', 'fly', 'swim', 'climb', 'burrow')})
    cmp('senses', a['senses'], b['senses'])
    cmp('saves', sorted(a['saves']), sorted(b['saves']))
    cmp('skills', sorted(a['skills']), sorted(b['skills']))
    cmp('dr/di/ci', (sorted(a['dr']), sorted(a['di']), sorted(a['ci'])), (sorted(b['dr']), sorted(b['di']), sorted(b['ci'])))
    cmp('legendary actions/resistance', (a['legact'], a['legres']), (b['legact'], b['legres']))
    # items
    na = {norm_name(i['name']): i for i in a['items'] if i['type'] != 'spell'}
    nb = {norm_name(i['name']): i for i in b['items'] if i['type'] != 'spell'}
    SUBS = {norm_name(k): norm_name(v) for k, v in json.load(open(sys.argv[sys.argv.index('--subs') + 1])).items()} if '--subs' in sys.argv else {}
    # this world's Homebrew Manager Bridge substitutes some SRD spells: compare against the spell it replaces
    sa = sorted(SUBS.get(norm_name(i['name']), norm_name(i['name'])) for i in a['items'] if i['type'] == 'spell')
    sb = sorted(norm_name(i['name']) for i in b['items'] if i['type'] == 'spell')
    cmp('spell list', sa, sb)
    stats['features:official'] += len(nb)
    stats['features:ours'] += len(na)
    common = set(na) & set(nb)
    stats['features:matched'] += len(common)
    for k in set(nb) - set(na):
        detail['feature missing (official has)'].append(f'{on}: {nb[k]["name"]}')
    for k in set(na) - set(nb):
        detail['feature extra (ours only)'].append(f'{on}: {na[k]["name"]}')
    for k in common:
        x, y = na[k], nb[k]
        ta = sorted(t['type'] for t in x['acts']); tb = sorted(t['type'] for t in y['acts'])
        cmp('activity types', ta, tb)
        cmp('activity types (ignoring thrown/alt attack splits)', sorted(set(ta)), sorted(set(tb)))
        if ta == tb:
            for p, q in zip(sorted(x['acts'], key=lambda t: (t['type'], t['name'])), sorted(y['acts'], key=lambda t: (t['type'], t['name']))):
                if p['type'] == 'attack':
                    cmp('attack kind', (p['atk'] or {}).get('type'), (q['atk'] or {}).get('type'))
                def dn(ds):   # same damage, either representation: base weapon damage vs activity part with +@mod
                    return [(re.sub(r'\+@mod$', '', d['f'].replace(' ', '')), d['t']) for d in ds if d['f'] != '(base)']
                if p['dmg'] or q['dmg']:
                    cmp('damage formula/types', dn(p['dmg']), dn(q['dmg']))
                    cmp('damage in item base (official style)', bool(x.get('dmgBase', '').strip(',')), bool(y.get('dmgBase', '').strip(',')))
                if p['save'] or q['save']:
                    cmp('save ability/DC', ((p['save'] or {}).get('ab'), str((p['save'] or {}).get('dc'))), ((q['save'] or {}).get('ab'), str((q['save'] or {}).get('dc'))))
                    cmp('onSave', (p['save'] or {}).get('on'), (q['save'] or {}).get('on'))
                cmp('activation', p['act'], q['act'])
                cmp('target', p['tgt'], q['tgt'])
                cmp('range', p['rng'], q['rng'])
                cmp('uses (activity)', p['uses'], q['uses'])
        cmp('uses (item)', x['uses'], y['uses'])
        cmp('effects (count)', x['effects'] + sum(t['effects'] for t in x['acts']) > 0, y['effects'] + sum(t['effects'] for t in y['acts']) > 0)
        stats['desc enricher:ours'] += x['descHasEnricher']; stats['desc enricher:official'] += y['descHasEnricher']
        stats['icon not default:ours'] += not re.search(r'icons/svg|mystery-man', x['img'] or ''); stats['icon not default:official'] += not re.search(r'icons/svg|mystery-man', y['img'] or '')
    stats['bio:ours'] += a['bio'] > 0; stats['bio:official'] += b['bio'] > 0
    stats['actor effects:ours'] += a['effects']; stats['actor effects:official'] += b['effects']

print()
keys = sorted({k.rsplit(':', 1)[0] for k in stats})
for k in keys:
    if stats[k + ':total']:
        print(f"{k:32} {stats[k + ':same']:4}/{stats[k + ':total']:<4} {100 * stats[k + ':same'] / stats[k + ':total']:5.1f}%")
    else:
        print(f"{k:32} " + ' '.join(f"{s}={stats[k + ':' + s]}" for s in ('ours', 'official', 'matched') if stats[k + ':' + s] or s != 'matched'))
print()
for k, v in detail.items():
    print(f'== {k} ({len(v)})')
    for x in v[:int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 12]:
        print('   ', x[:230])
