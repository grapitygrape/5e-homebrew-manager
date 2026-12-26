# 5e Homebrew Manager

A self-hosted Docker app and portable Windows app for managing, validating, customizing, and hosting your own 5e rules reference site to share your content and homebrew with your table. Optionally, you can integrate it all with Foundry VTT.

The primary goals of this tool are to:
1. Make it easy for DMs to share content with their players
2. Make it easy for DMs to make sure content in Foundry VTT is up-to-date
3. Make it easy for content creators to export their work across formats (markdown, JSON, Foundry VTT), and keep it up to date, with minimal maintenance and overhead so that they can focus on making new stuff rather than data entry.

So far, the tool helps with #1 and #2, and is working its way toward #3.

It helps you:

- Convert your content to a shareable format easily
- Validate your content with error checking and schema formatting
- Preview your content before publishing
- Pick content you own more easily
- Apply custom item pricing across all your content
- Manage shop, spell, and item lists, and send them directly to documents in Foundry (e.g. for Item Piles integration)
- Override content with your table's replacements, and enforce it in Foundry
- Run the site locally on your machine
- Publish your content to any number of Foundry installs, helpful if you're a module developer

---

## Quick Start: Docker Deployment (Recommended)

5e Homebrew Manager runs as a **single self-contained Docker container** that includes the Manager UI, the Foundry VTT bridge, a candidate preview server, and a read-only live site server for players.

Prebuilt multi-architecture images (`linux/amd64` and `linux/arm64`) are published automatically to **GitHub Container Registry (GHCR)**:

```text
ghcr.io/grapitygrape/5e-homebrew-manager:latest
```

You do **not** need to clone this repository or install Rust or Node on your server.

### Prerequisites

- Docker Engine with Docker Compose v2 (`docker compose`) — Linux, macOS, Windows Docker Desktop, or Synology DSM 7.2+ Container Manager.
- Enough disk space in `/data` for the source repositories you choose to clone (image repositories are optional and can be 15–30+ GB).

### 1. Create a folder with `compose.yaml` and `.env`

Download or copy [`compose.yaml`](compose.yaml) and [`.env.example`](.env.example) into a folder on your host, then rename `.env.example` to `.env`:

```bash
mkdir 5e-homebrew-manager && cd 5e-homebrew-manager
cp /path/to/compose.yaml .
cp /path/to/.env.example .env
```

> **Synology DSM users:** See [`SYNOLOGY-DEPLOYMENT.md`](SYNOLOGY-DEPLOYMENT.md) for a step-by-step Container Manager and Reverse Proxy walkthrough.

### 2. Sign in to GHCR (only if the package is private)

If the GitHub package is **private**, sign in once on your Docker host using a GitHub Personal Access Token (classic) with the `read:packages` scope:

```bash
echo "<YOUR_GITHUB_PAT>" | docker login ghcr.io -u <YOUR_GITHUB_USERNAME> --password-stdin
```

To allow unauthenticated pulls on any host (including Synology Container Manager without registry credentials), make the package **Public** on GitHub under **Packages → `5e-homebrew-manager` → Package settings → Change visibility**.

### 3. Configure `.env`

Open `.env` and set the values for your environment (defaults work out of the box on a standard Linux, macOS, or Windows host):

```dotenv
HBM_IMAGE=ghcr.io/grapitygrape/5e-homebrew-manager:latest
HBM_DATA_DIR=./data
PUID=1000
PGID=1000
TZ=America/New_York

# Public or LAN URL players use to reach the live site (:8080)
HBM_SITE_URL=http://your-host:8080

# Recommended if the Manager is reachable beyond localhost
HBM_AUTH_USER=gm
HBM_AUTH_PASS=change-me
```

### 4. Start the container

```bash
docker compose up -d
```

Verify the container is healthy:

```bash
docker compose ps
curl http://localhost:5052/api/health
```

Expected response: `{"ok":true,"name":"5e-homebrew-manager","version":"...","runtime":"container",...}`.

### 5. Complete First-Run Setup

1. Open **`http://<your-host>:5052`** in your browser.
2. On first boot, the **Setup** wizard opens automatically with container-ready defaults:
   - Repositories root: `/data/repos`
   - Live site deploy folder: `/data/site`
   - Homebrew deploy folder: `/data/site/homebrew`
3. Enter the GitHub URLs for your source repositories and click **Download / update all**:

