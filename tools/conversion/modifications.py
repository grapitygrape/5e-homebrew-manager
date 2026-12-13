"""Draft `_copy` creatures from "uses the game statistics of a <creature>" boxes.

Adventures describe many NPCs and variants as a change list on an SRD creature:

    Captain Vale uses the game statistics of a human mage. He has darkvision 60 ft,
    72 hit points, and resistance to necrotic and poison damage. ...
    These mutated purple worms replace their *Multiattack* and *Tail Stinger* traits
    with the following abilities: *Breach.* ...

draft_copy() turns one such box into a site `_copy` with `_mod` operations and
returns every sentence it could not turn into data, so the leftovers can be
hand-authored (or deliberately left as prose) instead of silently lost.

base_index: {lowercase name: monster} of the creatures that can be copied
(load_base_index() reads them from the site's data/bestiary files).
"""
import json, os, re
import statblock as S
import tagger as T

ABIL = {'strength': 'str', 'dexterity': 'dex', 'constitution': 'con', 'intelligence': 'int', 'wisdom': 'wis', 'charisma': 'cha'}
SKILLS = ['acrobatics', 'animal handling', 'arcana', 'athletics', 'deception', 'history', 'insight', 'intimidation', 'investigation',
          'medicine', 'nature', 'perception', 'performance', 'persuasion', 'religion', 'sleight of hand', 'stealth', 'survival']
DIE_AVG = {4: 2.5, 6: 3.5, 8: 4.5, 10: 5.5, 12: 6.5, 20: 10.5}


def load_base_index(paths):
    idx = {}
    for p in paths:
        for m in json.load(open(p, encoding='utf-8')).get('monster', []):
            if '_copy' in m:
                continue
            idx.setdefault(m['name'].lower(), m)
    return idx


def find_base(text, idx):
    """The creature named after 'statistics of/for a', else the first creature name
    (or its plural) in the text. Longest name wins: 'young bronze dragon' over 'dragon'."""
    low = text.lower()
    names = sorted(idx, key=len, reverse=True)
    m = re.search(r'statistics (?:of|for) (?:a |an |the )?(?:medium-sized |human |elf |elvish )?', low)
    if m:
        rest = low[m.end():]
        for n in names:
            if rest.startswith(n):
                return idx[n]
    best = None
    for n in names:
        for form in (n, n + 's', n[:-1] + 'ves' if n.endswith('f') else n + 'es'):
            p = re.search(r'\b' + re.escape(form) + r'\b', low)
            if p and (best is None or p.start() < best[0]):
                best = (p.start(), n)
    return idx[best[1]] if best else None


ENTRY = re.compile(r'^(?:[-*]\s+)?(?:\*\*\*|\*\*|\*)\s*([A-Z][^*]{1,70}?)\s*(?:\*\*\*|\*\*|\*)?\s*\.?\s*(?:\*\*\*|\*\*|\*)\.?\s*(.*)$')
FIELD = re.compile(r'^(?:-\s+)?(Senses|Damage Resistances|Damage Immunities|Damage Vulnerabilities|Condition Immunities|Languages|Skills|Saving Throws|Speed)\s+(.*)$')


def _split_blocks(lines):
    """-> list of ('entry', name, [text]) / ('field', label, value) / ('para', text) / ('spells', line)"""
    out = []
    for raw in lines:
        l = raw.strip()
        if not l or l.startswith(('"', '“', '>', '!')) or re.match(r'^#+\s', l) or re.match(r'^[—–] ?[A-Z]', l):
            continue
        fm = FIELD.match(S.strip_md(l)) if not l.startswith(('*', '- *')) else None
        if fm:
            out.append(('field', fm.group(1), fm.group(2).strip()))
            continue
        if S.SPELL_LINE.match(l):
            out.append(('spells', l))
            continue
        em = ENTRY.match(l) or re.match(r'^-\s+((?:Innate )?Spellcasting)\.\s+(.*)$', l)
        if em and not re.match(r'(?i)^(personality trait|ideal|bond|flaw)$', em.group(1).strip()):
            out.append(('entry', em.group(1).strip().rstrip('.'), [em.group(2).strip()] if em.group(2).strip() else []))
            continue
        if out and out[-1][0] == 'entry' and (l.startswith('- ') or l[:1].islower() or re.match(r'^On a (failed|successful)', l) or
                                              re.search(r'saving throw|hit points|\bdamage\b|\battack\b|\btarget\b|\bmovement\b|\baction\b|\bDC \d', l)):
            out[-1][2].append(re.sub(r'^-\s+', '', l))
            continue
        out.append(('para', re.sub(r'^-\s+', '', l)))
    return out


