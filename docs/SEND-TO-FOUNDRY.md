<!--
Send to Foundry and Build New Source aren't released yet. To release them:
1. Add 'send' and 'build' to RELEASED in src/lib/state/unreleased.svelte.ts.
2. Link this page from README.md, under Connecting Foundry VTT, and add to The Views:
| **Send to Foundry**     | Turn a homebrew file into Foundry documents and send them to your world. In a file's menu under **Manage Homebrew Files**. |
| **Build New Source**    | Turn a book's text into a homebrew file.                                                       |
3. Put these lines at the top of release-notes.md:
- Send to Foundry: your AI app turns a homebrew file into Foundry documents with working attacks, saves, uses and effects. Pick the whole book or single entries, and see which ones are translated and which are in your world. Each one is checked against the book, and you only look at the ones it isn't sure about. Then they go to your world, with a journal of anything left to set up by hand. It's in a file's menu under Manage Homebrew Files.
- Build New Source: turn a book's text into a homebrew file, then send it on to Foundry. It can start from a homebrew file you already have, too.
- Send to Foundry: **Check the whole book** has your AI app go through every entry, also the ones it did before. Fixes it finds for the homebrew file go in all at once, after a copy, with an Undo.
- Send to Foundry: tables a book shows by name come through. They sit in the text where the book has them, and tables without dice are also in a Tables journal.
- Export to Foundry: each book's compendia sit in a folder named for it, with short names ("Spells") in a fixed order, a colour per book and shaded spell levels; a parent folder and the colours are in Settings. A deck's cards always go with it, and site card art shows. Bridge 1.16.0.
- Export to Foundry: an item with a picture in its homebrew gets it as its icon, copied into Foundry's `assets/item-imports`. Bridge 1.17.0.
- Send to Foundry: character creation options (supernatural gifts, transformations, story paths) go to Foundry as features.
- Send to Foundry: bastion facilities go to Foundry for the Bastion tab of a character's sheet, with their level, size, order and hirelings.
- Export to Foundry: deities, languages, cults, actions and item groups are journal pages, and a mention of one in other entries links to its page.
- Export to Foundry: where a feat, feature or item shows another record in its text, the description links it. It was left out before.
- Send to Foundry: a creature's or vehicle's lore is in its biography, with its pictures and their artists at the end. Its portrait and token are the ones in the file.
- Export to Foundry: a book's pictures and maps are in its journals, where the text has them. The lore and art of species, backgrounds, classes, spells, feats and items are under their rules.
- Export to Foundry: you can name the book's compendium folder, and it never shares a folder with another module's of the same name. Bridge 1.19.0.
- Export to Foundry leaves alone a compendium you duplicated, moved to another folder or made yourself, so sending a book again only updates its own.
- Export to Foundry: items that come with a subclass, species or other feature get their own Items compendium. Each file has its own Manual Steps journal.
- Export to Foundry uses the content you replace things with (Replace Content), and the original where your world doesn't have the replacement.
- Homebrew File Builder: a Foundry tab to prepare the entry under the cursor, send it, find its copies in your world and update it there, without leaving the editor. Bridge 1.20.0.
- Send to Foundry: sending a book again keeps what you edited in Foundry. Update shows what differs before it writes anything, with an Undo, and an edit can go into your homebrew file, or be saved in the app, so every later send has it. Bridge 1.20.0.
- Export to Foundry works in worlds with many compendia, where it stopped with "Foundry did not answer within 15s".
-->

# Send a Book to Foundry

Homebrew text says what a feature does; Foundry needs it as attacks, saves, uses and effects. **Send to Foundry** has an AI app you already use (Claude, Codex or Gemini CLI) fill those in.

**Before you start:** install the AI app and sign in to it, and open your world in Foundry as the GM. In the desktop app the requests are sent for you. In Docker you copy each request into an AI chat and paste the answer back.

1. In **Manage Homebrew Files**, open the file's menu and pick **Send to Foundry**.
2. **Translate.** Tick what you want: the whole book, a kind, or single entries. Then press **Start**. Only what you tick is translated, and only that is sent. A big book takes a while; you can stop, close the app and continue later. When it's done, a second pass compares every entry with the book, and redoes the ones it finds wrong.
   - **Check the whole book** ticks everything and does all of this for each entry not checked yet, also the ones translated before. Tables, rules, decks and chapters go to Foundry as they are.
   - Open a kind to see its entries. **Prepared** says how far each one's translation is, and the column beside it how it stands in your world: not sent, sent and when, changed since it was sent, removed or missing in Foundry, or there in a version unknown to the app. **Send again to link** means an entry went before one it links to: send it again and the link works.
   - **Not sent** and **Changed since sent** list only those entries. With a search or one of these on, a kind's box ticks just what is shown.
   - A class goes with its features, a species with its traits, and a vehicle with its weapons and stations.
   - Below the list, **Can't go to Foundry yet** names the entries of kinds we can't write, such as psionics and recipes.
   - A bastion facility goes on the Bastion tab of a character's sheet, where dnd5e runs its order. A charm or a benefit it gives is a button.
   - Deities, languages, cults, actions and item groups are journals to read, under **Rules and lore**. They aren't translated.
   - A trap, a hazard or an object (a siege weapon, a barrel) is an actor to put on the map. Its one feature holds the text, and its buttons roll the saves, attacks and checks. An object's actions are features of their own.
   - A character creation option (a supernatural gift, a transformation, a story path) is a feature to drop on a character's sheet. The boons and flaws it lists are links: add each one when the character gains it.
   - A reward (a blessing, a charm, a boon, a curse) is a feature to drop on a character's sheet. When an item gives one, the AI gets the reward's text with it, so a cursed item can carry its curse.
   - Validate all content in Foundry before using, conversion can miss things ~1-5% of the time.
