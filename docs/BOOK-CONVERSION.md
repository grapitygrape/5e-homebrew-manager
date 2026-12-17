# Book conversion

This is the first step of the app's creator goal (see the README): a creator's
own book, as Markdown and optionally its PDF, becomes homebrew JSON. That JSON
is the one copy they edit. Markdown, HTML and Foundry are exported from it, so
they publish and maintain their content without the data entry.

## Where the code lives

| Part | Where | What |
| --- | --- | --- |
| Markdown format, repairs, pages, PDF reading | `5e-markdown` (its own repo, next to this one), synced into `src/lib/engine/markdown/` | Shared with a notes app, which writes the same markdown for notes |
| Converter | `src/lib/engine/convert/` | Pure functions: markdown in, entities out |
| Reference converter | `tools/conversion/` (Python) | The toolkit the TS converter is ported from; it stays the baseline until each type matches |

The notes app makes markdown and nothing else; it never writes homebrew JSON.
The manager's converter reads markdown from the notes app, from marker run by
hand, or from any other source that follows the format in 5e-markdown's
`src/format.ts`.

## The converter

`convertBook(input)` runs:

1. `repairMarkdown(markdown, { profile: 'convert' })` (5e-markdown): dingbat
   bullets, map numbers, side-by-side and page-split roll tables, stat block
   and spell labels, glued entries.
2. Book fixes from the config (`[find, replace, expected count, why]`).
   Then what an export got wrong around a stat block (`repair.ts`): a field
   line marked as a heading ("#### **AC** 17") made a plain line, a
   creature's name left at the end of the prose line above its type line
   ("… an aquatic creature. Deep Knight") put on a heading of its own, and a
   section heading glued to the spell list above it ("*sleep* Reactions")
   split off.
3. With the PDF text: table cells marker cut short, and dN rows it dropped.
4. Line pages from the page markers, checked against marker's `_meta.json`.
5. With the PDF bookmarks: headings anchored, and the ones marker missed
   (titles set as artwork) added where the page text puts them (before the
   first paragraph printed after the title). Without bookmarks (no PDF), the
   markdown's own headings stand in for them (below).
6. Creatures: every stat block in the book (2014 and 2024 layouts,
   `statblock.ts`), with what the markdown lost read from the PDF: a 2024
   block's type line and CR from the page text, ability scores (and 2024
   saves) from where the words sit on the page (`geometry.ts`), and text a
   break cut off (`repair.ts`). The creature names become link targets.
7. Each section the config names, parsed into entities: spells, then magic
   items and magic variants (`items.ts`: the italic type line gives rarity,
   attunement and the base item, whose statistics come from the site's
   `items-base.json` passed as `baseItems`; "Weapon (any sword)" becomes a
   magic variant; bonuses, charges, resistances and the spells an item casts
   are read from its text). A spell's level line is 2014's ("*3rd-level
   abjuration*") or 2024's ("*Level 3 Abjuration (Cleric, Wizard)*", which
   also gives its classes). An item's body goes through `book.ts`, the block
   builder book text will use. Text a break cut off in items and spells is
   completed from the PDF text. Then backgrounds (`backgrounds.ts`): skill,
   tool and language proficiencies as data, "(dN)" characteristics tables,
   "Variant …" as a copy of its background, the text before the
   proficiencies as its description; paragraphs the PDF prints before a
   background come back as `backgroundIntro` for the chapter's start. With
   the PDF's words, a background's characteristics tables are the ones read
   from the page (`roll-tables.ts` `dnTables`, step 9), including those whose
   heading the markdown lost; without them, the markdown's.
8. `Tagger.retag`: italic names of spells and items the book defines after
   the text that names them become links.
9. With the PDF's words: every roll table on the pages, read from where the
   words sit (`roll-tables.ts` `rollTables`: "Title (1d20)" tables, ranges and
   d100 tables numbered from "00", two roll columns side by side, a table
   continued in the other page column, untitled runs 1..N under a bold
   heading, a row's bold lead-in as its name), returned as `rollTables` with
   the dN tables as `dnTables`. A table whose rows are printed into the page
   art is a `needs` line: the toolkit read those by OCR, which the converter
   doesn't.
10. The tables in the book text (`book-tables.ts`): a "Title (1dN)" heading's
   blocks become the PDF's dN table of that title on the chapter's pages when
   the markdown's rows agree with it, or its rows split again when the
   markdown ran them into one paragraph (`swapTitledTables`, in
   `buildBookText`); then every roll table goes into the section named after
   it, or after the paragraph that introduces it, in place of what the
   markdown made of it (`placeRollTables`; a table a background, item or
   spell holds is left to it). A row the page layout read short (a column
   cut its line) keeps the markdown's text when the paragraph the table
   replaces holds every word of the row and more; a markdown table's cells
   aren't used, since joined they mix the columns. The report's "Book text:
   tables" and "Roll tables" sections say where each went.

`assembleBrew(result, config.book, { now, today })` (`brew.ts`) then makes the
homebrew file: `_meta`, the book's or adventure's index record and its text,
and the entity arrays.

`convertBook` returns the entities, the cleaned markdown, the repair log and a
`Report`: sections of what each stage did and `needs`, the things to check by
hand (the Python toolkit's report).

### The PDF

Everything PDF comes from 5e-markdown's `PdfSource` (pdf.js through
`openPdf`): `pdfText` is each page's text joined with form feeds, `pageWords`
the words with positions, `bookmarks` the outline. Checked against the Python
toolkit's pdftotext/pdfplumber/pypdf on the three test books with pdfjs-dist
6.2: the same results. Without the words, 64 of the 2024 bestiary's 220
creatures lose ability scores marker dropped, so
an intake without the PDF should say so.

Each word carries its type size and the PDF's font name
("ABCDEF+Garamond-Bold"), which `openPdf` resolves through pdf.js's loaded
fonts (decision 48): the roll tables tell a title from its rows by size and a
row's name by "Bold" in the font. The table reader finds the gutter between
two columns at half the page's width and a row's right edge from it, so it
takes each page's real size (decision 56): `PdfSource.pageSize(n)` from
`openPdf` (pdf.js's viewport at scale 1, the page's rotation applied), passed
to `convertBook` as `pageSizes` (a function of the page). A page with no size
takes `pageWidth` (a number or a function), else 612 points (US Letter). A
5.5 × 8.5 in. book's columns meet at 198 points, where 612 would put the
gutter at 306 and run the left column's rows into the right's. The three test
books are US Letter throughout (one map page of book A is 5850 points
square): `--only table` with their sizes is unchanged (A 64 of 70 tables,
2009 of 2020 cells; B 0 of 1, 0 of 24).

### Chapters and sections

The book text is one section per chapter, each holding top-level sections,
the subsections in those, and the entries under them (`chapters.ts`). It
follows the PDF's outline (decisions 54 and 64): a chapter starts at each
top-level bookmark, a top-level section at each second-level bookmark's own
line, and a subsection inside it at each third-level bookmark's own line
(`sectionAnchors`, `sectionLines`); every other heading is an entry under
the nearest of those. So a group bookmark ("Leeches", made up) holds its
members, and each member holds its own "Study the Foe", "Combat Tactics"
and so on; a chapter bookmarked "Combat Tactics" once, at its start, keeps
the "Combat Tactics" under each creature as that creature's. A lair heading
that isn't bookmarked stays in its creature's section (the toolkit's rule
that a "Lair…" heading opens a top-level section applies only without
bookmark lines). The book text stays plain site entries: sections, then
named `entries` nested in them.

Where a bookmark points at a stat block's name line (the block is embedded
there, or the heading is followed by a size and type), the section opens at
the same-titled heading before it (the description printed first), else at
the same-titled heading right after the block, so the creature keeps its
description. With neither, it opens at the embed itself, under a heading of
the bookmark's title (decision 65): each such NPC, background or magic
item gets its own section and contents entry. When the PDF prints the
title over a description that the markdown has before the block (the title
was art, so the block's name was the creature's only heading), 5e-markdown's
`insertMissingHeadings` adds the title as a heading before that
description, so the section holds it. A bookmark anchored to a heading that
only starts with its title ("Mines" on "Mines of Ash", made up, when the
page markers are off) takes the heading of the title itself just before
it. A group whose bookmark lands after its first member's (its own title
lost, its bookmark took a later heading of the same words) opens just
before that member, under its own title. A stat block marker set just
before the heading of its own section, or subsection, goes into it. A
creature whose section also holds a variant under the variant's own heading
(named after it, or "Variant: <name>") takes its text up to that heading as
its description.

