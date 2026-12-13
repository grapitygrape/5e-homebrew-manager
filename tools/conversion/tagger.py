"""Inline-text conversion: markdown emphasis + the site {@tag} generation."""
import json, os, re

REF = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refnames.json')))
SPELLS = {n.lower(): (n, s) for n, s in REF['spells'] if s == 'PHB'}
for n, s in REF['spells']:
    SPELLS.setdefault(n.lower(), (n, s))
CREATURES = {n.lower(): (n, s) for n, s in REF['creatures']}
ITEMS = {}
for n, s in REF['items']:
    ITEMS.setdefault(n.lower(), (n, s))
CONDITIONS = [c.lower() for c in REF['conditions']] + ['exhaustion']
EDITION = ['classic']
COND_SRC = ['']   # '|XPHB' for a 2024 book


def set_edition(edition):
    """'one' (2024 rules): link spells, creatures, items and conditions to the 2024 books (XPHB, XMM, XDMG) first,
    the 2014 ones only when the 2024 books don't have the name. 'classic': the 2014 books."""
    EDITION[0] = edition
    if edition != 'one':
        COND_SRC[0] = ''
        return
    COND_SRC[0] = '|XPHB'
    for key, table in (('spells2024', SPELLS), ('creatures2024', CREATURES), ('items2024', ITEMS)):
        for n, s in REF.get(key, []):
            table[n.lower()] = (n, s)

DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic',
                'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder']

# superscript book codes a book prints after a name ("**name**XX") -> source json; the book's own code maps to
# LOCAL_SOURCE. Filled by the caller from the config (tagger.superscripts); empty means none are read.
XREF = {}
LOCAL_NAMES = {}     # filled by caller: lowercase name/plural -> canonical monster name
LOCAL_SOURCE = None
FOREIGN = {}        # source json -> {lowercase name: canonical name} for converted sibling books
UNRESOLVED = []      # log of refs we could not resolve


def _dice(s):
    return re.sub(r'\s+', ' ', s.replace('−', '-').replace('–', '-')).strip()


IRREGULAR = {}   # irregular plurals of the book's creature names (config: tagger.irregularPlurals)
NOT_CREATURES = set()   # names that look like refs but have no statblock (e.g. brawl-rules stats)


def local_creature(name):
    import difflib
    k = re.sub(r'[^a-z\' -]', '', name.lower()).strip(' -')
    k = IRREGULAR.get(k, k)
    if k in NOT_CREATURES:
        return None
    for cand in (k, k.rstrip('s'), k[:-2] if k.endswith('es') else k, k[:-3] + 'y' if k.endswith('ies') else k):
        if cand in LOCAL_NAMES:
            return LOCAL_NAMES[cand]
    close = difflib.get_close_matches(k, list(LOCAL_NAMES), n=1, cutoff=0.86)
    if close:
        UNRESOLVED.append(f'fuzzy:{name}->{LOCAL_NAMES[close[0]]}')
        return LOCAL_NAMES[close[0]]
    return None


def spell_key(name):
    """`name` as a SPELLS key: itself, or the spell the site names after its inventor ("<name>'s acid arrow")
    when `name` is the name without it, as the SRD prints it."""
    if name in SPELLS:
        return name
    # the SRD also adds "arcane" to a few ("arcane hand" for "<name>'s hand")
    hits = [k for k in SPELLS if re.match(r"^[a-z]+'s ", k) and k.split(' ', 1)[1] in (name, re.sub(r'^arcane ', '', name))]
    return hits[0] if len(hits) == 1 else name


