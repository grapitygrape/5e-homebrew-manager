"""Typed entities from markdown: spells (and helpers shared by items).

These used to live in each book's build script. They are generic now:
- spell level line: *5th-level evocation*, *5th level blighted conjuration*, *evocation cantrip*,
  with an optional subschool word ("blighted") and "(ritual)"
- labels: **Casting Time:** / Range / Components / Duration (cleanup.normalise_labels makes the
  label spellings uniform), a Components value broken across lines is rejoined
- *At Higher Levels.*, **Available for:** class list, any other "Label:" paragraph becomes a
  named entry (e.g. "Researching the Spell:")
"""
import re
import statblock as S
import tagger as T
from mclib import is_heading, entries_from

SCHOOL = {'abjuration': 'A', 'conjuration': 'C', 'divination': 'D', 'enchantment': 'E', 'evocation': 'V', 'illusion': 'I',
          'necromancy': 'N', 'transmutation': 'T'}
LEVEL_RE = re.compile(r'^\*(\d)(?:st|nd|rd|th)[- ]level ((?:[a-z]+ )*?)(abjuration|conjuration|divination|enchantment|evocation|illusion|necromancy|transmutation)( \(ritual\))?\*\s*$'
                      r'|^\*(abjuration|conjuration|divination|enchantment|evocation|illusion|necromancy|transmutation) cantrip\*\s*$', re.I)
CLASSES = ['artificer', 'bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard']
WARN = []


def is_quote_or_attribution(lines, k):
    """Sidebar quotes that marker drops into the middle of an entity:
    a line wholly in quotation marks followed by an attribution line ("— Captain Vale"), or that attribution line."""
    s = lines[k].strip()
    if re.match(r'^(?:#+\s*)?[—–]\s*[A-Z][\w .\'-]{2,40}$', s):
        return True
    if re.match(r'^["“].*["”]\s*$', s):
        nxt = next((x.strip() for x in lines[k + 1:k + 4] if x.strip()), '')
        return bool(re.match(r'^(?:#+\s*)?[—–]\s*[A-Z]', nxt))
    return False


def _time(ct):
    cm = re.match(r'(\d+)\s+(bonus action|action|reaction|minute|hour)s?', ct)
    return [{'number': int(cm.group(1)), 'unit': {'bonus action': 'bonus'}.get(cm.group(2), cm.group(2))}] if cm else [{'number': 1, 'unit': 'action'}]


def _range(rg):
    r = rg.lower().strip(' .')
    if r == 'touch':
        return {'type': 'point', 'distance': {'type': 'touch'}}
    if r == 'self':
        return {'type': 'point', 'distance': {'type': 'self'}}
    m = re.match(r'self \((\d+)[- ](?:foot|feet)[- ](radius|cone|line|cube|sphere|emanation)', r)
    if m:
        shape = {'radius': 'radius', 'sphere': 'sphere', 'cone': 'cone', 'line': 'line', 'cube': 'cube', 'emanation': 'emanation'}[m.group(2)]
        return {'type': shape, 'distance': {'type': 'feet', 'amount': int(m.group(1))}}
    m = re.match(r'(\d+)\s*(feet|foot|miles?)', r)
    if m:
        return {'type': 'point', 'distance': {'type': 'miles' if m.group(2).startswith('mile') else 'feet', 'amount': int(m.group(1))}}
    if r in ('sight', 'unlimited', 'special'):
        return {'type': 'point', 'distance': {'type': r}} if r != 'special' else {'type': 'special'}
    WARN.append(f'range {rg!r}')
    return {'type': 'special'}


def _components(cs):
    comp = {}
    if re.search(r'\(.*\)', cs) and not re.search(r'\bM\b', cs):
        WARN.append(f'components {cs!r}: material text without "M" (source misprint), M added')
        cs = re.sub(r'\s*\(', ', M (', cs, count=1)
    mm = re.search(r'M \((.*)\)\s*$', cs)
    for c in re.findall(r'\b([VSM])\b', re.sub(r'\(.*\)', '', cs)):
        comp[c.lower()] = True
    if mm:
        mt = mm.group(1).strip()
        mobj = {'text': mt}
        # every priced component counts ("500 gp worth of fluids and a geode worth 5,000 gp"); "250 gold" is gp too
        costs = re.findall(r'([\d,]+)\s*(?:gp\b|gold\b(?: pieces?)?)', mt)
        if costs:
            mobj['cost'] = sum(int(c.replace(',', '')) for c in costs) * 100
        if 'consume' in mt.lower():
            mobj['consume'] = True
        comp['m'] = mobj if len(mobj) > 1 else mt
    return comp


