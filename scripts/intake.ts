/**
 * scripts/intake.ts — the LLM intake pass on one brew, from a shell, with
 * no UI (docs/intake/RUNBOOK.md). The Claude Code skill
 * (.claude/skills/homebrew-intake) drives it; a person can too.
 *
 *   node --experimental-strip-types scripts/intake.ts <command> --brew <file.json> --data <app data folder> [options]
 *
 * COMMANDS
 *   plan      take the brew's records, write a prompt per call:
 *             content/intake/<brew>/calls/<id>.md (+ .json)
 *   check     check every reply in replies/<id>.json (stages 1-4), write
 *             results/<id>.json and report.md, update the state
 *   second    write a prompt per batch of finished documents to read against
 *             their text (the app's second read): second/<n>.md. Each goes to a
 *             fresh model, its whole answer to second/<n>.reply.txt
 *   second-check  read those answers: what one calls wrong is asked again once
 *             with its reason (run plan), then waits for a person
 *   accept    accept checked proposals into overlay.json:
 *             --record <id> | --family <family id or label words> | --all;
 *             a family or --all first shows a spot check and needs --yes;
 *             proposals that remove the creator's side data need --record
 *   reject    --record <id> [--reason "…"]
 *   redo      --record <id> --note "…" (asked again on the next plan)
 *   undo      restore overlay and state from before the last accept/reject;
 *             after apply-to-file, the brew file too, if unchanged since
 *   status    counts by status and family, calls waiting for replies
 *   paste     --call <id>: print the call as one prompt to copy
 *   ingest    --call <id> --file <reply.txt>: keep a pasted reply
 *   export    --out <file.json>: export to Foundry documents with the overlay
 *             applied (what Export to Foundry would write), and a summary
 *   apply-to-file  write accepted native fields (the 5etools half: proficiencies,
 *             a table's roll header…) into the brew file itself, after a
 *             backup in the app data (backups/<time>-to-file/); schema-checked
 *             with --schema; marks them written in the overlay.
 *             --dry-run prints the changes as a diff and writes nothing;
 *             --record <id> for one overlay record
 *
 * `plan` also proposes deterministic fixes (engine/intake/fixes.ts: a
 * table's "Roll (d100)" header → "d100"), as one call answered and checked
 * at once, reviewed and accepted like the model's proposals.
 *
 * OPTIONS
 *   --site <folder>     the site's data folder, for records that _copy site records
 *   --schema <folder>   5etools-utils' schema/brew, for stage 3 (schema)
 *   --gaps-only         plan: only the records with a gap (default: every record
 *                       with a document)
 *   --records <file>    plan: only these records, gap or not (a JSON array of
 *                       record keys as the data writes them, {prop, name,
 *                       source, className…}, or recordKeyId strings); names
 *                       the brew has no record for are listed
 *   --call-tokens <n>   plan: about n tokens of records per call (default 32000, or
 *                       the app's setting); kept as this book's size for later plans.
 *                       Batches take half as many tokens and records in proportion;
 *                       --batch-tokens <n> / --batch-records <n> set them directly.
 *                       Unanswered calls of an earlier split go to calls/superseded/
 *   --dnd5e <version>   the reference data to use (default: the newest)
 *   --world <file>      the target world's items: a JSON array of its compendium
 *                       entries ({uuid, name, type, rules, level, packageType}),
 *                       as the bridge lists them. The converter's reading then has
 *                       the spells an item casts, and materials are checked
 *                       against it. Give plan, check and export the same file
 *
 * The brew file is only read, except by `apply-to-file`. Everything else is
 * written under --data.
 */
import { existsSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setFs } from '#lib/fs/index.ts';
import { nodeFsAdapter } from '#lib/server/node-fs.ts';
import { setConfigProvider, type ConfigProvider } from '#lib/services/config.ts';
import {
  appliedHash,
  applyIntakeOverlay,
  checkCall,
  decide,
  estimateRun,
  fixedParts,
  estimateTokens,
  familyOf,
  gateAll,
  onlyRecords,
  recordKeyId,
  lastAnswers,
  markReplied,
  markSecondRead,
  markSent,
  overlayRecord,
  planIntake,
  prepareIntake,
  promptForCall,
  callFileText,
  pastePrompt,
  FIX_KIND,
  fixStep,
  planFileWrite,
  callSizeOptions,
  DEFAULT_CALL_TOKENS,
  staleCalls,
  withoutCalls,
  readExport,
  requestRedo,
  readSecondReply,
  secondReadBatches,
  secondReadNote,
  secondReadPrompt,
  unreadDocuments,
  reviewFamilyOf,
  stripMarkers,
  TEMPLATE_VERSION,
  withAccepted,
  type CallCheck,
  type CheckedRecord,
  type IntakeContext,
  type IntakeRecordKey,
  type IntakeState,
  type PlannedCall,
} from '#lib/engine/intake/index.ts';
import { loadSourceFacts } from './lib/source-facts.ts';
import { ingestPastedReply } from '#lib/engine/intake/reply.ts';
import { intakeReference } from '#lib/engine/json-renderer/foundry/intake/index.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
  showTables,
} from '#lib/engine/json-renderer/foundry/index.ts';
import type { CompendiumEntry } from '#lib/engine/json-renderer/foundry/dnd5e/types.ts';
import { resolveFile } from '#lib/engine/json-renderer/api/index.ts';
import { siteDataPaths } from '#lib/engine/json-renderer/api/site.ts';
import { createSchemaValidator } from '#lib/engine/audit/schema-validate.ts';
import {
  callPromptPath,
  intakeDir,
  listCalls,
  loadIntakeFiles,
  loadIntakeOverlay,
  loadIntakeState,
  readReply,
  readResult,
  replyPath,
  saveDecision,
  saveIntakeState,
  undoLastDecision,
  writeAtomic,
  writeCall,
  writeIntakeFixes,
  writeIntakeToFile,
  loadIntakeSettings,
  retireCalls,
  writeReply,
  writeReport,
  writeResult,
  type IntakeCallFile,
} from '#lib/services/intake-service.ts';

type Obj = Record<string, unknown>;

if (!loadSourceFacts()) console.warn("No source facts (npm run gen:sources in the renderer, then npm run renderer:sync): official records are read by the file's rules.");

// ---- arguments -----------------------------------------------------------------

const argv = process.argv.slice(2);
const command = argv[0];
const opt = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const flag = (name: string) => argv.includes(`--${name}`);
const need = (name: string): string => {
  const v = opt(name);
  if (!v) {
    console.error(`--${name} is required`);
    process.exit(2);
  }
  return v;
};

const brewPath = path.resolve(need('brew'));
const dataRoot = path.resolve(need('data'));
const brewFile = path.basename(brewPath);

setFs(nodeFsAdapter);
const provider = {
  root: () => dataRoot,
  storePath: () => path.join(dataRoot, 'hbm-config.json'),
} as unknown as ConfigProvider;
setConfigProvider(provider);

const now = () => new Date().toISOString();

// ---- reading the brew --------------------------------------------------------

function loadBrew(): Obj {
  return JSON.parse(readFileSync(brewPath, 'utf8').replace(/^﻿/, '')) as Obj;
}

function siteFiles(brew: Obj): unknown[] {
  const site = opt('site');
  if (!site) return [];
  const read = (p: string): Obj | null => {
    try {
      return JSON.parse(readFileSync(path.join(site, p), 'utf8')) as Obj;
    } catch {
      return null;
    }
  };
  return siteDataPaths(brew, read, { castSpells: true }).map(read).filter(Boolean);
}

/** What the target world has, from --world. */
function worldItems(): CompendiumEntry[] | undefined {
  const file = opt('world');
  return file ? (JSON.parse(readFileSync(file, 'utf8')) as CompendiumEntry[]) : undefined;
}

function context(brew: Obj): IntakeContext {
  const files = siteFiles(brew);
  const compendium = worldItems();
  const exporter = (b: Obj) =>
    exportForFoundry(
      b,
      { source: brewSource(b), rules: brewRules(b), packs: {}, world: { everySpell: true, ...(compendium ? { compendium } : {}) } },
      { siteFiles: files, folders: false },
    ) as unknown as ReturnType<Parameters<typeof prepareIntake>[1]['exporter']>;
  // With the tables its text shows by name in the text, as lib/intake-run.ts.
  const shown = showTables(brew, { siteFiles: files });
  const lib = resolveFile(shown, { siteFiles: files });
  return prepareIntake(brew, {
    resolved: (prop) => lib.records(prop) as Obj[],
    shown,
    exporter,
    refs: intakeReference(opt('dnd5e')),
    ...(compendium ? { compendium } : {}),
  });
}