3. **Look over.** You only see the entries that need you, with the book's text beside what Foundry will get:
   - **Looks right** keeps it.
   - **Ask again** sends it back with your note, such as "the save should be Wisdom".
   - **Send as text only** puts the entry in Foundry with its text and no buttons.
4. **Send.** Pick the world, name the compendium folder and press **Send**. The book gets one folder with a compendium for each kind you send. If an entry links to one that isn't going and isn't in the world, it says so and can add it. What's in the world already keeps your edits (below). **Manual Steps**, a journal in the same folder, lists what is left to you. Read it before you send: **Open** on a note takes you to its entry, where you can ask again.
5. **Fix the homebrew file, if you like.** When the AI found something missing or wrong in the file itself, the last step says how many fixes there are. **Add all to the file** shows them first, keeps a copy of the file, and can be undone while you're on the page. Foundry gets the fixed version either way.

To change what an entry says, and not only how Foundry handles it, press **Change the file in Build New Source**. That page takes a homebrew file as its start, keeps the translations you have, and lets you pick an entry and say what to change.

Good to know:

- Try a few entries on a test character before game night. The second pass catches many mistakes, not all of them.
- After you edit the homebrew file, open Send to Foundry again: only the changed entries are translated again. A species', background's or subclass's own facts, like its speed, are read from the file as they are: changing those asks for a new translation only when the last one added something to that species, background or subclass itself. Text that only the entry itself has, like a trait that just names its languages, is always read again when you change it.
- To try a change on one entry, tick only that entry, press **Translate again** if you want a new translation, and send it. The rest of the book stays as it is in the world.
- Content you replace (Replace Content) goes in as your replacement, wherever a spell, item or feat is cast, carried or linked. When your world doesn't have the replacement, the original is used.
- A spell your world doesn't have becomes a plain button with the spell's name. Send or install the spell, then send what casts it again to link it.

## Your edits in Foundry

You can change things in the book's compendiums in Foundry. A send or an update changes what the file changed and leaves your edits. This needs version 1.20.0 or newer of the **Homebrew Manager Bridge** module in your world, called the bridge below. It isn't the module a book can be exported as.

- **Changed in the file and in Foundry:** Foundry's version is kept. The result names those entries. On the Send to Foundry page, open one to pick the file's version instead.
- **Added in Foundry**, such as an activity or an effect, stays. What you removed from an entry there stays removed; an entry you deleted altogether is sent again.
- **Left out of the file:** an entry you removed or renamed stays in the compendium. A renamed one is sent as a new entry.
- **Folders, permissions and other modules' data** stay as you set them.
- Copies already on a character sheet or in the world's own items and actors never change. Drag the new version on to replace one.

A send asks you only when it can't tell what you edited:

- **Entries sent before the app kept copies**, that now differ: **Replace** them, or **Leave them**.
- **A world with an older bridge:** the page says first that edits to entries already there will be overwritten. Update the bridge from Settings to keep your edits.

**More options** has two ways to write over what's there, both off at first. With bridge 1.20.0, each says first how many edits will be lost. With an older one there's only **Empty each compendium first**, and it can't count them.

- **Replace everything** sends the file's version of what you ticked.
- **Empty each compendium first** also removes what you added to them yourself. It needs the whole book ticked.

**Export as a module** always writes over what's in the module's compendiums.

## The Foundry tab

In the **Homebrew File Builder**, the **Foundry** tab is about the entry your cursor is in; a feature stands for its whole class. It has the same world choice as the Send to Foundry page. Each card says where the entry stands, and the next thing to do is marked. An open **Prepare**, **Send**, **View** or **Update** card stays on its entry until you press **Back**; **Image** follows the cursor. **Prepare**, **Send** and **Update** save the file first. In a big book the tab reads a save only once you open a card, so typing isn't held up: until then Prepare and Send say **Open to read the saved file**.