def _duration(du):
    d = du.strip(' .')
    m = re.match(r'(Concentration, )?up to (\d+) (minute|hour|round|day)s?', d, re.I)
    if m:
        return [{'type': 'timed', 'duration': {'type': m.group(3).lower(), 'amount': int(m.group(2)), 'upTo': True} if not m.group(1) else
                 {'type': m.group(3).lower(), 'amount': int(m.group(2))}, **({'concentration': True} if m.group(1) else {})}]
    if d.lower().startswith('instant'):
        return [{'type': 'instant'}]
    if 'dispelled' in d.lower():
        return [{'type': 'permanent', 'ends': ['dispel'] + (['trigger'] if 'trigger' in d.lower() else [])}]
    m = re.match(r'(\d+) (minute|hour|round|day)s?', d, re.I)
    if m:
        return [{'type': 'timed', 'duration': {'type': m.group(2).lower(), 'amount': int(m.group(1))}}]
    WARN.append(f'duration {du!r}')
    return [{'type': 'special'}]


ABIL_FULL = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']
DTYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder']
CONDS = ['blinded', 'charmed', 'deafened', 'exhaustion', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified',
         'poisoned', 'prone', 'restrained', 'stunned', 'unconscious']


def _spell_tags(sp):
    """The site metadata importers build activities from: savingThrow, spellAttack, damageInflict, conditionInflict,
    abilityCheck, areaTags. Without savingThrow Neptunium makes a save spell a bare damage roll."""
    import json as _j
    t = _j.dumps(sp.get('entries', []) + sp.get('entriesHigherLevel', []), ensure_ascii=False)
    t = re.sub(r'\{@\w+ ([^|}]*)[^}]*\}', r'\1', t)
    sv = [a for a in ABIL_FULL if re.search(a + r' saving throw', t, re.I)]
    if sv:
        sp['savingThrow'] = sv
    sa = []
    if re.search(r'ranged spell attack', t, re.I): sa.append('R')
    if re.search(r'melee spell attack', t, re.I): sa.append('M')
    if sa:
        sp['spellAttack'] = sa
    t_dmg = re.sub(r'(?:immun\w*|resistan\w*|vulnerab\w*) to [^.]*?damage', ' ', t, flags=re.I)   # "immune to necrotic damage" deals none
    di = [d for d in DTYPES if re.search(r'\b' + d + r'\b damage|\bdamage type to [^.]*\b' + d + r'\b|\b\d+d\d+ ' + d + r'\b', t_dmg, re.I)]
    if di:
        sp['damageInflict'] = di
    ci = [c for c in CONDS if re.search(r'\b' + c + r'\b', t, re.I) and not re.search(r'immun\w* to (?:the )?' + c, t, re.I)]
    if ci:
        sp['conditionInflict'] = ci
    ac = [a for a in ABIL_FULL if re.search(a + r' \((?:[A-Z][a-z]+)\) check|' + a + r' check', t, re.I)]
    if ac:
        sp['abilityCheck'] = ac
    area = []
    for word, tag in (('sphere', 'S'), ('cone', 'N'), ('line', 'L'), ('cube', 'C'), ('cylinder', 'Y'), ('radius', 'R'), ('emanation', 'R')):
        if re.search(r'\d+-foot[- ](?:radius )?' + word, t) or (word == 'radius' and re.search(r'\d+-foot radius', t)):
            area.append(tag)
    if re.search(r'each creature|every creature|creatures within', t, re.I) and not area:
        area.append('MT')
    if area:
        sp['areaTags'] = sorted(set(area))


