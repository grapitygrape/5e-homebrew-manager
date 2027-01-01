# Send to Foundry: how the export works

How **Send to Foundry** (Manage Homebrew Files → a file's ⋮ menu) turns a
homebrew file into compendia in a connected Foundry world, and how to add a
type or another export format.

For the bridge connection itself, see [`FOUNDRY-BRIDGE.md`](./FOUNDRY-BRIDGE.md).

## Why it's ours

This is how the app's goals (see the README) reach Foundry, for a DM's own
homebrew and for a creator's published content. For creators, the cost
isn't the first conversion. It's keeping the Foundry version working every
time Foundry or dnd5e changes how it stores data. So the knowledge of
dnd5e's shapes lives in one place, the dnd5e writer (`foundry/dnd5e/`). When the system
changes, that writer changes, and everyone exports again. Stable ids mean
a new send writes to the same documents, so links into them keep working, and
what was edited in them stays ("Sending over what's there").

---

## The split

The manager builds the documents and the bridge module only writes them.

```
Manager                                                   Foundry world (bridge module)
  lib/foundry-export.ts
    read the file, and the site data files its copies name a base in
    (siteDataPaths, through the preview's cached reads)
    worldInfo ─────────────────────────────────────────►  write.js worldInfo()
                                                           (system, spell properties, statuses)
    for each type's compendium:
      packOpen ────────────────────────────────────────►  write.js openPack()  (make or empty it)
    json-renderer/foundry  (pure, synced from 5etools-rebuild; told each
                            compendium's id so documents can link; it builds
                            the whole book, and `choose` keeps what was picked)
      read/    site entry → what it does (format-agnostic)
      dnd5e/   that reading → dnd5e document data
    lib/foundry-pictures.ts
      pictureCopy, until none are left ────────────────►  pictures.js copyPictures()
    for each type's compendium:
      packWrite × batches of ≤25 docs / ~400 KB ───────►  write.js writePack() (create, keepId)
    ◄──────────────────────── written / replaced / refused per batch
  FoundryExportModal: progress, then the result
```

Neptunium isn't involved, and nothing format-specific lives in Foundry. The
bridge's three commands (`worldInfo`, `packOpen`, `packWrite`) would carry any
document another writer builds. Batching keeps every command inside the
bridge's default 15-second command timeout (no Rust change), and it moves the
progress bar: 391 spells write in about 2.4 s.

Every document gets a stable id from what it is (`ids.ts`: type, source, name),
so a second send finds the first one's documents and anything linked to them
keeps working. **Empty each compendium first** is there for a send that should
leave nothing from the last one behind. It needs the whole book ticked: with
less, the rest of the compendium would be lost.

## Sending part of a book

The creator ticks *rows*: a spell, a class with its features
(`engine/foundry/send-rows.ts`). `sendTicked` (`lib/foundry-send.ts`) runs the
export with a `choose` that says which of the built documents go:

- The whole book is always built, so ids, links and spell-level colours are the
  same whatever is picked. What isn't chosen is dropped before pictures are
  copied and anything is written.
- Some documents are in no row, such as the item a feature hands out. They go
  when something that goes links to them. The Spell Lists journal is one
  document for the book, and goes whole with any class, species, background or
  feat.
- Only a compendium that gets something is opened, so a part never makes an
  empty one. Links into one that isn't opened need its id, or they're written
  dead over ones that worked. So a part first reads what the world has: the
  compendium in the log while it's there, else the one that holds most of the
  type's documents. A module's ids are in its `module.json`.
- An entry sent before what it links to is logged with that (`unlinked`), and
  reads "Send again to link" once it has arrived.

## What the app keeps of a world

All of it is beside the book's run, in `content/intake/<book file>/`
(`services/intake-service.ts`). Undo in Look over touches none of it. Only a
file that isn't there counts as empty: one that's locked or damaged is an error
with its path, and nothing is written over it, as the next save would lose the
rest.

| File | What's in it |
| --- | --- |
| `foundry-send.json` | The ticks, and the log: a line for each entry in each world (`engine/foundry/send-log.ts`). |
| `foundry-sent/<world>/<compendium>.json` | The copies: each document as it last went (`engine/foundry/sent-copies.ts`). |
| `foundry-sent/<world>/undo/` | What each entry's last update replaced (`entry-undo.ts`), and one file of documents sends were writing over (`held-docs.ts`). |
| `foundry-edits.json` | The values saved from Foundry, for every world ("Values kept from Foundry" below). |

**The log.** After each compendium, every entry Foundry took whole, with what
goes along with it, gets a line: when it went, the hash of its text, the
creator's own Foundry data, its translation and the saved edits, the book and
rules its documents name as their source (`source`), and its documents'
uuids. It says what was sent, not what someone edited in Foundry since.

- Another hash later reads as "Changed since sent". So does another source,
  which comes from the file's first source and its edition; not on a line from
  before this was noted.
- A document the world no longer has reads as "Removed in Foundry", or "Missing
  in Foundry" when an update or a send took it out by accident.
- An entry sent before what it links to is logged with that (`unlinked`), and
  reads "Send again to link" once it has arrived.
- `prepared` says whether anything prepared for the entry may be in Foundry. It's
  noted before the first write, as one can stop halfway; when it can't be saved,
  nothing is written.
- An export as a module leaves the line of an entry that went to the world
  itself, until nothing it names is there any more and the app holds none of it
  as lost. Then it becomes the module's.

**The copies** have `sent`, the document as it went to the bridge, and `stored`,
what the compendium took, read back after the write. An edit in Foundry is a
difference from `stored`, as a write changes a little itself; a change in the
file is a difference from `sent`. The send is logged before it's read back, so a
world that stops answering costs no log line. After one read that fails, that
send reads nothing more, and a document it didn't get has no `stored`.

**The world's key** is its own id with a module from 1.20.0, else its address
(`worldKey`, `state/world-pick.svelte.ts`; "Which world it is" in
FOUNDRY-BRIDGE.md). What was kept under the address is merged into the id's when
a book is opened, compared, undone or sent there: the newer line of each entry,
the newer copy of each document, the newer undo with the lost documents only the
older one holds, the held documents, and the worlds the saved edits note
(`engine/foundry/world-merge.ts`). The log follows the files and the old folder
is renamed last, so a step that fails is said, the world's records can't be used,
and the next try finishes it. A damaged file is named, to be mended or moved out. An update at work meanwhile keeps its
own undo; an undo at work stops, and can be tried again.

The desktop app and the web app each save these files in turns of their own, so
two of them at work on one book can save over each other.

## Sending over what's there

Before its first write a send looks at what the world has
(`lib/foundry-keep.ts`), whoever sends and whatever a page showed. What's there
is compared and merged as an update is (below), with the picks a comparison
starts with, and what isn't there goes whole. So changes in the file go, edits
made in Foundry stay, and one changed in both keeps Foundry's and is named.

- A document with no copy that differs, or a module that can't hand its
  documents over: nothing is written, and the send asks first. The yes is for
  what was there when it asked; what changed since is asked about again, or left
  and named.
- Only an explicit yes writes over what's there: **Replace everything**, **Empty
  each compendium first**, the Send card's **Replace with a new copy…**, a
  "Replace" answer to a send's question, or a module export, whose compendia are
  its own. With an older bridge, pressing Send is also the yes for what the page
  named as overwritten. With 1.20.0, the first three show what would be lost
  first.
- A send of one entry asks about that entry's documents. What only goes along
  with it is merged by its own copy, or left alone and named.
- Left alone and named: an entry that can't be compared, a lost document (below),
  and an entry deleted in Foundry while something that went with it is still
  there.
- The Manual Steps journal is merged the same way (`lib/foundry-steps.ts`). One a
  GM deleted stays away until its notes change.

## Updating an entry

`lib/foundry-update.ts` brings one entry in a world's compendia up to the file,
as `lib/foundry-compare.ts` finds it and `lib/foundry-undo.ts` takes it back. It
never touches a world item or an actor on a sheet, and refuses an entry that only
went to a module.

- `compareEntry` builds the entry for this world and compares it with the copies
  and with what Foundry has, all in the form Foundry stores (`packRead`). Each
  difference starts with the file's version picked where only the file changed,
  and Foundry's where the GM edited (also for something the file no longer has).
  Without a copy each one has to be picked.
- A field dnd5e reads another in place of isn't listed: a spell's button goes by
  the spell's own casting time, range, duration and targets until its override is
  set. It isn't settled either (`unused`), so it's listed once it counts.
- `updateEntry` compares again. When anything differs from the list it was
  given, it writes nothing and returns the new one. Else it writes Foundry's own
  documents with only the picked differences changed, so their folder, ownership
  and other modules' flags stay. Each batch is read once more just before it's
  written: a document edited while the update runs is left alone and named.
- Parts someone added in Foundry, such as an activity, aren't differences:
  nothing is picked for them and they stay. `compareEntry` names them in `added`.
- A new document left out is offered again, not picked.
- Each write is read back at once, then the compendium's copies are saved, then
  the line. So when it stops in between, the copies it finds still tell the GM's
  edits; a line newer than its copies would make them count as none. When the
  copies can't be saved, the line isn't either. A document it didn't get back is
  kept as it was written.
- The copies and the line of what it left as it was say when that last went
  (`written`), so an update doesn't pass for a send.
- `noteVersion` is an update that keeps all of Foundry's, so it notes the version
  and writes nothing there. It's for an entry that reads as changed with nothing
  left to send.

### Undo

What an update replaces is saved first, in the entry's undo file; when that can't
be saved, the update doesn't start. There's one step for each entry in each
world, of the last update that did anything. One that wrote nothing in Foundry
can still have changed the homebrew file or the saved edits, and undoing it leaves
Foundry alone; after that the one before it is the last again. That goes back
over several, ten in all (`STEPS`), as each has a copy of what the entry was sent
as. An update that writes in Foundry leaves none before it. A version that was
only noted (`noteVersion`) is no step.

What an update does in the app comes before Foundry, so what undoes that is saved
by itself first (`appUndo`), and the update's own takes its place. A press that
stops in between can be undone too.

`undoUpdate` puts back the documents, the copies and the log line, also after an
update that stopped halfway, and can be tried again itself. When a document was
edited since, or it or the entry was sent again, it says so and does nothing
unless told to. Told to, it keeps what that send logged, deletes nothing an entry
was sent with, and names what it left. The undo is dropped only then, or once
everything is back. What it can't judge, as the book or an undo file couldn't be
read, comes with what that was (`unread`).

The edits the update saved in the app go after those, before the undo is dropped:
`editsDone` notes what saving them did to the list, and `undoneEdits` takes that
back, so what they took the place of is there again. An edit that was saved
again, cut or removed since stays as it is, told by its content and time. When
that can't be saved, the undo stays and can be tried again. An undo file from an
older app has only their ids (`saved`): those go, and nothing comes back. An Undo
of what a send took out touches none.

The edits stay in a document that a newer copy has them in (`keepsEdits`), or the
file's own value would read as a change to send: one that was sent or updated
since, by this entry or another that has it, also when that couldn't be logged,
and one the Undo leaves alone. A version that was only noted since doesn't count,
though the copies get its time. The rest of the same update's still go. The card
says how many do which, before and after.

What the update wrote into the homebrew file (`file`) goes back last, through the
open editor (`FilePutter`). Whether that can be is asked first, before anything is
written: when not, nothing is undone anywhere. An Undo that stops after that leaves
the file with the value the creator kept, and the card says so. Were it back
already, the file's own value would read as a change to send, and the next update
would write it over the GM's. It stays by the same rule as the edits, or where the
file was changed since. The card says which, before and after.

### Lost documents

The bridge replaces a document by deleting it first, so one can be lost: the
world closes in between, or Foundry takes neither version. That isn't the GM's
removal.

- An update's undo file has the only copy. Later updates leave the document alone
  and carry it along until Undo puts it back or a send really writes it again.
- A send keeps what Foundry has of each document before it writes over it
  (`lib/foundry-hold.ts`), in one file for the world, until it's seen there
  again. The entry's Undo puts those back first, and the next press undoes its
  last update.
- `compareEntry` names them in `lost`, with `bySend` for a send's. An entry that
  shares the document finds it in the other's undo file, and its `lost` names the
  `row` whose Undo has it; its own Undo leaves it to that one.
- An Undo puts back all it holds or nothing, so it's stuck while a compendium it
  writes to is missing in Foundry. Sending something of that type makes the
  compendium anew.
- A replacement counts a lost document's edits as lost unless an Undo can bring
  back that very version as things stand: that of an entry in the file, at least
  as new as the loss, with every compendium it writes to in Foundry (`lost` and
  `drops` in `foundry-compare.ts`; the cards and the Send to Foundry page both go
  by it). One an Undo keeps is named with that entry (`keptBy`), on the
  card and on the page, as its next update drops it. An undo file that may have
  it and can't be read counts as lost too, and
  is named.
- A document that left the file and stays in Foundry keeps its copy, though its
  entry's line drops it: only that tells whether "Empty first" loses an edit
  there. A send that makes a compendium anew drops the copies from before.
- An undo file can hold the only copy, so one that can't be read is never written
  over. When it's the entry's own, nothing is compared, updated or undone. When
  it's another's, the rest goes on, but a missing document that entry has too has
  no pick (`unsure` names it with the files), and Undo leaves it out and stays.

## The Foundry tab

The Homebrew File Builder's Foundry tab (`components/parser/foundry-tab/`, over
`state/foundry-tab.svelte.ts`) has cards for Image, Prepare, Send, View and
Update. View asks the world for every copy of the entry (`findCopies`). Update
(`state/entry-update.svelte.ts`) compares the entry once the cursor rests there,
and again after a save, a send, an update or an undo, or when asked; before a
replacement it always compares anew.

