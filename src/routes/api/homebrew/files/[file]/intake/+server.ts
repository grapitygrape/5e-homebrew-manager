/**
 * /api/homebrew/files/[file]/intake — the LLM intake pass's files for a
 * brew, kept in the app data folder (services/intake-service.ts).
 *
 *   GET                 → { overlay }            the accepted overlay, or null
 *   GET ?run=1          → { state, calls }       the run state and the calls
 *   GET ?files=1        → IntakeFiles            what the Send to Foundry page reads
 *   GET ?sends=1        → { log }                what Send to Foundry has ticked and sent
 *   GET ?copies=<world>&pack=<id> → { copies }   a compendium's documents as last sent there
 *   GET ?undo=<world>&row=<id> → { undo }     what an entry's last update there replaced, or null;
 *                                                an error when that can't be read
 *   GET ?lost=<world>   → { lost, unread }       the documents updates there may have lost, by entry
 *   GET ?edits=1        → { edits }              the values taken from Foundry; an error when they can't be read
 *   GET ?prompt=<call>  → { text }               a call's prompt file, or null
 *   PUT { call, text }  → { path }               keep a pasted reply for a call
 *   POST { op: 'replies', calls }                → { replies }   these calls' replies
 *   POST { op: 'plan', calls, state }            → { ok }        a plan's call files and state
 *   POST { op: 'check', results, state, report } → { ok }        checked replies and state
 *   POST { op: 'apply', overlay, state }         → { backup }    Apply, after a backup
 *   POST { op: 'moved-text', moved }             → { ok }        the app changed an entry's text itself: it stays prepared
 *   POST { op: 'undo' }                          → { restored }  undo the last Apply
 *   POST { op: 'call-size', book?, app? }        → { ok }        the call size (number, or null to clear)
 *   POST { op: 'retire', ids }                   → { ok }        calls a re-plan left behind → calls/superseded/
 *   POST { op: 'set-aside', ids }                → { ok }        answers of calls asked again → replies|results/superseded/
 *   POST { op: 'fixes', fix, state }             → { ok }        deterministic fixes' call files and state
 *   POST { op: 'to-file', expected, text, overlay, state } → { backup, path }
 *                                                "apply to file": accepted native fields into the brew
 *   POST { op: 'send-ticked', all, ticked }      → { ok }        the entries ticked on Send to Foundry
 *   POST { op: 'copy-official', on }             → { ok }        whether official features its classes list are copied
 *   POST { op: 'send-log', update }              → { ok }        what a send put in a world
 *   POST { op: 'world-log', world: { key, was? } } → { log }     what was sent; what was kept under a world's address is merged into its own id's
 *   POST { op: 'copies', update }                → { ok }        the documents themselves, a slice of a compendium's
 *   POST { op: 'entry-undo', update }            → { ok }        keep what an update replaces, or add to it
 *   POST { op: 'edits', add?, remove?, undo? }   → { ok }        save some of those, take some out by id, or take back what an update did
 *   GET ?source=1       → { source }             a build's kept input (source/)
 *   POST { op: 'build-source', source }          → { ok }        keep a build's input
 *   POST { op: 'build-result', call, result }    → { ok }        a build request's checked records
 *   POST { op: 'build-results', calls? }         → { results }   build results (these calls', or all)
 *   POST { op: 'change-backup', text }           → { path }      the brew's text, kept before a change
 *   POST { op: 'set-aside-folder' }              → { path }      move a leftover folder aside (null: none)
 */
