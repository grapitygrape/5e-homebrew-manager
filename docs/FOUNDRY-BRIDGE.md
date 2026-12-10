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
| `src/lib/engine/foundry/facts.ts` & `pull.ts`                                   | **Pure.** An entry and a Foundry copy as facts and the rows between them; the picks merged into an entry's `foundry*` fields.       |
| `foundry-homebrew-bridge/scripts/compare.js` (+ `lib/facts.js`, `lib/dehydrate.js`) | The `copies` and `dehydrate` commands: every copy of one entry with its facts, and one copy's art, activities and effects as Plutonium side data. |
| `src/lib/state/foundry-compare.svelte.ts`                                       | `CompareSession`: finds copies, groups them, builds the rows and merges the picks into the entry through the Parser's controller.   |
| `src/lib/components/parser/FoundryComparePane.svelte`                           | The Parser's Foundry tab over a `CompareSession`.                                                                                    |
| `src/lib/components/FoundryReportModal.svelte`                                  | The report UI.                                                                                                                     |
| `foundry-homebrew-bridge/`                                                      | The Foundry module.                                                                                                                |
| `src/lib/services/bridge-deploy.ts`                                             | Copies the module into Foundry's `Data/modules` from Settings.                                                                     |

Every judgement lives in the pure engine modules; the bridge only searches and
inspects. That's what makes the interesting behaviour testable without a running
Foundry.

## Compare and merge one entry

The Parser's Foundry tab sets the active entry (an item, spell, feat or class
feature) beside its copies in a connected world and merges chosen Foundry data
back into the file. It is Foundry to file only: nothing is written to Foundry, and prose
never comes back.

1. **Find copies** sends `copies` with the entry's candidate. The module
   returns every document with the entry's name (compendium packs, world items,
   items on actors; no fuzzy names) with its facts, its folder and its pack's
   module (module 1.12.0). The pane lists each copy by its Foundry name and
   where it lives, and sorts by `copyRelation`: imported by Plutonium from the
   entry's source, same source (a recorded book, or a pack whose module names
   the source), not recorded, or another book. Other books' copies fold away
   when there's anything better. It needs a
   world that advertises the `compare` feature (module 1.11.0); one without
   it is "too old", one that isn't connected is "not connected", and with two
   worlds the pane asks which. Changing the active entry doesn't search again.
   A copy that throws while it's read comes back in `failures` beside the
   rest, and the pane counts it (module 1.11.1; an older module sends none).
2. Picking a copy opens a dialog with one row per fact (`compareFacts`): same,
   differs, missing in Foundry, only in the text, no Foundry equivalent, or
   Foundry only. A fact neither side states makes no row. Under the facts it
   sends `dehydrate` and shows each side's activities and effects
   (`activity-view.ts`), whole from module 1.12.0, sparse before. From
   1.12.1 a block the activity doesn't override (activation, duration,
   range, target) shows the item's values, as dnd5e does, and a cast spell
   or summon profile shows its document's name instead of its uuid.
3. Ticking a take (art, activities, or a `foundrySystem` key) and clicking
   **Merge into entry** sends `dehydrate` for that copy and writes
   `foundryImg`, `foundryActivities`, `foundryEffects` and `foundrySystem` on
   the entry itself. A class or subclass feature gets `foundryImg` on the entry
   and the rest in its `foundryClassFeature` / `foundrySubclassFeature` record,
   since the schema allows no more on the feature. Activities are all or nothing, as Plutonium uses
   side-data activities in place of its own. Art is taken only from `icons/`,
   `systems/dnd5e/` or the web; a cast activity's spell and a summon's actor become
   `@tag[Name|Source]`, and any other UUID blocks taking activities, with the
   reason shown. dnd5e's own spells and creatures have no 5etools source, so
   from module 1.12.1 `dehydrate` lists them in `srd` (name, kind, rules
   year); the app finds each by 5etools' `srd` / `srd52` marks
   (`engine/foundry/srd.ts`, `POST /api/foundry/srd` in browser mode), so
   SRD "Arcane Hand" becomes `@spell[Bigby's Hand|PHB]`, and sends
   `dehydrate` again with those `tags`. An activity's activation, duration,
   range and target are left out as inherited only when the item has them (a
   spell; a weapon's range), as dnd5e's `canOverride`; a feat's stay (1.12.2).
   A cast activity with no art of its own gets its spell's portable art
   (1.12.3): Plutonium gives one without art the plain cast icon, where
   dnd5e would have drawn the spell's.
4. The merge changes that entry's text in the editor as one undoable change
   and Validate runs. Saving is a separate step.

The spec is `docs/superpowers/specs/2026-12-09-foundry-compare-design.md`; the
index and the Foundry page of the wider plan are not built.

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