- A comparison builds the book a few times, so where that would hold the editor
  up (`SendBook.holdMs`) it waits for the card to be open. The Send card compares
  too when the world has none of the entry's documents left, as one may be lost.
- A new or changed text is to be prepared before Update compares it, when
  something prepared for the entry is in the app or, by its line, in Foundry. One
  that went as text is updated as text. For a line from before `prepared` was
  noted, only a comparison that would remove an activity or effect asks for it.
- A comparison that leaves nothing to send, pick or prepare notes the version by
  itself, except for an entry that's partly removed in Foundry.
- An update or an undo holds the book as a send does (`SendPage.writing`), so
  only one of them goes at a time.

## Values kept from Foundry

A creator who sets something right in Foundry can keep it, so the next build has
it, in every world: in the homebrew file where that has a field for it, and else
in the app.

### In the homebrew file

`withFileOffers` (`lib/foundry-file.ts`) adds to a comparison what of it can go
into the file (`inFile`), and its checkbox then says "Change it in this file too".

- `engine/foundry/file-fields.ts` is a table by kind of entry and unit: which
  field takes the value. It goes from fields to fields, and reads no sentence.
- The table only proposes. The entry is built from a file with only that entry in
  it, as it is and with the change, prepared data on. It's offered when its
  document then has Foundry's value and is otherwise the same, no other document
  it makes changed, and the brew schema finds nothing new wrong with the record.
  All are tried together, and one by one only when that fails. With nothing in
  the table for what's listed, nothing is built.