function schemaValidate(): ((doc: Obj) => string[]) | undefined {
  const dir = opt('schema');
  if (!dir) return undefined;
  const map: Record<string, Obj> = {};
  const walk = (d: string, rel = '') => {
    for (const f of readdirSync(d)) {
      const p = path.join(d, f);
      if (statSync(p).isDirectory()) walk(p, `${rel}${f}/`);
      else if (f.endsWith('.json')) map[`${rel}${f}`] = JSON.parse(readFileSync(p, 'utf8')) as Obj;
    }
  };
  walk(dir);
  const v = createSchemaValidator(map as never);
  return (doc) => v.validate(doc, 'brew').map((i) => `${i.pointer}: ${i.message}`);
}

const callOf = (c: IntakeCallFile): PlannedCall => ({
  id: c.id,
  kind: c.kind,
  label: c.label,
  families: c.families,
  records: c.records as unknown as PlannedCall['records'],
  tokens: c.tokens,
});

// ---- commands ------------------------------------------------------------------

const PRICES = {
  'Opus 5.5': { input: 4, cached: 0.2, output: 20 },
  'Sonnet 5.5': { input: 2, cached: 0.1, output: 10 },
};

async function plan() {
  const t0 = performance.now();
  const brew = loadBrew();
  const ctx = context(brew);
  const loaded = (await loadIntakeState(brewFile)).state;
  // The call size: --call-tokens (kept as this book's), the book's, the app's, the default.
  const given = Number(opt('call-tokens') ?? 0);
  const state: IntakeState = given > 0 ? { ...loaded, callTokens: Math.round(given) } : loaded;
  const callTokens = state.callTokens ?? (await loadIntakeSettings()).callTokens ?? DEFAULT_CALL_TOKENS;
  const limits = {
    ...callSizeOptions(callTokens),
    ...(Number(opt('batch-tokens')) > 0 ? { batchTokens: Number(opt('batch-tokens')) } : {}),
    ...(Number(opt('batch-records')) > 0 ? { batchRecords: Number(opt('batch-records')) } : {}),
  };
  // --records <file.json>: only these records (an array of record keys, as
  // the 5etools data names them, or of recordKeyId strings), gated whole.
  const only = opt('records')
    ? new Set(
        (JSON.parse(readFileSync(opt('records')!, 'utf8')) as unknown[]).map((k) =>
          typeof k === 'string' ? k.toLowerCase() : recordKeyId(k as IntakeRecordKey),
        ),
      )
    : undefined;
  const all = only || !flag('gaps-only') ? new Set(ctx.families.map((f) => f.id)) : undefined;
  const redo = new Set(Object.entries(state.records).filter(([, r]) => r.redo).map(([id]) => id));
  // A failed answer is asked again, a species' or background's own record too.
  const retry = new Set(Object.entries(state.records).filter(([, r]) => r.status === 'invalid' && r.problems).map(([id]) => id));
  let gated = gateAll(ctx, { redo, retry, ...(all ? { all } : {}) });
  if (only) {
    const kept = onlyRecords(gated, only);
    gated = kept.gated;
    for (const id of kept.missing) console.log(`  not in the brew: ${id}`);
  }
  const before = await listCalls(brewFile);
  const existing = new Map(before.map((c) => [c.id, c]));
  const replied: string[] = [];
  for (const c of before) if ((await readReply(brewFile, c.id)) != null) replied.push(c.id);
  // Records whose call has a reply not yet checked wait for the check.
  const calls = planIntake(ctx, state, gated, { ...limits, answered: new Set(replied) });
  const last = lastAnswers(await loadIntakeFiles(brewFile));
  let next: IntakeState = state;
  let written = 0;
  let reused = 0;
  for (const call of calls) {
    const prompt = promptForCall(ctx, call, state, last);
    const meta: IntakeCallFile = {
      ...call,
      records: call.records as unknown as IntakeCallFile['records'],
      promptTokens: prompt.sizes.total as number,
      dnd5e: ctx.refs.dnd5e,
      template: TEMPLATE_VERSION,
      createdAt: existing.get(call.id)?.createdAt ?? now(),
    };
    if (existing.has(call.id)) reused++;
    else written++;
    await writeCall(brewFile, meta, callFileText(call, prompt.text, replyPath(brewFile, call.id)));
    next = markSent(
      next,
      { id: call.id, sentAt: now(), transport: 'agent' },
      // With the creature parts that take a copy of a shared answer, or the next plan asks for them again.
      [...call.records, ...call.records.flatMap((r) => r.twins ?? [])].map((r) => ({ key: r.key, hash: r.hash })),
    );
  }
  // Unanswered calls of an earlier split: out of the state, their files set aside.
  const stale = staleCalls(before, next, replied);
  next = withoutCalls(next, stale);
  await retireCalls(brewFile, stale);
  // Deterministic fixes: one call per kind, answered and checked at once.
  const fixes = fixStep(brew, next, { now: now(), existing: new Map([...existing].map(([id, c]) => [id, c.createdAt])) });
  for (const fix of fixes) {
    const { state: fixed, ...files } = fix;
    next = fixed;
    await writeIntakeFixes(brewFile, files, next);
  }
  if (!fixes.length) await saveIntakeState(brewFile, next);
  const gatedCount = [...gated.values()].flat().length;
  console.log(`${brewFile}: ${ctx.families.length} families, ${ctx.record.size} records; ${gatedCount} picked.`);
  const reasons = new Map<string, number>();
  for (const g of [...gated.values()].flat()) for (const r of g.reasons) reasons.set(r, (reasons.get(r) ?? 0) + 1);
  console.log(`  why: ${[...reasons].map(([r, n]) => `${r} ${n}`).join(', ')}`);
  console.log(`${calls.length} calls to answer (${written} new, ${reused} already written), up to ~${callTokens} tokens of records each${stale.length ? `; ${stale.length} unanswered calls of an earlier split set aside` : ''}:`);
  const fixed = (k: string) => estimateTokens(Object.values(fixedParts(k, ctx.refs)).join('\n\n'));
  for (const c of calls) console.log(`  ${c.id}  ${c.label}  (${c.records.length} records, ~${c.tokens} tokens of records)`);
  for (const [name, price] of Object.entries(PRICES)) {
    const e = estimateRun(calls, fixed, price, { tokensPerSecond: name.startsWith('Opus') ? 45 : 70 });
    console.log(`  ${name}: ~$${e.dollars} (${e.input} in, ${e.cached} cached, ${e.output} out), ~${e.minutes} min at 4 calls at a time`);
  }
  for (const fix of fixes) console.log(`${fix.meta.records.length} deterministic fixes (${fix.meta.label}) to review, no model needed: ${fix.meta.id}`);
  console.log(`Prompts: ${path.join(intakeDir(brewFile), 'calls')}  (${Math.round(performance.now() - t0)} ms)`);
}

