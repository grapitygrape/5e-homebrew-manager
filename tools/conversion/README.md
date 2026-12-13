# tools/conversion: PDF/markdown → homebrew toolkit

These are the tools behind the [PDF book conversion playbook](../../guides/pdf-book-conversion-playbook.md). They were built and tested on three complete conversions: a bestiary, a setting supplement and an adventure with every entity type.

## One-step conversion

| Script | What it does |
| --- | --- |
| `init_book.py <book.pdf> <markdown export> [--out book.json] [--data ../5e/data]` | Starts a book: writes the PDF text and bookmarks, builds `refnames.json` if needed, and drafts `book.json` (title, source id, publication date, adventure or book and its level range, 2014 or 2024 rules, page offset from the printed page numbers, the spell, item and background chapters, modification boxes, variant groups), with a `// CHECK` comment on every guess |
| `convert_book.py book.json [--compare] [--dump] [--no-checks]` | Runs the whole conversion from the config, validates the brew (schema and the site's tag tests), writes the Foundry files and copies them with the Foundry tools to `foundry.moduleDir`, and writes `<brew>.report.md` with a **Needs your attention** list. `--compare` adds comparisons with `foundry.reference`; `--help-config` lists every setting |
| `bookconfig.py` | The config format: every setting with its default and help text (`FIELDS`). Paths are relative to the config; `//` comments are allowed |

Step by step: [guides/new-book-quickstart.md](../../guides/new-book-quickstart.md).

## Validation (Node, no network)

| Script | What it does |
| --- | --- |
| `validate.mjs <brew.json> [schemaDir]` | Schema-validates against the local `5e/node_modules/5etools-utils/schema/brew` and stubs remote refs. Prints the first error per entity, so fix and re-run |
| `polyfill.mjs` | `RegExp.escape` for Node 22, needed to run the site's `test/test-homebrew-tags.js` |

```powershell
node tools/conversion/validate.mjs "path\to\brew.json"
cd ..\5e
$env:NODE_OPTIONS="--import=../5e-homebrew-manager/tools/conversion/polyfill.mjs"; node test/test-homebrew-tags.js --file "path\to\brew.json"
Get-Content test/temp/test-homebrew-tags.log
```

## Conversion library (Python 3.11+, `pypdf`, `pdfplumber`; `pdftotext` from poppler)

| Module | Role |
| --- | --- |
| `cleanup.py` | The generic markdown cleanup: drop caps, bullets, glued entries and spell-level labels (`1st (4 slots):`, `At-will -`, `1/day each -`), glyph bullets from dingbat fonts (`<sup>h</sup>`), list items split by a line break, British label spellings (`Armour Class`), bold-colon labels (`Range**:**`), `"[4}"` typos. `apply_fixes()` for book-specific fixes (fails loudly on a count mismatch). `pages_from_meta()` gives page numbers from marker's `_meta.json` when the export has no `<span id="page-N">` markers. Every function logs what it changed. |
| `entities.py` | Typed entities that used to live in build scripts: `parse_spells` (any level-line format incl. subschools like "blighted", class lists also recovered from the PDF text, and the metadata importers need: `savingThrow`, `spellAttack`, `damageInflict`, `conditionInflict`, `areaTags`), `parse_items` (type line → base item stats from `items-base.json`, "Weapon (any sword)" → `magicvariant`, `reqAttuneTags`, `bonusWeapon`/`bonusSpellAttack`/`bonusSpellSaveDc`, charges and recharge, `attachedSpells` by frequency), `parse_backgrounds` (structured skill/tool/language proficiencies, characteristic tables from page geometry, "Variant …" as a `_copy` background). `hoist_preceding_text()` takes out paragraphs the markdown put inside an entity that the PDF prints before its heading (a chapter intro), for the build to put back in the chapter. |
| `modifications.py` | `gear_from_text()` reads the items a creature wears, wields or carries from its prose into site `gear` UIDs (book items first, then DMG/PHB, XDMG as a fallback; "+3 breastplate", "holy avenger longsword"; a subject filter keeps another NPC's item out), `armor_class_from_gear()` sets a `_copy` NPC's AC from the armour it puts on. `draft_copy()`: turns a "uses the game statistics of a *mage* … with the following changes" box into a `_copy` with `_mod` (rename, type, CR, HP with the hit-die formula worked out, senses, resistances, ability scores, skills, speeds, replaced/added/removed traits and actions placed in the base creature's own section, traits taken from another creature, replaced spell lists, stat changes stated inside new traits). Returns every sentence it did not turn into data: prose becomes fluff, the rest is for review. |
| `tagger.py` | Markdown emphasis → `{@b}`/`{@i}`/`{@spell}`/`{@creature}`/`{@item}`; mechanics → `{@atk}`, `{@hit}`, `{@h}`, `{@damage}`, `{@dice}`, `{@dc}`, `{@condition}`, `{@recharge}`; the 2024 wording (`Melee Attack Roll: +5` → `{@atkr m} {@hit 5}`, `Dexterity Saving Throw: DC 13` → `{@actSave dex} {@dc 13}`, `Failure:`/`Success:`/`Failure or Success:`, `Miss:`/`Hit or Miss:`, `Trigger:`/`Response:`). `set_edition('one')` makes spells, creatures, items and conditions link to XPHB/XMM/XDMG first; cross-book superscripts (`**name**BE`). `counted_creatures()`: an encounter count ("4 (1d6) bugbears", "1d4 ogres") is a `{@dice}` roll and links the creature after it (exact names only, the book's own first). `retag()` (after every entity is parsed): book spells, italic runs of spells, and italic magic items (`T.ITEMS`; the build adds the book's own) |
| `statblock.py` | Finds stat blocks, flattens and parses the header (any of the observed formats), parses the body (sections, lists, spellcasting, legendary, custom sections). 2024 stat blocks (`AC … Initiative … HP … Speed`, the STR/DEX/CON table with MOD and SAVE columns, `Immunities` damage; conditions, `Gear`, `CR n (XP n, or n in lair; PB +n)`) go through `parse_header_2024`: only proficient saves are kept, initiative proficiency is worked out from the PB, and a book's own `## Epic Actions`-style heading becomes one entry with its sub-entries. The creature name is the nearest heading above the stat block that the book doesn't repeat, so lore sections like "Combat Tactics" in between are skipped |
| `book.py` | Tokenises markdown ranges into blocks and builds `bookData`/`adventureData` sections (headings, bold-lead entries, lists, quotes, tables, rejoins split paragraphs, swaps in PDF tables). `anchor_outline()` anchors PDF bookmarks to headings **on the bookmark's own page** (no more chapter drift from repeated titles like "Overview"); `insert_missing_headings()` adds the headings the markdown lost (decorative location titles); `swap_titled_tables()` replaces a "Title (1dN)" heading's flattened or truncated rows with the PDF table, only when it agrees with the markdown rows; statblock embeds take a tag (`creature`, `spell`, `item`, `background`), and a span with end == start inserts an embed after a prose box. `place_roll_tables()` puts the `pdfgeom.roll_tables()` tables into the book: in the section named after the table, replacing the markdown's broken version (a header row that is row 1, side-by-side columns, rows run into a paragraph) and dropping stray copies elsewhere, or after the paragraph that introduces it; tables an entity holds (a background's Ideals) are left to the entity. `roll_table_entry()` writes one (00–99 tables roll `{@dice 1d100-1\|d100}`) |
| `pdftables.py` | dN tables and recipe boxes from `pdftotext` reading-order text |
| `pdfgeom.py` | dN tables from page **geometry** (pdfplumber): two-column layouts and vertically centred row numbers; `titled=True` also reads "Title (1dN)" tables (the row block ends at the first paragraph gap, next-table titles are dropped by font size). `roll_tables()` reads **every** roll table in any layout: ranges and "00", two roll columns side by side, a table continued in the other page column, untitled tables under a heading (a numbered column headed "Level" is skipped), row names from the bold lead-in, inner bold/italic kept as markdown emphasis; `ocr_lines()` reads text that is part of the page art with tesseract. `ability_scores()` reads STR–CHA from the page when the markdown lost a stat block's ability table |
| `pdfcheck.py <brew.json> <layout.txt>` | Cross-checks AC/HP/CR/abilities of every creature against `pdftotext -layout` output |
| `mdcheck.py <build script>` | Checks that every named stat-block entry in the markdown made it into the JSON (≥95% word coverage) |
| `prune.py` | Removes empty `entries` blocks (site `EntriesCheck`) |
| `compare_brew.py <ours> <reference>` | Field-level diff of every creature against another conversion of the same book: header fields, entries per section, entry text, spell lists |
| `repair.py` | Generic statblock repairs for column and page breaks. It joins list items split across a break, collapses doubled numbers ("5 5 (2d4)"), rejoins line-break hyphenation (only when the joined word occurs elsewhere in the book), folds rolled-table rows that were parsed as entries into their parent, and moves a spell list out of a spellcasting header. Both example builds call it before `prune_empty` and print what they repaired. `complete_from_pdf()` finishes an entry that stops mid-sentence (the tail was lost at a column break) from the PDF text, searching only the entity's own pages; `complete_tables_from_pdf()` extends truncated table cells (marker cuts long cells at the column width) and recovers a missing dN row from the PDF text. |
| `mclib.py` | Section lookup plus generic markdown → entries helpers for typed entities (races, backgrounds, features) |
| `make_refnames.py`, `make_outline.py` | Generate `refnames.json` (SRD names from the site checkout, 2014 and 2024 sets; delete it to rebuild after a site update) and `outline.json` (PDF bookmarks); `init_book.py` and `convert_book.py` call them |

## Inputs for a book (work directory)

```bash
python tools/conversion/make_refnames.py ../5e/data   # once
python tools/conversion/make_outline.py book.pdf      # -> outline.json
pdftotext book.pdf book.pdf.txt                       # reading order (dN tables, recipes)
pdftotext -layout book.pdf book.layout.txt            # stat-block cross-check
# + the PDF converter export: <Book>.md (cleaned), <Book>.raw.md
```

`init_book.py` does all of this for you.