- Update compares once more, tries just the ticked ones, and writes the file
  before anything else. `ParserController.changeFields` does that: it reads the
  file on disk again, sets the fields in the editor's text as one change
  (`engine/foundry/json-edit.ts`), and saves as the page does. When it can't,
  nothing is changed anywhere. After a save that failed it reads the disk: the
  text can be there all the same. If not, the change goes from the editor too.
  When the disk doesn't tell, the Undo stays and the card says so.
- Nothing is offered for a file the editor can only show.
- What was prepared for the entry moves along with its text (`keepPrepared`), and
  a saved edit of the same value goes.
- When Foundry fails after that, the file keeps the value and the card says so.
- An entry with `_copy` isn't offered anything. Entries that copy this one, and
  magic variants of a base item, follow the file, as when it's edited by hand.

### In the app

`editFrom` (`lib/foundry-compare.ts`) makes a `SavedEdit` of a difference or an
added part, and `changeSavedEdits` keeps it in `foundry-edits.json`.

**Where they're applied.** `applyEdits` (`engine/foundry/apply-edits.ts`) puts
them on the built documents, after the prepared data and before the pictures: for
a send, an update, a module export, the Foundry version Build New Source saves,
and what the Send to Foundry page shows. The second read doesn't see them, as it
judges the translation.

**Saving.** Update has a checkbox, "Use this in every send to Foundry", on each
other difference picked as Foundry's and on each part added there, off with the
reason when it can't be saved. Its words come with each one (`Saving`). The ticked ones
are saved before the update is written, all or none, and only when Foundry and
the file are still as listed. An update always follows, also when there's
nothing else in it, or this world would read as changed since it was sent. When
it stops after that, the edits stay saved, and the card says so. It counts what
the app has afterwards (`savedOf`): several can become one edit, and one with
the file's own value only takes an earlier one out. Update lists an entry's
edits under what differs, and Prepare under the part each is of, with Remove,
and with why one isn't used. Update shows each one's value and the file's own,
both from the build it compared (`wordsNow`), as another field of the same value
can change while the edit is still used. One it can't tell has no row.

- Not kept: long text, a removed document, a part or value that points into this
  world (its compendiums, its documents, files in its folder), and what a
  creature's gear takes from a compendium's item.
- An edit holds the value the exporter wrote (`was`) and Foundry's (`now`). Once
  the build has another value than `was`, the edit is set aside: it changes
  nothing, and `compareEntry` names it in `aside`. A send, an update or a module
  export of its document says so in its warnings, and Prepare says why. In a
  world that got it, the difference is listed under both, with Foundry's picked.
  Saved again, it stands on the file's new value.
- A part's id means something only in one place. The exporter's follow position,
  and Foundry's are those of the send that made them. So an edit goes by what the
  build it was saved from says of the part: its id, type, name, and marks of the
  parts beside it. It's set aside when they don't say for sure which part it was.
  Foundry's id is kept with the edit too, by world, and only used in that world.