import { json } from '@sveltejs/kit';
import { apiHandler, badRequest, parseJsonObject } from '#lib/server/http.ts';
import {
  intakeOverlayFor,
  changeSavedEdits,
  getEntryUndo,
  getLostDocs,
  getSavedEdits,
  getSentCopies,
  keepPastedReply,
  keepPrepared,
  listCalls,
  loadIntakeFiles,
  loadIntakeState,
  loadSendLog,
  readBuildResults,
  readBuildSource,
  readCallPrompt,
  readReplies,
  recordSent,
  saveDecision,
  saveEntryUndo,
  saveSentCopies,
  undoLastDecision,
  retireCalls,
  setAsideReplies,
  saveIntakeSettings,
  saveCopyOfficial,
  saveTicked,
  setAsideIntakeFolder,
  setIntakeCallTokens,
  writeBuildSource,
  writeChangeBackup,
  writeIntakeCheck,
  writeIntakeFixes,
  writeIntakePlan,
  writeIntakeToFile,
  writeResult,
} from '#lib/services/intake-service.ts';
import { workingBrewPath } from '#lib/services/homebrew-deploy.ts';
import type { SentUpdate } from '#lib/engine/foundry/send-log.ts';
import { isChange, type EditsUndo, type SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import type { CopiesUpdate } from '#lib/engine/foundry/sent-copies.ts';
import type { UndoUpdate } from '#lib/engine/foundry/entry-undo.ts';
import type { BuildResult, BuildSourceStored } from '#lib/engine/build/index.ts';
import type { IntakeOverlay, IntakeResultFile, IntakeState, MovedRecord } from '#lib/engine/intake/index.ts';
import type { IntakeCallFile } from '#lib/services/intake-service.ts';
import { errorText, isObj } from '#lib/util.ts';

export const GET = apiHandler(async ({ params, url }) => {
  const file = params.file ?? '';
  if (url.searchParams.get('files')) return json(await loadIntakeFiles(file));
  if (url.searchParams.get('sends')) return json({ log: await loadSendLog(file) });
  const world = url.searchParams.get('copies');
  if (world !== null) {
    try {
      return json({ copies: await getSentCopies(file, world, url.searchParams.get('pack') ?? '') });
    } catch (e) {
      throw badRequest(errorText(e));
    }
  }
  if (url.searchParams.get('edits')) return json({ edits: await getSavedEdits(file) });
  const undoIn = url.searchParams.get('undo');
  if (undoIn !== null) return json({ undo: await getEntryUndo(file, undoIn, url.searchParams.get('row') ?? '') });
  const lostIn = url.searchParams.get('lost');
  if (lostIn !== null) return json(await getLostDocs(file, lostIn));
  const prompt = url.searchParams.get('prompt');
  if (prompt) {
    try {
      return json({ text: await readCallPrompt(file, prompt) });
    } catch (e) {
      throw badRequest(errorText(e));
    }
  }
  if (url.searchParams.get('source')) return json({ source: await readBuildSource(file) });
  if (url.searchParams.get('run'))
    return json({ state: (await loadIntakeState(file)).state, calls: await listCalls(file) });
  return json({ overlay: await intakeOverlayFor(file) });
});

export const PUT = apiHandler(async ({ params, request }) => {
  const body = await parseJsonObject(request);
  if (typeof body.call !== 'string' || typeof body.text !== 'string')
    throw badRequest('Expected { call, text }.');
  try {
    return json(await keepPastedReply(params.file ?? '', body.call, body.text));
  } catch (e) {
    throw badRequest(errorText(e));
  }
});

const isState = (v: unknown): v is IntakeState =>
  isObj(v) && isObj(v.records) && isObj(v.calls);

export const POST = apiHandler(async ({ params, request }) => {
  const file = params.file ?? '';
  const body = await parseJsonObject(request);
  switch (body.op) {
    case 'replies':
      if (!Array.isArray(body.calls)) throw badRequest('Expected { calls }.');
      return json({ replies: await readReplies(file, body.calls.map(String)) });
    case 'plan':
      if (!Array.isArray(body.calls) || !isState(body.state)) throw badRequest('Expected { calls, state }.');
      await writeIntakePlan(file, body.calls as { meta: IntakeCallFile; prompt: string }[], body.state);
      return json({ ok: true });
    case 'check':
      if (!Array.isArray(body.results) || !isState(body.state)) throw badRequest('Expected { results, state }.');
      await writeIntakeCheck(
        file,
        body.results as IntakeResultFile[],
        body.state,
        typeof body.report === 'string' ? body.report : undefined,
      );
      return json({ ok: true });
    case 'apply':
      if (!isObj(body.overlay) || !isState(body.state)) throw badRequest('Expected { overlay, state }.');
      return json(await saveDecision(file, body.overlay as unknown as IntakeOverlay, body.state));
    case 'moved-text': {
      const m = body.moved;
      if (!isObj(m) || ![m.id, m.before, m.after].every((v) => typeof v === 'string') || !isObj(m.texts))
        throw badRequest('Expected { moved: { id, before, after, texts } }.');
      await keepPrepared(file, m as unknown as MovedRecord);
      return json({ ok: true });
    }
    case 'undo':
      return json(await undoLastDecision(file));
    case 'send-ticked':
      if (typeof body.all !== 'boolean' || !Array.isArray(body.ticked)) throw badRequest('Expected { all, ticked }.');
      await saveTicked(file, { all: body.all, ticked: body.ticked.map(String) });
      return json({ ok: true });
    case 'copy-official':
      if (typeof body.on !== 'boolean') throw badRequest('Expected { on }.');
      await saveCopyOfficial(file, body.on);
      return json({ ok: true });
    case 'send-log': {
      const u = body.update;
      if (!isObj(u) || typeof u.world !== 'string' || typeof u.at !== 'string' || !isObj(u.packs) || !isObj(u.rows))
        throw badRequest('Expected { update: { world, name, at, packs, rows } }.');
      await recordSent(file, u as unknown as SentUpdate);
      return json({ ok: true });
    }
    case 'world-log': {
      const w = body.world;
      if (!isObj(w) || typeof w.key !== 'string' || typeof w.was !== 'string') throw badRequest('Expected { world: { key, was } }.');
      return json({ log: await loadSendLog(file, { key: w.key, was: w.was }) });
    }
    case 'copies': {
      const u = body.update;
      if (!isObj(u) || typeof u.world !== 'string' || typeof u.pack !== 'string' || !isObj(u.docs))
        throw badRequest('Expected { update: { world, pack, docs } }.');
      try {
        await saveSentCopies(file, u as unknown as CopiesUpdate);
      } catch (e) {
        throw badRequest(errorText(e));
      }
      return json({ ok: true });
    }
    case 'entry-undo': {
      const u = body.update;
      if (!isObj(u) || typeof u.world !== 'string' || typeof u.row !== 'string') throw badRequest('Expected { update: { world, row } }.');
      await saveEntryUndo(file, u as unknown as UndoUpdate);
      return json({ ok: true });
    }
    case 'edits': {
      if (!isChange(body)) throw badRequest('Expected { add: SavedEdit[], remove: string[], undo: EditsUndo }.');
      const before = await changeSavedEdits(file, { add: body.add as SavedEdit[] | undefined, remove: body.remove as string[] | undefined, undo: body.undo as EditsUndo | undefined });
      return json({ ok: true, before });
    }
    case 'call-size': {
      const num = (v: unknown) => (v === null ? null : typeof v === 'number' && v > 0 ? v : undefined);
      const app = num(body.app);
      const book = num(body.book);
      if (app !== undefined) await saveIntakeSettings({ callTokens: app });
      if (book !== undefined) await setIntakeCallTokens(file, book);
      return json({ ok: true });
    }
    case 'retire':
      if (!Array.isArray(body.ids)) throw badRequest('Expected { ids }.');
      try {
        await retireCalls(file, body.ids.map(String));
      } catch (e) {
        throw badRequest(errorText(e));
      }
      return json({ ok: true });
    case 'set-aside':
      if (!Array.isArray(body.ids)) throw badRequest('Expected { ids }.');
      try {
        await setAsideReplies(file, body.ids.map(String));
      } catch (e) {
        throw badRequest(errorText(e));
      }
      return json({ ok: true });
    case 'fixes': {
      const fix = body.fix;
      if (!isObj(fix) || !isObj(fix.meta) || typeof fix.callText !== 'string' || typeof fix.reply !== 'string' || !isObj(fix.result) || !isState(body.state))
        throw badRequest('Expected { fix: { meta, callText, reply, result }, state }.');
      try {
        await writeIntakeFixes(
          file,
          fix as unknown as Parameters<typeof writeIntakeFixes>[1],
          body.state,
        );
      } catch (e) {
        throw badRequest(errorText(e));
      }
      return json({ ok: true });
    }
    case 'to-file':
      if (typeof body.expected !== 'string' || typeof body.text !== 'string' || !isObj(body.overlay) || !isState(body.state))
        throw badRequest('Expected { expected, text, overlay, state }.');
      try {
        return json(
          await writeIntakeToFile(file, workingBrewPath(file), {
            expected: body.expected,
            text: body.text,
            overlay: body.overlay as unknown as IntakeOverlay,
            state: body.state,
          }),
        );
      } catch (e) {
        throw badRequest(errorText(e));
      }
    case 'build-source':
      if (!isObj(body.source) || typeof body.source.markdown !== 'string') throw badRequest('Expected { source: { markdown } }.');
      try {
        await writeBuildSource(file, body.source as unknown as BuildSourceStored);
      } catch (e) {
        throw badRequest(errorText(e));
      }
      return json({ ok: true });
    case 'build-result':
      if (typeof body.call !== 'string' || !isObj(body.result) || !isObj(body.result.records) || !Array.isArray(body.result.failed))
        throw badRequest('Expected { call, result: { records, failed } }.');
      try {
        await writeResult(file, body.call, body.result as unknown as BuildResult);
      } catch (e) {
        throw badRequest(errorText(e));
      }
      return json({ ok: true });
    case 'change-backup':
      if (typeof body.text !== 'string') throw badRequest('Expected { text }.');
      try {
        return json({ path: await writeChangeBackup(file, body.text) });
      } catch (e) {
        throw badRequest(errorText(e));
      }
    case 'set-aside-folder':
      try {
        return json({ path: await setAsideIntakeFolder(file) });
      } catch (e) {
        throw badRequest(errorText(e));
      }
    case 'build-results':
      try {
        return json({
          results: await readBuildResults(file, Array.isArray(body.calls) ? body.calls.map(String) : undefined),
        });
      } catch (e) {
        throw badRequest(errorText(e));
      }
    default:
      throw badRequest('Unknown op.');
  }
});
