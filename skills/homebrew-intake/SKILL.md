---
name: homebrew-intake
description: Use when running the LLM intake pass on a homebrew file (the "Prepare for Foundry" step): planning, answering each prompt the 5e Homebrew Manager writes for a brew in its app data as the model, checking and fixing what the checks reject, through the running app's intake route (intake.mjs beside this skill) or the manager's source (scripts/intake.ts). Triggers on "run intake on <book>", "answer the intake calls", "prepare <book> for Foundry", or a path under content/intake/.
---

# Homebrew intake: answer the manager's calls

The 5e Homebrew Manager's intake pass ("Prepare for Foundry") asks a
model about every record: does its Foundry export do what its text says
(an action, a save, damage, a use, a condition, a proficiency)? It writes
one prompt per **call** (a class, a subclass, a species, a creature, or a batch of
spells, items, feats). You are the model: you read each prompt, write the
reply file it asks for, and fix what the checks reject. The manager keeps
everything in its app data folder, not in the homebrew file:

```
<app data>/content/intake/<brew file name>/
  calls/<id>.md       the prompt (read it whole: rules, shapes, enums, examples, records)
  calls/<id>.json     what it asked about
  replies/<id>.json   YOUR reply goes here
  results/<id>.json   the checks' verdict per record
  report.md           the last check's summary, before/after per record
  overlay.json        what was accepted (applied at Foundry export)
```

The app data folder is the one Settings shows (it holds
`content/item-prices.json`); the Prepare for Foundry page's "How to answer
with Claude Code" gives it in the sentence the user pastes to you.

## Running the steps: the app's intake route

While the manager is open (the desktop app, or the web app in a browser
tab), it runs the intake's steps for you: plan, check, status, accept and
the rest. Call them with the shim next to this file (Node 18+):

```sh
node "<this skill's folder>/intake.mjs" <op> --data "<app data>" --file "<Book>.json" [options]
```

It reads the address and key from `<app data>/content/intake/agent.json`
(the app writes it while it runs) and prints the step's answer as JSON.
If it says the manager isn't open, ask the user to open it.

