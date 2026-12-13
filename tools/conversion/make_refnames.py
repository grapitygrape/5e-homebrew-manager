"""Build refnames.json (SRD creature/spell/item/condition names used for auto-tagging) from a site checkout.
Usage: python make_refnames.py ../../../5e/data   (convert_book.py runs it the first time on its own)

Two sets: the 2014 books (PHB, MM, DMG; XGE/TCE spells) and the 2024 books (XPHB, XMM, XDMG). tagger.set_edition()
picks the set that matches the book's edition. A file the site checkout doesn't have is skipped."""
import json, os, sys

CONDITIONS = ['Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible', 'Paralyzed',
              'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious']


def build(d):
    def names(path, key, srcs=None):
        p = os.path.join(d, path)
        if not os.path.exists(p):
            return []
        j = json.load(open(p, encoding='utf-8'))
        return [(x['name'], x['source']) for x in j.get(key, []) if not srcs or x['source'] in srcs]
    out = {'creatures': names('bestiary/bestiary-mm.json', 'monster'),
           'spells': sum((names('spells/' + f, 'spell') for f in ('spells-phb.json', 'spells-xge.json', 'spells-tce.json')), []),
           'items': names('items.json', 'item', {'DMG', 'PHB'}) + names('items-base.json', 'baseitem', {'PHB', 'DMG'}),
           'creatures2024': names('bestiary/bestiary-xmm.json', 'monster'),
           'spells2024': names('spells/spells-xphb.json', 'spell'),
           'items2024': names('items.json', 'item', {'XDMG', 'XPHB'}) + names('items-base.json', 'baseitem', {'XPHB', 'XDMG'})}
    cp = os.path.join(d, 'conditionsdiseases.json')
    out['conditions'] = ([x['name'] for x in json.load(open(cp, encoding='utf-8'))['condition'] if x['source'] == 'PHB']
                         if os.path.exists(cp) else CONDITIONS)
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refnames.json'), 'w'))
    return {k: len(v) for k, v in out.items()}


if __name__ == '__main__':
    print(build(sys.argv[1] if len(sys.argv) > 1 else '../../../5e/data'))