interface ResultFile {
  call: string;
  checkedAt: string;
  errors: string[];
  records: (CheckedRecord & { before?: string[]; after?: string[]; sideNotes?: string[] })[];
}

async function check() {
  const brew = loadBrew();
  const ctx = context(brew);
  const { state } = await loadIntakeState(brewFile);
  const { overlay } = await loadIntakeOverlay(brewFile);
  const validate = schemaValidate();
  const calls = await listCalls(brewFile);
  const only = opt('call');
  let next = state;
  const report: string[] = [`# Intake check: ${brewFile}`, '', `Checked ${now()}.`, ''];
  let n = 0;
  const totals = { change: 0, keep: 0, invalid: 0 };
  for (const c of calls) {
    if (only && c.id !== only) continue;
    // A fix call's reply is the manager's own, checked when plan made it.
    if (c.kind === FIX_KIND) continue;
    const text = await readReply(brewFile, c.id);
    if (text == null) continue;
    const prev = await readResult<ResultFile>(brewFile, c.id);
    if (prev && !flag('again') && !only && state.calls[c.id]?.repliedAt) continue;
    n++;
    const call = callOf(c);
    const res: CallCheck = checkCall(ctx, call, text, { validate, base: overlay });
    const records = res.records.map((r) => {
      const d = res.dry.get(r.id);
      return { ...r, ...(d ? { before: d.before, after: d.after, sideNotes: d.notes } : {}) };
    });
    await writeResult(brewFile, c.id, { call: c.id, checkedAt: now(), errors: res.errors, records } satisfies ResultFile);
    next = markReplied(
      next,
      c.id,
      res.records.map((r) => ({
        id: r.id,
        outcome: r.verdict,
        ...(r.verdict === 'invalid' ? { reason: [...res.errors, ...r.errors].join('; ').slice(0, 500) } : {}),
      })),
      now(),
    );
    report.push(`## ${c.label} (${c.id})`, '');
    for (const e of res.errors) report.push(`- call error: ${e}`);
    for (const r of records) {
      totals[r.verdict]++;
      report.push(`### ${r.key.name} (${r.key.prop}): ${r.verdict}${r.flags.length ? ` [${r.flags.join(', ')}]` : ''}`);
      if (r.why) report.push(`${r.why}`);
      for (const e of r.errors) report.push(`- error: ${e}`);
      for (const w of r.warnings) report.push(`- warning: ${w}`);
      if (r.verdict === 'change') {
        report.push('', '```', 'before:', ...(r.before ?? []), 'after:', ...(r.after ?? []), '```');
        for (const x of r.native ?? []) report.push(`- native ${x.field} = ${JSON.stringify(x.value)} ("${x.quote}")`);
      }
      for (const l of r.leftOut) report.push(`- left out${l.assumed ? ' (assumed rule)' : ''}: "${String(l.quote ?? '').slice(0, 80)}" — ${String(l.reason ?? '')}`);
      report.push('');
    }
    console.log(`${c.id}: ${records.map((r) => `${r.key.name}=${r.verdict}${r.errors.length ? `(${r.errors.length} errors)` : ''}`).join(', ')}${res.errors.length ? ` | call errors: ${res.errors.join('; ')}` : ''}`);
  }
  await saveIntakeState(brewFile, next);
  const file = await writeReport(brewFile, report.join('\n'));
  const waiting = calls.filter((c) => !state.calls[c.id]?.repliedAt).length;
  console.log(`Checked ${n} replies: ${totals.change} changes, ${totals.keep} keeps, ${totals.invalid} invalid. Report: ${file}`);
  if (!n) console.log(`No new replies (${waiting} calls without a checked reply). Use --again to re-check all.`);
}