def parse_spells(L, a, b, source, page_of, class_override=None, pdf_text=None):
    """Spells between lines a and b. A spell is a heading followed (within 3 lines) by a level line.
    Returns (spells, spans) where spans maps the heading line to (end line, name) for book embedding."""
    spells, spans = [], {}
    heads = [i for i in range(a, b) if is_heading(L[i])]
    for hi, i in enumerate(heads):
        j = next((k for k in range(i + 1, min(i + 4, b)) if L[k].strip()), None)
        m = LEVEL_RE.match(L[j].strip()) if j else None
        if not m:
            continue
        nm = S.strip_md(L[i]).strip()
        if m.group(1):
            lvl, sub, school, ritual = int(m.group(1)), m.group(2).strip(), m.group(3).lower(), m.group(4)
        else:
            lvl, sub, school, ritual = 0, '', m.group(5).lower(), None
        end = heads[hi + 1] if hi + 1 < len(heads) else b
        # rejoin values broken across lines (unbalanced parenthesis)
        raw = [L[k].strip() for k in range(j + 1, end)]
        lines = []
        for k, s in enumerate(raw):
            if not s:
                continue
            if is_quote_or_attribution(raw, k):
                continue
            if lines and lines[-1].count('(') > lines[-1].count(')'):
                lines[-1] += ' ' + s
            else:
                lines.append(s)
        fields, body, higher, classes, extra = {}, [], [], [], []
        for s in lines:
            fm = re.match(r'^\*\*(Casting Time|Range|Components|Duration):\*\*\s*(.*)$', s)
            if fm:
                fields[fm.group(1)] = fm.group(2).strip()
                continue
            hm = re.match(r'^\**At Higher Levels\.\**\s*(.*)$', s)
            if hm:
                higher.append(hm.group(1))
                continue
            cm = re.match(r'^\**(?:Available for|Classes|Spell Lists?)\**\s*:\**\s*(.*)$', s, re.I)
            if cm:
                classes = [c.strip().lower() for c in re.split(r',| and ', cm.group(1)) if c.strip()]
                continue
            lm = re.match(r'^\**([A-Z][A-Za-z ]{3,40}?)\**\s*:\s*\**\s*(.+)$', s)
            if lm and not re.search(r'[.!?]', lm.group(1)) and lm.group(1) not in ('Note',) and len(lm.group(1).split()) <= 5:
                extra.append({'type': 'entries', 'name': lm.group(1).strip(), 'entries': [T.convert(lm.group(2))]})
                continue
            body.append(s)
        ents = []
        lst = []
        tbl = []
        def _flush_tbl():
            if tbl:
                import book as B
                ents.append(B.table_entry(B.md_table(tbl)))
                tbl.clear()
        for s in body:
            if s.startswith('|'):
                tbl.append(s)
                continue
            _flush_tbl()
            if s.startswith('- '):
                lst.append(T.convert(s[2:]))
                continue
            if lst:
                ents.append({'type': 'list', 'items': lst}); lst = []
            em = re.match(r'^\*([^*]+)\.\*\s*(.*)$', s)
            ents.append({'type': 'entries', 'name': em.group(1), 'entries': [T.convert(em.group(2))]} if em else T.convert(s))
        _flush_tbl()
        if lst:
            ents.append({'type': 'list', 'items': lst})
        sp = {'name': nm, 'source': source, 'page': page_of(i), 'level': lvl, 'school': SCHOOL[school]}
        if sub:
            sp['subschools'] = [sub]
        sp.update({'time': _time(fields.get('Casting Time', '')), 'range': _range(fields.get('Range', '')),
                   'components': _components(fields.get('Components', '')), 'duration': _duration(fields.get('Duration', '')),
                   'entries': ents + extra})
        _spell_tags(sp)
        if ritual:
            sp['meta'] = {'ritual': True}
        if higher:
            sp['entriesHigherLevel'] = [{'type': 'entries', 'name': 'At Higher Levels', 'entries': [T.convert(h) for h in higher]}]
        if not classes and pdf_text:   # marker dropped the line: take it from the PDF text between this spell's name and the next
            p = pdf_text.find('\n' + nm + '\n')
            if p >= 0:
                m2 = re.search(r'Available for:\s*([a-z ,\n]+)', pdf_text[p:p + 4000])
                nxt = min([q for q in (pdf_text.find('\n' + S.strip_md(L[h]).strip() + '\n', p + 1) for h in heads[hi + 1:hi + 2]) if q > 0] or [p + 4000])
                if m2 and p + m2.start() < nxt:
                    classes = [c.strip().lower() for c in re.split(r',|\n| and ', m2.group(1)) if c.strip().lower() in CLASSES]
                    WARN.append(f'{nm}: classes from the PDF text ({", ".join(classes)})')
        cls = (class_override or {}).get(nm, classes)
        if cls:
            sp['classes'] = {'fromClassList': [{'name': c.title(), 'source': 'PHB'} for c in cls if c in CLASSES]}
        for k in ('Casting Time', 'Range', 'Components', 'Duration'):
            if k not in fields:
                WARN.append(f'{nm}: no {k}')
        spells.append(sp)
        spans[i] = (end, nm)
    return spells, spans