| In Setup               | What it's used for                                                          |
| ---------------------- | --------------------------------------------------------------------------- |
| **Tools source**       | The rules site itself and official data (clones the app-supported version)  |
| **Homebrew files**     | Partnered and community homebrew                                            |
| **Homebrew utilities** | The official homebrew JSON schemas                                          |
| **Images source**      | Official site artwork (optional)                                            |
| **Homebrew images**    | Homebrew artwork (optional)                                                 |

You can re-run Setup any time from _Settings → Run setup again_.

### 6. Build and Publish Your Live Site

1. Go to **Deploy Site**.
2. Click **Prepare** to sync your repos and apply your homebrew, blocklist, item prices, and customizations to the working checkout (`/data/repos/5e`).
   - Preview the result immediately at **`http://<your-host>:5050`** (includes the in-page GM toolbar to block items, add items to shops, or send items to Foundry).
3. Check the **Review** list for any blocking issues.
4. Click **Publish** to mirror the prepared site into `/data/site`.
   - The read-only player site is immediately live at **`http://<your-host>:8080`**.

---

## Docker Reference

### Ports & Security

| Port        | Audience     | Service                                                               | Protection                                                 |
| ----------- | ------------ | --------------------------------------------------------------------- | ---------------------------------------------------------- |
| **`:5052`** | GM / Admin   | Manager Web UI, REST/SSE API, `/api/foundry/*`, `/api/bridge/*`       | Optional `HBM_AUTH_USER` / `HBM_AUTH_PASS` HTTP Basic Auth |
| **`:5051`** | GM / Foundry | Direct Foundry VTT bridge listener                                    | Foundry origin allowlist + optional `HBM_BRIDGE_TOKEN`     |
| **`:5050`** | GM / Admin   | Preview rules and tools site (`repo_5e` + GM toolbar)               | Optional `HBM_AUTH_USER` / `HBM_AUTH_PASS` HTTP Basic Auth |
| **`:8080`** | Players      | Live published rules and tools site (`/data/site` + `/img` + `/homebrew-img`) | Read-only static server (no Manager API or config access)  |

> **Security tip:** If you expose the site to players over the internet or a shared network, **only reverse-proxy or forward port `:8080`**. Keep `:5052`, `:5051`, and `:5050` on your private LAN/VPN or protect them with `HBM_AUTH_USER` / `HBM_AUTH_PASS`.

When `HBM_AUTH_USER` and `HBM_AUTH_PASS` are set, `/api/health`, `/api/foundry/{stream,result,state,status}`, and `/api/bridge/*` remain exempt so Docker healthchecks and Foundry VTT continue working without Basic Auth prompts (Foundry bridge requests are protected by the origin allowlist and optional `HBM_BRIDGE_TOKEN`).

### Persistent Volume Layout (`/data`)

All configuration, cloned repositories, custom assets, and the published site live under a single host-mounted `/data` directory (`HBM_DATA_DIR`):

```text
/data/
├── config/
│   ├── hbm-config.json          # Settings, repo URLs/locks, deploy targets, module toggles
│   ├── .env                     # Optional tokens for post-deploy scripts (e.g. Cloudflare)
│   ├── fonts/                   # Optional licensed theme fonts (.woff2 / .ttf)
│   ├── scripts/                 # Optional post-deploy scripts (.mjs / .js)
│   └── content/                 # content-replacement.json, home-page.html, item-prices.json, lists/
├── repos/
│   ├── 5e/                      # Homebrew rules and tools site checkout (candidate preview root on :5050)
│   │   └── homebrew/            # Your homebrew JSON and content-blocklist.json (Prepare builds from here)
│   ├── 5e-img/                  # Official images (mounted directly at :8080/img)
│   ├── 5e-homebrew/             # Community/partnered homebrew checkout
│   ├── homebrew-img/            # Homebrew images (mounted directly at :8080/homebrew-img)
│   └── 5e-utils/                # Homebrew schemas checkout
└── site/                        # Live published site (served read-only on :8080)
```

> **Zero-duplicate image hosting:** When serving the live site from this container, you do **not** need to enable the heavy _"Copy 5e-img"_ deploy module. Port `:8080` mounts `/data/repos/5e-img` directly at `/img/*` and `/data/repos/homebrew-img` at `/homebrew-img/*`, saving 15–30+ GB of disk space and making **Publish** complete in seconds.

### Environment Variables (`.env`)

