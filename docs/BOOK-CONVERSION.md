# Book conversion

> **Direction (2026-12-24).** A model translates every record's text into
> 5etools JSON and Foundry. Code gives it the schema, guides and examples, and
> checks its answers.
>
> **The one measure (2026-12-24).** After the model pass, can a player and a
> GM use it in Foundry and get what the text says? Each record is graded against
> its own text: *right* (works as written), *minor* (usable, something small by
> hand, no wrong result) or *wrong* (a wrong result, or the main power missing).
>
> **Two anti-patterns. Neither is a goal or a score.**
>
> 1. *How much prose code converted* (gap counts, sentences read, buttons made).
>    It rewards more patterns, not better items. It gave us a spell limited to
>    once a day because its text says "until the next dawn", when only a failed
>    casting stops it; a loose "Use" button paying the charge an attack should
>    pay; and single rules that changed over 1,000 items at once.
> 2. *Matching published Foundry content* (identical documents, fields that
>    agree). Those modules leave recovery blank, give clothes a "Use" that does
>    nothing and skip light. A model was marked down for filling in uses the
>    text states, because the module had none.
>
> **Before starting a unit,** write one line in the run log: what will a player or
> GM notice in Foundry? No answer, no unit.
>
> **Planned, not now: trim the phrase readers.** The maintainer decided on 2026-12-24 to cut
> them to what is realistic. Don't start until they say so.
>
> - *Keep:* structured fields and tags, and fixes with only one right answer.
> - *Cut:* what reads meaning from sentences. In the rebuild that is most of
>   `src/foundry/read/item-*.ts` and `dnd5e/item-text.ts`, with their tests (about
>   6,000 lines of code); in the manager, the same kind of reading in
>   `src/lib/engine/convert/`.
> - *How to choose:* units 2 and 3 show which readings make the model's result
>   better. One that doesn't is cut. Compare graded results before and after.
>
> The units are at the top of the nightly queue in the rebuild's
> RENDERER-PROGRESS.md. The converter below is frozen: it may do less, never more.
> Magic items (2026-12-24), and spells, backgrounds and creatures (2026-12-28), are
> done in Build New Source: code finds them, the model writes them.

This is the first step of the app's creator goal (see the README): a creator's
own book, as Markdown and optionally its PDF, becomes homebrew JSON. That JSON
is the one copy they edit. Markdown, HTML and Foundry are exported from it, so
they publish and maintain their content without the data entry.

## Where the code lives

| Part | Where | What |
| --- | --- | --- |
| Markdown format, repairs, pages, PDF reading | `5e-markdown` (its own repo, next to this one), synced into `src/lib/engine/markdown/` | Shared with a notes app, which writes the same markdown for notes |
| Converter | `src/lib/engine/convert/` | Pure functions: markdown in, entities out |

The notes app makes markdown and nothing else; it never writes homebrew JSON.
The manager's converter reads markdown from the notes app, from marker run by
hand, or from any other source that follows the format in 5e-markdown's
`src/format.ts`.

## The converter

`convertBook(input)` runs:

1. `repairMarkdown(markdown, { profile: 'convert' })` (5e-markdown): dingbat
   bullets, map numbers, side-by-side and page-split roll tables, stat block
   and spell labels, glued entries, and a paragraph's last words marker set
   at the start of the heading after it ("in your" then "#### mind. Golem
   Names", made up) put back on the paragraph (`headingTails`; only when the
   paragraph stops mid-sentence and the words start lower case), and a dash
   between numbers marker set apart from its bold or italic run ("**Frost
   Breath (Recharge 5***–***6).**") put back in it (`joinSplitDashes`), so
   the entry's name doesn't stop at the dash. A name whose italics stop
   inside its last word ("*Moth Lanter*n", made up) gets its letters back
   when the book has a heading of the whole name and none of the cut one
   (`joinCutItalics`), and a footnote's asterisk marker set inside its text's
   italics (`*\*At your option …*`) goes in front of them (`footnoteMarks`).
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
   first paragraph printed after the title). Under a heading added this way
   an item's type line can be lost too (a picture in place of its name and
   type line): when the PDF prints one right under that name, it is put back
   (`restoreTypeLines`), so the item is found. Without bookmarks (no PDF), the
   markdown's own headings stand in for them (below).
