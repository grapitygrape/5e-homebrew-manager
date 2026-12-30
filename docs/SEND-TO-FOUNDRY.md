<!--
Send to Foundry and Build New Source aren't released yet. To release them:
1. Add 'send' and 'build' to RELEASED in src/lib/state/unreleased.svelte.ts.
2. Link this page from README.md, under Connecting Foundry VTT, and add to The Views:
| **Send to Foundry**     | Turn a homebrew file into Foundry documents and send them to your world. In a file's menu under **Homebrew Files**. |
| **Build New Source**    | Turn a book's text into a homebrew file.                                                       |
3. Put these lines at the top of release-notes.md:
- Send to Foundry: your AI app turns a homebrew file into Foundry documents with working attacks, saves, uses and effects. Pick the whole book or single entries, and see which ones are translated and which are in your world. Each one is checked against the book, and you only look at the ones it isn't sure about. Then they go to your world, with a journal of anything left to set up by hand. It's in a file's menu under Manage Homebrew Files.
- Build New Source: turn a book's text into a homebrew file, then send it on to Foundry. It can start from a homebrew file you already have, too.
- Send to Foundry: **Check the whole book** has your AI app go through every entry, also the ones it did before. Fixes it finds for the homebrew file go in all at once, after a copy, with an Undo.
- Send to Foundry: tables a book shows by name come through. They sit in the text where the book has them, and tables without dice are also in a Tables journal.
- Export to Foundry: each book's compendia sit in a folder named for it, with short names ("Spells") in a fixed order, a colour per book and shaded spell levels; a parent folder and the colours are in Settings. A deck's cards always go with it, and site card art shows. Bridge 1.16.0.
- Export to Foundry: an item with a picture in its homebrew gets it as its icon, copied into Foundry's `assets/item-imports`. Bridge 1.17.0.
- Export to Foundry: you can name the book's compendium folder, and it never shares a folder with another module's of the same name. Bridge 1.19.0.
- Export to Foundry leaves alone a compendium you duplicated, moved to another folder or made yourself, so sending a book again only updates its own.
- Export to Foundry: items that come with a subclass, species or other feature get their own Items compendium. Each file has its own Manual Steps journal.
- Export to Foundry uses the content you replace things with (Replace Content), and the original where your world doesn't have the replacement.
- Export to Foundry works in worlds with many compendia, where it stopped with "Foundry did not answer within 15s".
-->

# Send a Book to Foundry

Homebrew text says what a feature does; Foundry needs it as attacks, saves, uses and effects. **Send to Foundry** has an AI app you already use (Claude, Codex or Gemini CLI) fill those in.

**Before you start:** install the AI app and sign in to it, and open your world in Foundry as the GM. In the desktop app the requests are sent for you. In Docker you copy each request into an AI chat and paste the answer back.

1. In **Homebrew Files**, open the file's menu and pick **Send to Foundry**.
2. **Translate.** Tick what you want: the whole book, a kind, or single entries. Then press **Start**. Only what you tick is translated, and only that is sent. A big book takes a while; you can stop, close the app and continue later. When it's done, a second pass compares every entry with the book, and redoes the ones it finds wrong.
   - **Check the whole book** ticks everything and does all of this for each entry not checked yet, also the ones translated before. Tables, rules, decks and chapters go to Foundry as they are.
   - Open a kind to see its entries. **Prepared** says how far each one's translation is, and the column beside it how it stands in your world: not sent, sent and when, changed since it was sent, or removed in Foundry. **Send again to link** means an entry went before one it links to: send it again and the link works.
   - **Not sent** and **Changed since sent** list only those entries. With a search or one of these on, a kind's box ticks just what is shown.
   - A class goes with its features, and a species with its traits.
   - Below the list, **Can't go to Foundry yet** names the entries of kinds we can't write, such as rewards and vehicles. When an item gives such a reward, the AI gets the reward's text with it, so its effect can go on the item.
   - We haven't checked enough of the kinds marked **Untested** to say how often they come out wrong, so look those over yourself.
3. **Look over.** You only see the entries that need you, with the book's text beside what Foundry will get:
   - **Looks right** keeps it.
   - **Ask again** sends it back with your note, such as "the save should be Wisdom".
   - **Send as text only** puts the entry in Foundry with its text and no buttons.
4. **Send.** Pick the world, name the compendium folder and press **Send**. The book gets one folder with a compendium for each kind you send. If an entry links to one that isn't going and isn't in the world, it says so and can add it. **Manual Steps**, a journal in the same folder, lists what is left to you. Read it before you send: **Open** on a note takes you to its entry, where you can ask again.
5. **Fix the homebrew file, if you like.** When the AI found something missing or wrong in the file itself, the last step says how many fixes there are. **Add all to the file** shows them first, keeps a copy of the file, and can be undone while you're on the page. Foundry gets the fixed version either way.

To change what an entry says, and not only how Foundry handles it, press **Change the file in Build New Source**. That page takes a homebrew file as its start, keeps the translations you have, and lets you pick an entry and say what to change.

Good to know:

- Try a few entries on a test character before game night. The second pass catches many mistakes, not all of them.
- After you edit the homebrew file, open Send to Foundry again: only the changed entries are translated again. A species', background's or subclass's own facts, like its speed, are read from the file as they are: changing those asks for a new translation only when the last one added something to that species, background or subclass itself. Text that only the entry itself has, like a trait that just names its languages, is always read again when you change it.
- To try a change on one entry, tick only that entry, press **Translate again** if you want a new translation, and send it. The rest of the book stays as it is in the world.
- Sending an entry again updates it in its compendium. Copies already on a character sheet stay as they are; drag the new version on to replace one.
- Changes you make to an entry inside the book's compendium are overwritten by the next send. Duplicate the compendium, or copy the entry into your world, to keep your own version.
- Content you replace (Replace Content) goes in as your replacement, wherever a spell, item or feat is cast, carried or linked. When your world doesn't have the replacement, the original is used.
- A spell your world doesn't have becomes a plain button with the spell's name. Send or install the spell, then send what casts it again to link it.