Without bookmarks, the markdown's headings make the chapters
(`markdownOutline`, decisions 54 and 63). Headings that read as chapters
("Chapter 3: …", "Part II", "Appendix B — …", "Chapter One"; the title
after a colon, period or dash stays in the name, and a repeat of the label
that marker copies from the page art is dropped) start the chapters when
the book has at least two of them, at whatever level marker gave them; when
it has two "Chapter N" headings, a "Part N" heading is a section in a
chapter, and a label seen twice (a contents page set as headings) is the
chapter at the one with the most lines under it. The other headings at the
chapters' level or above open top-level sections, one level below
subsections. Otherwise the level rule: a chapter at each heading of
`sections.chapterLevel`, a top-level section one level below and a
subsection two below. Left out (`null`), the named rule is tried first,
then the highest level that appears more than once (`headingLevels`); a
level the config names always uses the level rule. A stat block's own name
is never a chapter or section.

`sections.indexDepth` (default 2) says how deep the book's `contents` go,
with or without bookmarks: 1 the chapters only, 2 also their top-level
sections, 3 also the subsections in those (as headers with `depth: 1`, the
one indent the site draws). With bookmarks, depth 3 lists only the
subsections the third-level bookmarks open (`bookContents`'s `bookmarked`,
filled by `buildBookText`), not every named entry at that level (decision
71); without them, every named entry. A header whose title came earlier in the
chapter carries the `index` the site counts when it follows the link: every
titled entry, table caption and image title before it, at any depth.
`contentsAtDepth(markdown, chapterLevel, depth)` gives Build New Source the
contents to preview before converting (`{ depth, name }` lines: depth 2 of
`# One`, `## Two`, `## Three`, `# Four`, `## Five` is all five, depth 1
`# One`, `# Four`); given the PDF's bookmarks it lists those instead, as
deep as asked (depth 3: the third-level bookmarks). The draft writes
`indexDepth` for every book with a note (2, or what the headings support
without bookmarks; without bookmarks 1 when depth 2 would list more than
200 sections, `MAX_CONTENTS`, decision 72: headings at one level for
everything, as some exports write them), and without bookmarks
`chapterLevel` with a note on which rule it used (`null` when the chapter
headings decide).

On the three test books without their PDF (no text, bookmarks or words):
book A 10 chapters and the front matter (the book has 16, plus its license
and thanks pages; chapters 3 and 10 and appendices A, B, D and E are set as
art with no heading, so their text stays in the chapter before), B 12 (of
18: the introduction, appendix D and the three indexes have no chapter
heading; marker merged some subtitles into the titles), C 2 appendices
and the front matter (of 4: its two main chapters have no chapter-like
heading, so its whole adventure is "Front Matter"; with the level rule it
would be 21). The level rule alone gave 117, 1109 and 21.

marker's heading levels don't follow the book (B writes 1,339 headings as
`#`). 5e-markdown's `relevelHeadings` (decision 72), run by
`repairMarkdown` when given `headingLevels: { words, bookmarks, meta }`,
gives each heading back its level: a heading that matches a PDF bookmark
takes the bookmark's level, every other heading found on its page is
placed by its printed size (and font) against the headings before it (one
level under a larger heading, beside one of the same size; level 1 is left
to the bookmarks' chapters; a stat block's name holds only its own
sections), and marker's `_meta.json` levels are used when there are no
words (its exports so far leave them null). A heading not printed as text
keeps its level; text is never changed and no heading added or removed.
On the test books every bookmarked heading gets its bookmark's level (A
173 of 173 matched, B 339, C 54; marker's levels agreed for 34, 48, 40),
and the level-1 headings are 11, 18 and 3 instead of 119, 1,339 and 20
(the books have 18, 17 and 4 top-level bookmarks). `convertBook` doesn't pass it yet: configs name heading levels in
their patterns (`"start": "^#### Name"`, variant `stop`s), drafted from
marker's levels, and re-levelled markdown misses them (A lost 9 creatures
built from others until the patterns allowed any level), an open
question for the maintainer.

The `Tagger` holds what the Python `tagger.py` kept in globals: the reference
names (`RefNames`, from the site data through `refNamesFromSite`, or
`tools/conversion/refnames.json`), the edition (a 2024 book links to
XPHB/XMM/XDMG first), and the book's own creatures as they are found.

### With no site data

A creator has no site checkout, so the converter falls back to
`convert/srd-data.json`: the SRD 5.1 and 5.2 names, base items, base
creatures and items (name and source only, all the gear reader needs), with
the CC-BY-4.0 attribution (`SRD_ATTRIBUTION` in `convert/srd.ts`).
`npm run srd:data -- <site data folder>` writes it from the entries the site
marks `srd` and `srd52`; don't edit it by hand. Build New Source uses it when
the site gives no names, and says so first in the converter's notes. The
scripts use it when there's no refnames.json or the config has no
`inputs.data`; `convert:check -- <book.json> --srd` leaves the site data out
on purpose and lists what then doesn't resolve.

The report's "Links not resolved" section lists the names the text marks as
a link that no reference data holds: a stat block's spells, and creature
names printed with a book's code. A name still plain in the finished records
counts; the book's own spells, which the last retag links once they're read,
don't. Base creatures a box can't find are needs.
Italic names in prose that no list holds stay italic without being listed:
the text can't tell those from emphasis.

## Drafting a book's config

