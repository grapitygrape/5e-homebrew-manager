# v0.22.0

- Public release with improved file management and editor UI.
- Improved conversion wizard content handling and workflow.
- More conversion guides and schema references.
- Foundry Bridge 1.20.0

# v0.21.0

- Translate content to Foundry and update it to match Foundry's latest schema, for testing.
- Check a whole homebrew file with AI and undo its fixes.
- Choose whether to link to existing content in your world or create a new copy.

# v0.20.0

- Send to Foundry: translate, look over and send from one page, with a second AI read that checks each result against its text.
- Send only the entries you pick, or a single one.
- Replace Content rules apply to what you send.
- Build New Source can start from an existing homebrew file.

# v0.19.0

- The AI model now translates magic items, spells, backgrounds and creatures from their text.
- 32 new Conversion Guides, so every homebrew type has one, with examples.
- Conversion Guides and Schema Reference group types under headings.
- Send creature lists to Wild Shape, Polymorph and summon activities, and item lists as Item Piles merchants.
- Fixes to list sends: prices, scroll counts, encounters, containers and services.

# v0.18.0

- Manage Homebrew Files: open in one click, see what a file holds, and filter by Local only, Edited or Outdated.
- Update an edited file from the homebrew repo, keeping your edits, with Undo.
- Prepare no longer overwrites files you've edited.
- Smaller offline cache and faster site pages; publishing shows visitors the new content.
- Homebrew stays on the site when GitHub can't be reached.
- Better file manager and editor layout, and item pictures copied into Foundry as icons.

# v0.17.0

- Answer conversion requests with your own coding agent or an OpenAI-compatible API.
- Fix issues, Check content and the conversion wizard run with your agent, with review and history.
- Build New Source in four steps, with a summary of notes, record previews and change requests.
- Requires Node 24 or later.

# v0.16.0

- Build New Source: turn a PDF or markdown book into a homebrew file.
- Measures how much of the book each run keeps and holds a big loss for your approval.
- Bundles the SRD 5.1 and 5.2, so no site data is needed to convert.
- Replaces the Python conversion toolkit.

# v0.15.0

- Prepare for Foundry: an AI intake pass that fills in what a record needs to work in Foundry.
- Ships an intake skill for Claude Code and chat.

# v0.14.0

- New content renderers, shared with the previews.
- Schema Reference has a Foundry tab showing the dnd5e documents homebrew becomes.
- Export to Foundry includes copies of official records, creature spells and gear.

# v0.13.0

- A content renderer now lets you preview content within the homebrew parser
- Add a setting to turn Foundry integration off
- Sidebar layout changes
- Save off converted content for record-keeping
- Sidebar layout fixes
- Run Prepare from the repo plan and pull Homebrew images
- Clarify what Prepare will do to each repo
- Improve list handling, viewing, and formatting
- Improve the source data tab and information to make it clearer what the sources are for and what happens when you update
- Show each deploy action's log inside its own card

# v0.12.0

- Keep a portable copy's repos and site in its own folder
- Add fully featured list, shop, and table management, with syncing to Foundry across most document types, rollable tables, and more to create shops, fill inventories, and populate spell lists.
- Show Cancel instead of Back when rerunning setup
- Add a local-only site option and a clipboard fallback
- Warn in the Parser when a source has no colorNight
- Improve the homebrew conversion wizard flow
- Add collapse and JSON download to Parser outline type groups
- Recheck the Parser when brew files change on disk
- Restyle and reorganize the Parser
- Improve the world status checks on the dashboard and add a Foundry Bridge module update notification

# v0.11.0

- Fix Docker's homebrew folder to the 5e checkout
- Show run output under the section that started it
- Naming fixes
- Clean up the home page and additional theming settings for launch

# v0.10.6

- Add bulk selection to the blocklist matching the tools site options
- Fix additional docker build dependencies
- Keep Docker's homebrew in the 5e checkout and fix created folders

# v0.10.5

- Add a Get started card to the dashboard
- Add a bridge check for manifest installs
- Cleanup of some under-the-hood checks and dead routes / Foundry pass-through endpoints
- Turn on Reskin by default, added warnings when it's off
- Fall back to the preview URL when no live site URL is set
- Start new installs on the core books as when updating, link Add homebrew

# v0.10.4

- Update deploy to correctly deploy :latest

# v0.10.3

- Correctly use the guides shipped with the app

# v0.10.2

- Docker install fixes. Clean up the setup flow.

# v0.10.1

- More preparation for initial release. App and deployment cleanup, release script updates, styling fixes, docker deployment fixes, and more.
