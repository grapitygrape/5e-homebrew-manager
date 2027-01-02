/**
 * engine/foundry/pasted-text.ts — "Paste text to verify", all at once: which
 * part of a pasted text is about each of the documents picked. A part runs
 * from a line that is a document's name to the next line that is one; nothing
 * else of the text is read here, the model does that. Pure.
 */
import { normalizeName } from '../../../../foundry-homebrew-bridge/scripts/lib/match.js';

/**
 * The text about each of `documents`, by uuid; one whose name has no line of
 * its own isn't there. Names on lines one after another are a contents list,
 * and have no part. A name that heads several parts gets them all: the model
 * tells the entry from a mention.
 */
export function partsByName(
  text: string,
  documents: { uuid: string; name: string }[],
): Record<string, string> {
  const names = new Map(
    documents.map((d) => [d.uuid, normalizeName(d.name)] as const),
  );
  const wanted = new Set([...names.values()].filter(Boolean));
  const parts = new Map<string, string[]>();
  let name = '';
  let lines: string[] = [];
  const close = () => {
    if (name && lines.slice(1).some((l) => l.trim()))
      parts.set(name, [...(parts.get(name) ?? []), lines.join('\n').trim()]);
  };
  for (const line of text.split(/\r?\n/)) {
    const key = normalizeName(line);
    if (wanted.has(key)) {
      close();
      name = key;
      lines = [];
    }
    lines.push(line);
  }
  close();
  const whole = text.trim();
  return Object.fromEntries(
    documents.flatMap(({ uuid }) => {
      const part = parts.get(names.get(uuid)!)?.join('\n\n');
      // Pasted for one document, it's all about that one.
      const found = part ?? (documents.length === 1 ? whole : '');
      return found ? [[uuid, found]] : [];
    }),
  );
}