6. Creatures: every stat block in the book (2014 and 2024 layouts,
   `statblock.ts`), with what the markdown lost read from the PDF: a 2024
   block's type line and CR from the page text, ability scores (and 2024
   saves) from where the words sit on the page (`geometry.ts`), and text a
   break cut off (`repair.ts`). The creature names become link targets.
   A challenge rating printed as a dash (a summoned creature's, in either
   layout) leaves `cr` out, as the site does for such creatures, with no
   warning. A table row that names Armor Class with no value after it (an
   adventure's table of terms: "| Armor Class | AC | A measure of …") isn't
   taken for a stat block.
7. Each section the config names, parsed into entities: spells first. A
   spell's level line is 2014's ("*3rd-level
   abjuration*") or 2024's ("*Level 3 Abjuration (Cleric, Wizard)*", which
   also gives its classes). Text a break cut off in a spell is completed from
   the PDF text. Then the magic items' places (`items.ts`; "Magic items"
   below). Then backgrounds (`backgrounds.ts`): skill,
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
   heading, a row's bold lead-in or the table's own name column as its name,
   rows that cross the middle of a one-column page), returned as `rollTables` with
   the dN tables as `dnTables`. A table whose rows are printed into the page
   art is a `needs` line (there's no OCR).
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
   Last, the die comes off a heading over its roll table ("Lost Cellars
   (1d20)"), as it is the first column's label: a heading over nothing but
   the table becomes its caption, one with text too stays a heading
   (`dieOffHeadings`).

`assembleBrew(result, config.book, { now, today })` (`brew.ts`) then makes the
homebrew file: `_meta`, the book's or adventure's index record and its text,
and the entity arrays.

`convertBook` returns the entities, the cleaned markdown, the repair log and a
`Report`: sections of what each stage did and `needs`, the things to check by
hand.

### The PDF

Everything PDF comes from 5e-markdown's `PdfSource` (pdf.js through
`openPdf`): `pdfText` is each page's text joined with form feeds, `pageWords`
the words with positions, `bookmarks` the outline. On books A to C these
matched pdftotext, pdfplumber and pypdf (pdfjs-dist 6.2). Without the words, 64 of the 2024 bestiary's 220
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
that isn't bookmarked stays in its creature's section (the rule that a
"Lair…" heading opens a top-level section applies only without bookmark
lines). The book text stays plain site entries: sections, then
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
chapter at the one with the most lines under it. A chapter's top-level
sections are the headings one level under it ("# Chapter 1: The Mill",
"## Upper Floor"); in a book whose sections are written at the chapters'
own level, as marker writes them, those are. The headings one level under a
section are its subsections. Otherwise the level rule: a chapter at each heading of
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
(the books have 18, 17 and 4 top-level bookmarks). Build New Source
does this once, when a run starts with a PDF (`withPdfLevels`), and keeps
the text that way, so the draft, the sort and the converter see the same
levels. Given the PDF's page text (`pageTexts`) the headings are looked for
on the page their own lines are printed on, as some exports have no page
spans, or stop writing them. A run with restored levels starts a section at
every heading level (`levelsFromPdf`); others stop at `####`, as an export
marks bold words below that. `convertBook` itself changes no levels: a
config written by hand names them in its patterns (`"start": "^#### Name"`),
so it goes with the text it was drafted from.

The `Tagger` holds the reference names (`RefNames`, from the site data
through `refNamesFromSite`), the edition (a 2024 book links to
XPHB/XMM/XDMG first), and the book's own creatures as they are found.

### With no site data

A creator has no site checkout, so the converter falls back to
`convert/srd-data.json`: the SRD 5.1 and 5.2 names, base items, base
creatures and items (name and source only, all the gear reader needs), with
the CC-BY-4.0 attribution (`SRD_ATTRIBUTION` in `convert/srd.ts`).
`npm run srd:data -- <site data folder>` writes it from the entries the site
marks `srd` and `srd52`; don't edit it by hand. Build New Source uses it when
the site gives no names, and says so first in the converter's notes. The
scripts use it when the config has no `inputs.data`; `convert:check -- <book.json> --srd` leaves the site data out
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
pages, where its spells and backgrounds start and end, and the
creatures built from other creatures. `draftBookConfig(input)`
(`draft-config.ts`) guesses all of
it from the markdown, the PDF's text and bookmarks and its document
information, and returns `{ config, notes }`: the config (`BookConfig`), and
one note per guess, each naming the field it is about, for Build
New Source to show. It reads no files: the caller passes the text in, and the
paths the config should name. Words that belong to one setting (titles of
people, location labels) are not in the code; none of the draft's guesses
needs one.

```powershell
npm run convert:draft -- path\to\book.md --pdftext book.pdf.txt --outline outline.json --pdfmeta pdfjs-meta.json --out draft.json --against book.json
```

reads the files (the raw export beside the markdown and its `_meta.json`),
prints the notes, writes the draft, and with
`--against` compares it with another config field by field: the same,
different with a note, or different without one. A setting either side
leaves out counts as its default (`BOOK_CONFIG_DEFAULTS`); settings the draft never makes (a book's colour, its URL,
the output file, Foundry's reference files) and paths (where the files are on
this machine) are counted apart. `npm run convert:pdf` writes
`pdfjs-meta.json` (title, author, creation date) with the other PDF files.

### Checking a config

A config the creator edited can be wrong in ways the converter would only
trip over halfway: a misspelt setting is silently ignored, a source id with a
hyphen makes links that don't resolve. `checkBookConfig(raw)`
(`config-check.ts`, decision 52)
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

`config` is a copy with every default filled in and the derived ones (`book.full` is the title, `output.file`
"<first author>; <title>.json", `inputs.pdfText` beside the PDF,
`foundry.label` and `foundry.slug`). The settings table,
`BOOK_CONFIG_FIELDS` (key, default, help), gives `BOOK_CONFIG_DEFAULTS`
above. `convert:check` checks the config first and stops on its errors;
`convert:draft` prints the check of the draft and of the `--against` config.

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
for the spells and backgrounds sections), converts with it (its
sections, its boxes and its page offset), and keeps every list. Records,
prompts and lost passages all give printed pages: the prompt labels each PDF
page with its printed number, and the offset is kept with the converter's
records (`converted.pageOffset`). Each record is checked against the schema as a model's record is;
one that fails is taken out and its section asked with the reason. The
converter's needs and warnings are shown with the
failed list. The `book` and `bookData` it lands are the converter's chapters
and contents. A section the
sort calls book text goes to the model only when the converter's book, rendered
with the records it embeds, holds less than 85% of its words. The model's
sections go into the one `bookData` where their outline section stands, in
place of the converter's copy (the chapter of the same name, else the first
section of that name in the chapter it falls in), so a section the converter
held only in part doesn't land twice. The copy goes only when the model's
section has 85% of its words, in any order: a chapter's title page and the
text after it can share a heading, and the sections under a heading are asked
on their own.

