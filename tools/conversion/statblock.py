"""Parse marker-markdown statblocks into site classic monster JSON."""
import re
import tagger as T

SIZES = {'tiny': 'T', 'small': 'S', 'medium': 'M', 'large': 'L', 'huge': 'H', 'gargantuan': 'G'}
ALIGN = {
    'lawful good': ['L', 'G'], 'neutral good': ['N', 'G'], 'chaotic good': ['C', 'G'],
    'lawful neutral': ['L', 'N'], 'chaotic neutral': ['C', 'N'], 'lawful evil': ['L', 'E'],
    'neutral evil': ['N', 'E'], 'chaotic evil': ['C', 'E'], 'neutral': ['N'], 'unaligned': ['U'],
    'any alignment': ['A'], 'any evil alignment': ['L', 'NX', 'C', 'E'], 'any chaotic alignment': ['C', 'G', 'NY', 'E'],
    'any non-good alignment': ['L', 'NX', 'C', 'NY', 'E'], 'any non-lawful alignment': ['NX', 'C', 'G', 'NY', 'E'],
}
SECTION_NAMES = {
    'actions': 'action', 'action': 'action', 'bonus actions': 'bonus', 'actions bonus': 'bonus', 'bonus action': 'bonus',
    'reactions': 'reaction', 'reaction': 'reaction', 'legendary actions': 'legendary', 'mythic actions': 'mythic',
    'traits': 'trait',
}
LABELS = ['Armor Class', 'Hit Points', 'Speed', 'Saving Throws', 'Skills', 'Damage Vulnerabilities',
          'Damage Resistances', 'Damage Immunities', 'Condition Immunities', 'Senses', 'Languages',
          'Challenge', 'Proficiency Bonus', 'Condition Resistances']
ABIL_RE = re.compile(r'(?:\b(?:STR|DEX|CON|INT|WIS|CHA)\b\s*)?(\d{1,2})\s*\(\s*([+\-−–]?)\s*(\d{1,2})\s*\)')
WARN = []
HP_DIE = {}