# ---------------- items ----------------
RARITY = r'(common|uncommon|rare|very rare|legendary|artifact|varies|rarity varies|unknown(?: \(magic\))?)'
TYPE_LINE = re.compile(r'^\*\s*(?P<kind>[A-Za-z][A-Za-z ,]*?(?:\s*\([^)]*\))?)\s*,\s*(?P<rarity>' + RARITY + r')\s*(?P<att>\(requires attunement[^)]*\))?\s*\*\s*$', re.I)
TYPE_LINE_ALT = re.compile(r'^\*\s*(?P<rarity>' + RARITY + r') (?P<kind>weapon|armou?r|wondrous item|ring|rod|staff|wand)\s*(?P<any>\([^)]*\))?\s*(?P<att>\(requires attunement[^)]*\))?\s*\*\s*$', re.I)
KIND = {'potion': {'type': 'P'}, 'ring': {'type': 'RG|DMG'}, 'rod': {'type': 'RD|DMG'}, 'wand': {'type': 'WD|DMG'},
        'scroll': {'type': 'SC|DMG'}, 'wondrous item': {'wondrous': True}, 'shield': {'type': 'S', 'baseItem': 'shield|phb'},
        'staff': {'type': 'M', 'staff': True, 'baseItem': 'quarterstaff|phb'}}
ANY = {  # "Weapon (any sword)" -> magicvariant requires
    'sword': [{'sword': True}], 'axe': [{'axe': True}], 'bow': [{'bow': True}], 'crossbow': [{'crossbow': True}],
    'bow or crossbow': [{'bow': True}, {'crossbow': True}], 'arrow or bolt': [{'arrow': True}, {'bolt': True}],
    'arrow': [{'arrow': True}], 'ammunition': [{'type': 'A'}, {'type': 'AF|DMG'}],
    'melee bludgeoning weapon': [{'type': 'M', 'dmgType': 'B'}], 'melee weapon': [{'type': 'M'}], 'weapon': [{'weapon': True}],
    'simple weapon': [{'weaponCategory': 'simple'}], 'martial weapon': [{'weaponCategory': 'martial'}], 'armor': [{'armor': True}],
    'heavy armor': [{'type': 'HA'}], 'medium or heavy': [{'type': 'MA'}, {'type': 'HA'}],
}


def load_base_items(path):
    """{name lower: base item} from the site's data/items-base.json (PHB versions)."""
    import json
    out = {}
    for b in json.load(open(path, encoding='utf-8'))['baseitem']:
        if b.get('source') in ('PHB',):
            out[b['name'].lower()] = b
    return out


def _item_numbers(it, text):
    m = re.search(r'\+(\d) bonus to attack and damage rolls', text)
    if m:
        it['bonusWeapon'] = '+' + m.group(1)
    m = re.search(r'\+(\d) bonus to spell attack rolls', text)
    if m:
        it['bonusSpellAttack'] = '+' + m.group(1)
    m = re.search(r'\+(\d) bonus to (?:your )?(?:spell )?save DCs?|\+(\d) bonus to (?:the )?saving throw DCs? of (?:your )?spells|\+(\d) bonus to spell attack rolls and (?:to )?(?:your )?spell save DC', text)
    if m:
        it['bonusSpellSaveDc'] = '+' + (m.group(1) or m.group(2) or m.group(3))
    m = re.search(r'\b(?:has|holds) (\d+) charges|can have a maximum of (\d+) charges|can hold up to (\d+) charges', text)
    if m:
        it['charges'] = int(next(g for g in m.groups() if g))
        if re.search(r'daily at dawn|each day at dawn|at dawn', text) and not re.search(r'charges are lost|loses? all (?:of )?its charges', text):
            it['recharge'] = 'dawn'
            rm = re.search(r'regains? (\d+d\d+(?: ?\+ ?\d+)?) expended charges', text)
            if rm:
                it['rechargeAmount'] = '{@dice %s}' % rm.group(1).replace(' ', '')
    m = re.search(r'resistance to ([a-z ,]+?) damage', text)
    if m and 'you have resistance' in text.lower():
        it['resist'] = S.split_list(m.group(1))
    m = re.search(r'immune to ([a-z ,]+?)(?: and the ([a-z]+) condition)', text)
    if m:
        it['conditionImmune'] = (['disease'] if 'disease' in m.group(1) else []) + [m.group(2)]
    # spells the item casts, by how often: Neptunium turns attachedSpells into cast activities in Foundry
    def key(s):
        k = s.strip().lower()
        if k not in T.SPELLS:
            return None
        n, src = T.SPELLS[k]
        return n.lower() + ('' if src == 'PHB' else '|' + src.lower())
    att = {}
    for sent in re.split(r'(?<=[.!?])\s+(?=[A-Z*])', text):
        if not re.search(r'\bcast', sent):
            continue
        freq_will = re.search(r'at will', sent, re.I)
        freq_day = re.search(r'(?:once|1/day) (?:per|each) day|once per day|once each day|\bdaily\b', sent, re.I)
        freq3 = re.search(r'(?:three|3) times (?:per|each) day', sent, re.I)
        for m in re.finditer(r'\*([a-z][a-z \'/,-]+?)[.,;]?\*\s*(?:\((\d+) charges?\))?', sent):
            parts = []
            for x in re.split(r',\s*(?:or |and )?', m.group(1)):   # "create food and water" is one spell; "haste and slow" two
                parts += [x] if key(x) else re.split(r'\s+or\s+|\s+and\s+', x)
            for x in parts:
                k = key(x)
                if not k:
                    continue
                if m.group(2):
                    att.setdefault('charges', {}).setdefault(m.group(2), []).append(k)
                elif freq_will:
                    att.setdefault('will', []).append(k)
                elif re.search(r'expend (\d+) charges?', sent):
                    att.setdefault('charges', {}).setdefault(re.search(r'expend (\d+) charges?', sent).group(1), []).append(k)
                elif freq3:
                    att.setdefault('daily', {}).setdefault('3e', []).append(k)
                elif freq_day:
                    att.setdefault('daily', {}).setdefault('1e', []).append(k)
                else:
                    att.setdefault('other', []).append(k)
    if att:
        if list(att) == ['other']:
            it['attachedSpells'] = sorted(set(att['other']))
        else:
            it['attachedSpells'] = att


