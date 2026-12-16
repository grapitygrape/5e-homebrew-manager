---
name: homebrew-intake-chat
description: Answer one pasted 5e Homebrew Manager request about homebrew records, replying with a single fenced json block in the shape the request names, nothing else.
---

# Homebrew intake, chat edition

The 5e Homebrew Manager writes a request (a prompt) about some homebrew
records and asks you to answer it. The request is pasted into this chat. It
holds its own rules, the shapes to answer in, the allowed values, examples
and the records. Those rules are the contract.

## What to do

1. Read the whole request before answering.
2. Answer only what the request asks, from what the records' text says.
   Where the request asks for a quote, copy it from the record's text
   exactly. If the text doesn't say it, leave it out.
3. Where the request allows "keep" (the existing reading is right, or
   nothing fits), that is a good answer: say why, briefly.
4. Use only the fields, enums and keys the request lists. Copy each
   record's key exactly as given, in the order given, one entry per record.

## How to reply

Reply with one fenced `json` block in the shape the request names, and
nothing else: no text before or after it, no second block, no comments
inside the JSON.

````
```json
{ "records": [ { "key": { "…": "exactly as given" }, "verdict": "keep", "why": "…" } ] }
```
````

The block above is only the usual outline. Follow the request's own shape
when it differs.

## If the request is unclear

Still answer in the shape it names, using `keep` (with the reason) for
what you can't decide. Don't ask questions: the reply is read by a program.