def strip_md(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = re.sub(r'^\s*#+\s*', '', s)
    s = re.sub(r'^\s*>\s*', '', s)
    s = s.replace('|', ' ').replace('**', '').replace('*', '')
    s = re.sub(r'-{3,}', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def parse_type_line(s, name):
    s = strip_md(s).strip(' ,')
    # "Medium humanoid (any alignment)": the alignment sits in the parentheses, no comma
    # ... and any alignment in parentheses: "Medium aberration (chaotic evil)"
    AL_WORDS = r'(?:any|unaligned|typically|usually|generally|often|lawful|chaotic|neutral|good|evil)'
    s = re.sub(r'(?i)^(.*?)\s*\((' + AL_WORDS + r'[^)]*?)\)\s*$', r'\1, \2', s) if ',' not in s else s
    m = re.match(r'(?i)(swarm of )?(tiny|small|medium|large|huge|gargantuan)(?:\s+or\s+(tiny|small|medium|large|huge|gargantuan))?\s+(.+?)(?:\s*\(([^)]*)\))?\s*,\s*(.+)$', s)
    if not m:
        m3 = re.match(r'(?i)(swarm of )?(tiny|small|medium|large|huge|gargantuan)(?:\s+or\s+(tiny|small|medium|large|huge|gargantuan))?\s+'
                      r'(?:swarm of (tiny|small|medium|large|huge|gargantuan)\s+)?([a-z]+?)s?(?:\s*\(([^)]*)\))?\s*$', s)
        if m3:   # no alignment printed (2024 books may leave it out)
            swarm, sz, sz2, swsz, typ, tags = m3.groups()
            typ = {'monstrositie': 'monstrosity', 'monstrosities': 'monstrosity'}.get(typ.lower(), typ.lower())
            tobj = {'type': typ}
            if swsz:
                tobj['swarmSize'] = SIZES[swsz.lower()]
            if tags:
                tobj['tags'] = [t.strip().lower() for t in tags.split(',') if t.strip()]
            return {'size': [SIZES[sz.lower()]] + ([SIZES[sz2.lower()]] if sz2 else []), 'type': tobj if len(tobj) > 1 else tobj['type']}
        m2 = re.match(r'(?i)(?:great\s+)?(\w+)(?:\s*\(([^)]*)\))?\s*,\s*(.+)$', s)
        if m2 and HP_DIE.get('die'):
            WARN.append(f'{name}: type line {s!r} has no size; size from hit die d{HP_DIE["die"]}')
            sz = {6: 'small', 8: 'medium', 10: 'large', 12: 'huge', 20: 'gargantuan', 4: 'tiny'}[HP_DIE['die']]
            return parse_type_line(f'{sz} {m2.group(1)}' + (f' ({m2.group(2)})' if m2.group(2) else '') + f', {m2.group(3)}', name)
        WARN.append(f'{name}: type line unparsed: {s!r}')
        return {}
    out = {}
    swarm, sz, sz2, typ, tags, al = m.groups()
    out['size'] = [SIZES[sz.lower()]] + ([SIZES[sz2.lower()]] if sz2 else [])
    typ = typ.strip().lower()
    tobj = {'type': typ}
    sm = re.match(r'swarm of (tiny|small|medium|large|huge) (\w+)', typ)
    if sm:
        t = sm.group(2)
        t = t[:-1] if t.endswith('s') and t not in ('fiends',) else t
        tobj = {'type': {'beasts': 'beast'}.get(sm.group(2), t), 'swarmSize': SIZES[sm.group(1)]}
    if tags:
        tobj['tags'] = [t.strip().lower() for t in re.split(r',', tags) if t.strip()]
    out['type'] = tobj if len(tobj) > 1 else tobj['type']
    al = al.strip().lower()
    prefix = ''
    for p in ('generally ', 'typically ', 'usually ', 'often '):
        if al.startswith(p):
            prefix, al = p, al[len(p):]
    if al in ALIGN:
        out['alignment'] = ALIGN[al]
    else:
        WARN.append(f'{name}: alignment {al!r} -> special')
        out['alignment'] = [{'special': al}]
    if prefix:
        out['alignmentPrefix'] = prefix
    return out


def split_list(s):
    parts = re.split(r',\s*(?:and\s+)?|\s+and\s+', s)
    return [p.strip().rstrip('.').lower() for p in parts if p.strip()]


def parse_damage(s, key, name):
    s = s.strip().rstrip('.')
    out = []
    for part in [p.strip() for p in s.split(';') if p.strip()]:
        if re.search(r'\b(from|that|while|except|if|when)\b', part):
            m = re.match(r'(.*?)\s+((?:from|that|while|except|if|when)\b.*)$', part)
            types = [t for t in split_list(m.group(1)) if t in T.DAMAGE_TYPES]
            if types:
                out.append({key: types, 'note': m.group(2), 'cond': True})
            else:
                out.append({'special': part})
        else:
            for t in split_list(part):
                if t in T.DAMAGE_TYPES:
                    out.append(t)
                else:
                    WARN.append(f'{name}: {key} item {t!r} -> special')
                    out.append({'special': t})
    return out


def parse_speed(s, name):
    out = {}
    s = s.replace('ft ', 'ft. ').rstrip('.')
    s = re.sub(r'(?i)\b(\d+)\s*(?:feet|foot)\b', r'\1 ft.', s)
    s = re.sub(r'(?i)\bswimming\b', 'swim', s); s = re.sub(r'(?i)\bflying\b', 'fly', s); s = re.sub(r'(?i)\bclimbing\b', 'climb', s)
    s = re.sub(r'(\d+(?:[.,]\d+)?)\s*m\b', lambda m: '%d ft.' % (round(float(m.group(1).replace(',', '.')) / 1.5) * 5), s)
    s = re.sub(r'(?<=ft\.) (?=(?:fly|swim|climb|burrow) \d)', ', ', s)   # '30 ft. climb 30 ft.' (missing comma)
    for part in [p.strip() for p in re.split(r',(?![^()]*\))', s) if p.strip()]:
        m = re.match(r'(?i)(walk|fly|swim|climb|burrow)?\s*(\d+)\s*ft\.?\s*(\(.*\))?', part)
        if not m:
            WARN.append(f'{name}: speed part {part!r}')
            continue
        mode = (m.group(1) or 'walk').lower()
        val = int(m.group(2))
        cond = m.group(3)
        if cond and 'hover' in cond.lower():
            out['canHover'] = True
        out[mode] = {'number': val, 'condition': cond} if cond else val
    if 'walk' not in out:
        out['walk'] = 0
    return out


ARMOR_ALIAS = {  # printed armour name -> SRD item (British spellings and short forms)
    'leather': 'leather armor', 'leather armour': 'leather armor', 'studded leather': 'studded leather armor',
    'studded leather armour': 'studded leather armor', 'hide': 'hide armor', 'hide armour': 'hide armor',
    'chainmail': 'chain mail', 'chain': 'chain mail', 'splint': 'splint armor', 'splint armour': 'splint armor',
    'plate': 'plate armor', 'plate armour': 'plate armor', 'scale': 'scale mail', 'padded': 'padded armor',
    'padded armour': 'padded armor', 'ring mail': 'ring mail', 'chain shirt': 'chain shirt', 'breastplate': 'breastplate',
    'half plate': 'half plate armor', 'half plate armour': 'half plate armor', 'robe of the archmage': 'robe of the archmagi',
}
NOT_ITEMS = {'natural armour': 'natural armor', 'unarmoured defense': 'unarmored defense', 'unarmoured defence': 'unarmored defense'}


def parse_ac(s, name):
    s = s.strip()
    # "12 (15 with mage armour)": the second value is its own AC entry, as in the SRD mage
    mw = re.match(r'(\d+)\s*\((\d+) with (?:the )?(mage armou?r|barkskin|shield of faith)\)\s*$', s, re.I)
    if mw:
        sp = 'mage armor' if mw.group(3).lower().startswith('mage') else mw.group(3).lower()
        return [int(mw.group(1)), {'ac': int(mw.group(2)), 'condition': 'with {@spell %s}' % sp, 'braces': True}]
    m = re.match(r'(\d+)\s*(?:\((.*)\))?\s*(.*)$', s.strip())
    if not m:
        return [{'special': s.strip()}]
    ac, frm, rest = m.groups()
    obj = {'ac': int(ac)}
    if frm:
        items = []
        for f in [x.strip() for x in frm.split(',')]:
            f = NOT_ITEMS.get(f.lower(), f)
            f = re.sub(r'(?i)\bmage armour\b', '{@spell mage armor}', f)
            low = ARMOR_ALIAS.get(f.lower(), f.lower())
            pm = re.match(r'([+]\d) (.+)$', low)
            if pm and ARMOR_ALIAS.get(pm.group(2), pm.group(2)) in T.ITEMS:
                items.append('{@item %s %s|dmg}' % (pm.group(1), ARMOR_ALIAS.get(pm.group(2), pm.group(2))))
                continue
            if low in T.ITEMS:
                f = low
                n, src = T.ITEMS[f.lower()]
                items.append('{@item %s|%s}' % (f.lower(), src.lower()))
            else:
                items.append(f)
        obj['from'] = items
    if rest.strip(' -—|'):
        obj['condition'] = rest.strip()
    return [obj] if len(obj) > 1 else [int(ac)]


NEW_AC = re.compile(r'^\|?\s*\*\*AC\*\*\s*\d|^\|?\s*AC\s+\d+\s+Initiative\b')
NEW_CR = re.compile(r'\*\*(?:CR|Challenge)\*\*\s*[\d½¼⅛/]|^\s*CR\s+[\d½¼⅛/]+\s*\(XP')
LORE_HEADINGS = r'combat tactics|tactics$|harvestable|components|lore|knowledge|encounters?$|lair|variants?$|^appendix|sidebar|roleplaying|treasure'
NEW_LABELS = ['AC', 'Initiative', 'HP', 'Speed', 'Skills', 'Vulnerabilities', 'Resistances', 'Immunities', 'Gear', 'Senses', 'Languages', 'CR']
ABBR = {'str': 'str', 'dex': 'dex', 'con': 'con', 'int': 'int', 'wis': 'wis', 'cha': 'cha'}
PB_OF_CR = [(0, 2), (5, 3), (9, 4), (13, 5), (17, 6), (21, 7), (25, 8), (29, 9)]


def _cr_value(cr):
    try:
        return float(eval(cr)) if '/' in cr else float(cr)
    except Exception:
        return 0


def parse_header_2024(lines, name):
    """2024 stat block: type line (often a heading), "AC n Initiative +n (n) HP n (dice) Speed ...", an ability table
    with MOD and SAVE columns, then Skills / Resistances / Vulnerabilities / Immunities (damage; conditions) / Gear /
    Senses (...; Passive Perception n) / Languages / CR n (XP n, or n in lair; PB +n)."""
    mon = {'_v2024': True}
    ac_at = next((x for x, l in enumerate(lines) if NEW_AC.match(l.strip())), 1)
    # the type line is just above the AC line (the name may be far above, past lore sections)
    type_line = next((l for l in reversed(lines[1:ac_at]) if re.match(r'(?i)^\W*(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b', strip_md(l).lstrip('# '))), None)
    lines = [lines[0]] + ([type_line] if type_line else []) + lines[ac_at:]
    hd = re.search(r'HP\**\s*\d+\s*\(\d+d(\d+)', ' '.join(lines))
    HP_DIE['die'] = int(hd.group(1)) if hd else None
    if type_line:
        mon.update(parse_type_line(strip_md(type_line).lstrip('# '), name))
    else:
        WARN.append(f'{name}: no type line')
    # abilities: STR score MOD SAVE, in a table or in text
    flat_all = ' '.join(re.sub(r'!\[[^\]]*\]\([^)]*\)', ' ', l) for l in lines[1:])
    ab = re.findall(r'\b(STR|DEX|CON|INT|WIS|CHA)\b[\s|*]*(\d{1,2})[\s|*]*([+\-−–]\s*\d+)[\s|*]*([+\-−–]\s*\d+)', flat_all)
    saves = {}
    for k, score, mod, save in ab:
        k = k.lower()
        mon[k] = int(score)
        num = lambda x: int(re.sub(r'\s', '', x).replace('−', '-').replace('–', '-'))
        if num(mod) != (int(score) - 10) // 2:
            WARN.append(f'{name}: {k} {score} mod mismatch ({num(mod)} vs {(int(score) - 10) // 2})')
        if num(save) != num(mod):
            saves[k] = f'{num(save):+d}'
    if 0 < len(ab) < 6:   # none at all: the markdown lost the table, and the build reads it from the page
        WARN.append(f'{name}: only {len(ab)} ability scores found')
    if saves:
        mon['save'] = saves
    flat = ' '.join(strip_md(l) for l in lines[1:] if not l.strip().startswith('|') and l is not type_line)
    flat = re.sub(r'\s+', ' ', flat)
    flat = re.sub(r'\bChallenge\b(?=\s*[\d½¼⅛/]+\s*\(XP)', 'CR', flat)   # some 2024 books keep the old label
    pieces = re.split(r'\b(' + '|'.join(NEW_LABELS) + r')\b', flat)
    f = {}
    for i in range(1, len(pieces) - 1, 2):
        f.setdefault(pieces[i], pieces[i + 1].strip(' .:;'))
    if 'AC' in f:
        mon['ac'] = parse_ac(f['AC'], name)
    hp = f.get('HP', '')
    m = re.match(r'(\d+)\s*\(([^)]+)\)\s*$', hp)
    mon['hp'] = {'average': int(m.group(1)), 'formula': T._dice(m.group(2))} if m else {'special': hp}
    if 'Speed' in f:
        mon['speed'] = parse_speed(f['Speed'], name)
    cr = f.get('CR', '')
    cm = re.match(r'([\d/½¼⅛]+)', cr)
    pb = None
    if cm:
        crv = cm.group(1).replace('½', '1/2').replace('¼', '1/4').replace('⅛', '1/8')
        lair = re.search(r'([\d,]+) in lair', cr)
        mon['cr'] = {'cr': crv, 'xpLair': int(lair.group(1).replace(',', ''))} if lair else crv
        pbm = re.search(r'PB \+?(\d+)', cr)
        pb = int(pbm.group(1)) if pbm else next(p for c, p in reversed(PB_OF_CR) if _cr_value(crv) >= c)
    else:
        WARN.append(f'{name}: CR unparsed {cr!r}')
    if 'Initiative' in f and 'dex' in mon:
        im = re.match(r'([+\-−–]?\d+)', f['Initiative'].replace(' ', ''))
        if im:
            init = int(im.group(1).replace('−', '-').replace('–', '-'))
            dmod = (mon['dex'] - 10) // 2
            k = next((k for k in (1, 2) if pb and init == dmod + k * pb), None)
            if k:
                mon['initiative'] = {'proficiency': k}
            elif init != dmod:
                mon['initiative'] = init
    if 'Skills' in f:
        SK = ['acrobatics', 'animal handling', 'arcana', 'athletics', 'deception', 'history', 'insight', 'intimidation', 'investigation',
              'medicine', 'nature', 'perception', 'performance', 'persuasion', 'religion', 'sleight of hand', 'stealth', 'survival']
        mon['skill'] = {k.strip().lower(): '+' + v for k, v in re.findall(r'([A-Za-z ]+?)\s*\+\s*(\d+)', f['Skills'].replace(',', ' ')) if k.strip().lower() in SK}
    dtypes = {'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'}
    for lab, key in (('Vulnerabilities', 'vulnerable'), ('Resistances', 'resist'), ('Immunities', 'immune')):
        if lab not in f:
            continue
        # "Bludgeoning, Necrotic; Charmed, Frightened": each word is sorted by what it is; a word that is neither a
        # damage type nor a condition (a book's own condition) goes with its neighbours
        parts = [p for p in f[lab].split(';')]
        dmg, cond = [], []
        for pi, part in enumerate(parts):
            toks = [t.strip() for t in re.split(r',(?![^()]*\))|\band\b', part) if t.strip(' .')]
            kinds = ['c' if t.lower().strip(' .') in T.CONDITIONS else 'd' if any(d in t.lower() for d in dtypes) or 'nonmagical' in t.lower() else '?' for t in toks]
            side = 'c' if 'c' in kinds and 'd' not in kinds or (pi > 0 and 'd' not in kinds) else 'd'
            for t, k in zip(toks, kinds):
                (cond if (k if k != '?' else side) == 'c' else dmg).append(t.strip(' .'))
        if dmg:
            mon[key] = parse_damage(', '.join(dmg).lower(), key, name)
        if cond:
            if key == 'immune':
                # a book's own condition isn't one the schema knows: kept as text
                mon['conditionImmune'] = [c.lower() if c.lower() in T.CONDITIONS else {'special': c} for c in cond]
            else:
                mon['_condres'] = ', '.join(cond)
    if 'Gear' in f:
        mon['_gearText'] = f['Gear']
    if 'Senses' in f:
        sen = f['Senses']
        pm = re.search(r'Passive Perception\s*(\d+)', sen, re.I)
        if pm:
            mon['passive'] = int(pm.group(1))
        others = [x.strip() for x in re.split(r'[,;]', re.sub(r'Passive Perception\s*\d+', '', sen, flags=re.I)) if x.strip(' .,;')]
        if others:
            mon['senses'] = [re.sub(r'(\d+)\s*(?:feet|ft)\b\.?', r'\1 ft.', o.strip(' .')) for o in others]
    if 'Languages' in f:
        lg = f['Languages'].strip()
        if lg.strip('-—– ') and lg.lower() != 'none':
            mon['languages'] = [x.strip() for x in re.split(r'[,;](?![^()]*\))', lg) if x.strip()]
    for need in ('ac', 'hp', 'speed', 'cr'):
        if need not in mon:
            WARN.append(f'{name}: missing {need}')
    return mon


def parse_header(lines, name):
    """lines: raw md lines from name line to challenge/PB line inclusive."""
    if any(NEW_AC.match(l.strip()) for l in lines):   # lore sections can sit between the name and a 2024 stat block
        return parse_header_2024(lines, name)
    mon = {}
    # type line: first italic-ish line containing a size word
    type_line = None
    first = lines[0]
    m = re.search(r'\*(?:\s*)((?:swarm of )?(?:tiny|small|medium|large|huge|gargantuan)\b[^*]*)\*', first, re.I)
    if m:
        type_line = m.group(1)
    else:
        for l in lines[1:6]:
            if re.search(r'(?i)^\W*(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b', strip_md(l)):
                type_line = l
                break
    hd = re.search(r'Hit Points\**\s*\**\s*\d+\s*\(\d+d(\d+)', ' '.join(lines))
    HP_DIE['die'] = int(hd.group(1)) if hd else None
    if type_line:
        mon.update(parse_type_line(type_line, name))
    else:
        WARN.append(f'{name}: no type line')
    lines = [re.sub(r'!\[[^\]]*\]\([^)]*\)', ' ', l) for l in lines]
    flat = ' '.join(strip_md(l) for l in lines[1:] if strip_md(l) != strip_md(type_line or '@@'))
    if type_line and strip_md(type_line) in flat:
        flat = flat.replace(strip_md(type_line), ' ', 1)
    # abilities
    ab = ABIL_RE.findall(flat)
    if len(ab) >= 6:
        for k, (score, sign, mod) in zip(['str', 'dex', 'con', 'int', 'wis', 'cha'], ab[:6]):
            mon[k] = int(score)
            exp = (int(score) - 10) // 2
            got = int(mod) * (-1 if sign in '-−–' and sign else 1)
            if exp != got:
                WARN.append(f'{name}: {k} {score} mod mismatch ({got} vs {exp})')
    else:
        WARN.append(f'{name}: only {len(ab)} ability scores found')
    flat = ABIL_RE.sub(' ', flat)
    flat = re.sub(r'\b(STR|DEX|CON|INT|WIS|CHA)\b(?![\s,]*[+\-−]\s*\d)', ' ', flat)   # keep 'CHA +6' in saving throws
    # labelled fields
    lab_re = re.compile(r'\b(' + '|'.join(LABELS) + r')\b:?')
    pieces = lab_re.split(flat)
    fields = {}
    for i in range(1, len(pieces) - 1, 2):
        fields.setdefault(pieces[i], pieces[i + 1].strip(' .:'))
    if 'Armor Class' in fields:
        mon['ac'] = parse_ac(fields['Armor Class'], name)
    hp = fields.get('Hit Points', '')
    m = re.match(r'(\d+)\s*\(([^)]+)\)\s*$', hp)
    mon['hp'] = {'average': int(m.group(1)), 'formula': T._dice(m.group(2))} if m else {'special': hp}
    if 'Speed' in fields:
        mon['speed'] = parse_speed(fields['Speed'], name)
    if 'Saving Throws' in fields:
        mon['save'] = {k.lower()[:3]: '+' + v for k, v in re.findall(r'(Str|Dex|Con|Int|Wis|Cha)\w*[\s,]*\+\s*(\d+)', fields['Saving Throws'], re.I)}
    if 'Skills' in fields:
        import difflib
        SK = ['acrobatics', 'animal handling', 'arcana', 'athletics', 'deception', 'history', 'insight', 'intimidation', 'investigation',
              'medicine', 'nature', 'perception', 'performance', 'persuasion', 'religion', 'sleight of hand', 'stealth', 'survival']
        mon['skill'] = {}
        for k, v in re.findall(r'([A-Za-z ]+?)\s*\(?\+\s*(\d+)\)?', fields['Skills'].replace(',', ' ')):
            k = k.strip().lower()
            if k not in SK:
                c = difflib.get_close_matches(k, SK, n=1, cutoff=0.7)
                WARN.append(f'{name}: skill {k!r} -> {c[0] if c else "DROPPED"} (source typo)')
                if not c:
                    continue
                k = c[0]
            mon['skill'][k] = '+' + v
    for lab, key in (('Damage Vulnerabilities', 'vulnerable'), ('Damage Resistances', 'resist'), ('Damage Immunities', 'immune')):
        if lab in fields and fields[lab].strip('-— '):
            mon[key] = parse_damage(fields[lab], key, name)
    if 'Condition Immunities' in fields:
        ci = []
        toks = split_list(fields['Condition Immunities'])
        toks = [w for t in toks for w in (t.split() if all(x in T.CONDITIONS for x in t.split()) else [t])]
        for c in toks:
            if c in T.CONDITIONS:
                ci.append(c)
            elif c:
                WARN.append(f'{name}: condition immunity {c!r} -> special')
                ci.append({'special': c})
        mon['conditionImmune'] = ci
    if 'Condition Resistances' in fields:
        mon['_condres'] = fields['Condition Resistances']
    if 'Senses' in fields:
        sen = fields['Senses']
        pm = re.search(r'passive Perception\s*(\d+)', sen, re.I)
        if pm:
            mon['passive'] = int(pm.group(1))
        others = [x.strip().replace('true sight', 'truesight') for x in re.split(r',', re.sub(r'passive Perception\s*\d+', '', sen, flags=re.I)) if x.strip(' .,')]
        if others:
            mon['senses'] = [re.sub(r'(\d+)\s*(?:feet|ft)\b\.?', r'\1 ft.', o.strip(' .')) for o in others]
    if 'Languages' in fields:
        lg = fields['Languages'].strip()
        if lg and lg.strip('-—– ') != '':
            mon['languages'] = [x.strip() for x in re.split(r',(?![^()]*\))', lg) if x.strip()]
    if 'Challenge' in fields:
        cm = re.match(r'([\d/½¼⅛]+)', fields['Challenge'].strip())
        cr = cm.group(1).replace('½', '1/2').replace('¼', '1/4').replace('⅛', '1/8') if cm else None
        if cr:
            mon['cr'] = cr
        else:
            WARN.append(f'{name}: CR unparsed {fields["Challenge"]!r}')
    pb = fields.get('Proficiency Bonus', '')
    if pb and not re.match(r'^\+?\d+$', pb.strip()):
        mon['pbNote'] = pb.strip()
    for need in ('ac', 'hp', 'speed', 'cr'):
        if need not in mon:
            WARN.append(f'{name}: missing {need}')
    return mon


ENTRY_HEAD = re.compile(r'^\s*(?:[-*]\s+)?\*\*\*?(.+?)\*?\*\*\*?\s*[.:!]?\s*\*{0,3}\s*(.*)$')


def is_entry_start(line):
    s = line.strip()
    if not s.startswith(('**', '- **', '* **', '***')):
        return None
    m = re.match(r'^(?:[-*]\s+)?\*\*\*?([^*]+?)\*\*\*?([.!:]?)\s*(.*)$', s)
    if not m:
        return None
    nm, punct, rest = m.groups()
    nm = nm.strip()
    # name ends with punctuation inside bold, or punct right after
    if nm.endswith(('.', '!', ':', '?')) or punct or rest.startswith('.'):
        nm = nm.rstrip('.:').strip()
        rest = rest.lstrip('.').strip()
        if len(nm) > 90:
            return None
        return nm, rest
    return None


CUSTOM_SECTIONS = {}   # book-specific statblock headings -> (section, marker) e.g. {'unique powers': 'trait'}


def section_of(line):
    s = strip_md(line).lower().strip(' :')
    if s in CUSTOM_SECTIONS and line.strip().startswith('#'):
        return 'custom:' + s
    # a book's own kind of action as a statblock heading ("## Epic Actions"): kept as one entry with its sub-entries
    if line.strip().startswith('#') and re.fullmatch(r'[a-z]+ actions', s) and s not in SECTION_NAMES \
            and s != 'lair actions':   # lair actions belong to a legendary group, not the stat block
        CUSTOM_SECTIONS[s] = 'action'
        return 'custom:' + s
    if line.strip().startswith('#') or re.fullmatch(r'[A-Za-z ]+', line.strip()) or line.strip().startswith('**'):
        return SECTION_NAMES.get(s)
    return None


SPELL_LINE = re.compile(r'^\s*(?:[-*]\s*)?\**\s*(at will|cantrips?|\d+/day(?: each)?|\d+(?:st|nd|rd|th)(?: level)?(?= ?\(| level)|\d+/rest)[^:]*:', re.I)
STD_LEG = re.compile(r'can take (\d+) legendary actions', re.I)


def find_statblocks(L):
    """Return list of (name_idx, ac_idx, end_hdr_idx)."""
    out = []
    # a heading the book repeats ("Combat Tactics", "Study the Foe", "Harvestable Components (Rare)") is a section, not a name
    hcount = {}
    for l in L:
        if l.lstrip().startswith('#'):
            k = re.sub(r'\s*\(.*?\)\s*', '', strip_md(re.sub(r'<span id="[^"]*"></span>', '', l)).strip().lower())
            hcount[k] = hcount.get(k, 0) + 1
    repeated = {k for k, n in hcount.items() if n >= 3}
    for i, l in enumerate(L):
        new_style = bool(NEW_AC.match(l.strip()))   # 2024 stat block: "**AC** 18 **Initiative** +14 (24) **HP** 175 ..."
        if not new_style:
            if not re.search(r'Armor Class\**\s*\|?\s*\**\s*\d', l) and not re.search(r'^\|?\s*\**Armor Class', l.strip()):
                continue
            if re.search(r'Armor Class \d+ \+ PB|Armor Class\** \d', l) is None and 'Armor Class' not in l[:40]:
                continue
        # look back for the name line
        j = i - 1
        name_idx = None
        while j >= max(0, i - 10):
            s = re.sub(r'<span id="[^"]*"></span>', '', L[j]).strip()
            if not s or s.startswith('![') or re.fullmatch(r'\*[^*]+\*', s):
                j -= 1
                continue
            st = strip_md(s)
            if re.match(r'(?i)^(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b', st) and not s.startswith('#') or (s.startswith('#') and re.match(r'(?i)^(tiny|small|medium|large|huge|gargantuan)\b', st)):
                j -= 1
                continue
            if s.startswith('#') or re.fullmatch(r'\*\*[^*]+\*\*.*', s):
                name_idx = j
            break
        if name_idx is None and new_style:
            # 2024 books put lore sections ("Combat Tactics", "Harvestable Components") between the creature's heading
            # and its stat block: the nearest heading above that isn't one of those names the creature
            for j in range(i - 1, max(0, i - 200), -1):
                t = L[j].strip()
                if t.startswith('#'):
                    ht = strip_md(re.sub(r'<span id="[^"]*"></span>', '', t)).strip().lower()
                    if not re.search(LORE_HEADINGS, ht) and re.sub(r'\s*\(.*?\)\s*', '', ht) not in repeated \
                            and not re.match(r'(?i)(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b', ht):
                        name_idx = j
                        break
        if name_idx is None:
            WARN.append(f'AC at line {i+1} with no name line')
            continue
        # header end: Challenge line (+PB on following line)
        k = i
        while k < min(len(L), i + 45) and not re.search(r'Challenge\**\s*\**\s*[\d½¼⅛]', L[k]) and not re.search(r'^\|\s*Challenge', L[k]) \
                and not (new_style and NEW_CR.search(L[k])):
            k += 1
        if k >= i + 45 and new_style:   # no CR printed: the header ends before the first section heading
            k2 = next((x for x in range(i, min(len(L), i + 45)) if re.match(r'^#+\s*\**(Traits|Actions|Bonus Actions|Reactions|Legendary Actions)\b', L[x].strip())), None)
            if k2:
                WARN.append(f'line {i+1}: no CR line')
                k = k2 - 1
        if k >= i + 45 and not new_style and sum(1 for x in L[i:i + 14] if re.search(r'Hit Points|Speed', x)) >= 2:
            # the Challenge line (and often the ability table) lost from the markdown: the header ends before the
            # first entry or section; the build reads the CR and the scores from the PDF
            k2 = next((x for x in range(i + 1, min(len(L), i + 45))
                       if re.match(r'^#+\s*\**(Actions|Reactions|Bonus Actions|Legendary Actions)\b', L[x].strip())
                       or re.match(r'^\*{2,3}_?[A-Z][^*]{0,60}?(?:\.\*{2,3}|\*{2,3}\.)\s', L[x].strip())), None)
            if k2:
                WARN.append(f'line {i+1}: no Challenge line, stat block read up to the first entry')
                k = k2 - 1
        if k >= i + 45:
            WARN.append(f'line {i+1}: no Challenge line')
            continue
        if 'Proficiency' not in L[k] and not new_style:
            for k2 in range(k + 1, k + 4):
                if 'Proficiency Bonus' in L[k2]:
                    k = k2
                    break
        out.append((name_idx, i, k))
    return out


def body_extent(L, start, stop_at):
    """Decide where the statblock body ends. Returns (end_idx_exclusive, stop_reason)."""
    cur = 'trait'
    last_text = ''
    n_leg = 0
    i = start
    while i < stop_at:
        s = L[i].strip()
        if not s or s.startswith('!['):
            i += 1
            continue
        sec = section_of(s)
        if sec:
            cur = sec if not sec.startswith('custom:') else 'trait'
            last_text = 'custom:' if sec.startswith('custom:') else ''
            i += 1
            continue
        if s.startswith('#'):
            return i, 'heading'
        if s.startswith(('>', '|')):
            return i, 'quote/table'
        if is_entry_start(s):
            if cur == 'legendary':
                n_leg += 1
            last_text = s
            i += 1
            continue
        if SPELL_LINE.match(s) or re.match(r'^[-*]\s', s):
            last_text = s
            i += 1
            continue
        if cur == 'legendary' and n_leg == 0 and STD_LEG.search(s):
            last_text = s
            i += 1
            continue
        mech = re.search(r'saving throw|hit points|\bDC ?\d|damage|\bthe target|On a (failure|success)|\bits turns?\b|bonus action|\breaction\b', s)
        if last_text and (not re.search(r'[.!?)”"]\**$', last_text) or last_text.endswith(':') or s[0].islower() or mech):
            last_text = s
            i += 1
            continue
        return i, 'prose'
    return stop_at, 'next'


def clean_name(n):
    # a type line exported on the name line: "### **Bog Crawler** *Large beast, unaligned*"
    n = re.sub(r'(?i)\s*\*\s*(?:swarm of )?(?:tiny|small|medium|large|huge|gargantuan)\b[^*]*,[^*]*\*\s*$', '', n)
    n = strip_md(n)
    n = re.sub(r'\s*\\?\*$', '', n).strip()
    return n


# names books print for a spell that the site spells otherwise (typos and stray marks); the SRD's name for a spell
# the site names after its inventor is found by tagger.spell_key
SPELL_ALIAS = {'magic hand': 'mage hand', 'mage armor\\': 'mage armor', 'pass': 'pass without trace', 'stoneskin\\': 'stoneskin'}


def parse_spell_list(txt):
    txt = re.sub(r'^[-*]\s*', '', txt.strip())
    head, _, rest = txt.partition(':')
    out = []
    for part in re.split(r',(?![^()]*\))', rest):
        p = re.sub(r'[\\*.]+$', '', part.strip()).strip()
        p = re.sub(r'^[\\*]+', '*', p)
        if not p:
            continue
        m = re.match(r'^\**\*?([^*(]+?)\*?\**\s*(\(.*\))?\s*\**$', p)
        nm = (m.group(1) if m else p).strip().strip('*')
        extra = (' ' + m.group(2)) if m and m.group(2) else ''
        key = SPELL_ALIAS.get(nm.lower().strip('\\* '), nm.lower().strip('\\* '))
        key = SPELL_ALIAS.get(key.replace('armour', 'armor'), key.replace('armour', 'armor'))   # British spellings
        key = T.spell_key(key)
        if key in T.SPELLS:
            sn, src = T.SPELLS[key]
            out.append(('{@spell %s}' % key if src == 'PHB' else '{@spell %s|%s}' % (key, src.lower())) + extra)
        else:
            T.UNRESOLVED.append('spell:' + nm)
            out.append('{@i %s}%s' % (nm, extra))
    return strip_md(head).lower(), out


def build_spellcasting(entry, displayAs):
    head = ' '.join(entry['entries'])
    sc = {'name': entry['name'], 'type': 'spellcasting', 'headerEntries': [T.convert(head)]}
    am = re.search(r'(Intelligence|Wisdom|Charisma)', head)
    if am:
        sc['ability'] = am.group(1)[:3].lower()
    for line in entry['_spells']:
        key, spells = parse_spell_list(line)
        if key.startswith('at will'):
            sc['will'] = spells
        elif re.match(r'\d+/day', key):
            n = re.match(r'(\d+)', key).group(1)
            sc.setdefault('daily', {})[n + ('e' if 'each' in key else '')] = spells
        elif re.match(r'\d+/rest', key):
            n = re.match(r'(\d+)', key).group(1)
            sc.setdefault('rest', {})[n + ('e' if 'each' in key else '')] = spells
        elif key.startswith('cantrip'):
            sc.setdefault('spells', {})['0'] = {'spells': spells}
        else:
            lv = re.match(r'(\d+)', key).group(1)
            sl = re.search(r'(\d+)\s*slot', line)
            d = {'spells': spells}
            if sl:
                d['slots'] = int(sl.group(1))
            sc.setdefault('spells', {})[lv] = d
    if displayAs != 'trait':
        sc['displayAs'] = displayAs
    if entry.get('_after'):
        sc['footerEntries'] = [T.convert(x) for x in entry['_after']]
    return sc


def to_list(items):
    out = []
    for it in items:
        h = is_entry_start(it)
        if h:
            out.append({'type': 'item', 'name': h[0].rstrip('.'), 'entry': T.convert(h[1])})
        else:
            out.append(T.convert(re.sub(r'^[-*]\s+', '', it)))
    return {'type': 'list', 'style': 'list-hang-notitle', 'items': out}


def parse_body(lines, name):
    # two entries run together on one line ("... damage. **Loathsome Presence.** Wisdom Saving Throw ..."): one each
    lines = [part for l in lines for part in re.split(r'(?<=[.!?)])\s+(?=\*\*(?:[A-Z][\w’\'-]*)(?: [\w’\'/;()–-]+){0,8}\.\*\*\s)', l)]
    secs = {}
    cur = 'trait'
    entry = None
    leg_intro = []
    images = []
    for raw in lines:
        s = re.sub(r'<span id="[^"]*"></span>', '', raw).strip()   # page markers
        if not s:
            continue
        if s.startswith('!['):
            images.append(re.search(r'\(([^)]+)\)', s).group(1))
            continue
        sec = section_of(s)
        if sec and sec.startswith('custom:'):
            cur = CUSTOM_SECTIONS[sec[7:]]
            entry = {'name': strip_md(s).title(), 'entries': [], '_custom': True}
            secs.setdefault(cur, []).append(entry)
            continue
        if sec:
            cur = sec
            entry = None
            continue
        if entry is not None and entry.get('_custom') and is_entry_start(s) and not entry.get('_closed'):
            h = is_entry_start(s)
            sub = {'name': h[0], 'entries': [h[1]] if h[1] else []}
            entry.setdefault('_subs', []).append(sub)
            entry['_cur'] = sub
            continue
        if entry is not None and entry.get('_custom') and entry.get('_cur') is not None and not SPELL_LINE.match(s) and not s.startswith('- '):
            entry['_cur']['entries'].append(s)
            continue
        if entry is not None and entry.get('_custom') and entry.get('_cur') is not None and SPELL_LINE.match(s):
            entry['_cur'].setdefault('_spells', []).append(s)
            continue
        if entry is not None and 'spellcasting' in entry['name'].lower() and re.search(r'\*\*\s*(?:At Will|\d+/Day)|At Will:|\d+/Day Each:', s):
            # 2024 spell lists: "**At Will:** Mage Hand, Minor Illusion **1/Day Each:** Major Image", sometimes in the
            # same paragraph as the spellcasting sentence
            s = re.sub(r'(?i)\*\*\s*((?:at will|\d+/day(?: each)?|\d+/rest(?: each)?|cantrips?)\b[^*:]*?)\s*:?\s*\*\*\s*:?', r'\1:', s)
            m = re.search(r'(?i)(?:^|\s)(?=(?:at will|\d+/day(?: each)?)\s*:)', s)
            if m and m.start() > 0 and not entry.get('_spells'):
                entry['entries'].append(s[:m.start()].strip())
                s = s[m.start():].strip()
            entry.setdefault('_spells', []).extend(p.strip() for p in re.split(r'(?i)\s+(?=\d+/day(?: each)?\s*:|at will\s*:)', s) if p.strip())
            continue
        if cur == 'legendary' and entry is None and not is_entry_start(s):
            leg_intro.append(s)
            continue
        h = is_entry_start(s)
        is_bullet = re.match(r'^[-*]\s', s)
        if h and not (is_bullet and cur != 'legendary' and entry is not None):
            entry = {'name': h[0], 'entries': [h[1]] if h[1] else []}
            secs.setdefault(cur, []).append(entry)
            continue
        if entry is None:
            entry = {'name': '', 'entries': []}
            secs.setdefault(cur, []).append(entry)
            WARN.append(f'{name}: orphan text in {cur}: {s[:60]!r}')
        if SPELL_LINE.match(s):
            parts = re.split(r'\s+(?=\d+/day(?: each)?:|At will:)', s)
            for p in parts:
                fm = re.search(r'\\\*\s*\\?\*?\s*([A-Z].*)$', p)
                if fm:
                    entry.setdefault('_after', []).append('*' + fm.group(1).strip())
                    p = p[:fm.start()]
                entry.setdefault('_spells', []).append(p)
            continue
        if re.match(r'^[-*]\s', s) and entry.get('_spells'):   # a list after the spell lists: shown below them
            entry.setdefault('_after', []).append(s)
            continue
        if re.match(r'^[-*]\s', s):
            if entry.get('_inlist') is None:
                entry['_inlist'] = len(entry['entries'])
                entry['entries'].append({'_list': []})
            entry['entries'][entry['_inlist']]['_list'].append(s)
            continue
        if entry.get('_spells'):
            entry.setdefault('_after', []).append(s)
            continue
        # a sentence split by a column/page break: '... plus 7' + '(2d6) necrotic damage.'
        last = entry['entries'][-1] if entry['entries'] and isinstance(entry['entries'][-1], str) else None
        if last is not None and not re.search(r'[.!?:]\**$', last.strip()) and (s[:1].islower() or s[:1] == '('):
            entry['entries'][-1] = last.rstrip() + ' ' + s
            continue
        entry['entries'].append(s)
    mon = {}
    for sec, ents in secs.items():
        out = []
        for e in ents:
            if 'spellcasting' in e['name'].lower() and e.get('_spells'):
                mon.setdefault('spellcasting', []).append(build_spellcasting(e, sec if sec != 'trait' else 'trait'))
                continue
            if e.get('_custom'):
                items = []
                for sub in e.get('_subs', []):
                    txt = [to_list(x['_list']) if isinstance(x, dict) else T.convert(x) for x in sub['entries']] + [T.convert(x) for x in sub.get('_spells', [])]
                    items.append({'type': 'item', 'name': T.convert(sub['name'], mechanics=False) + '.', 'entries': txt})
                out.append({'name': e['name'], 'entries': [to_list(x['_list']) if isinstance(x, dict) else T.convert(x) for x in e['entries']]
                            + [{'type': 'list', 'style': 'list-hang-notitle', 'items': items}]})
                continue
            ee = []
            for x in e['entries']:
                if isinstance(x, dict):
                    ee.append(to_list(x['_list']))
                else:
                    ee.append(T.convert(x))
            for x in e.get('_spells', []) + e.get('_after', []):
                ee.append(T.convert(x))
            out.append({'name': T.recharge(T.convert(e['name'], mechanics=False)), 'entries': ee} if e['name'] else {'entries': ee})
        if out:
            mon[sec] = out
    if leg_intro:
        txt = ' '.join(leg_intro)
        m = STD_LEG.search(txt)
        std = m and re.search(r'only at the end of another creature', txt) and len(txt) < 330
        if m and int(m.group(1)) != 3:
            mon['legendaryActions'] = int(m.group(1))
        if not std:
            mon['legendaryHeader'] = [T.convert(txt)]
    return mon, images