| Variable                          | Default                                        | Description                                                                                 |
| --------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `HBM_IMAGE`                       | `ghcr.io/grapitygrape/5e-homebrew-manager:latest` | Docker image and tag to run (pin a release like `:0.7.0` if desired).                       |
| `HBM_DATA_DIR`                    | `./data`                                       | Host path mounted to `/data` inside the container.                                          |
| `PUID` / `PGID`                   | `1000` / `1000`                                | UID/GID that owns files inside `/data` (e.g. `1026` / `100` on Synology DSM).               |
| `TZ`                              | `UTC`                                          | Container timezone (e.g. `America/New_York`).                                                |
| `HBM_MANAGER_PORT`                | `5052`                                         | Host port mapped to the Manager UI (`:5052`).                                               |
| `HBM_BRIDGE_PORT`                 | `5051`                                         | Host port mapped to the direct Foundry bridge (`:5051`).                                    |
| `HBM_PREVIEW_PORT`                | `5050`                                         | Host port mapped to the candidate preview server (`:5050`).                                 |
| `HBM_SITE_PORT`                   | `8080`                                         | Host port mapped to the live site (`:8080`).                                                |
| `HBM_SITE_URL`                    | _(empty)_                                      | Public/LAN URL of the live site (`http://nas.local:8080` or `https://5e.example.com`).      |
| `HBM_SITE_BASE_PATH`              | `/`                                            | Optional subpath mount on `:8080` (e.g. `/5e`). Subdomain or dedicated port is recommended. |
| `HBM_PREVIEW_URL`                 | _(auto)_                                       | Public/LAN URL override for the `:5050` preview server.                                     |
| `HBM_AUTH_USER` / `HBM_AUTH_PASS` | _(empty)_                                      | Enables HTTP Basic Auth on `:5052` (Manager UI) and `:5050` (Preview).                      |
| `HBM_BRIDGE_TOKEN`                | _(empty)_                                      | Shared secret required by Foundry bridge requests when set.                                 |
| `HBM_FOUNDRY_URLS`                | _(empty)_                                      | Comma-separated allowed Foundry VTT origins for CORS (can also be managed in Settings).     |

### Updating or Pinning Versions

Pull the latest image and recreate the container (your `/data` volume is preserved):

```bash
docker compose pull
docker compose up -d
```

To pin a specific release instead of tracking `latest`, set `HBM_IMAGE` in `.env`:

```dotenv
HBM_IMAGE=ghcr.io/grapitygrape/5e-homebrew-manager:0.8.0
```

### Reverse Proxies & Synology NAS

If you put Nginx, Caddy, Traefik, or Synology DSM Reverse Proxy in front of `:5052`:

- Pass `X-Forwarded-Proto` and `X-Forwarded-Host` (honored automatically).
- Disable proxy buffering (`X-Accel-Buffering: no`) and enable WebSocket/SSE headers so live progress streams (`/api/events` and `/api/foundry/stream`) arrive immediately.
- Raise the proxy read timeout (e.g. `3600s`) so long-running `git clone` jobs and persistent Foundry SSE connections don't time out.
- Let it accept request bodies of 50 MB (`client_max_body_size 50m;` in Nginx, whose default is 1 MB). A world with many compendia answers **Send to Foundry** with more than that default.

Full Synology DSM 7.2+ instructions live in [`SYNOLOGY-DEPLOYMENT.md`](SYNOLOGY-DEPLOYMENT.md).

---

## Desktop App (Windows)

If you prefer running locally instead of Docker, each GitHub Release has a portable Windows `.zip`. There's no installer: unzip it anywhere and run `homebrew-manager.exe`.

- Keeps its config and data in a `data/` folder next to the executable, and by default puts the repos and the site in `repos/` and `site/` beside it. To update by hand, unzip the new version and move those folders into it.
- Requires **git** on your machine to clone and update the source repositories during Setup.

---

## Connecting Foundry VTT

In **Homebrew Files**, the Foundry button checks whether your open Foundry world already has each item, spell, feat, and feature—plus whether it has artwork, a description, and Activities—and lets you send items or shops directly into Foundry.

Because Foundry connects from the **GM's browser**, Foundry VTT can run anywhere (your desktop PC, another container on the same NAS, or a remote host).

### 1. Install `foundry-homebrew-bridge` in Foundry VTT

- **Option A — Install via Manifest URL (Recommended for Docker):**
  1. Open **Settings** in Homebrew Manager (`http://<host>:5052/settings`) and copy the manifest URL (`http://<host>:5052/api/bridge/module.json`).
  2. In Foundry VTT **Add-on Modules → Install Module**, paste the Manifest URL and click **Install**.
