/**
 * list-read.js — read a document in this world back as list entries, for the
 * manager's Import from Foundry (`listRead`). It reads with the same lookup
 * and reader as sending (list-send.js), so the two can't disagree on what a
 * document holds. Which documents count is in lib/list-read.js.
 */

import { readableDocs } from './lib/list-read.js';
import { resolveTarget, targetDocs } from './list-send.js';

/**
 * @param {{ uuid: string, kind?: 'items'|'spells'|'creatures'|'table' }} command
 * @returns {Promise<{ name: string, documents: object[] }>}
 */
export async function runListRead({ uuid, kind }) {
  const target = await resolveTarget(uuid);
  // readTargetDocs only uses the kind to keep spells and scrolls apart; 'any' keeps both.
  const documents = readableDocs(await targetDocs(target, kind ?? 'any'), kind);
  return { name: target.name, documents };
}