The model writes every spell, background and creature
(`engine/build/asked-records.ts`). The converter only finds them. On 51 of them
from five test books, graded blind against the text (right / minor / wrong), the
converter made 5 / 35 / 11 and the model 47 / 4 / 0; the model was worse on none.

- A request says which records its sections hold, by the names the book's text
  embeds and links them by (`converted.asked`). One that doesn't come back is asked
  again once.
- If it never comes back, the converter's own reading lands, with a note on it to check it.
- A request holds at most 10 creatures, 8 backgrounds or 25 spells (a section with
  more goes whole), as a reply has a limit too.
- A stat block's "Actions" under a heading of its own goes with its creature,
  whatever the sort called it, and so does a creature's lore after it.
- One found in a section sorted as something else is asked apart, as a magic item is.
  Only what no section heads (a creature told of in a line of text) stays the
  converter's.

Every section asked for a record is accounted for when its answer is checked
(`missingSections`, engine/build/convert-calls.ts), as the book's text holds
its words either way and the coverage can't show it. It has its record when
one has its heading's name, is named in its text, or holds 60% of its words.
One record can't stand for two sections with the same heading: the second is
asked for a name of its own. A section with none is asked again once, then
listed. Not looked at: a heading with nothing under it, or over sections that
are accounted for; the features after a class's or subclass's first section;
the rest of a magic item; a creature's section with no "Hit Points" line. The
60% is from the spells in three books: their own records held 61 to 93% of
the section, all the others at most 59.