def tag_emphasis(t):
    # ***x*** -> bold-italic; treat as bold
    t = re.sub(r'\*\*\*([^*]+)\*\*\*', r'**\1**', t)
    # punctuation inside the emphasis ("*dispel magic.*", "*fireball,*") belongs to the sentence, not the name
    t = re.sub(r'(?<!\*)\*([^*\n]+?)([.,;:!?])\*(?!\*)', r'*\1*\2', t)

    # bold + superscript source code, e.g. **name**XX
    def sup(m):
        name, abbr = m.group(1).strip(), m.group(2)
        src = XREF.get(abbr)
        if src == LOCAL_SOURCE:
            canon = local_creature(name)
            if canon:
                return '{@creature %s|%s%s}' % (canon, LOCAL_SOURCE, '' if canon.lower() == name.lower() else '|' + name)
        if src and src != LOCAL_SOURCE:
            names = FOREIGN.get(src)
            if names is None:
                return '{@creature %s|%s}' % (name, src)
            k = name.lower().strip()
            for cand in (k, k.rstrip('s'), k[:-2] if k.endswith('es') else k, IRREGULAR.get(k, k)):
                if cand in names:
                    c = names[cand]
                    return '{@creature %s|%s%s}' % (c, src, '' if c.lower() == k else '|' + name)
            UNRESOLVED.append(f'{name}[{abbr}->{src}]')
            return '{@b %s}' % name
        UNRESOLVED.append(f'{name}[{abbr}]')
        return '{@b %s}' % name
    codes = '|'.join(re.escape(c) for c in XREF)
    if codes:
        t = re.sub(r'\*\*([^*]+?)\*\*\s?(%s)\b' % codes, sup, t)
        # italic item/spell/book refs with a book code -> italics (no cross-book target)
        t = re.sub(r'(?<![*\w])\*([^*\n]+?)\*\s?(%s)\b' % codes, lambda m: (UNRESOLVED.append(f'{m.group(1)}[{m.group(2)}]') or '{@i %s}' % m.group(1)), t)
        # bare "name XX" with the book's own code (bold lost in export): the last word is the creature
        def bare(m):
            words = m.group(1).split()
            canon = local_creature(words[-1]) if len(words) <= 4 else None
            return m.group(1)[:m.group(1).rfind(words[-1])] + '{@creature %s|%s|%s}' % (canon, LOCAL_SOURCE, words[-1]) if canon else m.group(0)
        for code in [c for c, src in XREF.items() if src == LOCAL_SOURCE]:
            t = re.sub(r"\b([A-Za-z][\w' -]{2,30}?) %s\b" % re.escape(code), bare, t)

    def bold(m):
        x = m.group(1)
        xs = x.strip().rstrip('.,')
        if re.match(r'^[-–—]', xs):   # a quote's attribution ("— River"), not a creature reference
            return '{@b %s}' % x
        if xs.lower() in CREATURES:
            n, s = CREATURES[xs.lower()]
            return '{@creature %s}' % xs if s == 'MM' else '{@creature %s|%s}' % (xs, s)
        if xs.lower().rstrip('s') in CREATURES:
            n, s = CREATURES[xs.lower().rstrip('s')]
            return '{@creature %s||%s}' % (n.lower(), xs)
        canon = local_creature(xs)
        if canon:
            return '{@creature %s|%s%s}' % (canon, LOCAL_SOURCE, '' if canon.lower() == xs.lower() else '|' + xs)
        return '{@b %s}' % x
    t = re.sub(r'\*\*([^*]+?)\*\*', bold, t)

    def one_spell(xs):
        k = spell_key(xs.lower())
        if k in SPELLS:
            n, s = SPELLS[k]
            return '{@spell %s}' % k if s == 'PHB' else '{@spell %s|%s}' % (k, s.lower() if s.isupper() else s)
        return None

    def ital(m):
        x = m.group(1)
        xs = x.strip().rstrip('.,')
        if ',' in xs:
            parts = [p.strip() for p in xs.split(',') if p.strip()]
            tags = [one_spell(p) for p in parts]
            if all(tags):
                return ', '.join(tags)
        if xs.lower() in SPELLS:
            n, s = SPELLS[xs.lower()]
            return one_spell(xs)
        if xs.lower() in ITEMS:
            n, s = ITEMS[xs.lower()]
            return '{@item %s|%s}' % (xs.lower(), s.lower())
        return '{@i %s}' % x
    t = re.sub(r'(?<![*\w])\*([^*\n]+?)\*(?![*\w])', ital, t)
    t = re.sub(r'(?<![*\\])\*([A-Za-z][^*\n]{0,60}?)\*(?=\w)', r'{@i \1}', t)   # italics glued to a suffix
    t = t.replace('\\*', '*')
    t = t.replace('**', '').replace('{@b }', '')
    return t


LABEL_EMPH = re.compile(r'(?<!\*)\*{1,2}((?:Trigger|Response|Failure|Success|Failure or Success|Hit|Miss|Hit or Miss)\s*[:—–]'
                        r'(?:\s*(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw:)?|'
                        r'(?:Melee|Ranged|Melee or Ranged) Attack Roll:|(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw:)\*{1,2}(?!\*)')


def plain_2024_labels(t):
    """*Trigger:* / *Response—Dexterity Saving Throw:* / **Melee Attack Roll:**: the 2024 labels without their emphasis,
    so tag_2024 sees the words (run before the emphasis is tagged)."""
    return LABEL_EMPH.sub(r'\1', t) if '*' in t else t


