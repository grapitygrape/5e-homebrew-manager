# Citations `citation`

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
  "citation": [ ... ]
}
```

---

## What is a citation?

A **citation** is a footnote: a short piece of text that the rest of the file points to from several places. Books use them for margin notes, designer's notes, "items marked with an asterisk are new" notices and references to other publications.

Citations exist only in homebrew and have no list page on the site. A citation is shown as the popup that opens when a reader hovers over a <code>{@cite Name|Source|display text}</code> tag. The tag's third part is what the reader sees in the running text, usually a footnote number or mark:

```
The gate guards{@sup {@cite Gate Guards|MySource|1}} wave the party through.
```

That line shows a superscript "1"; hovering over it opens the citation named "Gate Guards". Wrap the tag in <code>{@sup …}</code> for a raised footnote mark; without it the mark sits on the line.

Use a citation when the same note is referred to more than once, or when the source prints real footnotes. A note that appears once is simpler as an inline <code>{@note …}</code> or an `inset` entry where it belongs.

<code>name</code>, <code>source</code> and <code>entries</code> are required.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The citation's name: the first part of every <code>{@cite …}</code> tag that points to it, and the popup's title. It doesn't appear in the running text, so pick a short label that says what the note is about (<code>"Gate Guards"</code>, <code>"New Content"</code>). Names must be unique within the source.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (not its <code>abbreviation</code>). It is the second part of the tag.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The note's text (strings and entry objects). Tags work here as anywhere: <code>{@link text|https://…}</code> for a web address, <code>{@book …}</code> or <code>{@adventure …}</code> for a chapter reference.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page of the source the note is printed on (optional).</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Label used in <code>{@cite …}</code> tags and as the popup title (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The note's text (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
  </tbody>
</table>

These four are the whole type. The citation object is closed (`additionalProperties: false`): there is no `_copy`, `alias`, `otherSources` or fluff.

---

## The `{@cite}` tag

| Part | Meaning                                                                                                       | Example       |
| ---- | ------------------------------------------------------------------------------------------------------------- | ------------- |
| 1    | The citation's `name`                                                                                         | `Gate Guards` |
| 2    | The citation's `source`. Without it the site looks in the 2014 Player's Handbook, so homebrew always needs it | `MySource`    |
| 3    | The text shown in place of the tag. Without it the name is shown                                              | `1`, `*`      |

Number the marks the way the source does. The same citation can be pointed to with different marks (`|1` in one chapter, `|4` in another), and several tags can share one mark.

---

## Examples

### Example 1: Minimal citation

```json
{
  "name": "Gate Guards",
  "source": "MySource",
  "entries": [
    "The guards use the veteran statistics from the basic rules. Their captain is described in chapter 2."
  ]
}
```

### Example 2: Full citation with a link

```json
{
  "name": "New Content",
  "source": "MySource",
  "page": 6,
  "entries": [
    "Magic items and spells marked with an asterisk (*) are new in this book. Their details are in {@book appendix B|MySource|9}.",
    {
      "type": "list",
      "items": [
        "Items marked with a dagger (†) need attunement by a spellcaster.",
        "Errata are kept at {@link the publisher's page|https://example.com/errata}."
      ]
    }
  ]
}
```

### Example 3: A citation and the entry that points to it

A file fragment showing both halves. The variant rule's text carries the tag; the `citation` array holds the note.

```json
{
  "variantrule": [
    {
      "name": "Rationing",
      "source": "MySource",
      "page": 31,
      "entries": [
        "A creature on half rations{@sup {@cite Half Rations|MySource|1}} counts each day as half a day without food.",
        "A creature that forages successfully{@sup {@cite Half Rations|MySource|1}} can share what it finds with one other creature."
      ]
    }
  ],
  "citation": [
    {
      "name": "Half Rations",
      "source": "MySource",
      "page": 31,
      "entries": [
        "Half rations are 1 pound of food and half a gallon of water for a Medium creature. Halve these again for a Small creature."
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **A citation nothing points to.** With no list page, a citation without a <code>{@cite}</code> tag is never seen. Add the tag at every place the source prints the mark.
2. **Leaving the source off the tag.** <code>{@cite Half Rations}</code> looks in the 2014 Player's Handbook and finds nothing.
3. **Naming the citation after its mark.** A citation named <code>"1"</code> collides with the next chapter's footnote 1. Name it for its subject and put the mark in the tag's third part.
4. **Leaving the mark out of the tag.** <code>{@cite Half Rations|MySource}</code> prints "Half Rations" in the middle of the sentence.
5. **Using a citation for a bibliography entry about the file itself.** Authors, the source's web address and its version belong in `_meta.sources` (see [meta.md](meta.md)).

---

## Schema References

- **Citation schema:** `5etools-utils/schema/brew/citations.json` — `#/$defs/citation`
- **Entry types:** `5etools-utils/schema/brew/entry.json`
- **`_meta` block:** [meta.md](meta.md)
