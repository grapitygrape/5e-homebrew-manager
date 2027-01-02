# Foundry bridge — architecture

How the manager's **Check Foundry** button works, and why it's built inside-out.

For install and usage, see
[`foundry-homebrew-bridge/README.md`](../foundry-homebrew-bridge/README.md).

---

## The constraint

The obvious design — manager `GET`s a Foundry URL — is impossible, and it's worth
being precise about why so nobody re-proposes it:

- A Foundry **module is client-side ESM**. It runs in the browser tab. It cannot
  open a socket, add an Express route, or run in Foundry's Node process.
- Foundry exposes **no HTTP API for document contents**. Since v11 compendium
  packs are server-side LevelDB, reachable only over its authenticated socket.
  There is no `/api/items` to call and a module cannot add one.

So the manager cannot pull. It has to be pushed to.

## The inversion

```
Foundry world (browser)                         Manager (hm-core bridge + UI)
        │                                                 │
   ready hook                                             │
        ├── GET /api/foundry/stream?world=…&system=… ────►│ BridgeState (foundry.rs)
        │                                                 │  registers client
        │◄── event: hello  { clientId } ──────────────────┤
        │◄── event: ping   {} every 25s ──────────────────┤
        │                                                 │
        │                                    [ user clicks Check Foundry ]
        │                                                 │ checkFoundry(file)
        │                                                 │  readHomebrew(file)
        │                                                 │  buildCandidates()   ← pure
        │◄── event: query  { requestId, candidates } ─────┤  foundry_ask → Future
        │                                                 │
   runQuery()                                             │
   ├ match names against pack indexes                     │
   ├ load only the matched documents                      │
   └ inspect img / description / activities               │
        │                                                 │
        ├── POST /api/foundry/result { requestId, … } ───►│ resolves foundry_ask
        │                                                 │  buildReport()       ← pure
        │                                                 │  → FoundryReport to the UI
```

**Open in Foundry** rides the same stream: `openInFoundry()` calls
`foundry_command` (`src/lib/api/foundry.ts` → Tauri IPC on desktop, or
`POST /api/rpc/foundry_command` proxied to `hm-backend` on web), which pushes
`event: command { requestId, action: 'open', uuid }`. The module opens that
document's sheet and pulls it to the front, then POSTs a `BridgeResult` to
`/api/foundry/result` like any query. The module lists `open` in its handshake
`features`, so the report can tell an outdated module apart from a broken one
instead of waiting out a timeout.