def parse_items(L, a, b, source, page_of, base_items):
    """Magic items between lines a and b: a heading followed by an italic type line.
    "Weapon (any sword)" items become magicvariants. Returns (items, magicvariants, spans, warnings)."""
    items, variants, spans, warn = [], [], {}, []
    heads = [i for i in range(a, b) if is_heading(L[i])]
    for hi, i in enumerate(heads):
        j = next((k for k in range(i + 1, min(i + 4, b)) if L[k].strip()), None)
        tl = L[j].strip() if j else ''
        m = TYPE_LINE.match(tl) or TYPE_LINE_ALT.match(tl)
        if not m:
            continue
        nm = S.strip_md(L[i]).strip()
        end = heads[hi + 1] if hi + 1 < len(heads) else b
        captions = {S.strip_md(L[h]).strip().lower() for h in heads}
        lines = [L[k] for k in range(j + 1, end) if not is_quote_or_attribution(L, k)
                 and S.strip_md(L[k]).strip().lower() not in captions]   # image captions repeating another item's name
        ents = entries_from(lines, 0, len(lines), name=nm)
        text = ' '.join(l.strip() for l in lines)
        kind = m.group('kind').strip().lower().replace('armour', 'armor')
        rarity = m.group('rarity').lower().replace('rarity varies', 'varies')
        att = m.group('att')
        it = {'name': nm, 'source': source, 'page': page_of(i), 'rarity': rarity}
        if att:
            a2 = re.sub(r'^\(requires attunement\s*|\)$', '', att).strip()
            it['reqAttune'] = a2 if a2 else True
            if re.search(r'spellcaster', a2):
                it['reqAttuneTags'] = [{'spellcasting': True}]
            else:
                cl = [c for c in CLASSES if re.search(r'\b' + c + r'\b', a2)]
                if cl:
                    it['reqAttuneTags'] = [{'class': c} for c in cl]
        anym = re.match(r'(weapon|armor)\s*\(any ([^)]*)\)$', kind) or (re.match(r'(weapon|armor)$', kind) and m.groupdict().get('any') and
                                                                       re.match(r'(weapon|armor)\s*\(any ([^)]*)\)$', kind + ' ' + m.group('any')))
        basem = re.match(r'(weapon|armor)\s*\(([^)]*)\)$', kind)
        if anym:
            req = ANY.get(anym.group(2).strip())
            if not req:
                warn.append(f'{nm}: no requires mapping for "any {anym.group(2)}"')
                req = [{'weapon': True}] if anym.group(1) == 'weapon' else [{'armor': True}]
            inh = {'namePrefix': nm + ' ', 'source': source, 'page': it['page'], 'rarity': rarity, 'entries': ents}
            if 'reqAttune' in it:
                inh['reqAttune'] = it['reqAttune']
            _item_numbers(inh, text)
            variants.append({'name': nm, 'type': 'GV|DMG', 'requires': req, 'inherits': inh})
            spans[i] = (end, nm)
            continue
        bname = (basem.group(2) if basem else kind).strip()
        bname = {'plate': 'plate armor', 'leather': 'leather armor', 'splint': 'splint armor', 'chainmail': 'chain mail'}.get(bname, bname)
        if kind == 'potion' or re.search(r'\b(consume|ingest|drink)', text) and kind == 'wondrous item' and re.search(r'pouch|vial|dose', text):
            it['miscTags'] = ['CNS']
        if kind in KIND:
            it.update(KIND[kind])
            bi = base_items.get(it.get('baseItem', '').split('|')[0])
            for k in ('weaponCategory', 'dmg1', 'dmg2', 'dmgType', 'property', 'ac', 'weight'):
                if bi and k in bi:
                    it[k] = bi[k]
        elif bname in base_items:
            bi = base_items[bname]
            it['baseItem'] = f"{bi['name'].lower()}|phb"
            it['type'] = bi['type']
            for k in ('weaponCategory', 'dmg1', 'dmg2', 'dmgType', 'property', 'range', 'ac', 'strength', 'stealth', 'weight'):
                if k in bi:
                    it[k] = bi[k]
            # (no 'weapon'/'armor' flags: the schema only allows them on generic items without a type)
        else:
            warn.append(f'{nm}: item kind "{kind}" not mapped')
            it['wondrous'] = True
        _item_numbers(it, text)
        it['entries'] = ents
        items.append(it)
        spans[i] = (end, nm)
    return items, variants, spans, warn