| op | what it does |
| --- | --- |
| `files` | the homebrew files the app lists (use the `file` name exactly) |
| `status` | counts; `waiting` calls with their `prompt` and `reply` paths; `unchecked` replies; `failed` records with reasons; `review`: proposals by family (ids, and `held` ones); `report` path |
| `plan` | writes the calls, asking about every record (`--gaps-only`: only those the converter reports a gap in; use it only when the user asks for fewer; `--call-tokens <n>`: about n tokens of records per call, kept as the book's size, see below). Also writes deterministic fixes (table roll headers), which need no answer |
| `check` | checks new replies (`--call <id>` one call again, `--again` all); answers with the outcome and the status. On a file with a build in progress it also moves the build forward (see "Build a new source") |
| `accept` | `--records <id,id>`, `--family "<words>"` or `--all`; a family or all leaves out `held` proposals (they need `--records`) |
| `reject`, `redo` | `--records <id,…>` [`--note "…"`] |
| `undo` | the last accept/reject/redo, or the last `apply-to-file` (the homebrew file is put back too unless it was edited since; then the answer's `file.backup` is the copy from before) |
| `build` | starts a Build New Source run: `--json '{"markdown":…,"source":{…}}'`, no `--file` (see "Build a new source"); answers with the status, whose `stage` and `buildFailed` follow the run |
| `apply-to-file` | `--dry-run` shows what writing the accepted native fields into the homebrew file would change; without it, writes (after a backup) |

No Node? The same with curl: `curl -s -X POST "<url>/<op>" -H "x-hbm-intake-key: <key>" -H "content-type: application/json" -d '{"file":"<Book>.json"}'`, with `url` and `key` from agent.json.

**Call size.** Each call holds about 8,000 tokens of records unless the
user (the "Call size" control on the page, for the book or every book) or
`--call-tokens` says otherwise. Bigger calls mean fewer prompts but more to
answer and check per reply; use what the user set, and only change it when
they ask (32000 or 100000 suit a model with a large context window).
Re-planning at a new size keeps answered calls and sets aside unanswered
ones from the old split.

**A round, by yourself:** `plan` → for each `waiting` call, read its
`prompt` and write its `reply` (section 2) → `check` → for each `failed`
record, fix its reply from `report.md` (section 3) and `check --call <id>`
→ repeat until nothing fails → `status`, and tell the user what's waiting
for review (families and counts, anything `held`). The user decides what's
accepted (section 4): run `accept`, `reject` or `apply-to-file` only for
what they tell you to. The Prepare for Foundry page shows everything as
you go.

**From the manager's source** (a checkout with Node 24+), the same
steps run from a shell at the checkout's root without the app:

```sh
node --experimental-strip-types --no-warnings=ExperimentalWarning scripts/intake.ts <command> --brew "<brew.json>" --data "<app data>" [--site "<site data>"] [--schema "<schema/brew>"]
```

- `--brew`: the brew file (only read, except by `apply-to-file`);
- `--data`: the app data folder; for a trial use an empty scratch folder,
  never someone's real app data unless they say so;
- `--site`: the site's `data` folder, if the brew `_copy`s site records;
- `--schema`: the homebrew schema folder (`schema/brew`), for the schema check.

Commands: `plan` (`--gaps-only`, `--call-tokens <n>`, also `--batch-tokens`, `--batch-records`), `status`, `check [--call <id>] [--again]`, `accept`,
`reject`, `redo`, `undo`, `paste`, `ingest`, `export`, `apply-to-file`.
Each takes 20-40 s on a slow folder: that's loading, not work.

## 1. Which calls to answer

The `waiting` calls in `status` (from the source: `status`'s "reply
needed" lines). Deterministic fixes (kind `fix`, such as "Table roll
headers") are never waiting: their reply is written already and they are
only reviewed.

## 2. Answer each call

For each call to answer (section 1):

1. Read the whole `calls/<id>.md`. The rules in it are the contract; the
   most important:
   - **Only what the text says.** Every activity, effect, native field,
     option and scale carries a `quote` copied from the record's text (tags
     shown as the site shows them: `{@dc 15}` is "DC 15", `{@damage 2d6}` is
     "2d6"). No quote, no data.
   - **Keep is a good answer.** If the converter's reading is right, or
     what's missing has no dnd5e field, answer `"verdict": "keep"` and say
     why, with the sentences in `leftOut`.
   - Change the converter's activities by their ids (`foundryId`), add new
     ones without, drop with `{"foundryId": "…", "drop": true}`.
   - Only fields, enums, change keys and formula variables the prompt
     lists. Dice and DCs from the text, never from memory. A save never has
     a blank DC (rule 6 says what to write when the text gives none).
   - Never write advancements. Species, backgrounds and class features may
     propose fields in `native` (the kind's guide lists which);
     "choose N of the following" goes in `options`; a number that grows
     with level only in prose goes in `scales`.
   - A rule the text doesn't state (how long drinking a potion takes): only
     when needed, and say so in `leftOut` with `"assumed": true`.
   - A record with the creator's own side data needs `"sideData": "keep"`
     or `"remove"`; removing is reviewed one record at a time.
2. Write the reply to the path in the call file's second line:
   `replies/<id>.json`, containing one fenced JSON object:

   ````
   ```json
   { "records": [ { "key": {…exactly as given…}, "verdict": "keep", "why": "…" } ] }
   ```
   ````

   One entry per record, in the prompt's order, keys copied exactly.
3. Work family by family; for a big book use subagents, one call each,
   and give each the call file's path and these rules.

## 3. Check, and fix rejects

The checks (the page's **Check replies**, or `check`) run four stages on
every new reply (parse; static checks against the text and dnd5e's own
lists; the brew schema; a dry-run export) and write `report.md`. For each
record marked `invalid` (`failed` in `status`), read its `error:` lines
in `report.md`, fix the reply file, and run `check --call <id>`. Typical
fixes:

- `quote not in the record's text`: copy the sentence again, exactly; use
  `…` to skip words.
- `NdM isn't in the record's text`: use the text's own dice (two parts,
  or `scaling`, rather than adding dice up).
- `isn't one of dnd5e's` / `change key … isn't one dnd5e's own content
  uses` / `schema: … Must be one of`: pick from the prompt's ENUMS and
  KEYS, or move the sentence to `leftOut`.
- `activities on a loot item`: set `"type": "consumable"` (or
  `"equipment"`) on the record, with `system.type.value`.
- `dry run: the side data matched no document`: the record has no
  document of its own (folded into another feature); answer `keep` there
  and propose the activity on the record that holds it.

Warnings don't block; read them. Don't argue with a check by weakening
the data; if the text can't support it, leave it out.

## 4. Accept

The user decides what's accepted. Tell them what's waiting (families,
counts, anything `held`); they review on the Prepare for Foundry page
(Accept, Reject, Ask again, "Accept all in this family" after a spot
check, then **Apply**), or tell you what to accept and you run `accept`
(`--family`, `--records`, `--all`). Proposals that remove the creator's
own Foundry data (`held`) are accepted only one at a time, by
`--records`.

From the source, offer per family:

```sh
scripts/intake.ts accept --family "<family id or label words>" …   # shows a 3-proposal spot check
scripts/intake.ts accept --family "<…>" --yes …                     # accepts the family
scripts/intake.ts accept --record "<record id>" …                   # one record (needed for "removes side data")
scripts/intake.ts reject --record "<id>" --reason "…" …
scripts/intake.ts redo --record "<id>" --note "…" …                # asked again on the next plan
scripts/intake.ts undo …                                            # the last accept or reject
```

`accept --all --yes` takes every checked proposal except those that remove
the creator's side data. Accepting writes `overlay.json` (with a backup);
the homebrew file is not changed.

## 5. Writing the fixes into the homebrew file (the user's choice)

Accepted results stay in `overlay.json` and go into Export to Foundry. The
file half of them (native fields such as proficiencies or resistances,
and deterministic fixes such as a table's "Roll (d100)" header becoming
"d100", or a bare "Roll" over rows 1-82 becoming "d82") can also be written into the homebrew file itself, so the site
and anyone using the file get them. Only when the user asks: in the app,
**Write into the file…** (it lists the records it changes and asks first);
or `apply-to-file --dry-run` to show the user the changes, then
`apply-to-file` once they say so. Both back up the file in the app data first and keep it
schema-valid.

## 6. See the result

From the source, `export --out <file.json>` writes the Foundry documents
with the overlay applied, as Export to Foundry will in the app. Compare a
few records with what the text says; report anything wrong to the user
rather than re-answering silently.

## Build a new source

The same route builds a new brew file from pasted text or a book's markdown
(the manager's Build New Source). Start it with op `build`; it needs no
`file` argument, the new file is `source.file`:

```sh
node "<this skill's folder>/intake.mjs" build --data "<app data>" --json '{"markdown":"<text>","source":{"file":"<Author; Title>.json","json":"<ShortId>","abbreviation":"<ABBR>","full":"<Full title>","author":"<Author>","rules":"2014"},"callTokens":32000}'
```

`callTokens` is optional. The relay rejects bodies over about 2 MB, and
`--json` through the command line tops out near 32K characters on Windows.
Above 32K characters (and up to the 2 MB limit), put the same JSON in a
file and use the curl route from "Running the steps" (it needs the `x-hbm-intake-key` header, from
agent.json, or the relay answers 403):
`curl -s -X POST "<url>/build" -H "x-hbm-intake-key: <key>" -H "content-type: application/json" -d @args.json`.
A name that already exists in the homebrew folder is refused. The answer is the `status` of the new run, with
`stage` (`sort`, `convert`, `land`, `foundry`, `save`, `done`).

The converter reads the stat blocks, spells, backgrounds and the book text
itself, with sections it guesses from the headings. Magic items it only
finds: you write each one, from a request that names it. Any other section
it made a record for, or whose text its chapters already hold, gets no
request, so a paste it reads whole lands at once. Its records are checked
against the schema like yours; a section whose record failed is asked
with the reason in its block. A book request's reply is the guide's
`book` and `bookData`, under the book's id: its sections join the run's
one `bookData` where they stand in the book, and the run writes the one
`book` record itself.

The loop: `status` → answer every `waiting` request (read its `prompt`,
write its `reply`; a build request's `records` are the section headings
it covers) → `check` → repeat until `stage` is `done`. `check` reads the
build's replies, moves the run on, and also checks the intake's replies at
any stage, so the same loop covers the Prepare for Foundry calls the
`foundry` stage writes. A failed section is asked again once with the
reason; the rest of the run lands whatever still fails. The Foundry
proposals are accepted for you on a build. A Foundry record whose reply
fails the checks is not asked again by itself and doesn't hold the run:
it is listed in `failed`, and you may fix its reply and `check --call <id>`
as in section 3, even after `done`. A run that is `done` goes back to
`foundry` when the intake has a request or reply open again, and the next
`check` accepts, writes and saves again.

Once the file lands, the status has `kept`: the percentage of the input's
words in the file (`markdown`, and `pdf` when a PDF was given). When
`lossToAccept` is set, the file lost too much for the run to finish by
itself: it stays at `save` however often you `check`. Stop looping and
tell the user the `kept` numbers; the page lists what is missing, and only
they can accept the loss there.

When `stage` is `done`, tell the user what the run left out: each
`buildFailed` entry (section, name, reason), and each `failed` record
(name, reason), which is in the file but went to Foundry without that
data. Pass on `converterNotes` too: what the converter couldn't read for
sure, for the user to check in the file.

A sort request's answer is one fenced JSON object, `{"sections": {"s001": "<type>"}}`.
A convert request's answer is one fenced JSON brew object, as the request
itself says.

## Copy-paste instead of files

Without an agent: the page's **Copy prompt** (or its menu: open Claude,
ChatGPT or Gemini with the prompt) and the paste box under each waiting
call. From the source, `paste --call <id>` prints one call as a single
prompt; save the chat's answer to a file and run
`ingest --call <id> --file <answer.txt>`, then `check`.
