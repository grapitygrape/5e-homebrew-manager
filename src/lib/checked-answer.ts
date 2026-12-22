/**
 * lib/checked-answer.ts — ask the creator's agent, try its reply on the file
 * (reply-check.ts), and ask again about the errors found, before the creator
 * sees it. Each later reply holds only the entries it changed and is laid
 * over the one before. A round that leaves as many errors is dropped and
 * ends it, so the agent can't go round in circles.
 */
import { splitReply } from '#lib/engine/audit/index.ts';
import { combineReplies, problemCount, problemLines, type ReplyCheck } from './reply-check.ts';
import { errorText } from './util.ts';

export const MAX_FIX_ROUNDS = 2;

export interface CheckedAnswerSteps {
  /** `followUp` says it to a session that has the rest already; `prompt` stands alone. */
  ask(prompt: string, followUp?: string): Promise<string>;
  check(json: string): Promise<ReplyCheck>;
  /** A round of fixes is starting, with this many errors to fix. */
  fixing(problems: number): void;
}

export interface CheckedAnswer {
  json: string;
  notes: string;
  /** Everything the agent wrote, round by round. */
  replies: string[];
  check: ReplyCheck;
  /** Why the fixing ended early, else ''. */
  warning: string;
}

const REPLY_ONLY_CHANGED =
  'Reply with one fenced json block, in the same shape, holding only the entries you change, each complete and with its `name` and `source` as they are. After it, one line for each change.';

const fixRequest = (c: ReplyCheck): string =>
  [
    'The manager tried your JSON on a copy of the file and found these errors:',
    '',
    problemLines(c),
    '',
    "Fix them, and change nothing else. For a link whose target doesn't exist, use one that does or plain text; never invent a target.",
    REPLY_ONLY_CHANGED,
  ].join('\n');

export const changeRequest = (request: string): string =>
  ['Make this change to your JSON:', '', request.trim(), '', REPLY_ONLY_CHANGED].join('\n');

/** A follow-up for an agent that has none of the earlier turns. */
const standAlone = (prompt: string, json: string, request: string): string =>
  [prompt.trimEnd(), '', '## Your reply so far', '', '```json', json, '```', '', '## Now', '', request, ''].join('\n');

/**
 * Ask `prompt` and check the reply. With `change`, ask for that change to
 * `change.json` instead, `prompt` being the request it first answered.
 */
export async function checkedAnswer(
  prompt: string,
  steps: CheckedAnswerSteps,
  change?: { json: string; request: string; edited: boolean },
): Promise<CheckedAnswer> {
  let raw: string;
  if (change) {
    const request = changeRequest(change.request);
    // The session knows its own JSON, but not what the creator edited since.
    const followUp = change.edited
      ? ['I edited your JSON. This is how it stands:', '', '```json', change.json, '```', '', request].join('\n')
      : request;
    raw = await steps.ask(standAlone(prompt, change.json, request), followUp);
  } else raw = await steps.ask(prompt);
  const replies = [raw];
  const first = splitReply(raw);
  let json = change ? combineReplies(change.json, first.json) : first.json;
  const notes = [first.notes];
  let check = await steps.check(json);
  let warning = '';

  for (let round = 0; round < MAX_FIX_ROUNDS && check.problems.length; round++) {
    steps.fixing(problemCount(check));
    const request = fixRequest(check);
    let again: string;
    try {
      again = await steps.ask(standAlone(prompt, json, request), request);
    } catch (e) {
      // The reply it has is still worth reviewing.
      warning = `It didn't finish fixing what the check found: ${errorText(e)}`;
      break;
    }
    replies.push(again);
    const next = splitReply(again);
    const fixed = combineReplies(json, next.json);
    const after = await steps.check(fixed);
    if (after.unchecked || problemCount(after) >= problemCount(check)) break;
    json = fixed;
    check = after;
    if (next.notes) notes.push(`After the manager's check:\n${next.notes}`);
  }
  return { json, notes: notes.filter(Boolean).join('\n\n'), replies, check, warning };
}