/** The second read's prompts and answers, and which record each number in them is. */
const secondDir = () => path.join(intakeDir(brewFile), 'second');
const batchList = () => path.join(secondDir(), 'batches.json');

async function second() {
  const files = await loadIntakeFiles(brewFile);
  const batches = secondReadBatches(unreadDocuments(context(loadBrew()), files));
  if (!batches.length) return console.log('Nothing to read: every checked answer has been read, or none is checked yet.');
  for (const old of existsSync(secondDir()) ? readdirSync(secondDir()) : []) unlinkSync(path.join(secondDir(), old));
  await writeAtomic(batchList(), JSON.stringify(batches.map((b) => b.map((r) => ({ id: r.id, name: r.name }))), null, 2));
  for (const [i, batch] of batches.entries()) {
    const file = path.join(secondDir(), `${i + 1}.md`);
    await writeAtomic(file, secondReadPrompt(batch));
    console.log(`${file}: ${batch.map((r) => r.name).join(', ')}`);
  }
  console.log('Give each to a fresh model, and put its whole answer in <n>.reply.txt beside it. Then second-check.');
}

async function secondCheck() {
  if (!existsSync(batchList())) throw new Error('No second read is under way: run second first.');
  const batches = JSON.parse(readFileSync(batchList(), 'utf8')) as { id: string; name: string }[][];
  let { state } = await loadIntakeState(brewFile);
  let again = 0;
  // An answer counts once: read again after a correction, it would judge the old document.
  const done: string[] = [];
  const readAlready = (file: string) => file.replace(/\.reply\.txt$/, '.read.txt');
  for (const [i, batch] of batches.entries()) {
    const file = path.join(secondDir(), `${i + 1}.reply.txt`);
    if (!existsSync(file)) {
      if (!existsSync(readAlready(file))) console.log(`${i + 1}: no answer yet`);
      continue;
    }
    const reads = readSecondReply(batch, readFileSync(file, 'utf8'), now());
    done.push(file);
    const before = state;
    state = markSecondRead(state, reads, secondReadNote);
    for (const { id, name } of batch) {
      const read = reads.get(id);
      const redo = state.records[id]?.redo !== undefined && before.records[id]?.redo === undefined;
      if (redo) again++;
      console.log(`${name}: ${read?.verdict ?? 'not in the answer'}${redo ? ' (asked again on the next plan)' : ''}${read?.why ? ` - ${read.why}` : ''}`);
    }
  }
  await saveIntakeState(brewFile, state);
  for (const file of done) renameSync(file, readAlready(file));
  if (again) console.log(`${again} to ask again: run plan, answer, check, then second.`);
}

