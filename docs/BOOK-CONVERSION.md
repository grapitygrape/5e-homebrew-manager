# Book conversion

This is the first step of the app's creator goal (see the README): a creator's
own book, as Markdown and optionally its PDF, becomes homebrew JSON. That JSON
is the one copy they edit. Markdown, HTML and Foundry are exported from it, so
they publish and maintain their content without the data entry.

## Where the code lives

| Part | Where | What |
| --- | --- | --- |
| Markdown format, repairs, pages, PDF reading | `5e-markdown` (its own repo, next to this one), synced into `src/lib/engine/markdown/` | Shared with DMM Notetaker, which writes the same markdown for notes |
| Converter | `src/lib/engine/convert/` | Pure functions: markdown in, entities out |
| Reference converter | `tools/conversion/` (Python) | The toolkit the TS converter is ported from; it stays the baseline until each type matches |

The Notetaker makes markdown and nothing else; it never writes homebrew JSON.
The manager's converter reads markdown from the Notetaker, from marker run by
hand, or from any other source that follows the format in 5e-markdown's
`src/format.ts`.

## The converter

`convertBook(input)` runs:

1. `repairMarkdown(markdown, { profile: 'convert' })` (5e-markdown): dingbat
   bullets, map numbers, side-by-side and page-split roll tables, stat block
   and spell labels, glued entries.
2. Book fixes from the config (`[find, replace, expected count, why]`).
3. With the PDF text: table cells marker cut short, and dN rows it dropped.
4. Line pages from the page markers, checked against marker's `_meta.json`.
5. With the PDF bookmarks: headings anchored, and the ones marker missed
   (titles set as artwork) added.
6. Creatures: every stat block in the book (2014 and 2024 layouts,
   `statblock.ts`), with what the markdown lost read from the PDF: a 2024
   block's type line and CR from the page text, ability scores (and 2024
   saves) from where the words sit on the page (`geometry.ts`), and text a
   break cut off (`repair.ts`). The creature names become link targets.
7. Each section the config names, parsed into entities: spells so far.
8. `Tagger.retag`: italic names of spells (and later items) the book defines
   after the text that names them become links.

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

The `Tagger` holds what the Python `tagger.py` kept in globals: the reference
names (`RefNames`, from the site data through `refNamesFromSite`, or
`tools/conversion/refnames.json`), the edition (a 2024 book links to
XPHB/XMM/XDMG first), and the book's own creatures as they are found.

## Checking against the Python toolkit

```powershell
npm run convert:parity -- path\to\book.json path\to\python-output.json
```

`book.json` is a `tools/conversion` book config; the Python output is the brew
the toolkit wrote (or a dump of part of a run). The script converts with the
TS code and prints every field that differs. Set `REFNAMES` to use a
refnames.json other than `tools/conversion/refnames.json`. `--words`,
`--pdftext` and `--bookmarks` feed it the PDF as the app's reader gives it.

December 2026, against the Python run up to the same stage (creatures before
modification boxes, spells before items):

| Book | Creatures | Spells |
| --- | --- | --- |
| A 2014 adventure | 27 of 27 | 13 of 14: one spell finds a Wisdom save in a table cell Python left cut off (better, below) |
| A 2024 bestiary | 214 of 220: the other 6 differ only in page, where the TS page is right (below) | none in the book |
| A short 2014 adventure | 5 of 5 | 3 of 3 |

Against the finished Python brew, one more spell differs: it links one of the
book's items once items are ported.

Where the TS code deliberately differs from the Python:

- A line that starts with a page marker is on that marker's page. Python gave
  it the previous page, so a creature whose heading opens a page got the page
  before (a heading on page 279 got 278).
- Spell tags (savingThrow, damageInflict, …) read the At Higher Levels text
  too.
- A bare "name XX" superscript reference keeps the words before it (Python dropped them).
- Cut-off table cells are completed in the markdown, before parsing, so every
  entity type and the Notetaker get them.

## Next

Modification boxes and named NPCs (creatures built from other creatures),
items and magic variants, gear, backgrounds, roll tables, book text; then the intake view (`/files/import`): markdown and
optional PDF → config form → convert → report → brew in the working folder.
