# Playbook: converting a whole PDF book (via Vault Keeper markdown) to homebrew

This is the procedure to follow, start to finish, when you are given a book PDF and the markdown export that DMM Notetaker's Vault Keeper produces (`<Book>.md`, `<Book>.raw.md`, `<Book>.terms.json`, `<Book>_meta.json`, `_page_N_Picture_M.jpeg`). The per-entity guides (monster, spell, …) say **what** the JSON must look like. This page says **how to get there** and **how to prove it is right**.

It was written from three full conversions (a 260-page bestiary, a 164-page setting supplement and a 261-page adventure with every entity type). The numbers in brackets are what those books needed.

**To convert a book, start with the [quickstart](new-book-quickstart.md):** `init_book.py` writes a config for the book, and `convert_book.py` runs every step on this page, checks the result and writes a report. This playbook explains what those steps do and what to do when the report flags something.

---

## 0. Ground rules

- **Markdown first, PDF second.** The markdown keeps prose, headings and most stat blocks. The PDF is the authority for structure (bookmarks), tables, and anything the markdown scrambles.
- **Never read the whole markdown into context.** A 250-page book is about 200k tokens. Work in sections: locate them with `grep -n '^#'`, then read the slices you need.
- **Script the repetitive parts, hand-author the exceptions.** About 100 stat blocks parse mechanically. The handful that don't (variants, NPC modification boxes) are faster to write by hand than to special-case.
- **Keep a log as you go** (fixes applied, source misprints, things you could not convert). It becomes the conversion report.

## 1. Inventory (about 10 minutes)

1. **Read the PDF outline (bookmarks).** It is the most reliable table of contents. The markdown's own TOC is usually a garbled table.
   ```python
   import pypdf; r = pypdf.PdfReader(pdf)
   # walk r.outline -> [{title, depth, page}]
   ```
   Printed page ≈ PDF page − offset. Compute the offset once from the TOC (it was 2 for the Bestiary).
2. **Page numbers first.** Use the `<span id="page-N">` markers when the export has them. Some marker exports have none: `cleanup.pages_from_meta()` anchors the headings listed in `<Book>_meta.json` (each with its 0-based `page_id`) and gives every line a page [996 of 1006 headings anchored].
3. **Anchor every outline entry to a markdown line on its own page**: `book.anchor_outline(L, outline, pdf_page)`. Matching only against headings on the bookmark's page ±1 is what makes this reliable: a forward search drifts as soon as the markdown's reading order differs from the outline or a title repeats ("Overview", "Area Details") [the adventure: 169 misses forward-only, 25 by page]. Decorative titles (location names set as art, chapter title pages) have no heading at all: `book.insert_missing_headings()` puts one before the first heading on that page; read its log [24 inserted, all correct]. Recompute anchors **after** any cleanup that inserts or removes lines.
4. **Count the entities**: `grep -c 'Armor Class'` (stat blocks), `grep -n '^\*[0-9](st|nd|rd|th)-level'` (spells), and so on. `<Book>.terms.json` has a category tally (`monster`, `spell`, `item`, …) that is a good cross-check (101 = 101 for the Bestiary).
5. **Decide the output shape** (see §5): `book`/`bookData` for the prose, plus typed arrays (`monster`, `spell`, `race`, …), with statblock embeds tying them together.

## 2. Cheap markdown cleanup pass (apply first, log every fix)

Each fix is `(find, replace, expected_count, reason)`. Fail loudly when the count differs. The generic ones apply to any marker export:

| Problem in the export | Fix |
| --- | --- |
| Decorative drop-cap letters exported as their own paragraph (`\n\nC\n\n`) | delete |
| `•` bullets and `- *• (a)*` bullets | normalise to `- ` |
| Section label glued to the first entry: `Actions **Bite**.` | split onto two lines |
| Spell levels glued on one line: `At will: *a* 1/day each: *b*` | split before each `N/day` / `At will:` |
| A section heading glued to the end of a spell line: `*sleep* Reactions` | split into a `##### Reactions` heading |
| Stat block entries prefixed with `>` | strip the `>` |
| `##### **Skills** ...`: heading markers on stat block fields | demote (the Vault Keeper `.md` already does most of this) |
| `<sup>A</sup>` and TOC link anchors | strip; keep `<span id="page-N-0">` markers for page numbers |
| Fake-bold doubled glyphs (`SSpaghetttti`) | only on cover/back pages so far: drop those pages |
| Bullets set in a dingbat font, exported as the glyph's letter: `<sup>h</sup>`, or a bare ` h ` between sentences, several bullets on one line | `cleanup.glyph_bullets(txt, 'h')` splits them into list items [the adventure: 1161] |
| A list item broken by a line break, the rest starting with `- ` (`- ... (see chapter` / `- 6) keep rooms`) | `cleanup.join_split_list_items` |
| British label spellings (`Armour Class`) and a bold colon (`Range**:**`) | `cleanup.normalise_labels` (labels only; prose keeps the book's spelling) |
| Spell-level labels glued into a line or written with a dash: `prepared: 1st (4 slots): bless`, `At-will - *mage hand*`, `1/day each - augury`, a spell list broken after a comma | `cleanup.generic` |
| `*Name. Melee Weapon Attack:*` (name and label in one emphasis), `**Slam.**` glued after a sentence, a numbered option exported as a bare `- 1.` line | `cleanup.generic` |

All of these live in `tools/conversion/cleanup.py`; book-specific fixes go through `cleanup.apply_fixes()`.

Book-specific fixes found in practice (log them, and keep them in the build script):

- Untranslated source lines (`*Umanoide Medio (Gufoscuro), caotico malvagio*`, `Velocità 9 m`, `Classe Armatura`, alignment `CM`): translate and note them as source misprints.
- Lines the export **dropped**: a Challenge line, a type line in table-format stat blocks, a background title. Re-insert them from the PDF.

## 3. Stat blocks

### 3.1 Find them
A stat block starts at the heading or bold line just above the `Armor Class` line (skip images and the italic type line when looking back). Its header ends at the `Challenge` line, plus `Proficiency Bonus` if that is on the next line.

### 3.2 Parse the header: flatten, then split on labels
Formats you will see, sometimes in the same book:
- inline bold fields: `**Armor Class** 12 **Hit Points** 17 (5d6) **Speed** 25 ft.`
- one field per line
- a pipe table with the ability scores spilled down a column (`| 19 ( | +4 ) |`)
- ability labels and values split across lines and interleaved with Saving Throws

What works for all of them: strip the markdown (`#`, `|`, `*`, `>`, images) and join the header into one line. Pull the six `NN (+M)` ability pairs **in order** and remove them. Then split on the labels (`Armor Class|Hit Points|Speed|Saving Throws|Skills|Damage Vulnerabilities|Damage Resistances|Damage Immunities|Condition Immunities|Condition Resistances|Senses|Languages|Challenge|Proficiency Bonus`).

Edge rules:
- A missing STR–CHA table (marker drops or moves it in two-column stat blocks): `pdfgeom.ability_scores()` reads the six scores from the page geometry, anchored on the block's Hit Points value. Run it on **every** block and compare: it doubles as a check of the markdown's numbers [the adventure: 10 of 27 blocks had no ability table in the markdown; the other 17 matched exactly].
- `Speed 30 feet`, `30 ft. climb 30 ft.` (no comma), `Medium humanoid (any alignment)` (alignment in the parentheses), `CHA +6` in capitals, `Con, +8`, `Arcana (+10)`: all handled by `statblock.py`.
- Armour names in AC: `leather`, `chainmail`, `splint`, `+3 breastplate`, `natural armour`, `12 (15 with mage armour)` → item tags and the SRD `[12, {ac: 15, condition: "with {@spell mage armor}"}]` form.
- Type line without a size (`Great dragon`): derive the size from the hit die (d4 T, d6 S, d8 M, d10 L, d12 H, d20 G) and report it.
- Speeds in metres (`9 m`): 1.5 m = 5 ft. `swimming 20 ft` → `swim`.
- `Survivor +5` and similar skill typos: fuzzy-match to the 18 skills and report.
- Condition lists missing commas (`petrified poisoned`): split on spaces when every token is a condition.

### 3.3 Parse the body
Entries start with `**Name**.` / `**Name.**` / `***Name.***`. Sections start at `Actions`, `Bonus Actions` (also `Actions Bonus`), `Reactions` and `Legendary Actions`, written as a heading or a bare line. A spell list belongs to the entry above it. `- ` lines are list items, except under Legendary Actions, where `- **Name**.` is a new legendary action.

**Where does the stat block end?** At the next non-section heading, a quote or table, or the next stat block. A plain paragraph is still part of the stat block if the previous line didn't end a sentence, the paragraph starts in lowercase, or it reads like mechanics (`saving throw|hit points|DC|damage|the target|On a failure|its turn`). Otherwise it is prose. Log every stop reason and skim the list: it takes 2 minutes and catches the bad ones.

### 3.4 Modification boxes and variants
Adventures describe many creatures as changes to an SRD creature ("Captain Vale uses the game statistics of a human **mage**. He has darkvision 60 ft, 72 hit points…", "These mutated purple worms replace their *Multiattack* and *Tail Stinger* traits with…"). `modifications.draft_copy(name, lines, base_index, source)` turns a box into a `_copy` and returns the sentences it could not use: prose sentences become the creature's fluff, anything with mechanics in it is for review. List the boxes in the build (`MODS`: name, start pattern, stop pattern, base override) and read the log [the adventure: 17 boxes + 15 variants, 0 mechanical leftovers after the fixes]. "Variant: X Mutations" sections become one `_copy` of the book's own creature per variant (`Ghoul (Armoured)`), the naming Foundry modules use.

### 3.5 Verify (mandatory)
- `pdfcheck.py`: for each creature, find its block in `pdftotext -layout` output (column-sliced at the `Armor Class` x-offset) and compare AC, HP, CR and the six scores. [Bestiary: 100/102 match; the 2 differences were by design.]
- `mdcheck.py`: every `**Name**.` entry in the markdown span is present in the JSON, and at least 95% word coverage of the span body.

### 3.6 Spells, items, backgrounds
Use `entities.py` instead of writing these parsers again. Things it learned from the adventure:
- Spell level lines vary (`*5th level blighted conjuration*`); the extra word is a `subschools` entry. "Available for:" lines the markdown dropped are taken from the PDF text. **Add the spell metadata** (`savingThrow`, `spellAttack`, `damageInflict`, `conditionInflict`, `areaTags`): without `savingThrow`, Neptunium imports a save spell as a bare damage roll [6 of 6 save spells before the fix, 4 of 6 right after].
- Items: the type line names the base item (`*Longsword, legendary*`, `*Armour (plate), very rare*`, `*Rare weapon (any sword)*`); stats come from `items-base.json`. Give `attachedSpells` by frequency (charges, daily, at will): Neptunium makes cast activities from them.
- Backgrounds: two-column characteristic tables are unreadable in the markdown (rows flattened, headings lost, rows truncated). `pdfgeom.dn_tables(titled=True)` read all 26 of the adventure's correctly; tables whose heading the markdown lost are added from the background's pages.
- Spell material costs: add up every priced component ("500 gp worth of fluids and a geode worth 5,000 gp" is 5,500 gp) and read "250 gold" as gp. Item charges come from "has N charges", "can have a maximum of N charges" and "can hold up to N charges"; charges that "are lost" at dawn get no recharge.
- Background languages: "Any two of your choice" and "One language of your choice" are `anyStandard`; "Draconic or Elven" is two alternatives.
- A chapter's opening paragraph that the markdown put inside the first entity (a backgrounds appendix's intro ended up in the first background's feature): `entities.hoist_preceding_text()` finds paragraphs the PDF prints *before* the entity's own heading and hands them back to the build for the chapter.
- Gear: `modifications.gear_from_text()` reads what a creature wears, wields or carries ("wears a +3 breastplate", "Special Equipment." traits, NPC sentences) into site `gear` UIDs; `armor_class_from_gear()` gives a `_copy` NPC that puts on armour its AC.

## 4. Tables and boxed text: where the markdown is weakest

| Table kind | Markdown quality | Use instead |
| --- | --- | --- |
| Single-column dN tables (adventure hooks) | first rows truncated, titles split across cells, sometimes flattened into a paragraph (`1 **Title** ... 2 ...`) | `pdftotext` reading-order text: `dN\n\nHeader\n\n1\n\nText...` parses cleanly |
| dN tables in **two-column** layouts (background characteristics) | rows lost or merged; tables land in the *neighbouring* entity's section | **pdfplumber geometry** (`pdfgeom.py`): find `dN Header`, crop to that column, cluster lines, assign each line to the nearest row number (the numbers are vertically centred). Use `page.dedupe_chars()` because headers are double-printed |
| Recipe/sidebar boxes | cells smeared down rows, and sometimes **contaminated with another recipe's text** | parse the box from `pdftotext` text (labels: Game/Time/Difficulty/Ingredients/Preparation/Effect) |
| Tables headed "Title (1dN)" | flattened into one paragraph (`1 **A.** text 2 **B.** text`), heading lost, or rows interleaved with the next column | `book.swap_titled_tables` with geometry tables (`pdfgeom.dn_tables(titled=True)`), used only when the PDF rows agree with the markdown rows; else rebuilt from the flattened paragraph |
| **Every roll table, in any layout** (d100 ranges in two side-by-side roll columns, a table continued in the other page column, a title centred over both columns, untitled tables under a heading, tables printed into the page art) | header row taken from row 1, columns side by side as one 4-column table, rows run together into a paragraph, or the table missing entirely | `pdfgeom.roll_tables()` follows the roll numbers on the page (each next row just below in the same roll column, else at the top of the next one), reads each row's text by geometry with its bold lead-in as the row name and inner bold/italic kept as emphasis, and OCRs the text with tesseract when it is part of the page art (a rumours table). `book.place_roll_tables()` then puts each table in its section, replacing what the markdown made of it and removing stray copies. 00–99 tables roll `{@dice 1d100-1\|d100}`. Proofread OCR rows (the build log says which) |
| Long cells cut at the column width (`... or half as`) | the row is there, its end is not | `repair.complete_tables_from_pdf` extends each cell from the PDF text up to the next row; it also recovers a missing dN row |
| A headerless numbered table (`\| 1 \| text \|` with the separator under row 1) | first row taken as the header | `book.table_entry` detects it and labels the die from the highest row number |
| Simple 2–5 row tables | usually fine | markdown |
| Index / CR appendix | unusable | generate from your own data |

**NPC "modification" boxes in two-column layouts** (`X is a **priest** with the following modifications:`): both the markdown and pdftotext attach the box to the wrong NPC. Render the page (`pdftoppm -r 60 -f N -l N`) and look at it. It takes seconds and is the only reliable method.

### 4.1 Links in running text
`tagger.py` links more than bold names now: an encounter count ("7 (2d6) worgs", "1d4 ogres", "2 (1d4) **tower dragons**") makes the dice a `{@dice}` roll, not damage, and links the creature after it; italic magic items (`*potions of healing*`, the book's own items once the build adds them to `T.ITEMS`) become `{@item}`; an italic run of spells (`*rope trick, tiny hut*`) becomes one `{@spell}` each; a bold quote attribution ("— River") is not a creature reference. Add every creature the book defines, modification boxes included, to `T.LOCAL_NAMES` before the adventure text is built.

## 5. Output shape

- `book` + `bookData`: one `section` per depth-1 outline entry (front matter: Credits/Introduction). Depth-2/3 outline titles become level-1 `entries` inside the chapter. Other headings become level-2. List them in `book.contents[].headers` (with `index` for duplicate names).
- **Embed** converted entities in the chapter instead of re-rendering their markdown: `{"type":"statblock","tag":"creature","name":"…","source":"…"}` (also `spell`, `background`, `race`, `item`). This removes duplicate text, and it also removed every broken-table error in the supplement's backgrounds chapter.
- `monsterFluff`: the prose of the sub-section that holds the stat block (minus lairs and hooks). Set `hasFluff: true` on the creature.
- An adventure uses `adventure` + `adventureData` (same structure as a book; `contents[].ordinal` for chapters and appendices). Embed spells, items and backgrounds with statblock tags too, and put the creature of a modification box right after the box.
- Run `tagger.retag(brew)` last: statblocks are parsed before the spell chapter, so the book's own spells inside them are only `{@i …}` until then [16 tags].
- Text cut off mid-sentence (a column break swallowed the tail, "range 30/120 ft.,"): `repair.complete_from_pdf()` finishes it from the PDF text of the entity's own pages and logs each addition.
- Lairs: prose stays in the book. Only real lair actions and regional effects become a `legendaryGroup`.
- Cross-book links (`**creature**XX`, `*item*YY`, where XX and YY are book codes): link only to books you have converted and list them in `_meta.dependencies`. Otherwise use `{@b …}`/`{@i …}` and log them.
- Images: not converted in this pass. Keep a manifest (`_page_N_Picture_M.jpeg` → chapter) for an image pass to `homebrew-img`.

## 6. Validation loop (run all of them; none is optional)

1. **Schema (offline):** `node tools/conversion/validate.mjs <file>`. It loads `5e/node_modules/5etools-utils/schema/brew` from disk and stubs the one remote ref. The upstream `test-json-brew` fetches schemas from GitHub, which fails offline. Only the first error per entity is reported, so iterate.
2. **Tags and links:** from the `5e` checkout:
   ```
   NODE_OPTIONS=--import=tools/conversion/polyfill.mjs node test/test-homebrew-tags.js --file <file>
   ```
   Node 22 lacks `RegExp.escape`, hence the polyfill. Read `test/temp/test-homebrew-tags.log`. A trailing `ENOENT ../homebrew/_generated/index-sources.json` crash happens after the checks and can be ignored. **A file with `_meta.dependencies` fails to load in this tester unless the dependency is in the homebrew index**: test a copy with the dependencies removed. `TableDiceTest` catches dN tables with missing or duplicated rows, which is a great detector of markdown table damage. `EntriesCheck` catches empty `entries` blocks.
3. **Numbers:** `pdfcheck.py` (see §3.5), and `pdfgeom.ability_scores()` on every block.
4. **Another conversion of the same book**, when one exists (the site's homebrew repository often has one): `compare_brew.py ours.json theirs.json`. It finds parser errors fast. Check each difference against the PDF before changing anything: the other conversion often corrects source misprints silently, and yours should keep what the book prints and note it [the adventure: of 27 full stat blocks, every remaining difference with the site's conversion was a printed value it had corrected].

## 7. Report

Finish with: entity counts, every fix applied, every source misprint kept, everything not converted and why, and the validation results.
