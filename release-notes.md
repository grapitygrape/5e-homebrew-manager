# Unreleased

- Send to Foundry: your AI app turns a homebrew file into Foundry documents with working attacks, saves, uses and effects. Each one is checked against the book, and you only look at the ones it isn't sure about. Then the book goes to your world, with a journal of anything left to set up by hand. It's in a file's menu under Manage Homebrew Files.
- Build New Source: turn a book's text into a homebrew file, then send it on to Foundry.
- Prepare no longer overwrites homebrew files you've edited. It only replaces a file that matches a version in the homebrew repo's history.
- Manage Homebrew Files: click a file to open it, see what it holds in plain words, and filter by Local only, Edited or Outdated against the homebrew repo.
- Update from repo: bring the homebrew repo's changes into a file you've edited. Your edits stay, you decide anything you both changed, and Undo puts the previous version back.
- Export to Foundry: each book's compendia sit in a folder named for it, with short names ("Spells") in a fixed order, a colour per book and shaded spell levels; a parent folder and the colours are in Settings. A deck's cards always go with it, and site card art shows. Bridge 1.16.0.
- Export to Foundry: an item with a picture in its homebrew gets it as its icon, copied into Foundry's `assets/item-imports`. Bridge 1.17.0.
- Export to Foundry: you can name the book's compendium folder, and it never shares a folder with another module's of the same name. Bridge 1.19.0.
- Export to Foundry leaves alone a compendium you duplicated, moved to another folder or made yourself, so sending a book again only updates its own.
- Export to Foundry: items that come with a subclass, species or other feature get their own Items compendium. Each file has its own Manual Steps journal.
- Export to Foundry works in worlds with many compendia, where it stopped with "Foundry did not answer within 15s".
- The site's first visit downloads about 60% less: homebrew and books are saved for offline use when a page first loads them. Each has a switch under Customize Site, Smaller offline cache.
- Site pages open faster when the site has a lot of homebrew, most of all the home page.
- Homebrew no longer disappears from the site when GitHub can't be reached.
- Returning visitors see new homebrew prices, blocklist changes and removed homebrew after a publish.
- The browser's own search box for the site searches your site, using the site address in Settings.
- Publish leaves out the site's tests, source zips and other files visitors never load.
- Conversion Guides: 32 new guides, so every homebrew type you can write has one (character options, facilities, cults and boons, objects, languages, diseases, statuses, skills, senses, encounter and name tables, spell lists, item lookups and more). Every guide has examples, checked against the schema.
- Conversion Guides and Schema Reference list types under headings (Items, Spells, Creatures, Characters, Rules and reference, World and adventure). So does Pick types in the conversion wizard.
- Lists: send a creatures list to a Wild Shape, Polymorph or summon activity in Foundry, on a world item or one an actor owns.
- Lists: an items list sent to an actor makes a working Item Piles merchant, with the prices the Lists page shows. New merchant makes one from the Send dialog. Groups and encounters are targets too.
- Lists: fixes to sends found against a live world: prices, scroll counts, encounters, containers, entries your replacement rules swap, and services that sold only once. Bridge 1.18.0.
- Homebrew File Builder: the outline beside the editor shows on narrower windows, and the menu starts collapsed there to leave it room. A collapsed menu opens when you hover over it, on any page.
- Replace Content only warns about a mapping when its replacement is blocked. Blocking just the original is fine: links to it still open the new version.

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