- **Option B — Direct Folder Install (Desktop or same-host Docker):**
  - On Desktop: add an install under **Settings → Foundry installs** with your Foundry `Data` folder and the app installs/updates the module automatically. Add one install per server (a dev server, say) to deploy and check each separately.
  - On Docker (same host as Foundry): uncomment the `/foundry-data` volume mount in `compose.yaml` and set the install's data folder under **Settings → Foundry installs** to `/foundry-data`.

### 2. Configure the Bridge

1. Enable **Homebrew Manager Bridge** in your Foundry world (**Game Settings → Manage Modules**).
2. Under **Game Settings → Configure Settings → Homebrew Manager Bridge**, set:
   - **Manager URL:** `http://<manager-host>:5052` (or `http://<manager-host>:5051`)
   - **Bridge Token:** matching `HBM_BRIDGE_TOKEN`, if you set one in `.env`
3. In Homebrew Manager **Settings → Foundry installs** (or by clicking **Allow** next to the Foundry badge on **Homebrew Files**), make sure your Foundry origin (e.g. `http://nas.local:30000`) is allowed.

See [`foundry-homebrew-bridge/README.md`](foundry-homebrew-bridge/README.md) for troubleshooting and [`docs/FOUNDRY-BRIDGE.md`](docs/FOUNDRY-BRIDGE.md) for protocol details.

### 3. Send a Book to Foundry

Homebrew text says what a feature does; Foundry needs it as attacks, saves, uses and effects. **Send to Foundry** has an AI app you already use (Claude, Codex or Gemini CLI) fill those in.

**Before you start:** install the AI app and sign in to it, and open your world in Foundry as the GM. In the desktop app the requests are sent for you. In Docker you copy each request into an AI chat and paste the answer back.

1. In **Homebrew Files**, open the file's menu and pick **Send to Foundry**.
2. **Translate.** Tick the kinds you want and press **Start**. A big book takes a while; you can stop, close the app and continue later. When it's done, a second pass compares every entry with the book, and redoes the ones it finds wrong.
   - **Untested** kinds start unticked. We haven't checked enough of them to say how often they come out wrong, so look those over yourself.
3. **Look over.** You only see the entries that need you, with the book's text beside what Foundry will get:
   - **Looks right** keeps it.
   - **Ask again** sends it back with your note, such as "the save should be Wisdom".
   - **Send as text only** puts the entry in Foundry with its text and no buttons.
4. **Send.** Pick the world, name the compendium folder and press **Send**. The book gets one folder with a compendium for each kind. **Manual Steps**, a journal in the same folder, lists what Foundry can't do by itself.

Good to know:

- Try a few entries on a test character before game night. The second pass catches many mistakes, not all of them.
- After you edit the homebrew file, open Send to Foundry again: only the changed entries are translated again.
- Sending a book again updates its compendia. Copies already on a character sheet stay as they are; drag the new version on to replace one.
- Changes you make to an entry inside the book's compendium are overwritten by the next send. Duplicate the compendium, or copy the entry into your world, to keep your own version.
- A spell your world doesn't have becomes a plain button with the spell's name. Send or install the spell, then send the book again to link it.

---

## The Views

| View                    | What it's for                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| **Dashboard**           | What's loaded, whether anything needs attention, and links to your preview and live sites.     |
| **Choose Content**      | Hide official or partnered sources, or single entries, from the site.                          |
| **Homebrew Files**      | Your homebrew files: scan for errors, open in the Parser, update from the homebrew repo, check against Foundry, deploy. |
| **Replace Content**     | Redirect links from an official entry to your homebrew replacement.                            |
| **Shops & Item Prices** | Manage custom item pricing and build shop lists to send to Foundry or embed in the site.       |
| **Conversion Guides**   | How to write each kind of homebrew entry, with a paste-to-check validator.                     |
| **Schema Reference**    | Every homebrew type's properties, generated from the schema, with a validator.                 |
| **Send to Foundry**     | Turn a homebrew file into Foundry documents and send them to your world. In a file's menu under **Homebrew Files**. |
| **Build New Source**    | Turn a book's text into a homebrew file.                                                       |
| **Homebrew File Builder**    | A JSON editor with a live outline, schema errors, and link checks for one file.                |
| **Customize Site**      | Turn bundled site customizations and Reskin on/off and apply them directly to your local site. |
| **Deploy Site**         | Build the next version of the site, review checks, preview on `:5050`, and publish to `:8080`. |
| **Source Data**         | Your site's version, what the next Prepare builds from, and update modes.                      |
| **Settings**            | Folders, URLs, Foundry bridge configuration, and deploy targets.                               |