# ---------------- backgrounds ----------------
SKILLS = ['acrobatics', 'animal handling', 'arcana', 'athletics', 'deception', 'history', 'insight', 'intimidation', 'investigation',
          'medicine', 'nature', 'perception', 'performance', 'persuasion', 'religion', 'sleight of hand', 'stealth', 'survival']
LANGS = {'common': 'common', 'dwarvish': 'dwarvish', 'elvish': 'elvish', 'elven': 'elvish', 'giant': 'giant', 'gnomish': 'gnomish',
         'goblin': 'goblin', 'halfling': 'halfling', 'orc': 'orc', 'abyssal': 'abyssal', 'celestial': 'celestial', 'draconic': 'draconic',
         'deep speech': 'deep speech', 'infernal': 'infernal', 'primordial': 'primordial', 'sylvan': 'sylvan', 'undercommon': 'undercommon'}
NUMW = {'one': 1, 'two': 2, 'three': 3, 'four': 4}
FIELDS_BG = ('Skill Proficiencies', 'Skill Proficiency', 'Tool Proficiencies', 'Tool Proficiency', 'Languages', 'Equipment')


def _choice_list(v, vocab):
    v = v.lower()
    head_n = re.match(r'(one|two|three|four)(?: of the following| choices? from the following)?:?\s*', v)
    found = [w for w in vocab if re.search(r'\b' + re.escape(w) + r'\b', v)]
    found.sort(key=lambda w: v.find(w))
    return head_n, found


def _skills(v):
    v2 = v.lower()
    m = re.match(r'(.*?)\s+and\s+(one|two) (?:choice )?(?:of|from) the following:?\s*(.*)$', v2)
    if m:   # "Investigation and one choice from the following: Stealth, Insight, or Perception"
        fixed = [w for w in SKILLS if w in m.group(1)]
        opts = [w for w in SKILLS if w in m.group(3)]
        return [{**{w: True for w in fixed}, 'choose': {'from': opts, 'count': NUMW[m.group(2)]}}]
    hn, found = _choice_list(v, SKILLS)
    if hn:
        return [{'choose': {'from': found, 'count': NUMW[hn.group(1)]}}]
    return [{w: True for w in found}] if found else None


def _languages(v):
    v2 = v.lower()
    m = re.match(r'(?:any )?(one|two|three)(?: (?:other )?languages?)? of your choice', v2)
    if m:
        return [{'anyStandard': NUMW[m.group(1)]}]
    found = [LANGS[w] for w in LANGS if re.search(r'\b' + w + r'\b', v2)]
    if ' or ' in v2 and len(found) >= 2:
        return [{f: True} for f in found]
    return [{f: True for f in found}] if found else None


def _tools(v):
    v2 = v.lower().replace('’', "'")
    items = [x.strip(' .') for x in re.split(r',| or | and ', re.sub(r'^either\s+', '', v2)) if x.strip(' .')]
    items = [re.sub(r"s' supplies", "'s supplies", x) for x in items]
    if v2.startswith('either') or (' or ' in v2 and ',' not in v2):
        return [{'choose': {'from': items}}] if len(items) > 1 else None
    out = {}
    for x in items:
        if re.match(r'one other set of artisan', x):
            out['anyArtisansTool'] = 1
        else:
            out[x] = True
    return [out] if out else None


