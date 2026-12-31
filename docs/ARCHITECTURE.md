# Architecture

Overview of how 5e Homebrew Manager is structured across the Svelte 5 frontend,
pure TypeScript engine, shared Rust core (`hm-core`), headless/desktop shells,
and companion packages. What it's for, the DM side and the creator side, is
at the top of the README; weigh changes against both.

For the Foundry VTT SSE bridge design, see [`docs/FOUNDRY-BRIDGE.md`](./FOUNDRY-BRIDGE.md).

---

## 1. Dual runtime

The SvelteKit config in `vite.config.ts` builds the same SvelteKit 3 + Svelte 5 codebase in two modes, both backed by the same Rust core (`crates/hm-core/`):

- **Docker / Web mode (`npm run dev:web` / `npm run build` + `server.mjs`):**
  `@sveltejs/adapter-node` frontend talking to the headless `hm-backend` Rust
  process (`crates/hm-backend/`) over local RPC/SSE (`127.0.0.1:5059`). Runs all
  views plus three embedded servers:
  - **`:5050`** — candidate preview server for the prepared site, with live
    item-price overrides and an injected GM toolbar (`site_browser.rs`).
  - **`:5051`** — Foundry VTT SSE bridge, allowlisted to _Settings → Foundry installs_.
  - **`:8080`** — read-only live published site server (`/data/site` + direct
    `/img` and `/homebrew-img` mounts).
  `hm-backend` also supports one-shot CLI pipeline runs (`hm-backend run <prepare|local|publish|full> [--dry-run]`), used by maintainer scripts.
- **Desktop app (`npm run tauri:build` / `npm run tauri:dev`):**
  `@sveltejs/adapter-static` SPA hosted in Tauri v2 (`src-tauri/`). Views call
  `src/lib/api/*`, which dispatches directly to Tauri commands wrapping `hm-core`.

## 2. TypeScript layers (`src/`)

```
routes/ (Svelte 5 UI) -> lib/api/ (Tauri or HTTP) -> lib/services/ -> lib/data/ -> lib/engine/
```

- **`src/lib/engine/`** — pure, total functions (no `fs`, no DOM, no `fetch`).
  Organized by domain: `audit/` (schema introspection, validation, guide
  coverage, content links, collisions, submission lint, generated enums),
  `merge/` (`_copy`/`_mod` copy-applier, merge pipeline), `format/` (display
  helpers, see below), `blocklist/`, `supersession/`,
  `foundry/` (wire types, candidates, report, replacements, what Send to
  Foundry lists and has sent), `export/`
  (homebrew → other tools: format-agnostic readers in `read/`, the Foundry
  dnd5e writer in `foundry/`; see FOUNDRY-EXPORT.md), `deploy-modules/`,
  and `item-prices.ts`. Relative imports keep their `.ts` extension so the
  engine runs directly under Node's type-stripping (`scripts/`) as well as Vite
  and Vitest.
- **`src/lib/engine/json-renderer/`** — a synced copy of the JSON renderer,
  which draws homebrew JSON as an HTML card, Obsidian or Discord Markdown, a
  Discord embed and plain text, worded as upstream words it. Never edit it:
  change its source, then `npm run renderer:sync` (the path is in
  `package.json`). `SYNCED.json` records a hash of every file and
  `npm run renderer:check` (in `verify`) fails on hand edits. It's a copy
  rather than a package because Node won't strip types under `node_modules`.
  `engine/preview.ts` is the one seam that uses it: a type the renderer has a
  card for gets that card, anything else its name and entries on the generic
  entries card. `components/preview/EntityPreview.svelte` and the Parser's
  `PreviewPane.svelte` show them.
- **`src/lib/engine/convert/`** — book markdown (and its PDF) →
  homebrew: creatures, spells, items, backgrounds, roll tables and the book
  text. See BOOK-CONVERSION.md.
- **`src/lib/engine/markdown/`** — a synced copy of 5e-markdown's `src/`: the
  markdown format a notes app and the converter share, the repairs for
  marker's PDF exports, page and bookmark mapping, and the PDF reader
  interface. Same rules as `json-renderer/`: change 5e-markdown, then
  `npm run markdown:sync`; `npm run markdown:check` (in `verify`) fails on
  hand edits.
- **`src/lib/engine/format/`** — display helpers shared by the UI and
  exports, whichever renderer drew the card. A helper that follows the site's
  wording lives in the renderer and is re-exported here; one that's the
  manager's own (list prices) is a file here; one only a renderer needs stays
  inside it. Import from `engine/format/` (or the engine barrel), never from a
  renderer's internals, so adding a renderer touches one file.
