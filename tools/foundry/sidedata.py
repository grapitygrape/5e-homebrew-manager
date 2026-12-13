"""Foundry side data files: merge into a brew, or split back out.

The Foundry pass always exports its result as a separate side-data file (`<brew> (Foundry).json`). Merging it into
the brew itself is optional. Both forms load in Neptunium, validate against the 5etools-utils schema, and are
ignored by the site, which renders neither.

    python sidedata.py merge <brew.json> <side.json> [-o out.json]   # add/replace foundryMonster* entries in the brew
    python sidedata.py split <brew.json> <side.json> [--strip]       # write the brew's foundryMonster* to a side file
                                                                      #   (--strip also removes them from the brew)
    python sidedata.py stats <file.json>                             # what a file carries

merge replaces an entry with the same creature, entry name and source, and keeps everything else, so a re-export
after fixing one creature only changes that creature. Without -o it writes `<brew> (with Foundry).json` next to
the brew and leaves the original alone.
"""
import json, os, sys
from collections import Counter

PROPS = ('foundryMonster', 'foundryMonsterTrait', 'foundryMonsterAction', 'foundryMonsterBonus',
         'foundryMonsterReaction', 'foundryMonsterLegendary', 'foundryMonsterMythic')


def key(e):
    return '|'.join(str(e.get(k, '')).lower() for k in ('monsterName', 'monsterSource', 'name', 'source'))


def load(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def dump(obj, p):
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent='\t')
        f.write('\n')


def merge(brew, side):
    out = dict(brew)
    changed = Counter()
    for prop in PROPS:
        new = side.get(prop) or []
        if not new:
            continue
        keys = {key(e) for e in new}
        kept = [e for e in out.get(prop, []) if key(e) not in keys]
        out[prop] = kept + new
        changed[prop] = len(new)
    return out, changed


def split(brew, strip=False):
    side = {p: brew[p] for p in PROPS if brew.get(p)}
    rest = {k: v for k, v in brew.items() if not (strip and k in PROPS)}
    return side, rest


def side_meta(brew_meta, json_id=None):
    src = (brew_meta or {}).get('sources', [{}])[0]
    base = src.get('json', 'Brew')
    return {
        'sources': [{
            'json': json_id or base + 'Foundry',
            'abbreviation': (src.get('abbreviation') or 'BR') + 'f',
            'full': (src.get('full') or base) + ' (Foundry data)',
            'authors': src.get('authors', []),
            'convertedBy': src.get('convertedBy', []),
            'version': src.get('version', '1'),
        }],
        'edition': (brew_meta or {}).get('edition', 'classic'),
        'dateAdded': (brew_meta or {}).get('dateAdded', 0),
        'dateLastModified': (brew_meta or {}).get('dateLastModified', 0),
    }


def main(argv):
    if len(argv) < 2 or argv[0] not in ('merge', 'split', 'stats'):
        print(__doc__)
        return 2
    cmd = argv[0]
    if cmd == 'stats':
        d = load(argv[1])
        print({p: len(d.get(p) or []) for p in PROPS}, 'monsters:', len(d.get('monster') or []))
        return 0
    brew_p, side_p = argv[1], argv[2]
    if cmd == 'merge':
        out_p = argv[argv.index('-o') + 1] if '-o' in argv else os.path.splitext(brew_p)[0] + ' (with Foundry).json'
        merged, changed = merge(load(brew_p), load(side_p))
        dump(merged, out_p)
        print(f'merged {dict(changed)} into {out_p}')
    else:
        brew = load(brew_p)
        side, rest = split(brew, '--strip' in argv)
        if not side:
            print('no foundryMonster* data in', brew_p)
            return 1
        dump({'_meta': side_meta(brew.get('_meta')), **side}, side_p)
        if '--strip' in argv:
            dump(rest, brew_p)
        print(f'wrote {side_p}' + (f'; stripped {brew_p}' if '--strip' in argv else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