/** Every checked proposal waiting on a decision, with its result. */
async function proposals(state: IntakeState) {
  const calls = await listCalls(brewFile);
  const out: { rec: CheckedRecord; call: IntakeCallFile; family: string }[] = [];
  for (const c of calls) {
    const res = await readResult<ResultFile>(brewFile, c.id);
    if (!res) continue;
    for (const r of res.records) {
      const s = state.records[r.id];
      if (s?.status === 'proposed' && s.call === c.id && r.verdict === 'change')
        out.push({ rec: r, call: c, family: c.families.length === 1 ? c.families[0] : c.kind });
    }
  }
  return out;
}

/** The spot check before accepting a family: the proposals with the most to check first. */
function spotCheck(list: { rec: CheckedRecord }[], n = 3) {
  const weight = (r: CheckedRecord) =>
    (r.proposed.activities?.length ?? 0) + (r.proposed.effects?.length ?? 0) + (r.native?.length ?? 0) + 3 * r.warnings.length + 2 * r.flags.length;
  return [...list].sort((a, b) => weight(b.rec) - weight(a.rec)).slice(0, n);
}

async function accept() {
  const { state } = await loadIntakeState(brewFile);
  const { overlay } = await loadIntakeOverlay(brewFile);
  const brew = loadBrew();
  const ctx = context(brew);
  const ref = ctx.refs.dnd5e;
  const all = await proposals(state);
  const record = opt('record');
  const family = opt('family');
  let picked = all;
  if (record) picked = all.filter((p) => p.rec.id === record);
  else if (family) {
    // The family as the review page groups it: a creature's (or class's) own
    // family, or the kind for a batch ("Items", "kind:item"). Matching words
    // against every family in a batch call picked other kinds' records too
    // ("spell" took an item batch holding "Spellbound Wand").
    const want = family.toLowerCase();
    picked = all.filter((p) => {
      const f = reviewFamilyOf(p.call);
      return f.id.toLowerCase() === want || f.id.toLowerCase() === `kind:${want}` || f.label.toLowerCase().includes(want);
    });
  } else if (!flag('all')) {
    console.error('Say what to accept: --record <id>, --family <family>, or --all.');
    process.exit(2);
  }
  if (!picked.length) {
    console.log('Nothing to accept there (no checked proposals waiting).');
    return;
  }
  if (!record) {
    // Accept-all leaves out what review must see one at a time.
    const held = picked.filter((p) => p.rec.flags.includes('removes-side-data'));
    picked = picked.filter((p) => !p.rec.flags.includes('removes-side-data'));
    for (const h of held) console.log(`held for review (removes the creator's side data): ${h.rec.id}`);
    if (!flag('yes')) {
      console.log(`Spot check before accepting ${picked.length} proposals:`);
      for (const s of spotCheck(picked)) {
        const r = s.rec as CheckedRecord & { before?: string[]; after?: string[] };
        console.log(`\n  ${r.key.name} (${r.id})${r.flags.length ? ` [${r.flags.join(', ')}]` : ''}\n  why: ${r.why}`);
        console.log(`  before:\n    ${(r.before ?? []).join('\n    ')}\n  after:\n    ${(r.after ?? []).join('\n    ')}`);
        for (const q of r.quotes) console.log(`  quote (${q.what}): "${q.quote.slice(0, 100)}"`);
      }
      console.log('\nRun again with --yes to accept them.');
      return;
    }
  }
  const at = now();
  const recs = picked.map((p) =>
    overlayRecord(p.rec, { hash: ctx.record.get(p.rec.id)?.hash ?? state.records[p.rec.id]?.hash ?? '', call: p.call.id, dnd5e: ref, at }),
  );
  let next = state;
  for (const r of recs) next = decide(next, r.id, 'accepted', at, { applied: appliedHash(r) });
  const { backup } = await saveDecision(brewFile, withAccepted(overlay, recs), next);
  const highlighted = picked.filter((p) => p.rec.flags.some((f) => f !== 'removes-side-data'));
  console.log(`Accepted ${recs.length} (backup ${backup}).${highlighted.length ? ` Highlighted for a look: ${highlighted.map((h) => `${h.rec.key.name} [${h.rec.flags.join(', ')}]`).join('; ')}` : ''}`);
}