def parse_backgrounds(L, a, b, source, page_of, pdf_tables):
    """Backgrounds between lines a and b: each starts at the heading above its Skill Proficiencies line.
    dN characteristic tables come from the PDF (pdftables.titled_tables) when it has them, else from the markdown.
    A "Variant ..." heading becomes its own background: a _copy of its parent with the variant text as fluff.
    Returns (backgrounds, fluff, spans, warnings)."""
    starts = []
    for i in range(a, b):
        if re.match(r'^\**Skill Proficienc', S.strip_md(L[i]).strip()):
            j = i - 1
            while j > a and not (is_heading(L[j]) and not re.search(r'Skill|Feature|Tool|Languages|\(1?d\d+\)', L[j])):
                j -= 1
            starts.append((j, i))
    out, fluffs, spans, warn = [], [], {}, []
    used = set()
    for k, (h, sk) in enumerate(starts):
        nm = S.strip_md(L[h]).strip()
        end = starts[k + 1][0] if k + 1 < len(starts) else b
        heads = [i for i in range(sk, end) if is_heading(L[i])]
        first_head = heads[0] if heads else end
        # proficiency block: label lines, values may wrap onto the next line
        flat = ' '.join(S.strip_md(L[x]).strip() for x in range(sk, first_head) if L[x].strip())
        lab = '|'.join(FIELDS_BG)
        fields = {mm.group(1).replace('Proficiency', 'Proficiencies'): mm.group(2).strip(' .')
                  for mm in re.finditer(r'(' + lab + r')\s*:\s*(.*?)(?=(?:' + lab + r')\s*:|$)', flat)}
        bg = {'name': nm, 'source': source, 'page': page_of(h)}
        req = next((S.strip_md(L[x]).strip() for x in range(h + 1, sk) if re.match(r'^\*Requirements?:', L[x].strip())), None)
        sp = _skills(fields.get('Skill Proficiencies', '')) if fields.get('Skill Proficiencies') else None
        if sp:
            bg['skillProficiencies'] = sp
        lp = _languages(fields['Languages']) if fields.get('Languages') else None
        if lp:
            bg['languageProficiencies'] = lp
        tp = _tools(fields['Tool Proficiencies']) if fields.get('Tool Proficiencies') else None
        if tp:
            bg['toolProficiencies'] = tp
        items = [{'type': 'item', 'name': f'{lab_}:', 'entry': T.convert(fields[lab_])} for lab_ in ('Skill Proficiencies', 'Tool Proficiencies', 'Languages', 'Equipment') if fields.get(lab_)]
        ents = [{'type': 'list', 'style': 'list-hang-notitle', 'items': items}]
        if req:
            ents.insert(0, {'type': 'entries', 'name': 'Requirement', 'entries': [T.convert(re.sub(r'^Requirements?:\s*', '', req))]})
        # sections
        pg_lo, pg_hi = page_of(h), page_of(end - 1) if end > h else page_of(h)
        variant = None
        for hi_, hh in enumerate(heads):
            he = heads[hi_ + 1] if hi_ + 1 < len(heads) else end
            title = S.strip_md(L[hh]).strip()
            body = [L[x] for x in range(hh + 1, he) if not is_quote_or_attribution(L, x)]
            tm = re.match(r'^(.*?)\s*\((?:1)?d(\d+)\)$', title)
            if tm:
                cand = [t for t in pdf_tables if t['head'].replace('’', "'").lower() == tm.group(1).replace('’', "'").lower()
                        and int(t['die']) == int(tm.group(2)) and pg_lo - 1 <= t['page'] + PDF_PAGE_SHIFT[0] <= pg_hi + 1 and id(t) not in used]
                if cand:
                    t = cand[0]; used.add(id(t))
                    rows = [[r0, T.convert(r1)] for r0, r1 in t['rows']]
                else:
                    rows = _md_rows(body, int(tm.group(2)))
                    warn.append(f'{nm}: "{title}" from the markdown ({len(rows)} rows)')
                tb = {'type': 'table', 'colLabels': [f'd{tm.group(2)}', tm.group(1)], 'colStyles': ['col-1 text-center', 'col-11'], 'rows': rows}
                if len(rows) != int(tm.group(2)):
                    warn.append(f'{nm}: "{title}" has {len(rows)} rows')
                ents.append(tb)
                continue
            if re.match(r'(?i)^variant\b', title):
                variant = (re.sub(r'(?i)^variant\s*(?:' + re.escape(nm) + r')?\s*:\s*', '', title).strip(), entries_from(body, 0, len(body), name=nm))
                continue
            sub = entries_from(body, 0, len(body), name=nm)
            e = {'type': 'entries', 'name': title, 'entries': sub}
            if title.lower().startswith('feature'):
                e['data'] = {'isFeature': True}
            ents.append(e)
        il = [L[x] for x in range(h + 1, sk) if not re.match(r'^\*Requirements?:', L[x].strip()) and not is_quote_or_attribution(L, x)]
        intro = entries_from(il, 0, len(il), name=nm)
        # tables the markdown lost the heading of ("Personality Trait (1d8)" flattened into a paragraph): add the
        # PDF tables printed on this background's pages that no heading claimed
        have = {(e['colLabels'][1].lower()) for e in ents if e.get('type') == 'table'}
        ORDER = ['defining event', 'personality trait', 'ideal', 'bond', 'flaw']
        for t in [t for t in pdf_tables if id(t) not in used and pg_lo <= t['page'] + PDF_PAGE_SHIFT[0] <= pg_hi
                  and t['head'].lower() not in have and t['head'].lower() in ORDER]:
            if t['head'].lower() in have:
                continue
            used.add(id(t))
            tb = {'type': 'table', 'colLabels': [f"d{t['die']}", t['head']], 'colStyles': ['col-1 text-center', 'col-11'],
                  'rows': [[r0, T.convert(r1)] for r0, r1 in t['rows']]}
            pos = next((k2 for k2, e in enumerate(ents) if e.get('type') == 'table' and e['colLabels'][1].lower() in ORDER and
                        ORDER.index(e['colLabels'][1].lower()) > ORDER.index(t['head'].lower())), len(ents))
            ents.insert(pos, tb)
            have.add(t['head'].lower())
            warn.append(f'{nm}: "{t["head"]}" table added from the PDF (no markdown heading)')
        bg['entries'] = ents
        if intro:
            fluffs.append({'name': nm, 'source': source, 'entries': intro})
            bg['hasFluff'] = True
        out.append(bg)
        spans[h] = (end, nm)
        if variant:
            vn = f'Variant {nm} ({variant[0]})'
            out.append({'name': vn, 'source': source, 'page': bg['page'], '_copy': {'name': nm, 'source': source}, 'hasFluff': True})
            fluffs.append({'name': vn, 'source': source, 'entries': variant[1]})
    return out, fluffs, spans, warn