def _which_prop(base, name):
    for k in ('trait', 'action', 'bonus', 'reaction', 'legendary'):
        if any((e.get('name') or '').lower().startswith(name.lower()) for e in base.get(k) or []):
            return k
    return None


def _hp(base, avg):
    f = (base.get('hp') or {}).get('formula', '')
    m = re.match(r'(\d+)d(\d+)', f)
    if not m:
        return {'special': str(avg)}
    die = int(m.group(2))
    con = (base.get('con', 10) - 10) // 2
    per = DIE_AVG[die] + con
    n = round(avg / per)
    if n > 0 and int(n * DIE_AVG[die]) + n * con == avg:
        return {'average': avg, 'formula': f'{n}d{die}' + (f' + {n * con}' if con > 0 else f' - {-n * con}' if con < 0 else '')}
    return {'special': f'{avg}'}


def draft_copy(name, lines, idx, source, page=None, base=None):
    """lines: the markdown lines of the box. Returns (monster, leftovers)."""
    text = ' '.join(S.strip_md(l) for l in lines)
    base = base or find_base(text, idx)
    if not base:
        return None, ['no base creature found']
    mon = {'name': name, 'source': source}
    if page:
        mon['page'] = page
    mod = {}
    left = []
    bname = base['name']
    joined = ' '.join(lines)
    named = any(re.search(r'(?<![Tt]he )(?<![Aa] )\b' + re.escape(w) + r'\b', joined) for w in name.split() if len(w) > 3 and w[0].isupper()) and \
        not re.search(r'(?i)\b(an?|the|these|each) ' + re.escape(name.lower()), joined) and not re.search(r'(?i)\b(an?|the) ' + re.escape(name.split()[-1].lower()) + r's?\b', joined)
    if named:
        mon['isNpc'] = True
        mon['isNamedCreature'] = True
    if name.lower() != bname.lower():
        mod['*'] = {'mode': 'replaceTxt', 'replace': f'the {bname.lower()}', 'with': name if named else f'the {name.lower()}', 'flags': 'i'}
    blocks = _split_blocks(lines)
    # sentence rules ------------------------------------------------------
    replace_targets, place_in = [], None
    spells_lines = []
    for kind, *rest in blocks:
        if kind == 'spells':
            spells_lines.append(rest[0])
            continue
        if kind != 'para':
            continue
        p = rest[0]
        for sent in re.split(r'(?<=[.!?*])\s+(?=\*?[A-Z])', p):
            s = S.strip_md(sent).strip()
            done = False
            if re.search(r'statistics (?:of|for)|^Use the', s, re.I):
                done = True
            m = re.search(r'creature type (?:is|changed to|becomes) (\w+)', s, re.I)
            if m:
                mon['type'] = m.group(1).lower(); done = True
            m = re.search(r'challenge rating (?:to|of|is) (\d+(?:/\d)?)', s, re.I)
            if m:
                mon['cr'] = m.group(1); done = True
            m = re.search(r'(\d+) hit points', s)
            if m:
                mon['hp'] = _hp(base, int(m.group(1))); done = True
            for m in re.finditer(r'\b(darkvision|blindsight|tremorsense|truesight) (\d+) (?:ft|feet)', s, re.I):
                mod.setdefault('senses', {'mode': 'appendArr', 'items': []})['items'].append(f'{m.group(1).lower()} {m.group(2)} ft.'); done = True
            m = re.search(r'(resistance|immunity) to ([a-z ,]+?) damage', s, re.I)
            if m:
                key = 'resist' if m.group(1).lower() == 'resistance' else 'immune'
                mon[key] = (base.get(key) or []) + S.split_list(m.group(2).replace(' and ', ', ')); done = True
            for ab, v in re.findall(r'\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?: score of| score)? (\d+)\b', s):
                mon[ABIL[ab.lower()]] = int(v); done = True
            m = re.search(r'proficient in ([A-Za-z ,]+)', s)
            if m:
                sk = [x for x in S.split_list(m.group(1)) if x in SKILLS]
                if sk:
                    pb = 2 + (max(0, int(eval(str(mon.get('cr', base.get('cr', '1')) if not isinstance(base.get('cr'), dict) else base['cr']['cr'])) - 1) // 4) if '/' not in str(mon.get('cr', base.get('cr'))) else 2)
                    mon['skill'] = {**(base.get('skill') or {}), **{k: '+%d' % (pb + ((mon.get(_sk_ab(k), base.get(_sk_ab(k), 10)) - 10) // 2)) for k in sk}}
                    done = True
            m = re.search(r'speaks? ([A-Z][A-Za-z ,]+?)(?:\.|$)', s)
            if m and not done:
                mon['languages'] = [x.strip() for x in re.split(r',| and ', m.group(1)) if x.strip()]; done = True
            m = re.search(r'(?:a |an )?(swim|climb|fly|burrow)(?:ming|ing)?(?: and (swim|climb|fly|burrow)(?:ming|ing)?)? speed of (\d+) feet', s, re.I)
            if m:
                sp = dict(base.get('speed') or {})
                for k in filter(None, (m.group(1), m.group(2))):
                    sp[k.lower()] = int(m.group(3))
                mon['speed'] = sp; done = True
            if re.search(r'(?i)\breplac|in place of', s):
                targets = [x.strip(' .') for x in re.findall(r'\*([^*]+)\*', sent)]
                for t in targets:
                    replace_targets += [y.strip() for y in re.split(r',| and ', t) if y.strip()]
                if targets:
                    done = True
                if re.search(r'actions?', s) and not re.search(r'traits?', s):
                    place_in = 'action'
            m = re.search(r'gains the ((?:\*?[A-Z][\w\' ]+\*?(?:,| and)? ?)+) traits?', sent)
            m2 = re.search(r'the (\w[\w ]*?) attack as per the (\w+)', s)
            if m or m2:
                donor_txt = s.lower()
                donors = [v for k, v in idx.items() if re.search(r'\b' + re.escape(k) + r'\b', donor_txt) and v is not base]
                want = [('trait', x.strip(' *')) for x in re.split(r',| and ', m.group(1)) if x.strip(' *')] if m else []
                if m2:
                    want.append(('action', m2.group(1).strip().title()))
                for prop, nm_ in want:
                    got = next((e for d in donors for e in d.get(prop) or [] if (e.get('name') or '').lower() == nm_.lower()), None)
                    if got:
                        mod.setdefault(prop, []).append({'mode': 'appendArr', 'items': json.loads(json.dumps(got))})
                    else:
                        left.append(f'"{nm_}" ({prop}) not found on {[d["name"] for d in donors]}')
                done = True
            if re.search(r'following (additional )?(traits?|actions?|abilities|changes)|has the following|with the following', s, re.I):
                if re.search(r'actions?', s, re.I) and not re.search(r'traits?', s, re.I):
                    place_in = 'action'
                done = True
            if not done:
                left.append(s)
    # fields from list lines ("- Senses truesight 120 ft.") ----------------------
    for kind, *rest in blocks:
        if kind != 'field':
            continue
        lab, val = rest
        hdr = S.parse_header([name, f'**{lab}** {val}'], name)   # parse_header treats the first line as the name line
        for k, v in hdr.items():
            if k in ('senses', 'passive', 'resist', 'immune', 'vulnerable', 'conditionImmune', 'languages', 'skill', 'save', 'speed'):
                if k == 'senses':
                    mod.setdefault('senses', {'mode': 'appendArr', 'items': []})['items'] += v
                elif k == 'passive':
                    continue
                else:
                    mon[k] = v
    # entries -------------------------------------------------------------------
    new = [(r[0], r[1]) for k, *r in blocks if k == 'entry']
    spell_entry = next((e for e in new if 'spellcasting' in e[0].lower()), None)
    if spell_entry or spells_lines:
        head = ' '.join(spell_entry[1]) if spell_entry else ''
        ent = {'name': spell_entry[0] if spell_entry else 'Spellcasting', 'entries': [head], '_spells': spells_lines}
        if not spell_entry and base.get('spellcasting'):
            sc = json.loads(json.dumps(base['spellcasting'][0]))
            tmp = S.build_spellcasting({'name': sc['name'], 'entries': [''], '_spells': spells_lines}, 'trait')
            for k in ('spells', 'will', 'daily'):
                sc.pop(k, None)
                if k in tmp:
                    sc[k] = tmp[k]
            if '*' in mod:
                sc = json.loads(re.sub(r'(?i)\b' + re.escape(mod['*']['replace']) + r'\b', mod['*']['with'], json.dumps(sc)))
            mon['spellcasting'] = [sc]
        else:
            mon['spellcasting'] = [S.build_spellcasting(ent, 'trait')]
        new = [e for e in new if e is not spell_entry]
    for nm, body in new:
        is_attack = bool(re.search(r'(Melee|Ranged) (Weapon|Spell) Attack', ' '.join(body))) or bool(re.search(r'Attack:?$', nm))
        nm_clean = re.sub(r'\s*(Melee|Ranged) (Weapon|Spell) Attack:?$', '', nm).strip(' .')
        if re.search(r'(Melee|Ranged) (Weapon|Spell) Attack', nm):
            body = [re.search(r'((?:Melee|Ranged) (?:Weapon|Spell) Attack.*)$', nm).group(1) + ' ' + ' '.join(body)]
        def _atk(b):   # every spelling of the attack labels -> "*Melee Weapon Attack:* ... *Hit:* ..."
            b = re.sub(r'^[\s*.]*((?:Melee or Ranged|Melee|Ranged) (?:Weapon|Spell) Attack)[\s*]*:[\s*]*', r'*\1:* ', b)
            return re.sub(r'[\s*]*\bHit\b[\s*]*:[\s*]*', ' *Hit:* ', b).replace('  ', ' ')
        conv = [T.convert(_atk(b)) for b in body]
        nm_clean = T.recharge(nm_clean)
        entry = {'name': nm_clean, 'entries': conv}
        target = None
        rep = next((r for r in replace_targets if r.lower() == re.sub(r'\s*\{@recharge.*', '', nm_clean).lower()), None)
        if rep is None and len(replace_targets) == 1 and _which_prop(base, replace_targets[0]) == ('action' if is_attack else 'trait'):
            # "Replace the Petrifying Gaze trait with the following: *Radiant Gaze*": one target, differently named
            # replacement. With several new entries, the one sharing a word with the target ("Misty Camouflage" for
            # "Stone Camouflage"), else the first.
            tw = set(replace_targets[0].lower().split())
            pick = next((e for e in new if tw & set(e[0].lower().split())), new[0])
            if pick[0] == nm:
                rep = replace_targets[0]
        prop = _which_prop(base, rep) if rep else None
        if rep and prop:
            mod.setdefault(prop, []).append({'mode': 'replaceArr', 'replace': rep, 'items': entry})
            replace_targets.remove(rep)
            continue
        if re.match(r'(?i)^as a bonus action\b', S.strip_md(' '.join(body))):
            mod.setdefault('bonus', []).append({'mode': 'appendArr', 'items': entry})
            continue
        if re.match(r'(?i)^as a reaction\b|^(when|if) .{0,80}\bcan use (its|their) reaction', S.strip_md(' '.join(body))):
            mod.setdefault('reaction', []).append({'mode': 'appendArr', 'items': entry})
            continue
        target = place_in or ('action' if is_attack or '{@recharge' in nm_clean or re.search(r'^(The|A|An) [\w ]+ (targets|magically forces|spews|utilises|can use)', ' '.join(body)) else 'trait')
        mod.setdefault(target, []).append({'mode': 'appendArr', 'items': entry})
    # stat changes stated inside the new traits ("An armoured ghoul has AC 18", "It has a swimming speed of 30 feet"):
    # keep the trait text, and apply the number so the creature's sheet matches
    for nm, body in new:
        t = S.strip_md(' '.join(body))
        m = re.search(r'\bhas (?:an )?AC (\d+)', t)
        if m:
            mon['ac'] = [int(m.group(1))]
        for m in re.finditer(r'(swim|climb|fly|burrow)(?:ming|ing)? speed of (\d+) feet', t, re.I):
            sp = dict(mon.get('speed') or base.get('speed') or {})
            sp[m.group(1).lower()] = int(m.group(2))
            mon['speed'] = sp
        for m in re.finditer(r'\b(darkvision|blindsight|tremorsense|truesight)(?: with a radius of| to a range of| out to)? (\d+) (?:ft|feet)', t, re.I):
            mod.setdefault('senses', {'mode': 'appendArr', 'items': []})['items'].append(f'{m.group(1).lower()} {m.group(2)} ft.')
        m = re.search(r'immune to (?:the )?([a-z ,]+?) conditions?(?: and ([a-z ,]+?) damage)?', t)
        if m:
            mon['conditionImmune'] = (base.get('conditionImmune') or []) + S.split_list(m.group(1))
            if m.group(2):
                mon['immune'] = (base.get('immune') or []) + S.split_list(m.group(2))
    # replaced entries with no same-named replacement: remove them
    for r in replace_targets:
        prop = _which_prop(base, r)
        if prop:
            mod.setdefault(prop, []).append({'mode': 'removeArr', 'names': r})
        else:
            left.append(f'replace target "{r}" is not on the {bname}')
    for k, v in list(mod.items()):
        if isinstance(v, list) and len(v) == 1:
            mod[k] = v[0]
    mon['_copy'] = {'name': bname, 'source': base.get('source', 'MM'), **({'_mod': mod} if mod else {})}
    return mon, left


def _sk_ab(skill):
    return {'acrobatics': 'dex', 'animal handling': 'wis', 'arcana': 'int', 'athletics': 'str', 'deception': 'cha', 'history': 'int',
            'insight': 'wis', 'intimidation': 'cha', 'investigation': 'int', 'medicine': 'wis', 'nature': 'int', 'perception': 'wis',
            'performance': 'cha', 'persuasion': 'cha', 'religion': 'int', 'sleight of hand': 'dex', 'stealth': 'dex', 'survival': 'wis'}[skill]


TITLES = r'(?:Lieutenant|Captain|Commander|Lord|Lady|Sir|Dame|Brother|Sister|Father|Mother|Master|Mistress)\s+'


def find_named_npcs(L, idx, skip_names=(), source=None, page_of=None):
    """NPCs given as one sentence: "Mara Holt is a human **bandit**." -> a pure _copy of that creature,
    named after the NPC, with the race as a type tag. Returns [(line, monster)]. Names that already have a
    creature (a full stat block or a modification box) are skipped; a title is dropped when two words remain."""
    names = sorted(idx, key=len, reverse=True)
    pat = re.compile(r'^([A-Z][\w\'’ -]{2,40}?),? (?:is|was) an? ((?:[a-z-]+ ){0,2}?)(%s)\b(?! of)(?=[ .,])' % '|'.join(re.escape(n) for n in names), re.I)
    out, seen = [], {n.lower() for n in skip_names}
    for i, l in enumerate(L):
        s = S.strip_md(l).strip()
        m = pat.match(s)
        if not m or not m.group(1)[0].isupper():
            continue
        name = m.group(1).strip()
        short = re.sub('^' + TITLES, '', name)
        if short != name and len(short.split()) >= 2:
            name = short
        if name.lower() in seen or name.lower().startswith('the '):
            continue
        # a proper name: "Mara Holt", "Captain Vale"; not "A stone one is a type of gargoyle"
        words = name.split()
        if words[0] in ('A', 'An') or any(w[:1].islower() and w not in ('of', 'the', 'de', 'di', 'da', 'del', 'von', 'van', 'du', 'la', 'le') for w in words):
            continue
        seen.add(name.lower())
        base = idx[m.group(3).lower()]
        mon = {'name': name, 'source': source, 'isNpc': True, 'isNamedCreature': True}
        if page_of:
            mon['page'] = page_of(i)
        race = m.group(2).strip()
        btype = base.get('type')
        if race and (btype == 'humanoid' or (isinstance(btype, dict) and btype.get('type') == 'humanoid')):
            mon['type'] = {'type': 'humanoid', 'tags': [race.lower()]}
        mon['_copy'] = {'name': base['name'], 'source': base.get('source', 'MM'),
                        '_mod': {'*': {'mode': 'replaceTxt', 'replace': f"the {base['name'].lower()}", 'with': name, 'flags': 'i'}}}
        out.append((i, mon))
    return out


# ---------------- gear from prose ----------------
ITEM_ALIAS = {'robe of the archmage': 'robe of the archmagi', 
              'staff of woodlands': 'staff of the woodlands'}


MAGIC_SRC = ['dmg']   # where "+1 longsword"-style variants live: 'xdmg' for a 2024 book


def load_item_index(items_path, base_path, own_items=(), own_source=None, edition='classic'):
    """{lowercase name: uid} for gear: the book's own items first, then the core books' items and base items
    (2024 books, edition 'one': XDMG/XPHB first, the 2014 books as a fallback; 2014 books: the other way round)."""
    first, second = (('XDMG', 'XPHB'), ('DMG', 'PHB')) if edition == 'one' else (('DMG', 'PHB'), ('XDMG',))
    MAGIC_SRC[0] = 'xdmg' if edition == 'one' else 'dmg'
    idx = {}
    for it in own_items:
        idx[it['name'].lower()] = f"{it['name'].lower()}|{own_source}"
    for srcs, keys in ((first, (('item', items_path), ('baseitem', base_path))), (second, (('item', items_path),) if edition != 'one' else (('item', items_path), ('baseitem', base_path)))):
        for key, p in keys:
            for it in json.load(open(p, encoding='utf-8')).get(key, []):
                if it.get('source') in srcs:
                    idx.setdefault(it['name'].lower(), f"{it['name'].lower()}|{it['source'].lower()}")
    return idx


VARIANT_PREFIX = ('holy avenger', 'vorpal', 'flame tongue', 'frost brand', 'dragon slayer', 'giant slayer', 'sword of sharpness',
                  'dancing', 'defender', 'luck blade', 'sword of wounding', 'sword of life stealing', 'mace of disruption')


def gear_from_text(text, item_index, subject=None):
    """'wields a +3 Longsword, wears a +3 breastplate and the Captain's Badge' -> item uids.
    Each phrase after wields/wears/carries/holds is read; only items found in item_index, "+N <base item>" and
    known variant names ("holy avenger longsword") are returned; everything else is reported."""
    t = S.strip_md(text)
    out, missing = [], []
    def resolve(p):
        p = ITEM_ALIAS.get(p, p)
        uid = item_index.get(p)
        if not uid:
            pm = re.match(r'^\+(\d) (.+)$', p)
            if pm and pm.group(2) in item_index:
                uid = f"+{pm.group(1)} {pm.group(2)}|{MAGIC_SRC[0]}"
        if not uid and p.startswith(VARIANT_PREFIX) and p.split()[-1] in item_index:
            uid = f"{p}|{MAGIC_SRC[0]}"
        return uid
    verbs = r'\b(?:wields?|wears?|carries|carrying|wearing|wielding|holds?)\s+'
    for sent in re.split(r'(?<=[.;])\s+', t):
        # with a subject (the creature's name), only sentences about it: "The Chancellor ... wears the Chancellor's
        # Crest" in the attendants' box is about one of them, not the stat block
        if subject:
            lead = ' '.join(sent.split()[:4]).lower()
            words = [w for w in re.findall(r"[a-z']+", subject.lower()) if len(w) > 3]
            if not (any(w.rstrip("'s") in lead for w in words) or re.match(r"(?i)^(he|she|it|they|this|these)\b", sent.strip())):
                continue
        segs = re.split(verbs, sent)
        if len(segs) < 2:
            continue
        for seg in segs[1:]:
            seg = re.split(r'[.;]', seg)[0]
            for part in re.split(r',\s*(?:and\s+)?', seg):
                part = re.sub(r'^(?:and\s+)?(?:an?|the|his|her|its|their)\s+', '', part.strip(), flags=re.I).strip(' .').lower()
                if not part or re.match(r'^(?:\{@dice )?\d+d\d+', part):
                    continue
                if resolve(part):
                    pieces = [part]
                else:   # "amulet of proof against detection and location and a ring of protection": longest names first
                    toks = [re.sub(r'^(?:an?|the)\s+', '', x.strip()) for x in re.split(r'\s+and\s+', part)]
                    pieces, k = [], 0
                    while k < len(toks):
                        for j in range(len(toks), k, -1):
                            cand = ' and '.join(toks[k:j])
                            if resolve(cand) or j == k + 1:
                                pieces.append(cand); k = j
                                break
                for p in pieces:
                    uid = resolve(p)
                    if uid and uid not in out:
                        out.append(uid)
                    elif not uid and p:
                        missing.append(p)
    return out, missing


ARMOR_AC = {'LA': lambda b, dex: b + dex, 'MA': lambda b, dex: b + min(dex, 2), 'HA': lambda b, dex: b}


def armor_class_from_gear(gear, base_items, own_items, dex):
    """AC printed by the armour a creature is said to wear (when its stat block is a copy of an unarmoured creature)."""
    for uid in gear:
        name = uid.split('|')[0]
        it = next((x for x in own_items if x['name'].lower() == name), None)
        b = None
        if it and it.get('baseItem'):
            b = base_items.get(it['baseItem'].split('|')[0])
        elif name in base_items:
            b = base_items[name]
        if b and b.get('type') in ARMOR_AC and b.get('ac'):
            return [{'ac': ARMOR_AC[b['type']](b['ac'], (dex - 10) // 2), 'from': ['{@item %s}' % uid]}]
    return None
