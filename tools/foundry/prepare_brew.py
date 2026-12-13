"""Prepare a converted bestiary for the Foundry import: resolve `_copy` creatures and attach fluff.

Neptunium needs every creature whole (it can't resolve a `_copy` against a homebrew file it hasn't loaded), and it
only writes a biography when the creature carries its own `fluff`.

usage: python prepare_brew.py <brew.json> <out.json> [--base <site bestiary json> ...]
Handles the `_mod` modes the converter emits: "*" replaceTxt, replaceArr, appendArr, prependArr, removeArr.
A `_copy` of a creature from another file (an SRD creature) is resolved against the --base files
(e.g. 5e/data/bestiary/bestiary-mm.json); without one it is left out and reported.
"""
import copy, json, re, sys


def _replace_txt(x, rx, rep):
    if isinstance(x, str):
        return rx.sub(rep, x)
    if isinstance(x, list):
        return [_replace_txt(y, rx, rep) for y in x]
    if isinstance(x, dict):
        return {k: (_replace_txt(v, rx, rep) if k not in ('name', 'source', 'page') else v) for k, v in x.items()}
    return x


ABIL_NAME = {'str': 'Strength', 'dex': 'Dexterity', 'con': 'Constitution', 'int': 'Intelligence', 'wis': 'Wisdom', 'cha': 'Charisma'}
LABELS = {'actSaveFail': 'Failure:', 'actSaveSuccess': 'Success:', 'actSaveSuccessOrFail': 'Failure or Success:',
          'actTrigger': 'Trigger:', 'actResponse': 'Response:', 'm': 'Miss:', 'hom': 'Hit or Miss:'}


def classic_tags(x):
    """2024 stat block tags in the wording the Foundry tools read (they find saves as "{@dc N} Ability saving throw"
    and attacks as {@atk ...}): {@atkr m} -> {@atk m} ("Melee Attack:"), "{@actSave int} {@dc 25}" -> "{@dc 25}
    Intelligence saving throw", {@actSaveFail} -> {@i Failure:} and the other outcome labels. 2014 text is unchanged."""
    if isinstance(x, str):
        if '{@a' not in x and '{@m}' not in x and '{@hom}' not in x:
            return x
        x = re.sub(r'\{@atkr ([^}]+)\}', r'{@atk \1}', x)
        x = re.sub(r'\{@actSave (\w+)(?:,\w+)*\}\s*\{@dc (\d+)\}', lambda m: '{@dc %s} %s saving throw' % (m.group(2), ABIL_NAME.get(m.group(1), m.group(1))), x)
        x = re.sub(r'\{@(%s)\}\s*' % '|'.join(LABELS), lambda m: '{@i %s} ' % LABELS[m.group(1)], x)
        return x
    if isinstance(x, list):
        return [classic_tags(y) for y in x]
    if isinstance(x, dict):
        return {k: classic_tags(v) for k, v in x.items()}
    return x


def _name_of(e):
    return e.get('name') if isinstance(e, dict) else e


def apply_mod(mon, mod):
    for field, ops in mod.items():
        for op in ops if isinstance(ops, list) else [ops]:
            mode = op['mode'] if isinstance(op, dict) else op
            if field == '*' and mode == 'replaceTxt':
                rx = re.compile(op['replace'], re.I if 'i' in op.get('flags', '') else 0)
                # keep sentence case: "The mudling" → "The giant mudling", not "the giant mudling"
                rep = lambda m, w=op['with']: w[:1].upper() + w[1:] if m.group(0)[:1].isupper() else w
                for k in list(mon):
                    if k not in ('name', 'source', 'page', '_copy'):
                        mon[k] = _replace_txt(mon[k], rx, rep)
                continue
            arr = mon.setdefault(field, [])
            items = op.get('items', [])
            items = items if isinstance(items, list) else [items]
            if mode == 'appendArr':
                arr.extend(items)
            elif mode == 'prependArr':
                arr[:0] = items
            elif mode == 'replaceArr':
                i = next(k for k, e in enumerate(arr) if _name_of(e) == (op['replace'] if isinstance(op['replace'], str) else op['replace'].get('index')))
                arr[i:i + 1] = items
            elif mode == 'removeArr':
                names = op.get('names', [])
                names = names if isinstance(names, list) else [names]
                mon[field] = [e for e in arr if _name_of(e) not in names]
            else:
                raise ValueError(f"unsupported _mod mode {mode} on {field}")
    return mon


def main(src, out, bases=()):
    brew = json.load(open(src, encoding='utf-8'))
    own = {(m['name'], m.get('source')): m for m in brew.get('monster', []) if '_copy' not in m}
    for bp in bases:
        for m in json.load(open(bp, encoding='utf-8')).get('monster', []):
            if '_copy' not in m:
                own.setdefault((m['name'], m.get('source')), m)
    fluff = {f['name']: f for f in brew.get('monsterFluff', [])}
    res, skipped = [], []
    for m in brew.get('monster', []):
        if '_copy' in m:
            cp = m['_copy']
            base = own.get((cp['name'], cp.get('source')))
            if not base:
                skipped.append(f"{m['name']} (copy of {cp['name']}|{cp.get('source')})")
                continue
            r = copy.deepcopy(base)
            for k in ('srd', 'basicRules', 'otherSources', 'referenceSources', 'reprintedAs', 'hasToken', 'hasFluff', 'hasFluffImages',
                      'soundClip', 'legendaryGroup', 'environment', 'treasure', 'altArt', 'tokenHref', 'isNpc', 'isNamedCreature', 'familiar',
                      'variant', 'dragonCastingColor', 'dragonAge'):
                r.pop(k, None)   # facts about the SRD creature, not about the copy
            for k, v in m.items():
                if k not in ('_copy',):
                    r[k] = copy.deepcopy(v)
            apply_mod(r, cp.get('_mod', {}))
            m = r
        else:
            m = copy.deepcopy(m)
        f = fluff.get(m['name'])
        if f and f.get('entries') and 'fluff' not in m:
            m['fluff'] = {'entries': f['entries'], **({'images': f['images']} if f.get('images') else {})}
        res.append(classic_tags(m))
    outj = {'monster': res, 'legendaryGroup': brew.get('legendaryGroup', [])}
    json.dump(outj, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
    print(f"{len(res)} creatures ({sum(1 for m in res if 'fluff' in m)} with fluff); skipped: {skipped or 'none'}")


if __name__ == '__main__':
    args = sys.argv[1:]
    bases = [args[i + 1] for i, a in enumerate(args) if a == '--base']
    pos = [a for i, a in enumerate(args) if a != '--base' and (i == 0 or args[i - 1] != '--base')]
    main(pos[0], pos[1], bases)