PDF_PAGE_SHIFT = [0]   # printed page = PDF page + shift (set by the build: -2 when the PDF has two front pages)


def _md_rows(lines, die):
    """dN rows from the markdown: a pipe table, a flattened "1 **A.** text 2 **B.** text" paragraph,
    or bare sentences (the numbers were lost) when there are exactly `die` of them."""
    import book as B
    tbl = [l for l in lines if l.strip().startswith('|')]
    if tbl:
        rows = B.md_table(tbl)
        return [[r[0].strip(), T.convert(' '.join(c for c in r[1:] if c).strip())] for r in rows if r and r[0].strip().isdigit()]
    txt = ' '.join(l.strip() for l in lines if l.strip() and not l.strip().startswith('|'))
    parts = re.split(r'(?:(?<=^)|(?<=[.!?)"”] ))(\d+) (?=\S)', txt)
    if len(parts) >= 3:
        rows = [[parts[i], T.convert(parts[i + 1].strip())] for i in range(1, len(parts) - 1, 2)]
        if [int(r[0]) for r in rows] == list(range(1, len(rows) + 1)):
            return rows
    sents = [s.strip() for s in re.split(r'(?<=[.!?])\s+(?=[A-Z])', txt) if s.strip()]
    if len(sents) == die:
        return [[str(i + 1), T.convert(s)] for i, s in enumerate(sents)]
    return [[str(i + 1), T.convert(s)] for i, s in enumerate(sents)]


def hoist_preceding_text(ents, pdf_text, log=None):
    """Paragraphs the markdown put inside an entity that the PDF prints before the entity's own heading (a chapter's
    opening paragraph after the first background's feature). They are taken out and returned, for the caller to put
    at the start of the chapter. Positions are compared in the whitespace-collapsed PDF text; the first few
    characters are skipped (a drop cap prints apart from its word)."""
    norm = lambda s: re.sub(r'\s+', ' ', re.sub(r'\{@\w+ ([^}|]*)[^}]*\}', r'\1', s).replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')).strip()
    flat = norm(re.sub(r'-\n(?=[a-z])', '', pdf_text))
    out = []
    for e in ents:
        m = re.search(r'(?:^|\n)' + re.escape(e['name']) + r'\n', pdf_text)
        if not m:
            continue
        p = flat.find(norm(pdf_text[:m.start() + 1])[-60:]) + 60 if m.start() > 60 else 0
        def walk(lst):
            i = 0
            while i < len(lst):
                x = lst[i]
                if isinstance(x, str) and len(x) > 80:
                    probe = norm(x)[5:60]
                    q = flat.find(probe)
                    if 0 <= q < p and p - q < 4000:
                        out.append(lst.pop(i))
                        if log is not None:
                            log.append(f"{e['name']}: moved out a paragraph the book prints before it: {norm(x)[:60]}")
                        continue
                elif isinstance(x, dict):
                    for k in ('entries', 'items'):
                        if isinstance(x.get(k), list):
                            walk(x[k])
                i += 1
        walk(e.get('entries', []))
    return out