async function reject() {
  const id = need('record');
  const { state } = await loadIntakeState(brewFile);
  const { overlay } = await loadIntakeOverlay(brewFile);
  const next = decide(state, id, 'rejected', now(), { reason: opt('reason') });
  if (next === state) {
    console.error(`${id} isn't a proposal or an invalid reply waiting on a decision.`);
    process.exit(1);
  }
  await saveDecision(brewFile, overlay, next);
  console.log(`Rejected ${id}.`);
}

async function redo() {
  const id = need('record');
  const { state } = await loadIntakeState(brewFile);
  const next = requestRedo(state, id, need('note'), now());
  if (next === state) {
    console.error(`${id} isn't in the run state.`);
    process.exit(1);
  }
  await saveIntakeState(brewFile, next);
  console.log(`${id} will be asked again on the next plan.`);
}

async function undo() {
  const { restored, file } = await undoLastDecision(brewFile);
  console.log(restored ? `Restored the overlay and state from ${restored}.` : 'Nothing to undo.');
  if (file?.restored) console.log(`Put ${file.path} back as it was before apply-to-file wrote into it.`);
  else if (file) console.log(`${file.path} was edited after apply-to-file wrote into it, so it was left alone. The copy from before the write: ${file.backup}`);
}

async function status() {
  const { state, problems } = await loadIntakeState(brewFile);
  const { overlay } = await loadIntakeOverlay(brewFile);
  for (const p of problems) console.log(`state problem: ${p}`);
  const counts = new Map<string, number>();
  for (const r of Object.values(state.records)) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
  console.log(`${brewFile}: ${[...counts].map(([s, n]) => `${s} ${n}`).join(', ') || 'nothing yet'}; overlay holds ${Object.keys(overlay.records).length} records.`);
  const calls = await listCalls(brewFile);
  const waiting: string[] = [];
  const unchecked: string[] = [];
  for (const c of calls) {
    const has = (await readReply(brewFile, c.id)) != null;
    if (!has && c.records.some((r) => state.records[r.id]?.status === 'sent' && state.records[r.id]?.call === c.id)) waiting.push(c.id);
    else if (has && !state.calls[c.id]?.repliedAt) unchecked.push(c.id);
  }
  console.log(`calls: ${calls.length}; waiting for a reply: ${waiting.length}; replied, not checked: ${unchecked.length}`);
  for (const w of waiting) console.log(`  reply needed: ${callPromptPath(brewFile, w)} → ${replyPath(brewFile, w)}`);
  const invalid = Object.entries(state.records).filter(([, r]) => r.status === 'invalid');
  for (const [id, r] of invalid) console.log(`  invalid: ${id} (call ${r.call}): ${r.reason ?? ''}`);
  const byFam = new Map<string, number>();
  for (const p of await proposals(state)) byFam.set(p.family, (byFam.get(p.family) ?? 0) + 1);
  for (const [f, n] of byFam) console.log(`  to review: ${f}: ${n}`);
}