**Scan Foundry** and **Replace** (Replace Content) use the same `foundry_command`
channel: `action: 'scan'` (90s timeout, walking every actor/item using rules
from `engine/foundry/replacements.ts` and `scripts/lib/replacements.js` in
`scripts/scan.js`) and `action: 'replace'` (swaps an actor's item in place via
`scripts/replace.js`). Other pass-through UI commands ride the exact same path
in both desktop and web modes: `ping` (liveness check), `rules` (sync
replacement rules to world settings), `blocklist` (sync Neptunium's World
Content Blocklist), and `name` (show the defaults gist's `radioactive` name for
Neptunium in the module's messages; `src/lib/state/radioactive.svelte.ts`). `checkFoundry` (`/api/foundry/check`) and
`sendNeptuniumSettings` (`/api/foundry/neptunium`) evaluate homebrew files or
server config on Node in web mode (or in-webview on Tauri via
`src/lib/services/foundry-check-service.ts`) before calling `foundry_ask` /
`foundry_command`. Desktop's site-browser loot/item imports also push
`action: 'send'` over the same bridge. Worlds report their active enforcement
toggles via `POST /api/foundry/state`.

**Browse Foundry** (the `/foundry` page, module 1.14.0) uses the same channel
to list everything the world has: `catalogPacks` names every Item, Actor,
JournalEntry and RollTable compendium the GM can see, plus the world's own
items and actors, with their sizes; `catalogRows` then returns one slice of one
of them (1,000 rows, about 200 KB, four asked for at once), so no answer
outgrows a POST or the 15-second command timeout. Rows come from compendium
indexes (`pack.getIndex({ fields })`), so no document is loaded. One row per
document is built by `scripts/lib/catalog.js`. The page draws them as a tree
(`src/lib/engine/foundry/catalog-tree.ts`): the sidebar folders a compendium is
in (`path` of its source), then the folders a document is in (`path` of its
row). A module up to 1.20.0 sends neither, and the tree goes by package. Each
document's button opens it with `open`. Filtering is
`src/lib/engine/foundry/catalog.ts`; the page's state is
`src/lib/state/foundry-browser.svelte.ts`.

**Compare Foundry items to local content**, on the same page (desktop only),
has the creator's agent compare each picked document with the local entry it is
a copy of (official data and every homebrew file), and says "None found" where
there is none. **Paste text to verify** does the same with text the creator
pastes: all at once, where a document's part runs from the line that is its name
to the next such line, or a document at a time. Comparing writes nothing.

**Update Foundry**, in either window, corrects what was found. The agent gets
the whole document, the differences left ticked and the creator's notes, and
answers with the fields to change. Before anything is written, each field has to
be there to change, `packRead` says whether Foundry takes the result and keeps
every change (if not, the agent is asked once more with the reason), and the
document must still be as it was when the agent got it. The version from before
is saved under `content/foundry-backups/` in the app data, in the form Foundry's
Import Data takes; Undo puts it back while the app is open. A compendium's
document is written by `packWrite`. The world's own items and actors are updated
in place (`packWrite` with `world:Item` or `world:Actor`), as deleting an actor
would leave its tokens without it; reading and writing those needs a module
after 1.20.0 (features `worldRead`, `worldWrite`).

**Send to Foundry** uses the same channel: `worldInfo`, `packOpen` and
`packWrite` (module 1.11.0). The manager builds finished documents itself and
the module only writes them into a compendium, in batches. These get 180
seconds, not the 15 a sheet gets: the first look through every compendium of a
big world is slow. An answer may be up to 50 MB (`RESULT_LIMIT` in
`foundry.rs`, `BODY_SIZE_LIMIT` on the web): `worldInfo` for a world with a
hundred compendia is about 2 MB. One that's turned away, by the manager
or by a proxy in front of it, is followed by a short error (1.19.0), not silence. See [`FOUNDRY-EXPORT.md`](./FOUNDRY-EXPORT.md).
Since module 1.16.0 (feature `packLayout`) `packOpen` finds an export's
compendium by the export it holds (`source` and `key` in the pack's metadata
flags, with the pack's own name, so a GM's Duplicate isn't taken for it;
`scripts/packs.js` `findExportCompendium`, the one lookup, which also
takes a pack `id`), never by label, makes new ones with the short `label` and
the export's `flags`, and lays them out in the book's folder
(`scripts/lib/pack-layout.js`). It answers `layout` and `reload` (dnd5e reads
a book's `display` flag only at load).
Since module 1.19.0 (feature `bookFolder`) `bookFolder` says what the book's
folder is called in the sidebar, or would be, and `packOpen`'s `renameFolder`
renames it. When the book's compendia all sit somewhere else, `stays` names
that folder: an export leaves them there. The book's folder is only ever one the bridge made: beside another
of the same name, such as an official module's, it is called "… (Homebrew)", so
deleting one can't delete the other's compendia.
Since module 1.17.0 (feature `pictureCopy`) `pictureCopy` copies an export's
pictures into `Data/assets/item-imports`: the GM's browser fetches each one
and saves it with Foundry's upload. The rules are in
`scripts/lib/pictures.js`: http(s) addresses and that one folder only, real
picture files up to 15 MB, no SVG, and never over a file already there. It
answers within the default command timeout, with what it had no time for as
`left`, and the manager asks for those again.

**Finding and comparing an entry** (module 1.20.0; features `findCopies` and
`packRead`, code in `scripts/copies.js` and `scripts/lib/copies.js`). All three
get the 180 seconds. The manager never asks an older bridge: `lib/api/foundry.ts`
refuses, as an old `packWrite` would ignore `remove` without a word.

- `findCopies` lists every document with a wanted name and type: in any
  compendium, whatever **Exclude compendiums** says, and among the world's own
  items and actors, but never a `character` actor. Names come from the lists
  Foundry already has loaded; only matches are opened, six compendia at a time.
  A compendium's copies say which folders of the Compendium sidebar it's in,
  outermost first (`where.path`, left out at the top). A compendium with a
  match that couldn't be opened is named by its label in `unread`, so the
  manager doesn't take what's in it for gone.
- `packRead` returns documents of one compendium by id (`stored`, with the ones
  it lacks in `missing`), and the documents it's handed in the form Foundry has
  them (`forms`, null for one it won't take). It writes nothing, and a locked
  compendium stays locked. One the compendium lists but Foundry can't load is in
  `unreadable`, not `missing`: a comparison or an undo stops there and names it.
  `packWrite` won't replace such a document either, as it couldn't put the old
  one back: it's in `failed`, and the old one stays.
- `packWrite`'s `remove` deletes documents after the write: only ids the
  compendium has, and none that the same call also hands it. `removed` counts
  them, and `notRemoved` lists the ones still there, by id, name and reason.
  `failed` is only for documents and folders it was refused. A document there
  has its `id`, so of two by one name it's clear which, and `lost: true` when the
  one it was to replace is gone: deleted, and Foundry wouldn't take it back.
  When it can't look whether the old one is still there, the reason says that
  isn't known, and there's no `lost`. A delete that ends in an error may have
  gone through: what it left in place is in `failed`, the rest is written. A
  folder has no `id`, nor has a document without a usable one of its own, and an
  older bridge gives none: then the manager goes by name. A compendium
  `packWrite` finds locked is locked again when it's done; an export's was
  unlocked by `packOpen` and stays unlocked.

**With a module before 1.20.0** (`lib/api/foundry.ts` and the pages):

- View and Update say the module needs updating.
- Prepare works, and so does Send from 1.16.0 (`tooOldToSend`). Before 1.20.0 a
  send can't read what's there, so it replaces it: the page warns first, or asks.
- `packWrite`'s `remove` is refused before anything is written.
- The world says no id of its own, so it's told by its address.

**Which world it is** (module 1.20.0, `scripts/world-uid.js`). A world's id is
its folder's name, so two installs can each have a "test". The bridge keeps a
random id in a world setting that isn't shown (`world-uid`) and says it when it
connects (`worldUid`). Any GM's client makes it before it connects, when the
server has none. The setting has a fixed document id, so of two clients at once
the server refuses the second (that one shows Foundry's red message, once), and
each reads the id back from the server. A GM who connected without it connects
again, once nothing has run for ten seconds: a send is several commands to one
connection. What the manager keeps of a world (the log of what was sent, the
copies, the undo files) is under the world's id with that (`worldKey` in
`state/world-pick.svelte.ts`), so it's the same at any address. An older bridge doesn't say it, and the world is told by its address.
What was kept under the address is merged into the new key when a book is
opened, compared, undone or sent there: the newer line of each entry, the newer
copy of each document, and the newer undo with the lost documents only the older
one holds (`engine/foundry/world-merge.ts`). What was kept at another address
stays there until the world is opened at that one, as it could be another
install's. When records were under both, they're merged, and the old folder is
renamed `foundry-sent/merged-...`, which nothing reads or deletes; else the old
folder is just renamed to the new key's. If a step fails, that's said, the world's records can't be used, and the
next try finishes it. A damaged file is named, to be mended or moved out. An
update that's at work meanwhile keeps its own undo, with what was lost elsewhere
added; an undo at work stops, and can be tried again. A world copied to another
folder name is another world; one copied to another install under the same name
counts as the same one.

Going back:

- To a module before 1.20.0: the world is told by its address again, where
  nothing is kept now. Its entries read "In Foundry, version unknown", an update
  can't tell a GM's edits, and an earlier update can't be undone. Nothing is
  deleted: with the newer module back, the records are there, and what was sent
  in between is merged into them.
- To a Foundry backup from before the id: the world gets a new id, so what was
  kept under the old one isn't found, and nothing brings it over. It stays in the
  app's data folder. A backup from after the id has the same id, and its records.

`forms` and `stored` compare field by field. Both are `toObject()` of a document
built by the compendium's class for that compendium, which fills in defaults,
migrates to the running dnd5e and puts compendium art on both. Building one
puts it in no collection. A write also does what `forms` can't show (read in
Foundry 14.371 and dnd5e 6.1.2):

- `_preCreate`: an item or actor with no `identifier` gets one from its name; a
  weapon or tool with no activity gets a default one; an item in a compendium
  loses the "gear" property; a creature's or vehicle's token gets its size, and
  an actor's token its picture.
- Other modules' `preCreate` hooks.
- The server's own cleaning of what it's sent, HTML included.

So a send reads back what each compendium took and keeps it as `stored` beside
what went (`engine/foundry/sent-copies.ts`). An edit in Foundry is a difference
from that, not from `forms`. The send is logged before it's read back, so a
world that stops answering costs no log line. After one read that fails, that
send reads nothing more; a document it didn't get has no `stored`.

An update (`lib/foundry-update.ts`, "Updating an entry" in FOUNDRY-EXPORT.md)
does it the other way round: each write is read back at once, then come the
compendium's copies, then the line. The
copies it finds still tell the GM's edits if it stops in between; a line newer
than its copies would make them count as none. A document it didn't get back is
kept as it was written.

**Lists** (the Lists page's Send to Foundry and Import from Foundry) ride
`foundry_command` too: `listTargets` (what the world offers for a list's
kind), `listSend` (a dry run returns the plan; a real send runs it and says
what landed and what failed) and `listRead` (a document back as entries).
LISTS-PLAN.md has the design and what each feature flag added. Since module
1.18.0 a creatures list also goes to a Transform or Summon activity (feature
`listActivities`; target kinds `transform` and `summon`, on world items and
items actors own), and the picker can make a new merchant, encounter or
feature (`new:merchant`, `new:encounter`, `new:transform`, `new:summon`). The
bridge adds `listMerchants` to its handshake only when a shop module (Item
Piles or Peddler) is active in the world. The manager sends each item's
shown price as its `cost`, so Foundry charges what the list says.

The oneshot channels in `crates/hm-core/src/foundry.rs` (`BridgeState::ask` and
`BridgeState::command`) make `foundry_ask` and `foundry_command` read like
ordinary async calls despite the request and its answer arriving on two
unrelated HTTP connections.

## Where the code lives

| Path                                                                            | Role                                                                                                                               |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/engine/foundry/types.ts`                                               | The wire contract. Both sides' single reference.                                                                                   |
| `src/lib/engine/foundry/candidates.ts`                                          | **Pure.** Homebrew doc → things to look for. Owns the source-type → Foundry-subtype map.                                           |
| `src/lib/engine/foundry/report.ts`                                              | **Pure.** Raw matches → judged report. Owns "best match", "gap", "ambiguous".                                                      |
| `src/lib/engine/foundry/replacements.ts`                                        | **Pure.** Replacement mappings → Foundry scan/enforcement rules.                                                                   |
| `crates/hm-core/src/foundry.rs`                                                 | Shared Rust bridge: in-memory client registry, SSE stream, pending-request map, and CORS origin allowlist (`:5051` or `hm-backend`). |
| `src/hooks.server.ts` & `src/lib/server/backend.ts`                             | Proxies `/api/foundry/{stream,result,state,status}` and `/api/rpc/*` (`foundry_*`) to `hm-backend` in web/Docker mode.             |
| `src/routes/api/foundry/{check,neptunium}` & `src/lib/services/foundry-check-service.ts` | Evaluates homebrew files and Neptunium settings (on Node in web mode, or in-webview on Tauri) before calling `foundry_ask`/`foundry_command`. |
| `src/lib/api/foundry.ts` & `src/lib/state/foundry.svelte.ts`                    | Client-side `foundry_command` / `checkFoundry` wrappers and the shared reactive polling + auto-sync store.                         |
| `src/lib/components/FoundryReportModal.svelte`                                  | The report UI.                                                                                                                     |
| `foundry-homebrew-bridge/`                                                      | The Foundry module.                                                                                                                |
| `src/lib/services/bridge-deploy.ts`                                             | Copies the module into Foundry's `Data/modules` from Settings.                                                                     |
| `src/lib/engine/json-renderer/foundry/` (synced), `src/lib/foundry-export.ts` | **Pure** exporters (homebrew → Foundry documents) and the Export to Foundry flow; see FOUNDRY-EXPORT.md.                          |
| `foundry-homebrew-bridge/scripts/write.js`                                      | Writes exported documents into a world compendium (`worldInfo`, `packOpen`, `packWrite`).                                         |
| `foundry-homebrew-bridge/scripts/copies.js`, `scripts/lib/copies.js`            | Finds an entry's copies and reads a compendium (`findCopies`, `packRead`); `lib/` is pure: which names match, and what a copy is. |
| `foundry-homebrew-bridge/scripts/pictures.js`, `scripts/lib/pictures.js`        | Copies an export's pictures into Foundry's data folder (`pictureCopy`); `lib/` is pure: what is accepted, and the pacing.         |
| `foundry-homebrew-bridge/scripts/catalog.js`, `scripts/lib/catalog.js`          | Lists the world's compendiums and their rows for Browse Foundry (`catalogPacks`, `catalogRows`), and what an export can link to (`linkTargets`, for `worldInfo`); `lib/` is pure and shared. |
| `foundry-homebrew-bridge/scripts/spell-lists.js`, `scripts/lib/spell-list-register.js` | Registers the spell lists an export wrote (`spells` pages in its "Spell Lists" entry, found by the entry's `exporter` flag) with dnd5e on every client's `ready`, and again when an export writes them. |
| `foundry-homebrew-bridge/scripts/list-send.js`, `scripts/lib/list-send.js`, `scripts/lib/activity-profiles.js` | Sends a list to a target and reads one back (`listTargets`, `listSend`, `listRead`); `lib/` is pure: the plan, matching, and a Transform or Summon activity's profiles. |
| `src/lib/engine/foundry/list-send.ts`, `src/lib/components/ListSendModal.svelte`, `ListImportModal.svelte` | **Pure** labels, confirms, new targets and shown prices for a list send; the Send and Import dialogs. |
| `src/lib/engine/foundry/site-check.ts`, `site-fix.ts`, `pasted-text.ts`, `src/lib/state/site-check.svelte.ts` | **Pure** requests, answers and checks of the comparisons and of Update Foundry; their state, runs and writes. |
| `src/lib/engine/foundry/catalog.ts`, `src/lib/state/foundry-browser.svelte.ts`, `src/routes/foundry/` | **Pure** filtering and filter choices; the page's state and loading; the Browse Foundry page.                            |

Every judgement lives in the pure engine modules; the bridge only searches and
inspects. That's what makes the interesting behaviour testable without a running
Foundry.

## Two managers, one module

Web/dev mode (`:5173`, proxied to `hm-backend`) and the desktop app (`:5051`)
are separate processes, each hosting its own `crates/hm-core/src/foundry.rs`
client registry. The module's Homebrew Manager URL setting takes a list, and its
default names both, so a world shows up in whichever is running without
configuration. 1.0.0's single `http://localhost:5173` default is migrated to the
list on the GM's next load.

When a stream fails the module closes it and probes `/api/foundry/status` to
learn why, rather than letting `EventSource` retry blindly:

- **403** → refused. The 403 carries CORS headers so the module can read it.
  It warns once in Foundry and retries every 5s.
- **network error** → nothing listening. Backs off to 30s, quietly.

The pure parts (URL parsing, status precedence, retry pacing, reading a probe)
are in `foundry-homebrew-bridge/scripts/lib/connection.js`, tested from Vitest.

## Why the state is in memory

`crates/hm-core/src/foundry.rs` keeps everything in in-memory maps inside
`BridgeState`, per process. A connection is only meaningful while both sides are
up — there is nothing worth persisting, and a restart is recovered by the
module's own reconnect backoff. Consequences to know about: restarting
`hm-backend` or the desktop app drops every client (they come back within ~5s),
and this will not work across multiple backend processes behind a load balancer
without a shared broker. Neither matters for one GM on one machine.

## Security

`/api/foundry/{stream,result,state,status}` is the cross-origin surface exposed
to Foundry tabs. `crates/hm-core/src/foundry.rs` allows exactly the origins
listed under _Settings → Foundry installs_ (both directly on `:5051` in desktop
mode and via `hm-backend` behind `src/hooks.server.ts` in web/Docker mode) —
not `*`.

With `*`, any page in any tab could open a stream (leaking your homebrew entity
names) and POST fabricated results into a pending check. The allowlist gives
that setting a real job beyond the Dashboard link.

An empty list means no cross-origin bridge at all. That's the safe default.

Each refusal is remembered for ten minutes (origin, handshake world name,
time), and the Files view shows an **Allow** button per refused origin, which
adds it to the list (`POST /api/settings/foundry-origins` on web, or in-webview
settings save on desktop). That route sits outside `/api/foundry` on purpose, so
an allowed Foundry page can't widen the list itself. The world name is
spoofable, so the button names the origin. Anything that reaches the bridge's
port can appear there; Allow only what you recognise.

## Turning Foundry off

`app.foundryEnabled` (_Settings → Foundry installs_, or the switch on the
Dashboard's Get started card; missing means on) turns the whole integration
off. The bridge then answers every cross-origin request with 403 before the
allowlist is read, so nothing is noted as refused and there is no Allow to
offer. The next status read ends every connected world's stream, and
`ask`/`command` fail. The site browser script is served with
`globalThis.__hbmFoundryOff = true` prepended, so it doesn't play Rivet's part
and the site draws no send buttons; a page open when it's turned off hides them
from the next status poll (`data-hbm-foundry="disabled"`). In the app,
`state/foundry-enabled.svelte.ts` gates every Foundry view and stops the
bridge poll. The saved installs stay, for turning it back on.

## Testing

```bash
npm test    # includes src/lib/engine/__tests__/foundry-{match,report}.test.ts
```

`foundry-match.test.ts` imports the _Foundry module's own_ `lib/match.js` and
`lib/inspect.js` across the repo boundary, and `src/lib/engine/foundry/report.ts`
(covered by `foundry-report.test.ts`) shares
`foundry-homebrew-bridge/scripts/lib/sources.js` directly with the module's
replacement matcher. That's deliberate: matching, inspection, and source-alias
normalization each have one implementation, and it's the one that ships. Those
files (`lib/match.js`, `lib/inspect.js`, and `lib/sources.js`) must stay free of
`game` / `ui` / `document` for this to keep working.

`foundry-report.test.ts` covers the manager-side halves — candidate extraction
and report judgement — with no bridge involved.

## Extending

- **New homebrew type** → one entry in `TYPE_MAP` (`candidates.ts`). The module
  needs no change; it searches whatever it's handed.
- **Monsters / Actors** → `TYPE_MAP` supports `docClass: 'Actor'`, but
  `search.js` currently only indexes Item packs, and `system.activities` is
  meaningless for Actors. Expect to add a fourth check ("has items/attacks")
  and a second row shape.
- **A fourth check** → add the field to `FoundryMatch`, compute it in
  `lib/inspect.js`, add it to the `Gap` union and `gapsFor()`, then a column.