- **`src/lib/data/`** — I/O seam (`DataSource` / `FsDataSource`) and config
  types/loaders (`config.ts`). Reads local folders or `https://` URLs.
- **`src/lib/services/`** — orchestration layer combining `DataSource` and
  `engine/` (validation, scanning, blocklist/content index, replacements, item
  prices, guides, Foundry checks, bridge deployment).
- **`src/lib/api/`** — transport facade used by routes; selects Tauri commands
  in desktop mode or `/api/*` `fetch` in web mode.
- **`src/lib/ui/`** — shared UI primitives (`View`, `Panel`, `Card`, `Button`,
  `Badge`, `Banner`, `RowCard`, etc.) and synced `mimic/` theme tokens.
- **`src/routes/`** — Svelte 5 views: Dashboard (`/`), Choose Content
  (`/blocklist`), Manage Homebrew Files (`/files`), Replace Content (`/replacement`),
  Lists (`/lists`), Item Prices (`/lists/prices`; `/shops` redirects to
  `/lists`), Conversion Guides
  (`/guides`), Schema Reference (`/reference`), Homebrew File Builder (`/parser`),
  Customize Site (`/customize`), Deploy Site (`/deploy`), Source Data
  (`/sources`), Settings (`/settings`), and First-Run Setup (`/setup`).

### Send to Foundry and the Foundry tab

How they work is in [`docs/FOUNDRY-EXPORT.md`](./FOUNDRY-EXPORT.md).

`src/lib/engine/foundry/` (pure):

- **`send-log.ts` & `sent-copies.ts`** — what went to each world, and each document as it went and as Foundry stored it.
- **`doc-merge.ts` & `entry-merge.ts`** — what differs between the file, the last send and Foundry, for a document and for an entry.
- **`doc-parts.ts`** — pairs a document's parts (activities, effects and the like) between versions.
- **`doc-units.ts`, `doc-values.ts` & `doc-words.ts`** — which fields are one thing a person would name, when two are the same, and their words.
- **`html-tidy.ts` & `differing-part.ts`** — text as Foundry stores it, and the part of two long texts that differs.
- **`entry-undo.ts` & `held-docs.ts`** — what an undo puts back, and what sends were writing over.
- **`saved-edits.ts`, `make-edit.ts` & `apply-edits.ts`** — the values kept from Foundry, and putting them on a build.
- **`file-fields.ts`** — which field of the homebrew file a value from Foundry belongs in.
- **`json-edit.ts`** — sets a record's fields in the file's text, and leaves the rest of it as it is.
- **`world-merge.ts`** — makes one world's two sets of records one.
- **`found-copies.ts`** — what the View card says of each copy.

`src/lib/`:

- **`foundry-compare.ts`** — compares entries with a world; writes nothing.
- **`foundry-file.ts`** — tries which of Foundry's values can go into the homebrew file.
- **`foundry-update.ts` & `foundry-undo.ts`** — updates one entry there, and undoes it.
- **`foundry-keep.ts`, `foundry-merge.ts` & `foundry-steps.ts`** — what a send does about what's there already.
- **`foundry-hold.ts`** — keeps what a send writes over until it's seen in Foundry again.

`src/lib/state/`:

- **`foundry-tab.svelte.ts`** — which entry the tab is about, its cards and which is next.
- **`entry-update.svelte.ts`** — the Update card: comparing, picks, keeping Foundry's values in the file or the app, updating, undo.
- **`foundry-work.svelte.ts`** — results of writes, and asking a world one thing at a time.
- **`book-send.svelte.ts`** — one send from the Send to Foundry page, and what it asks first.

`src/lib/components/`:

- **`parser/foundry-tab/`** — `FoundryTabPane`, `CardList` and the `Prepare`, `Send`, `View` and `Update` cards, with `DifferenceTable`, `RunNote` and `press.ts` (where focus goes).
- **`foundry-send/`** — pieces the page and the cards share, such as `ReplaceQuestion`, `KeptEntries`, `SendProblems`, `LookDecisions` and `WaitingCalls`.

The bridge's part is `scripts/copies.js` with `scripts/lib/copies.js` (finds an
entry's copies, reads a compendium) and `scripts/world-uid.js` (the world's own id).

## 3. Shared Rust core (`crates/hm-core/`) & shells

`crates/hm-core/` holds all Tauri-free backend logic; `crates/hm-backend/`
(Axum HTTP/SSE daemon + CLI runner) and `src-tauri/` (Tauri v2 commands) are
thin wrappers over it.