---

## Updating Your Site

Each Homebrew Manager release bundles the exact upstream site version it was tested against so updates don't break customizations or the Reskin.

- **Tools source (`5e`)** tracks the **app-supported version** by default during Setup and Prepare. If it is ever ahead of or behind what your app supports, the **Dashboard** (plus **Customize Site** and **Deploy Site** when ahead) shows a banner with a one-click **Switch 5e to supported** button, and the top of **Source Data** says what the next Prepare will do about it. Each repo has a mode on **Source Data**: the site is **Supported**, **Pinned** or **Latest**; brew schemas and partnered brews are **Follows the site**, **Pinned** or **Latest**; image repos are **Pinned** or **Latest**.
- **Homebrew utilities (`5etools-utils`)** and **Homebrew files (`5e-homebrew`)** default to **Latest** so homebrew validation always uses the newest schemas.
- Prepare pulls **Site images** and **Homebrew images** unless Download is off for them in **Settings** (they load from GitHub) or they're pinned.
- When a newer upstream site release is out, update Homebrew Manager (pull the newer Docker image or restart the desktop app to update), then run **Prepare** to move `5e` forward safely.

### Prepare, Review, and Publish

1. **Prepare.** Syncs each repo according to its mode in **Source Data**, refreshes homebrew (keeping any file you've edited), blocks newly added sources (see below), applies your customizations, and rebuilds the offline cache. Nothing goes live yet—preview on port `:5050`.
2. **Review.** Lists anything that needs attention:
   - _Blocking_ items could break the published site (Prepare warnings, broken customizations, or homebrew that fails to parse).
   - _Tidying_ items are non-blocking checks for homebrew collisions, guide coverage, and schema alignment.
   - **Roll back to the live version** returns every repo to the version you last published.
3. **Publish.** Mirrors the prepared site to your deploy folders (`/data/site` in Docker) and runs any configured post-deploy scripts.

**Update and deploy**, at the top of the page, runs all three steps and pauses at Review if anything is blocking.

### New Sources Are Blocked Automatically

Each Prepare records known official books and partnered brews in `known-sources.json` beside `hbm-config.json`. On subsequent runs, newly introduced sources are automatically added to `content-blocklist.json` unless your own homebrew references them. Unblock them in **Choose Content**, or delete `known-sources.json` to start fresh.

### Keeping Homebrew in Step with the Site

The homebrew repo normally tracks its latest commit even when the site is pinned. Set **Partnered brews** to **Follows the site** in **Source Data** to keep them aligned in time.

---

## Configuration & Data Folder

Settings live in `hbm-config.json`, a plain human-editable JSON file resolved in this order:

1. `HBM_CONFIG_PATH` environment variable (`/data/config/hbm-config.json` in Docker),
2. OS app config folder (`%APPDATA%\Homebrew Manager\` on Windows, `~/.config/Homebrew Manager/` on Linux, `~/Library/Application Support/Homebrew Manager/` on macOS),
3. the application folder.

The folder holding `hbm-config.json` is the app's **data folder** (`/data/config/` in Docker). On startup the app creates these subfolders with a README in each explaining what goes there:

| Folder     | What goes in it                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `fonts/`   | Optional fonts used by the site theme and Reskin (Modesto Condensed, Sovereignty). Nodesto Caps Condensed is bundled as fallback. |
| `scripts/` | Optional post-deploy scripts managed on the Deploy Site page (reads API tokens from a `.env` file placed in this data folder).         |
| `content/` | `content-replacement.json`, `home-page.html`, `item-prices.json`, and `lists/*.json`.                                                   |

---

## Development & Contributing

Building from source, running locally, maintaining upstream site updates, CI/CD, and releasing are documented in **[`CONTRIBUTING.md`](CONTRIBUTING.md)**.

---

## License

[MIT](LICENSE). Bundled third-party files keep their own licenses: the upstream site code patched by the customizer ([`customizer/UPSTREAM-LICENSE.md`](customizer/UPSTREAM-LICENSE.md)), Nodesto Caps Condensed ([CC BY-SA 4.0](deploy-modules/_shared/nodesto/README.md)), and Font Awesome ([`static/vendor/fontawesome/LICENSE.txt`](static/vendor/fontawesome/LICENSE.txt)).

The book converter bundles SRD data ([`src/lib/engine/convert/srd-data.json`](src/lib/engine/convert/srd-data.json)) for books converted with no site data. This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") and the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC, available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 and SRD 5.2 are licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
