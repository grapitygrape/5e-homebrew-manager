# Book Data `bookData`

The `bookData` array holds the **actual page content** of a homebrew book — the chapters, sections, text, tables, and images that render when a reader opens the book. The book's metadata and table of contents live separately in the `book` array; see [book conversion](book-conversion.md).

```json
{
  "$schema": "https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew-fast/homebrew.json",
  "_meta": {
    "sources": [{ "json": "YourSourceId", ... }],
    "edition": "classic",
    "dateAdded": 0,
    "dateLastModified": 0,
    ...
  },
  "book": [ ... ],
  "bookData": [ ... ]
}
```

Each `bookData` entry pairs with one `book` entry that shares the same `id` and `source`. The book's `contents` table of contents is what links into the chapters defined here, so the top-level entry `name`s in `data` should match the `contents[].name` values in the matching `book` entry.

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>id</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Short identifier of the book this content belongs to. Must exactly match the <code>id</code> of the corresponding entry in the <code>book</code> array (and, by convention, the <code>source</code>).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (not its <code>abbreviation</code>) and the <code>source</code> of the matching <code>book</code> entry.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>data</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      The ordered chapter content (at least one item). Each item is a standard <strong>entry object</strong> — almost always a top-level <code>"section"</code> whose <code>name</code> matches a <code>contents[].name</code> in the <code>book</code> entry. Inside, <code>entries</code> holds the renderable content: plain strings (paragraphs), and nested entry objects such as <code>entries</code>, <code>list</code>, <code>table</code>, <code>image</code>, <code>inset</code>, and <code>quote</code>. See the field shapes below.
    </div>
  </div>
</div>

> **No optional top-level fields.** A `bookData` entry accepts only `id`, `source`, and `data` (`additionalProperties: false`). All variety lives _inside_ `data` as nested entry objects.

---

## The `data` entry tree

`data` is an array of recursive entry objects (validated against `entry.json`). These are _inner_ fields of the entry objects, not top-level `bookData` properties. The common building blocks of a section are:

- **`type`** (string) — the entry kind. Top-level chapters use `"section"`. Nested blocks commonly use `"entries"` (a titled sub-block), `"list"`, `"table"`, `"image"`, `"inset"`, `"insetReadaloud"`, and `"quote"`.
- **`name`** (string) — heading text for a `section`/`entries` block. A top-level section's `name` should match its `book.contents` entry; nested `name`s become the chapter's `headers`.
- **`entries`** (array) — child content: plain strings (paragraphs, which may contain inline tags) and further nested entry objects.
- **`id`** (string, optional) — a stable anchor for a section, used for deep-linking (e.g. `"000"`). Distinct from the top-level `bookData.id`.

Other entry types you will use inside `data`:

- **`image`** — `{ "type": "image", "href": { "type": "external", "url": "https://…webp" }, "credit": "Artist" }`. The `href` follows the same internal/external rules as a book `cover`.
- **`list`** — `{ "type": "list", "items": ["…", { "type": "item", "name": "Trait", "entries": ["…"] }] }`.
- **`table`** — `{ "type": "table", "caption": "…", "colLabels": [...], "colStyles": [...], "rows": [[...]] }`. A roll table's title has no die in it: a heading "Lost Cellars (1d20)" over its table is `"caption": "Lost Cellars"` with `"d20"` as the first of `colLabels`.
- **`inset` / `insetReadaloud`** — a sidebar / boxed read-aloud block with `name` and `entries`.
- **`quote`** — `{ "type": "quote", "entries": ["…"], "by": "Speaker" }`.
- **`wrapper`** — passes styling/data through to a child entry without rendering a block of its own: `{ "type": "wrapper", "wrapped": { … }, "data": { "rd-my-flag": true } }`. To wrap several entries in one go, use `wrappeds` (an array) instead of `wrapped` — a wrapper takes one or the other, never both.

### Embedded statblocks

Statblocks embedded in book (or adventure) page content use a `statblock` entry. `tag` and `name` are **required**; `source` defaults to the book's. `slotSize` (top level, not inside `data`) caps the rendered height to avoid layout shifts while scrolling:

```json
{ "type": "statblock", "tag": "creature", "name": "Goblin", "source": "MM", "slotSize": "360" }
```

Allowed `slotSize` values are pixel heights: `"120"`, `"200"`, `"360"`, `"600"`, `"800"`, `"1000"`.

`tag` is the renderer tag of the embedded entity: `creature`, `spell`, `item`, `background`, `race`, `feat`, `optfeature`, `reward`, `object`, `vehicle`, `trap`, `hazard`, `deity` (deity also takes `pantheon`), and so on. Embedding converted entities is how a sourcebook avoids printing the same text twice. Put the entity in its own array (`monster`, `spell`, `background`, …) and drop a `statblock` entry where it appears in the chapter.

> The old shape `{"type":"statblock","data":{"creature":"Goblin"}}` is **invalid**: `data` is free-form metadata, and the schema rejects an entry without `tag` and `name`.

### Bestiary-style books

A monster book is a `book`/`bookData` pair plus `monster`, `monsterFluff` and `legendaryGroup` arrays:

- One `section` per creature family or chapter. Its prose ("Folklore", lore paragraphs, lair descriptions, adventure hooks) stays in the chapter.
- Each stat block is a `{"type":"statblock","tag":"creature",…}` entry at the point where it is printed.
- The same lore, without lairs or hooks, goes into `monsterFluff` (matched by name + source), and the creature gets `"hasFluff": true`.
- Only real lair actions and regional effects become a `legendaryGroup`. A lair that is just a location stays as book prose.
- Sub-headings the reader navigates by (each creature, each lair) should be listed in `book.contents[].headers`.

---

## Inline Tags

Book text uses the full inline-tag vocabulary inside its strings. Common ones:

- `{@book text|id|chapter|section}`: cross-reference within a book, e.g. `{@book see Chapter 2|LittleSourcebook|2}`
- `{@i text}` / `{@b text}`: italic / bold
- `{@creature name}` (`{@creature name|source|display}` for homebrew): link to a creature
- `{@spell name}`, `{@item name|source}`: link to a spell / item
- `{@area id|displayText|flags}`: link to a numbered map area, e.g. `{@area Droaam|197|x}`
- `{@race name|source}`: link to a species/race, e.g. `{@race Sahuagin|AtlasThornreach24}`
- `{@link text|https://…}`: external link

---

## Examples

### Example 1: Minimal chapter

A single section whose `name` matches a `book.contents` entry.

```json
{
  "id": "LittleSourcebook",
  "source": "LittleSourcebook",
  "data": [
    {
      "type": "section",
      "name": "New Subclasses",
      "id": "001",
      "entries": [
        "This chapter introduces two new subclasses for use in your campaign.",
        {
          "type": "entries",
          "name": "The Stormcaller",
          "entries": ["Stormcallers channel the fury of the open sky..."]
        }
      ]
    }
  ]
}
```

### Example 2: Front matter with image and rich entries

A Preface section opening with a credited image, then body paragraphs containing inline tags.

```json
{
  "id": "AtlasThornreach24",
  "source": "AtlasThornreach24",
  "data": [
    {
      "type": "section",
      "name": "Preface",
      "id": "000",
      "entries": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/img/AtlasThornreach24/Book/000-00-002.lighthouse.webp"
          },
          "credit": "Jane Doe"
        },
        "The Thornreach began as a map of one coastline, and the {@race Sahuagin|AtlasThornreach24} kingdoms offshore grew from there.",
        "This atlas builds on {@book My Little Sourcebook|LittleSourcebook}, so the two can be used together."
      ]
    }
  ]
}
```

---

## Schema Reference

The `bookData` array is validated against `5etools-utils/schema/brew/corpus-shared.json` (`#/$defs/wrappedAdventureBookDataArray`), the same definition `adventureData` uses; each entry's `data` resolves to `util.json#/$defs/adventureBookData`, an array of `entry.json` objects (minimum one). The metadata + table of contents live in the `book` array — see [book conversion](book-conversion.md). Keep `id` and `source` identical across the matching `book` and `bookData` entries.