def tag_2024(t):
    """2024 stat block wording: "Melee Attack Roll: +17", "Intelligence Saving Throw: DC 25", "Failure:" / "Success:",
    "Trigger:" / "Response:"."""
    kinds = {'melee': 'm', 'ranged': 'r', 'melee or ranged': 'm,r'}
    t = re.sub(r'(?:\{@i\s*)?\b(Melee or Ranged|Melee|Ranged) Attack Roll:?\}?:?\s*\+?\s*(\d+)',
               lambda m: '{@atkr %s} {@hit %s}' % (kinds[m.group(1).lower()], m.group(2)), t)
    t = re.sub(r'(?:\{@i\s*)?\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?: or (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma))? Saving Throw:?\}?:?\s*\{?@?(?:dc )?DC?\s*(\d+)\}?',
               lambda m: '{@actSave %s} {@dc %s}' % (m.group(1)[:3].lower() + (',' + m.group(2)[:3].lower() if m.group(2) else ''), m.group(3)), t)
    if '{@actSave' in t:
        t = re.sub(r'(?:\{@i\s*)?\bFailure or Success:\}?\s*', '{@actSaveSuccessOrFail} ', t)
        t = re.sub(r'(?:\{@i\s*)?(?<![\w{])(?:First )?Failure:\}?\s*', '{@actSaveFail} ', t)
        t = re.sub(r'(?:\{@i\s*)?(?<![\w{])Success:\}?\s*', '{@actSaveSuccess} ', t)
    t = re.sub(r'^(?:\{@i\s*)?Trigger:\}?\s*', '{@actTrigger} ', t)
    if t.startswith('{@actTrigger}'):
        t = re.sub(r'(?:\{@i\s*)?\bResponse\s*[:—–]\}?\s*', '{@actResponse} ', t)
    if '{@atkr' in t:
        t = re.sub(r'(?:\{@i\s*)?\bHit or Miss:\}?\s*', '{@hom}', t)
        t = re.sub(r'(?:\{@i\s*)?\bMiss:\}?\s*', '{@m}', t)
    return t


def tag_mechanics(t, conditions=True):
    t = t.replace('−', '-').replace('–', '-') if re.search(r'\d\s*[−–]\s*\d', t) else t
    t = tag_2024(t)
    # attack type lead-ins (emphasis already stripped or {@i ...})
    def atk(kind):
        return {'Melee Weapon Attack': 'mw', 'Ranged Weapon Attack': 'rw',
                'Melee or Ranged Weapon Attack': 'mw,rw', 'Melee Spell Attack': 'ms',
                'Ranged Spell Attack': 'rs', 'Melee or Ranged Spell Attack': 'ms,rs'}[kind]
    t = re.sub(r'(?:\{@i\s*)?(Melee or Ranged Weapon Attack|Melee Weapon Attack|Ranged Weapon Attack|Melee or Ranged Spell Attack|Melee Spell Attack|Ranged Spell Attack):?\}?:?\s*\+?\s*(\d+)\s*to hit',
               lambda m: '{@atk %s} {@hit %s} to hit' % (atk(m.group(1)), m.group(2)), t)
    if '{@atk' in t:
        t = re.sub(r'\{@i\s*Hit:?\s*\}:?\s*|\bHit:\s*', '{@h}', t)
    # damage: "11 (2d6 + 4)"
    t = re.sub(r'(\d+)\s*\((\d+d\d+(?:\s*[+-]\s*\d+)?)\)', lambda m: '%s ({@damage %s})' % (m.group(1), _dice(m.group(2))), t)
    # bare dice followed by "<type> damage" (or "damage") are damage rolls: "takes 10d6 lightning damage", "by 2d6 for each slot"
    DT = r'(?:acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)'
    t = re.sub(r'(?<![{@\w])(\d+d\d+(?:\s*[+-]\s*\d+)?)(?![^{]*\})(?=\s+(?:' + DT + r'\s+)?damage\b|\s+(?:extra\s+)?' + DT + r'\b)',
               lambda m: '{@damage %s}' % _dice(m.group(1)), t, flags=re.I)
    t = re.sub(r'(?<=damage increases by )(\d+d\d+)(?![^{]*\})', lambda m: '{@damage %s}' % m.group(1), t)
    # bare dice not already tagged
    t = re.sub(r'(?<![{@\w])(\d+d\d+(?:\s*[+-]\s*\d+)?)(?![^{]*\})', lambda m: '{@dice %s}' % _dice(m.group(1)), t)
    t = re.sub(r'\bDC\s*(\d+)', r'{@dc \1}', t)
    t = counted_creatures(t)
    if conditions:
        for c in CONDITIONS:
            t = re.sub(r'(?<![{@\w|])\b(%s)\b(?![^{]*\})' % c, lambda m: '{@condition %s%s}' % (m.group(1).lower(), COND_SRC[0]), t, flags=re.I)
    return t


