#!/usr/bin/env node
// The homebrew-intake skill's shim for the 5e Homebrew Manager's intake route:
// runs one Prepare for Foundry step on the running app and prints its answer
// as JSON. Node 18+, nothing to install.
//
//   node intake.mjs <op> --data "<app data folder>" [--file "<Book>.json"] [options]
//
// ops: files, status, plan, check, build, accept, reject, redo, undo, apply-to-file
// options: --call <id>  --again  --all  --gaps-only  --records <id,id>  --family <words>
//          --note "<text>"  --dry-run  --call-tokens <n>  --json '<extra args as JSON>'
//
// The address and key come from <app data>/content/intake/agent.json, which
// the app writes while it is open. Exit code 1 with the app's message on a
// refusal (the app isn't open, an unknown file, …).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const op = argv[0];
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
};
const flag = (name) => argv.includes(`--${name}`);
if (!op || op.startsWith('--')) {
  console.error('usage: node intake.mjs <op> --data "<app data>" [--file "<Book>.json"] [options]');
  process.exit(2);
}
const data = opt('data') ?? process.env.HBM_DATA;
if (!data) {
  console.error('--data is required: the app data folder (Settings shows it; it holds content/intake/).');
  process.exit(2);
}
let agent;
try {
  agent = JSON.parse(readFileSync(join(data, 'content', 'intake', 'agent.json'), 'utf8').replace(/^﻿/, ''));
} catch {
  console.error(`No ${join(data, 'content', 'intake', 'agent.json')}: open the manager (it writes this file while it runs), then try again.`);
  process.exit(1);
}
const args = {
  ...(opt('file') ? { file: opt('file') } : {}),
  ...(opt('call') ? { call: opt('call') } : {}),
  ...(opt('family') ? { family: opt('family') } : {}),
  ...(opt('records') ? { records: opt('records').split(',').map((s) => s.trim()).filter(Boolean) } : {}),
  ...(opt('note') ? { note: opt('note') } : {}),
  ...(flag('again') ? { again: true } : {}),
  ...(flag('all') ? { all: true } : {}),
  ...(flag('gaps-only') ? { gapsOnly: true } : {}),
  ...(flag('dry-run') ? { dryRun: true } : {}),
  ...(opt('call-tokens') ? { callTokens: Number(opt('call-tokens')) } : {}),
  ...(opt('json') ? JSON.parse(opt('json')) : {}),
};
let res;
try {
  res = await fetch(`${agent.url}/${encodeURIComponent(op)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hbm-intake-key': agent.key },
    body: JSON.stringify(args),
  });
} catch (e) {
  console.error(`Couldn't reach the manager at ${agent.url} (${e.cause?.code ?? e.message}). Is it open?`);
  process.exit(1);
}
const text = await res.text();
if (!res.ok) {
  console.error(text || `HTTP ${res.status}`);
  process.exit(1);
}
try {
  console.log(JSON.stringify(JSON.parse(text), null, 2));
} catch {
  console.log(text);
}