async function paste() {
  const id = need('call');
  const calls = await listCalls(brewFile);
  const c = calls.find((x) => x.id === id);
  if (!c) throw new Error(`no call ${id}`);
  const text = (await readReply(brewFile, id)) ?? '';
  void text;
  const brew = loadBrew();
  const ctx = context(brew);
  const { state } = await loadIntakeState(brewFile);
  const prompt = promptForCall(ctx, callOf(c), state);
  process.stdout.write(pastePrompt(c, prompt.text));
}

async function ingest() {
  const id = need('call');
  const got = ingestPastedReply(readFileSync(need('file'), 'utf8'));
  if (!got.text) {
    console.error(`Not kept: ${got.error}`);
    process.exit(1);
  }
  console.log(`Kept: ${await writeReply(brewFile, id, got.text)}. Run check next.`);
}

async function exportCmd() {
  const brew = loadBrew();
  const { overlay } = await loadIntakeOverlay(brewFile);
  const files = siteFiles(brew);
  const applied = applyIntakeOverlay(brew, overlay);
  const t = performance.now();
  const compendium = worldItems();
  const exp = exportForFoundry(applied.brew, { source: brewSource(brew), rules: brewRules(brew), packs: {}, ...(compendium ? { world: { compendium } } : {}) }, { siteFiles: files });
  const ms = Math.round(performance.now() - t);
  for (const p of exp.packs) for (const d of p.documents) stripMarkers(d.data as Obj);
  const out = opt('out');
  if (out) writeFileSync(out, JSON.stringify(exp));
  const r = applied.report;
  console.log(`Exported with the overlay: ${r.side} side-data entries, ${r.native} native fields, ${r.removed} of the creator's side-data entries left out${r.missing.length ? `, ${r.missing.length} overlay records no longer in the brew` : ''}. ${exp.packs.reduce((n, p) => n + p.documents.length, 0)} documents in ${ms} ms; ${exp.failed.length} failed.`);
  for (const f of exp.failed) console.log(`  failed: ${f.key} ${f.name}: ${f.error}`);
  void readExport;
  void familyOf;
}

async function applyToFile() {
  const text = readFileSync(brewPath, 'utf8');
  const { overlay } = await loadIntakeOverlay(brewFile);
  const { state } = await loadIntakeState(brewFile);
  const validate = schemaValidate();
  const record = opt('record');
  const plan = planFileWrite(text, overlay, state, { at: now(), ...(validate ? { validate } : {}), ...(record ? { ids: [record] } : {}) });
  if (!validate) console.log('No --schema: the changes are not schema-checked.');
  for (const r of plan.records)
    console.log(`${r.key.name} (${r.key.prop}): ${r.edits.map((e) => `${e.field} ${JSON.stringify(e.before)} → ${JSON.stringify(e.after)}`).join('; ')}`);
  for (const k of plan.skipped) console.log(`left out: ${k.id}: ${k.reason}`);
  if (plan.already.length) console.log(`in the file already (marked written): ${plan.already.join(', ')}`);
  if (plan.reformatted) console.log("note: writing the file back also changes its formatting (it isn't laid out as JSON.stringify writes it); the diff shows only the records.");
  if (flag('dry-run')) {
    if (plan.diff.length) console.log(`\n${plan.diff.join('\n')}`);
    console.log(`\nDry run: ${plan.records.length} records would change; nothing written.`);
    return;
  }
  if (plan.changed) {
    const out = await writeIntakeToFile(brewFile, brewPath, { expected: text, text: plan.text, overlay: plan.overlay, state: plan.state });
    console.log(`Wrote ${plan.records.length} records into ${out.path}. Backup: ${out.backup}`);
  } else if (plan.marked) {
    const { backup } = await saveDecision(brewFile, plan.overlay, plan.state);
    console.log(`Nothing to write; marked ${plan.marked} edits written (backup ${backup}).`);
  } else console.log('Nothing to write: no accepted native fields left to apply.');
}

const COMMANDS: Record<string, () => Promise<void>> = {
  plan,
  check,
  second,
  'second-check': secondCheck,
  accept,
  reject,
  redo,
  undo,
  status,
  paste,
  ingest,
  export: exportCmd,
  'apply-to-file': applyToFile,
};

const run = COMMANDS[command ?? ''];
if (!run) {
  console.error(`Commands: ${Object.keys(COMMANDS).join(', ')}`);
  process.exit(2);
}
await run();