- **Image** picks icons for the entry. It's there only where the app can list Foundry's icons (a development build for now).
- **Prepare for Foundry** does the Translate and Look over steps for this entry: **Prepare**, then **Looks right**, **Ask again** or **Text only** on what needs a look. It also lists the edits you saved from Foundry, each with **Remove**.
- **Send to Foundry** sends it. For one that's there already it points to **Update**, or **Replace with a new copy…**, which lists the edits you would lose and asks.
- **View in Foundry** lists every document in the world with the entry's name and type, in compendiums and among the world's items and actors (not on character sheets). It says where each is and where it came from. Click one to open it.
- **Update in Foundry** brings it up to the file.

View and Update need bridge 1.20.0, and Send needs 1.16.0 or newer. Prepare works with any.

### Update

Update lists each thing that differs, such as an activity's damage or a range, with a choice of **Foundry** or **This file**:

| Listed under | Picked at first |
|---|---|
| **Changed in this file** | This file (Foundry, to keep something the file no longer has) |
| **Edited in Foundry** | Foundry |
| **Changed in both** | Foundry |
| **Left out before** (new in the file, and you chose not to add it) | Foundry |
| **Pick one** (the app can't tell who changed it) | nothing |

Parts you added in Foundry are listed under **Added in Foundry**. The button says what it will do, such as "Update 2 changes"; it waits until everything has a pick. It writes only what was listed. If the file or Foundry changed since, you get the new list instead.

**Undo last update** puts back what was there before, one step for each entry in each world. What that update changed in your file or saved in the app (below) is taken back too, so it's listed under **Edited in Foundry** again. That also goes for an update that sent nothing to Foundry, and after it the one before can be undone too, up to ten back. Your file goes back last, so an Undo that stops partway leaves your file as it is, says so, and can be tried again. If the file can't be saved, nothing is undone. If the entry was sent or edited in Foundry since, it asks first; what the update changed in your file or saved in the app stays when what it's in was sent or updated since. A value you changed in the file yourself since stays too.

You can keep Foundry's version of a value for good. Tick the box under it and press the button. The box says where it goes:

**Change it in this file too** is there when your homebrew file has a field for the value: a spell's range, level, school, casting time, duration and concentration; a creature's Armor Class, hit points, ability scores, speeds and size; an item's weight, price, rarity, attunement, Armor Class, weapon damage and range. The app changes only that field and saves the file, as Save does: a file with Windows line endings gets plain ones, also after an Undo. The editor shows the change, and Ctrl+Z works there as for your own. If the file changed on disk meanwhile, nothing is changed anywhere, and the card says so. If a save breaks off halfway, as on a full disk, the app asks before it loads what's left of the file: choose **Keep my edits**, then save, and all of it is written again.

**Use this in every send to Foundry** is for the rest. It keeps Foundry's version of a value in the app. Every later send has it, in other worlds too, and your homebrew file isn't changed. Update lists the entry's saved edits under **Saved in the app**, each with what your file says and **Remove**. Once the file says something else there, the saved edit isn't used: **Update** and **Prepare** say so, and so does the result of a send or an update. It can't be ticked for description text, something removed, something only this world has, most values of a compendium item a creature carries, or a part the app can't match to the file.

## What it can't do

- **Change it in this file too** isn't offered where the field can't say all that Foundry has, or where another part of the entry would change with it, such as a range of Self, which also changes the target, or an Armor Class set with **Override** on a creature whose armor is natural. It isn't offered for an entry that copies another one, or in a file the app can't save, such as one from a homebrew folder on the web. Those can still be saved in the app.
- Entries made from the one you change, such as a copy of it or a magic variant of a base item, follow your file. They read **Changed since sent** until you send them.
- Several activities of one type without names can't always be told apart. After the file changes them, one can show as new beside the old, and an edit saved for it may not be used.
- An edit to a creature's gear, or one that links to a compendium entry, may be left out of the Foundry version that Build New Source saves. The notes in that version's `manifest.json` say so.
- An item or creature that Foundry gives compendium art shows that art whatever its own picture is, so Update may not list a change to the picture.
- Undo leaves the compendiums and folders an update made, empty.
- A link from another entry to a part that got a new id in Foundry is set right at the next send of the entry that has the link.
- If a send or an update is cut off (the world closes partway), something can go missing in Foundry. The app keeps it, and Update says how to get it back. If you use **Replace with a new copy…** on the Send card instead, the question says what's lost for good. For the rest, **Undo last update** can still bring Foundry's version back, until that entry's next update. **Replace everything** and **Empty each compendium first** say the same before they send.
- The first time you use a book with bridge 1.20.0 in a world, the app moves its records from the world's address to the world's own id. Nothing is deleted.
- An older version of the app doesn't find the records once they're under the world's id. Opened on the same data, it reads the entries as not sent, or as there in a version unknown to it, and a send from it writes over what's in Foundry, your edits too.
- A world copied to another Foundry install under the same folder name keeps its id, so the app takes the two for one world. An entry can read as sent, or as **Up to date**, in one of them from what went to the other.
- Restoring a Foundry backup from before the world had that id gives it a new one, so the app no longer knows what it sent there.
- Don't send or update the same book from the desktop app and the web app at once: they can save over each other's records.