- A part kept from Foundry (added there, or gone from the file) gets an id of its
  own, `kept` and a hash, which no build makes. In the world it came from it's
  still paired with the id it has there.
- Foundry may store a field under a newer name than the exporter writes
  (`rarity`, `rarities`). Then the old field goes with the edit, or dnd5e would
  read that one.
- An edit that names added parts (`needs`) isn't used without them, so a tick on
  it ticks those too. `editsFrom` makes the edits of several ticked at once:
  changes in one part that was kept from Foundry are a single edit.
- With one saved, the app can pair another part than before. Then nothing is
  written yet, and the card shows the new list.
- An edit is part of the entry's hash, so the other worlds read "Changed since
  sent". So does this one, until its next comparison notes it.
- When the file can't be read, nothing is sent, updated, compared, exported or
  saved, and it's never written over.
- Undo of an update takes back those it saved ("Undo" above), so they're listed
  as edited in Foundry again. They're the book's, so another world that got one
  since reads "Changed since sent".
- Taken out with Remove, one that a world's noted version has is listed there as
  the file's change with the file's version picked, so the next update puts that
  back. One that was never noted there is listed as edited in Foundry again.

## What it can't do

- Tell every activity without a name apart. After the file changes one, it can be
  listed as new beside the old, and an edit saved for it set aside.
- Always apply an edit to a creature's gear, or one with compendium links, to a
  saved Foundry version or the page's shown documents: those builds copy gear or
  have no compendium links.
- Say whether a picture from Foundry's compendium art was changed: it's on both
  sides, so it reads as the document's own.
- Follow a link from another entry to a part whose id is another in Foundry,
  before that entry's next send. A link within one entry, such as a deck's table
  to a card's page, follows.
- Remove the compendia and folders an update made: Undo leaves them, empty.
- Mend a damaged undo file. The message has its path; moved away, the entry can
  be updated again, without what the file held.
- After an update that stopped, what it wrote before its copies were saved counts
  as edited in Foundry once the file changes there again, so Foundry's version is
  picked.

## Tables

A page or record can show a table by its name instead of printing it. The
exporter puts the table's rows there (`foundry/read/shown-tables.ts`), so the
text reads as the book does. A table with dice is a RollTable as well. One
without dice can't be, so it becomes a page of the **Tables** journal in the
rules compendium. In the list those are one row, "Tables without dice", whose
hash is of the tables' text: a new exporter doesn't make it read "Changed since
sent".

## One way in, two pages

Send to Foundry and Build New Source run the same translation
(`lib/intake-run.ts`): requests, checks, second read, accepted answers in
`overlay.json`. They share a homebrew file's answers, so moving between the two
pages loses nothing.

- **Send to Foundry** sends, and translates what is ticked. **Check the whole
  book** is the same run over every entry, and its second read also takes
  answers accepted before it.
- **Build New Source** changes the file itself. A run from a homebrew file
  (`lib/build-run/from-file.ts`, `build.fromFile`) starts at the Foundry stage.
  It has no source text, so nothing measures what the conversion lost.
  Discarding it leaves the answers.

Some answers are fixes to the homebrew file's own fields. The export uses them
from `overlay.json`. They are written into the file only when the creator asks
(`lib/state/source-fixes.svelte.ts`), after a copy in the run's `backups`. Only a
run from a text, whose file it made itself, writes them unasked.

## Where the code lives