Before converting, the creator needs a config: the book's title and source
id, its type, edition and levels, how printed page numbers relate to PDF
pages, where its spells, items and backgrounds start and end, and the
creatures built from other creatures. `draftBookConfig(input)`
(`draft-config.ts`, the port of the toolkit's `init_book.py`) guesses all of
it from the markdown, the PDF's text and bookmarks and its document
information, and returns `{ config, notes }`: the config in the shape the
toolkit's `book.json` has (`BookConfig`), and one note per guess (the
toolkit's `// CHECK` comments), each naming the field it is about, for Build
New Source to show. It reads no files: the caller passes the text in, and the
paths the config should name. Words that belong to one setting (titles of
people, location labels) are not in the code; none of the draft's guesses
needs one.

```powershell
npm run convert:draft -- path\to\book.md --pdftext book.pdf.txt --outline outline.json --pdfmeta pdfjs-meta.json --out draft.json --against book.json
```

reads the files (the raw export beside the markdown and its `_meta.json`, as
`init_book.py` does), prints the notes, writes the draft, and with
`--against` compares it with another config field by field: the same,
different with a note, or different without one. A setting either side
leaves out counts as its default (`BOOK_CONFIG_DEFAULTS`, from the toolkit's
`bookconfig.py`); settings the draft never makes (a book's colour, its URL,
the output file, Foundry's reference files) and paths (where the files are on
this machine) are counted apart. `npm run convert:pdf` writes
`pdfjs-meta.json` (title, author, creation date) with the other PDF files.

December 2026 (C6 of the port plan), fields compared after defaults, paths
apart:

| Book | TS draft vs `init_book.py`'s from the same files | TS draft vs the hand-checked config |
| --- | --- | --- |
| Book A (2014 adventure) | 33 of 33 the same | 19 the same, 10 differ with a note, 0 without; 13 settings the draft doesn't make |
| Book B (2024 bestiary) | 25 of 25 the same | 17 the same, 3 differ with a note, 0 without |
| Book C (short 2014 adventure) | 30 of 30 the same (also with the PDF read through pdf.js) | 23 the same, 2 differ with a note, 0 without |

### Checking a config

A config the creator edited can be wrong in ways the converter would only
trip over halfway: a misspelt setting is silently ignored, a source id with a
hyphen makes links that don't resolve. `checkBookConfig(raw)`
(`config-check.ts`, the port of the toolkit's `bookconfig.py`, decision 52)
checks it first and returns `{ config, errors, warnings }`, each problem as
`{ field, text }` for Build New Source to show beside the field:

- a required setting missing (`book.title`, `book.source`,
  `book.abbreviation`, `inputs.pdf` and `inputs.markdown`; the two inputs may
  be null, since the PDF is optional);
- an unknown setting, with the known one it probably meant ("book.sorce":
  did you mean "book.source"?; a top-level "spells": "sections.spells");
- a value the converter can't use: `book.source` not letters and digits,
  `book.type` not "adventure" or "book", `book.edition` not "classic" or
  "one", `book.published` not YYYY-MM-DD, a level range that starts after it
  ends, a value of the wrong kind for its setting (a list where a switch
  belongs), a text fix that isn't `[find, replace, count, reason]`, a box
  without a name or start pattern, or whose pattern doesn't compile, a
  variant group without a heading or base;
- warnings for what is probably wrong but harmless: a colour that isn't six
  hex digits, a level range or storyline on a book that isn't an adventure.

`config` is a copy with every default filled in and the derived ones as the
toolkit makes them (`book.full` is the title, `output.file`
"<first author>; <title>.json", `inputs.pdfText` beside the PDF,
`foundry.label` and `foundry.slug`). The settings table,
`BOOK_CONFIG_FIELDS`, is the toolkit's `FIELDS` (key, default, help), and
`BOOK_CONFIG_DEFAULTS` above comes from it. `convert:parity` checks the config
first and stops on its errors; `convert:draft` prints the check of the draft
and of the `--against` config. The three test books' hand-checked configs
pass with no errors and no warnings, and so do the TS drafts of all three;
the derived settings equal the toolkit's own `Book` on all three.

## Checking what a run kept

```powershell
npm run convert:check -- path\to\book.json
```

Converts the book, renders the brew as text (fluff included) and measures it
twice with `convert/coverage.ts`: against the markdown (what the converter
lost) and against the PDF text (what the markdown lost as well). Words are
compared in runs of five. Contents and index lines, page numbers, running
headers, image names, the 2014 legendary actions boilerplate and everything
from `sections.bookEnd` on don't count. At 95% and up a run is fine; below
that the lost passages of 10 words or more are listed, longest first, with
their pages; below 85% (on a source of 200 words or more) a creator has to
accept the loss, and the script exits 1. A passage over 100 words is always
listed. `--words` and `--pagesizes` default to `convert:pdf`'s files beside
the config. Build New Source measures each run the same way when its brew
lands and after each change, and holds a run below 85% at its save step until
the creator accepts.

Build New Source starts by drafting a config from the book (`draftBookConfig`;
without PDF bookmarks the markdown's headings stand in for them when it looks
for the spells, items and backgrounds sections), converts with it (its
sections, its boxes and its page offset), and keeps every list. Records,
prompts and lost passages all give printed pages: the prompt labels each PDF
page with its printed number, and the offset is kept with the converter's
records (`converted.pageOffset`). Each record is checked against the schema as a model's record is;
one that fails is taken out and its section asked with the reason. A section
sorted as spell, item or background is done when the converter made a record
of its heading's name. The converter's needs and warnings are shown with the
failed list. The `book` and `bookData` it lands are the converter's chapters
and contents. A section the
sort calls book text goes to the model only when the converter's book, rendered
with the records it embeds, holds less than 85% of its words. The model's
sections go into the one `bookData` where their outline section stands, in
place of the converter's copy (the chapter of the same name, else the first
section of that name in the chapter it falls in), so a section the converter
held only in part doesn't land twice. A
section sorted as creature, with a stat block the converter found, is
done only when it made a creature for each "Hit Points" line in the section.
Otherwise the section goes to the model, with a note naming the creatures
already made, and a reply that repeats one of those is no failure.

The converter also counts what the book says it has (`convert/expected.ts`):
"Casting Time" lines for spells, "Hit Points" (or "HP") with a number for
creatures, a short item-kind-and-rarity line for magic items, "Skill
Proficiencies" for backgrounds. A line no record of its kind holds is a need
with its pages. Spells and magic items the config names no section for are
read from the heading above their first such line to the end of the book. A
magic item outside a named items section is read on its own, from the heading
above its line to the next heading, unless the section already has one of
that name.

The drafted config's boxes (`suggestBoxes`) include a creature whose stat
block holds only what changes: a heading marked with an asterisk, and a note
below it, "Use the statistics of the noggin, with these modifications." The
box runs from the heading to the first line that isn't part of the stat
block, with that creature as its base. Its type line, fields, scores ("STR
and CON 16 (+3)") and entries become the copy's changes: an entry the base
has is replaced where it is, a new one goes in the section it's printed
under. A box's lines count as a creature read. A box with no heading after
it runs to the end of the text.

## Checking against the Python toolkit

```powershell
npm run convert:parity -- path\to\book.json path\to\python-output.json
```

`book.json` is a `tools/conversion` book config; the Python output is the brew
the toolkit wrote (or a dump of part of a run). The script converts with the
TS code and prints every field that differs, then one line per entity type:
how many records are identical, differ, are missing in the TS run or only in
it, or "not ported" for a type the TS converter doesn't produce yet. `--only`
narrows the check to some types (`monster`, `monsterFluff`, `spell`, `item`,
`magicvariant`, `background`, `backgroundFluff`, `table`, `book` or
`adventure`; comma separated); a Python stage dump that is one list of
records needs `--only` to say its type. Set `REFNAMES` to use a refnames.json
other than `tools/conversion/refnames.json`; build it with the toolkit's
`make_refnames.py` from a current site, since an old one has no 2024 names
and every 2024 link then differs.

`--words`, `--pdftext` and `--bookmarks` feed it the PDF as the app's reader
gives it. Write those three files with

```powershell
npm run convert:pdf -- path\to\book.pdf --out path\to\folder
```

which reads the PDF through 5e-markdown's `openPdf` on pdf.js, as Build New
Source does, and writes `pdfjs-words.json`, `pdfjs-outline.json`,
`pdfjs-text.txt` and `pdfjs-pages.json`, each page's size (it never
overwrites the toolkit's `outline.json` or `<pdf>.txt`). Ability scores a
2024 book's markdown lost are only read with `--words`; `--pagesizes
pdfjs-pages.json` gives the roll tables each page's width (without it they
take 612 points).

`--pytables tables.json` makes `--only table` compare the tables the TS reads
from `--words` with the toolkit's own readers on the same PDF, cell by cell
(the brews don't keep them). Write the file from `tools/conversion` with
pdfplumber (it takes about half a second a page):

```powershell
python -B -c "import json,sys,pdfgeom,pdfplumber; p=sys.argv[1]; n=len(pdfplumber.open(p).pages); json.dump({'dn': pdfgeom.dn_tables(p, range(1, n + 1), titled=True), 'roll': pdfgeom.roll_tables(p, range(1, n + 1), ocr=False)}, open(sys.argv[2], 'w'), ensure_ascii=False)" book.pdf tables.json
```

December 2026, against the Python run up to the same stage (creatures before
modification boxes, spells before items):

| Book | Creatures | Spells |
| --- | --- | --- |
| A 2014 adventure | 27 of 27 | 13 of 14: one spell finds a Wisdom save in a table cell Python left cut off (better, below) |
| A 2024 bestiary | 214 of 220: the other 6 differ only in page, where the TS page is right (below) | none in the book |
| A short 2014 adventure | 5 of 5 | 3 of 3 |

Against each book's finished Python brew (2026-12-16, C0 of the port plan;
words, bookmarks and text from `convert:pdf`, refnames built from the current
site). Every difference left belongs to a later unit of the port, named in
brackets:

| Book | Creatures | Spells | Not ported yet (records in the Python brew) |
| --- | --- | --- | --- |
| A 2014 adventure | 12 of 67 identical; 11 differ only in `hasFluff` (C5b), 4 only in `gear` (C4b); 40 missing: named NPCs and variants built from other creatures (C4a) | 12 of 14: the Wisdom save (better, below) and one link to a book item (C1) | monsterFluff 24, item 23, magicvariant 4, background 10, backgroundFluff 10, adventure text 17 sections |
| A 2024 bestiary | 37 of 222 identical; the others differ only in `hasFluff` (C5b), `gear` (C4b), a closing "ft." on telepathy (the toolkit's last pass over every creature, C4a) and the 6 pages (below); 2 missing: named creatures (C4a) | none in the book | monsterFluff 168, item 43, magicvariant 4, book text 18 sections |
| A short 2014 adventure | 1 of 7 identical; 3 differ only in `hasFluff` (C5b); 3 missing: named NPCs (C4a); 1 only in TS (below) | 3 of 3 | monsterFluff 3, item 1, adventure text 4 sections |

Items and magic variants (C1, same night):

| Book | Items | Magic variants | Spells now |
| --- | --- | --- | --- |
| A 2014 adventure | 22 of 23: the other has a non-ASCII letter inside an italic name (below) | 4 of 4 | 13 of 14 (the item link is in) |
| A 2024 bestiary | 43 of 43 (also with the PDF read through pdf.js) | 4 of 4 | none in the book |
| A short 2014 adventure | 1 of 1 | none in the book | 3 of 3 |

Backgrounds (C2, same night; only the 2014 adventure has them): 5 of 10
identical (the five variants), descriptions 10 of 10. The other five differ
only in their characteristics tables: the Python run reads them from where
the words sit on the PDF page, and adds the ones whose heading the markdown
lost; the TS reads them from the markdown until the roll tables from the PDF
(C3) are ported.

Roll tables from the PDF (C3, 2026-12-16; `roll-tables.ts`, words from
`convert:pdf`, the toolkit's `dn_tables`/`roll_tables` run on the same PDFs
with pdfplumber, without OCR):

| Book | Roll tables (`roll_tables`) | dN tables (`dn_tables`, titled) | Backgrounds |
| --- | --- | --- | --- |
| A 2014 adventure | 40 of 41 identical, 1611 of 1612 cells: the other is a range printed as three words, whose text the TS keeps (below); one d100 table's rows are page art (a `needs` line) | 24 of 29 identical, 398 of 408 cells: 9 are the TS following the book, 1 keeps a word of an introducing sentence the toolkit dropped (below) | 5 → 8 of 10; the other 2 differ only in rows where the TS follows the book (below); descriptions 10 of 10 |
| A 2024 bestiary | 1 of 1, 24 of 24 cells; its small-caps title read whole (below) | none in the book | none |
| A short 2014 adventure | none in the book | none | none |

Tables into the book text (C5c, same day; `book-tables.ts`), book sections
against the Python brews (`--only book`, words from `convert:pdf`):

| Book | Before | After | The tables |
| --- | --- | --- | --- |
| A 2014 adventure | 6 of 17 | 8 of 17 | every roll table where the brew has it, rows the same, but the d8 whose rows the TS reads as the book prints them (above); the d100 table printed as page art isn't placed (a `needs` line; the brew has it by OCR); two tables the markdown already had keep its empty second column label, as today's toolkit does (the older brew used the title) |
| A 2024 bestiary | 4 of 18 | 4 of 18 | its one table, which the markdown has, keeps the book's own column labels ("1d6", "Effect"), and its cut-off last row is completed from the PDF; the brew replaced it, labelled with the misread title |
| A short 2014 adventure | 2 of 4 | 2 of 4 | none in the book |

The sections still differing were C5b's (chapter openings the older brews
placed differently, older markdown), not tables: judged against the book
below.

Modification boxes and named NPCs (C4a, same night; `modifications.ts`: a
creature that "uses the game statistics of" another becomes a `_copy` with
`_mod`, the base read from the site's bestiary data passed as
`baseCreatures`; the config's `modifications` boxes and `variantSets`; the
toolkit's last "ft." pass over every creature):

| Book | Creatures |
| --- | --- |
| A 2014 adventure | 36 of 67 identical; the others differ only in `hasFluff` (C5b), `gear` and one armor class set from gear (C4b); one NPC keeps the title its introducing sentence gives it, which the Python brew dropped: that brew came from an older toolkit with a book-specific title list, and the current toolkit names it as the TS does |
| A 2024 bestiary | 39 of 222 identical; the others differ only in `hasFluff`, `gear`/`_gearText` and the 6 pages; 1 missing on purpose (below) |
| A short 2014 adventure | 4 of 7 identical; 3 differ only in `hasFluff` |

Gear (C4b, same night; `gear.ts`: the items a creature wears, wields or
carries, read from a 2024 "Gear" line, a "Special Equipment" trait, a named
NPC's sentence or a modification box, into site `gear` UIDs, book items
first; a `_copy` NPC's armor class from the armor it puts on; inputs
`siteItems` and `gear`):

| Book | Creatures |
| --- | --- |
| A 2014 adventure | 41 of 67 identical; 24 differ only in `hasFluff` (C5b); one lacks an item the book prints without its apostrophe, which the older Python run behind the brew matched and today's toolkit, like the TS, doesn't (decision 49) |
| A 2024 bestiary | 50 of 222 identical; the other 171 differ only in `hasFluff` and the 6 pages |
| A short 2014 adventure | 4 of 7 identical; 3 differ only in `hasFluff` |

The three cases both converters missed are now read (decision 49, 2026-12-16
day run; listed below as deliberate differences): an item name printed
without its apostrophe, the item before "and" and the next verb, and "X's
spellbook" as the edition's spellbook. On the three books (`--only
monster,book,head`, no `--words`) only the targeted case changed: book A's
creature with the apostrophe-less item now has the brew's `gear` (it still
differs there in ability scores, which need `--words`); creatures stay A
56 of 67, B 156 of 222, C 7 of 7, book sections A 6 of 17, B 4 of 18, C 2 of
4, and no other `gear` changed.

Book A's Python brew predates its config's page offset fix (every page 2
higher), so its run above uses the brew's offset. Reading the bestiary's PDF
through pdf.js instead of the toolkit's pdftotext text changes one creature:
a cut-off spell list is completed with the words of the heading after it
(fixed 2026-12-17: the completion of cut-off stat block entries,
`completeFromPdf`, didn't see the next section's heading in pdf.js's small
capitals; below).

Book text, creature descriptions and `hasFluff` (C5b, same night; built,
its check waits on a fresh Python run):

| Book | Creatures | Descriptions (monsterFluff) | Book text sections |
| --- | --- | --- | --- |
| A 2014 adventure | 65 of 67 (decision 49, and the older brew's NPC title) | 24 of 24 | 6 of 17 |
| A 2024 bestiary | 213 of 222 (the 6 pages, "There", 2 more descriptions found) | 149 of 168, 2 only in TS | 4 of 18 |
| A short 2014 adventure | 7 of 7, 1 only in TS (below) | 3 of 3, 1 only in TS | 2 of 4, 1 only in TS |

The section differences were roll tables the Python swaps in or places from
the PDF (C3, C5c: in since, table above) and chapter openings the older
Python brews placed differently (decision 51: judged against the book).

Every remaining section difference judged against the book's PDF page text
(C5b check, decision 51, 2026-12-16 day; `--only book,monsterFluff,monster`
with `--words`, then every type):

| Book | Book text sections | Descriptions (monsterFluff) | Creatures |
| --- | --- | --- | --- |
| A 2014 adventure | 8 → 5 of 17 identical | 24 of 24 | 66 of 67 (the NPC title, above) |
| A 2024 bestiary | 4 → 3 of 18 | 149 → 86 of 168, 2 → 10 only in TS | 213 → 205 of 222 |
| A short 2014 adventure | 2 of 4, 1 only in TS | 3 of 3, 1 only in TS | 7 of 7, 1 only in TS |

Fewer sections are identical because the TS now follows the book where the
TS and the older brews agreed and were both wrong. Section by section, every
difference left is one of these (the deliberate ones are in the list below):

- Chapter and location openings (A 10 sections, B 12, C 1): the heading a
  PDF bookmark adds goes where the page text puts the title, so a chapter's
  first paragraphs, its epigraph quote and a location's opening paragraph
  are in their own section; the older brews left them at the end of the
  section before, under a heading made of the chapter's title art, or (for a
  top-level bookmark they missed) in the chapter before. TS wrong before too
  (fixed, 5e-markdown `insertMissingHeadings`, below).
- Creature text (B 4 sections): a creature's description that marker set
  between its heading and its stat block is kept, where both left it out; a
  stat block marker set just before its own section's heading goes into that
  section. TS wrong before too (fixed).
- Table cells (B 3 sections, C 1): a cut-off cell is completed up to the
  next row and no further. TS wrong before too (fixed, 5e-markdown
  `recoverTruncatedCells`).
- Spells named in one italic run, linked one by one (A 3 sections, B 1).
- Roll tables (A 5 sections, B 1): read from the page (C3/C5c, listed
  above), an untitled one without a column label as printed; the one printed
  as page art is a `needs` line.
- Map labels and fused drop caps the brew's older markdown pipeline kept
  (A 2 sections; 5e-markdown repairs).
- The italic item name with an accented letter (A 1 section): now one name
  and linked to the book's item (fixed, below).
- A stat block read as a creature where the Python left text (C 1 section),
  the one-word NPC (B 1) and the NPC title (A 1): listed below and above.
- Both wrong before, the TS fixed 2026-12-17 (third night run): a labelled
  table printed in two column pairs (a timeline: label, text, label, text),
  which marker interleaved and cut to each entry's first line (A 1 section).
  It now reads as printed, one 2-column table of every entry in order, with
  no column labels (below). And one item's bookmark whose heading marker
  lost lands beside a neighbouring item in both (B 1 section).

Creature descriptions (B): 150 of 168 are the Python's once the stat block
the Python left inside 64 of them is taken out (a description never holds
its own stat block now). Of the other 18, 14 now hold the creature's own
text where the Python held the end of the creature before it; 2 lose a
chapter's opening the Python appended; 2 differ in a table's labels and a
spell list (above). Of the 10 only in the TS, 8 are creatures whose
description both had lost (2 of those open with a "Roleplaying Traits" or
"Combat Tactics" subsection, fixed by decision 54, below). 8 more creatures than before get `hasFluff`; the other
creature differences are the 6 pages (above). Every other type is unchanged
on all three books, but one book A background description that the Python
ran on into the license text at the book's end. The three TS files still
resolve with 5etools-rebuild's `resolveBooks` (A 17, B 18, C 5 chapters).

The finished file (`brew.ts`, `assembleBrew(result, config.book, { now,
today })`, 2026-12-16, third night run): `_meta` with the book's source, the book's or
adventure's index record and its `bookData`/`adventureData`, then the entity
arrays in the toolkit's order; `needs` (an adventure with no `book.level`)
and `notes` (no `book.published`: today's date) as the toolkit reports them.
`convert:parity --only head` (or `meta`) compares `_meta` without its two
dates and the index record. On all three books `_meta` is identical, and the
index record differs only in `contents`, which follows the book text
sections above. (For the bestiary the config needs the source, edition and
authors the Python brew was made with; its draft config has none of them.)
`--brew <file>` writes the TS run's finished file; the three books' files
pass the brew schema (5etools-rebuild `npm run brew:validate` against
5etools-utils: 3 of 3 valid, as are the Python brews).

Build New Source checks the finished file the same way before saving it
(decision 52): `checkBuiltBrew(brew, validator)` (`engine/audit/brew-check.ts`)
runs the audit engine's schema check (`createSchemaValidator`, Ajv set up as
the homebrew repo's CI) and groups its issues by record ("monster 3 (Ogre):
/monster/3/cr: …"), with the `_meta` and top-level issues apart. The app's
shared validator is `loadSchemaValidator()` (`lib/schema-validator-client.ts`).
On the three books' TS files (2026-12-16, against 5etools-utils' brew
schemas) it finds no issue.

Every type again after the decisions built on 2026-12-16 (2026-12-17 night
run; words, page sizes and, for book A, bookmarks and text from
`convert:pdf`; book A at the brew's page offset; the bestiary with the
source, edition and authors its brew was made with). This is the baseline
the next nights compare with:

| Book | Creatures | Descriptions | Spells | Items | Magic variants | Backgrounds | Book sections |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A 2014 adventure | 55 of 67 | 21 of 24, 5 only in TS | 13 of 14 | 21 of 23 | 4 of 4 | 8 of 10 (descriptions 10 of 10) | 2 of 17; 1 of 17 after the second run's dice change (below) |
| A 2024 bestiary | 182 of 222, 1 only in TS (186 with pdf.js's text, second run; after its dice change 171, 175 with pdf.js's text: below) | 11 of 168, 31 only in TS | 1 only in TS | 38 of 43, 1 only in TS; after the second run's type-line fixes 21 of 43, 3 missing in TS (now magic variants), 1 only in TS (below) | 3 of 4; after the fixes 1 of 4, 3 only in TS (below) | none | 2 of 18 |
| A short 2014 adventure | 6 of 7, 1 only in TS | 2 of 3, 2 only in TS | 2 of 3 | 1 of 1 | none | none | 2 of 4, 1 only in TS |

Every difference is listed below or above: spell links that show the book's
words (decisions 58 and 66), `hasFluff` and descriptions from a creature's
own subsections (decisions 54, 63 and 65), spells named in one italic run,
the NPC title, the 6 pages, blank paragraphs, the spell range and the
records the TS reads that the Python run missed (below). With the change-list
boxes its draft suggests (decision 69), the bestiary also gets its two
creatures written as changes to another; its hand-checked config predates
them. Found and fixed the same night: a run-in heading with nothing after it
(a spell's italic "When you cast this spell, …" line) was dropped with its
text, since blank paragraphs were dropped (book C, 1 spell); and a bookmark
whose page lost its text in the markdown, its stat block on the next page,
started its section at the stat block, so its description fell into the
section before (5e-markdown `insertMissingHeadings`; bestiary, 2 sections:
one creature gets its description back). Also fixed: two creatures on one
page that marker set in the other order from the outline's; the second
bookmark's search for its description started after the first's line, below
its own stat block, so it found none (bestiary: one more description, with
the PDF's text read by pdf.js, as Build New Source reads it; the toolkit's
pdftotext text puts that page's lines in another order). With pdf.js text the
bestiary's creatures are 186 of 222 (182 with pdftotext's): a spell list a
break cut off (no full stop) was completed from pdf.js's text with the next
section's heading and the first entry's name ("… Light Bonus acTions Lamp
Step.", made up). pdf.js reads a heading set in small capitals in odd letter
cases and puts no blank line before it, and the check for a section heading
in the added words matched only "Actions" as printed. It now ignores letter
case, except that a heading word written all in lowercase is still prose
(`convert/repair.ts` `completeFromPdf`; fixed 2026-12-17, second night run,
tests in `convert-repair.test.ts`; the other books and the bestiary with
pdftotext's text are unchanged).
And with pdf.js's text an item whose heading, type line and description
marker lost (its rules text kept, on the same page as the item before) got
its heading straight under the item before's heading, so the item before was
named after it and lost: its first kept line ("You gain a +1 bonus to attack
and damage rolls made with", made up) is printed word for word on other
pages, and such a line was taken for a running header. A long line of prose
other pages repeat now places the heading when nothing else did, on the
title's own page only (5e-markdown `insertMissingHeadings`; same night). The
bestiary's item before is now itself, without the lost item's text, which the
Python run put into it (listed below); the lost item has its own section in
the book text but no item record, as its type line is gone. Items stay 38 of
43; the other books and pdftotext's text are unchanged.
And a bookmark anchored at a heading of its title on a later page (a map's
label) after its own children's headings, or not anchored because that label
was out of reach and counted as "already there": its heading now goes at its
page's first line, with the page's opening quote, before its first child; the
label stays (5e-markdown `insertMissingHeadings`; the 2014 adventure: 4
locations, one of which was missing from the contents). Placing the page's
opening with the page text first for bookmarks with children moved the
opening paragraphs and quotes of 19 chapters and locations of the 2014
adventure out of the section before into their own, as their pages print
them; its book sections identical to the brew go 4 → 2 of 17 (the brew had
two chapter openings in the chapter before).

Where the TS code deliberately differs from the Python:
- Blank paragraphs and list items (a page marker or picture line that left
  nothing) are dropped, where the Python kept `""` entries (bestiary: 5
  items, 1 magic variant). A named block with nothing after its name keeps
  its blank body, as the Python does, so its name stays.
- Attunement printed with capitals, "(Requires Attunement)" or "(Requires
  Attunement by a Monk)", as 2024 books print it: `reqAttune` is `true` or
  "by a Monk", where the Python kept the parenthesis ("(Requires Attunement",
  which the page then shows), and a class or spellcaster named there is tagged
  in `reqAttuneTags` whatever its case. The classes tagged now include those
  without spells (barbarian, fighter, monk, rogue), as the site's own items
  tag them; the Python listed only spellcasting classes. Bestiary: 17 items
  and 2 magic variants (`reqAttune`), 5 of them also `reqAttuneTags`; its
  brew still passes the schema (`brew:validate`, 0 of 467 records). Fixed
  2026-12-17 (second night run), `convert/items.ts`, test in
  `convert-items.test.ts`.
- Type lines the Python read as "not mapped" and made wondrous items:
  "Armor (any)" and "Weapon (any)" are magic variants of any armor or any
  weapon, as "Weapon (any sword)" already was; "Wonderous Item" is a wondrous
  item without the warning; "Weapons (shortsword)" takes the shortsword as its
  base item. A variant keeps its attunement tags (`inherits.reqAttuneTags`, as
  the site's variants do). Bestiary: 3 items are magic variants instead, 1
  item gets its base item. Left as they were (wondrous, with the warning),
  waiting on decision 84: a type line naming a kind of base item without
  "any" ("Armor (light)") or two base items ("Weapon (mace or flail)",
  made up). Fixed 2026-12-17 (second night run), `convert/items.ts`, tests in
  `convert-items.test.ts`; the three brews pass the schema (0 of 645 records).
- A stat block just before a group's heading named for it in the plural
  (the "Bog Imp" block, then "# Bog Imps" over its kin, made up) opens that
  group's section, as a block before its own name's heading already did;
  it was left at the end of the section before, whose creature then had no
  description (two blocks in one section). Found on book D (below); A, B and
  C unchanged. `convert/book.ts` `buildChapter`, test in
  `convert-chapters.test.ts`.
- Dice that restore hit points ("regains 10 (3d6) hit points", "5 (1d10)
  Temporary Hit Points") or count things ("6 (2d6) days", "3 (1d6) bog
  imps", "7 (2d6) gold pieces") are tagged `{@dice}`, as the site's own data
  tags them (48 of 49 hit-point rolls in its 2014 bestiaries); the Python
  tagged every "N (XdY)" `{@damage}`. "N (XdY)" stays damage before a damage
  type, "damage", or a joining word ("plus", "and", "to"…). Hit points:
  bestiary 18 places (10 creatures), the 2014 adventure 1, the short
  adventure 2; counts: the 2014 adventure 40 (book sections 2 → 1 of 17
  identical), bestiary 3 (1 creature), short adventure 2, book D 5. Every
  change checked by hand to be a count or a hit-point roll. Bestiary
  creatures with pdf.js's text 186 → 175 of 222 (pdftotext 182 → 171).
  `convert/tagger.ts`, tests in `convert-book.test.ts` (2026-12-17, second
  night run).
- An item whose own heading and type line marker lost, its rules text kept
  after the item before on the same page: with pdf.js's text the TS gives it
  its own section and leaves the item before as printed; the Python run (with
  pdftotext's text, which lists that page's titles apart from its text) kept
  the lost item's text, and a weapon bonus read from it, in the item before
  (bestiary, 1 item).
- "**Range**: 120 feet", the colon outside the bold, is read as the range;
  the Python left the range special and the line as an entry (book C, 1
  spell).
- Records the Python run missed: a bestiary creature whose stat block it
  didn't read (its heading in the PDF's outline), a book spell and an item
  printed outside the config's spell and item sections.
- Table cells cut inside a hyphenated word, where marker leaves a U+0002
  control character for the hyphen ("If you are re\u0002", made up), are
  completed from the PDF's text and the word joined ("reduced to 0 hit points
  …"); a word marker split over a cell's two lines ("voic\u0002 es") is
  joined without the PDF. When the line after the hyphen is another column's
  (the joined word appears nowhere else in the PDF and its second half does),
  or the cell isn't found in the PDF text, the cell keeps the hyphen the book
  prints. The Python kept the control character, which the page shows as a
  box or nothing, and the cut-off text. Bestiary 13 cells in its roll tables
  (12 now whole with pdf.js's text, 11 with pdftotext's, whose column order
  breaks one; the last keeps "crea-": its key has a space before a full stop
  the PDF doesn't), the 2014 adventure 1. 5e-markdown `recoverTruncatedCells`
  and `joinBreakHyphens`, tests in its `repairs.test.ts`.
- A table cell's next line that marker set as a row of its own, its label
  cells empty ("| | the old mill washes away. |" under "| Year 12 | The river
  floods the lower town and the |", made up), is joined to the row above when
  the PDF text runs on from one to the other and the line continues a
  sentence (lower case, after a word or comma); then the cell is completed as
  usual. A table whose header row is completed that way (it ran on as a
  sentence in the PDF, so the book printed no column labels and marker made
  the first row the header) gets an empty header, and the TS table has no
  `colLabels`; an empty header over numbered rows still gets its die header.
  The Python made the first entry the column labels and kept the half rows.
  The 2014 adventure's timeline: 30 entries as printed, where the TS had 29
  rows and a label row and the Python 4 columns of first lines. 5e-markdown
  `recoverTruncatedCells`; manager `convert/table.ts` (`mdTable` no longer
  takes "| | |" for a separator), tests in `convert-book.test.ts`. Numbers on
  A, B and C unchanged (both differ from the brews already); the three brews
  pass the schema (0 of 645 records).

- A line that starts with a page marker is on that marker's page. Python gave
  it the previous page, so a creature whose heading opens a page got the page
  before (a heading on page 279 got 278).
- Spell tags (savingThrow, damageInflict, …) read the At Higher Levels text
  too.
- A bare "name XX" superscript reference keeps the words before it (Python dropped them).
- Cut-off table cells are completed in the markdown, before parsing, so every
  entity type and the notes app get them.
- An italic name that marker split around a letter outside ASCII
  ("*Crown of Ostm*ä*r*", made up) is one italic name again (5e-markdown
  `joinSplitItalics`), so a book item of that name is linked; the Python run
  left the last run as raw asterisks, which print as asterisks.
- Headings from PDF bookmarks, with the page text (5e-markdown
  `insertMissingHeadings`, fed `pdfText` by `convertBook`): a bookmark marker
  has no heading for goes before the first paragraph printed after its title
  on its page (or the next page, when the bookmark points at art), with a
  quote and attribution printed after the title that marker set just before
  that paragraph; a line already holding the title (a heading whose line page
  was off, or the title as plain text) becomes the heading instead of a
  second one; a heading marker set after its section, with nothing under it
  before the next bookmark's heading, moves up to the section's first
  paragraph. A heading never goes before the bookmark before it, and a
  same-title heading elsewhere (a map's label) no longer stops one being
  added. The toolkit (and the TS before) put the heading before the first
  heading on the page (often the chapter's own title, so the section landed
  in the chapter before) or before any paragraph starting with the title
  anywhere in the book ("Ashford Manor can house …", made up).
- A top-level bookmark is a chapter even where the older brew missed it
  (book C has one more chapter than its brew, as the PDF's outline has).
- A 2024 creature whose stat block lost its own name line, with its
  description and lore between the heading and the block, keeps that text in
  the book: the block is embedded under the heading and only its own lines
  are left out (`CreatureSpan.lore`). The toolkit replaced everything from
  the heading to the block's end, so the description was lost (book B: 8
  creatures get one now). A stat block marker set just before the heading of its own
  section moves into that section, so the creature's description is its own,
  not the one before it.
- A creature's description (monsterFluff) leaves out its stat block at any
  depth; the toolkit removed it only at the top of the section, so 64 of book
  B's descriptions held the block again inside their last subsection.
- Cut-off table cells stop at the next row: at any of its cells (a label row
  isn't run into the first row, "Required Size" + "Common", made up), and
  words after the last full sentence before the next row are left to it (a
  row label marker lost). Up to the next row, a number inside a sentence ("your
  Speed is 0 until …") no longer ends the cell; only one after a full stop
  does. The toolkit's completion added the next row's number and name to 30
  cells of book B (and the TS's did too).
- Spells named in one italic run ("*rope trick, tiny hut*", made up as
  such) are linked one by one, as today's toolkit does (the older brews kept
  one italic run).
- A spell link whose site name differs from the book's words, case aside,
  shows the book's words (decision 58): `{@spell <site name>|<source>|<book's
  words>}`, the source empty for the default (PHB). That is the SRD name of a
  spell the site names after its inventor ("acid arrow", "arcane hand"), in
  running text and in stat block spell lists; the toolkit's link showed the
  site's name. Book A: 5 of 660 spell links (2 creatures' spell lists and 3
  in book text), B: 4 of 379 (3 creatures), C: none of 9; creatures
  identical to the Python brews A 66 → 64 of 67, B 204 → 203 of 222, every
  other type unchanged. Item and creature links already show the book's
  words when they differ (a plural, a name without its "s").
- An untitled roll table's second column has no label, as the book prints
  none; the older brew repeated the table's title there.
- "There is a rat in …" makes no named NPC: a one-word name that is a
  pronoun or "there"/"here" is skipped. The Python run made a copy of a rat
  named "There".
- A variant set whose base creature isn't found is a `needs` line and is
  skipped; the Python run stopped with an error.
- The config draft notes four fields `init_book.py` writes without a CHECK
  comment, because the hand-checked configs changed them: the abbreviation,
  the book's text fixes, the Foundry label, and the variant groups when none
  was found. The config itself is the same as the Python's.
- Gear (decision 49): an item name printed without its apostrophe
  ("travelers cloak") matches the item, since books drop them and the name is
  otherwise exact; the Python run listed it as "not an item".
- Gear: "wears chain mail and wields a longsword" gives both items. The
  Python read "chain mail and" as one name and lost it, because the "and"
  before the next verb stayed on the first phrase.
- Gear: "X's spellbook" adds the spellbook the item index finds, the book's
  own first, then the edition's core books, where the Python always added the
  2014 one (and none when a book had its own). The site has no 2024 spellbook
  item today (the 2024 wizard lists its spellbook as equipment, not an item),
  so a 2024 book still gets the 2014 one until the site adds one.
- No location box (decision 50): the toolkit turned a paragraph opening with
  one setting's labels ("Region: … Terrain: …") into a hanging list, from a
  label list in its code; the TS keeps it as an ordinary paragraph, or the
  inset the markdown marks it as. The toolkit's recipe boxes
  (`recipe_entries`, never called by its pipeline) aren't ported either.
- The config check lists every problem, where the toolkit stopped at the
  first; it also checks values the toolkit only described (edition, dates,
  level ranges, the shapes of fixes, boxes and variant groups) and suggests
  the setting a misspelt key meant.
- A stat block the Python run left as book text (its ability scores are page
  art) is read as a creature, without ability scores, and the report's `needs`
  says so. The creator fills in six numbers instead of retyping the block.
- dN tables whose row numbers sit level with their rows' first lines give each
  line to the number at or above it. The toolkit took the nearest number, so a
  three-line row's last line went to the next row ("… is something" / "the
  kingdom needs. As a noble …", made up); the brew's cut-off cell repair then
  completed the first row but left the fragment at the start of the second.
  Book A: 3 tables, 8 cells, every one now as the book prints it.
- dN tables: a word the reader split where the type changes ("Peace" in bold,
  its full stop in roman) is one word again when the two touch, so the row
  reads "Peace." as printed (the toolkit's had a lead-in "Name ." once in book A).
  (pdf.js splits words at every font change; the toolkit's dN reader joined
  letters regardless of font.)
- A roll range printed as three words ("7", "–", "8") keeps its row's text;
  the toolkit read the dash as prose beside the table and dropped the row.
- An untitled table's heading set in small caps is read whole, capitals from
  the larger letters ("Fallen Tower Omens", made up, where the toolkit
  read only the capitals, "f t o"): the heading's lines are grouped by baseline, not by top.
- A roll table the book text already has, with a row the markdown cut short
  (it stops where the PDF's row goes on), gets that row from the PDF; the
  toolkit counted it as the same table and left the row cut.
- A roll table whose rows are page art is a `needs` line, wherever it would
  go; without its rows the toolkit's placing (with OCR off) took it for an
  entity's table and skipped it silently.
- A dN row's words come from pdf.js runs, whose word positions inside a run
  are spread evenly; once in book A that keeps a word ("the") the toolkit's
  per-letter positions put outside the table. That row starts with the
  table's introducing sentence in both; in the book text the roll table,
  which reads the row right, replaces it.
- A top-level section starts at its bookmark's own line (decision 54), not
  at every heading of the bookmark's title: a chapter's "Combat Tactics"
  bookmarked once no longer makes each creature's "Combat Tactics" a
  top-level section (which cut the creature's description short there), nor
  a location's third-level "Overview" or "Developments", a map label that
  repeats a location's name, or an adventure hook titled like a creature.
  The fix-ups (a bookmark on a stat block's name, a bookmark anchored to a
  longer heading) are under "Chapters and sections" above.
- A stat block marker set just before the heading of its own subsection
  goes into it, as it already did for a top-level section; the toolkit left
  it at the end of the subsection before, where it took that neighbour's
  text as its description.
- A creature whose section also holds a variant under the variant's own
  heading has a description (its text up to the variant); the toolkit gave
  none, since the section held two stat blocks.
- The contents' `index` counts every title before a header in its chapter,
  at any depth, as the site does when it follows the link; the toolkit
  counted only top-level sections, so a header repeated deeper in the
  chapter could link to the wrong place.
- Without bookmarks, the chapters come from the markdown's headings; the
  toolkit needed the PDF's outline and made one section without it.

Sections by the bookmark's line (decision 54, 2026-12-16 day; every type,
with `--words`; "before" is the same code with the title rule):

| Book | Book text sections | Descriptions (monsterFluff) | Creatures |
| --- | --- | --- | --- |
| A 2014 adventure | 5 of 17 identical, before and after (4 sections change) | 24 of 24, 4 more only in TS | 64 → 60 of 67 (`hasFluff` on the 4) |
| A 2024 bestiary | 3 of 18, before and after (10 sections change) | 86 → 55 of 168 (150 → 70 setting aside the Python's stat block in the description), 10 → 20 only in TS, 2 missing | 204 → 194 of 222 (`hasFluff` on 12) |
| A short 2014 adventure | 2 of 4, 1 only in TS (1 section changes) | 3 of 3, 1 only in TS | 7 of 7, 1 only in TS |

Every changed section was judged against the PDF's outline and page text,
and the TS follows the book in each (listed below as deliberate). Book A: a
location's "Overview", "Area Details" and "Developments" (third-level
bookmarks) are its subsections, not top-level sections of the chapter; map
labels set under a heading that repeats the location's name stay inside the
location; four legendary creatures' stat blocks that marker set before
their headings go into their own subsections, so they get descriptions
(three their own text, one an epigraph). Book C: a place named again in the
conclusion is the conclusion's subsection. Book B: 73 descriptions gain the
creature's own subsections (42 added at the end, 31 with their text
regrouped where the title rule had cut the creature in pieces); headings in
a chapter's introduction that repeat a creature's name (an adventure hook)
stay there; creatures bookmarked under a group get their description from
their own subsection (10 more than before, with the variant rule), but
without the subsections that follow it,
which the book text's two levels made its siblings (nested since decision 64, below).
The two descriptions only the Python has were wrong in both: a creature
whose name marker broke ("…of the faith. Knight Rider", made up as such) and
its neighbour, interleaved. Both wrong, left: a group bookmark whose title
marker lost, anchored to its first member's stat block by the start of its
title; and a creature whose bookmark is on its stat block and whose
description heading carries a label before the name.

Nesting at third-level bookmarks, a section per bookmarked stat block, and
spell links in British spelling (decisions 64-66, 2026-12-16 day; same runs
as above, `--words` and page sizes; "before" is the code just before):

| Book | Book text sections | Descriptions (monsterFluff) | Creatures | Contents entries (depth 2; depth 3) |
| --- | --- | --- | --- | --- |
| A 2014 adventure | 5 → 4 of 17 (the NPC appendix now has a section per NPC) | 24 → 21 of 24, 4 → 5 only in TS | 60 → 55 of 67 (mage armour's words, `hasFluff`) | 119 → 127; 595 |
| A 2024 bestiary | 2 of 18, before and after | 55 → 17 of 168, 20 → 28 only in TS, 2 → 4 missing | 193 → 183 of 222 (`hasFluff`) | 223 → 273; 1175 |
| A short 2014 adventure | 2 of 4, 1 only in TS | 3 → 2 of 3, 1 → 2 only in TS | 7 → 6 of 7 (`hasFluff`) | 18 → 18; 80 |

The descriptions differ from the Python's because a creature bookmarked
under a group now holds its own subsections (study, tactics, harvest), as
the outline nests them. New sections: book A's five NPCs and five
backgrounds, bestiary appendix E's 47 magic items and its faction NPCs,
seven creatures whose title marker lost (now given a heading before their
description from the page text: six in the bestiary, one in the short
adventure). Spell links: 12 "mage armour" links in book A now show the
book's words, and 8 spells in two italic lists that "mage armour" kept
from linking now link. Still off, from the markdown: a creature whose
description's first paragraph marker dropped and whose title is art (its
section opens at its block, its text stays in the creature before), and
stat blocks marker set out of the book's order (a group's second member
before its first), whose descriptions land beside the wrong block.

Creatures written as changes to another (decision 69, 2026-12-16 evening;
`modifications.ts` `readChangeList`, `draftChangeList`). A box whose text is
a change list, "Replace the Giant Rat's Pack Tactics trait with the Cold
Blood trait, and replace its Bite action with Frost Bite" (made up; also
"Remove its …", "Add …", "It has the following additional trait"), is a
`_copy` of the creature it names (the book's own creature of that name
first, then the site's) with the named entries replaced (`replaceArr`, in
the base's own section, under the base's own name: "Pack Tactic" finds
"Pack Tactics"), removed (`removeArr`) or added (`appendArr`, in the section
the change names, else the one its text says: "this bonus action"), the
new entries read from the bold lead-ins after the changes, up to the next
heading or image, as a stat block's are (`parseBody`). The embed takes the
box's place, with the creature's own heading when it stands right above the
changes, so its description is the text of the section that holds it, as a
stat block's is. The draft suggests such a box for a change sentence under
a heading (named for the heading, starting at as much of the sentence as
no other line starts with) with a note. Contents at depth 3 list only the
third-level bookmarks' subsections (decision 71). Same runs as above,
"before" the brews of the 63-68 build:

| Book | Creatures | Descriptions (monsterFluff) | Contents entries (depth 2; depth 3) |
| --- | --- | --- | --- |
| A 2014 adventure | 67, unchanged | 29, unchanged | 127; 595 → 213 (86 third-level bookmarks) |
| A 2024 bestiary | 221 → 223: its two leech variants, each a copy of the group's first leech with a trait and two bonus actions replaced, checked field by field against the page text | 192 → 194: the variants' own; the first leech's no longer runs on through the variants' text | 273; 1175 → 364 (91 of 92 third-level bookmarks: the one missed is a stat block marker set out of the book's order, above) |
| A short 2014 adventure | 8, unchanged | 5, unchanged | 18; 80 → 55 (37) |

Without the PDF the contents are as before (A 134, B 1,070 → 1,068 at
depth 2: the two variants' repeated headings are now their embeds, C 11);
the draft gives B depth 1 (2 would list 1,303 sections).

## Next

The maintainer answered decisions 48-52 on 2026-12-16 (5etools-rebuild
RENDERER-PROGRESS.md). Done since: the three gear fixes (49), the location
box and recipe code removed (50), the config check and the finished brew's
schema check as engine functions (52). The port plan's order now
(`docs/superpowers/plans/2026-12-16-converter-port.md`): the book text's remaining section differences judged against
the book itself, not a fresh Python run (C5b).
C5b's check is done (above); the two-column labelled table both read
wrong is read as printed (2026-12-17, third night run). Decisions 54 and 63-66 are built (sections
by the bookmark's line and nested at the third level, a section per
bookmarked stat block, chapters from chapter-like headings without a PDF,
British spellings in spell links), and 69, 71 and 72 (creatures written as
changes to another, depth 3 by the bookmarks, the draft's depth 1 for
headings at one level). A notes app's
copy of 5e-markdown is behind (headings, cell repair, split
italics) until it is synced. (The completion that ran past a sentence into
the next heading with pdf.js text was `completeFromPdf` and is fixed,
2026-12-17.) Then the intake view (`/files/import`): markdown and optional
PDF → config form (showing `checkBookConfig`'s errors and warnings per
field) → convert → report → `checkBuiltBrew` on the finished file → brew in
the working folder.

Both outputs, end to end (2026-12-17, second night run): the bestiary's TS
brew (pdf.js text, as Build New Source reads it) exported to Foundry by the
renderer's exporter and compared with the publisher's own Foundry module of
the same book (`foundry:compare --pack <module>.monsters --pack
<module>.items --rules 2024`), beside the Python run's brew through the same
exporter:

| Brew | Creatures: fields agree, identical | Items: fields agree, identical |
| --- | --- | --- |
| Python run | 93.9%, 7 of 219 | 72.2%, 0 of 47 |
| TS | 93.9%, 7 of 220 | 74.0%, 0 of 48 |

The item gain is tonight's type-line fixes (item type 8 → 4 documents
differing, properties 5 → 3, base type 3 → 1). The 7 attunement differences
left are items the book prints as requiring attunement and the module
doesn't mark.

A book with no hand-checked config and no Python run (2026-12-17, second
night run), as a creator would bring it: book D, a short 2014 adventure (48
pages, 66 bookmarks). `convert:pdf`, then `convert:draft` (14 notes, the
config check 0 errors), then the converter on the draft as written: every
stat block read (11 of 11), every spell (10 of 10), descriptions for 5
creatures, the brew passes the schema (0 of 28 records) and the renderer's
audit has nothing to say about it. Found: the group heading above (fixed);
a contents entry whose words marker ran together ("theEmpress"), the
bookmark spelling them apart (1 case in the four books: left, clean-markdown
rule); a creature's section that ends with a page of general rules the
reading order put before the next group's heading, which its description
then includes (layout; left). The draft guessed "book" for an adventure (its
note asks the creator).

Book E, a 16-page homebrew supplement made with an online layout tool (no
bookmarks, no stat blocks, mostly roll tables), went through the same path:
the draft suggested a creature written as changes to another (decision 69)
for a design note that starts "Add more variety to the …" and mentions a
"skill challenge" forty words on; the converter then reported a base
creature it couldn't find. A change list now names a statistic in its own
first clause ("Replace the Giant Rat's Pack Tactics trait with …"); the
bestiary's two change lists are still found (`convert/draft-config.ts`
`suggestBoxes`, test in `convert-draft.test.ts`). Its title came out with
every letter doubled, as the PDF's own text has it (the tool draws the title
twice): left, the creator's own markdown wouldn't have it.

Open since the 2026-12-17 baseline (above), both converters wrong: a
bestiary heading that marker started with the end of the paragraph before
(a word hyphenated across the break: "guard-" then "# ians of the marsh.
Mire Knight", made up) names a creature after the
whole line; one case in the six marker books on hand, so left under the
clean-markdown rule (decision 70) unless more turn up. And the same section's
description and stat block that marker set out of order (a known case).
Also open (2026-12-17, second run), both converters: a bestiary creature
whose stat block's name, type line and AC/HP line marker lost over a picture
(its ability table and the rest kept) isn't read; the PDF's text has the
lost lines, so they could be restored from it. One case in the six marker
books (one more creature's whole stat block is page art), so left for now;
the comparison with the publisher's Foundry module lists both as missing.
