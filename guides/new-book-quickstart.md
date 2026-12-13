# New book quickstart: from PDF to homebrew and Foundry

This page gets you from a book PDF to a validated brew and a full set of Foundry compendia. It takes three commands and one look at a config file. The [playbook](pdf-book-conversion-playbook.md) explains how the converter works; the [Foundry guide](foundry-creature-conversion.md) explains each Foundry step. You only need them when something in the report doesn't make sense.

## What you need

| Tool | For | Required |
| --- | --- | --- |
| Python 3.11+ with `pypdf` and `pdfplumber` (`pip install pypdf pdfplumber Pillow`) | the converter | yes |
| The book's markdown export from DMM Notetaker (Vault Keeper), or marker | the text | yes |
| The site checkout (`../5e`) | SRD names, base items, the site's tests | yes (its `data` folder) |
| `pdftotext` (poppler) | reading-order text | strongly recommended; `pypdf` is the fallback |
| Node | schema validation and the site's tag tests | recommended |
| `tesseract` | tables printed into the page art | optional; the report tells you when a table needed it |
| Foundry with dnd5e and Neptunium, and the `dmm-creature-proto` folder in `Data/modules` (not enabled) | the Foundry compendia | for Foundry |

## 1. Start the book (once)

```powershell
mkdir Q:\conversions\my-book; cd Q:\conversions\my-book
python Q:\web\5e-homebrew-manager\tools\conversion\init_book.py "D:\Books\My Book.pdf" "E:\Downloads\marker_output\My Book" --data Q:\web\5e\data
```

This writes `book.json`, the PDF's text, and its bookmarks into the folder. `book.json` is a first draft: the title, source id, page offset, chapter headings and the creatures built from other creatures ("uses the game statistics of a *mage*") are guessed from the book.

## 2. Read the config (two minutes)

Open `book.json`. Every guess has a `// CHECK` comment. The ones that matter most:

- **`book.source`**: the id the site uses for the book. If the site already has this book under that id, add a suffix (`...DMM`).
- **`book.type`**: `adventure` for a story in chapters, `book` for rules, bestiaries and settings. An adventure also needs `level` (drafted from "for 2nd- to 4th-level characters" when the book says it).
- **`book.edition`**: `classic` for 2014-rules books (stat blocks with **Armor Class** and **Challenge**), `one` for 2024-rules books (**AC** and **Initiative** on one line, an ability table with MOD and SAVE columns, **CR** with XP and PB). Both stat block styles are read either way; the edition decides which core books the tags link to (`one`: XPHB spells, XMM creatures, XDMG items and the 2024 conditions).
- **`pageOffset`**: printed page minus PDF page. The guess comes from the printed page numbers; check one page.
- **`sections`**: the headings where the spell, magic item and background chapters start and end. Delete the ones the book doesn't have.
- **`modifications.boxes`**: one entry per creature built from another creature. Check each `name`; set `base` when the text names the creature in an unusual way.
- **`foundry.moduleDir`**: your `Data/modules/dmm-creature-proto` folder, so the Foundry files and tools are copied there.

`python convert_book.py --help-config` lists every setting with its default. 

## 3. Convert

```powershell
python Q:\web\5e-homebrew-manager\tools\conversion\convert_book.py book.json
```

It writes:

- **the brew** (`<Author>; <Title>.json`), validated against the schema and the site's tag tests;
- **`<Title>.report.md`**: start with **Needs your attention** at the top. Everything the converter guessed, repaired or couldn't do is listed below it, stage by stage;
- **the Foundry files** (`<slug>-brew.json`, `-foundry.json`, `-entities.json`, `-pipeline.json`), copied into `foundry.moduleDir` with the Foundry tools.

The first run reads the PDF's page geometry and takes a minute or two for a 250-page book; later runs reuse it (`.cache`) and take seconds. Fix what the report flags (usually a `cleanup.fixes` entry or a heading in `sections`) and run again.

## 4. Build the Foundry compendia

In Foundry, as a GM, open the browser console (F12) and run the two lines the report prints at the end:

```js
eval(await fetch("/modules/dmm-creature-proto/pipeline.js").then(r => r.text()));
await HbmPipeline.run("/modules/dmm-creature-proto/<slug>-pipeline.json");
```

The pipeline builds every compendium, starting with the creatures under `<label>`, followed by spells, items, backgrounds, tables and journal under `<label> spells` … `<label> journal`. It audits every creature against the book, saves comparable summaries, and removes the brew from Neptunium again. To rebuild after a new conversion, use `HbmPipeline.run(…, { replace: true })`, which deletes and rebuilds only those compendia. `HbmPipeline.start(…)` runs the same pipeline in the background; `HbmPipeline.state` shows progress.

The printed summary must show **no audit issues**. An issue is usually a conversion problem: fix it in the converter or the config, convert again, and rebuild.

## 5. Compare (when there is a reference)

When another conversion of the book exists (a publisher's Foundry module, or your previous run), export its summaries once with `HbmSummary` (see the Foundry guide), point `foundry.reference` at them, and run:

```powershell
python Q:\web\5e-homebrew-manager\tools\conversion\convert_book.py book.json --compare
```

The report gains a section per data type (creatures, items, spells, roll tables, journals), and the full comparisons are written next to it.

## Checklist

- [ ] `init_book.py` ran; `book.json` loads ("loads cleanly")
- [ ] every `// CHECK` in `book.json` read
- [ ] `convert_book.py`: schema valid, site tag tests pass (a flag that is the book's own misprint is fine; say so in the report)
- [ ] the report's **Needs your attention** list is empty, or every item is explained (OCR rows proofread)
- [ ] `HbmPipeline.run`: no audit issues
- [ ] spot-check in Foundry: one creature with spells, one item with charges, one roll table, one journal page
- [ ] (optional) `--compare` against a reference

## When something goes wrong

| Symptom | Where to look |
| --- | --- |
| "config error" | the message names the setting; `--help-config` shows the allowed ones |
| many "Outline entries not found" | `inputs.meta` missing or the wrong export; or the markdown has no page markers |
| a chapter missing or merged | `sections.bookEnd`, `sections.tableOfContents`, or the PDF bookmarks |
| a creature missing | the "Stat block parser warnings" section; a heading in the markdown may be broken (fix with `cleanup.fixes`) |
| "ability scores differ between the markdown and the PDF page" | the report shows both; usually the markdown misread a number. When the book misprints (a modifier that doesn't match its score), leave it |
| a creature with no Challenge line in the markdown | it is read up to its first entry and its CR comes from the PDF text; the warnings say which |
| a 2024 creature named after a section ("Combat Tactics") | the creature's own heading is missing; the name is the nearest heading above its stat block that the book doesn't repeat. Add the heading with `cleanup.fixes` |
| tags link to the 2014 books in a 2024 book | `book.edition` is `classic`; set it to `one` |
| a modification box not found | its `start` regex: copy the line from the markdown the converter wrote (`output.cleanMarkdown`) |
| a roll table "no place found" | the table's heading isn't in the markdown; it is still in the Foundry roll tables only if placed, so add the heading with a `cleanup.fixes` entry |
| Foundry: "These compendia exist already" | add `{ replace: true }` |
| Foundry: a `… not found` error | `foundry.moduleDir` wasn't set, or the files weren't copied; copy the `<slug>-*.json` files and `tools/foundry/*.js` into the module folder |