| Path | Role |
| --- | --- |
| `src/lib/engine/json-renderer/foundry/read/` (synced) | **Pure, format-agnostic.** `spell.ts` reads a spell: casting time, range and area (from the fields, then the printed text), targets, duration, components and price, attack or save, damage and healing rolls with slot or cantrip scaling, inflicted conditions. `class.ts` reads a class or subclass level by level (below). `proficiency.ts` reads a proficiency block (fixed names, choices, categories), for classes now and backgrounds, species and feats later. `dice.ts` reads rolls from text; `text.ts` holds the sentence and tag helpers. `notes` lists what a reader saw but couldn't turn into data. |
| `src/lib/engine/json-renderer/foundry/dnd5e/` (synced) | **Pure.** The dnd5e writer. `index.ts` holds the type registry (`FOUNDRY_TYPES`), `exportForFoundry`, copy resolution and `writeBatches`. `spell.ts` turns a spell reading into an Item; `class.ts` turns a file's classes and subclasses into class, subclass and feature Items. `advancement.ts` builds dnd5e's advancement entries; `traits.ts` maps proficiency names to dnd5e's trait keys. `activities.ts` builds the shared activities, damage parts and condition effects; `html.ts` turns entries into a description in the official compendia's style; `ids.ts` makes the stable ids and compendium UUIDs; `compare.ts` scores documents against a reference compendium. |
| `src/lib/foundry-export.ts` | The orchestration above. `ExportIo` is injectable, so the flow is tested against a fake world (`state/foundry-export.test.ts`). |
| `src/lib/engine/json-renderer/foundry/dnd5e/reference.ts`, `reference-samples.ts` (synced) | **Pure.** The Foundry half of the Schema Reference: every document type the writers make (items, advancement, activities, damage parts, effects), each field with its type, what it holds and the homebrew field it comes from; examples are the made-up sample records exported. |
| `src/routes/reference/` | The Schema Reference page: a **Homebrew JSON** tab and a **Foundry (dnd5e)** tab. `?type=` carries the type across, so switching tabs shows a homebrew type as the document it exports to and back. |
| `src/lib/foundry-send.ts` | Sending what is ticked, and logging it. `readPresent` reads what a world has. |
| `src/lib/foundry-keep.ts`, `foundry-merge.ts`, `foundry-steps.ts`, `foundry-hold.ts` | What a send does about what's there already, and keeping what it writes over. |
| `src/lib/foundry-compare.ts`, `foundry-update.ts`, `foundry-undo.ts` | Comparing entries with a world, updating one there, and undoing that. |
| `src/lib/engine/foundry/doc-merge.ts`, `entry-merge.ts`, `entry-undo.ts` | **Pure.** What differs between the file, the last send and Foundry, for a document and for an entry; and what an undo puts back. |
| `src/lib/engine/foundry/saved-edits.ts`, `make-edit.ts`, `apply-edits.ts` | **Pure.** The values kept from Foundry: the list and its file, making one of a difference, and putting them on a build. |
| `src/lib/engine/foundry/differing-part.ts` | **Pure.** Two versions of a long text, cut to where they differ. |
| `src/lib/state/foundry-tab.svelte.ts`, `entry-update.svelte.ts`, `foundry-work.svelte.ts` | The Homebrew File Builder's Foundry tab: which entry it's about, its cards and which is next; Update; and what these share: results, and asking a world one thing at a time. |
| `src/lib/state/send-page.svelte.ts` | The Send to Foundry page: what is ticked, how far each entry is, and the run that translates them. |
| `src/lib/state/source-fixes.svelte.ts` | Fixes to the homebrew file: how many wait, writing them all, and the undo. |
| `src/lib/engine/foundry/left-out.ts` | **Pure.** The entries of kinds the exporter can't write, for the page to name. |
| `src/lib/components/FoundryExportModal.svelte` | "More options": a compendium name for each type that gets something (types the exporter can't write yet are listed too), an empty-first option, exporting as a module, progress, and the result with what the exporter couldn't carry over. |
| `src/lib/foundry-pictures.ts` | Copies the entries' pictures through the bridge and puts them in: icons, portraits, tokens, and those in a text ("Pictures" below). |
| `foundry-homebrew-bridge/scripts/write.js`, `scripts/lib/write.js` | The writer in Foundry. `lib/write.js` is pure: pack names, and the replace/create/refuse plan. |

## The world shapes the export

`worldInfo` reports what the world's system knows, and the writer only uses
that. A spell property such as a setting's own subschool goes in
only if the world defines it. A condition effect is only made for a status
the world has, and it uses the world's own icon. Anything left out is a
note in the result, not a failed document.

## A cast whose spell the world lacks

An item's or feature's cast (`item-spells.ts`, `feature-spells.ts`, a side-data
cast by tag) names a spell in the world's compendia. When the world hasn't got
it, the document gets a plain button in its place with the same id, cost and
uses, and a note; a later export into a world that has it makes it a cast.
Ids don't depend on the world, so a translated change always lands on the right
button.

Translating a book asks no world: `world.everySpell` makes every spell count as
there, linked by its tag (`@spell[Name|Source]`), so what the model and the
second read see has the casts the sent document will have.

## Links to the world's compendia

`worldInfo` also lists the spells and gear in the world's Item compendia
(name, type, uuid, rules version, a spell's level; bridge 1.12.0). A
creature's Spellcasting feature casts the spells found there, as dnd5e's own
monsters do, and copies onto the creature only the ones missing. Its gear
names the compendium item: on `packWrite` the bridge copies that item onto
the actor (1.13.0), keeping the export's id and quantity, and for a weapon
the stat block's name, text and attack. The dialog's "Copy spells onto each
creature" copies every spell instead. Copies of gear wait on the item writer.

The list (bridge `catalog.js` `linkTargets`) also has the creatures in the
world's Actor compendia (type `npc`, so a journal's `{@creature}` reaches one
the file lacks), the classes, subclasses, backgrounds and species a journal's
tags name, and each entry's dnd5e subtype (an item's `system.type.value`, so
a `{@feat}` never lands on a class feature of the same name). The dialog's
"Link to this world's own items and actors too" (`ExportRequest.worldTargets`,
`worldInfo`'s `worldDocuments`) adds the world's sidebar items (`origin:
"world"`) and actors (`origin: "actor"`). When several match, the exporter
(`links.ts` `findInCompendium`) picks a compendium's first (the source of
truth), then a world item's, then a world actor's (they may hold overrides
and fall behind; one copied from a compendium, `copied`, before one made in
the world), and only then by rules version and package.