A paste with one section is sorted like a book's, unless it is a stat block.
A request the model won't answer can be left out on the page: its sections are
listed with the rest that isn't in the file. The file's name and the source's
short id are checked before anything is asked (`sourceProblems`): the name by
the save's own rules, the id against every homebrew file and the official
books. A run already held by a name the save refuses takes another
(`renameRun`).

The converter also counts what the book says it has (`convert/expected.ts`):
"Casting Time" lines for spells, "Hit Points" (or "HP") with a number for
creatures, a short item-kind-and-rarity line for magic items, "Skill
Proficiencies" for backgrounds. A line no record of its kind holds is a need
with its pages. For magic items the first three lines under a heading are
read loosely: italics or a line that starts with a kind and a rarity whatever
marks stand between, run into the description or split over lines, a rarity
with "requires attunement" right after it, or an italic line of an unknown
kind and a rarity ("*Trinket (bone). Rare.*", made up). A sentence that only
mentions a kind and a rarity isn't counted.
Spells the config names no section for are read from the heading above their
first such line to the end of the book.

### Magic items

Code finds a book's magic items; the model writes them, from the book's own
text. In a blind test on 30 items from four books (unit 3, 2014 and
2024 rules), code alone got 10 right and 12 wrong, the model from the text 25
right and none wrong, and code's draft beside the text added nothing.

What code does:

- **Finds them** (`convert/items.ts`): a heading with a type line under it,
  anywhere in the book, with its printed page. One whose heading or type line
  the export lost is found from the PDF. The config's `sections.items` isn't
  used any more.
- **Uses the names**: the book text embeds each item, italic item names
  become links, and creatures' gear can name them. A roll table inside an item
  is left out of the book text. A creature built from another that wears the
  book's own armor gets its Armor Class when the file is written, from the
  model's record (`ownArmorClass`).
- **Asks for them** (`build/convert-calls.ts`, `build/item-request.ts`): every
  section sorted as an item, and the items found in a section sorted as
  anything else. A section right after an item with no item of its own (a table
  of its rarities) stays in the same request.
- **Checks them**: the schema, one retry with the reason, and at the end a
  note for each item the book shows that no record is named for.

The request holds the two item guides (their "Reading an item from a book"
says what is an item and what a variant, which facts get a field, and what an
export breaks), and the facts of the book's rules made from the site's
`items-base.json`, or the SRD's: type codes, every core weapon, armor and
instrument with its statistics, the kinds a variant can require, and the
source each tag takes.

A run started before this that has passed its sort keeps the items code read;
one still at its sort asks for them.

