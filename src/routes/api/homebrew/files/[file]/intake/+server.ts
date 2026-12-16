/**
 * /api/homebrew/files/[file]/intake — the LLM intake pass's files for a
 * brew, kept in the app data folder (services/intake-service.ts).
 *
 *   GET                 → { overlay }            the accepted overlay, or null
 *   GET ?run=1          → { state, calls }       the run state and the calls
 *   GET ?files=1        → IntakeFiles            what the Prepare for Foundry page reads
 *   GET ?prompt=<call>  → { text }               a call's prompt file, or null
 *   PUT { call, text }  → { path }               keep a pasted reply for a call
 *   POST { op: 'replies', calls }                → { replies }   these calls' replies
 *   POST { op: 'plan', calls, state }            → { ok }        a plan's call files and state
 *   POST { op: 'check', results, state, report } → { ok }        checked replies and state
 *   POST { op: 'apply', overlay, state }         → { backup }    Apply, after a backup
 *   POST { op: 'undo' }                          → { restored }  undo the last Apply
 */
import { json } from '@sveltejs/kit';
import { apiHandler, badRequest, parseJsonObject } from '#lib/server/http.ts';
import {
  intakeOverlayFor,
  listCalls,
  loadIntakeFiles,
  loadIntakeState,
  readCallPrompt,
  readReplies,
  saveDecision,
  undoLastDecision,
  writeIntakeCheck,
  writeIntakePlan,
  writeReply,
} from '#lib/services/intake-service.ts';
import { ingestPastedReply } from '#lib/engine/intake/reply.ts';
import type { IntakeOverlay, IntakeResultFile, IntakeState } from '#lib/engine/intake/index.ts';
import type { IntakeCallFile } from '#lib/services/intake-service.ts';
import { errorText, isObj } from '#lib/util.ts';

export const GET = apiHandler(async ({ params, url }) => {
  const file = params.file ?? '';
  if (url.searchParams.get('files')) return json(await loadIntakeFiles(file));
  const prompt = url.searchParams.get('prompt');
  if (prompt) {
    try {
      return json({ text: await readCallPrompt(file, prompt) });
    } catch (e) {
      throw badRequest(errorText(e));
    }
  }
  if (url.searchParams.get('run'))
    return json({ state: (await loadIntakeState(file)).state, calls: await listCalls(file) });
  return json({ overlay: await intakeOverlayFor(file) });
});

export const PUT = apiHandler(async ({ params, request }) => {
  const body = await parseJsonObject(request);
  if (typeof body.call !== 'string' || typeof body.text !== 'string')
    throw badRequest('Expected { call, text }.');
  const got = ingestPastedReply(body.text);
  if (!got.text) throw badRequest(got.error ?? 'Not a reply');
  try {
    return json({ path: await writeReply(params.file ?? '', body.call, got.text) });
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
    case 'undo':
      return json(await undoLastDecision(file));
    default:
      throw badRequest('Unknown op.');
  }
});
