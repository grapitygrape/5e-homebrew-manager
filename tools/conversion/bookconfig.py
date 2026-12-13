"""Book configuration: one JSON file per book that says everything book-specific about a conversion.

`init_book.py` writes a first draft; `convert_book.py` reads it. Paths are relative to the config file. Lines that
// starts a comment, on its own line or after a value (the file is otherwise plain JSON). Every field and its default is listed in FIELDS below,
which is also what `python convert_book.py --help-config` prints.
"""
import json, os, re

# (dotted key, default, help). A default of REQUIRED must be given in the file.
REQUIRED = object()
FIELDS = [
    ('book.title', REQUIRED, 'The book\'s title, as printed ("The Sunken Abbey").'),
    ('book.source', REQUIRED, 'Site source id: letters and digits only, unique on the site ("SunkenAbbeyXYZ").'),
    ('book.abbreviation', REQUIRED, 'Short source label shown in lists ("SAb").'),
    ('book.full', None, 'Full source name shown on the site; default: the title.'),
    ('book.authors', [], 'Publisher or authors.'),
    ('book.url', None, 'Publisher URL.'),
    ('book.color', None, 'Source colour on the site, hex without "#".'),
    ('book.type', 'book', '"adventure" (adventure + adventureData) or "book" (book + bookData).'),
    ('book.published', None, 'Publication date, YYYY-MM-DD (default: the date of the conversion).'),
    ('book.storyline', None, 'Adventure storyline (adventures only; default: the first author).'),
    ('book.level', None, 'Adventure level range {"start": 1, "end": 13} (adventures only).'),
    ('book.edition', 'classic', '"classic" (2014 rules) or "one" (2024 rules).'),
    ('book.version', '1.0.0', 'Brew version.'),
    ('book.convertedBy', ['homebrew toolkit'], 'Converter credit.'),
    ('inputs.pdf', REQUIRED, 'The book PDF.'),
    ('inputs.markdown', REQUIRED, 'The PDF converter / marker markdown export (the raw one, before any hand edits).'),
    ('inputs.meta', None, 'marker\'s <Book>_meta.json; gives page numbers when the markdown has no page markers.'),
    ('inputs.outline', 'outline.json', 'PDF bookmarks (init_book.py / make_outline.py writes it).'),
    ('inputs.pdfText', None, '`pdftotext` reading-order text; default: <pdf>.txt next to the PDF (init_book.py writes it).'),
    ('inputs.data', '../5e/data', 'The site data folder (SRD creatures, items, spells).'),
    ('output.dir', '.', 'Where the brew, the report and the Foundry files go.'),
    ('output.file', None, 'Brew file name; default: "<first author>; <title>.json".'),
    ('output.cleanMarkdown', None, 'Also write the cleaned markdown here (handy for searching what the parser saw).'),
    ('output.cache', '.cache', 'Cache for the slow PDF passes (page-geometry tables); delete it to recompute.'),
    ('pageOffset', 0, 'printed page = PDF page + pageOffset (a book whose page 1 is PDF page 3 has -2).'),
    ('cleanup.glyphBullets', [], 'Letters a dingbat font exported as bullets ("<sup>h</sup>") -> list items.'),
    ('tagger.superscripts', {}, 'Book codes printed after a name ("**name**XX") -> source id; the book\'s own code maps to book.source.'),
    ('tagger.irregularPlurals', {}, 'Irregular plurals of the book\'s creature names: {"plural": "singular"}.'),
    ('cleanup.fixes', [], 'Book-specific text fixes: [find, replace, expected count, reason]. A count mismatch stops the build.'),
    ('bases', ['bestiary/bestiary-mm.json'], 'Site bestiaries that "uses the game statistics of a ..." boxes may copy (relative to inputs.data).'),
    ('sections.spells', None, 'The spell chapter: {"start": heading, "end": next heading, or null to the end of the book}.'),
    ('sections.items', None, 'The magic item chapter: {"start": heading, "end": next heading, or null}.'),
    ('sections.backgrounds', None, 'The backgrounds chapter: {"start": heading, "end": next heading, or null}.'),
    ('sections.bookEnd', None, 'First heading after the book text (often "Open Game License"); default: end of file.'),
    ('sections.tableOfContents', None, 'The table of contents heading; front matter stops there.'),
    ('sections.frontMatter', True, 'Keep the text before chapter 1 as a "Front Matter" chapter.'),
    ('modifications.section', None, 'Heading of a chapter that holds many boxes (boxes marked "inSection" are searched from there).'),
    ('modifications.boxes', [], 'Creatures built from another creature\'s statistics: {"name", "start": regex, "stop": regex, '
                                '"base": SRD creature (optional, else read from the text), "inSection": bool, "sentence": bool '
                                '(only the sentence from the match on)}. init_book.py suggests them.'),
    ('modifications.namedNpcs', True, 'One-sentence NPCs ("Mara Holt is a human bandit.") become copies of the SRD creature.'),
    ('variantSets', [], 'Variant groups: {"heading": "Variant: Ghoul Mutations", "base": "Ghoul", "stop": regex}; '
                        'each sub-heading becomes "<base> (<variant>)".'),
    ('gear', True, 'Read what creatures wear, wield or carry into the site "gear".'),
    ('rollTables.enabled', True, 'Read every roll table from the page geometry and put it in its section.'),
    ('rollTables.ocr', True, 'OCR roll-table text that is part of the page art (needs tesseract).'),
    ('checks.validate', True, 'Schema-validate the brew (needs Node and the site checkout\'s 5etools-utils).'),
    ('checks.site', None, 'The site checkout ("../5e"): runs its tag tests on the brew.'),
    ('foundry.enabled', False, 'Write the Foundry files (prepared brew, entities, pipeline config).'),
    ('foundry.label', None, 'Compendium label prefix in Foundry; default: "<title> (XYZ)".'),
    ('foundry.slug', None, 'File name stem for the Foundry files; default: from the source id.'),
    ('foundry.moduleDir', None, 'Foundry module folder to copy the files and the JS tools into (Data/modules/hbm-creature-proto).'),
    ('foundry.creaturePacks', ['dnd5e.monsters'], 'Packs that creature links fall back to after the book\'s own.'),
    ('foundry.spellPacks', ['dnd5e.spells'], 'Packs that spell links fall back to after the book\'s own.'),
    ('foundry.itemPacks', ['dnd5e.items'], 'Packs that item links and gear fall back to after the book\'s own.'),
    ('foundry.artMap', None, 'Art map JSON for HbmCreatures.enrich (extract_art.py), served from the module folder.'),
    ('foundry.reference', None, 'Another conversion to compare with (--compare): {"actors", "items", "spells": HbmSummary files; "tables", '
                                '"journal": HbmSummary/HbmJournal files or an export with "tables"/"journal"; "subs": spell substitutions}.'),
]