What the GM replaces (Replace Content) is linked to its replacement. The world
has the rules, so `worldInfo` says for each one which of its entries is the
replacement (`replacements`, a compendium's before a world item) and which
entries a rule covers (`replaced`; bridge 1.19.0). `links.ts` then lands on the
replacement: casts (at its own level or higher, their button renamed), granted
and chosen spells, gear, and links in text. One the file itself holds counts
too. Without the replacement the link goes to the original. "Export as module"
keeps the originals: whoever installs it may not have the replacement.

Spell lists (a class's or subclass's spells, as dnd5e `spells` pages in a
"Spell Lists" compendium) only work once dnd5e has registered them: the
bridge registers every export's pages on each client's `ready`
(`spell-lists.js`), and again when an export writes them.

## Pictures

- An item's first picture is its icon.
- A creature's, vehicle's or object's first picture is its portrait. Its token is the
  one the file names (`tokenUrl`, `tokenHref`, or another creature's with `token`).
  With only one of the two, both show it.
- A book's or rule's pictures stand where its text shows them.
- The other pictures of a record go at the end of its lore: a biography's end, or
  under the description ("Lore" below).

Each picture in a text has its title and artist under it. The exporter names the web pictures and where their copies go (`picturesOf`), the bridge
(1.17.0, `pictureCopy`) copies them into Foundry's `assets/item-imports`, and
`usePictures` puts in the ones that arrived. When a copy fails, an item keeps
dnd5e's default icon and a text goes without that picture. A text
edited in Foundry is sent as it was saved, with the pictures it had then. A
picture already in the folder isn't copied again. `src/lib/foundry-pictures.ts` runs
this between building and writing; whatever goes wrong is one line in the
result, never a failed export. With an older bridge no pictures are copied.

## Lore

What the site keeps on a record's Info tab (`fluff`, or the file's `raceFluff`,
`spellFluff`…) goes under its rules, after a line: in the description of a spell,
feat, option, reward or item, on a rule's or language's page, and in a trap's or
object's biography. What a character is made of has it where dnd5e's own do, its
sections under headings:

| | Order |
| --- | --- |
| class | lore, then its page (see "Classes" below) |
| species | lore, then "X Traits": type, size, speed and every trait |
| 2014 background | lore, a line, then its proficiencies and features |
| 2024 background | its lines, then the lore |
| subclass | its introduction, then the lore |

Paragraphs the rules say already are left out. dnd5e posts a description to chat when something is used, so a
spell, feat, option or reward with lore has its rules alone as its chat description.

## Folders

An export's compendia go in one Compendium sidebar folder, named after the
file's title unless the request names another (`ExportRequest.folder`), as
the official modules put a book's compendia in a folder of their own.
Inside each compendium the exporter sorts documents into folders the way
dnd5e's 2024 compendia do (`foundry/dnd5e/folders.ts`): spells by level,
creatures by type, a class with its subclasses and their features, a
species' traits under "Traits", feats by category, optional features by
type. Folder ids are stable, like document ids.

The send step and the dialog show the folder's name and let you change it
(`FolderName.svelte`, `ExportRequest.folderName`, bridge 1.19.0). When the
book's compendia are all in some other folder, they say which one instead.

The bridge (1.15.0) makes the sidebar folder on `packOpen` and finds it
again by a flag after the GM renames or moves it; it never uses a folder it
didn't make (1.19.0); a compendium the GM moved to any other folder, another
book's included, stays there. `packWrite` makes a compendium's
folders before its documents (the first batch carries them). With an older
bridge, which doesn't answer `makesFolders`, the export makes no folders.
Why, and what's left to decide: [`intake/COMPENDIUM-FOLDERS.md`](./intake/COMPENDIUM-FOLDERS.md).

## Export as module

For a creator publishing a book: "Export as a module" in the dialog puts
the book's compendia in a Foundry module of its own, whose pack ids
(`<module>.<pack>`) are the same in every world, so links survive being
shared. Route (b) in [`intake/COMPENDIUM-FOLDERS.md`](./intake/COMPENDIUM-FOLDERS.md)
(decision 8): the manager writes only `module.json`, Foundry makes the
declared packs empty when the GM enables the module and reloads, and the
bridge writes into them live.

| Path | Role |
| --- | --- |
| `src/lib/engine/foundry/module-json.ts` | **Pure.** `buildModuleJson(brew, { keys, existing })`: id from the source's `json`, packs with short labels and the export's flags, `packFolders` in the bridge's `PACK_ORDER`, and what a second export keeps from the first. |
| `src/lib/services/foundry-module-export.ts` | Writes `<Data>/modules/<id>/module.json` in the install the world runs in; refuses a folder holding another module. Packs the creator added (scenes, macros) stay as they are. `POST /api/foundry/module` on the web. |
| `src/lib/foundry-module-export.ts` | `runModuleExport`: module.json, then the ordinary export with each type's compendium named by its module pack id and opened with `modulePackOpen`. |
| `foundry-homebrew-bridge/scripts/module-pack.js` | `modulePackOpen` (bridge 1.16.0, feature `modulePacks`): opens a module's pack by id, unlocks it, empties it with `clear`; until the module is enabled and loaded it says what to do (`lib/module-pack.js`). |

The dialog asks for the module's id (on the first module export only, then
locked) and version (each time, semver). The first export writes
module.json and stops with the bridge's message (enable the module, reload,
export again). Tests:
`src/lib/engine/__tests__/foundry-module-export.test.ts`,
`src/lib/state/foundry-module-export.test.ts`.

## Adding a type

1. A reader in `read/<type>.ts`, if the type needs one. A creature reader
   would reuse `dice.ts` and the activity reading.
2. A writer in `foundry/<type>.ts` returning an `ExportedDocument`. Use
   `activities.ts` for attacks, saves, damage, healing and effects.
3. One entry in `FOUNDRY_TYPES`: brew key, label, document class, writer.
   The dialog lists it, and the rest of the flow carries it unchanged.
4. Tests beside `__tests__/export-foundry-spell.test.ts`.
5. The type's fields in `foundry/reference.ts`, and a made-up record that
   exercises them in `reference-samples.ts`. `export-foundry-reference.test.ts`
   exports the samples and fails on any field the reference doesn't describe,
   and on any exported homebrew type with no Foundry type to switch to, so a
   writer change and its reference change land together.

A family whose documents link to each other (a class and its features) is
one entry with `writeAll` (the whole file at once) and `covers` (its other
brew keys), so they share a compendium. Links are compendium UUIDs:
`ctx.packs[key]` is the compendium's id, which the flow knows because it
opens every compendium before it builds.

## Classes

A file's classes, subclasses, class features and subclass features export
together into one compendium ("Test Book classes"), the way dnd5e's own
compendia keep them. Each class is a `class` item whose advancement levels a
character; each subclass is a `subclass` item; each feature is a `feat` item
(type "Class Feature") the advancement grants by UUID.

What a class carries over:

| From the site record | dnd5e |
| --- | --- |
| `hd`, `primaryAbility` | hit die and a HitPoints advancement; primary ability (any one, or all) |
| `proficiency`, `startingProficiencies` | Trait advancements at level 1 for a new character (`primary`): saves, skills, weapons, armor, tools, languages |
| `multiclassing.proficienciesGained` | Trait advancements for a multiclass (`secondary`); a kind both grant the same is one advancement with no restriction |
| a weapon or armor of those that dnd5e has no key for | an effect on the class, as on a feature, feat, species or background. The file's own (or a dependency's) plain weapon gets a base item id from its name ("gaffHook"), and the effect adds that id to the character's proficiencies. One in neither is named on the sheet as text. When a multiclass gains less, the effect says to turn it off. Not tools: half a tool entry breaks dnd5e's sheet, so a made-up tool stays a note |
| `classTableGroups` columns, `cantripProgression`, `preparedSpellsProgression`, `spellsKnownProgression` | ScaleValue advancements (`@scale.<class>.<id>`): numbers, dice and distances, only the levels where they change. Cantrips and prepared spells are `cantrips-known` and `max-prepared`, as dnd5e's own classes name them |
| `casterProgression`, `spellcastingAbility`, `preparedSpells` | spellcasting progression and ability; the prepared count from the scale, or the site's formula with `@classes.<class>.levels` and `@abilities.<ability>.mod` |
| "Spell Slots" and "Slot Level" columns, or a table of slots by spell level, that differ from dnd5e's | ScaleValues, and an effect on the class that sets dnd5e's number of slots from them (`system.spells.<slot>.override`). A slot level's scale starts where the class gains it, so the player isn't asked to confirm a 0; until then the effect sets 0, and a condition on the class's level turns the scale's count on. With a second spellcasting class the player turns it off |
| its lore (`classFluff`), traits and table | the description, as dnd5e's own classes have it: the lore, "Becoming a …" (2024) or the traits (2014), and the table by level with each feature linked. A description in the creator's side data stays in place of all but the lore |
| `classFeatures` | an ItemGrant per level. "Ability Score Improvement" and "Epic Boon" levels are AbilityScoreImprovement advancements; the first subclass level is a Subclass advancement; a feature listed again later (a use count going up) is granted once; a variant feature (`isClassFeatureVariant`) is an optional grant; an official feature the file doesn't have links to the entry the world's official class grants, or is copied when the creator asks (see "Official features a class lists") |