- **`config.rs` & `data_folder.rs`** — resolves `hbm-config.json`
  (`HBM_CONFIG_PATH` → app data dir → repo root), repo update modes (`supported`,
  `pinned`, `latest`), and the sibling data folder (`fonts/`, `scripts/`,
  `content/`, `.env`).
- **`supported.rs` & `runtime.rs`** — resolves bundled resources across dev,
  portable, and Docker layouts and reads `customizer/upstream.json` as the single
  source of truth for the supported site version and compatibility status.
- **`repos.rs` & `upstream.rs`** — git inspection, shallow-friendly checkout of
  the supported `5e` tag/commit, locking, and upstream update checks.
- **`modules.rs` & `patch_runner.rs`** — loads and applies `deploy-modules/*/module.json`
  manifests (patches, copies, diffs, npm builds, node scripts on the data
  folder, item prices, module CSS).
- **`pipeline.rs`, `publish.rs` & `new_sources.rs`** — Prepare / Review / Publish
  pipeline: repo sync (keeping `5e` on the supported version by default while
  leaving `5etools-utils` and `5e-homebrew` on latest), auto-blocking newly added
  upstream sources (`known-sources.json`), applying enabled deploy modules,
  rebuilding `sw.js`, checking upstream script symbols, and mirroring/publishing.
- **`item_prices.rs`** — applies item price overrides to served/deployed JSON
  (kept in sync with `src/lib/engine/item-prices.ts` via shared fixtures).
- **`intake_overlay.rs`** — at Publish (and as the `:5050` preview serves brews), sets each deployed brew's accepted
  LLM intake fields (`{data}/content/intake/<brew>/overlay.json`, native
  5etools fields only) after its prices, as single-file deploy does (kept in
  sync with `src/lib/engine/intake/overlay.ts` via `fixtures/intake-overlay`).
- **`deployed_copy.rs`** — finishes each deployed copy at Publish, after the prices: gives `sw.js` revisions made
  from the deployed homebrew, so returning visitors fetch what changed, and points `open-search.xml` at the live site.
- **`server.rs` & `site_browser.rs`** — embedded Axum servers for preview
  (`:5050`), live site (`:8080`), and the in-page GM toolbar bridge.
- **`foundry.rs`** — embedded Foundry bridge Axum server (`:5051`) and bridge
  command registry.
- **`fs_cmds.rs` & `setup.rs`** — scoped filesystem commands and first-run
  repository cloning (cloning `5e` at the supported tag by default) / setup import.

## 4. Companion directories

- **`deploy-modules/`** — declarative site customizations (`module.json` +
  scripts/CSS/HTML patches) toggled in _Customize Site_ and bundled into releases.
- **`customizer/`** — tooling for maintaining the Reskin theme patch
  (`upstream.patch`, `upstream.json`, `patch-deploy/`) against the upstream site
  releases. `upstream.json` is also bundled as the app's supported-version manifest.
- **`foundry-homebrew-bridge/`** — Foundry VTT companion module installed from
  _Settings_; its pure `scripts/lib/*.js` helpers are unit-tested directly by
  Vitest alongside the manager.
- **`guides/`** — entity conversion guides and reference docs bundled into the
  app and audited against the brew schemas by `npm run audit` and
  `npm run guides:enums`.
- **`scripts/`** — Node CLI utilities (`dev-web.ts`, `site-apply.ts`, `audit.ts`,
  `guide-enums.ts`, `upstream-check.ts`, `upstream-update.ts`, `release.ts`).

## 5. Key invariants

- **Bring-your-own data:** No copyrighted site data or user homebrew is
  committed to the repo. All data folders (`5e/`, `homebrew/`, `data-sources/`)
  are gitignored and supplied by the user via `hbm-config.json`.
- **Plain files on disk:** All settings, blocklists, replacement maps, price
  overrides, and module manifests live as human-editable JSON/text files — never
  in an opaque database.
- **Unreleased features are dev only:** `RELEASED` in
  `src/lib/state/unreleased.svelte.ts` lists which of Send to Foundry, Build New
  Source, Browse Foundry and the Schema Reference's Foundry tab every build
  shows. For the others a release build draws no way in and their addresses go
  home. A new way into one of them asks
  `unreleased.shows('<feature>')`. In a dev build, Settings → Developer hides
  them the same way, to see what a release shows.
- **Verification:** `npm run verify` runs bundle checks, `svelte-check`, Vitest,
  `mimic:check`, guide coverage audit, and guide enum checks; Rust changes are
  verified with `cargo test -p hm-core -p hm-backend` and `cargo check --workspace`.