The drafted config's boxes (`suggestBoxes`) include a creature whose stat
block holds only what changes: a heading marked with an asterisk, and a note
below it, "Use the statistics of the noggin, with these modifications." The
box runs from the heading to the first line that isn't part of the stat
block, with that creature as its base. Its type line, fields, scores ("STR
and CON 16 (+3)") and entries become the copy's changes: an entry the base
has is replaced where it is, a new one goes in the section it's printed
under. A box's lines count as a creature read. A box with no heading after
it runs to the end of the text.

## Checking the test books

```powershell
npm run convert:check -- --all
```

runs every book in a local list (`test-books/books.json`; git ignores the
folder, with the books' configs and PDF files) and prints a line for each:
the words kept (markdown, then PDF text), records, schema issues, needs,
Foundry documents (the renderer's exporter, with the site files the brew
copies from) and the gaps those documents leave for the model. Each is
compared with the results last accepted (`accepted.json` beside the list).
A drop (fewer words, records or documents; more issues, needs, failures or
gaps) prints as "worse" and the run exits 1; a book that doesn't run fails
it too. `--accept` keeps the run's results once its changes are checked.
Magic items are found but not written here, so a line says how many were
found, their text counts as kept, and their number is compared with the item
records accepted before. While the accepted results still hold those records,
Foundry documents and model gaps aren't compared for that book.
The list names each book's config, relative to the list; `srd` leaves the
site data out:

```json
{
  "schema": "C:/code/5etools-utils/schema/brew",
  "books": { "A": "A/book.json", "G": { "config": "G/book.json", "srd": true } }
}
```

Accepted on 2026-12-17:

| Book | What | Kept (markdown / PDF) | Records | Schema issues | Needs | Foundry documents | Model gaps |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | 2014 adventure | 99.1% / 97.6% | 128 | 0 | 1 | 286 | 80 |
| B | 2024 bestiary | 97.5% / 95.8% | 471 | 0 | 1 | 569 | 468 |
| C | short 2014 adventure | 98.7% / 97.9% | 19 | 0 | 1 | 35 | 8 |
| D | short 2014 adventure | 98.5% / 97.3% | 28 | 0 | 1 | 58 | 50 |
| E | 16-page supplement, mostly roll tables | 98.2% / 96.1% | 2 | 0 | 0 | 57 | 0 |
| F | 2014 bestiary, translated | 97.1% / 95.1% | 195 | 6 | 3 | 200 | 167 |
| G | a class chapter (30 pages) | 99.5% / 98.9% | 2 | 0 | 0 | 178 | 0 |
| H | species, backgrounds, feats and spells (33 pages) | 98.1% / 98.0% | 105 | 0 | 2 | 166 | 57 |

F's schema issues are three creatures whose type line the book left
untranslated or gives no size ("Great dragon"); the converter lists them as
a need. G's class and subclasses are model work in Build New Source (the
converter makes no class records), so its records are the book and its
text. A deliberate break, backgrounds no longer read, fails the run: A and H
report their background records gone (10 → 0, 3 → 0) and a need more.
H's kept share fell 0.2% when its second summon was read as a creature:
a stat block's labels ("STR DEX CON") count as lost once it isn't book
text.

Not yet accepted (2026-12-23, night run; `convert:check --all`, for the maintainer to
accept):

| Book | Kept (markdown / PDF) | Records | Schema issues | Needs | Foundry documents | Model gaps |
| --- | --- | --- | --- | --- | --- | --- |
| A | 99.1% / 97.6% | 128 | 0 | 1 | 286 | 51 |
| B | 97.5% / 95.8% | 477 | 0 | 1 | 575 | 326 |
| C | 98.7% / 97.9% | 19 | 0 | 0 | 35 | 5 |
| D | 98.5% / 97.3% | 28 | 0 | 0 | 58 | 21 |
| E | 98.2% / 96.1% | 2 | 0 | 0 | 57 | 0 |
| F | 97.1% / 95.1% | 196 | 6 | 2 | 201 | 93 |
| G | 99.5% / 98.9% | 2 | 0 | 0 | 178 | 0 |
| H | 94.7% / 94.6% | 122 | 0 | 0 | 177 | 49 |

B no longer prints "worse": its item records are back at the accepted number,
with 5 more magic variants (7 → 12). H prints "worse" since 727f6bf (spells read outside the spells section,
and spells whose heading marker lost named from the PDF text): 19 more
spells (93 → 112), and the two summons' wrong descriptions (each was the
next spell's text) gone (monsterFluff 2 → 0). Its kept share fell 98.1% →
94.7% (markdown) and 98.0% → 94.6% (PDF) only in how it is measured: a
spell's level, school and class lines ("4th level evocation Classes Bard
…") are rewritten by the renderer ("Level 4 Evocation"; classes the site
doesn't have left out), so they never count as kept; before, the same
words in the 19 unread spells' book text happened to match. Decision card
95 in the rebuild's RENDERER-PROGRESS.md. The night's fixes: C and D's
table of terms no longer reads as a stat block with no name (needs 1 → 0
each), H's two summons' "—" challenge rating no longer a warning (needs
1 → 0), and a heading marker started with the paragraph before (B's,
H's) named right; B's 24 bosses whose Hit Points are "N (dice) + N (dice)
per player character" now get N in Foundry (they had none), and an ability
check made against a spell save DC, "three times as loud" and a swarm's
"can't regain Hit Points or gain Temporary Hit Points" no longer count as a
save, a limited use or healing in the gaps (B 391 → 350, F 100 → 97, H 53
→ 52); B's four recharge actions whose dash marker set apart from their
bold names are actions of their own again, not the text of the action
above (B 350 → 346). The second run: dice a higher slot adds said in other words
("increases by 1d8, for each slot level", "an additional 1d8 damage …
for each slot level", "per slot level") and one more target "for each slot
above" are read, so three of H's spells scale in Foundry (H 52 → 49).
The third run: a save some other effect forces, which a trait only reacts
to ("If the creature fails a saving throw, it can choose to succeed
instead", "makes an attack roll or a saving throw", "Some … require saving
throws"), no longer counts as a save the model must add (A 49 → 48);
and "once per turn" or "once per round" is no limited use (B 346 → 345,
F 97 → 96).

After the table: type lines set another way are read (step 7), and one only
the PDF has (step 5), so B has 5 more magic items, 2 of them magic variants
(item 39 → 42, magicvariant 10 → 12; 477 records, 575 Foundry documents, 319
model gaps, its kept shares unchanged). Before, none of the 5 was in the
report: the count of what the book has missed them too. Every item type line
in the 8 books' PDF text now has its record. No other book has a new or lost
record; the footnote repair (step 1) also changes the text of 2 other items
of B and one paragraph of A.
Since 2026-12-24 the item and magic variant records above are the model's and
not in these counts (27 in A, 54 in B, 1 in C, 3 in F: all still found).

The bestiary's brew, exported to Foundry and compared with the publisher's
own module of the book (`foundry:compare`, 2026-12-17): creatures 93.9% of
fields agree, items 74.0%.

## Readings decided against the book

The converter was ported from a Python toolkit and checked against it record
by record on books A to C; the toolkit was retired once `convert:check --all`
took over (December 2026). Where the two read a book differently, the printed
page decided. These are the choices that came out of it ("the Python" and
"the toolkit" are that older converter):
- Blank paragraphs and list items (a page marker or picture line that left
  nothing) are dropped, where the Python kept `""` entries (bestiary: 5
  items, 1 magic variant). A named block with nothing after its name keeps
  its blank body, as the Python does, so its name stays.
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
- "**Range**: 120 feet", the colon outside the bold, is read as the range;
  the Python left the range special and the line as an entry (book C, 1
  spell).
- Records the Python run missed: a bestiary creature whose stat block it
  didn't read (its heading in the PDF's outline), and a book spell printed
  outside the config's spell section.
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
third-level bookmarks' subsections (decision 71).

## Known gaps

Each is one case in the books on hand, so left under the clean-markdown rule
unless more turn up:

- A description and stat block that marker set out of order, and stat
  blocks set out of the book's order (a group's second member before its
  first), whose descriptions land beside the wrong block.
- A creature whose stat block's name, type line and AC/HP line marker lost
  over a picture (its ability table and the rest kept) isn't read; the PDF's
  text has the lost lines, so they could be restored from it.
- A creature's description whose first paragraph marker dropped and whose
  title is art: its section opens at its block, its text stays in the
  creature before.
- A contents entry whose words marker ran together ("theEmpress"), the
  bookmark spelling them apart.
- A creature's section that ends with a page of general rules the reading
  order put before the next group's heading: its description includes them.
- A roll table printed into the page art is a need; there's no OCR.
- A title the PDF draws twice comes out with every letter doubled (book E).

a notes app's copy of 5e-markdown is behind (headings, cell repair, split
italics) until it is synced.