def creature_ref(words):
    """'worgs' -> '{@creature worg||worgs}', 'bandit captains' -> ..., the book's own creatures first."""
    xs = words.strip()
    k = xs.lower()
    forms = [k, k[:-1] if k.endswith('s') else None, k[:-2] if k.endswith('es') else None,
             k[:-3] + 'y' if k.endswith('ies') else None, k[:-3] + 'f' if k.endswith('ves') else None, re.sub(r'men$', 'man', k)]
    canon = next((LOCAL_NAMES[f] for f in forms if f and f in LOCAL_NAMES), None)   # exact only: no fuzzy match on a span
    if canon:
        return '{@creature %s|%s%s}' % (canon, LOCAL_SOURCE, '' if canon.lower() == k else '|' + xs)
    for cand in (k, k[:-1] if k.endswith('s') else None, k[:-2] if k.endswith('es') else None,
                 k[:-3] + 'y' if k.endswith('ies') else None, k[:-3] + 'f' if k.endswith('ves') else None,
                 re.sub(r'men$', 'man', k)):
        if cand and cand in CREATURES:
            n, src = CREATURES[cand]
            s = '' if src == 'MM' else src
            return '{@creature %s%s%s}' % (n.lower(), '|' + s if s or cand != k else '', '|' + xs if cand != k else '')
    return None


def counted_creatures(t):
    """Encounter counts: "7 (2d6) worgs", "1d4 ogres", "a glabrezu with 3 (1d6) vrocks". The dice are a count,
    not damage ({@dice}), and the creature after them is linked. Only names that resolve to a creature are touched."""
    def rep(m):
        lead, dice, words = m.group(1) or '', m.group(2), m.group(3).split()
        for n in range(min(4, len(words)), 0, -1):
            ref = creature_ref(' '.join(words[:n]))
            if ref:
                rest = m.group(3)[len(' '.join(words[:n])):]
                return f'{lead}{{@dice {dice}}}{")" if lead else ""} {ref}{rest}'
        return m.group(0)
    t = re.sub(r"(\d+ \()?\{@(?:damage|dice) ([^}|]+)\}\)? ((?:[a-z][a-z'-]+ ?){1,4})(?=[\s,.;:)]|$)", rep, t)
    # the count of a creature already linked (bold in the book): "2 ({@damage 1d4}) {@creature Tower Dragon|...}"
    return re.sub(r'(\d+ \()?\{@damage ([^}|]+)\}(\)? \{@creature )', r'\1{@dice \2}\3', t)


def recharge(name):
    m = re.search(r'\s*\(Recharge\s*(\d)\s*[-–]?\s*(\d)?\)', name, re.I)
    if m:
        lo = m.group(1)
        return name[:m.start()] + (' {@recharge %s}' % lo if lo != '6' else ' {@recharge}')
    return name


def convert(t, mechanics=True):
    if mechanics and EDITION[0] == 'one':
        t = plain_2024_labels(t)
    t = tag_emphasis(t)
    if mechanics:
        t = tag_mechanics(t)
    t = re.sub(r'\s+', ' ', t).strip()
    return t


def retag(obj):
    """After every entity is parsed: {@i name} -> {@spell name|src} for spells defined later in the same book
    (statblocks are parsed before the spell chapter), italic runs of spells -> one tag each, and italic magic-item
    names -> {@item name|src} (the book's own items when the caller added them to ITEMS; "potions of healing"
    links potion of healing). Returns the number of tags changed."""
    n = [0]
    def fix(s):
        def spell(k):
            nm, src = SPELLS[k]
            return '{@spell %s}' % k if src == 'PHB' else '{@spell %s|%s}' % (k, src)
        def item(k):
            for cand in (k, re.sub(r'^(\w+?)s\b', r'\1', k), re.sub(r'^(\w+?)es\b', r'\1', k)):
                if cand in ITEMS:
                    return cand
            return None
        def rep(m):
            raw = m.group(1).strip()
            k = raw.lower().rstrip('*\\ ')
            if k in SPELLS:
                n[0] += 1
                return spell(k)
            # a run of spells in one italic span: "rope trick, tiny hut", "sending and telepathic bond"
            parts = [x.strip() for x in re.split(r',\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+', k) if x.strip()]
            if len(parts) > 1 and all(x in SPELLS for x in parts):
                n[0] += 1
                seps = re.findall(r',\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+', raw)
                return ''.join(spell(x) + (seps[i] if i < len(seps) else '') for i, x in enumerate(parts))
            it = item(k)
            if it:
                nm, src = ITEMS[it]
                n[0] += 1
                return '{@item %s|%s%s}' % (it, src.lower() if src not in (LOCAL_SOURCE,) else src, '' if it == k else '|' + raw)
            return m.group(0)
        return re.sub(r'\{@i ([^}|]+)\}', rep, s)
    def walk(x):
        if isinstance(x, dict):
            for k, v in x.items():
                x[k] = fix(v) if isinstance(v, str) else walk(v)
            return x
        if isinstance(x, list):
            return [fix(v) if isinstance(v, str) else walk(v) for v in x]
        return x
    walk(obj)
    return n[0]