class ConfigError(Exception):
    pass


def _strip_comments(text):
    """// comments, on their own line or after a value; "//" inside a string (a URL) is kept."""
    out = []
    for line in text.split('\n'):
        in_str, esc, cut = False, False, None
        for i, ch in enumerate(line):
            if esc:
                esc = False
            elif ch == '\\' and in_str:
                esc = True
            elif ch == '"':
                in_str = not in_str
            elif ch == '/' and not in_str and line[i:i + 2] == '//':
                cut = i
                break
        out.append(line if cut is None else line[:cut])
    return '\n'.join(out)


def _get(d, key):
    for k in key.split('.'):
        if not isinstance(d, dict) or k not in d:
            return None, False
        d = d[k]
    return d, True


def _set(d, key, v):
    ks = key.split('.')
    for k in ks[:-1]:
        d = d.setdefault(k, {})
    d[ks[-1]] = v


class Book:
    """The loaded config: `cfg['book.title']`, `cfg.path('inputs.pdf')` (absolute), `cfg.raw` (the dict)."""

    def __init__(self, path):
        self.file = os.path.abspath(path)
        self.base = os.path.dirname(self.file)
        try:
            self.raw = json.loads(_strip_comments(open(self.file, encoding='utf-8').read()))
        except json.JSONDecodeError as e:
            raise ConfigError(f'{path}: not valid JSON ({e})')
        known = {k for k, _, _ in FIELDS}
        unknown = []
        def walk(d, pre=''):
            for k, v in d.items():
                if k.startswith('_') or k.startswith('//'):
                    continue
                key = pre + k
                if key in known:
                    continue
                if isinstance(v, dict) and any(f.startswith(key + '.') for f in known):
                    walk(v, key + '.')
                else:
                    unknown.append(key)
        walk(self.raw)
        if unknown:
            raise ConfigError(f'{path}: unknown setting(s) {unknown}; see `python convert_book.py --help-config`')
        missing = [k for k, d, _ in FIELDS if d is REQUIRED and not _get(self.raw, k)[1]]
        if missing:
            raise ConfigError(f'{path}: missing required setting(s) {missing}')
        self.values = {}
        for k, d, _ in FIELDS:
            v, ok = _get(self.raw, k)
            self.values[k] = v if ok else (None if d is REQUIRED else d)
        if not re.fullmatch(r'[A-Za-z0-9]+', self['book.source']):
            raise ConfigError(f'book.source must be letters and digits only: {self["book.source"]!r}')
        if self['book.type'] not in ('adventure', 'book'):
            raise ConfigError('book.type must be "adventure" or "book"')
        # derived defaults
        if not self['book.full']:
            self.values['book.full'] = self['book.title']
        if not self['output.file']:
            who = (self['book.authors'] or ['Unknown'])[0]
            self.values['output.file'] = f"{who}; {self['book.title']}.json"
        if not self['inputs.pdfText']:
            self.values['inputs.pdfText'] = os.path.splitext(self['inputs.pdf'])[0] + '.pdf.txt'
        if not self['foundry.label']:
            self.values['foundry.label'] = f"{self['book.title']} (XYZ)"
        if not self['foundry.slug']:
            # "SunkenAbbeyXYZ" -> "sunken-abbey-xyz" (an acronym stays one word)
            self.values['foundry.slug'] = re.sub(r'(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])', '-', self['book.source']).lower()

    def __getitem__(self, key):
        return self.values[key]

    def path(self, key):
        v = self.values[key]
        if v is None:
            return None
        return v if os.path.isabs(v) else os.path.normpath(os.path.join(self.base, v))

    def out(self, name):
        d = self.path('output.dir')
        os.makedirs(d, exist_ok=True)
        return os.path.join(d, name)

    def cache(self, name):
        d = self.path('output.cache')
        if not os.path.isabs(self['output.cache']):
            d = os.path.join(self.path('output.dir'), self['output.cache'])
        os.makedirs(d, exist_ok=True)
        return os.path.join(d, name)


def help_text():
    out, sec = [], None
    for k, d, h in FIELDS:
        top = k.split('.')[0]
        if top != sec:
            out.append(f'\n[{top}]')
            sec = top
        dv = 'REQUIRED' if d is REQUIRED else json.dumps(d)
        out.append(f'  {k:28} {dv:24} {h}')
    return '\n'.join(out)
