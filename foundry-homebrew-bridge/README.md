# Homebrew Manager Bridge

A Foundry VTT module (v13–v14, dnd5e) that connects a world to the
[Homebrew Manager](../README.md). With it the manager can:

- **Check Foundry**: show which entries in a homebrew file already exist in the
  world, and whether each has artwork, a description and Activities.
- **Open** a matched item's sheet in Foundry.
- **Replace** superseded items on character sheets, and swap them on import.
- **Send** from the Site Browser to the world directory or to an actor.
- **Send a list** (items, spells, creatures, a table) to a shop, a sheet, a
  folder, a compendium or a feature, and read one back.

The world connects out to the manager. Foundry opens no port, and the manager
never calls into Foundry. [`docs/FOUNDRY-BRIDGE.md`](../docs/FOUNDRY-BRIDGE.md)
explains how that works.

## Install

1. In the manager, add an install under **Settings → Foundry installs** with its data folder and save. Each install is deployed and checked on its own.
   The manager copies the module into `Data/modules/foundry-homebrew-bridge`, and
   recopies it whenever it changes. **Deploy bridge** does it on demand.
2. In Foundry, enable the module in your world and reload.

To work on the module, link it instead so edits show up on reload. The manager
won't copy over a link.

```powershell
New-Item -ItemType Junction `
  -Path   "<Foundry Data>\modules\foundry-homebrew-bridge" `
  -Target "<path-to-repo>\foundry-homebrew-bridge"
```

## Connect

A GM must be logged in to the world. The module connects to the desktop app
(`localhost:5051`) and the dev server (`localhost:5173`), whichever is running.
When it's connected, the manager's Files page shows a green
**Foundry: &lt;world&gt;** badge.

The manager only accepts worlds listed in its **Settings → Foundry installs**. If it
refuses one, click **Allow &lt;origin&gt;** next to the badge.

## Settings

World settings, GM only.

| Setting                             | Default         | Does                                                       |
| ----------------------------------- | --------------- | ---------------------------------------------------------- |
| Homebrew Manager URL                | `:5051, :5173`  | Managers to connect to, comma-separated.                   |
| Connect automatically               | on              | Connect when the world loads.                              |
| Replace superseded items on import  | on              | Add the replacement instead, and post a chat message to confirm or undo it. |
| Tell players about replaced items   | on              | Show a banner on the sheet of a replaced item.             |
| Search world Items                  | on              | Search the Items directory as well as compendiums.         |
| Exclude compendiums                 | _(empty)_       | Pack ids or prefixes to skip, e.g. `dnd5e.`                |
| Fuzzy name matching                 | on              | Fall back to close names. Those matches show as Ambiguous. |
| Fuzzy threshold                     | `0.72`          | Higher is stricter.                                        |
| Max matches per entry               | `8`             | Matches reported per homebrew entry.                       |
| Announce checks in chat             | off             | Post a notice on every check.                              |

Two menus sit in the module's settings. **Bridge Status** shows each
connection and has a **Rebuild index** button. **Scan Characters for
Replacements** finds replaced items on every character sheet and swaps the
ones you pick.

## Send to Foundry

**Send to Foundry** in the manager (a homebrew file's ⋮ menu) builds Foundry
documents from the file and writes them into world compendia here, one per
type. Sending again writes to the same documents and keeps what was edited in
them (with a module before 1.20.0 it replaces them). The manager does the
conversion; this module only writes, reads back and finds what it's asked to.

Since 1.16.0 a book's compendia sit in a Compendium folder named for the
book, with short names ("Spells") in a fixed order: book, adventure, rules,
classes, optional features, species, backgrounds, feats, spells, spell
lists, items, creatures, tables, decks, cards. Each compendium is found
again by the book and type it holds, not its label. A compendium you move to
another folder stays there, and so does the book's folder; otherwise the
book's folder follows the manager's parent folder setting. A copy you make
with Foundry's Duplicate is yours: an export never writes to it. A new book's
compendium opens as dnd5e's table of contents after a reload.

Since 1.19.0 the export casts, carries and links what you replace things with
(Replace Content), and the original when this world lacks the replacement.

Since 1.17.0 an item whose homebrew shows a picture gets it as its icon. The
module copies the picture into `Data/assets/item-imports` from your browser,
and leaves the ones already there alone. A picture its site won't let the
browser read is skipped, and the manager says which.

Since 1.20.0 the module can find every copy of an entry in the world, read a
compendium's documents back and delete the ones it's told to. After each send
the manager keeps what Foundry stored, to tell your later edits apart. Reading
never unlocks a compendium. It also gives the world an id of its own, kept in
the world, so the manager knows it at any address.

## Sending from the Site Browser

The desktop manager's Site Browser makes the site's **Send to Foundry**
buttons work without the Rivet extension. Pick where to send:

| Target                      | Takes                                        |
| --------------------------- | -------------------------------------------- |
| World directory             | Anything                                     |
| Player characters, NPCs     | Anything but creatures, vehicles and objects |
| Parties, groups, encounters, vehicles | Items, loot, coins, and spells as scrolls |

Sending to an actor needs Neptunium active in the world. Creatures, vehicles
and objects always go to the world directory.

## Sending a list

**Send to Foundry** on the manager's Lists page sends a whole list. Pick a
target, check what will change, then send. _Add missing_ adds what the target
lacks; _Replace_ makes it match the list.

| List      | Goes to                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| Items     | An actor's inventory (character, NPC, merchant, party, group, encounter, vehicle), a container, an Item folder, an Item compendium |
| Spells    | A character's or NPC's spellbook, an Item folder, an Item compendium, a spell list page    |
| Creatures | An Actor folder, an Actor compendium, an encounter's members, a Transform or Summon activity |
| Table     | A roll table (any list can also go to one, a row per entry)                                |

The dialog's New buttons make the target on the send: a merchant, an
encounter, a folder, a compendium, a spell list, a roll table, or a feature
with a Transform or Summon activity.

**Shops.** Each item arrives with the price the Lists page shows, so a plain
send to any actor stocks a shop. With Item Piles active, a new merchant is set
up as an Item Piles merchant, and a spell sold as a service becomes a service
item that never runs out. With Peddler active, a new merchant is also set up
as a Peddler shop, and an actor that is a Peddler shop counts as a merchant.
Peddler support is written from its documentation and hasn't been run.

**Transform and Summon (since 1.18.0).** A creatures list becomes the
activity's forms: one per creature, in the order of the list. Targets are the
activities on world items and on items actors own; an item on a sheet is its
own copy. The activity switches to picking from its own list, so its
challenge rating filters go, and the dialog says so first. A summon takes each
entry's count. Wild Shape gets the druid level each form needs: 4 for
challenge rating ½, 8 for 1, and three times the rating above that. A
creature the world doesn't have is
imported first, into the folder or compendium you pick.

## Troubleshooting

| Problem                                | Fix                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------- |
| Badge never turns green                | Open Bridge Status. **Refused**: click Allow in the manager. **Not running**: check the URL. |
| "Module is too old", or Send is greyed | Click **Deploy bridge** in the manager, then reload the world.            |
| "Foundry's answer didn't reach the Homebrew Manager" | A reverse proxy in front of the manager turned a large answer away. Let it accept requests of 50 MB. |
| "Did not answer within 15s"            | The GM's Foundry tab is in the background or busy. Bring it to the front. |
| New imports aren't found               | Click **Rebuild index** in Bridge Status.                                 |
| Everything shows Missing               | Check that **Exclude compendiums** doesn't cover your packs.              |

## Tests

The pure logic in `scripts/lib/` is tested by the manager's suite. Run
`npm test` from the repo root.