**Official features a class lists.** A homebrew class can list features of an
official one that its file doesn't have ("Rage|Barbarian||1"). The app reads the
official class and subclass documents of the world (dnd5e's own and the
`dnd-…` modules', `lib/foundry-official.ts`), which say what they grant at each
level, and links to those entries. One the world has nowhere is left out, with a
note, unless "Copy official features this world doesn't have" is ticked in the
send's options: then it is written with the class, from the site's data. The
choice is kept with the book's ticks (`foundry-send.json`), so an update of one
entry builds the same. It counts for Export as a module too.

A subclass gets its `classIdentifier` from its class's name, so a subclass
for a class the file doesn't have (an official class) still finds its class
in a world. Its opening feature is a container: the features it names are
granted, and its own text is the subclass's description. One of the subclass's
name that names no others is the description too, and stays a feature, since it
may hold rules. Any other feature's
`refClassFeature`/`refSubclassFeature` entries are options it describes, so
they're written into its text; `refOptionalfeature` entries become a list of
their names.

Choices made in the exporter, and why:

- **One compendium per file** for the whole family, like the official layout.
  Features link inside it, so exporting again keeps every link.
- **Rules follow the record.** `edition: "one"` is the 2024 rules, `"classic"`
  the 2014 rules, otherwise the file's. A half caster that rounds up (the
  site's `artificer` progression) is dnd5e's `half` under the 2024 rules and
  `artificer` under the 2014 rules, which round `half` down.
- **Identifiers are plain slugs** of the name (a subclass's short name), and a
  table column's identifier is its label's slug.
- **Ids are stable** from what a document is: `class:<source>:<name>`,
  `subclass:<class source>:<class>:<source>:<short name>`, a feature's uid
  parts; an advancement's from its owner's id, its purpose and level. A later
  send finds the same documents, and characters keep their choices.

Not carried over yet, and noted in the export report: choices from other
content (`optionalfeatureProgression`, `featProgression` other than Epic
Boon, which dnd5e models as ItemChoice advancements), `additionalSpells`
(always-prepared and expanded spells), features' own activities, uses and
scale values (a feature that grants a proficiency, an expertise or a scaling
die), starting equipment and wealth, and art.

## Vehicles

A vehicle is a `vehicle` actor, whichever of the site's six layouts it has:

| From the site record | dnd5e |
| --- | --- |
| `hull`, or `ac` and `hp` | Armor Class, hit points, damage and mishap threshold |
| `capCrew`, `capPassenger`, `capCargo`, `cost` | crew, passengers, cargo and price |
| `speed`, `movement`, `pace` | speed in a fight, and miles an hour on a journey |
| `actionThresholds` | the actions its crew gives it a turn; its actions spend them |
| `control`, `movement`, `weapon`, `station`, `actionStation` | stations with their own Armor Class, hit points, crew and cover: a siege weapon when it attacks, else vehicle equipment |
| `trait`, `action`, `bonus`, `reaction` | features |
| sections of the text headed Traits, Actions or Weapons | the same as those fields |
| any other text | the biography |
| `fluff`, or the file's `vehicleFluff` | its lore, under that text, then its pictures |

Choices made, and why:

- **Printed numbers.** dnd5e gives a vehicle no proficiency bonus, so attacks
  and DCs are written whole and add nothing of the ship's own.
- **Armor Class is "natural"**, not "flat": dnd5e lets no bonus or cover change
  a flat one, so a shield that adds 5 would do nothing.
- **No number is read from the text.** Many books have a ship's Armor Class and
  hit points only there. The translation is asked for each vehicle's own record
  and fills them in; without it the export notes say what is missing.
- **Its own answer never goes into the file.** The brew schema has no array for
  a vehicle's Foundry data, so `foundryVehicle` is only in the app's own store.
  A creator's own fields (`foundrySystem` on the vehicle) are read as ever.

An upgrade is an item (vehicle equipment, or a siege weapon) in a compendium of
its own, to drop on a vehicle's sheet.

## A creature's numbers

The sheet shows what the stat block prints:

- **Armor Class** is "natural", as a vehicle's. dnd5e adds the shield a creature
  holds to that, so the number is written without it, and an Armor Class changed
  in Foundry goes back into the file with it.
- **Passive Perception** is worked out by dnd5e. What the printed one differs by
  is a bonus to it, also for one that goes by its owner's bonus ("11 plus PB").
  A comment ("15 (20 when relying on smell)") is among the senses.
- **Challenge Rating**: a number with a comment is read, and the words go in the
  biography. Other words ("19+", "spell level") are the translation's: it gives
  the number, or a manual step says what to set.
- **No Challenge Rating** means no proficiency bonus in dnd5e, so the bonuses are
  written whole. One that goes by its owner's bonus isn't: its summon gives it.

## A creature's biography

In this order: a Challenge Rating's words, saves and skills that say more than a
number ("+5 (+7 in forest)"), its lore (`fluff`, or the file's
`monsterFluff`), its lair's regional effects, and its pictures. Lore copied from
an official creature is loaded and sent too. A stat block shown in the lore is a
link to it.

## Rewards

A reward or a cult's boon is a `feat` item, to drop on a character:

| From the site record | dnd5e |
| --- | --- |
| `type`: Blessing, Charm, Epic Boon | Supernatural Gift, with that subtype |
| `type`: Piety Trait | Piety Trait |
| any other `type` | Supernatural Gift without a subtype; the text leads with the type |
| `rarity` | in the text, after the type: a feature has no field for it |
| `additionalSpells` | casts. A charm's `limited` ones are uses of the charm that never come back |
| a cult boon's `abilityEntry`, `signatureSpells` | a list before its text |

Each type has a folder. A plain "Boon" gets no subtype: dnd5e's only boon is the
epic one, and many books have boons for lower levels. The translation says which
are epic. A used-up charm stays on the sheet with no uses left: nothing in dnd5e
removes a feature by itself.

## Character creation options

One is a `feat` item, to drop on a character:

| From the site record | dnd5e |
| --- | --- |
| `optionType`: SG, DG | Supernatural Gift |
| `optionType`: RF:B | Background feature; the text says it replaces the background's own |
| any other `optionType`, a creator's own too | a feature without a kind |
| `prerequisite` | the level it needs, and the rest in words |

The text leads with the type, and each type has a folder. The features an option
lists or shows, such as a transformation's boons and flaws, are links: the player
adds one when the character gains it.

## Bastion facilities

One is a `facility` item, for the Bastion tab of a character's sheet. dnd5e issues
its order, counts the days and takes the payment:

| From the site record | dnd5e |
| --- | --- |
| `facilityType` | special or basic; one of dnd5e's own by name ("Smithy") has its label |
| `level` | the level it needs; 5 when the record gives none |
| `space` | its size is the first one; a special facility that lists more can be enlarged |
| `hirelings` | how many it has at that size |
| `orders` | its order. dnd5e has room for one, and knows craft, empower, harvest, maintain, recruit, research and trade. Any other is a button |

What only the text says is the translation's: how many defenders it houses, what it
trades and at what profit, a charm or a benefit it gives.

## Journal pages

dnd5e has no document for a deity, a language, a cult, an action or an item group (a
page about a family of items, each of which is an item of its own). Each is a page in
the Rules compendium, in a journal for its kind, led by what the site shows beside its
text: a deity's alignment and domains, a language's speakers and script, an action's
time. An item group's page links its items. A mention of one in any other entry's text
links to its page. Its lore and pictures (a deity's symbol) come after
its text.

## Records shown in the text

Where a record's text shows another one in place (`statblock`), a description
says "See Name.", with a link when that record is in Foundry. Tables print where
they stand, and journals embed creatures, items, backgrounds and spells.

## Traps, hazards and objects

Each is an `npc` actor, as in dnd5e's own compendia, with "Trap", "Hazard" or
"Object" as its custom creature type:

| From the site record | dnd5e |
| --- | --- |
| `trap`, `hazard` entries | one feature with the whole text, led by its type line |
| an object's `ac`, `hp`, `size`, `speed`, immunities | the actor's own. The Armor Class is "natural", so cover and bonuses count |
| an object's `hp` in words ("three times your level") | a line in its text |
| `actionEntries` | an item each, as a creature's actions |
| `objectType` `SW` | the Siege Weapon subtype, and a folder of its own |

A trap has no fields for what it does, so the export says its text is unread and
the translation gives the feature its buttons: a save or an attack when it goes
off, a check to find it and one to disarm it. An Armor Class or hit points in that
text go on the actor. Traps and hazards share a compendium; objects have one.

## Where it's built

The readers, the dnd5e writers, the schema reference and `compare.ts` are
built and tested in 5etools-rebuild (`src/foundry/`), as one of the
renderer's outputs beside HTML, Markdown and Discord, and synced here with
the renderer into `src/lib/engine/json-renderer/foundry/` (`npm run sync`
there). Don't edit the synced copy; change it in 5etools-rebuild and sync.
The manager keeps the I/O (`lib/foundry-export.ts`, the bridge), the export
dialog and the Reference page.

## Adding a format

Add a sibling of `foundry/` that maps the same readings to its own shapes, and
an I/O module like `lib/foundry-export.ts` for wherever its output goes. The
readers stay shared.

## Measuring

`compare.ts` pairs documents by name and checks every field that changes how a
document plays: level, school, casting time, range, area, targets, duration,
components, each activity's rolls, saves and attack type, and conditions.
Descriptions and art aren't compared, and neither is a material's price (we
record it; the official packs leave it 0).

Score an export from 5etools-rebuild's folder. It reads the reference
compendia straight from the Foundry install (`FOUNDRY_DATA`, else
that repo's `scripts/foundry-data.local.json`), so nothing is dumped by hand; `npm run foundry:refs`
lists the compendium ids. Each compendium the export makes is scored with its
own comparison: spells as below, and classes by their class data and every
advancement by type and level, with granted features compared by the names
they point at (`compareClasses`). `--diffs out.json` writes every
disagreement.

```powershell
npm run foundry:compare -- path\to\brew.json --pack dnd5e.spells24
```

First results, against the official compendia:

| Exported | Reference | Fields that agree | Documents identical |
| --- | --- | --- | --- |
| Site XPHB spells (391) | the 2024 core rules' own Foundry module | 91.0% | 95 |
| A published adventure's spells (14), converted by the book converter | its publisher's Foundry module | 95.4% | 5 |
| The site's SRD 5.2 classes (12 classes, 12 subclasses, their features) | dnd5e's own `classes24` compendium | 91.7% | 150 of 219 |

Where the classes disagree: ItemChoice advancements (fighting styles,
invocations, metamagic, which the exporter doesn't make yet), features' own
advancements (a feature granting weapon masteries or expertise), subclass
identifiers (the official ones are hand-picked, such as `path-berserker`),
and a few features the site lists as their own items where dnd5e folds them
into another.

Where the remaining disagreements are, worst first, and what would close them:

- **Targets** (`affects` type and count). The official data is inconsistent, for example areas with and without "creature". Scaling counts like `@item.level - 1` aren't read yet.
- **Activity types** the writer doesn't make yet: `summon` (it needs creature profiles, so it waits for creatures), `teleport`, `check`, and spells with two activities (a smite's damage plus its save, a spell with two saves).
- **Conditions** the official data models as custom statuses ("marked") or leaves out (Command's prone).
- **Temporary hit points and hit-point maximum** heals (Aid, False Life).
